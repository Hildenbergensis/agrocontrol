# AgroControl ERP — Gestão Rural Familiar

ERP rural familiar offline-first construído com **React + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL + RLS + Edge Functions)** e suporte a **PWA**.

## Principais Módulos
- **Dashboard**: KPIs de Custo Médio/ha, Custo por Saca, Custo Pecuária, Contas a Pagar/Receber, Estoque Crítico e gráficos Recharts.
- **Cadastros**: Fazendas, talhões, safras, culturas, lotes animais, fornecedores, clientes e máquinas.
- **Mapa & CAR SP**: Mapa de satélite Leaflet com desenho de polígonos e consulta ao código CAR do Estado de São Paulo.
- **Cotações & Pedidos**: Solicitações de cotação e pedidos de compra com envio por e-mail via Edge Function (`send-quotation-email`).
- **Estoque & NFs de Entrada**: Controle de insumos com custo médio ponderado, entrada de notas fiscais e baixa automática pelos apontamentos.
- **Apontamentos de Campo**: Registro de pulverização de defensivos, adubação e manejo animal com fila offline em IndexedDB e sincronização idempotente (`client_uuid`).
- **Financeiro**: Contas a pagar e a receber (com registro de NFs emitidas) vinculadas a centros de custo.
- **Calendário**: Agenda unificada de vencimentos e operações de campo.

## Modo Demonstração
Sem configurar `.env`, o aplicativo funciona imediatamente no **Modo Demonstração** com os dados do **Sítio Boa Esperança — Piracicaba/SP**, persistidos localmente no `localStorage`.

## Desenvolvimento Local

```bash
# Instalar dependências (pnpm ou npm)
pnpm install

# Ambiente de desenvolvimento
pnpm dev

# Verificação de tipos e build de produção (inclui PWA manifest + service worker)
pnpm typecheck && pnpm build

# Testes unitários
pnpm test
```

## Configuração do Supabase
1. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
2. Execute as migrations em `supabase/migrations/` na ordem numérica (`001`, `002`, `003`).
3. Faça o deploy das Edge Functions (`car-sp-proxy` e `send-quotation-email`) com suas respectivas secrets.
4. Consulte `docs/DATABASE_SCHEMA.md` para detalhes completos de arquitetura, RLS, triggers e views.

## Segurança PWA
O Service Worker (`vite-plugin-pwa`) **nunca armazena em cache** endpoints `/rest/v1`, `/auth/v1`, `/functions/v1` ou `/storage/v1` do Supabase (configurados explicitamente como `NetworkOnly`). Apenas assets estáticos, fontes e tiles de mapa são cacheados.
