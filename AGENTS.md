# RetailLens — Codex project instructions

## Mission

Build a local, multi-retailer product discovery lab to learn search engineering incrementally. Prioritize search behavior, relevance debugging and measured experiments; provide a usable UI, with portfolio polish secondary. Start with deterministic lexical search in Elasticsearch, not OpenSearch, and ship a working vertical slice before adding AI. Retailer themes: Walmart, Amazon and Target. Nike, Adidas and Lululemon are potential catalog brands, not additional retailer tabs in phase 1. This is an unofficial educational demo; no affiliation is implied.

## Repository layout

Use a monorepo with three independently runnable projects:

- `retaillens-web/`: React, TypeScript, Vite, CSS theme tokens, TanStack Query for infinite queries.
- `retaillens-search-service/`: Node.js 22 LTS, TypeScript, Fastify, official Elasticsearch JavaScript client, REST, optional PostgreSQL for durable profiles and catalog source of truth.
- `retaillens-data-pipeline/`: Python 3.12, deterministic synthetic generator, source adapters, validation, normalization and Elasticsearch bulk indexing.
- Root: `compose.yaml`, `.env.example`, `.gitignore`, `README.md`, `AGENTS.md`, `ROADMAP.md`, `docs/`.

Use mutually compatible pinned stable dependency and container versions; verify official compatibility before implementation. Do not use `latest` tags. Do not commit secrets or local `.env` files.

## Local infrastructure and configuration

For GCP deployment changes or cloud operations, read `deploy/gcp/README.md`. Keep the root Compose stack for isolated local development; the cloud configuration enables Elasticsearch authentication and private backend access.

Create Dockerfiles for all three projects and a root Compose file with Elasticsearch (single node), Kibana, PostgreSQL, search service, web and a one-shot pipeline service. PostgreSQL is included for profiles; do not require a database round trip for every search hit. Keep the full-stack startup command working and document a smaller baseline command using Elasticsearch, search service and web, with the pipeline run separately. Baseline services must run without PostgreSQL; introduce its runtime dependency when profiles are implemented. Kibana is available for inspection. Use named volumes, health checks, service readiness, and restart policies for long-running services. Bind development ports to localhost. A security-disabled Elasticsearch configuration is acceptable ONLY for isolated local development; never publish it on a network. Use one primary shard and zero replicas initially; benchmark alternate layouts later.

Root `.env.example` (development defaults):

```dotenv
COMPOSE_PROJECT_NAME=retaillens
WEB_PORT=5173
API_PORT=8080
ELASTIC_PORT=9200
KIBANA_PORT=5601
POSTGRES_PORT=5432
POSTGRES_DB=retaillens
POSTGRES_USER=retaillens
POSTGRES_PASSWORD=local_dev_only_change_me
ELASTIC_HEAP=1g
DATASET_SIZE=10000
DATASET_SEED=42
BULK_BATCH_SIZE=1000
CATALOG_INDEX=products-read
SUGGEST_INDEX=suggestions-read
```

Create each project's `.env.example`, document host versus container URLs, and explicitly map variables in Compose. Web: `VITE_API_BASE_URL=http://localhost:8080/api/v1` (browser-facing, public config only). API: `ELASTICSEARCH_URL=http://elasticsearch:9200`, `DATABASE_URL=postgresql://retaillens:local_dev_only_change_me@postgres:5432/retaillens`, `CATALOG_INDEX`, `SUGGEST_INDEX`, `CORS_ALLOWED_ORIGINS=http://localhost:5173`, `CURSOR_TTL_SECONDS=120`. Pipeline: `ELASTICSEARCH_URL`, `DATABASE_URL`, `DATASET_SIZE`, `DATASET_SEED`, `BULK_BATCH_SIZE`, `SOURCE_MODE=synthetic`, `REQUEST_TIMEOUT_SECONDS=15`, `CATALOG_INDEX`, `SUGGEST_INDEX`; optional provider credentials only when authorized. For processes running on the host, replace container hostnames with localhost and the exposed ports.

Target commands after implementation:

```bash
cp .env.example .env
docker compose up -d --build elasticsearch kibana postgres search-service web
docker compose run --rm data-pipeline generate --count 10000 --seed 42
docker compose run --rm data-pipeline ingest
docker compose run --rm data-pipeline refresh --source synthetic
# scale exercise
docker compose run --rm data-pipeline generate --count 1000000 --seed 42
docker compose run --rm data-pipeline ingest
```

Implement and document these commands; they are specifications, not already tested commands. Start with 10k records; scale to 100k, 1M and optionally 5M after benchmarking disk, heap and indexing throughput.

## Phase 1: lexical search experience

