-- ============================================================================
-- AgroControl ERP Rural Familiar
-- Migration 002: Funções de segurança, RLS, validação cross-tenant e triggers
-- Dialeto: PostgreSQL 15+ (Supabase)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Funções auxiliares de segurança (SECURITY DEFINER)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.user_org_ids()
RETURNS SETOF uuid
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT m.organizacao_id
    FROM public.membros_organizacao AS m
    WHERE m.user_id = auth.uid();
$$;

COMMENT ON FUNCTION public.user_org_ids() IS
    'Retorna os IDs das organizações às quais o usuário autenticado pertence.';

CREATE OR REPLACE FUNCTION public.user_has_org_role(
    p_organizacao_id uuid,
    p_papeis text[]
)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.membros_organizacao AS m
        WHERE m.organizacao_id = p_organizacao_id
          AND m.user_id = auth.uid()
          AND m.papel = ANY(p_papeis)
    );
$$;

COMMENT ON FUNCTION public.user_has_org_role(uuid, text[]) IS
    'Verifica se o usuário autenticado possui um dos papéis informados na organização.';

CREATE OR REPLACE FUNCTION public.criar_organizacao_inicial(
    p_nome text,
    p_nome_usuario text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_org_id uuid;
    v_nome_org text := btrim(COALESCE(p_nome, ''));
    v_nome_usr text := btrim(COALESCE(p_nome_usuario, ''));
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória para criar uma organização.'
            USING ERRCODE = '42501';
    END IF;

    IF v_nome_org = '' THEN
        RAISE EXCEPTION 'O nome da organização não pode ser vazio.'
            USING ERRCODE = '22023';
    END IF;

    IF v_nome_usr = '' THEN
        v_nome_usr := 'Administrador';
    END IF;

    INSERT INTO public.organizacoes (nome)
    VALUES (v_nome_org)
    RETURNING id INTO v_org_id;

    INSERT INTO public.membros_organizacao (organizacao_id, user_id, nome, papel)
    VALUES (v_org_id, v_user_id, v_nome_usr, 'admin');

    RETURN v_org_id;
END;
$$;

COMMENT ON FUNCTION public.criar_organizacao_inicial(text, text) IS
    'RPC de onboarding: cria a organização inicial e vincula o usuário autenticado como admin.';

-- Permissões restritas nas funções SECURITY DEFINER
REVOKE ALL ON FUNCTION public.user_org_ids() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.user_has_org_role(uuid, text[]) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.criar_organizacao_inicial(text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.user_org_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_org_role(uuid, text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.criar_organizacao_inicial(text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Trigger genérico de updated_at
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'fazendas',
        'talhoes',
        'talhao_safras',
        'lotes_animais',
        'insumos',
        'cotacoes',
        'atividades',
        'financeiro_lancamentos'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', v_table, v_table);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_updated_at
             BEFORE UPDATE ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION public.set_updated_at();',
            v_table, v_table
        );
    END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2.1. Guarda de imutabilidade de organizacao_id em todas as 19 tabelas de domínio
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_organizacao_id_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.organizacao_id IS DISTINCT FROM OLD.organizacao_id THEN
        RAISE EXCEPTION 'Não é permitido alterar organizacao_id após a criação do registro.'
            USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
END;
$$;

DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'membros_organizacao',
        'fazendas',
        'talhoes',
        'safras',
        'culturas',
        'talhao_safras',
        'lotes_animais',
        'fornecedores',
        'clientes',
        'maquinas',
        'insumos',
        'cotacoes',
        'cotacao_itens',
        'notas_fiscais_entrada',
        'notas_fiscais_entrada_itens',
        'atividades',
        'atividade_insumos',
        'movimentacoes_estoque',
        'financeiro_lancamentos'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_immutable_org ON public.%I;', v_table, v_table);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_immutable_org
             BEFORE UPDATE OF organizacao_id ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION public.prevent_organizacao_id_change();',
            v_table, v_table
        );
    END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Numeração sequencial automática por organização para cotações/pedidos
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assign_cotacao_numero_sequencial()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    IF NEW.numero_sequencial IS NULL OR NEW.numero_sequencial <= 0 THEN
        PERFORM pg_advisory_xact_lock(hashtext('cotacao_seq:' || NEW.organizacao_id::text));
        SELECT COALESCE(MAX(c.numero_sequencial), 0) + 1
          INTO NEW.numero_sequencial
          FROM public.cotacoes AS c
         WHERE c.organizacao_id = NEW.organizacao_id;
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_cotacoes_numero_sequencial ON public.cotacoes;
CREATE TRIGGER trg_cotacoes_numero_sequencial
    BEFORE INSERT ON public.cotacoes
    FOR EACH ROW
    EXECUTE FUNCTION public.assign_cotacao_numero_sequencial();

-- ----------------------------------------------------------------------------
-- 4. Validação de integridade cross-tenant (impede FKs entre organizações)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_same_org(
    p_table regclass,
    p_fk_id uuid,
    p_organizacao_id uuid,
    p_field_label text
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_target_org uuid;
BEGIN
    IF p_fk_id IS NULL THEN
        RETURN;
    END IF;

    EXECUTE format('SELECT organizacao_id FROM %s WHERE id = $1', p_table)
        INTO v_target_org
        USING p_fk_id;

    IF v_target_org IS NULL THEN
        RAISE EXCEPTION 'Referência inválida em %: registro % não encontrado.', p_field_label, p_fk_id
            USING ERRCODE = '23503';
    END IF;

    IF v_target_org <> p_organizacao_id THEN
        RAISE EXCEPTION 'Violação cross-tenant em %: o registro vinculado pertence a outra organização.', p_field_label
            USING ERRCODE = '42501';
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.validate_cross_tenant_refs()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    CASE TG_TABLE_NAME
        WHEN 'talhoes' THEN
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'talhoes.fazenda_id');

        WHEN 'talhao_safras' THEN
            PERFORM public.assert_same_org('public.talhoes', NEW.talhao_id, NEW.organizacao_id, 'talhao_safras.talhao_id');
            PERFORM public.assert_same_org('public.safras', NEW.safra_id, NEW.organizacao_id, 'talhao_safras.safra_id');
            PERFORM public.assert_same_org('public.culturas', NEW.cultura_id, NEW.organizacao_id, 'talhao_safras.cultura_id');

        WHEN 'lotes_animais' THEN
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'lotes_animais.fazenda_id');
            PERFORM public.assert_same_org('public.talhoes', NEW.talhao_id, NEW.organizacao_id, 'lotes_animais.talhao_id');
            PERFORM public.assert_same_org('public.safras', NEW.safra_id, NEW.organizacao_id, 'lotes_animais.safra_id');

        WHEN 'maquinas' THEN
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'maquinas.fazenda_id');

        WHEN 'cotacoes' THEN
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'cotacoes.fazenda_id');
            PERFORM public.assert_same_org('public.fornecedores', NEW.fornecedor_id, NEW.organizacao_id, 'cotacoes.fornecedor_id');

        WHEN 'cotacao_itens' THEN
            PERFORM public.assert_same_org('public.cotacoes', NEW.cotacao_id, NEW.organizacao_id, 'cotacao_itens.cotacao_id');
            PERFORM public.assert_same_org('public.insumos', NEW.insumo_id, NEW.organizacao_id, 'cotacao_itens.insumo_id');

        WHEN 'notas_fiscais_entrada' THEN
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'notas_fiscais_entrada.fazenda_id');
            PERFORM public.assert_same_org('public.fornecedores', NEW.fornecedor_id, NEW.organizacao_id, 'notas_fiscais_entrada.fornecedor_id');
            PERFORM public.assert_same_org('public.cotacoes', NEW.cotacao_id, NEW.organizacao_id, 'notas_fiscais_entrada.cotacao_id');

        WHEN 'notas_fiscais_entrada_itens' THEN
            PERFORM public.assert_same_org('public.notas_fiscais_entrada', NEW.nota_fiscal_id, NEW.organizacao_id, 'notas_fiscais_entrada_itens.nota_fiscal_id');
            PERFORM public.assert_same_org('public.insumos', NEW.insumo_id, NEW.organizacao_id, 'notas_fiscais_entrada_itens.insumo_id');

        WHEN 'atividades' THEN
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'atividades.fazenda_id');
            PERFORM public.assert_same_org('public.talhoes', NEW.talhao_id, NEW.organizacao_id, 'atividades.talhao_id');
            PERFORM public.assert_same_org('public.talhao_safras', NEW.talhao_safra_id, NEW.organizacao_id, 'atividades.talhao_safra_id');
            PERFORM public.assert_same_org('public.safras', NEW.safra_id, NEW.organizacao_id, 'atividades.safra_id');
            PERFORM public.assert_same_org('public.lotes_animais', NEW.lote_animal_id, NEW.organizacao_id, 'atividades.lote_animal_id');
            PERFORM public.assert_same_org('public.maquinas', NEW.maquina_id, NEW.organizacao_id, 'atividades.maquina_id');

        WHEN 'atividade_insumos' THEN
            PERFORM public.assert_same_org('public.atividades', NEW.atividade_id, NEW.organizacao_id, 'atividade_insumos.atividade_id');
            PERFORM public.assert_same_org('public.insumos', NEW.insumo_id, NEW.organizacao_id, 'atividade_insumos.insumo_id');

        WHEN 'movimentacoes_estoque' THEN
            PERFORM public.assert_same_org('public.insumos', NEW.insumo_id, NEW.organizacao_id, 'movimentacoes_estoque.insumo_id');
            PERFORM public.assert_same_org('public.notas_fiscais_entrada_itens', NEW.nota_fiscal_item_id, NEW.organizacao_id, 'movimentacoes_estoque.nota_fiscal_item_id');
            PERFORM public.assert_same_org('public.atividade_insumos', NEW.atividade_insumo_id, NEW.organizacao_id, 'movimentacoes_estoque.atividade_insumo_id');

        WHEN 'financeiro_lancamentos' THEN
            PERFORM public.assert_same_org('public.fornecedores', NEW.fornecedor_id, NEW.organizacao_id, 'financeiro_lancamentos.fornecedor_id');
            PERFORM public.assert_same_org('public.clientes', NEW.cliente_id, NEW.organizacao_id, 'financeiro_lancamentos.cliente_id');
            PERFORM public.assert_same_org('public.notas_fiscais_entrada', NEW.nota_fiscal_entrada_id, NEW.organizacao_id, 'financeiro_lancamentos.nota_fiscal_entrada_id');
            PERFORM public.assert_same_org('public.fazendas', NEW.fazenda_id, NEW.organizacao_id, 'financeiro_lancamentos.fazenda_id');
            PERFORM public.assert_same_org('public.talhoes', NEW.talhao_id, NEW.organizacao_id, 'financeiro_lancamentos.talhao_id');
            PERFORM public.assert_same_org('public.talhao_safras', NEW.talhao_safra_id, NEW.organizacao_id, 'financeiro_lancamentos.talhao_safra_id');
            PERFORM public.assert_same_org('public.lotes_animais', NEW.lote_animal_id, NEW.organizacao_id, 'financeiro_lancamentos.lote_animal_id');
            PERFORM public.assert_same_org('public.maquinas', NEW.maquina_id, NEW.organizacao_id, 'financeiro_lancamentos.maquina_id');
    END CASE;

    RETURN NEW;
