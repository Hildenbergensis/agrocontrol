# AgroControl ERP Rural Familiar — Arquitetura de Banco de Dados (Supabase/PostgreSQL)

Este documento descreve o schema relacional, as políticas de segurança (RLS), os triggers de estoque e custo médio ponderado, as views analíticas e o guia de deploy no Supabase (incluindo Edge Functions e secrets).

> **Escopo Rural Familiar**: O sistema **não** inclui folha de pagamento nem emissão automática de NF-e. As vendas faturadas apenas registram os dados da NF-e emitida pelo produtor dentro de `financeiro_lancamentos` (Contas a Receber).

---

## 1. Arquivos do Banco

- [`supabase/migrations/001_initial_schema.sql`](../supabase/migrations/001_initial_schema.sql) — 20 tabelas canônicas, chaves estrangeiras, `CHECK` constraints, colunas geradas (`GENERATED ALWAYS AS ... STORED`) e índices (incluindo índices `UNIQUE` parciais para idempotência de estoque).
- [`supabase/migrations/002_rls_and_triggers.sql`](../supabase/migrations/002_rls_and_triggers.sql) — `user_org_ids()`, `user_has_org_role()`, RPC `criar_organizacao_inicial()`, triggers de `updated_at`, numeração sequencial de cotações, validação **cross-tenant**, triggers de entrada/saída/estorno de estoque com **custo médio ponderado** e políticas RLS para todas as 20 tabelas.
- [`supabase/migrations/003_views_analytics.sql`](../supabase/migrations/003_views_analytics.sql) — Views analíticas com `WITH (security_invoker = true)`: `vw_custo_por_talhao_safra`, `vw_custo_por_lote_animal` e `vw_calendario_eventos`.
- [`supabase/seed.sql`](../supabase/seed.sql) — Massa de exemplo realista para o **Sítio Boa Esperança — Piracicaba/SP** (requer uma organização já criada).

---

## 2. Diagrama Entidade-Relacionamento (Mermaid)

```mermaid
erDiagram
    organizacoes ||--o{ membros_organizacao : possui
    organizacoes ||--o{ fazendas : possui
    organizacoes ||--o{ safras : gerencia
    organizacoes ||--o{ culturas : cadastra
    organizacoes ||--o{ fornecedores : cadastra
    organizacoes ||--o{ clientes : cadastra
    organizacoes ||--o{ insumos : controla

    fazendas ||--o{ talhoes : contem
    fazendas ||--o{ lotes_animais : abriga
    fazendas ||--o{ maquinas : aloca
    fazendas ||--o{ atividades : executa

    talhoes ||--o{ talhao_safras : recebe
    safras ||--o{ talhao_safras : organiza
    culturas ||--o{ talhao_safras : define
    talhoes ||--o{ lotes_animais : hospeda
    safras ||--o{ lotes_animais : referencia

    fornecedores ||--o{ cotacoes : responde
    cotacoes ||--o{ cotacao_itens : contem
    insumos ||--o{ cotacao_itens : referencia

    fornecedores ||--o{ notas_fiscais_entrada : emite
    cotacoes ||--o{ notas_fiscais_entrada : origina
    notas_fiscais_entrada ||--o{ notas_fiscais_entrada_itens : contem
    insumos ||--o{ notas_fiscais_entrada_itens : entra

    talhao_safras ||--o{ atividades : aponta
    lotes_animais ||--o{ atividades : maneja
    maquinas ||--o{ atividades : utiliza
    atividades ||--o{ atividade_insumos : consome
    insumos ||--o{ atividade_insumos : baixa

    insumos ||--o{ movimentacoes_estoque : movimenta
    notas_fiscais_entrada_itens ||--o| movimentacoes_estoque : gera_entrada
    atividade_insumos ||--o| movimentacoes_estoque : gera_saida

    fornecedores ||--o{ financeiro_lancamentos : paga
    clientes ||--o{ financeiro_lancamentos : recebe
    notas_fiscais_entrada ||--o{ financeiro_lancamentos : vincula
    fazendas ||--o{ financeiro_lancamentos : centro_custo
    talhoes ||--o{ financeiro_lancamentos : centro_custo
    talhao_safras ||--o{ financeiro_lancamentos : centro_custo
    lotes_animais ||--o{ financeiro_lancamentos : centro_custo
    maquinas ||--o{ financeiro_lancamentos : centro_custo
```

