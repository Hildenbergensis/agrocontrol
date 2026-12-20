-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 004: Suporte a múltiplos códigos CAR / divisões por propriedade
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.fazenda_cars (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    fazenda_id uuid NOT NULL REFERENCES public.fazendas(id) ON DELETE CASCADE,
    codigo_car text NOT NULL CHECK (char_length(btrim(codigo_car)) > 0),
    apelido text,
    municipio text,
    uf char(2) NOT NULL DEFAULT 'SP' CHECK (uf ~ '^[A-Z]{2}$'),
    area_ha numeric(12,4) NOT NULL DEFAULT 0 CHECK (area_ha >= 0),
    situacao text,
    poligono_geojson jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_fazenda_cars_fazenda_codigo UNIQUE (fazenda_id, codigo_car)
);

COMMENT ON TABLE public.fazenda_cars IS 'Múltiplos registros CAR (divisões/matrículas) vinculados a uma mesma fazenda.';

CREATE INDEX IF NOT EXISTS idx_fazenda_cars_org_id ON public.fazenda_cars (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_fazenda_cars_fazenda_id ON public.fazenda_cars (fazenda_id);
CREATE INDEX IF NOT EXISTS idx_fazenda_cars_codigo ON public.fazenda_cars (codigo_car);

-- Trigger updated_at
DROP TRIGGER IF EXISTS trg_fazenda_cars_updated_at ON public.fazenda_cars;
CREATE TRIGGER trg_fazenda_cars_updated_at
    BEFORE UPDATE ON public.fazenda_cars
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

-- Guarda de imutabilidade de organizacao_id
DROP TRIGGER IF EXISTS trg_fazenda_cars_immutable_org ON public.fazenda_cars;
CREATE TRIGGER trg_fazenda_cars_immutable_org
    BEFORE UPDATE OF organizacao_id ON public.fazenda_cars
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_organizacao_id_change();

-- Validação cross-tenant (garante que fazenda_id pertence à mesma organizacao_id)
CREATE OR REPLACE FUNCTION public.validate_fazenda_cars_cross_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'fazenda_cars.fazenda_id');
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_fazenda_cars_cross_tenant ON public.fazenda_cars;
CREATE TRIGGER trg_fazenda_cars_cross_tenant
    BEFORE INSERT OR UPDATE ON public.fazenda_cars
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_fazenda_cars_cross_tenant();

-- Row Level Security (RLS)
ALTER TABLE public.fazenda_cars ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS fazenda_cars_select ON public.fazenda_cars;
CREATE POLICY fazenda_cars_select ON public.fazenda_cars
    FOR SELECT TO authenticated
    USING (organizacao_id IN (SELECT public.user_org_ids()));

DROP POLICY IF EXISTS fazenda_cars_insert ON public.fazenda_cars;
CREATE POLICY fazenda_cars_insert ON public.fazenda_cars
    FOR INSERT TO authenticated
    WITH CHECK (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    );

DROP POLICY IF EXISTS fazenda_cars_update ON public.fazenda_cars;
CREATE POLICY fazenda_cars_update ON public.fazenda_cars
    FOR UPDATE TO authenticated
    USING (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    )
    WITH CHECK (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    );

DROP POLICY IF EXISTS fazenda_cars_delete ON public.fazenda_cars;
CREATE POLICY fazenda_cars_delete ON public.fazenda_cars
    FOR DELETE TO authenticated
    USING (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    );

-- Migra automaticamente os códigos CAR já cadastrados em public.fazendas
INSERT INTO public.fazenda_cars (
    organizacao_id,
    fazenda_id,
    codigo_car,
    municipio,
    uf,
    area_ha,
    poligono_geojson
)
SELECT
    f.organizacao_id,
    f.id,
    btrim(f.codigo_car),
    f.municipio,
    f.uf,
    COALESCE(f.area_total_ha, 0),
    f.poligono_geojson
FROM public.fazendas AS f
WHERE f.codigo_car IS NOT NULL
  AND btrim(f.codigo_car) <> ''
ON CONFLICT (fazenda_id, codigo_car) DO NOTHING;