Minimal catalog page with a compact RetailLens logo/name at the top left, centered header search and a three-position Walmart/Amazon/Target switch with retailer brand marks instead of tabs. Switch theme tokens (colors, typography, spacing and header styling) and restrict search to the selected retailer. Use original layouts and permitted fonts/assets; retailer marks identify the selector only and must not imply affiliation. Keep the exact matching count and a discreet simulated-catalog label above the responsive product grid with image, name, price, retailer and optional source link. Tuck filters and personalization into the settings drawer. Keep a bottom chat composer that searches the same lexical catalog, with an expandable conversation panel. The phase-1 helper uses deterministic query submission; LLM integration follows the roadmap gates. Omit hero, promotional and phase-explanation copy from the main page. Infinite browser scroll via IntersectionObserver and cursor API; no numbered pagination. Show loading, empty, error, image fallback and end-of-results states. Debounce autocomplete, cancel stale requests, support keyboard navigation and reset cursor on query, retailer, filters or profile changes. Clicking a verified product link opens its source; synthetic records must not imply a genuine offer or invent a working product URL.

Right-side settings drawer: optional display name, preferred shopping departments, interests (sports, movies, yoga, running etc.), styles, brands, colors and price bands. Persist explicit shopping preferences in PostgreSQL under a demo profile ID; offer anonymous/personalization toggle and reset/delete. Omit DOB and gender in phase 1. Cap profile lists and validate input. Add simulated purchase/browse history only after explicit preference boosts are verified. Use explicit preferences for relevance and never log sensitive profile details. This is demo identity, not production authentication. Changing a profile revision immediately clears loaded pages, resets the cursor and returns to the results top; query, retailer and filter changes behave the same way.

## Data contract and ingestion

Catalog JSON/NDJSON fields: `id`, `retailer`, `sourceType` (synthetic/authorized), `sourceProductId`, `name`, `description`, `brand`, `category`, `department`, `tags`, `interests`, `styles`, `color`, `priceCents`, `currency`, `imageUrl`, `productUrl`, `popularity`, `inStock`, `updatedAt`. Price uses integer cents and USD by default. Include grocery (cilantro, organic cilantro, bunches), apparel, shoes, electronics, household and entertainment; distribute products across all three retailers. Include realistic spelling variants and long-tail queries. Generate unique reproducible IDs and meaningful variations, not millions of identical copies. Fix the generation timestamp alongside seed and generator version; identical inputs must produce byte-identical NDJSON and checksums. Synthetic refresh creates a new index version even when catalog content is unchanged. Use locally generated placeholder images or licensed assets with provenance; no fabricated real prices or real product URLs. Keep synthetic records visibly labeled.

Separate adapters for Walmart, Amazon and Target. Refresh may retrieve real product name, price, image and deep link ONLY through authorized APIs, feeds or other permitted access; obey terms, rate limits and image rights. Do not bypass access controls or scrape blocked pages. If no authorized source exists, report adapter unavailable and continue with synthetic mode. Never label synthetic data as live. Separate source adapters from generator, normalize/validate, deduplicate by retailer and source ID, and maintain provenance. Stream NDJSON to disk, bulk index in configurable batches with retries/backoff and per-item failure reporting. Use versioned indices and atomic alias swaps after validation. Publish only when all expected records pass validation and indexing checks. On failure keep existing aliases active, save a failure report and exit nonzero; retain old index briefly for active cursors and rollback. Optionally persist canonical catalog records in Postgres with upserts; keep Elasticsearch as read-optimized projection. Refresh is a pipeline action, not a browser reload; provide explicit refresh command and status. No mandatory Kafka in phase 1.

## Elasticsearch design

Explicit mappings: name/description as analyzed text; name exact subfield and retailer/category/brand/department/tags as keywords; priceCents integer; popularity numeric; inStock boolean; updatedAt date; ID keyword with doc values. Add controlled synonyms and edge n-gram or search_as_you_type fields for prefix matching. Use BM25 multi_match with boosted name, category and brand; exact matches and retailer filter; optional filters for price, brand and stock. Apply bounded function_score or query boosts for explicit interests, department and popularity without overwhelming textual relevance. Anonymous browsing uses lexical relevance plus a small bounded retailer-scoped popularity boost. Preserve BM25-only as a separate evaluation baseline. For an empty query, browse the selected retailer by descending popularity with a stable ID tie-breaker and exact count. Explicit query intent takes priority over preferences: boosts may reorder relevant candidates but must not rescue unrelated products; test this with fixtures. Compare anonymous and personalized results using identical query fixtures.

Separate suggestion index with normalized phrase, retailer, category, department, tags, popularity. Build from catalog and synthetic query-frequency data. Use prefix matching and bounded profile boosts for ranked autocomplete (completion suggester with contexts is an optional comparison). Return query suggestions and optional product previews separately. For example `shoes` may rank men's running shoes higher for explicit men's running preferences, but still return women's items where relevant. `cilantro` under Walmart must never return Target-only hits.

