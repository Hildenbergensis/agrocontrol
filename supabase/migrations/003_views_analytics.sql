-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 003: Views analíticas (todas com security_invoker = true)
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. vw_custo_por_talhao_safra
-- ----------------------------------------------------------------------------
-- Agregações feitas em CTEs separadas para evitar produto cartesiano entre
-- insumos, máquinas e lançamentos financeiros.
CREATE OR REPLACE VIEW public.vw_custo_por_talhao_safra
WITH (security_invoker = true) AS
WITH insumos_por_ts AS (
    SELECT
        a.talhao_safra_id,
        COALESCE(SUM(ai.custo_total), 0)::numeric(16,2) AS custo_insumos
    FROM public.atividades AS a
    INNER JOIN public.atividade_insumos AS ai
        ON ai.atividade_id = a.id
    WHERE a.talhao_safra_id IS NOT NULL
      AND a.status <> 'cancelada'
    GROUP BY a.talhao_safra_id
),
maquinas_por_ts AS (
    SELECT
        a.talhao_safra_id,
        COALESCE(
            SUM(
                CASE
                    WHEN COALESCE(a.custo_maquina, 0) > 0 THEN a.custo_maquina
                    ELSE COALESCE(a.horas_maquina, 0) * COALESCE(m.custo_hora_estimado, 0)
                END
            ),
            0
        )::numeric(16,2) AS custo_maquinas
    FROM public.atividades AS a
    LEFT JOIN public.maquinas AS m
        ON m.id = a.maquina_id
    WHERE a.talhao_safra_id IS NOT NULL
      AND a.status <> 'cancelada'
    GROUP BY a.talhao_safra_id
),
financeiro_por_ts AS (
    SELECT
        fl.talhao_safra_id,
        COALESCE(SUM(fl.valor) FILTER (WHERE fl.tipo = 'pagar'), 0)::numeric(16,2) AS custo_financeiro_direto,
        COALESCE(SUM(fl.valor) FILTER (WHERE fl.tipo = 'receber'), 0)::numeric(16,2) AS receita_total
    FROM public.financeiro_lancamentos AS fl
    WHERE fl.talhao_safra_id IS NOT NULL
      AND fl.status <> 'cancelado'
    GROUP BY fl.talhao_safra_id
),
base AS (
    SELECT
        ts.id AS talhao_safra_id,
        ts.organizacao_id,
        t.fazenda_id,
        f.nome AS fazenda_nome,
        ts.talhao_id,
        t.nome AS talhao_nome,
        t.codigo AS talhao_codigo,
        ts.safra_id,
        s.nome AS safra_nome,
        ts.cultura_id,
        c.nome AS cultura_nome,
        ts.unidade_producao,
        ts.area_plantada_ha,
        ts.producao_estimada,
        ts.producao_realizada,
        ts.status,
        COALESCE(i.custo_insumos, 0)::numeric(16,2) AS custo_insumos,
        COALESCE(mq.custo_maquinas, 0)::numeric(16,2) AS custo_maquinas,
        COALESCE(fn.custo_financeiro_direto, 0)::numeric(16,2) AS custo_financeiro_direto,
        (
            COALESCE(i.custo_insumos, 0)
            + COALESCE(mq.custo_maquinas, 0)
            + COALESCE(fn.custo_financeiro_direto, 0)
        )::numeric(16,2) AS custo_total,
        COALESCE(fn.receita_total, 0)::numeric(16,2) AS receita_total
    FROM public.talhao_safras AS ts
    INNER JOIN public.talhoes AS t ON t.id = ts.talhao_id
    INNER JOIN public.fazendas AS f ON f.id = t.fazenda_id
    INNER JOIN public.safras AS s ON s.id = ts.safra_id
    INNER JOIN public.culturas AS c ON c.id = ts.cultura_id
    LEFT JOIN insumos_por_ts AS i ON i.talhao_safra_id = ts.id
    LEFT JOIN maquinas_por_ts AS mq ON mq.talhao_safra_id = ts.id
    LEFT JOIN financeiro_por_ts AS fn ON fn.talhao_safra_id = ts.id
)
SELECT
    b.talhao_safra_id,
    b.organizacao_id,
    b.fazenda_id,
    b.fazenda_nome,
    b.talhao_id,
    b.talhao_nome,
    b.talhao_codigo,
    b.safra_id,
    b.safra_nome,
    b.cultura_id,
    b.cultura_nome,
    b.unidade_producao,
    b.area_plantada_ha,
    b.producao_estimada,
    b.producao_realizada,
    b.status,
    b.custo_insumos,
    b.custo_maquinas,
    b.custo_financeiro_direto,
    b.custo_total,
    round((b.custo_total / NULLIF(b.area_plantada_ha, 0))::numeric, 2) AS custo_por_hectare,
    round((b.custo_total / NULLIF(b.producao_estimada, 0))::numeric, 2) AS custo_por_unidade_estimada,
    round((b.custo_total / NULLIF(b.producao_realizada, 0))::numeric, 2) AS custo_por_unidade_realizada,
    b.receita_total,
    (b.receita_total - b.custo_total)::numeric(16,2) AS margem_bruta