END;
$$;

DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'talhoes',
        'talhao_safras',
        'lotes_animais',
        'maquinas',
        'cotacoes',
        'cotacao_itens',
        'notas_fiscais_entrada',
        'notas_fiscais_entrada_itens',
        'atividades',
        'atividade_insumos',
        'movimentacoes_estoque',
        'financeiro_lancamentos'
    ]
    LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_cross_tenant ON public.%I;', v_table, v_table);
        EXECUTE format(
            'CREATE TRIGGER trg_%I_cross_tenant
             BEFORE INSERT OR UPDATE ON public.%I
             FOR EACH ROW
             EXECUTE FUNCTION public.validate_cross_tenant_refs();',
            v_table, v_table
        );
    END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Triggers de Estoque & Custo Médio Ponderado
-- ----------------------------------------------------------------------------

-- 5.1. Entrada de NF-e (INSERT / UPDATE / DELETE em notas_fiscais_entrada_itens)
CREATE OR REPLACE FUNCTION public.fn_trg_nf_item_estoque_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_estoque_ant numeric(14,4);
    v_custo_ant numeric(14,4);
    v_base_est numeric(14,4);
    v_novo_estoque numeric(14,4);
    v_novo_custo numeric(14,4);
    v_est_pos_estorno numeric(14,4);
    v_mov_id uuid;
    v_old_mov public.movimentacoes_estoque%ROWTYPE;
    v_has_old_mov boolean := false;
    v_numero_nf text;
    v_first_id uuid;
    v_second_id uuid;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT i.estoque_atual, i.custo_medio
          INTO v_estoque_ant, v_custo_ant
          FROM public.insumos AS i
         WHERE i.id = NEW.insumo_id
           AND i.organizacao_id = NEW.organizacao_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Insumo % não encontrado na organização.', NEW.insumo_id;
        END IF;

        SELECT nf.numero_nf
          INTO v_numero_nf
          FROM public.notas_fiscais_entrada AS nf
         WHERE nf.id = NEW.nota_fiscal_id;

        -- Idempotência via índice único parcial em nota_fiscal_item_id
        INSERT INTO public.movimentacoes_estoque (
            organizacao_id,
            insumo_id,
            tipo,
            quantidade,
            custo_unitario,
            valor_total,
            nota_fiscal_item_id,
            observacao,
            data_movimentacao,
            created_by
        )
        VALUES (
            NEW.organizacao_id,
            NEW.insumo_id,
            'entrada_nf',
            NEW.quantidade,
            NEW.valor_unitario,
            round((NEW.quantidade * NEW.valor_unitario)::numeric, 2),
            NEW.id,
            'Entrada automática via NF-e ' || COALESCE(v_numero_nf, NEW.nota_fiscal_id::text),
            now(),
            auth.uid()
        )
        ON CONFLICT (nota_fiscal_item_id) WHERE nota_fiscal_item_id IS NOT NULL
        DO NOTHING
        RETURNING id INTO v_mov_id;

        -- Só atualiza estoque e custo médio se a movimentação foi efetivamente criada
        IF v_mov_id IS NOT NULL THEN
            v_base_est := GREATEST(v_estoque_ant, 0);
            v_novo_custo := (
                (v_base_est * v_custo_ant) + (NEW.quantidade * NEW.valor_unitario)
            ) / NULLIF(v_base_est + NEW.quantidade, 0);
            v_novo_custo := round(COALESCE(v_novo_custo, NEW.valor_unitario), 4);
            v_novo_estoque := v_estoque_ant + NEW.quantidade;

            UPDATE public.insumos
               SET estoque_atual = v_novo_estoque,
                   custo_medio = v_novo_custo
             WHERE id = NEW.insumo_id;
        END IF;

        RETURN NEW;
    END IF;

    -- TG_OP = 'UPDATE': só atua se insumo, quantidade ou valor unitário mudaram
    IF NEW.insumo_id = OLD.insumo_id
       AND NEW.quantidade = OLD.quantidade
       AND NEW.valor_unitario = OLD.valor_unitario THEN
        RETURN NEW;
    END IF;

    -- Trava os insumos em ordem determinística para evitar deadlock
    IF OLD.insumo_id < NEW.insumo_id THEN
        v_first_id := OLD.insumo_id;
        v_second_id := NEW.insumo_id;
    ELSE
        v_first_id := NEW.insumo_id;
        v_second_id := OLD.insumo_id;
    END IF;

    PERFORM 1 FROM public.insumos WHERE id = v_first_id FOR UPDATE;
    IF v_second_id <> v_first_id THEN
        PERFORM 1 FROM public.insumos WHERE id = v_second_id FOR UPDATE;
    END IF;

    -- Estorna o efeito anterior
    SELECT m.*
      INTO v_old_mov
      FROM public.movimentacoes_estoque AS m
     WHERE m.nota_fiscal_item_id = OLD.id
     FOR UPDATE;

    IF FOUND THEN
        v_has_old_mov := true;
        SELECT i.estoque_atual, i.custo_medio
          INTO v_estoque_ant, v_custo_ant
          FROM public.insumos AS i
         WHERE i.id = v_old_mov.insumo_id;

        IF FOUND THEN
            v_est_pos_estorno := v_estoque_ant - v_old_mov.quantidade;
            IF v_est_pos_estorno > 0 THEN
                v_novo_custo := GREATEST(
                    (v_estoque_ant * v_custo_ant) - (v_old_mov.quantidade * v_old_mov.custo_unitario),
                    0
                ) / NULLIF(v_est_pos_estorno, 0);
                v_novo_custo := round(COALESCE(v_novo_custo, v_custo_ant), 4);
            ELSE
                v_novo_custo := v_custo_ant;
            END IF;

            UPDATE public.insumos
               SET estoque_atual = v_est_pos_estorno,
                   custo_medio = v_novo_custo
             WHERE id = v_old_mov.insumo_id;
        END IF;
    END IF;

    -- Reaplica o novo estado
    SELECT i.estoque_atual, i.custo_medio
      INTO v_estoque_ant, v_custo_ant
      FROM public.insumos AS i
     WHERE i.id = NEW.insumo_id
       AND i.organizacao_id = NEW.organizacao_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Insumo % não encontrado na organização.', NEW.insumo_id;
    END IF;

    SELECT nf.numero_nf
      INTO v_numero_nf
      FROM public.notas_fiscais_entrada AS nf
     WHERE nf.id = NEW.nota_fiscal_id;

    IF v_has_old_mov THEN
        UPDATE public.movimentacoes_estoque
           SET insumo_id = NEW.insumo_id,
               quantidade = NEW.quantidade,
               custo_unitario = NEW.valor_unitario,
               valor_total = round((NEW.quantidade * NEW.valor_unitario)::numeric, 2),
               observacao = 'Entrada atualizada via NF-e ' || COALESCE(v_numero_nf, NEW.nota_fiscal_id::text),
               data_movimentacao = now()
         WHERE id = v_old_mov.id;
    ELSE
        INSERT INTO public.movimentacoes_estoque (
            organizacao_id,
            insumo_id,
            tipo,
            quantidade,
            custo_unitario,
            valor_total,
            nota_fiscal_item_id,
            observacao,
            data_movimentacao,
            created_by
        )
        VALUES (
            NEW.organizacao_id,
            NEW.insumo_id,
            'entrada_nf',
            NEW.quantidade,
            NEW.valor_unitario,
            round((NEW.quantidade * NEW.valor_unitario)::numeric, 2),
            NEW.id,
            'Entrada atualizada via NF-e ' || COALESCE(v_numero_nf, NEW.nota_fiscal_id::text),
            now(),
            auth.uid()
        );
    END IF;

    v_base_est := GREATEST(v_estoque_ant, 0);
    v_novo_custo := (
        (v_base_est * v_custo_ant) + (NEW.quantidade * NEW.valor_unitario)
    ) / NULLIF(v_base_est + NEW.quantidade, 0);
    v_novo_custo := round(COALESCE(v_novo_custo, NEW.valor_unitario), 4);

    UPDATE public.insumos
       SET estoque_atual = v_estoque_ant + NEW.quantidade,
           custo_medio = v_novo_custo
     WHERE id = NEW.insumo_id;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_trg_nf_item_estoque_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_old_mov public.movimentacoes_estoque%ROWTYPE;
    v_estoque_ant numeric(14,4);
    v_custo_ant numeric(14,4);
    v_est_pos_estorno numeric(14,4);
    v_novo_custo numeric(14,4);
    v_org_exists boolean;
