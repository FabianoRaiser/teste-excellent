# AGENTS.md — Teste Excellent

Contexto para agentes de IA e desenvolvedores que trabalham neste repositório.

## O que é este projeto

Teste técnico (CRUD de Cliente PJ, Produto e Pedido) para a Ecellent. Decisões em [`docs/arquitetura-decisoes.md`](docs/arquitetura-decisoes.md).

## Stack

| Parte | Tecnologia |
|-------|------------|
| Backend | NestJS, `/api/v1`, **TypeORM**, JWT, class-validator, PostgreSQL 18 |
| Frontend | React, Vite, TypeScript, **Material UI**, MUI X DataGrid, Axios, TanStack Query |
| Storage | MinIO (public-read; write só via backend autenticado) |
| Gateway (demo) | Nginx `:80` — `/`, `/api/v1`, `/images` |

## Estrutura

```text
docs/       # Decisões
infra/      # Docker, Nginx, .env.example
backend/    # NestJS + TypeORM
frontend/   # React + Vite + MUI
README.md   # Reprodução + seed
AGENTS.md
```

## DX

1. Compose **dev** em `infra/`: só Postgres + MinIO (`5432`, `9000`, `9001`).
2. Backend e frontend **locais** (`yarn start:dev` / `yarn dev`).
3. Compose **demo**: 5 containers; só Nginx na porta 80; TypeORM `synchronize` + seed no entrypoint.

## Regras críticas

- **Pedido:** `OPEN` (default) \| `CLOSED`. `totalAmount` persistido e atualizado só enquanto `OPEN`. Botão/ação para fechar.
- **Estoque:** valida na criação/edição; aborta se insuficiente; decrementa se ok; devolve no soft delete do pedido.
- **Produto:** não excluir se estiver em pedido `OPEN`.
- **Imagens:** multipart no create; upload MinIO **somente após** conclusão da criação; path `{productId}/{uuid}.{ext}`; PNG/JPEG/BMP; máx. 10 MB; apagar no MinIO junto com o produto.
- **CNPJ:** REGEX alfanumérico + **DV módulo 11**, depois proxy cnpj.ws.
- **Auth:** JWT; API autenticada (exceto health/auth).
- **Delete:** soft delete + anonimização de PII.
- **Idiomas:** UI **PT-BR** (`index.html` incluso); mensagens de erro da API **PT-BR** (via `ErrorNormalizer`).
- **Tema:** paleta turquesa/jade (MUI).
- **Listagens:** paginação + filtros (DataGrid).
- **HTTP client:** Axios (JWT interceptors) + TanStack Query.
- **ORM:** TypeORM entities em `backend/src/entities`.

## Convenções para agentes

- Documentar em PT-BR; atualizar changelog em `docs/arquitetura-decisoes.md` ao mudar arquitetura.
- Nomes de API/DB em inglês; labels de UI em português.
- Não commitar secrets; usar `infra/.env.example`.
- Mudanças focadas; sem refactors fora do pedido.
- Ordem: Auth → Cliente → Produto → Pedido → extras.
- **Não usar Prisma nem Mantine** — stack atual é TypeORM + Material UI.

## Referências

- [`docs/arquitetura-decisoes.md`](docs/arquitetura-decisoes.md)
- TypeORM: https://typeorm.io
- MUI: https://mui.com
- CNPJ alfanumérico: https://www.gov.br/receitafederal/pt-br/acesso-a-informacao/acoes-e-programas/programas-e-atividades/cnpj-alfanumerico