FROM base AS b;

COMMENT ON VIEW public.vw_custo_por_talhao_safra IS
    'Custos (insumos, máquinas, financeiro direto), receita, margem bruta e indicadores por hectare/unidade para cada talhão-safra.';

-- ----------------------------------------------------------------------------
-- 2. vw_custo_por_lote_animal
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.vw_custo_por_lote_animal
WITH (security_invoker = true) AS
WITH manejo_por_lote AS (
    SELECT
        a.lote_animal_id,
        COALESCE(SUM(ai.custo_total), 0)::numeric(16,2) AS custo_insumos_manejo
    FROM public.atividades AS a
    INNER JOIN public.atividade_insumos AS ai
        ON ai.atividade_id = a.id
    WHERE a.lote_animal_id IS NOT NULL
      AND a.status <> 'cancelada'
    GROUP BY a.lote_animal_id
),
maquinas_por_lote AS (
    SELECT
        a.lote_animal_id,
        COALESCE(
            SUM(
                CASE
                    WHEN COALESCE(a.custo_maquina, 0) > 0 THEN a.custo_maquina
                    ELSE COALESCE(a.horas_maquina, 0) * COALESCE(m.custo_hora_estimado, 0)
                END
            ),
            0
        )::numeric(16,2) AS custo_maquinas
    FROM public.atividades AS a
    LEFT JOIN public.maquinas AS m
        ON m.id = a.maquina_id
    WHERE a.lote_animal_id IS NOT NULL
      AND a.status <> 'cancelada'
    GROUP BY a.lote_animal_id
),
financeiro_por_lote AS (
    SELECT
        fl.lote_animal_id,
        COALESCE(SUM(fl.valor) FILTER (WHERE fl.tipo = 'pagar'), 0)::numeric(16,2) AS custo_financeiro_direto,
        COALESCE(SUM(fl.valor) FILTER (WHERE fl.tipo = 'receber'), 0)::numeric(16,2) AS receita_total
    FROM public.financeiro_lancamentos AS fl
    WHERE fl.lote_animal_id IS NOT NULL
      AND fl.status <> 'cancelado'
    GROUP BY fl.lote_animal_id
),
base AS (
    SELECT
        la.id AS lote_animal_id,
        la.organizacao_id,
        la.fazenda_id,
        f.nome AS fazenda_nome,
        la.talhao_id,
        t.nome AS talhao_nome,
        la.safra_id,
        s.nome AS safra_nome,
        la.nome,
        la.especie,
        la.raca,
        la.quantidade_cabecas,
        la.peso_medio_kg,
        la.producao_unidade,
        la.producao_acumulada,
        la.status,
        COALESCE(mp.custo_insumos_manejo, 0)::numeric(16,2) AS custo_insumos_manejo,
        COALESCE(mq.custo_maquinas, 0)::numeric(16,2) AS custo_maquinas,
        COALESCE(fn.custo_financeiro_direto, 0)::numeric(16,2) AS custo_financeiro_direto,
        (
            COALESCE(mp.custo_insumos_manejo, 0)
            + COALESCE(mq.custo_maquinas, 0)
            + COALESCE(fn.custo_financeiro_direto, 0)
        )::numeric(16,2) AS custo_total,
        COALESCE(fn.receita_total, 0)::numeric(16,2) AS receita_total
    FROM public.lotes_animais AS la
    INNER JOIN public.fazendas AS f ON f.id = la.fazenda_id
    LEFT JOIN public.talhoes AS t ON t.id = la.talhao_id
    LEFT JOIN public.safras AS s ON s.id = la.safra_id
    LEFT JOIN manejo_por_lote AS mp ON mp.lote_animal_id = la.id
    LEFT JOIN maquinas_por_lote AS mq ON mq.lote_animal_id = la.id
    LEFT JOIN financeiro_por_lote AS fn ON fn.lote_animal_id = la.id
)
SELECT
    b.lote_animal_id,
    b.organizacao_id,
    b.fazenda_id,
    b.fazenda_nome,
    b.talhao_id,
    b.talhao_nome,
    b.safra_id,
    b.safra_nome,
    b.nome,
    b.especie,
    b.raca,
    b.quantidade_cabecas,
    b.peso_medio_kg,
    b.producao_unidade,
    b.producao_acumulada,
    b.status,
    b.custo_insumos_manejo,
    b.custo_maquinas,
    b.custo_financeiro_direto,
    b.custo_total,
    round((b.custo_total / NULLIF(b.quantidade_cabecas, 0))::numeric, 2) AS custo_por_cabeca,
    round((b.custo_total / NULLIF(b.producao_acumulada, 0))::numeric, 2) AS custo_por_unidade_producao,
    b.receita_total,
    (b.receita_total - b.custo_total)::numeric(16,2) AS margem_bruta