BEGIN
    -- Ordem de lock padronizada: insumos SEMPRE antes de movimentacoes_estoque (evita deadlock)
    SELECT i.estoque_atual, i.custo_medio
      INTO v_estoque_ant, v_custo_ant
      FROM public.insumos AS i
     WHERE i.id = OLD.insumo_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RETURN OLD;
    END IF;

    SELECT m.*
      INTO v_old_mov
      FROM public.movimentacoes_estoque AS m
     WHERE m.nota_fiscal_item_id = OLD.id
     FOR UPDATE;

    IF NOT FOUND THEN
        RETURN OLD;
    END IF;

    IF v_old_mov.insumo_id IS DISTINCT FROM OLD.insumo_id THEN
        SELECT i.estoque_atual, i.custo_medio
          INTO v_estoque_ant, v_custo_ant
          FROM public.insumos AS i
         WHERE i.id = v_old_mov.insumo_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RETURN OLD;
        END IF;
    END IF;

    v_est_pos_estorno := v_estoque_ant - v_old_mov.quantidade;
    IF v_est_pos_estorno > 0 THEN
        v_novo_custo := GREATEST(
            (v_estoque_ant * v_custo_ant) - (v_old_mov.quantidade * v_old_mov.custo_unitario),
            0
        ) / NULLIF(v_est_pos_estorno, 0);
        v_novo_custo := round(COALESCE(v_novo_custo, v_custo_ant), 4);
    ELSE
        v_novo_custo := v_custo_ant;
    END IF;

    UPDATE public.insumos
       SET estoque_atual = v_est_pos_estorno,
           custo_medio = v_novo_custo
     WHERE id = v_old_mov.insumo_id;

    -- Registra estorno auditável se a organização ainda existir (evita erro em ON DELETE CASCADE da org)
    SELECT EXISTS (
        SELECT 1 FROM public.organizacoes AS o WHERE o.id = OLD.organizacao_id
    ) INTO v_org_exists;

    IF v_org_exists THEN
        INSERT INTO public.movimentacoes_estoque (
            organizacao_id,
            insumo_id,
            tipo,
            quantidade,
            custo_unitario,
            valor_total,
            nota_fiscal_item_id,
            observacao,
            data_movimentacao,
            created_by
        )
        VALUES (
            OLD.organizacao_id,
            v_old_mov.insumo_id,
            'ajuste_negativo',
            v_old_mov.quantidade,
            v_old_mov.custo_unitario,
            v_old_mov.valor_total,
            NULL,
            'Estorno automático: exclusão de item de NF-e (movimentação original ' || v_old_mov.id::text || ')',
            now(),
            auth.uid()
        );
    END IF;

    RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_nf_item_estoque ON public.notas_fiscais_entrada_itens;
