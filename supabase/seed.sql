-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Seed de Exemplo: Sítio Boa Esperança — Piracicaba/SP
-- ============================================================================
-- ATENÇÃO:
--   1. Este seed NÃO deve ser executado em produção sem revisão.
--   2. Ele requer uma organização existente em `public.organizacoes`.
--      Antes de rodar:
--        a) Crie sua conta no app (ou Supabase Auth) e conclua o onboarding
--           (que chama `public.criar_organizacao_inicial`), OU
--        b) Substitua `v_org_id` abaixo pelo UUID real da sua organização.
--   3. As inserções em `notas_fiscais_entrada_itens` e `atividade_insumos`
--      acionam automaticamente os triggers de estoque e custo médio ponderado.
-- ============================================================================

DO $$
DECLARE
    -- Substitua por um UUID específico se desejar direcionar o seed:
    v_org_id uuid := NULL;

    -- IDs gerados / capturados para relacionamentos
    v_fazenda_id uuid;
    v_talhao_soja_id uuid;
    v_talhao_milho_id uuid;
    v_talhao_cafe_id uuid;
    v_talhao_pasto_id uuid;

    v_safra_atual_id uuid;
    v_safra_ant_id uuid;

    v_cult_soja_id uuid;
    v_cult_milho_id uuid;
    v_cult_cafe_id uuid;
    v_cult_pasto_id uuid;

    v_ts_soja_id uuid;
    v_ts_milho_id uuid;
    v_ts_cafe_id uuid;
    v_ts_pasto_id uuid;

    v_lote_corte_id uuid;
    v_lote_leite_id uuid;

    v_forn_coplacana_id uuid;
    v_forn_agropiracicaba_id uuid;
    v_forn_autoposto_id uuid;
    v_forn_vet_id uuid;

    v_cli_coop_id uuid;
    v_cli_laticinio_id uuid;
    v_cli_frigorifico_id uuid;

    v_maq_trator_id uuid;
    v_maq_pulv_id uuid;
    v_maq_colheit_id uuid;
    v_maq_ordenha_id uuid;

    v_ins_glifosato_id uuid;
    v_ins_fungicida_id uuid;
    v_ins_npk_id uuid;
    v_ins_ureia_id uuid;
    v_ins_sem_soja_id uuid;
    v_ins_sem_milho_id uuid;
    v_ins_diesel_id uuid;
    v_ins_racao_id uuid;
    v_ins_ivermectina_id uuid;
    v_ins_sal_id uuid;

    v_cot1_id uuid;
    v_cot2_id uuid;

    v_nf1_id uuid;
    v_nf2_id uuid;

    v_atv_plantio_soja_id uuid;
    v_atv_pulv_soja_id uuid;
    v_atv_adub_milho_id uuid;
    v_atv_pulv_cafe_id uuid;
    v_atv_manejo_corte_id uuid;
    v_atv_manejo_leite_id uuid;
    v_atv_preparo_id uuid;
    v_atv_manut_id uuid;
