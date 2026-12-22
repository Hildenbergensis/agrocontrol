# AGENTS.md

Guia para agentes de IA e contribuidores que trabalham no **AgroControl ERP**.

## Visão Geral

ERP rural familiar **offline-first** construído com **React 18 + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL, RLS e Edge Functions)** e suporte a **PWA**.

- Sem `.env` configurado, o aplicativo roda em **Modo Demonstração** usando `src/data/demoSeed.ts` e `localStorage`.
- Com Supabase configurado, todas as operações respeitam **Row Level Security (RLS)** e isolamento multi-tenant por `organizacao_id`.

## Estrutura do Projeto

- `src/pages/`: páginas principais (`DashboardPage`, `CadastrosPage`, `MapaCarPage`, `CotacoesPage`, `EstoquePage`, `ApontamentosPage`, `FinanceiroPage`, `CalendarioPage`, `LoginPage`).
- `src/components/`: componentes reutilizáveis organizados por módulo (`ui/`, `cadastros/`, `cotacoes/`, `estoque/`, `financeiro/`, `mapa/`).
- `src/contexts/`: estado global (`AuthContext`, `ErpContext`, `ToastContext`).
- `src/services/erpRepository.ts`: camada de acesso a dados (Supabase ou `localStorage` no modo demo).
- `src/lib/`: utilitários (`supabase.ts`, `calculations.ts`, `format.ts`, `nfeXmlParser.ts`, `offlineQueue.ts`).
- `src/types/erp.ts`: contratos TypeScript compartilhados.
- `src/__tests__/erpLogic.test.ts`: testes unitários (Vitest).
- `supabase/migrations/`: migrations SQL numeradas (`001`–`007`).
- `supabase/functions/`: Edge Functions Deno (`car-sp-proxy`, `send-quotation-email`).
- `docs/DATABASE_SCHEMA.md`: documentação detalhada de schema, RLS, triggers e views.

## Comandos Essenciais

```bash
pnpm install        # Instalar dependências
pnpm dev            # Servidor de desenvolvimento (http://localhost:5173)
pnpm typecheck      # Verificação de tipos TypeScript (tsc --noEmit)
pnpm test           # Testes unitários (vitest run)
pnpm build          # Build de produção + manifest/service worker PWA
```

Sempre execute `pnpm typecheck && pnpm test && pnpm build` antes de concluir alterações relevantes.

## Regras de Segurança e Privacidade

- **Nunca** commitar `.env`, `.env.local`, chaves de API (`RESEND_API_KEY`, `service_role`), tokens JWT, senhas ou caminhos pessoais absolutos (`/home/<usuario>/...`).
- **Nunca** expor `service_role` no frontend ou em variáveis com prefixo `VITE_`.
- **Nunca** cachear endpoints privados do Supabase (`/rest/v1`, `/auth/v1`, `/functions/v1`, `/storage/v1`) no Service Worker — mantenha `NetworkOnly` em `vite.config.ts`.
- Preserve as políticas RLS e validações cross-tenant em novas migrations SQL.
- Views analíticas devem usar `WITH (security_invoker = true)`.

## Convenções de Código

- Idioma da UI, comentários de domínio e documentação: **Português (pt-BR)**.
- Formatação padrão definida em `.editorconfig` (UTF-8, LF, 2 espaços; 4 espaços para SQL).
- Mudanças em cálculos de estoque, custo médio ponderado, NF-e ou offline queue devem incluir ou atualizar testes em `src/__tests__/`.
- Ao adicionar nova migration SQL, use numeração sequencial em `supabase/migrations/` e atualize `docs/DATABASE_SCHEMA.md` e `README.md`.
- Mantenha alterações focadas e mínimas; não remova comentários existentes sem motivo.
