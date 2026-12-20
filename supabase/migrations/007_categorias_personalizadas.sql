-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 007: Categorias e Subcategorias personalizáveis (insumos, despesas, receitas)
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.categorias_personalizadas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    parent_id uuid REFERENCES public.categorias_personalizadas(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    tipo text NOT NULL CHECK (tipo IN ('insumo', 'despesa', 'receita')),
    descricao text,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.categorias_personalizadas IS
    'Plano de categorias e subcategorias (hierarquia parent_id) para insumos, despesas e receitas.';

CREATE INDEX IF NOT EXISTS idx_cat_pers_org_id ON public.categorias_personalizadas (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_cat_pers_parent_id ON public.categorias_personalizadas (parent_id) WHERE parent_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cat_pers_org_tipo ON public.categorias_personalizadas (organizacao_id, tipo);

-- Vínculo opcional de subcategoria personalizada em insumos
ALTER TABLE public.insumos
    ADD COLUMN IF NOT EXISTS subcategoria_id uuid REFERENCES public.categorias_personalizadas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_insumos_subcategoria_id ON public.insumos (subcategoria_id) WHERE subcategoria_id IS NOT NULL;

-- Triggers
DROP TRIGGER IF EXISTS trg_categorias_personalizadas_updated_at ON public.categorias_personalizadas;
CREATE TRIGGER trg_categorias_personalizadas_updated_at
    BEFORE UPDATE ON public.categorias_personalizadas
    FOR EACH ROW
    EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_categorias_personalizadas_immutable_org ON public.categorias_personalizadas;
CREATE TRIGGER trg_categorias_personalizadas_immutable_org
    BEFORE UPDATE OF organizacao_id ON public.categorias_personalizadas
    FOR EACH ROW
    EXECUTE FUNCTION public.prevent_organizacao_id_change();

CREATE OR REPLACE FUNCTION public.validate_categorias_personalizadas_cross_tenant()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.parent_id IS NOT NULL THEN
        IF NEW.parent_id = NEW.id THEN
            RAISE EXCEPTION 'Uma categoria não pode ser subcategoria de si mesma.'
                USING ERRCODE = '22023';
        END IF;
        PERFORM public.assert_same_org(
            'public.categorias_personalizadas',
            NEW.parent_id,
            NEW.organizacao_id,
            'categorias_personalizadas.parent_id'
        );
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_categorias_personalizadas_cross_tenant ON public.categorias_personalizadas;
CREATE TRIGGER trg_categorias_personalizadas_cross_tenant
    BEFORE INSERT OR UPDATE ON public.categorias_personalizadas
    FOR EACH ROW
    EXECUTE FUNCTION public.validate_categorias_personalizadas_cross_tenant();

-- Row Level Security (RLS)
ALTER TABLE public.categorias_personalizadas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS categorias_personalizadas_select ON public.categorias_personalizadas;
CREATE POLICY categorias_personalizadas_select ON public.categorias_personalizadas
    FOR SELECT TO authenticated
    USING (organizacao_id IN (SELECT public.user_org_ids()));

DROP POLICY IF EXISTS categorias_personalizadas_insert ON public.categorias_personalizadas;
CREATE POLICY categorias_personalizadas_insert ON public.categorias_personalizadas
    FOR INSERT TO authenticated
    WITH CHECK (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    );

DROP POLICY IF EXISTS categorias_personalizadas_update ON public.categorias_personalizadas;
CREATE POLICY categorias_personalizadas_update ON public.categorias_personalizadas
    FOR UPDATE TO authenticated
    USING (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    )
    WITH CHECK (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    );

DROP POLICY IF EXISTS categorias_personalizadas_delete ON public.categorias_personalizadas;
CREATE POLICY categorias_personalizadas_delete ON public.categorias_personalizadas
    FOR DELETE TO authenticated
    USING (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin', 'gestor'])
    );