---

## 3. Fórmulas de Custo & Estoque

### 3.1. Custo Médio Ponderado (Trigger `trg_nf_item_estoque`)

Ao inserir um item em `notas_fiscais_entrada_itens`:

1. O registro correspondente em `insumos` é travado com `SELECT ... FOR UPDATE`.
2. Uma movimentação idempotente (`entrada_nf`) é gravada em `movimentacoes_estoque` usando o índice único parcial `uq_mov_estoque_nf_item`.
3. O novo custo médio ponderado é calculado protegendo contra estoque negativo (permitido temporariamente para sincronização offline) e divisão por zero:

```sql
estoque_base = GREATEST(estoque_anterior, 0)

custo_medio_novo =
    ((estoque_base * custo_medio_anterior) + (qtd_entrada * valor_unitario))
    / NULLIF(estoque_base + qtd_entrada, 0)

estoque_atual_novo = estoque_anterior + qtd_entrada
```

Em caso de `UPDATE` ou `DELETE` do item da NF-e:
- O sistema trava os insumos envolvidos em ordem determinística por `id` (evitando deadlocks), reverte a quantidade anterior e, no `DELETE`, grava uma movimentação de estorno auditável (`ajuste_negativo`). Se a exclusão ocorrer via `ON DELETE CASCADE` da própria organização, o estorno de linha não é reinserido para evitar violação de FK.

### 3.2. Baixa Automática de Estoque (Triggers `trg_atividade_insumo_*` e `trg_atividades_status_estoque`)

- **`BEFORE INSERT/UPDATE`** (`trg_atividade_insumo_set_custo`): trava `insumos` e preenche automaticamente `custo_unitario_momento` com `insumos.custo_medio` quando for `0`/`NULL` ou quando `insumo_id` mudar no `UPDATE` sem alteração explícita do custo unitário.
- **`AFTER INSERT/UPDATE`** (`trg_atividade_insumo_estoque`): **só baixa estoque quando a atividade pai está com `status IN ('concluida', 'em_execucao')`**, criando movimentação idempotente (`saida_atividade`) via `uq_mov_estoque_ativ_insumo` e reduzindo `insumos.estoque_atual`. Se a atividade estiver `planejada`/`cancelada`, nenhuma baixa é criada (e eventual baixa anterior é estornada).
- **`AFTER UPDATE OF status ON atividades`** (`trg_atividades_status_estoque`): baixa insumos automaticamente ao entrar em `('concluida', 'em_execucao')` e estorna (`devolucao`, liberando `atividade_insumo_id` para eventual reativação) ao retornar para `('planejada', 'cancelada')`.
- **`BEFORE DELETE`** (`trg_atividade_insumo_estoque_delete`): devolve a quantidade ao `estoque_atual` e registra uma movimentação `devolucao` auditável (quando existir baixa e a organização ainda existir).
- **Ordem de lock padronizada (anti-deadlock)**: todos os triggers travam `insumos` `FOR UPDATE` (em ordem determinística por `id`) **antes** de travar `movimentacoes_estoque`.

> **Idempotência offline**: A tabela `atividades` possui `UNIQUE (organizacao_id, client_uuid)` e a RPC atômica `public.registrar_apontamento_completo(p_atividade, p_insumos)` insere atividade + insumos em transação única (completando insumos caso um retry encontre o registro pai sem itens).

### 3.2.1. RPCs Atômicas

- **`public.registrar_apontamento_completo(p_atividade jsonb, p_insumos jsonb)`**: transação única com advisory lock por `(organizacao_id, client_uuid)`, validação de papel (`admin`, `gestor`, `operador_campo`) e retorno `{ id, deduplicated }`.
- **`public.ajustar_estoque_atomico(p_insumo_id uuid, p_tipo text, p_quantidade numeric, p_custo_unitario numeric, p_observacao text)`**: lock `FOR UPDATE` em `insumos`, validação `admin`/`gestor`, atualização de `estoque_atual` (e `custo_medio` ponderado em ajustes positivos/devolução com custo informado), registro em `movimentacoes_estoque` com `now()`, e retorno `{ estoque_atual, custo_medio, movimentacao_id }`.

