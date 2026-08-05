# Decisões de Arquitetura — Teste Excellent (CRUD Produto/Pedido)

Documento vivo para registrar o que já foi fechado e o que ainda precisa de alinhamento antes de implementar.

**Fonte do escopo:** `TESTE DEV NODE.pdf` (Ecellent — Desenvolvedor NODE/PHP Pleno)  
**Última atualização:** 2026-08-05

---

## 1. Escopo funcional

### 1.1 Escopo obrigatório (PDF)

| Domínio | Funcionalidades |
|---------|-----------------|
| **Cliente (PJ)** | Listagem; cadastro com ID, Razão Social, CNPJ, E-mail; autofill via API pública [cnpj.ws](https://www.cnpj.ws) a partir do CNPJ |
| **Produto** | Listagem (editar/excluir); cadastro/edição com Descrição, Valor de Venda, Estoque, **uma ou mais imagens**; exclusão com confirmação (modal) |
| **Pedido** | Listagem (excluir); novo pedido vinculando **cliente** + **um ou mais produtos** com **quantidade**; exclusão com confirmação |

Requisitos técnicos do edital: Docker; Postgres ou MySQL; NestJS no backend; Angular ou React no frontend (Bootstrap ou Material).

### 1.2 Escopo extra (além do PDF)

| Domínio | Extra |
|---------|--------|
| **Cliente** | Edição e exclusão (soft delete + anonimização), com confirmação |
| **Pedido** | Edição enquanto `status = OPEN`; botão **Fechar pedido** (`CLOSED`); filtros na listagem |
| **Auth** | Login/registro mínimos com **JWT** (todas as rotas de escrita autenticadas) |
| **UX** | Paginação + filtros via **MUI DataGrid** em todas as listagens |

> Ordem: Auth → Cliente → Produto (+ imagens) → Pedido → extras de edição.

---

## 2. Decisões fechadas

### 2.1 Stack

| Camada | Escolha | Observação |
|--------|---------|------------|
| Backend | **NestJS** + API REST | Prefixo `/api/v1` |
| ORM | **TypeORM** | Entities + repositórios NestJS |
| Frontend | **React + Vite + TypeScript** | |
| UI | **Material UI (MUI)** + **DataGrid** | Listagens paginadas |
| Banco | **PostgreSQL 18** | |
| Object storage | **MinIO** | Public-read; write só via backend autenticado |
| Gateway (demo) | **Nginx** HTTP (sem SSL) | Porta **80** única publicada |
| Auth | **JWT** (`@nestjs/jwt` + Passport) | Mensagens de API em inglês |

### 2.2 Estrutura do monorepo

```text
/
├── AGENTS.md
├── README.md                 # Reprodução + seed (raiz)
├── docs/
├── infra/
│   ├── .env.example
│   ├── docker-compose.yml          # dev: postgres + minio
│   ├── docker-compose.demo.yml     # demo: 5 serviços
│   ├── nginx/
│   └── ...
├── backend/
└── frontend/
```

### 2.3 Docker

| Modo | Serviços | Uso |
|------|----------|-----|
| **Dev** | PostgreSQL 18 + MinIO | Back/front locais |
| **Demo** | Postgres + MinIO + Backend + Frontend + Nginx | Avaliação |

- Demo: **somente** Nginx `:80` publicado.  
- Dev MinIO: API `:9000`, Console `:9001`.  
- Dev Postgres: `:5432`.  
- **Healthchecks** em todos os serviços críticos (postgres, minio, backend) + `depends_on: condition: service_healthy`, simulando stage.  
- Backend demo: TypeORM `synchronize` (+ seed opcional) no start/entrypoint.  
- Variáveis: **`infra/.env.example`** (sem secrets commitados).

### 2.4 Rotas Nginx (demo)

| Path | Upstream |
|------|----------|
| `/` | Frontend (static) |
| `/api/v1` | Backend |
| `/images` | MinIO (GET público) |

### 2.5 TypeORM

- Entities em `backend/src/entities` (`User`, `Client`, `Product`, `ProductImage`, `Order`, `OrderItem`).
- `TypeOrmModule.forRootAsync` com `DATABASE_URL`; `synchronize` controlado por `TYPEORM_SYNC` (default `true` no demo/dev).
- Soft delete via `DeleteDateColumn` (`deletedAt`) + anonimização de PII no cliente.
- Transações via `DataSource.transaction` (estoque/pedidos).

### 2.6 Pedido — status, total e estoque

| Campo / regra | Decisão |
|---------------|---------|
| `status` | Enum: `OPEN` (padrão na criação) \| `CLOSED` |
| `valorTotal` | **Persistido**; recalculado enquanto `OPEN` (create/update de itens) |
| Fechar | Ação explícita (botão / `PATCH .../close`); após `CLOSED`, itens e total **imutáveis** |
| Estoque na criação | Valida todos os itens; se insuficiente → **não cria** + erro; se ok → **decrementa** na transação |
| Estoque na edição (`OPEN`) | Ajusta pela diferença; aborta se insuficiente |
| Estoque na exclusão (soft) | **Devolve** quantidades se o pedido ainda impactava estoque (pedido `OPEN` ou já decrementado na criação) |
| Estoque ao fechar | Não altera (já reservado na criação/edição) |

API de erro de estoque (EN), ex.:  
`{ "statusCode": 409, "message": "Order cannot be completed: insufficient stock", "errors": [...] }`.

### 2.7 Preço no item

- `PedidoItem.unitPrice` (snapshot de `Product.salePrice` na inclusão/alteração enquanto `OPEN`).  
- `Order.totalAmount` = soma(`quantity * unitPrice`), persistido e atualizado só se `OPEN`.

### 2.8 Produto — exclusão e imagens

- **Bloquear** exclusão (soft) se o produto estiver em **qualquer pedido `OPEN`**.  
- Pedidos só `CLOSED`: exclusão do produto permitida (soft + anonimização / limpeza de imagens conforme §2.9).  
- **Upload na criação:** o client envia multipart (dados + arquivos) no create; arquivos ficam em buffer/temp **até a conclusão bem-sucedida** da criação do produto; **só então** sobem ao MinIO e gravam-se `ProductImage`. Se MinIO falhar após o commit do produto, compensar (retry curto ou marcar falha e rollback lógico — detalhar na implementação).  
- Naming: `products/{productId}/{uuid}.{ext}`.  
- MIME: **PNG, JPEG, BMP** e correlatas de imagem bitmap (`image/png`, `image/jpeg`, `image/bmp`; avaliar `image/webp` como correlata opcional).  
- Tamanho máx.: **10 MB por arquivo** (recomendado; 100 MB é excessivo para foto de produto).  
- Ao excluir produto/imagem: **remover objetos no MinIO** (sem órfãos).

### 2.9 Soft delete + anonimização

- Soft delete em entidades de negócio (`deletedAt`).  
- Anonimização de PII no cliente (ex.: `razaoSocial`/`email`/`cnpj` → valores placeholder irreversíveis) no soft delete.  
- Listagens e FKs respeitam registros soft-deleted (não reaparecem; pedidos históricos podem manter referência com dados anonimizados).

### 2.10 CNPJ

1. Normalizar (strip máscara, upper-case).  
2. REGEX: `^[A-Z0-9]{12}[0-9]{2}$`.  
3. Validar **DV módulo 11** (ASCII − 48 por caractere, pesos RFB).  
4. Só então chamar cnpj.ws (proxy autenticado no backend).  
5. CNPJ único entre registros não deletados.

### 2.11 API e contratos

| ID | Decisão |
|----|---------|
| **A1** | Rotas: `/api/v1/clients`, `/api/v1/products`, `/api/v1/orders`, `/api/v1/clients/cnpj/:cnpj`, `/api/v1/auth/...` |
| **A2** | Listagens **paginadas** (page, pageSize) + filtros (ex. orders: `status`, `clientId`, `dateFrom`/`dateTo`; products/clients: busca textual). “Exibir todos” = listagem paginada, não dump único |
| **A3** | Create produto com multipart; MinIO só após sucesso da criação |
| **A4** | Erro: `{ statusCode, message, errors?: [...] }` (messages em **EN**) |
| **A5** | DTOs + **class-validator** / **class-transformer** (padrão Nest) |
| **A6** | CORS: em **dev**, origin do Vite; em **demo**, origin do Nginx/`*` restrito ao host da demo. Credenciais/JWT via `Authorization` header; métodos e headers explícitos |

### 2.12 MinIO

| ID | Decisão |
|----|---------|
| **M1** | Bucket **public-read**; **write/delete só pelo backend** com credenciais (e rotas JWT) |
| **M3** | `products/{productId}/{uuid}.{ext}` |
| **M4** | PNG/JPEG/BMP (+ correlatas); **10 MB**/arquivo |
| **M5** | Apagar no MinIO junto com soft delete de produto/imagem |
| **M6** | Dev: `9000` (API), `9001` (console) |

### 2.13 Frontend

| ID | Decisão |
|----|---------|
| **F1** | React Router; telas do PDF + extras por contexto (fechar pedido, auth, filtros) |
| **F2** | **Axios** (transporte + interceptors JWT) + **TanStack Query** (cache/listagens) |
| **F5** | Dialogs MUI para confirmações |
| **F6** | Paleta **turquesa / jade** (MUI theme) |
| Listagens | **MUI X DataGrid** (paginação, page sizes, filtros) |
| Idioma UI | **PT-BR** — inclusive `index.html` (`lang="pt-BR"`, título, meta) |
| Idioma API | **PT-BR** nas mensagens de erro (via `ErrorNormalizer`) |

### 2.14 Qualidade e auth

| ID | Decisão |
|----|---------|
| **Q1** | Testes **unitários** (services/domínio) + **quality gates** automatizados (lint, typecheck, test no CI ou script pré-commit/PR) |
| **Q2** | **README** na raiz + **seed** reproduzível |
| **Q3** | **Auth JWT** (login; rotas mutáveis protegidas; leitura pública ou também protegida — default: API autenticada exceto health/login) |
| **Q4** | **Soft delete + anonimização** |
| **Q5** | UI PT-BR / API EN |

---

## 3. Modelo de dados (congelado em alto nível)

```
User
  id, email (unique), passwordHash, createdAt, updatedAt, deletedAt?

Client
  id, legalName, cnpj (unique among active), email,
  createdAt, updatedAt, deletedAt

Product
  id, description, salePrice, stock,
  createdAt, updatedAt, deletedAt

ProductImage
  id, productId, objectKey, sortOrder?, createdAt, deletedAt?

Order
  id, clientId, status (OPEN|CLOSED), totalAmount,
  createdAt, updatedAt, deletedAt, closedAt?

OrderItem
  id, orderId, productId, quantity, unitPrice
```

Nomes de colunas/API em **inglês**; labels da UI em **PT-BR**.

Relações: Client 1:N Order; Order 1:N OrderItem; Product 1:N OrderItem; Product 1:N ProductImage.

---

## 4. Cliente HTTP (F2) — fechado

**Axios + TanStack Query (`@tanstack/react-query`).**

| Camada | Responsabilidade |
|--------|------------------|
| **Axios** | Chamadas HTTP, timeout, upload multipart, interceptors (`Authorization: Bearer`), tratamento uniforme de erros da API |
| **TanStack Query** | Cache, retry, estados de loading/error, invalidação após mutations — listagens paginadas/filtradas (DataTable) |

Alternativas descartadas: `fetch` puro; Axios sem Query.

---

## 5. Diagramas

### 5.1 Demo

```text
Browser → Nginx :80
            ├─ /          → frontend
            ├─ /api/v1/*  → backend (JWT)
            │                ├─ Prisma → PostgreSQL
            │                └─ S3 SDK → MinIO (put/delete)
            └─ /images/*  → MinIO (public GET)
```

### 5.2 Dev

```text
Vite :5173 ──► Nest :3000 ──► Postgres :5432
                    └────────► MinIO :9000 (:9001 console)
```

---

## 6. Próximos passos

1. Scaffold `infra/` (compose dev/demo, Nginx, healthchecks, `.env.example`).  
2. Scaffold `backend/` (Nest + Prisma + JWT + gates).  
3. Scaffold `frontend/` (Vite + Mantine tema jade/turquesa + DataTable + Axios + TanStack Query).  
4. Seed + README na raiz.  
5. Implementar domínios na ordem da §1.2.

---

## 7. Changelog

| Data | Decisão |
|------|---------|
| 2026-08-05 | Stack inicial + Nginx routes + monorepo + Docker dev/demo |
| 2026-08-05 | Estoque: decrementa / devolve / aborta se insuficiente |
| 2026-08-05 | Snapshot `unitPrice`; proxy CNPJ + REGEX alfanumérico |
| 2026-08-05 | Escopo extra cliente/pedido; AGENTS.md + infra/ |
| 2026-08-05 | `totalAmount` persistido; status `OPEN`/`CLOSED`; botão fechar; total só atualiza se `OPEN` |
| 2026-08-05 | Bloquear exclusão de produto se estiver em pedido `OPEN` |
| 2026-08-05 | Upload multipart no create; MinIO só após conclusão |
| 2026-08-05 | Paginação padrão + Mantine DataTable + filtros |
| 2026-08-05 | DV CNPJ módulo 11 obrigatório |
| 2026-08-05 | A1–A6, M1–M6, C4–C7, F1/F5/F6, Q1–Q5 fechados |
| 2026-08-05 | JWT; soft delete + anonimização; UI PT-BR / API EN; tema turquesa/jade |
| 2026-08-05 | Limite imagem 10 MB; MIME png/jpeg/bmp |
| 2026-08-05 | F2: Axios + TanStack Query |
| 2026-08-05 | ORM: **TypeORM** (substitui Prisma); UI: **Material UI + DataGrid** (substitui Mantine) |
| 2026-08-05 | Pedido.status como `varchar`; `ErrorNormalizer` com mensagens de erro da API em PT-BR |
