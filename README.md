# Documind

Documind is an AI-powered document intelligence backend built with NestJS and Fastify. It turns uploaded PDFs into section-aware, searchable knowledge, then lets users ask questions and work with document passages through a tool-driven Gemini agent.

Unlike a basic chat wrapper, Documind combines PostgreSQL full-text search with vector similarity using reciprocal-rank fusion, and lets the agent either retrieve focused evidence or read passages in document order. Page and section filters keep retrieval targeted; longer reading tasks switch to batched map-reduce processing. Responses stream over Server-Sent Events, retain conversation history, and are designed to stay grounded in the uploaded document with page references.

## What makes Documind different

- **Document ingestion pipeline:** uploads are stored in MinIO-compatible object storage and processed asynchronously with BullMQ. The pipeline extracts page text and document outlines, creates ordered chunks, and generates Cohere embeddings.
- **Hybrid, scoped retrieval:** ranked full-text and semantic results are fused for focused questions, with optional page-range and section filters.
- **Agentic document workflows:** Gemini can search for specific evidence or retrieve passages in reading order for tasks such as summaries, comparisons, extraction, and translation.
- **Long-document strategy:** smaller reads are passed through directly; larger reads are processed in bounded batches and returned to the agent for synthesis. Translations and full-text rewrites are limited to five pages per request.
- **Live, persistent conversations:** assistant tokens stream over SSE, while messages and conversation history are stored in PostgreSQL. Usage credits are deducted transactionally.
- **Complete backend workflows:** authentication, email verification and password recovery, user-owned collections, Stripe subscriptions, storage webhooks, and admin APIs.

PDF ingestion runs asynchronously. Chat and document tasks run in the current request and conversation; they are not queued as background jobs.

## How it fits together

| Component               | Purpose                                                                   |
| ----------------------- | ------------------------------------------------------------------------- |
| NestJS / Fastify API    | Authentication and application endpoints under `/api`                     |
| PostgreSQL / Prisma     | Application data, vector storage, and full-text search                    |
| Redis / BullMQ          | Background PDF processing, storage cleanup, and shared LLM request pacing |
| Silo (MinIO-compatible) | PDF object storage and upload notifications                               |
| Gemini                  | Chat planning and document responses                                      |
| Cohere                  | Text embeddings                                                           |

PDF processing runs asynchronously after upload, and deleted document objects are removed by a storage worker. Chat requests are handled in the current conversation; the API does not create background chat or translation jobs.

## Quick start with Docker Compose

### Prerequisites

- Docker Engine and Docker Compose v2
- A Gemini API key and a Cohere API key
- A frontend origin to allow through CORS (for local development, typically `http://localhost:5173`)

### 1. Configure the environment

```bash
cp .env.example .env
```

Edit `.env` before starting the stack. In particular, replace the database, MinIO, and JWT secrets, and provide `GEMINI_API_KEY`, `COHERE_API_KEY`, and `FRONTEND_URL`. Keep `POSTGRES_PASSWORD` and its matching password in `DATABASE_URL` the same; use URL-safe characters because Compose constructs the container's database URL from it.

### 2. Build and start the services

```bash
docker compose up --build -d
docker compose ps
docker compose logs -f app
```

The API container runs `prisma migrate deploy` before starting the server.

### 3. Open the local services

| Service              | Address                                  |
| -------------------- | ---------------------------------------- |
| API                  | <http://localhost:3000>                  |
| Health check         | <http://localhost:3000/api/health>       |
| API reference        | <http://localhost:3000/reference>        |
| OpenAPI document     | <http://localhost:3000/api/openapi.json> |
| Silo / MinIO console | <http://localhost:9001>                  |

The API reference is available when `NODE_ENV` is not `production`. Sign in to the storage console with `MINIO_ROOT_USER` and `MINIO_ROOT_PASSWORD` from `.env`.

The API, PostgreSQL, Redis, and object-storage ports are bound to localhost. Named Docker volumes retain database, Redis, and object-storage data across container restarts.

### Common Compose commands

```bash
docker compose logs -f app       # Follow API logs
docker compose restart app       # Restart the API
docker compose up --build -d app # Rebuild and restart the API
docker compose down              # Stop containers; keep data volumes
```

`docker compose down -v` also deletes the named data volumes and their contents. Use it only when you intend to remove local database, Redis, and object-storage data.

## Configuration

`.env.example` documents the variables used by the app and Compose.

