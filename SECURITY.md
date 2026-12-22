# Política de Segurança

## Reportando Vulnerabilidades

Se você descobrir uma vulnerabilidade de segurança neste repositório, **não** abra uma issue pública com detalhes exploráveis.

Em vez disso, utilize o recurso **Private Vulnerability Reporting** (aba *Security* → *Report a vulnerability*) no GitHub, ou entre em contato diretamente com o mantenedor do repositório.

Ao reportar, inclua:
- Descrição clara do problema e impacto potencial.
- Passos para reproduzir (sem dados reais de terceiros).
- Sugestão de mitigação, se houver.

## Boas Práticas Obrigatórias

- **Frontend (`VITE_*`)**: apenas `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (chave pública `anon`). **Jamais** utilize a chave `service_role` no cliente.
- **Edge Functions**: secrets como `RESEND_API_KEY`, `MAIL_FROM` e `ALLOWED_ORIGIN` devem ser configuradas exclusivamente via `npx supabase secrets set`.
- **PWA / Service Worker**: endpoints `/rest/v1`, `/auth/v1`, `/functions/v1` e `/storage/v1` do Supabase permanecem explicitamente em `NetworkOnly`.
- **Banco de Dados**: todas as tabelas utilizam Row Level Security (RLS) com isolamento por `organizacao_id`, e views analíticas usam `security_invoker = true`.
