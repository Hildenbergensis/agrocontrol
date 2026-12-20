-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 006: Adicionar CPF/CNPJ do produtor/propriedade em fazendas
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================

ALTER TABLE public.fazendas
    ADD COLUMN IF NOT EXISTS cpf_cnpj text;

COMMENT ON COLUMN public.fazendas.cpf_cnpj IS
    'CPF ou CNPJ do produtor rural / propriedade para validação fiscal de NF-e.';