| Variable(s)                                                                       | Purpose                                                                                          |
| --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`                               | Create the local PostgreSQL database and user                                                    |
| `DATABASE_URL`                                                                    | Database URL for running the API on the host; Compose overrides it to use the `postgres` service |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`                                      | Redis connection for the API and BullMQ                                                          |
| `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`                                          | Object-storage credentials                                                                       |
| `MINIO_ENDPOINT`, `MINIO_PORT`                                                    | API-to-storage address; Compose sets the endpoint to `minio` inside Docker                       |
| `MINIO_PUBLIC_ENDPOINT`, `MINIO_PUBLIC_PORT`, `MINIO_PUBLIC_USE_SSL`              | Address embedded in presigned URLs and opened by the user's browser                              |
| `MINIO_BUCKET`, `MINIO_USE_SSL`, `MINIO_WEBHOOK_SECRET`, `MINIO_WEBHOOK_ENDPOINT` | Storage bucket, transport setting, webhook authentication, and optional callback override        |
| `GEMINI_API_KEY`, `COHERE_API_KEY`                                                | Credentials for chat and embedding providers                                                     |
| `FRONTEND_URL`                                                                    | Frontend origin allowed by the API's CORS configuration                                          |
| `JWT_ACCESS_SECRET`                                                               | Secret used for access-token signing                                                             |
| `NODE_ENV`                                                                        | Set to `development` to enable the API reference                                                 |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD`                                                | Email delivery settings                                                                          |
| `APP_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_*`      | Stripe checkout, portal, and webhook settings                                                    |

Keep `MINIO_PUBLIC_ENDPOINT` reachable from the browser. The Compose default, `localhost`, is intended for local use; deployments accessed from another machine need their public storage hostname and appropriate TLS configuration.

Never commit `.env` or real credentials. Rotate any credentials that were previously committed to source control.

Document content is sent to Gemini for chat and task processing and to Cohere for embeddings. Consider your providers' data policies before using confidential documents.

## API overview

All API routes use the `/api` prefix. The interactive API reference lists request and response schemas when enabled.

| Route group                                              | Examples                                                                 |
| -------------------------------------------------------- | ------------------------------------------------------------------------ |
| `/api/auth`                                              | Register, login, refresh, logout, email verification, and password reset |
| `/api/users`                                             | Current-user profile                                                     |
| `/api/collections`                                       | Create and list collections                                              |
| `/api/documents`                                         | List, inspect, download, and retry document processing                   |
| `/api/collections/:id/documents/upload-url`              | Request a document upload URL                                            |
| `/api/documents/:id/conversations`, `/api/conversations` | Create conversations and read or send messages                           |
| `/api/subscriptions`                                     | View subscription, create checkout, and open the billing portal          |
| `/api/dashboard`, `/api/admin`                           | Dashboard and administrative endpoints                                   |
| `/api/webhooks`                                          | Storage and Stripe callbacks                                             |

## Error responses

Non-streaming HTTP errors use a consistent JSON shape with `statusCode`, `code`, `message`, `timestamp`, and `path`. Existing domain-specific error codes are preserved; validation errors may return an array in `message`. Errors after a chat event stream has started are sent as stream events because the HTTP response can no longer be replaced.

Prisma write errors are translated to appropriate HTTP statuses: missing records return `404`, unique or relation conflicts return `409`, invalid persisted data returns `400`, and transaction conflicts return `409`. Unexpected server and database failures return a generic message; internal exception details are logged by the API and are not included in the response.

```json
{
  "statusCode": 404,
  "code": "RESOURCE_NOT_FOUND",
  "message": "The requested record could not be found.",
  "timestamp": "2026-12-27T05:15:16.356Z",
  "path": "/api/collections/collection-id"
}
```

## Development and operations

The same Docker stack can be used while iterating on the API. After changing application code, rebuild the API image:

```bash
docker compose up --build -d app
```

Useful project scripts:

```bash
npm run build
npm test
npm run test:e2e
npx prisma db seed
```

For local development, set `SEED_USER_EMAIL` and `SEED_USER_PASSWORD` in `.env`, then run `npx prisma db seed`. The seed creates or verifies that regular user, a `My Documents` collection, and a free subscription. It is idempotent and refuses to run when `NODE_ENV=production`.

HTTP endpoints have a default limit of 100 requests per client IP per minute. Authentication endpoints have tighter limits; document upload URL creation and chat message submission are limited to 10 requests per minute. The limiter uses in-memory storage, so configure a shared throttler store before running multiple API replicas.

Application logs avoid document contents, chat messages, tokens, and authentication codes. Logs are operational output, not a durable audit record.