CREATE TRIGGER trg_nf_item_estoque
    AFTER INSERT OR UPDATE ON public.notas_fiscais_entrada_itens
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_nf_item_estoque_write();

DROP TRIGGER IF EXISTS trg_nf_item_estoque_delete ON public.notas_fiscais_entrada_itens;
CREATE TRIGGER trg_nf_item_estoque_delete
    BEFORE DELETE ON public.notas_fiscais_entrada_itens
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_nf_item_estoque_delete();

-- ----------------------------------------------------------------------------
-- 5.2. Saída de Atividade (somente quando status IN ('concluida', 'em_execucao'))
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_trg_atividade_insumo_set_custo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_custo_medio numeric(14,4);
    v_precisa_recalcular boolean := false;
BEGIN
    IF TG_OP = 'INSERT' THEN
        v_precisa_recalcular := (NEW.custo_unitario_momento IS NULL OR NEW.custo_unitario_momento = 0);
    ELSE
        -- Recalcula se zerado ou se insumo_id mudou sem alteração explícita do custo unitário
        v_precisa_recalcular := (
            NEW.custo_unitario_momento IS NULL
            OR NEW.custo_unitario_momento = 0
            OR (
                NEW.insumo_id IS DISTINCT FROM OLD.insumo_id
                AND NEW.custo_unitario_momento IS NOT DISTINCT FROM OLD.custo_unitario_momento
            )
        );
    END IF;

    IF v_precisa_recalcular THEN
        SELECT i.custo_medio
          INTO v_custo_medio
          FROM public.insumos AS i
         WHERE i.id = NEW.insumo_id
           AND i.organizacao_id = NEW.organizacao_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Insumo % não encontrado na organização.', NEW.insumo_id;
        END IF;

        NEW.custo_unitario_momento := COALESCE(v_custo_medio, 0);
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_trg_atividade_insumo_estoque_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_mov_id uuid;
    v_old_mov public.movimentacoes_estoque%ROWTYPE;
    v_has_old_mov boolean := false;
    v_titulo text;
    v_status text;
    v_atividade_ativa boolean;
    v_first_id uuid;
    v_second_id uuid;
BEGIN
    SELECT a.titulo, a.status
      INTO v_titulo, v_status
      FROM public.atividades AS a
     WHERE a.id = NEW.atividade_id;

    v_atividade_ativa := (v_status IN ('concluida', 'em_execucao'));

    IF TG_OP = 'INSERT' THEN
        -- Só baixa estoque quando a atividade está em execução ou concluída
        IF NOT v_atividade_ativa THEN
            RETURN NEW;
        END IF;

        PERFORM 1
          FROM public.insumos AS i
         WHERE i.id = NEW.insumo_id
           AND i.organizacao_id = NEW.organizacao_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Insumo % não encontrado na organização.', NEW.insumo_id;
        END IF;

        -- Idempotência via índice único parcial em atividade_insumo_id
        INSERT INTO public.movimentacoes_estoque (
            organizacao_id,
            insumo_id,
            tipo,
            quantidade,
            custo_unitario,
            valor_total,
            atividade_insumo_id,
            observacao,
            data_movimentacao,
            created_by
        )
        VALUES (
            NEW.organizacao_id,
            NEW.insumo_id,
            'saida_atividade',
            NEW.quantidade_total,
            NEW.custo_unitario_momento,
            round((NEW.quantidade_total * NEW.custo_unitario_momento)::numeric, 2),
            NEW.id,
            'Baixa automática via apontamento: ' || COALESCE(v_titulo, NEW.atividade_id::text),
            now(),
            auth.uid()
        )
        ON CONFLICT (atividade_insumo_id) WHERE atividade_insumo_id IS NOT NULL
        DO NOTHING
        RETURNING id INTO v_mov_id;

        IF v_mov_id IS NOT NULL THEN
            UPDATE public.insumos
               SET estoque_atual = estoque_atual - NEW.quantidade_total
             WHERE id = NEW.insumo_id;
        END IF;

        RETURN NEW;
    END IF;

    -- TG_OP = 'UPDATE'
    IF NEW.insumo_id = OLD.insumo_id
       AND NEW.quantidade_total = OLD.quantidade_total
       AND NEW.custo_unitario_momento = OLD.custo_unitario_momento
       AND NEW.atividade_id = OLD.atividade_id THEN
        RETURN NEW;
    END IF;

    -- Ordem de lock padronizada: insumos SEMPRE antes de movimentacoes_estoque
    IF OLD.insumo_id < NEW.insumo_id THEN
        v_first_id := OLD.insumo_id;
        v_second_id := NEW.insumo_id;
    ELSE
        v_first_id := NEW.insumo_id;
        v_second_id := OLD.insumo_id;
    END IF;

    PERFORM 1 FROM public.insumos WHERE id = v_first_id FOR UPDATE;
    IF v_second_id <> v_first_id THEN
        PERFORM 1 FROM public.insumos WHERE id = v_second_id FOR UPDATE;
    END IF;

    SELECT m.*
      INTO v_old_mov
      FROM public.movimentacoes_estoque AS m
     WHERE m.atividade_insumo_id = OLD.id
     FOR UPDATE;

    IF FOUND THEN
        v_has_old_mov := true;
        IF v_old_mov.insumo_id IS DISTINCT FROM OLD.insumo_id
           AND v_old_mov.insumo_id IS DISTINCT FROM NEW.insumo_id THEN
            PERFORM 1 FROM public.insumos WHERE id = v_old_mov.insumo_id FOR UPDATE;
        END IF;
    END IF;

    -- Se a atividade pai não está ativa (planejada/cancelada), apenas estorna eventual baixa anterior
    IF NOT v_atividade_ativa THEN
        IF v_has_old_mov THEN
            UPDATE public.insumos
               SET estoque_atual = estoque_atual + v_old_mov.quantidade
             WHERE id = v_old_mov.insumo_id;

            UPDATE public.movimentacoes_estoque
               SET atividade_insumo_id = NULL
             WHERE id = v_old_mov.id;

            INSERT INTO public.movimentacoes_estoque (
                organizacao_id,
                insumo_id,
                tipo,
                quantidade,
                custo_unitario,
                valor_total,
                atividade_insumo_id,
                observacao,
                data_movimentacao,
                created_by
            )
            VALUES (
                NEW.organizacao_id,
                v_old_mov.insumo_id,
                'devolucao',
                v_old_mov.quantidade,
                v_old_mov.custo_unitario,
                v_old_mov.valor_total,
                NULL,
                'Estorno automático: item vinculado à atividade ' || v_status || ' (' || COALESCE(v_titulo, NEW.atividade_id::text) || ')',
                now(),
                auth.uid()
            );
        END IF;
        RETURN NEW;
    END IF;

    -- Atividade ativa: estorna saldo anterior e reaplica novo
    IF v_has_old_mov THEN
        UPDATE public.insumos
           SET estoque_atual = estoque_atual + v_old_mov.quantidade
         WHERE id = v_old_mov.insumo_id;

        UPDATE public.movimentacoes_estoque
           SET insumo_id = NEW.insumo_id,
               quantidade = NEW.quantidade_total,
               custo_unitario = NEW.custo_unitario_momento,
               valor_total = round((NEW.quantidade_total * NEW.custo_unitario_momento)::numeric, 2),
               observacao = 'Baixa atualizada via apontamento: ' || COALESCE(v_titulo, NEW.atividade_id::text),
               data_movimentacao = now()
         WHERE id = v_old_mov.id;

        UPDATE public.insumos
           SET estoque_atual = estoque_atual - NEW.quantidade_total
         WHERE id = NEW.insumo_id;
    ELSE
        INSERT INTO public.movimentacoes_estoque (
            organizacao_id,
            insumo_id,
            tipo,
            quantidade,
            custo_unitario,
            valor_total,
            atividade_insumo_id,
            observacao,
            data_movimentacao,
            created_by
        )
        VALUES (
            NEW.organizacao_id,
            NEW.insumo_id,
            'saida_atividade',
            NEW.quantidade_total,
            NEW.custo_unitario_momento,
            round((NEW.quantidade_total * NEW.custo_unitario_momento)::numeric, 2),
            NEW.id,
            'Baixa automática via apontamento: ' || COALESCE(v_titulo, NEW.atividade_id::text),
            now(),
            auth.uid()
        )
        ON CONFLICT (atividade_insumo_id) WHERE atividade_insumo_id IS NOT NULL
        DO NOTHING
        RETURNING id INTO v_mov_id;

        IF v_mov_id IS NOT NULL THEN
            UPDATE public.insumos
               SET estoque_atual = estoque_atual - NEW.quantidade_total
             WHERE id = NEW.insumo_id;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_trg_atividade_insumo_estoque_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_old_mov public.movimentacoes_estoque%ROWTYPE;
    v_org_exists boolean;