FROM base AS b;

COMMENT ON VIEW public.vw_custo_por_lote_animal IS
    'Custos de insumos de manejo, máquinas e financeiro direto, receita, margem bruta e custo por cabeça/unidade produzida por lote animal.';

-- ----------------------------------------------------------------------------
-- 3. vw_calendario_eventos
-- ----------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.vw_calendario_eventos
WITH (security_invoker = true) AS
SELECT
    ('fin:' || fl.id::text) AS id,
    fl.organizacao_id,
    fl.fazenda_id,
    fl.data_vencimento AS data_evento,
    fl.descricao AS titulo,
    CONCAT_WS(
        ' • ',
        fl.categoria,
        COALESCE(forn.nome_fantasia, forn.nome_razao_social, cli.nome_razao_social)
    ) AS subtitulo,
    fl.tipo::text AS tipo,
    fl.valor::numeric(16,2) AS valor,
    fl.status::text AS status,
    fl.id AS origem_id,
    'financeiro'::text AS origem_tipo
FROM public.financeiro_lancamentos AS fl
LEFT JOIN public.fornecedores AS forn ON forn.id = fl.fornecedor_id
LEFT JOIN public.clientes AS cli ON cli.id = fl.cliente_id
WHERE fl.status <> 'cancelado'

UNION ALL

SELECT
    ('atv:' || a.id::text) AS id,
    a.organizacao_id,
    a.fazenda_id,
    a.data_atividade AS data_evento,
    a.titulo,
    CONCAT_WS(
        ' • ',
        f.nome,
        t.nome,
        la.nome,
        a.operador_nome
    ) AS subtitulo,
    CASE a.tipo
        WHEN 'pulverizacao_defensivo' THEN 'defensivo'
        WHEN 'adubacao' THEN 'adubo'
        WHEN 'manejo_animal' THEN 'manejo_animal'
        ELSE 'outra_atividade'
    END::text AS tipo,
    NULL::numeric(16,2) AS valor,
    a.status::text AS status,
    a.id AS origem_id,
    'atividade'::text AS origem_tipo
FROM public.atividades AS a
INNER JOIN public.fazendas AS f ON f.id = a.fazenda_id
LEFT JOIN public.talhoes AS t ON t.id = a.talhao_id
LEFT JOIN public.lotes_animais AS la ON la.id = a.lote_animal_id
WHERE a.status <> 'cancelada';

COMMENT ON VIEW public.vw_calendario_eventos IS
    'União tipada de vencimentos financeiros (pagar/receber) e atividades operacionais (defensivo, adubo, manejo_animal, outra_atividade), excluindo registros cancelados.';
