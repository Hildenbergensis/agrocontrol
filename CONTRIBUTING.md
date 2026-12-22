# Contribuindo para o AgroControl ERP

Obrigado pelo interesse em contribuir! Este guia reúne as convenções básicas para manter o repositório organizado e seguro.

## Como Começar

1. Faça um fork e clone o repositório.
2. Instale as dependências:
   ```bash
   pnpm install
   ```
3. (Opcional) Copie `.env.example` para `.env.local` se quiser conectar um projeto Supabase próprio. Sem isso, o app roda em **Modo Demonstração**.
4. Inicie o servidor local:
   ```bash
   pnpm dev
   ```

## Fluxo de Trabalho

1. Crie uma branch a partir de `main`:
   ```bash
   git checkout -b feat/minha-melhoria
   ```
2. Faça alterações focadas e siga as convenções de [`AGENTS.md`](AGENTS.md) e `.editorconfig`.
3. Use mensagens de commit claras (ex.: `feat:`, `fix:`, `docs:`, `chore:`, `test:`).
4. Antes de abrir o Pull Request, valide localmente:
   ```bash
   pnpm typecheck && pnpm test && pnpm build
   ```
5. Abra um Pull Request descrevendo o problema, a solução e como testar.

## Checklist de Segurança

- Não inclua chaves privadas, senhas, `.env` reais ou dados pessoais nos commits.
- Não exponha `service_role` em variáveis `VITE_*`.
- Caso crie ou altere migrations SQL, garanta políticas RLS e isolamento por `organizacao_id`.

## Licença

Ao contribuir, você concorda que sua contribuição será licenciada sob a [Licença MIT](LICENSE).