### 3.3. Custo por Hectare e Custo por Saca / Tonelada (`vw_custo_por_talhao_safra`)

Todas as agregações são feitas em CTEs separadas para evitar produto cartesiano (multiplicação indevida de custos quando existem múltiplos insumos e lançamentos financeiros):

- **`custo_insumos`** = $\sum \text{atividade\_insumos.custo\_total}$ (atividades não canceladas ligadas a `talhao_safra_id`)
- **`custo_maquinas`** = $\sum \text{COALESCE}(\text{custo\_maquina} \text{ se } > 0, \text{horas\_maquina} \times \text{maquinas.custo\_hora\_estimado})$
- **`custo_financeiro_direto`** = $\sum \text{financeiro\_lancamentos.valor}$ onde `tipo = 'pagar'` e `status <> 'cancelado'`
- **`custo_total`** = `custo_insumos` + `custo_maquinas` + `custo_financeiro_direto`
- **`custo_por_hectare`** = `custo_total / NULLIF(area_plantada_ha, 0)`
- **`custo_por_unidade_estimada`** = `custo_total / NULLIF(producao_estimada, 0)` (custo projetado por saca, ton, kg, caixa, litro ou arroba)
- **`custo_por_unidade_realizada`** = `custo_total / NULLIF(producao_realizada, 0)` (retorna `NULL` se ainda não houver colheita realizada)
- **`receita_total`** = $\sum \text{financeiro\_lancamentos.valor}$ onde `tipo = 'receber'` e `status <> 'cancelado'`
- **`margem_bruta`** = `receita_total - custo_total`

### 3.4. Custo por Lote Animal (`vw_custo_por_lote_animal`)

- **`custo_insumos_manejo`** = $\sum \text{atividade\_insumos.custo\_total}$ (atividades não canceladas vinculadas ao `lote_animal_id`)
- **`custo_maquinas`** = $\sum \text{COALESCE}(\text{custo\_maquina} \text{ se } > 0, \text{horas\_maquina} \times \text{maquinas.custo\_hora\_estimado})$
- **`custo_financeiro_direto`** = $\sum \text{financeiro\_lancamentos.valor}$ (`tipo = 'pagar'`, não cancelados)
- **`custo_total`** = `custo_insumos_manejo` + `custo_maquinas` + `custo_financeiro_direto`
- **`custo_por_cabeca`** = `custo_total / NULLIF(quantidade_cabecas, 0)`
- **`custo_por_unidade_producao`** = `custo_total / NULLIF(producao_acumulada, 0)` (por arroba, litro, kg, cabeça ou dúzia)
- **`receita_total`** = $\sum \text{financeiro\_lancamentos.valor}$ (`tipo = 'receber'`, não cancelados)
- **`margem_bruta`** = `receita_total - custo_total`

> A view **`vw_calendario_eventos`** exclui lançamentos financeiros com `status = 'cancelado'` e atividades com `status = 'cancelada'`.

---

## 4. Segurança & Multi-Tenancy

- **RLS habilitado em 100% das 20 tabelas**.
- **Funções de segurança e RPCs** com `SET search_path = public` e `REVOKE ALL ... FROM PUBLIC, anon` / `GRANT EXECUTE ... TO authenticated`:
  - `public.user_org_ids()` (`SECURITY DEFINER`) — lista `organizacao_id` do `auth.uid()`.
  - `public.user_has_org_role(p_organizacao_id, p_papeis)` (`SECURITY DEFINER`) — valida papel (`admin`, `gestor`, `operador_campo`, `visualizador`).
  - `public.criar_organizacao_inicial(p_nome, p_nome_usuario)` (`SECURITY DEFINER`) — cria a organização inicial e vincula o criador como `admin`.
  - `public.registrar_apontamento_completo(p_atividade, p_insumos)` (`SECURITY INVOKER`) — RPC atômica e idempotente para apontamentos de campo.
  - `public.ajustar_estoque_atomico(...)` (`SECURITY INVOKER`) — RPC atômica para ajustes manuais de estoque (somente `admin`/`gestor`).
