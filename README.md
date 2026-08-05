# Teste Excellent — CRUD Cliente / Produto / Pedido

Monorepo do teste técnico (NestJS + React) com PostgreSQL, MinIO e Nginx.

## Stack

| Camada | Tecnologia |
|--------|------------|
| Backend | NestJS, TypeORM, JWT, class-validator |
| Frontend | React, Vite, TypeScript, Material UI, DataGrid, Axios, TanStack Query |
| Banco | PostgreSQL 18 |
| Storage | MinIO |
| Gateway (demo) | Nginx `:80` |

## Pré-requisitos

- Node.js 22+
- Yarn Classic (v1)
- Docker + Docker Compose

## Desenvolvimento (recomendado)

### 1. Infra (Postgres + MinIO)

```bash
cp infra/.env.example infra/.env
docker compose -f infra/docker-compose.yml --env-file infra/.env up -d
```

Portas: Postgres `5432`, MinIO API `9000`, Console `9001`.

### 2. Backend

```bash
cd backend
cp ../infra/.env.example .env   # ajuste DATABASE_URL para localhost se necessário
yarn install
yarn start:dev
```

API: `http://localhost:3000/api/v1`  
Health: `GET /api/v1/health`

Seed (opcional):

```bash
yarn seed
```

### 3. Frontend

```bash
cd frontend
yarn install
yarn dev
```

UI: `http://localhost:5173` (`lang="pt-BR"`)

## Credenciais do seed

| Campo | Valor |
|-------|--------|
| E-mail | `demo@excellent.local` |
| Senha | `Demo@123` |

## Demo (5 containers)

```bash
cp infra/.env.example infra/.env
docker compose -f infra/docker-compose.demo.yml --env-file infra/.env up -d --build
```

Acesse `http://localhost` (Nginx). Rotas:

- `/` → frontend
- `/api/v1` → backend
- `/images` → MinIO (bucket `products`)

## Quality gates

```bash
# Backend
cd backend && yarn typecheck && yarn test

# Frontend
cd frontend && yarn typecheck && yarn build
```

Na raiz (com deps instaladas em `backend/` e `frontend/`):

```bash
yarn quality
```

CI: [`.github/workflows/ci.yml`](.github/workflows/ci.yml)

## Endpoints principais

| Método | Path |
|--------|------|
| POST | `/api/v1/auth/register`, `/api/v1/auth/login` |
| GET | `/api/v1/health` |
| CRUD | `/api/v1/clients`, `/api/v1/products`, `/api/v1/orders` |
| GET | `/api/v1/clients/cnpj/:cnpj` |
| POST | `/api/v1/products/:id/images` |
| DELETE | `/api/v1/products/:id/images/:imageId` |
| PATCH | `/api/v1/orders/:id/close` |

Mensagens de erro da API em **PT-BR** (via `ErrorNormalizer`).

Documentação de arquitetura: [`docs/arquitetura-decisoes.md`](docs/arquitetura-decisoes.md) · [`AGENTS.md`](AGENTS.md)
