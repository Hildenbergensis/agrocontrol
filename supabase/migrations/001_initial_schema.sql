-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 001: Schema inicial (20 tabelas canônicas)
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================
-- Notas arquiteturais:
--   - Multi-tenant via `organizacao_id` em todas as tabelas de domínio.
--   - Integridade referencial cross-tenant garantida por triggers em
--     `002_rls_and_triggers.sql` (compatível com FKs `ON DELETE SET NULL`).
--   - Sem folha de pagamento e sem emissão fiscal automática (sítio familiar);
--     NFs emitidas em vendas são registradas dentro de `financeiro_lancamentos`.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. organizacoes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    cnpj_cpf text,
    email_contato text,
    telefone text,
    cidade text,
    uf char(2) NOT NULL DEFAULT 'SP' CHECK (uf ~ '^[A-Z]{2}$'),
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.organizacoes IS 'Tenant raiz do ERP (cada família/grupo rural).';

-- ----------------------------------------------------------------------------
-- 2. membros_organizacao
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.membros_organizacao (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    papel text NOT NULL CHECK (papel IN ('admin', 'gestor', 'operador_campo', 'visualizador')),
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_membros_org_user UNIQUE (organizacao_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_membros_org_user_id ON public.membros_organizacao (user_id);
CREATE INDEX IF NOT EXISTS idx_membros_org_organizacao_id ON public.membros_organizacao (organizacao_id);

-- ----------------------------------------------------------------------------
-- 3. fazendas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fazendas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    codigo_car text,
    municipio text,
    uf char(2) NOT NULL DEFAULT 'SP' CHECK (uf ~ '^[A-Z]{2}$'),
    area_total_ha numeric(12,4) NOT NULL DEFAULT 0 CHECK (area_total_ha >= 0),
    latitude numeric(10,7) CHECK (latitude IS NULL OR (latitude >= -90 AND latitude <= 90)),
    longitude numeric(10,7) CHECK (longitude IS NULL OR (longitude >= -180 AND longitude <= 180)),
    poligono_geojson jsonb,
    observacoes text,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fazendas_org_id ON public.fazendas (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_fazendas_org_ativo ON public.fazendas (organizacao_id, ativo);
CREATE INDEX IF NOT EXISTS idx_fazendas_codigo_car ON public.fazendas (codigo_car) WHERE codigo_car IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 4. talhoes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.talhoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    fazenda_id uuid NOT NULL REFERENCES public.fazendas(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    codigo text,
    area_ha numeric(12,4) NOT NULL CHECK (area_ha > 0),
    tipo_uso text NOT NULL CHECK (tipo_uso IN ('lavoura', 'pastagem', 'silvicultura', 'hortifruti', 'reserva', 'benfeitoria')),
    cor_mapa text NOT NULL DEFAULT '#16a34a',
    poligono_geojson jsonb,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_talhoes_org_id ON public.talhoes (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_talhoes_fazenda_id ON public.talhoes (fazenda_id);
CREATE INDEX IF NOT EXISTS idx_talhoes_org_tipo_uso ON public.talhoes (organizacao_id, tipo_uso);

-- ----------------------------------------------------------------------------
-- 5. safras
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.safras (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    data_inicio date NOT NULL,
    data_fim date,
    ativa boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT chk_safras_datas CHECK (data_fim IS NULL OR data_fim >= data_inicio)
);

CREATE INDEX IF NOT EXISTS idx_safras_org_id ON public.safras (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_safras_org_ativa ON public.safras (organizacao_id, ativa);

-- ----------------------------------------------------------------------------
-- 6. culturas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.culturas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    categoria text NOT NULL CHECK (categoria IN ('graos', 'perene', 'hortifruti', 'pastagem', 'outros')),
    unidade_producao text NOT NULL CHECK (unidade_producao IN ('saca', 'ton', 'kg', 'caixa', 'litro', 'arroba')),
    peso_saca_kg numeric(8,2) NOT NULL DEFAULT 60 CHECK (peso_saca_kg > 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_culturas_org_id ON public.culturas (organizacao_id);

-- ----------------------------------------------------------------------------
-- 7. talhao_safras
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.talhao_safras (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    talhao_id uuid NOT NULL REFERENCES public.talhoes(id) ON DELETE CASCADE,
    safra_id uuid NOT NULL REFERENCES public.safras(id) ON DELETE RESTRICT,
    cultura_id uuid NOT NULL REFERENCES public.culturas(id) ON DELETE RESTRICT,
    area_plantada_ha numeric(12,4) NOT NULL CHECK (area_plantada_ha > 0),
    data_plantio date,
    data_colheita_prevista date,
    data_colheita_real date,
    producao_estimada numeric(14,2) NOT NULL DEFAULT 0 CHECK (producao_estimada >= 0),
    producao_realizada numeric(14,2) NOT NULL DEFAULT 0 CHECK (producao_realizada >= 0),
    unidade_producao text NOT NULL CHECK (unidade_producao IN ('saca', 'ton', 'kg', 'caixa', 'litro', 'arroba')),
    status text NOT NULL DEFAULT 'planejada' CHECK (status IN ('planejada', 'em_andamento', 'colhida', 'encerrada')),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_talhao_safra_cultura UNIQUE (talhao_id, safra_id, cultura_id)
);

CREATE INDEX IF NOT EXISTS idx_talhao_safras_org_id ON public.talhao_safras (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_talhao_safras_talhao_id ON public.talhao_safras (talhao_id);
CREATE INDEX IF NOT EXISTS idx_talhao_safras_safra_id ON public.talhao_safras (safra_id);
CREATE INDEX IF NOT EXISTS idx_talhao_safras_cultura_id ON public.talhao_safras (cultura_id);
CREATE INDEX IF NOT EXISTS idx_talhao_safras_status ON public.talhao_safras (organizacao_id, status);

-- ----------------------------------------------------------------------------
-- 8. lotes_animais
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lotes_animais (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    fazenda_id uuid NOT NULL REFERENCES public.fazendas(id) ON DELETE CASCADE,
    talhao_id uuid REFERENCES public.talhoes(id) ON DELETE SET NULL,
    safra_id uuid REFERENCES public.safras(id) ON DELETE SET NULL,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    especie text NOT NULL CHECK (especie IN ('bovino_corte', 'bovino_leite', 'suino', 'aves', 'ovino', 'equino', 'outros')),
    raca text,
    quantidade_cabecas integer NOT NULL DEFAULT 0 CHECK (quantidade_cabecas >= 0),
    peso_medio_kg numeric(10,2) CHECK (peso_medio_kg IS NULL OR peso_medio_kg >= 0),
    producao_unidade text NOT NULL CHECK (producao_unidade IN ('arroba', 'litro', 'kg', 'cabeca', 'duzia')),
    producao_acumulada numeric(14,2) NOT NULL DEFAULT 0 CHECK (producao_acumulada >= 0),
    status text NOT NULL DEFAULT 'ativo' CHECK (status IN ('ativo', 'vendido', 'encerrado')),
    observacoes text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_lotes_animais_org_id ON public.lotes_animais (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_lotes_animais_fazenda_id ON public.lotes_animais (fazenda_id);
CREATE INDEX IF NOT EXISTS idx_lotes_animais_talhao_id ON public.lotes_animais (talhao_id) WHERE talhao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lotes_animais_safra_id ON public.lotes_animais (safra_id) WHERE safra_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_lotes_animais_status ON public.lotes_animais (organizacao_id, status);

-- ----------------------------------------------------------------------------
-- 9. fornecedores
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.fornecedores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nome_razao_social text NOT NULL CHECK (char_length(btrim(nome_razao_social)) > 0),
    nome_fantasia text,
    cpf_cnpj text,
    email text,
    telefone text,
    cidade text,
    uf char(2) CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
    categoria text,
    observacoes text,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fornecedores_org_id ON public.fornecedores (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_fornecedores_org_ativo ON public.fornecedores (organizacao_id, ativo);

-- ----------------------------------------------------------------------------
-- 10. clientes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.clientes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nome_razao_social text NOT NULL CHECK (char_length(btrim(nome_razao_social)) > 0),
    cpf_cnpj text,
    inscricao_estadual text,
    email text,
    telefone text,
    cidade text,
    uf char(2) CHECK (uf IS NULL OR uf ~ '^[A-Z]{2}$'),
    tipo text,
    observacoes text,
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_clientes_org_id ON public.clientes (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_clientes_org_ativo ON public.clientes (organizacao_id, ativo);

-- ----------------------------------------------------------------------------
-- 11. maquinas
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.maquinas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    fazenda_id uuid REFERENCES public.fazendas(id) ON DELETE SET NULL,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    tipo text NOT NULL CHECK (tipo IN ('trator', 'pulverizador', 'colheitadeira', 'plantadeira', 'implemento', 'caminhao', 'ordenha', 'outros')),
    marca_modelo text,
    ano integer CHECK (ano IS NULL OR (ano >= 1900 AND ano <= 2100)),
    placa_serie text,
    horimetro_atual numeric(12,1) NOT NULL DEFAULT 0 CHECK (horimetro_atual >= 0),
    custo_hora_estimado numeric(12,2) NOT NULL DEFAULT 0 CHECK (custo_hora_estimado >= 0),
    status text NOT NULL DEFAULT 'operacional' CHECK (status IN ('operacional', 'manutencao', 'inativo')),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_maquinas_org_id ON public.maquinas (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_maquinas_fazenda_id ON public.maquinas (fazenda_id) WHERE fazenda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_maquinas_status ON public.maquinas (organizacao_id, status);

-- ----------------------------------------------------------------------------
-- 12. insumos
-- ----------------------------------------------------------------------------
-- Nota: `estoque_atual` NÃO possui CHECK >= 0 intencionalmente para permitir
-- sincronização offline de apontamentos feitos antes do lançamento da NF-e.
-- O cálculo de custo médio ponderado usa GREATEST(estoque_anterior, 0).
CREATE TABLE IF NOT EXISTS public.insumos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(btrim(nome)) > 0),
    codigo_interno text,
    categoria text NOT NULL CHECK (categoria IN ('defensivo', 'adubo', 'semente', 'combustivel', 'racao', 'medicamento_vet', 'peca', 'produto_colhido', 'outros')),
    unidade text NOT NULL CHECK (unidade IN ('L', 'mL', 'kg', 'g', 'saca', 'ton', 'dose', 'un')),
    estoque_atual numeric(14,4) NOT NULL DEFAULT 0,
    estoque_minimo numeric(14,4) NOT NULL DEFAULT 0 CHECK (estoque_minimo >= 0),
    custo_medio numeric(14,4) NOT NULL DEFAULT 0 CHECK (custo_medio >= 0),
    principio_ativo text,
    carencia_dias integer NOT NULL DEFAULT 0 CHECK (carencia_dias >= 0),
    ativo boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_insumos_org_id ON public.insumos (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_insumos_org_categoria ON public.insumos (organizacao_id, categoria);
CREATE INDEX IF NOT EXISTS idx_insumos_org_ativo ON public.insumos (organizacao_id, ativo);
CREATE INDEX IF NOT EXISTS idx_insumos_estoque_baixo ON public.insumos (organizacao_id) WHERE ativo = true AND estoque_atual <= estoque_minimo;

-- ----------------------------------------------------------------------------
-- 13. cotacoes
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cotacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    numero_sequencial integer NOT NULL CHECK (numero_sequencial > 0),
    tipo text NOT NULL DEFAULT 'cotacao' CHECK (tipo IN ('cotacao', 'pedido')),
    fazenda_id uuid REFERENCES public.fazendas(id) ON DELETE SET NULL,
    fornecedor_id uuid NOT NULL REFERENCES public.fornecedores(id) ON DELETE RESTRICT,
    data_emissao date NOT NULL DEFAULT CURRENT_DATE,
    validade_dias integer NOT NULL DEFAULT 7 CHECK (validade_dias > 0),
    prazo_entrega text,
    condicao_pagamento text,
    status text NOT NULL DEFAULT 'rascunho' CHECK (status IN ('rascunho', 'enviada', 'respondida', 'aprovada', 'pedido_emitido', 'recebida', 'cancelada')),
    email_destinatario text,
    email_enviado_em timestamptz,
    assunto_email text,
    corpo_email text,
    valor_total_estimado numeric(16,2) NOT NULL DEFAULT 0 CHECK (valor_total_estimado >= 0),
    observacoes text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_cotacoes_org_numero UNIQUE (organizacao_id, numero_sequencial)
);

CREATE INDEX IF NOT EXISTS idx_cotacoes_org_id ON public.cotacoes (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_cotacoes_fazenda_id ON public.cotacoes (fazenda_id) WHERE fazenda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_cotacoes_fornecedor_id ON public.cotacoes (fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_cotacoes_org_status ON public.cotacoes (organizacao_id, status);
CREATE INDEX IF NOT EXISTS idx_cotacoes_data_emissao ON public.cotacoes (organizacao_id, data_emissao DESC);

-- ----------------------------------------------------------------------------
-- 14. cotacao_itens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cotacao_itens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    cotacao_id uuid NOT NULL REFERENCES public.cotacoes(id) ON DELETE CASCADE,
    insumo_id uuid REFERENCES public.insumos(id) ON DELETE SET NULL,
    descricao text NOT NULL CHECK (char_length(btrim(descricao)) > 0),
    unidade text NOT NULL CHECK (char_length(btrim(unidade)) > 0),
    quantidade numeric(14,4) NOT NULL CHECK (quantidade > 0),
    valor_unitario numeric(14,4) NOT NULL DEFAULT 0 CHECK (valor_unitario >= 0),
    valor_total numeric(16,2) GENERATED ALWAYS AS (quantidade * valor_unitario) STORED
);

CREATE INDEX IF NOT EXISTS idx_cotacao_itens_org_id ON public.cotacao_itens (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_cotacao_itens_cotacao_id ON public.cotacao_itens (cotacao_id);
CREATE INDEX IF NOT EXISTS idx_cotacao_itens_insumo_id ON public.cotacao_itens (insumo_id) WHERE insumo_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 15. notas_fiscais_entrada
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notas_fiscais_entrada (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    fazenda_id uuid REFERENCES public.fazendas(id) ON DELETE SET NULL,
    fornecedor_id uuid NOT NULL REFERENCES public.fornecedores(id) ON DELETE RESTRICT,
    cotacao_id uuid REFERENCES public.cotacoes(id) ON DELETE SET NULL,
    numero_nf text NOT NULL CHECK (char_length(btrim(numero_nf)) > 0),
    serie text,
    chave_acesso text,
    data_emissao date NOT NULL,
    data_entrada date NOT NULL DEFAULT CURRENT_DATE,
    valor_total numeric(16,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
    observacoes text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN public.notas_fiscais_entrada.chave_acesso IS 'Chave de acesso NF-e (44 dígitos numéricos quando informada).';

CREATE INDEX IF NOT EXISTS idx_nf_entrada_org_id ON public.notas_fiscais_entrada (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_nf_entrada_fazenda_id ON public.notas_fiscais_entrada (fazenda_id) WHERE fazenda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_nf_entrada_fornecedor_id ON public.notas_fiscais_entrada (fornecedor_id);
CREATE INDEX IF NOT EXISTS idx_nf_entrada_cotacao_id ON public.notas_fiscais_entrada (cotacao_id) WHERE cotacao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_nf_entrada_data_entrada ON public.notas_fiscais_entrada (organizacao_id, data_entrada DESC);

-- ----------------------------------------------------------------------------
-- 16. notas_fiscais_entrada_itens
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notas_fiscais_entrada_itens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    nota_fiscal_id uuid NOT NULL REFERENCES public.notas_fiscais_entrada(id) ON DELETE CASCADE,
    insumo_id uuid NOT NULL REFERENCES public.insumos(id) ON DELETE RESTRICT,
    quantidade numeric(14,4) NOT NULL CHECK (quantidade > 0),
    valor_unitario numeric(14,4) NOT NULL CHECK (valor_unitario >= 0),
    valor_total numeric(16,2) GENERATED ALWAYS AS (quantidade * valor_unitario) STORED,
    lote_fabricante text,
    data_validade date
);

CREATE INDEX IF NOT EXISTS idx_nf_entrada_itens_org_id ON public.notas_fiscais_entrada_itens (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_nf_entrada_itens_nf_id ON public.notas_fiscais_entrada_itens (nota_fiscal_id);
CREATE INDEX IF NOT EXISTS idx_nf_entrada_itens_insumo_id ON public.notas_fiscais_entrada_itens (insumo_id);

-- ----------------------------------------------------------------------------
-- 17. atividades
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.atividades (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    client_uuid uuid NOT NULL DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    fazenda_id uuid NOT NULL REFERENCES public.fazendas(id) ON DELETE CASCADE,
    talhao_id uuid REFERENCES public.talhoes(id) ON DELETE SET NULL,
    talhao_safra_id uuid REFERENCES public.talhao_safras(id) ON DELETE SET NULL,
    safra_id uuid REFERENCES public.safras(id) ON DELETE SET NULL,
    lote_animal_id uuid REFERENCES public.lotes_animais(id) ON DELETE SET NULL,
    maquina_id uuid REFERENCES public.maquinas(id) ON DELETE SET NULL,
    tipo text NOT NULL CHECK (tipo IN ('preparo_solo', 'plantio', 'adubacao', 'pulverizacao_defensivo', 'colheita', 'manejo_animal', 'manutencao_maquina', 'outros')),
    titulo text NOT NULL CHECK (char_length(btrim(titulo)) > 0),
    data_atividade date NOT NULL DEFAULT CURRENT_DATE,
    area_aplicada_ha numeric(12,4) CHECK (area_aplicada_ha IS NULL OR area_aplicada_ha >= 0),
    horas_maquina numeric(10,2) CHECK (horas_maquina IS NULL OR horas_maquina >= 0),
    custo_maquina numeric(14,2) CHECK (custo_maquina IS NULL OR custo_maquina >= 0),
    operador_nome text,
    status text NOT NULL DEFAULT 'concluida' CHECK (status IN ('planejada', 'em_execucao', 'concluida', 'cancelada')),
    origem_offline boolean NOT NULL DEFAULT false,
    observacoes text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_atividades_org_client_uuid UNIQUE (organizacao_id, client_uuid)
);

CREATE INDEX IF NOT EXISTS idx_atividades_org_id ON public.atividades (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_atividades_fazenda_id ON public.atividades (fazenda_id);
CREATE INDEX IF NOT EXISTS idx_atividades_talhao_id ON public.atividades (talhao_id) WHERE talhao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_atividades_talhao_safra_id ON public.atividades (talhao_safra_id) WHERE talhao_safra_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_atividades_safra_id ON public.atividades (safra_id) WHERE safra_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_atividades_lote_animal_id ON public.atividades (lote_animal_id) WHERE lote_animal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_atividades_maquina_id ON public.atividades (maquina_id) WHERE maquina_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_atividades_org_data ON public.atividades (organizacao_id, data_atividade DESC);
CREATE INDEX IF NOT EXISTS idx_atividades_org_tipo_status ON public.atividades (organizacao_id, tipo, status);

-- ----------------------------------------------------------------------------
-- 18. atividade_insumos
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.atividade_insumos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    atividade_id uuid NOT NULL REFERENCES public.atividades(id) ON DELETE CASCADE,
    insumo_id uuid NOT NULL REFERENCES public.insumos(id) ON DELETE RESTRICT,
    dose_por_ha numeric(14,4) CHECK (dose_por_ha IS NULL OR dose_por_ha >= 0),
    quantidade_total numeric(14,4) NOT NULL CHECK (quantidade_total > 0),
    custo_unitario_momento numeric(14,4) NOT NULL DEFAULT 0 CHECK (custo_unitario_momento >= 0),
    custo_total numeric(16,2) GENERATED ALWAYS AS (quantidade_total * custo_unitario_momento) STORED,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_atividade_insumos_org_id ON public.atividade_insumos (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_atividade_insumos_atividade_id ON public.atividade_insumos (atividade_id);
CREATE INDEX IF NOT EXISTS idx_atividade_insumos_insumo_id ON public.atividade_insumos (insumo_id);

-- ----------------------------------------------------------------------------
-- 19. movimentacoes_estoque
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.movimentacoes_estoque (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    insumo_id uuid NOT NULL REFERENCES public.insumos(id) ON DELETE CASCADE,
    tipo text NOT NULL CHECK (tipo IN ('entrada_nf', 'saida_atividade', 'ajuste_positivo', 'ajuste_negativo', 'devolucao')),
    quantidade numeric(14,4) NOT NULL CHECK (quantidade > 0),
    custo_unitario numeric(14,4) NOT NULL DEFAULT 0 CHECK (custo_unitario >= 0),
    valor_total numeric(16,2) NOT NULL DEFAULT 0 CHECK (valor_total >= 0),
    nota_fiscal_item_id uuid REFERENCES public.notas_fiscais_entrada_itens(id) ON DELETE SET NULL,
    atividade_insumo_id uuid REFERENCES public.atividade_insumos(id) ON DELETE SET NULL,
    observacao text,
    data_movimentacao timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_mov_estoque_nf_item
    ON public.movimentacoes_estoque (nota_fiscal_item_id)
    WHERE nota_fiscal_item_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mov_estoque_ativ_insumo
    ON public.movimentacoes_estoque (atividade_insumo_id)
    WHERE atividade_insumo_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_mov_estoque_org_id ON public.movimentacoes_estoque (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_mov_estoque_insumo_id ON public.movimentacoes_estoque (insumo_id);
CREATE INDEX IF NOT EXISTS idx_mov_estoque_org_data ON public.movimentacoes_estoque (organizacao_id, data_movimentacao DESC);
CREATE INDEX IF NOT EXISTS idx_mov_estoque_org_tipo ON public.movimentacoes_estoque (organizacao_id, tipo);

-- ----------------------------------------------------------------------------
-- 20. financeiro_lancamentos
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.financeiro_lancamentos (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organizacao_id uuid NOT NULL REFERENCES public.organizacoes(id) ON DELETE CASCADE,
    tipo text NOT NULL CHECK (tipo IN ('pagar', 'receber')),
    descricao text NOT NULL CHECK (char_length(btrim(descricao)) > 0),
    categoria text NOT NULL CHECK (char_length(btrim(categoria)) > 0),
    valor numeric(16,2) NOT NULL CHECK (valor > 0),
    data_emissao date NOT NULL DEFAULT CURRENT_DATE,
    data_vencimento date NOT NULL,
    data_liquidacao date,
    status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'pago', 'recebido', 'atrasado', 'cancelado')),
    forma_pagamento text,
    fornecedor_id uuid REFERENCES public.fornecedores(id) ON DELETE SET NULL,
    cliente_id uuid REFERENCES public.clientes(id) ON DELETE SET NULL,
    nota_fiscal_entrada_id uuid REFERENCES public.notas_fiscais_entrada(id) ON DELETE SET NULL,
    nf_emitida_numero text,
    nf_emitida_serie text,
    nf_emitida_chave text,
    nf_emitida_data date,
    quantidade_vendida numeric(14,4) CHECK (quantidade_vendida IS NULL OR quantidade_vendida >= 0),
    unidade_vendida text,
    centro_custo_tipo text NOT NULL DEFAULT 'administrativo' CHECK (centro_custo_tipo IN ('fazenda', 'talhao', 'cultura_safra', 'lote_animal', 'maquina', 'administrativo')),
    fazenda_id uuid REFERENCES public.fazendas(id) ON DELETE SET NULL,
    talhao_id uuid REFERENCES public.talhoes(id) ON DELETE SET NULL,
    talhao_safra_id uuid REFERENCES public.talhao_safras(id) ON DELETE SET NULL,
    lote_animal_id uuid REFERENCES public.lotes_animais(id) ON DELETE SET NULL,
    maquina_id uuid REFERENCES public.maquinas(id) ON DELETE SET NULL,
    observacoes text,
    created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_fin_org_id ON public.financeiro_lancamentos (organizacao_id);
CREATE INDEX IF NOT EXISTS idx_fin_org_vencimento ON public.financeiro_lancamentos (organizacao_id, data_vencimento);
CREATE INDEX IF NOT EXISTS idx_fin_org_tipo_status ON public.financeiro_lancamentos (organizacao_id, tipo, status);
CREATE INDEX IF NOT EXISTS idx_fin_fornecedor_id ON public.financeiro_lancamentos (fornecedor_id) WHERE fornecedor_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_cliente_id ON public.financeiro_lancamentos (cliente_id) WHERE cliente_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_nf_entrada_id ON public.financeiro_lancamentos (nota_fiscal_entrada_id) WHERE nota_fiscal_entrada_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_fazenda_id ON public.financeiro_lancamentos (fazenda_id) WHERE fazenda_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_talhao_id ON public.financeiro_lancamentos (talhao_id) WHERE talhao_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_talhao_safra_id ON public.financeiro_lancamentos (talhao_safra_id) WHERE talhao_safra_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_lote_animal_id ON public.financeiro_lancamentos (lote_animal_id) WHERE lote_animal_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_fin_maquina_id ON public.financeiro_lancamentos (maquina_id) WHERE maquina_id IS NOT NULL;
