# Backend — Teste Excellent

API REST em **NestJS** para o CRUD de Cliente (PJ), Produto e Pedido. Ver decisões de arquitetura em [`../docs/arquitetura-decisoes.md`](../docs/arquitetura-decisoes.md) e contexto geral em [`../AGENTS.md`](../AGENTS.md).

## Stack

- **NestJS** (Express) — prefixo global `/api/v1`
- **Prisma "Next"** (`prisma-client`, adapter `pg`) — PostgreSQL 18
- **JWT** (`@nestjs/jwt` + Passport) — todas as rotas exceto `/health` e `/auth/*` exigem token
- **MinIO** (S3-compatible) via `@aws-sdk/client-s3` para imagens de produto
- **class-validator** / **class-transformer** para DTOs
- **Jest** para testes unitários e e2e

## Pré-requisitos

- Node 22+, Yarn Classic
- Postgres + MinIO rodando (via `infra/docker-compose.yml`, modo dev)

## Configuração local

```bash
cd infra && docker compose up -d   # sobe Postgres (5432) + MinIO (9000/9001)
cd ../backend
cp .env.example .env               # ajuste se necessário
yarn install
yarn prisma:generate
yarn prisma:migrate                # cria/aplica migrations (dev)
yarn seed                          # usuário demo + clientes/produtos/pedido de exemplo
yarn start:dev
```

A API sobe em `http://localhost:3000/api/v1`. Health check público: `GET /api/v1/health`.

### Usuário de demonstração (seed)

```
email: demo@excellent.local
senha: Demo@123
```

## Scripts

| Script | Descrição |
|--------|-----------|
| `yarn start:dev` | Sobe a API em modo watch |
| `yarn build` | Compila para `dist/` |
| `yarn start:prod` | Roda a build (`node dist/main.js`) |
| `yarn lint` | ESLint com `--fix` |
| `yarn typecheck` | `tsc --noEmit` |
| `yarn test` | Testes unitários (Jest) |
| `yarn test:e2e` | Testes e2e (requer banco disponível) |
| `yarn test:cov` | Testes unitários com cobertura |
| `yarn prisma:generate` | Gera o Prisma Client em `src/generated/prisma` |
| `yarn prisma:migrate` | Cria/aplica migration em dev (`prisma migrate dev`) |
| `yarn prisma:deploy` | Aplica migrations pendentes (produção/CI) |
| `yarn seed` | Popula o banco com dados de exemplo |

## Estrutura

```text
src/
  auth/         # register/login, JWT strategy/guard, decorator @Public()
  clients/      # CRUD Cliente PJ + validação/consulta de CNPJ
  products/     # CRUD Produto + upload de imagens (multipart -> MinIO)
  orders/       # CRUD Pedido, controle de estoque, status OPEN/CLOSED
  prisma/       # PrismaService (adapter-pg) + módulo global
  storage/      # StorageService (S3Client para MinIO) + módulo global
  health/       # GET /health (público)
  common/       # DTOs de paginação, filtro global de exceções, decorators
  generated/    # Prisma Client gerado (não versionado)
prisma/
  schema.prisma
  seed.ts
  migrations/
```

## Regras de negócio implementadas

- **CNPJ:** normalização + regex alfanumérico + dígito verificador módulo 11 (RFB), depois autofill via [cnpj.ws](https://www.cnpj.ws) (`GET /clients/cnpj/:cnpj`).
- **Cliente:** soft delete com anonimização de `legalName`/`email`/`cnpj`.
- **Produto:** upload de imagens só após a criação do produto ter sucesso; se o upload ao MinIO falhar, os objetos já enviados são removidos, o produto é soft-deletado e a API retorna `502`. Exclusão bloqueada se o produto estiver em algum pedido `OPEN`.
- **Pedido:** valida estoque na criação/edição (transação); retorna `409` com `"Order cannot be completed: insufficient stock"` se insuficiente; `totalAmount` é persistido e só recalculado enquanto `OPEN`; `PATCH /orders/:id/close` fecha o pedido; soft delete devolve o estoque reservado.

## Variáveis de ambiente

Ver [`.env.example`](./.env.example). Principais grupos: banco (`DATABASE_URL`), JWT (`JWT_SECRET`, `JWT_EXPIRES_IN`), MinIO (`MINIO_*`, `PUBLIC_IMAGES_BASE_URL`) e CNPJ.ws (`CNPJ_WS_BASE_URL`, `CNPJ_WS_TOKEN`).

## Docker (build de produção)

```bash
docker build -t excellent-backend .
```

O `docker-entrypoint.sh` roda `prisma migrate deploy` (e `seed` se `RUN_SEED=true`) antes de iniciar `node dist/main.js`. Usado pelo `infra/docker-compose.demo.yml`.