BEGIN
    -- Ordem de lock padronizada: insumos SEMPRE antes de movimentacoes_estoque
    PERFORM 1
      FROM public.insumos AS i
     WHERE i.id = OLD.insumo_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RETURN OLD;
    END IF;

    SELECT m.*
      INTO v_old_mov
      FROM public.movimentacoes_estoque AS m
     WHERE m.atividade_insumo_id = OLD.id
     FOR UPDATE;

    -- Se a atividade era planejada/cancelada, não haverá movimentação para estornar
    IF NOT FOUND THEN
        RETURN OLD;
    END IF;

    IF v_old_mov.insumo_id IS DISTINCT FROM OLD.insumo_id THEN
        PERFORM 1
          FROM public.insumos AS i
         WHERE i.id = v_old_mov.insumo_id
         FOR UPDATE;

        IF NOT FOUND THEN
            RETURN OLD;
        END IF;
    END IF;

    UPDATE public.insumos
       SET estoque_atual = estoque_atual + v_old_mov.quantidade
     WHERE id = v_old_mov.insumo_id;

    SELECT EXISTS (
        SELECT 1 FROM public.organizacoes AS o WHERE o.id = OLD.organizacao_id
    ) INTO v_org_exists;

    IF v_org_exists THEN
        INSERT INTO public.movimentacoes_estoque (
            organizacao_id,
            insumo_id,
            tipo,
            quantidade,
            custo_unitario,
            valor_total,
            atividade_insumo_id,
            observacao,
            data_movimentacao,
            created_by
        )
        VALUES (
            OLD.organizacao_id,
            v_old_mov.insumo_id,
            'devolucao',
            v_old_mov.quantidade,
            v_old_mov.custo_unitario,
            v_old_mov.valor_total,
            NULL,
            'Estorno automático: exclusão de insumo em atividade (movimentação original ' || v_old_mov.id::text || ')',
            now(),
            auth.uid()
        );
    END IF;

    RETURN OLD;
END;
$$;

-- 5.3. Transição de status em atividades (planejada/cancelada <-> em_execucao/concluida)
CREATE OR REPLACE FUNCTION public.fn_trg_atividade_status_estoque()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_era_ativa boolean := (OLD.status IN ('concluida', 'em_execucao'));
    v_ficou_ativa boolean := (NEW.status IN ('concluida', 'em_execucao'));
    v_item record;
    v_mov record;
    v_mov_id uuid;
