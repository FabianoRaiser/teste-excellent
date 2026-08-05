# Infra

Configs Docker e gateway Nginx.

## Modos

| Compose | Serviços | Quando usar |
|---------|----------|-------------|
| **dev** (`docker-compose.yml`) | PostgreSQL 18 + MinIO | Desenvolvimento (back/front locais) |
| **demo** (`docker-compose.demo.yml`) | + Backend + Frontend + Nginx | Avaliação / apresentação |

## Dev

```bash
cd infra
cp .env.example .env
docker compose --env-file .env up -d
```

Portas: Postgres `5432`, MinIO API `9000`, Console `9001`.

Bucket `products` criado com leitura pública pelo serviço `minio-init`.

## Demo

```bash
cd infra
cp .env.example .env
docker compose -f docker-compose.demo.yml --env-file .env up -d --build
```

Única porta publicada: **80** (Nginx).

Rotas: `/` → frontend, `/api/v1` → backend, `/images` → MinIO.

## Convenções

- Variáveis em `.env.example` nesta pasta.
- Healthchecks em postgres, minio e backend (demo).
- Backend: TypeORM `synchronize` (`TYPEORM_SYNC=true`) + seed opcional (`RUN_SEED=true`) no entrypoint.
