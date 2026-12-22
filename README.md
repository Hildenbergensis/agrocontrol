# AgroControl ERP — Gestão Rural Familiar

[![CI](https://github.com/Hildenbergensis/agrocontrol/actions/workflows/ci.yml/badge.svg)](https://github.com/Hildenbergensis/agrocontrol/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20RLS-3FCF8E?logo=supabase&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Offline--First-15803d)

ERP rural familiar offline-first construído com **React + TypeScript + Vite + Tailwind CSS + Supabase (PostgreSQL + RLS + Edge Functions)** e suporte a **PWA**.

## Principais Módulos

- **Dashboard**: KPIs de Custo Médio/ha, Custo por Saca, Custo Pecuária, Contas a Pagar/Receber, Estoque Crítico e gráficos Recharts.
- **Cadastros**: Fazendas (incluindo múltiplos registros CAR e CPF/CNPJ), talhões, safras, culturas, lotes animais, fornecedores, clientes, máquinas e categorias personalizadas.
- **Mapa & CAR SP**: Mapa de satélite Leaflet com desenho de polígonos de talhões e consulta ao código CAR do Estado de São Paulo (SICAR WFS).
- **Cotações & Pedidos**: Solicitações de cotação e pedidos de compra com envio por e-mail via Edge Function (`send-quotation-email`).
- **Estoque & NFs de Entrada**: Controle de insumos com custo médio ponderado, importação de XML de NF-e, entrada de notas fiscais e baixa automática pelos apontamentos.
- **Apontamentos de Campo**: Registro de pulverização de defensivos, adubação e manejo animal com fila offline em IndexedDB e sincronização idempotente (`client_uuid`).
- **Financeiro**: Contas a pagar e a receber (com registro de NFs emitidas) vinculadas a centros de custo.
- **Calendário**: Agenda unificada de vencimentos e operações de campo.

## Modo Demonstração

Sem configurar `.env.local`, o aplicativo funciona imediatamente no **Modo Demonstração** com os dados fictícios do **Sítio Boa Esperança — Piracicaba/SP**, persistidos localmente no `localStorage`.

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

> **Atalho Desktop (Linux)**: você pode copiar `Iniciar AgroControl.desktop.example` para `Iniciar AgroControl.desktop` (ignorado pelo Git) e ajustar `/CAMINHO/PARA/agrocontrol` para o diretório local do repositório.

## Configuração do Supabase

1. Copie `.env.example` para `.env.local` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (nunca use a chave `service_role` no frontend).
2. Execute as migrations em `supabase/migrations/` na ordem numérica (`001` a `007`).
3. Faça o deploy das Edge Functions (`car-sp-proxy` e `send-quotation-email`) e configure suas secrets via CLI:
   ```bash
   npx supabase secrets set \
     RESEND_API_KEY="re_xxxxxxxxx" \
     MAIL_FROM="AgroControl <cotacoes@seudominio.com.br>" \
     ALLOWED_ORIGIN="https://seu-dominio.com.br"
   ```
4. Consulte [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) para detalhes completos de arquitetura, RLS, triggers e views.

## Estrutura do Repositório

```text
├── .github/                  # Workflows de CI e templates de Issue/PR
├── docs/                     # Documentação de arquitetura e banco de dados
├── public/                   # Ícones PWA e favicon
├── src/
│   ├── __tests__/            # Testes unitários (Vitest)
│   ├── components/           # Componentes organizados por domínio e UI
│   ├── contexts/             # Contextos React (Auth, ERP, Toast)
│   ├── data/                 # Dados fictícios para Modo Demonstração
│   ├── lib/                  # Supabase, cálculos, XML NF-e e fila offline
│   ├── pages/                # Páginas da aplicação
│   ├── services/             # Repositório de dados (Supabase / localStorage)
│   └── types/                # Tipos TypeScript do ERP
├── supabase/
│   ├── functions/            # Edge Functions (car-sp-proxy, send-quotation-email)
│   ├── migrations/           # Migrations SQL (001 a 007)
│   └── seed.sql              # Seed de exemplo
├── AGENTS.md                 # Guia para agentes de IA e contribuidores
├── CONTRIBUTING.md           # Diretrizes de contribuição
├── SECURITY.md               # Política de segurança
└── LICENSE                   # Licença MIT
```

## Segurança PWA

O Service Worker (`vite-plugin-pwa`) **nunca armazena em cache** endpoints `/rest/v1`, `/auth/v1`, `/functions/v1` ou `/storage/v1` do Supabase (configurados explicitamente como `NetworkOnly`). Apenas assets estáticos, fontes e tiles de mapa são cacheados.

Consulte [`SECURITY.md`](SECURITY.md) para reportar vulnerabilidades e conferir as boas práticas obrigatórias.

## Documentação Adicional

- [`AGENTS.md`](AGENTS.md) — Padrões, arquitetura e comandos para agentes de IA e desenvolvedores.
- [`docs/DATABASE_SCHEMA.md`](docs/DATABASE_SCHEMA.md) — Schema relacional, RLS, triggers e deploy no Supabase.
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Como contribuir com melhorias e correções.

## Licença

Distribuído sob a licença [MIT](LICENSE).