BEGIN
    IF v_era_ativa = v_ficou_ativa THEN
        RETURN NEW;
    END IF;

    IF NOT v_era_ativa AND v_ficou_ativa THEN
        -- Entrando em em_execucao/concluida: trava insumos em ordem determinística e baixa cada item
        PERFORM 1
          FROM public.insumos AS i
         WHERE i.id IN (
             SELECT ai.insumo_id
               FROM public.atividade_insumos AS ai
              WHERE ai.atividade_id = NEW.id
         )
         ORDER BY i.id
         FOR UPDATE;

        FOR v_item IN
            SELECT ai.*
              FROM public.atividade_insumos AS ai
             WHERE ai.atividade_id = NEW.id
             ORDER BY ai.insumo_id, ai.id
        LOOP
            INSERT INTO public.movimentacoes_estoque (
                organizacao_id,
                insumo_id,
                tipo,
                quantidade,
                custo_unitario,
                valor_total,
                atividade_insumo_id,
                observacao,
                data_movimentacao,
                created_by
            )
            VALUES (
                v_item.organizacao_id,
                v_item.insumo_id,
                'saida_atividade',
                v_item.quantidade_total,
                v_item.custo_unitario_momento,
                round((v_item.quantidade_total * v_item.custo_unitario_momento)::numeric, 2),
                v_item.id,
                'Baixa automática via mudança de status (' || NEW.status || '): ' || COALESCE(NEW.titulo, NEW.id::text),
                now(),
                auth.uid()
            )
            ON CONFLICT (atividade_insumo_id) WHERE atividade_insumo_id IS NOT NULL
            DO NOTHING
            RETURNING id INTO v_mov_id;

            IF v_mov_id IS NOT NULL THEN
                UPDATE public.insumos
                   SET estoque_atual = estoque_atual - v_item.quantidade_total
                 WHERE id = v_item.insumo_id;
            END IF;
        END LOOP;
    ELSE
        -- Voltando para planejada/cancelada: trava insumos em ordem determinística e estorna saídas ativas
        PERFORM 1
          FROM public.insumos AS i
         WHERE i.id IN (
             SELECT m.insumo_id
               FROM public.movimentacoes_estoque AS m
               INNER JOIN public.atividade_insumos AS ai
                   ON ai.id = m.atividade_insumo_id
              WHERE ai.atividade_id = NEW.id
         )
         ORDER BY i.id
         FOR UPDATE;

        FOR v_mov IN
            SELECT m.*
              FROM public.movimentacoes_estoque AS m
              INNER JOIN public.atividade_insumos AS ai
                  ON ai.id = m.atividade_insumo_id
             WHERE ai.atividade_id = NEW.id
             ORDER BY m.insumo_id, m.id
             FOR UPDATE OF m
        LOOP
            UPDATE public.insumos
               SET estoque_atual = estoque_atual + v_mov.quantidade
             WHERE id = v_mov.insumo_id;

            -- Libera atividade_insumo_id para permitir nova baixa caso a atividade seja reativada
            UPDATE public.movimentacoes_estoque
               SET atividade_insumo_id = NULL
             WHERE id = v_mov.id;

            INSERT INTO public.movimentacoes_estoque (
                organizacao_id,
                insumo_id,
                tipo,
                quantidade,
                custo_unitario,
                valor_total,
                atividade_insumo_id,
                observacao,
                data_movimentacao,
                created_by
            )
            VALUES (
                NEW.organizacao_id,
                v_mov.insumo_id,
                'devolucao',
                v_mov.quantidade,
                v_mov.custo_unitario,
                v_mov.valor_total,
                NULL,
                'Estorno automático: atividade alterada para ' || NEW.status || ' (' || COALESCE(NEW.titulo, NEW.id::text) || ')',
                now(),
                auth.uid()
            );
        END LOOP;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_atividade_insumo_set_custo ON public.atividade_insumos;
CREATE TRIGGER trg_atividade_insumo_set_custo
    BEFORE INSERT OR UPDATE ON public.atividade_insumos
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_atividade_insumo_set_custo();

DROP TRIGGER IF EXISTS trg_atividade_insumo_estoque ON public.atividade_insumos;
CREATE TRIGGER trg_atividade_insumo_estoque
    AFTER INSERT OR UPDATE ON public.atividade_insumos
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_atividade_insumo_estoque_write();

DROP TRIGGER IF EXISTS trg_atividade_insumo_estoque_delete ON public.atividade_insumos;
CREATE TRIGGER trg_atividade_insumo_estoque_delete
    BEFORE DELETE ON public.atividade_insumos
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_atividade_insumo_estoque_delete();

DROP TRIGGER IF EXISTS trg_atividades_status_estoque ON public.atividades;
CREATE TRIGGER trg_atividades_status_estoque
    AFTER UPDATE OF status ON public.atividades
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_trg_atividade_status_estoque();