- **Imutabilidade de tenant**: trigger `prevent_organizacao_id_change()` em todas as 19 tabelas de domínio bloqueia alteração de `organizacao_id` em `UPDATE`.
- **Validação Cross-Tenant**: trigger `validate_cross_tenant_refs()` impede que qualquer FK de domínio aponte para um registro pertencente a outra organização.
- **Views**: todas criadas com `WITH (security_invoker = true)`, respeitando automaticamente as políticas RLS do usuário autenticado.

| Papel | Leitura | Cadastros/Compras/Financeiro | Campo/Estoque (`talhao_safras`, `lotes_animais`, `insumos`, `atividades`, `atividade_insumos`, `movimentacoes_estoque`) | Org/Membros |
| --- | :---: | :---: | :---: | :---: |
| `admin` | ✅ | CRUD | CRUD | Update/Delete Org + CRUD Membros |
| `gestor` | ✅ | CRUD | CRUD | Somente leitura |
| `operador_campo` | ✅ | Somente leitura | Insert/Update (+ Delete em `atividades`/`atividade_insumos`) | Somente leitura |
| `visualizador` | ✅ | Somente leitura | Somente leitura | Somente leitura |

---

## 5. Guia Passo a Passo de Deploy no Supabase

### 5.1. Criar projeto e configurar variáveis do frontend

1. Crie um projeto no [Supabase Dashboard](https://supabase.com/dashboard).
2. Copie `.env.example` para `.env.local` e preencha:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

> **Atenção**: jamais exponha a `service_role` key no frontend ou em variáveis prefixadas com `VITE_`.

### 5.2. Aplicar migrations

Pela CLI do Supabase:

```bash
npx supabase login
npx supabase link --project-ref <SEU_PROJECT_REF>
npx supabase db push
```

Ou manualmente no **SQL Editor** do Supabase Dashboard, executando **nesta ordem**:

1. `supabase/migrations/001_initial_schema.sql`
2. `supabase/migrations/002_rls_and_triggers.sql`
3. `supabase/migrations/003_views_analytics.sql`

### 5.3. Carregar dados de exemplo (opcional)

1. Crie o primeiro usuário no app (ou em **Authentication → Users**) e execute o onboarding para criar a organização.
2. Execute `supabase/seed.sql` no SQL Editor (opcionalmente preenchendo `v_org_id` no topo do script).

### 5.4. Configurar secrets e publicar Edge Functions

O AgroControl utiliza duas Edge Functions para operações server-side seguras:

- **`car-sp-proxy`**: consulta externa do código CAR de São Paulo evitando bloqueios de CORS e validando autenticação/formato.
- **`send-quotation-email`**: envio de e-mails de cotação/pedido ao fornecedor via **Resend** (com sanitização HTML e validação CORS).

Configure as secrets antes do deploy:

```bash
npx supabase secrets set \
  RESEND_API_KEY="re_xxxxxxxxx" \
  MAIL_FROM="AgroControl <cotacoes@seudominio.com.br>" \
  ALLOWED_ORIGIN="https://seu-app.vercel.app"
```

| Secret | Obrigatória | Descrição |
| --- | :---: | --- |
| `RESEND_API_KEY` | Sim (`send-quotation-email`) | Chave de API da conta Resend com domínio verificado. |
| `MAIL_FROM` | Sim (`send-quotation-email`) | Remetente verificado na Resend (ex.: `AgroControl <cotacoes@seudominio.com.br>`). |
| `ALLOWED_ORIGIN` | Recomendada | Origem permitida no header CORS das Edge Functions (use a URL exata do frontend em produção). |

Publique as funções:

```bash
npx supabase functions deploy car-sp-proxy
npx supabase functions deploy send-quotation-email
```

Verifique em **Edge Functions** no Supabase Dashboard se ambas estão ativas e protegidas por verificação de JWT.
