# RetailLens

[Live demo](https://retaillens-3j37f4neca-uc.a.run.app) · hosted entirely on GCP.

An unofficial, local product discovery lab for learning search engineering. Walmart, Amazon and Target are retailer filters and original visual themes; this project has no affiliation with them. Every generated product, price and stock status is simulated. No checkout, real offers, scraping, embeddings or LLM calls.

Phase 1 implementation is verified at 10k, 100k and 1M records. Local demo is restored to 10k. See the validation record for commands, measured evidence and limitations; the developer accepted Phase 1 on December 3, 2026. Phase 2 semantic retrieval is next and has not started.

## Architecture

View the current [architecture diagram](docs/diagrams/architecture.html) and [search sequence](docs/diagrams/search-sequence.html) as standalone, offline HTML.

- `retaillens-web/`: React, TypeScript, Vite, TanStack Query, IntersectionObserver cursor scrolling and original SVG illustrations.
- `retaillens-search-service/`: Fastify, TypeScript, official Elasticsearch JavaScript client, signed PIT cursors and PostgreSQL demo profiles.
- `retaillens-data-pipeline/`: Python 3.12, streaming deterministic NDJSON, validation, SQLite-backed deduplication, retried bulk indexing and atomic alias publication.
- Elasticsearch is the search projection; PostgreSQL stores explicit preferences only. Anonymous searches have no database dependency. Authorized retailer adapters currently report unavailable and fall back to visibly synthetic mode.

The backend was changed from the original Java specification to Fastify at the developer’s request. See [AGENTS.md](AGENTS.md), [ROADMAP.md](ROADMAP.md), [validation](docs/VALIDATION.md), [compatibility](docs/COMPATIBILITY.md) and [approved relevance fixtures](docs/RELEVANCE.md).

## Run locally

Install Docker with Compose. Allow roughly 8 GB Docker memory and 10 GB free disk for the initial stack and image builds; inspect actual usage before scaling. Elasticsearch uses a 1 GB heap, one primary shard and zero replicas. All published ports bind to `127.0.0.1`. Security-disabled Elasticsearch is exclusively for this isolated development setup.

```bash
cp .env.example .env
# Full stack, including inspection UI and profile storage:
docker compose up -d --build elasticsearch kibana postgres search-service web
# Seed and publish the catalog:
docker compose run --rm data-pipeline generate --count 10000 --seed 42
docker compose run --rm data-pipeline ingest
# Explicit pipeline refresh; a browser reload does not refresh the catalog:
docker compose run --rm data-pipeline refresh --source synthetic
```

Open [catalog](http://localhost:5173), [API health](http://localhost:8080/actuator/health) or [Kibana](http://localhost:5601). The API can be healthy before a catalog exists; search then explains that indexing is required.

For a smaller anonymous baseline, start only Elasticsearch, API and web, then run generation/ingestion separately:

```bash
docker compose up -d --build elasticsearch search-service web
# Add profile storage when needed:
docker compose up -d postgres
```

Compose maps root configuration explicitly. Changing API/web ports also changes the browser API build argument and CORS origin; rebuild web after changes. Each project includes its own `.env.example`. Host processes use `localhost`; containers use `elasticsearch:9200` and `postgres:5432`. `VITE_API_BASE_URL` is public, build-time browser configuration; keep secrets out of it. Copy or export environment variables before host commands; templates are not automatically loaded.

## Search and preferences

Use the compact retailer switch in the header, type `cilantro` in the centered search field, then scroll continuously. Filters and personalization are in the settings icon. The bottom chat composer can submit product searches (for example, “Find running shoes”) and opens a small conversation panel; it is a deterministic catalog helper without LLM calls. The page keeps only the header, count, product grid and chat composer. The displayed count is exact for the PIT snapshot. Filters and retailer/profile changes start a new search. An expired cursor preserves current cards and offers an explicit restart. Cursors are HMAC-signed and bound to query, filters, page size, retailer and profile revision. A process restart invalidates existing signatures; restart the search when prompted. Abandoned PITs expire automatically.

Search uses BM25 with boosted name/category/brand, controlled synonyms and AND intent matching. A bounded multiplier (at most 1.35) adds popularity and explicit preferences without adding nonmatching products. Empty search browses by popularity and stable ID. `bm25Only=true` preserves a pure lexical evaluation mode for textual queries. Suggestions use a separate prefix index, deterministic synthetic frequency priors and optional preference boosts; product previews are currently empty.

Save preferences such as departments `men`, interests `running`; compare `shoes` with personalization on/off. Demo profile IDs are stored in browser localStorage and are not authentication. Preferences persist in this local PostgreSQL service, not a remote account. Gender and DOB are omitted. Reset/delete removes the stored profile and browser ID. No simulated history is used yet.

```bash
curl 'http://localhost:8080/api/v1/search?q=cilantro&retailer=walmart&limit=24'
curl 'http://localhost:8080/api/v1/search?q=shoes&retailer=walmart&bm25Only=true'
curl 'http://localhost:8080/api/v1/suggestions?q=shoe&retailer=walmart'
curl -X PUT 'http://localhost:8080/api/v1/profiles/demo' \
  -H 'Content-Type: application/json' \
  -d '{"displayName":"Demo","departments":["men"],"interests":["running"],"styles":[],"brands":[],"colors":[],"minPriceCents":null,"maxPriceCents":null}'
curl 'http://localhost:8080/api/v1/search?q=shoes&retailer=walmart&profileId=demo'
curl 'http://localhost:8080/api/v1/profiles/demo'
curl -X DELETE 'http://localhost:8080/api/v1/profiles/demo'
```

Pass `nextCursor` back URL-encoded with the identical parameters. Default page size is 24; maximum 100. Errors use `{error:{code,message,requestId}}`, with `X-Request-ID`. Expiry is HTTP 410; malformed/mismatched cursors are HTTP 400. Clients cannot submit Elasticsearch DSL. Profiles cap list sizes, and sensitive payloads/query strings are excluded from server logs.

## GCP deployment

The whole app is deployed on GCP: Cloud Run frontend, private Compute Engine container stack, authenticated Elasticsearch and persistent PostgreSQL storage. See [GCP deployment and operations](deploy/gcp/README.md). The local Compose configuration remains available for learning and benchmarks.

## Development and checks

Node 22.12+ and Python 3.12 are the supported host runtimes. Each project runs independently:

```bash
cd retaillens-search-service
npm ci
npm run build
npm test
npm run test:integration # requires seeded Elasticsearch and PostgreSQL on localhost
npm run dev
```

```bash
cd retaillens-web
npm ci
npm run build
npm test
npm run dev
npx playwright install chromium
npm run test:e2e # requires API, seeded catalog and web on localhost
```

```bash
cd retaillens-data-pipeline
python3 -m unittest discover -s tests -v
python3 -m retaillens generate --count 10000 --seed 42
python3 -m retaillens ingest
python3 -m retaillens status
```

Install the Python developer tools with `python3 -m pip install -r retaillens-data-pipeline/requirements-dev.txt`. From the repository root, `scripts/check.sh` runs format, unit and build checks. Use pinned Prettier for TypeScript/CSS/JSON/YAML/Markdown and Ruff for Python. Lockfiles pin transitive Node dependencies. Dockerfiles use fixed version tags, with no `latest` base tags.

## Data publication and operations

Generated NDJSON and manifest include seed, generator version, fixed timestamp, SHA-256, counts and retailer distribution. Identical generation inputs produce identical bytes. Original SVG assets have no third-party image dependencies. Synthetic records have no working product URLs.

Ingest validates the entire manifest, schema and retailer/source-ID uniqueness before creating indices. Bulk indexing retries transient failures with backoff, validates final counts and moves catalog plus suggestion aliases in one operation. A failure writes `status.json` and exits nonzero, keeping previous aliases active. Pipeline files persist in a named volume across one-shot containers. Concurrent pipeline runs against the same volume are unsupported; run one refresh at a time.

Old versioned indices remain available for active PITs and rollback. After at least the cursor TTL plus a safety margin, inspect `GET /_cat/indices` and delete only concrete obsolete `products-*`/`suggestions-*` indices that are not current alias targets. Retention cleanup is manual in this lab; monitor disk usage. Rollback moves both aliases to a previously validated matching version with `POST /_aliases`.

```bash
docker compose run --rm data-pipeline status
docker compose logs search-service
docker compose down # retains named volumes
```

## Benchmarks and next steps

Read [benchmark instructions and measured results](docs/BENCHMARKS.md). Measure 10k first, then 100k and 1M after resource assessment:

```bash
docker compose run --rm data-pipeline generate --count 1000000 --seed 42
docker compose run --rm data-pipeline ingest
python3 scripts/benchmark.py --label 1m --repeats 10
```

The benchmark harness reports first-page p50/p95, suggestions, exact-count comparison, index bytes and relevance against approved v1 judgments. The developer approved fixture version 1 on December 3, 2026; metrics measure agreement with these simple synthetic judgments. These are local synthetic experiments, not real customer engagement evidence.

Phase 1 remains current until measured baseline and any scale limitations are explicitly accepted. The next search evolution is Phase 2 semantic retrieval, followed by hybrid, structured intent, bounded agents and cross-mode experimentation. Preserve the lexical baseline throughout.

Chat voice input: select the microphone, allow browser microphone access, speak in English, then review/edit the transcript and send. Select the microphone again or press Escape to stop. Uses the browser Web Speech API (including the prefixed implementation); speech may be processed by the browser provider. Availability varies by browser; unsupported or denied access leaves typed chat available. No audio is stored by RetailLens.

Frontend component development: see [the web guide](retaillens-web/README.md) for component boundaries, Storybook theme/state examples and isolated browser checks. Start it with `npm --prefix retaillens-web run storybook`.

Authorized retailer ingestion: [pilot setup and feed contract](docs/AUTHORIZED-INGESTION.md). `import-authorized` persists an approved 100–500 product snapshot in PostgreSQL and publishes isolated Elasticsearch aliases. Unavailable retailer refreshes now fail without synthetic substitution. No real provider is connected; approved source access and provider-specific freshness/retention controls are still required.

API reference: [ingestion process, schema design and all-retailer retrieval](docs/INGESTION-API.md), with [OpenAPI 3.1](docs/api/catalog.openapi.json) and [normalized product JSON Schema](docs/api/catalog.schema.json). Existing routes and proposed ingestion APIs are labeled separately.

Provider design: [retailer request/response subsets, field mappings and offline mocks](docs/PROVIDER-CONTRACTS.md), with [official-source evidence](docs/RETAILER-SOURCES.md). Walmart and Amazon use documented subsets; Target remains an explicitly proposed feed handoff pending its approved native contract.

Schema-v2 synthetic reingestion: [mock retailer normalization and refresh](docs/MOCK-REINGESTION.md). Run `docker compose run --rm data-pipeline refresh --source mock-retailers --count 10000 --seed 42` after starting PostgreSQL/Elasticsearch and rebuilding the pipeline. It persists a separate synthetic PostgreSQL snapshot and refreshes the synthetic search aliases; all products remain simulated.

The web now renders schema-aware product details for all three retailers and a reusable conversation-style `Chat` component with editable voice input, retailer-attributed messages and keyboard controls. Preview product and voice states in Storybook under Catalog/ProductCard and Conversation/Chat.