-- ----------------------------------------------------------------------------
-- 5.4. RPCs Atômicas (apontamento completo + ajuste de estoque)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.registrar_apontamento_completo(
    p_atividade jsonb,
    p_insumos jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_org_id uuid;
    v_client_uuid uuid;
    v_atividade_id uuid;
    v_insumos jsonb := COALESCE(p_insumos, '[]'::jsonb);
    v_item jsonb;
    v_existing_insumos_count integer := 0;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória para registrar apontamento.'
            USING ERRCODE = '42501';
    END IF;

    v_org_id := NULLIF(btrim(COALESCE(p_atividade->>'organizacao_id', '')), '')::uuid;
    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'organizacao_id é obrigatório.'
            USING ERRCODE = '22023';
    END IF;

    IF NOT public.user_has_org_role(v_org_id, ARRAY['admin', 'gestor', 'operador_campo']) THEN
        RAISE EXCEPTION 'Sem permissão para registrar apontamentos nesta organização.'
            USING ERRCODE = '42501';
    END IF;

    IF jsonb_typeof(v_insumos) <> 'array' THEN
        RAISE EXCEPTION 'p_insumos deve ser um array JSON.'
            USING ERRCODE = '22023';
    END IF;

    v_client_uuid := COALESCE(
        NULLIF(btrim(COALESCE(p_atividade->>'client_uuid', '')), '')::uuid,
        gen_random_uuid()
    );

    -- Serializa envios concorrentes com o mesmo (organizacao_id, client_uuid)
    PERFORM pg_advisory_xact_lock(hashtext('ativ_client:' || v_org_id::text || ':' || v_client_uuid::text));

    SELECT a.id
      INTO v_atividade_id
      FROM public.atividades AS a
     WHERE a.organizacao_id = v_org_id
       AND a.client_uuid = v_client_uuid;

    IF v_atividade_id IS NOT NULL THEN
        IF jsonb_array_length(v_insumos) > 0 THEN
            SELECT COUNT(*)
              INTO v_existing_insumos_count
              FROM public.atividade_insumos AS ai
             WHERE ai.atividade_id = v_atividade_id
               AND ai.organizacao_id = v_org_id;

            IF v_existing_insumos_count = 0 THEN
                FOR v_item IN SELECT value FROM jsonb_array_elements(v_insumos)
                LOOP
                    INSERT INTO public.atividade_insumos (
                        organizacao_id,
                        atividade_id,
                        insumo_id,
                        dose_por_ha,
                        quantidade_total,
                        custo_unitario_momento
                    )
                    VALUES (
                        v_org_id,
                        v_atividade_id,
                        (v_item->>'insumo_id')::uuid,
                        NULLIF(btrim(COALESCE(v_item->>'dose_por_ha', '')), '')::numeric,
                        COALESCE(
                            NULLIF(btrim(COALESCE(v_item->>'quantidade_total', '')), '')::numeric,
                            NULLIF(btrim(COALESCE(v_item->>'quantidade', '')), '')::numeric
                        ),
                        COALESCE(NULLIF(btrim(COALESCE(v_item->>'custo_unitario_momento', '')), '')::numeric, 0)
                    );
                END LOOP;
            END IF;
        END IF;

        RETURN jsonb_build_object(
            'id', v_atividade_id,
            'deduplicated', true
        );
    END IF;

    INSERT INTO public.atividades (
        client_uuid,
        organizacao_id,
        fazenda_id,
        talhao_id,
        talhao_safra_id,
        safra_id,
        lote_animal_id,
        maquina_id,
        tipo,
        titulo,
        data_atividade,
        area_aplicada_ha,
        horas_maquina,
        custo_maquina,
        operador_nome,
        status,
        origem_offline,
        observacoes,
        created_by
    )
    VALUES (
        v_client_uuid,
        v_org_id,
        (p_atividade->>'fazenda_id')::uuid,
        NULLIF(btrim(COALESCE(p_atividade->>'talhao_id', '')), '')::uuid,
        NULLIF(btrim(COALESCE(p_atividade->>'talhao_safra_id', '')), '')::uuid,
        NULLIF(btrim(COALESCE(p_atividade->>'safra_id', '')), '')::uuid,
        NULLIF(btrim(COALESCE(p_atividade->>'lote_animal_id', '')), '')::uuid,
        NULLIF(btrim(COALESCE(p_atividade->>'maquina_id', '')), '')::uuid,
        p_atividade->>'tipo',
        p_atividade->>'titulo',
        COALESCE(NULLIF(btrim(COALESCE(p_atividade->>'data_atividade', '')), '')::date, CURRENT_DATE),
        NULLIF(btrim(COALESCE(p_atividade->>'area_aplicada_ha', '')), '')::numeric,
        NULLIF(btrim(COALESCE(p_atividade->>'horas_maquina', '')), '')::numeric,
        NULLIF(btrim(COALESCE(p_atividade->>'custo_maquina', '')), '')::numeric,
        NULLIF(btrim(COALESCE(p_atividade->>'operador_nome', '')), ''),
        COALESCE(NULLIF(btrim(COALESCE(p_atividade->>'status', '')), ''), 'concluida'),
        COALESCE((p_atividade->>'origem_offline')::boolean, false),
        NULLIF(btrim(COALESCE(p_atividade->>'observacoes', '')), ''),
        v_user_id
    )
    RETURNING id INTO v_atividade_id;

    FOR v_item IN SELECT value FROM jsonb_array_elements(v_insumos)
    LOOP
        INSERT INTO public.atividade_insumos (
            organizacao_id,
            atividade_id,
            insumo_id,
            dose_por_ha,
            quantidade_total,
            custo_unitario_momento
        )
        VALUES (
            v_org_id,
            v_atividade_id,
            (v_item->>'insumo_id')::uuid,
            NULLIF(btrim(COALESCE(v_item->>'dose_por_ha', '')), '')::numeric,
            COALESCE(
                NULLIF(btrim(COALESCE(v_item->>'quantidade_total', '')), '')::numeric,
                NULLIF(btrim(COALESCE(v_item->>'quantidade', '')), '')::numeric
            ),
            COALESCE(NULLIF(btrim(COALESCE(v_item->>'custo_unitario_momento', '')), '')::numeric, 0)
        );
    END LOOP;

    RETURN jsonb_build_object(
        'id', v_atividade_id,
        'deduplicated', false
    );
END;
$$;

COMMENT ON FUNCTION public.registrar_apontamento_completo(jsonb, jsonb) IS
    'Insere atividade e seus insumos em transação atômica com idempotência por (organizacao_id, client_uuid).';

CREATE OR REPLACE FUNCTION public.ajustar_estoque_atomico(
    p_insumo_id uuid,
    p_tipo text,
    p_quantidade numeric,
    p_custo_unitario numeric DEFAULT NULL,
    p_observacao text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    v_user_id uuid := auth.uid();
    v_insumo public.insumos%ROWTYPE;
    v_delta numeric(14,4);
    v_custo_unit numeric(14,4);
    v_base_est numeric(14,4);
    v_novo_estoque numeric(14,4);
    v_novo_custo numeric(14,4);
    v_mov_id uuid;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Autenticação obrigatória para ajustar estoque.'
            USING ERRCODE = '42501';
    END IF;

    IF p_tipo NOT IN ('ajuste_positivo', 'ajuste_negativo', 'devolucao') THEN
        RAISE EXCEPTION 'Tipo de ajuste inválido: %. Use ajuste_positivo, ajuste_negativo ou devolucao.', p_tipo
            USING ERRCODE = '22023';
    END IF;

    IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
        RAISE EXCEPTION 'A quantidade do ajuste deve ser maior que zero.'
            USING ERRCODE = '22023';
    END IF;

    IF p_custo_unitario IS NOT NULL AND p_custo_unitario < 0 THEN
        RAISE EXCEPTION 'O custo unitário não pode ser negativo.'
            USING ERRCODE = '22023';
    END IF;

    SELECT i.*
      INTO v_insumo
      FROM public.insumos AS i
     WHERE i.id = p_insumo_id
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Insumo % não encontrado.', p_insumo_id
            USING ERRCODE = '23503';
    END IF;

    IF NOT public.user_has_org_role(v_insumo.organizacao_id, ARRAY['admin', 'gestor']) THEN
        RAISE EXCEPTION 'Apenas admin ou gestor podem realizar ajustes manuais de estoque.'
            USING ERRCODE = '42501';
    END IF;

    v_delta := CASE WHEN p_tipo = 'ajuste_negativo' THEN -p_quantidade ELSE p_quantidade END;
    v_custo_unit := round(COALESCE(p_custo_unitario, v_insumo.custo_medio, 0)::numeric, 4);
    v_novo_estoque := v_insumo.estoque_atual + v_delta;

    IF p_tipo IN ('ajuste_positivo', 'devolucao') AND p_custo_unitario IS NOT NULL THEN
        v_base_est := GREATEST(v_insumo.estoque_atual, 0);
        v_novo_custo := (
            (v_base_est * v_insumo.custo_medio) + (p_quantidade * v_custo_unit)
        ) / NULLIF(v_base_est + p_quantidade, 0);
        v_novo_custo := round(COALESCE(v_novo_custo, v_custo_unit), 4);
    ELSE
        v_novo_custo := v_insumo.custo_medio;
    END IF;

    UPDATE public.insumos
       SET estoque_atual = v_novo_estoque,
           custo_medio = v_novo_custo
     WHERE id = v_insumo.id;

    INSERT INTO public.movimentacoes_estoque (
        organizacao_id,
        insumo_id,
        tipo,
        quantidade,
        custo_unitario,
        valor_total,
        nota_fiscal_item_id,
        atividade_insumo_id,
        observacao,
        data_movimentacao,
        created_by
    )
    VALUES (
        v_insumo.organizacao_id,
        v_insumo.id,
        p_tipo,
        p_quantidade,
        v_custo_unit,
        round((p_quantidade * v_custo_unit)::numeric, 2),
        NULL,
        NULL,
        COALESCE(NULLIF(btrim(COALESCE(p_observacao, '')), ''), 'Ajuste manual de estoque'),
        now(),
        v_user_id
    )
    RETURNING id INTO v_mov_id;

    RETURN jsonb_build_object(
        'estoque_atual', v_novo_estoque,
        'custo_medio', v_novo_custo,
        'movimentacao_id', v_mov_id
    );
END;
$$;

COMMENT ON FUNCTION public.ajustar_estoque_atomico(uuid, text, numeric, numeric, text) IS
    'Ajuste manual atômico de estoque com lock FOR UPDATE, validação admin/gestor e registro em movimentacoes_estoque.';

REVOKE ALL ON FUNCTION public.registrar_apontamento_completo(jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.ajustar_estoque_atomico(uuid, text, numeric, numeric, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.registrar_apontamento_completo(jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.ajustar_estoque_atomico(uuid, text, numeric, numeric, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Habilitar Row Level Security (RLS) em TODAS as 20 tabelas
-- ----------------------------------------------------------------------------
ALTER TABLE public.organizacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membros_organizacao ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fazendas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.talhoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.culturas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.talhao_safras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lotes_animais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fornecedores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.clientes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maquinas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cotacao_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notas_fiscais_entrada ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notas_fiscais_entrada_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atividades ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.atividade_insumos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimentacoes_estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financeiro_lancamentos ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 7. Políticas RLS separadas (SELECT, INSERT, UPDATE, DELETE)
-- ----------------------------------------------------------------------------

-- 7.1. organizacoes (criação apenas via RPC criar_organizacao_inicial)
DROP POLICY IF EXISTS organizacoes_select ON public.organizacoes;
CREATE POLICY organizacoes_select ON public.organizacoes
    FOR SELECT TO authenticated
    USING (id IN (SELECT public.user_org_ids()));

DROP POLICY IF EXISTS organizacoes_insert ON public.organizacoes;
CREATE POLICY organizacoes_insert ON public.organizacoes
    FOR INSERT TO authenticated
    WITH CHECK (false);

DROP POLICY IF EXISTS organizacoes_update ON public.organizacoes;
CREATE POLICY organizacoes_update ON public.organizacoes
    FOR UPDATE TO authenticated
    USING (id IN (SELECT public.user_org_ids()) AND public.user_has_org_role(id, ARRAY['admin']))
    WITH CHECK (id IN (SELECT public.user_org_ids()) AND public.user_has_org_role(id, ARRAY['admin']));

DROP POLICY IF EXISTS organizacoes_delete ON public.organizacoes;
CREATE POLICY organizacoes_delete ON public.organizacoes
    FOR DELETE TO authenticated
    USING (id IN (SELECT public.user_org_ids()) AND public.user_has_org_role(id, ARRAY['admin']));

-- 7.2. membros_organizacao (somente admin gerencia membros; previne auto-escalonamento)
DROP POLICY IF EXISTS membros_organizacao_select ON public.membros_organizacao;
CREATE POLICY membros_organizacao_select ON public.membros_organizacao
    FOR SELECT TO authenticated
    USING (organizacao_id IN (SELECT public.user_org_ids()));

DROP POLICY IF EXISTS membros_organizacao_insert ON public.membros_organizacao;
CREATE POLICY membros_organizacao_insert ON public.membros_organizacao
    FOR INSERT TO authenticated
    WITH CHECK (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin'])
    );

DROP POLICY IF EXISTS membros_organizacao_update ON public.membros_organizacao;
CREATE POLICY membros_organizacao_update ON public.membros_organizacao
    FOR UPDATE TO authenticated
    USING (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin'])
    )
    WITH CHECK (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin'])
    );

DROP POLICY IF EXISTS membros_organizacao_delete ON public.membros_organizacao;
CREATE POLICY membros_organizacao_delete ON public.membros_organizacao
    FOR DELETE TO authenticated
    USING (
        organizacao_id IN (SELECT public.user_org_ids())
        AND public.user_has_org_role(organizacao_id, ARRAY['admin'])
    );

-- 7.3. Tabelas estruturais / financeiras / compras:
--      SELECT: todos os membros
--      INSERT/UPDATE: admin, gestor
--      DELETE: admin, gestor
DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'fazendas',
        'talhoes',
        'safras',
        'culturas',
        'fornecedores',
        'clientes',
        'maquinas',
        'cotacoes',
        'cotacao_itens',
        'notas_fiscais_entrada',
        'notas_fiscais_entrada_itens',
        'financeiro_lancamentos'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I;', v_table, v_table);
        EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I;', v_table, v_table);
        EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I;', v_table, v_table);
        EXECUTE format('DROP POLICY IF EXISTS %I_delete ON public.%I;', v_table, v_table);

        EXECUTE format(
            'CREATE POLICY %I_select ON public.%I
             FOR SELECT TO authenticated
             USING (organizacao_id IN (SELECT public.user_org_ids()));',
            v_table, v_table
        );

        EXECUTE format(
            'CREATE POLICY %I_insert ON public.%I
             FOR INSERT TO authenticated
             WITH CHECK (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor''])
             );',
            v_table, v_table
        );

        EXECUTE format(
            'CREATE POLICY %I_update ON public.%I
             FOR UPDATE TO authenticated
             USING (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor''])
             )
             WITH CHECK (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor''])
             );',
            v_table, v_table
        );

        EXECUTE format(
            'CREATE POLICY %I_delete ON public.%I
             FOR DELETE TO authenticated
             USING (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor''])
             );',
            v_table, v_table
        );
    END LOOP;