Use PIT + search_after for deep pagination, stable score and ID or PIT tie-breaker sort, opaque validated cursor bound to query, filters, retailer and profile revision. Do not use deep from/size. Refresh PIT keep-alive as needed; close on completion where practical; handle expiry with a clear restart response. The UI preserves displayed products, shows “Search session expired” and offers an explicit restart action; restart clears the grid and opens a fresh snapshot. Exact count via track_total_hits=true on first page, reuse during cursor session; benchmark cost. Page size default 24, maximum 100.

## REST contracts

- `GET /api/v1/search?q=cilantro&retailer=walmart&limit=24&cursor=...&profileId=...` → `{items,total,nextCursor,tookMs}`; optional filters and personalization flag. Return precise count on first page and consistent snapshot count thereafter.
- `GET /api/v1/suggestions?q=shoe&retailer=walmart&profileId=...` → `{queries,products}`.
- `GET /api/v1/profiles/{id}`, `PUT /api/v1/profiles/{id}`, `DELETE /api/v1/profiles/{id}` for demo profiles; validate input and cap list lengths.
- `GET /actuator/health` and local-only pipeline status/metrics where appropriate.
  Use consistent error contracts, request IDs, input validation, query timeouts and no raw Elasticsearch DSL from clients.

## Acceptance and delivery

1. Fresh clone can start all dependencies with Docker Compose; document resource requirements and commands.
2. Seed 10,000 records reproducibly; verify counts, retailer distribution, mapping and failure report.
3. Walmart cilantro search shows relevant grocery products, correct exact total, images and continuous cursor scroll without duplicate IDs; switch retailer resets results and changes theme.
4. Save/reload profile; prove ranking difference for a shoes query; anonymous toggle restores baseline. Test cross-retailer isolation and cursor expiry.
5. Run frontend unit tests and Playwright smoke tests, backend unit/integration tests (real Elasticsearch via Compose), pipeline validation/idempotency tests. Include curl examples.
6. First verify correctness at 10k and provide a reproducible benchmark harness. Benchmark 100k and 1M as separate milestones, recording resource limits and failures. Report measured p50/p95 latency, indexing throughput, disk usage, relevance (NDCG@10, MRR), and autocomplete latency when implemented; do not invent metrics. Keep exact-count cost visible and compare BM25-only with popularity and personalized ranking using identical fixtures. Before tuning, propose roughly 20 representative queries with small candidate sets, relevance grades and explanations. Include cilantro, ambiguous shoes queries, long-tail and no-match cases. Obtain user approval of judgments, resolve ambiguities and freeze a versioned fixture set. Explain that relevance metrics measure agreement with these judgments. Phase 2 requires explicit acceptance of the measured lexical baseline; a resource-limited 1M run is not silently treated as successful.
7. Document what actually ran, what failed, and how to reproduce. Commit in small logical increments; do not claim tests passed without running them.

## Roadmap — preserve these stages

Phase 1 lexical: BM25, inverted index, autocomplete, deterministic preference boosts, cursor pagination. No embeddings or LLM calls.
Phase 2 semantic: embeddings, vector mappings, kNN, offline relevance comparison with lexical baseline.
Phase 3 hybrid: combine lexical and vector retrieval using RRF or a validated fusion method, optional reranking; evaluate latency and quality.
Phase 4 intent-driven: LLM structured query extraction, validated constraints, deterministic price/inventory filters, fallback to lexical on failure; track cost and hallucinations.
Phase 5 agentic: bounded multi-step retrieval and tool calls for catalog, inventory and pricing; budgets, timeouts, tracing, evaluations and safe fallbacks. Keep rich product grid, not chat-only UI.
Phase 6 experimentation: compare all modes with shared queries, relevance metrics, customer engagement and purchase-confidence proxies; feature flags and observability. No checkout automation in initial scope.

## Standing instruction for Codex

At the start of every RetailLens work session, read AGENTS.md and ROADMAP.md, identify the current phase and next unfinished milestone, and remind the developer briefly of the next search evolution milestone. Do not advance phases silently. Update ROADMAP.md and README after each verified milestone. Prefer working code and tests over speculative complexity. Ask only when blocked by credentials, authorization or a material architectural decision. Keep the consolidated conversation PDF out of scope until explicitly requested.

## First task

Create the monorepo skeleton, environment templates, Dockerfiles, Compose, health checks, README and ROADMAP.md. Then implement one end-to-end lexical slice: synthetic generation → bulk indexing → search API → React product grid. Accept milestones 1a–1c as the first delivery: scaffolding, 10k synthetic generation/indexing, lexical API, exact counts, retailer themes and cursor grid. Acceptance requires documented fresh Compose startup, exactly 10,000 validated records with expected retailer distribution, real Elasticsearch integration tests and a browser smoke test proving cilantro relevance, exact totals, retailer isolation, theme switching, duplicate-free scrolling and explicit cursor-expiry restart. Record unrun and failed checks. Add autocomplete and profile boosting in 1d after this baseline is verified. Authorized-source interfaces may report unavailable; functioning live integrations require separate authorization and do not block phase 1. Finish with documented validation and a next-step reminder.
