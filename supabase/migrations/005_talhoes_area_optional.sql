-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 005: Permitir area_ha = 0 em talhoes (preenchida ao desenhar no mapa)
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================

ALTER TABLE public.talhoes
    DROP CONSTRAINT IF EXISTS talhoes_area_ha_check;

ALTER TABLE public.talhoes
    ALTER COLUMN area_ha SET DEFAULT 0;

ALTER TABLE public.talhoes
    ADD CONSTRAINT talhoes_area_ha_check CHECK (area_ha >= 0);