END;
$$;

-- 7.4. Tabelas operacionais de campo & estoque:
--      SELECT: todos os membros
--      INSERT/UPDATE: admin, gestor, operador_campo
--      DELETE: admin, gestor (operador_campo também pode excluir em atividades/atividade_insumos)
DO $$
DECLARE
    v_table text;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'talhao_safras',
        'lotes_animais',
        'insumos',
        'atividades',
        'atividade_insumos',
        'movimentacoes_estoque'
    ]
    LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I;', v_table, v_table);
        EXECUTE format('DROP POLICY IF EXISTS %I_insert ON public.%I;', v_table, v_table);
        EXECUTE format('DROP POLICY IF EXISTS %I_update ON public.%I;', v_table, v_table);
        EXECUTE format('DROP POLICY IF EXISTS %I_delete ON public.%I;', v_table, v_table);

        EXECUTE format(
            'CREATE POLICY %I_select ON public.%I
             FOR SELECT TO authenticated
             USING (organizacao_id IN (SELECT public.user_org_ids()));',
            v_table, v_table
        );

        EXECUTE format(
            'CREATE POLICY %I_insert ON public.%I
             FOR INSERT TO authenticated
             WITH CHECK (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor'', ''operador_campo''])
             );',
            v_table, v_table
        );

        EXECUTE format(
            'CREATE POLICY %I_update ON public.%I
             FOR UPDATE TO authenticated
             USING (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor'', ''operador_campo''])
             )
             WITH CHECK (
                 organizacao_id IN (SELECT public.user_org_ids())
                 AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor'', ''operador_campo''])
             );',
            v_table, v_table
        );

        IF v_table IN ('atividades', 'atividade_insumos') THEN
            EXECUTE format(
                'CREATE POLICY %I_delete ON public.%I
                 FOR DELETE TO authenticated
                 USING (
                     organizacao_id IN (SELECT public.user_org_ids())
                     AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor'', ''operador_campo''])
                 );',
                v_table, v_table
            );
        ELSE
            EXECUTE format(
                'CREATE POLICY %I_delete ON public.%I
                 FOR DELETE TO authenticated
                 USING (
                     organizacao_id IN (SELECT public.user_org_ids())
                     AND public.user_has_org_role(organizacao_id, ARRAY[''admin'', ''gestor''])
                 );',
                v_table, v_table
            );
        END IF;
    END LOOP;
END;
$$;