BEGIN
    IF v_org_id IS NULL THEN
        SELECT o.id INTO v_org_id
          FROM public.organizacoes AS o
         ORDER BY o.created_at ASC
         LIMIT 1;
    END IF;

    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'Nenhuma organização encontrada. Crie uma organização primeiro (via app ou RPC public.criar_organizacao_inicial) ou defina v_org_id explicitamente no início deste arquivo.';
    END IF;

    -- Evita duplicação caso o seed seja executado novamente na mesma organização
    IF EXISTS (
        SELECT 1 FROM public.fazendas
         WHERE organizacao_id = v_org_id
           AND nome = 'Sítio Boa Esperança'
    ) THEN
        RAISE NOTICE 'Seed já aplicado para a organização % (fazenda Sítio Boa Esperança existente). Abortando sem alterações.', v_org_id;
        RETURN;
    END IF;

    -- 1. Fazenda
    INSERT INTO public.fazendas (
        organizacao_id, nome, codigo_car, municipio, uf, area_total_ha,
        latitude, longitude, poligono_geojson, observacoes
    )
    VALUES (
        v_org_id,
        'Sítio Boa Esperança',
        'SP-3538709-A1B2C3D4E5F678901234567890123456',
        'Piracicaba',
        'SP',
        85.5000,
        -22.7253000,
        -47.6492000,
        '{"type":"Polygon","coordinates":[[[-47.6540,-22.7210],[-47.6440,-22.7210],[-47.6440,-22.7295],[-47.6540,-22.7295],[-47.6540,-22.7210]]]}'::jsonb,
        'Propriedade familiar com lavoura de grãos, café arábica e pecuária mista.'
    )
    RETURNING id INTO v_fazenda_id;

    -- 2. Talhões (polígonos GeoJSON próximos a Piracicaba/SP)
    INSERT INTO public.talhoes (organizacao_id, fazenda_id, nome, codigo, area_ha, tipo_uso, cor_mapa, poligono_geojson)
    VALUES (
        v_org_id, v_fazenda_id, 'Talhão Norte — Soja', 'T-01', 28.0000, 'lavoura', '#16a34a',
        '{"type":"Polygon","coordinates":[[[-47.6535,-22.7215],[-47.6490,-22.7215],[-47.6490,-22.7250],[-47.6535,-22.7250],[-47.6535,-22.7215]]]}'::jsonb
    ) RETURNING id INTO v_talhao_soja_id;

    INSERT INTO public.talhoes (organizacao_id, fazenda_id, nome, codigo, area_ha, tipo_uso, cor_mapa, poligono_geojson)
    VALUES (
        v_org_id, v_fazenda_id, 'Talhão Leste — Milho', 'T-02', 20.5000, 'lavoura', '#eab308',
        '{"type":"Polygon","coordinates":[[[-47.6488,-22.7215],[-47.6445,-22.7215],[-47.6445,-22.7250],[-47.6488,-22.7250],[-47.6488,-22.7215]]]}'::jsonb
    ) RETURNING id INTO v_talhao_milho_id;

    INSERT INTO public.talhoes (organizacao_id, fazenda_id, nome, codigo, area_ha, tipo_uso, cor_mapa, poligono_geojson)
    VALUES (
        v_org_id, v_fazenda_id, 'Talhão Morro — Café', 'T-03', 12.0000, 'lavoura', '#92400e',
        '{"type":"Polygon","coordinates":[[[-47.6535,-22.7252],[-47.6490,-22.7252],[-47.6490,-22.7285],[-47.6535,-22.7285],[-47.6535,-22.7252]]]}'::jsonb
    ) RETURNING id INTO v_talhao_cafe_id;

    INSERT INTO public.talhoes (organizacao_id, fazenda_id, nome, codigo, area_ha, tipo_uso, cor_mapa, poligono_geojson)
    VALUES (
        v_org_id, v_fazenda_id, 'Pasto Baixada — Braquiária', 'T-04', 25.0000, 'pastagem', '#059669',
        '{"type":"Polygon","coordinates":[[[-47.6488,-22.7252],[-47.6445,-22.7252],[-47.6445,-22.7285],[-47.6488,-22.7285],[-47.6488,-22.7252]]]}'::jsonb
    ) RETURNING id INTO v_talhao_pasto_id;

    -- 3. Safras
    INSERT INTO public.safras (organizacao_id, nome, data_inicio, data_fim, ativa)
    VALUES (v_org_id, 'Safra 2025/26', DATE '2025-09-01', DATE '2026-08-31', true)
    RETURNING id INTO v_safra_atual_id;

    INSERT INTO public.safras (organizacao_id, nome, data_inicio, data_fim, ativa)
    VALUES (v_org_id, 'Safra 2024/25', DATE '2024-09-01', DATE '2025-08-31', false)
    RETURNING id INTO v_safra_ant_id;

    -- 4. Culturas
    INSERT INTO public.culturas (organizacao_id, nome, categoria, unidade_producao, peso_saca_kg)
    VALUES (v_org_id, 'Soja', 'graos', 'saca', 60) RETURNING id INTO v_cult_soja_id;

    INSERT INTO public.culturas (organizacao_id, nome, categoria, unidade_producao, peso_saca_kg)
    VALUES (v_org_id, 'Milho Safrinha', 'graos', 'saca', 60) RETURNING id INTO v_cult_milho_id;

    INSERT INTO public.culturas (organizacao_id, nome, categoria, unidade_producao, peso_saca_kg)
    VALUES (v_org_id, 'Café Arábica', 'perene', 'saca', 60) RETURNING id INTO v_cult_cafe_id;

    INSERT INTO public.culturas (organizacao_id, nome, categoria, unidade_producao, peso_saca_kg)
    VALUES (v_org_id, 'Pastagem Braquiária', 'pastagem', 'ton', 1000) RETURNING id INTO v_cult_pasto_id;

    -- 5. Talhão x Safra x Cultura
    INSERT INTO public.talhao_safras (
        organizacao_id, talhao_id, safra_id, cultura_id, area_plantada_ha,
        data_plantio, data_colheita_prevista, producao_estimada, producao_realizada,
        unidade_producao, status
    )
    VALUES (
        v_org_id, v_talhao_soja_id, v_safra_atual_id, v_cult_soja_id, 28.0000,
        DATE '2025-10-15', DATE '2026-02-20', 1820, 0, 'saca', 'em_andamento'
    ) RETURNING id INTO v_ts_soja_id;

    INSERT INTO public.talhao_safras (
        organizacao_id, talhao_id, safra_id, cultura_id, area_plantada_ha,
        data_plantio, data_colheita_prevista, producao_estimada, producao_realizada,
        unidade_producao, status
    )
    VALUES (
        v_org_id, v_talhao_milho_id, v_safra_atual_id, v_cult_milho_id, 20.5000,
        DATE '2026-01-20', DATE '2026-06-15', 1640, 0, 'saca', 'em_andamento'
    ) RETURNING id INTO v_ts_milho_id;

    INSERT INTO public.talhao_safras (
        organizacao_id, talhao_id, safra_id, cultura_id, area_plantada_ha,
        data_plantio, data_colheita_prevista, data_colheita_real, producao_estimada, producao_realizada,
        unidade_producao, status
    )
    VALUES (
        v_org_id, v_talhao_cafe_id, v_safra_atual_id, v_cult_cafe_id, 12.0000,
        DATE '2020-03-10', DATE '2026-05-30', NULL, 420, 390, 'saca', 'colhida'
    ) RETURNING id INTO v_ts_cafe_id;

    INSERT INTO public.talhao_safras (
        organizacao_id, talhao_id, safra_id, cultura_id, area_plantada_ha,
        data_plantio, data_colheita_prevista, producao_estimada, producao_realizada,
        unidade_producao, status
    )
    VALUES (
        v_org_id, v_talhao_pasto_id, v_safra_atual_id, v_cult_pasto_id, 25.0000,
        DATE '2022-01-01', NULL, 120, 0, 'ton', 'em_andamento'
    ) RETURNING id INTO v_ts_pasto_id;

    -- 6. Lotes Animais
    INSERT INTO public.lotes_animais (
        organizacao_id, fazenda_id, talhao_id, safra_id, nome, especie, raca,
        quantidade_cabecas, peso_medio_kg, producao_unidade, producao_acumulada, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_pasto_id, v_safra_atual_id,
        'Lote Nelore Engorda 2026', 'bovino_corte', 'Nelore',
        36, 435.00, 'arroba', 520.00, 'ativo', 'Recria e terminação a pasto com suplementação mineral.'
    ) RETURNING id INTO v_lote_corte_id;

    INSERT INTO public.lotes_animais (
        organizacao_id, fazenda_id, talhao_id, safra_id, nome, especie, raca,
        quantidade_cabecas, peso_medio_kg, producao_unidade, producao_acumulada, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_pasto_id, v_safra_atual_id,
        'Vacas Leiteiras Girolando', 'bovino_leite', 'Girolando',
        18, 520.00, 'litro', 18400.00, 'ativo', 'Ordenha mecânica diária (média 16 L/vaca/dia).'
    ) RETURNING id INTO v_lote_leite_id;

    -- 7. Fornecedores
    INSERT INTO public.fornecedores (organizacao_id, nome_razao_social, nome_fantasia, cpf_cnpj, email, telefone, cidade, uf, categoria)
    VALUES (v_org_id, 'Coplacana Cooperativa dos Plantadores de Cana', 'Coplacana Insumos', '54.321.987/0001-10', 'compras@coplacana-exemplo.com.br', '(19) 3401-1000', 'Piracicaba', 'SP', 'defensivos_adubos')
    RETURNING id INTO v_forn_coplacana_id;

    INSERT INTO public.fornecedores (organizacao_id, nome_razao_social, nome_fantasia, cpf_cnpj, email, telefone, cidade, uf, categoria)
    VALUES (v_org_id, 'AgroPiracicaba Sementes e Fertilizantes Ltda', 'AgroPiracicaba', '12.345.678/0001-55', 'vendas@agropiracicaba-exemplo.com.br', '(19) 3422-4500', 'Piracicaba', 'SP', 'sementes')
    RETURNING id INTO v_forn_agropiracicaba_id;

    INSERT INTO public.fornecedores (organizacao_id, nome_razao_social, nome_fantasia, cpf_cnpj, email, telefone, cidade, uf, categoria)
    VALUES (v_org_id, 'Auto Posto Rodovia do Açúcar Ltda', 'Posto do Açúcar', '23.456.789/0001-88', 'faturamento@postodoacucar-exemplo.com.br', '(19) 3433-2200', 'Piracicaba', 'SP', 'combustivel')
    RETURNING id INTO v_forn_autoposto_id;

    INSERT INTO public.fornecedores (organizacao_id, nome_razao_social, nome_fantasia, cpf_cnpj, email, telefone, cidade, uf, categoria)
    VALUES (v_org_id, 'AgroVet Campos Gerais Ltda', 'AgroVet Piracicaba', '34.567.890/0001-22', 'pedidos@agrovet-exemplo.com.br', '(19) 3411-7890', 'Piracicaba', 'SP', 'pecuaria')
    RETURNING id INTO v_forn_vet_id;

    -- 8. Clientes
    INSERT INTO public.clientes (organizacao_id, nome_razao_social, cpf_cnpj, inscricao_estadual, email, telefone, cidade, uf, tipo)
    VALUES (v_org_id, 'Cooperativa de Grãos do Interior Paulista', '45.678.901/0001-33', '535.123.456.789', 'recebimento@coopgraos-exemplo.com.br', '(19) 3444-1200', 'Piracicaba', 'SP', 'cooperativa')
    RETURNING id INTO v_cli_coop_id;

    INSERT INTO public.clientes (organizacao_id, nome_razao_social, cpf_cnpj, inscricao_estadual, email, telefone, cidade, uf, tipo)
    VALUES (v_org_id, 'Laticínios Serra Azul Ltda', '56.789.012/0001-44', '535.234.567.890', 'compras@serraazul-exemplo.com.br', '(19) 3455-3300', 'Rio das Pedras', 'SP', 'industria')
    RETURNING id INTO v_cli_laticinio_id;

    INSERT INTO public.clientes (organizacao_id, nome_razao_social, cpf_cnpj, inscricao_estadual, email, telefone, cidade, uf, tipo)
    VALUES (v_org_id, 'Frigorífico Vale Verde S/A', '67.890.123/0001-66', '535.345.678.901', 'gado@valeverde-exemplo.com.br', '(19) 3466-9900', 'Capivari', 'SP', 'frigorifico')
    RETURNING id INTO v_cli_frigorifico_id;

    -- 9. Máquinas
    INSERT INTO public.maquinas (organizacao_id, fazenda_id, nome, tipo, marca_modelo, ano, placa_serie, horimetro_atual, custo_hora_estimado, status)
    VALUES (v_org_id, v_fazenda_id, 'Trator Massey Ferguson 4292', 'trator', 'MF 4292 4x4', 2021, 'MF4292-084', 1850.5, 145.00, 'operacional')
    RETURNING id INTO v_maq_trator_id;

    INSERT INTO public.maquinas (organizacao_id, fazenda_id, nome, tipo, marca_modelo, ano, placa_serie, horimetro_atual, custo_hora_estimado, status)
    VALUES (v_org_id, v_fazenda_id, 'Pulverizador Jacto Condor 800', 'pulverizador', 'Jacto Condor 800 AM18', 2020, 'JC800-112', 640.0, 95.00, 'operacional')
    RETURNING id INTO v_maq_pulv_id;

    INSERT INTO public.maquinas (organizacao_id, fazenda_id, nome, tipo, marca_modelo, ano, placa_serie, horimetro_atual, custo_hora_estimado, status)
    VALUES (v_org_id, v_fazenda_id, 'Colheitadeira John Deere S430', 'colheitadeira', 'JD S430', 2019, 'JDS430-019', 1420.0, 320.00, 'operacional')
    RETURNING id INTO v_maq_colheit_id;

    INSERT INTO public.maquinas (organizacao_id, fazenda_id, nome, tipo, marca_modelo, ano, placa_serie, horimetro_atual, custo_hora_estimado, status)
    VALUES (v_org_id, v_fazenda_id, 'Ordenhadeira Canalizada 4 conjuntos', 'ordenha', 'DeLaval 4C', 2022, 'DL4C-202', 2100.0, 38.00, 'operacional')
    RETURNING id INTO v_maq_ordenha_id;

    -- 10. Insumos (estoque inicial zero nos itens movimentados pelas NFs de seed;
    --     os triggers atualizarão estoque_atual e custo_medio automaticamente)
    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Herbicida Glifosato 480 SL', 'DEF-001', 'defensivo', 'L', 0, 20, 0, 'Glifosato', 15)
    RETURNING id INTO v_ins_glifosato_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Fungicida Azoxistrobina + Ciproconazol', 'DEF-002', 'defensivo', 'L', 12, 15, 165.00, 'Azoxistrobina + Ciproconazol', 30)
    RETURNING id INTO v_ins_fungicida_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Adubo NPK 04-14-08', 'ADU-001', 'adubo', 'kg', 0, 1000, 0, 'N-P-K 04-14-08', 0)
    RETURNING id INTO v_ins_npk_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Ureia Agrícola 45% N', 'ADU-002', 'adubo', 'kg', 1800, 500, 3.45, 'Nitrogênio 45%', 0)
    RETURNING id INTO v_ins_ureia_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Semente de Soja RR Intacta', 'SEM-001', 'semente', 'saca', 48, 10, 410.00, NULL, 0)
    RETURNING id INTO v_ins_sem_soja_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Semente de Milho Híbrido', 'SEM-002', 'semente', 'saca', 26, 8, 560.00, NULL, 0)
    RETURNING id INTO v_ins_sem_milho_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Óleo Diesel S10', 'CMB-001', 'combustivel', 'L', 320, 400, 6.18, NULL, 0)
    RETURNING id INTO v_ins_diesel_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Ração Proteica 22% PB', 'RAC-001', 'racao', 'kg', 0, 600, 0, NULL, 0)
    RETURNING id INTO v_ins_racao_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Ivermectina 1% Injetável', 'VET-001', 'medicamento_vet', 'dose', 140, 40, 4.80, 'Ivermectina', 35)
    RETURNING id INTO v_ins_ivermectina_id;

    INSERT INTO public.insumos (organizacao_id, nome, codigo_interno, categoria, unidade, estoque_atual, estoque_minimo, custo_medio, principio_ativo, carencia_dias)
    VALUES (v_org_id, 'Sal Mineral 80g P', 'RAC-002', 'racao', 'saca', 22, 6, 98.00, NULL, 0)
    RETURNING id INTO v_ins_sal_id;

    -- 11. Cotações / Pedidos
    INSERT INTO public.cotacoes (
        organizacao_id, numero_sequencial, tipo, fazenda_id, fornecedor_id,
        data_emissao, validade_dias, prazo_entrega, condicao_pagamento,
        status, email_destinatario, assunto_email, valor_total_estimado, observacoes
    )
    VALUES (
        v_org_id, 0, 'pedido', v_fazenda_id, v_forn_coplacana_id,
        DATE '2026-01-05', 10, '5 dias úteis', '30/60 dias',
        'recebida', 'compras@coplacana-exemplo.com.br',
        'Pedido #1 - Defensivos e NPK - Sítio Boa Esperança',
        18600.00, 'Entrega na sede do sítio.'
    ) RETURNING id INTO v_cot1_id;

    INSERT INTO public.cotacao_itens (organizacao_id, cotacao_id, insumo_id, descricao, unidade, quantidade, valor_unitario)
    VALUES
        (v_org_id, v_cot1_id, v_ins_glifosato_id, 'Herbicida Glifosato 480 SL (galão 20L)', 'L', 80, 32.50),
        (v_org_id, v_cot1_id, v_ins_npk_id, 'Adubo NPK 04-14-08 (granel/big bag)', 'kg', 5000, 3.20);

    INSERT INTO public.cotacoes (
        organizacao_id, numero_sequencial, tipo, fazenda_id, fornecedor_id,
        data_emissao, validade_dias, prazo_entrega, condicao_pagamento,
        status, email_destinatario, assunto_email, valor_total_estimado, observacoes
    )
    VALUES (
        v_org_id, 0, 'cotacao', v_fazenda_id, v_forn_autoposto_id,
        DATE '2026-02-10', 7, 'Imediato', 'À vista / PIX',
        'enviada', 'faturamento@postodoacucar-exemplo.com.br',
        'Cotação #2 - Óleo Diesel S10 - Sítio Boa Esperança',
        6150.00, 'Reposição de estoque crítico do tanque.'
    ) RETURNING id INTO v_cot2_id;

    INSERT INTO public.cotacao_itens (organizacao_id, cotacao_id, insumo_id, descricao, unidade, quantidade, valor_unitario)
    VALUES
        (v_org_id, v_cot2_id, v_ins_diesel_id, 'Óleo Diesel S10', 'L', 1000, 6.15);

    -- 12. Notas Fiscais de Entrada (triggers geram movimentações + custo médio)
    INSERT INTO public.notas_fiscais_entrada (
        organizacao_id, fazenda_id, fornecedor_id, cotacao_id, numero_nf, serie,
        chave_acesso, data_emissao, data_entrada, valor_total, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_forn_coplacana_id, v_cot1_id, '00045821', '1',
        '35260154321987000110550010000458211234567890',
        DATE '2026-01-08', DATE '2026-01-10', 18600.00,
        'Compra de defensivo e adubo para safra 2025/26.'
    ) RETURNING id INTO v_nf1_id;

    INSERT INTO public.notas_fiscais_entrada_itens (
        organizacao_id, nota_fiscal_id, insumo_id, quantidade, valor_unitario, lote_fabricante, data_validade
    )
    VALUES
        (v_org_id, v_nf1_id, v_ins_glifosato_id, 80, 32.50, 'LT-2026-GL09', DATE '2028-01-08'),
        (v_org_id, v_nf1_id, v_ins_npk_id, 5000, 3.20, 'LT-2026-NPK44', DATE '2027-06-30');

    INSERT INTO public.notas_fiscais_entrada (
        organizacao_id, fazenda_id, fornecedor_id, cotacao_id, numero_nf, serie,
        chave_acesso, data_emissao, data_entrada, valor_total, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_forn_vet_id, NULL, '00019204', '1',
        '35260134567890000122550010000192041098765432',
        DATE '2026-01-18', DATE '2026-01-19', 5160.00,
        'Ração proteica para vacas leiteiras e engorda.'
    ) RETURNING id INTO v_nf2_id;

    INSERT INTO public.notas_fiscais_entrada_itens (
        organizacao_id, nota_fiscal_id, insumo_id, quantidade, valor_unitario, lote_fabricante, data_validade
    )
    VALUES
        (v_org_id, v_nf2_id, v_ins_racao_id, 2400, 2.15, 'LT-RAC-0126', DATE '2026-07-18');

    -- 13. Atividades de Campo & Insumos Consumidos (triggers dão baixa no estoque)
    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, talhao_safra_id, safra_id, maquina_id,
        tipo, titulo, data_atividade, area_aplicada_ha, horas_maquina, custo_maquina,
        operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_soja_id, v_ts_soja_id, v_safra_atual_id, v_maq_trator_id,
        'plantio', 'Plantio Soja Talhão Norte', DATE '2025-10-15', 28.0, 14.0, 2030.00,
        'João Carlos', 'concluida', 'Espaçamento 45 cm, boa umidade.'
    ) RETURNING id INTO v_atv_plantio_soja_id;

    INSERT INTO public.atividade_insumos (organizacao_id, atividade_id, insumo_id, dose_por_ha, quantidade_total, custo_unitario_momento)
    VALUES
        (v_org_id, v_atv_plantio_soja_id, v_ins_sem_soja_id, 1.0, 28, 0),
        (v_org_id, v_atv_plantio_soja_id, v_ins_npk_id, 120.0, 3360, 0);

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, talhao_safra_id, safra_id, maquina_id,
        tipo, titulo, data_atividade, area_aplicada_ha, horas_maquina, custo_maquina,
        operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_soja_id, v_ts_soja_id, v_safra_atual_id, v_maq_pulv_id,
        'pulverizacao_defensivo', 'Pulverização Dessecação / Controle Soja', DATE '2026-01-22', 28.0, 6.5, 617.50,
        'João Carlos', 'concluida', 'Aplicação matinal com vento fraco.'
    ) RETURNING id INTO v_atv_pulv_soja_id;

    INSERT INTO public.atividade_insumos (organizacao_id, atividade_id, insumo_id, dose_por_ha, quantidade_total, custo_unitario_momento)
    VALUES
        (v_org_id, v_atv_pulv_soja_id, v_ins_glifosato_id, 2.0, 56, 0);

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, talhao_safra_id, safra_id, maquina_id,
        tipo, titulo, data_atividade, area_aplicada_ha, horas_maquina, custo_maquina,
        operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_milho_id, v_ts_milho_id, v_safra_atual_id, v_maq_trator_id,
        'adubacao', 'Adubação de Cobertura — Milho Safrinha', DATE '2026-02-14', 20.5, 5.0, 725.00,
        'Lucas Souza', 'planejada', 'Ureia em cobertura estágio V4.'
    ) RETURNING id INTO v_atv_adub_milho_id;

    INSERT INTO public.atividade_insumos (organizacao_id, atividade_id, insumo_id, dose_por_ha, quantidade_total, custo_unitario_momento)
    VALUES
        (v_org_id, v_atv_adub_milho_id, v_ins_ureia_id, 80.0, 1640, 0);

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, talhao_safra_id, safra_id, maquina_id,
        tipo, titulo, data_atividade, area_aplicada_ha, horas_maquina, custo_maquina,
        operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_cafe_id, v_ts_cafe_id, v_safra_atual_id, v_maq_pulv_id,
        'pulverizacao_defensivo', 'Pulverização Fungicida — Café Arábica', DATE '2026-02-18', 12.0, 4.0, 380.00,
        'João Carlos', 'planejada', 'Prevenção de ferrugem do cafeeiro.'
    ) RETURNING id INTO v_atv_pulv_cafe_id;

    INSERT INTO public.atividade_insumos (organizacao_id, atividade_id, insumo_id, dose_por_ha, quantidade_total, custo_unitario_momento)
    VALUES
        (v_org_id, v_atv_pulv_cafe_id, v_ins_fungicida_id, 0.5, 6, 0);

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, safra_id, lote_animal_id,
        tipo, titulo, data_atividade, operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_pasto_id, v_safra_atual_id, v_lote_corte_id,
        'manejo_animal', 'Vermifugação e Sal Mineral — Nelore', DATE '2026-01-28',
        'Lucas Souza', 'concluida', 'Aplicação em tronco de contenção.'
    ) RETURNING id INTO v_atv_manejo_corte_id;

    INSERT INTO public.atividade_insumos (organizacao_id, atividade_id, insumo_id, dose_por_ha, quantidade_total, custo_unitario_momento)
    VALUES
        (v_org_id, v_atv_manejo_corte_id, v_ins_ivermectina_id, NULL, 36, 0),
        (v_org_id, v_atv_manejo_corte_id, v_ins_sal_id, NULL, 4, 0);

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, safra_id, lote_animal_id, maquina_id,
        tipo, titulo, data_atividade, horas_maquina, custo_maquina,
        operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_pasto_id, v_safra_atual_id, v_lote_leite_id, v_maq_ordenha_id,
        'manejo_animal', 'Suplementação Ração Proteica — Vacas Leiteiras', DATE '2026-02-01',
        2.0, 76.00, 'Maria Clara', 'concluida', 'Fornecimento no cocho pós-ordenha.'
    ) RETURNING id INTO v_atv_manejo_leite_id;

    INSERT INTO public.atividade_insumos (organizacao_id, atividade_id, insumo_id, dose_por_ha, quantidade_total, custo_unitario_momento)
    VALUES
        (v_org_id, v_atv_manejo_leite_id, v_ins_racao_id, NULL, 900, 0);

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, talhao_id, talhao_safra_id, safra_id, maquina_id,
        tipo, titulo, data_atividade, area_aplicada_ha, horas_maquina, custo_maquina,
        operador_nome, status
    )
    VALUES (
        v_org_id, v_fazenda_id, v_talhao_milho_id, v_ts_milho_id, v_safra_atual_id, v_maq_trator_id,
        'preparo_solo', 'Gradeação e Correção — Milho', DATE '2026-01-12', 20.5, 8.5, 1232.50,
        'João Carlos', 'concluida'
    ) RETURNING id INTO v_atv_preparo_id;

    INSERT INTO public.atividades (
        organizacao_id, fazenda_id, maquina_id,
        tipo, titulo, data_atividade, horas_maquina, custo_maquina,
        operador_nome, status, observacoes
    )
    VALUES (
        v_org_id, v_fazenda_id, v_maq_colheit_id,
        'manutencao_maquina', 'Revisão Pré-Colheita John Deere S430', DATE '2026-02-22', 0, 0,
        'João Carlos', 'planejada', 'Troca de correias, filtros e lubrificação geral.'
    ) RETURNING id INTO v_atv_manut_id;

    -- 14. Financeiro (Contas a Pagar e a Receber com centro de custo e registro de NF emitida)
    INSERT INTO public.financeiro_lancamentos (
        organizacao_id, tipo, descricao, categoria, valor, data_emissao, data_vencimento, data_liquidacao,
        status, forma_pagamento, fornecedor_id, nota_fiscal_entrada_id,
        centro_custo_tipo, fazenda_id, talhao_id, talhao_safra_id
    )
    VALUES
        (v_org_id, 'pagar', 'NF 45821 - Parcela 1/2 Defensivos/NPK (Coplacana)', 'Insumos Agrícolas', 9300.00, DATE '2026-01-10', DATE '2026-02-09', DATE '2026-02-09', 'pago', 'Boleto Bancário', v_forn_coplacana_id, v_nf1_id, 'cultura_safra', v_fazenda_id, v_talhao_soja_id, v_ts_soja_id),
        (v_org_id, 'pagar', 'NF 45821 - Parcela 2/2 Defensivos/NPK (Coplacana)', 'Insumos Agrícolas', 9300.00, DATE '2026-01-10', DATE '2026-03-11', NULL, 'pendente', 'Boleto Bancário', v_forn_coplacana_id, v_nf1_id, 'cultura_safra', v_fazenda_id, v_talhao_soja_id, v_ts_soja_id),
        (v_org_id, 'pagar', 'NF 19204 - Ração Proteica Vacas Leiteiras', 'Ração e Nutrição Animal', 5160.00, DATE '2026-01-19', DATE '2026-02-20', NULL, 'pendente', 'PIX', v_forn_vet_id, v_nf2_id, 'lote_animal', v_fazenda_id, v_talhao_pasto_id, NULL),
        (v_org_id, 'pagar', 'Serviço de análise de solo Talhão Leste', 'Serviços Terceirizados', 980.00, DATE '2026-01-05', DATE '2026-01-25', DATE '2026-01-24', 'pago', 'PIX', NULL, NULL, 'cultura_safra', v_fazenda_id, v_talhao_milho_id, v_ts_milho_id),
        (v_org_id, 'pagar', 'Manutenção elétrica e troca de filtros S430', 'Manutenção de Máquinas', 2450.00, DATE '2026-02-01', DATE '2026-02-28', NULL, 'pendente', 'Cartão / Financiamento', NULL, NULL, 'maquina', v_fazenda_id, NULL, NULL),
        (v_org_id, 'pagar', 'Energia elétrica rural — Janeiro/2026', 'Energia e Água', 1320.00, DATE '2026-02-02', DATE '2026-02-15', DATE '2026-02-14', 'pago', 'Boleto Bancário', NULL, NULL, 'administrativo', v_fazenda_id, NULL, NULL);

    -- Vincula lote_animal_id / maquina_id específicos nos lançamentos correspondentes
    UPDATE public.financeiro_lancamentos
       SET lote_animal_id = v_lote_leite_id
     WHERE organizacao_id = v_org_id
       AND descricao = 'NF 19204 - Ração Proteica Vacas Leiteiras';

    UPDATE public.financeiro_lancamentos
       SET maquina_id = v_maq_colheit_id
     WHERE organizacao_id = v_org_id
       AND descricao = 'Manutenção elétrica e troca de filtros S430';

    INSERT INTO public.financeiro_lancamentos (
        organizacao_id, tipo, descricao, categoria, valor, data_emissao, data_vencimento, data_liquidacao,
        status, forma_pagamento, cliente_id,
        nf_emitida_numero, nf_emitida_serie, nf_emitida_chave, nf_emitida_data,
        quantidade_vendida, unidade_vendida,
        centro_custo_tipo, fazenda_id, talhao_id, talhao_safra_id, lote_animal_id
    )
    VALUES
        (v_org_id, 'receber', 'Venda Café Arábica — 150 sacas (Cooperativa)', 'Venda de Café / Perene', 195000.00, DATE '2026-01-20', DATE '2026-02-05', DATE '2026-02-05', 'recebido', 'Transferência / TED', v_cli_coop_id, '00001201', '1', '35260112345678000100550010000012011000012010', DATE '2026-01-20', 150, 'saca', 'cultura_safra', v_fazenda_id, v_talhao_cafe_id, v_ts_cafe_id, NULL),
        (v_org_id, 'receber', 'Entrega Leite Janeiro — 8.200 L (Serra Azul)', 'Venda de Leite', 22140.00, DATE '2026-02-01', DATE '2026-02-12', DATE '2026-02-12', 'recebido', 'PIX', v_cli_laticinio_id, '00001205', '1', '35260212345678000100550010000012051000012050', DATE '2026-02-01', 8200, 'L', 'lote_animal', v_fazenda_id, v_talhao_pasto_id, NULL, v_lote_leite_id),
        (v_org_id, 'receber', 'Venda 8 novilhos Nelore — 120 @ (Frigorífico)', 'Venda de Gado / Arroba', 36000.00, DATE '2026-02-08', DATE '2026-02-25', NULL, 'pendente', 'Transferência / TED', v_cli_frigorifico_id, '00001209', '1', '35260212345678000100550010000012091000012090', DATE '2026-02-08', 120, '@', 'lote_animal', v_fazenda_id, v_talhao_pasto_id, NULL, v_lote_corte_id),
        (v_org_id, 'receber', 'Contrato futuro Soja — Adiantamento 200 sacas', 'Venda de Grãos', 26000.00, DATE '2026-02-10', DATE '2026-03-05', NULL, 'pendente', 'Transferência / TED', v_cli_coop_id, NULL, NULL, NULL, NULL, 200, 'saca', 'cultura_safra', v_fazenda_id, v_talhao_soja_id, v_ts_soja_id, NULL);

    RAISE NOTICE 'Seed aplicado com sucesso para a organização % (Sítio Boa Esperança — Piracicaba/SP).', v_org_id;
END;
$$;
