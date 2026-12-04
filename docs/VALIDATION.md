# Validation record — December 3, 2026

Phase 1 implementation is complete. The developer accepted Phase 1 on December 3, 2026; Phase 2 has not started. Relevance fixture v1 was explicitly approved before the final measurements. The demo is restored to 10,000 records.

## Executed successfully

- Built all three Dockerfiles and started Elasticsearch, Kibana, PostgreSQL, Fastify and web with Compose. All five long-running services report healthy; published ports bind to localhost.
- Ran documented Compose `generate --count 10000 --seed 42`, `ingest`, `refresh --source synthetic`, and `status` actions. Named pipeline storage survives separate one-shot containers.
- Verified deterministic bytes/SHA-256 and exactly 10,000 records: Walmart 3,334, Amazon 3,333, Target 3,333. Validated explicit mappings, source-ID uniqueness and rejection of invalid prices/fabricated synthetic links.
- Python: five unit tests plus one real-Elasticsearch integration test pass. The latter injects an indexing failure after concrete indices are created, checks that existing catalog/suggestion aliases remain unchanged, verifies the failure report and cleans only its own unpublished test indices.
- Fastify: three unit/API-validation tests plus three real Elasticsearch/PostgreSQL integration tests pass. Covers exact snapshot count, full cursor traversal without duplicates, retailer isolation, price/stock filters, malformed/tampered/mismatched/expired cursors, parameter insertion order, profile save/reload/delete/revision, anonymous ranking restoration, preference-driven result/suggestion differences and query-intent precedence. Anonymous search succeeds with an unreachable profile database.
- Frontend: TypeScript/Vite production build and two unit tests pass. Four Chromium Playwright tests pass: live cilantro count/images/scroll/isolation/theme; explicit expired-session restart preserving cards; mobile/dialog keyboard behavior; saved/restored/deleted preferences, anonymous restoration and autocomplete keyboard selection.
- Prettier check, Ruff lint/format checks and `scripts/check.sh` pass. Both Node projects report zero npm audit advisories. Desktop (1440px) and mobile (390px) screenshots were inspected.
- Generated, validated and indexed 100k and 1M records successfully, then ran the 20-query benchmark suite at all three sizes. Reports and methodological limits are in [BENCHMARKS.md](BENCHMARKS.md) and `benchmarks/*.json`. Final measurements use the same search-source hash and approved fixture version.

## Reproduction

```bash
# Root: install Node dependencies and Python developer tools first; see README.
scripts/check.sh
(cd retaillens-data-pipeline && RUN_ES_INTEGRATION=true python3 -m unittest discover -s tests -v)
(cd retaillens-search-service && npm run test:integration)
(cd retaillens-web && npm run test:e2e)
python3 scripts/scale.py --count 100000 --label 100k
python3 scripts/benchmark.py --label 100k --repeats 10
```

## Issues found and resolved

Initial checks caught an Elasticsearch sort-type mismatch, unit-test discovery including Playwright files, dependency advisories, and an empty JSON DELETE body in the benchmark cleanup. These were corrected and checks rerun. Scale review found autocomplete frequency could saturate the boost ceiling; logarithmic scaling now preserves room for profile boosts. The 1M cursor test exposed a test-order issue: traversing all hits outlasted its deliberately one-second cursor before testing mismatch. It now acquires a fresh cursor for that assertion, and the full suite passes.

## Limits and pending checks

Authorized retailer adapters intentionally report unavailable; no live data or provider credentials were used. Product previews in suggestions are optional and currently empty. Old indices are retained for cursors/rollback with manual cleanup documented. Concurrent pipeline refreshes sharing one volume are unsupported. No 5M, concurrent-load, production-security, container-vulnerability or real-user relevance evaluation was performed. Chromium is the tested browser; Firefox and WebKit were not run. The full GitHub Actions workflow passed on the pushed implementation commit: [CI run 47080453259](https://github.com/kalidask21/retaillens/actions/runs/47080453259). The subsequent documentation-only validation record does not change application code.

A public GitHub clone into a temporary directory was built and started with entirely new named volumes and alternate localhost ports (web 15173, API 18080, Elasticsearch 19200, Kibana 15601, PostgreSQL 15432). All five services became healthy. Separate one-shot generation/ingestion produced exactly 10,000 records. The fresh API returned 558 Walmart cilantro matches and a 24-item first page containing only Walmart records. All four Playwright tests passed against this clean instance. Temporary containers and volumes were removed after validation; the primary demo remains running on the documented default ports.

## Minimal UX refinement — December 3, 2026

Removed the hero, explanatory marketing copy, footer and retailer tabs. Added a compact sticky header with left-aligned RetailLens identity, centered search, an accessible three-position retailer switch and a settings icon. Filters/personalization remain in the drawer; exact counts and simulated-product labels remain visible. A persistent bottom chatbot composer opens a small conversation panel and submits deterministic lexical searches to the existing grid. No LLM or backend contract changes were introduced.

Frontend production build and both unit tests passed. All five Playwright smoke tests passed, including existing scrolling, expiry, profile and autocomplete flows plus the new retailer-switch/chat interaction. Inspected desktop, phone and tablet layouts; checked no horizontal overflow at 320, 390, 768, 1024 and 1440 pixels. Initial switch click-target interception was fixed by making native radio inputs cover each full segment. A maximum-length query overflow was found and corrected with text wrapping.

## GCP deployment — December 3, 2026

The developer selected an entirely GCP deployment in a new dedicated project. [Live app](https://retaillens-3j37f4neca-uc.a.run.app); [resource and operations record](../deploy/gcp/README.md). Cloud Run frontend revision `retaillens-00002-l4w` uses Direct VPC egress to the private Fastify API. The backend's authenticated Elasticsearch and PostgreSQL containers have no public database ports. Docker volumes are on a retained 50 GB Persistent Disk; the VM has no service account.

Local cloud-image validation passed all five Playwright tests. The final public revision also passed all five tests. Public `/health` returned 200; exact retailer counts summed to 10,000; Walmart cilantro returned 558 matches. Elasticsearch rejected unauthenticated requests with 401, and disk retention/mount settings were inspected. [Deployment-code CI passed](https://github.com/kalidask21/retaillens/actions/runs/47090198346).

Initial startup exposed a Docker networking failure: applying host sysctl settings after Docker started reset `net.ipv4.ip_forward` to zero. A container registry-access probe failed before the fix and passed with forwarding enabled. Startup now persists and reapplies forwarding, with a fast connectivity preflight. A public `/healthz` check was intercepted by Cloud Run's reserved-path handling; renaming it to `/health` resolved the check. The final frontend-only rollout preserved the healthy backend and catalog. No production-authentication, HA, snapshot-restore or cloud load-capacity claim is made.

### Frontend component patterns and Storybook (December 3, 2026)

Extracted `ProductCard`, accessible `IconButton`, debounce and catalog-query hooks; preserved cursor cache keys, cancellation and retry behavior. Radio groups now have instance-specific names. Added Storybook 11.0.2 with React/Vite, autogenerated docs, accessibility panel, retailer theme toolbar and 13 stories. Storybook remains separate from the production bundle.

Verified locally: five frontend unit tests, application production build, Storybook static build, frontend formatting check, five real-catalog Playwright smoke tests and two isolated Storybook Playwright checks (390px and 1280px). Browser interaction checks exercised image fallback, keyboard retailer selection and chat submission. Initial Storybook accessibility review found insufficient product metadata contrast; darkened the shared muted-text token. Subsequent axe checks on the default product card, retailer switch, icon button and collapsed chat reported zero violations. This is a targeted automated check, not a complete accessibility audit. Visually inspected Storybook's rendered product card and component navigation. Storybook emits a development-only large-chunk advisory for its documentation/accessibility tooling; the app build remains approximately 246 kB JS before gzip.

New CI steps build and smoke-test Storybook, but remote CI has not run for these local changes. No GCP deployment was performed for this frontend milestone. Physical microphone capture remains a manual check.

### Authorized ingestion pilot (December 3, 2026)

Implemented a permission-gated local normalized feed importer for one retailer and 100–500 products. It retains provider/offer-scope/observation/expiry provenance, validates approved HTTPS image/product hosts, normalizes stable IDs, rejects duplicate source records and keeps real popularity at zero. PostgreSQL stores canonical JSONB records with transactional per-retailer upserts; isolated live Elasticsearch aliases keep the synthetic benchmark catalog unchanged. Unavailable source refresh now exits nonzero without generating synthetic data. PostgreSQL commit followed by alias-publication failure is explicitly reported as `projection_pending`, not an atomic success.

Verified all 15 tests in the actual `python:3.12.12-slim-bookworm` pipeline image using a disposable PostgreSQL 17.12 container and local Elasticsearch 8.19.26. Tests include repeat imports, persisted price updates, rollback, invalid/expired/unapproved feeds, alias isolation, indexing/database failure, and canonical-committed/projection-pending reporting. Test products use reserved `example.invalid` hosts and are not real offers. Created Elasticsearch indices were deleted; synthetic aliases remained unchanged. Ruff lint/format and diff whitespace checks passed. A host Python 3.15 run also passed earlier; the container run is the supported Python 3.12 verification. An intentionally injected database constraint violation can produce a Psycopg pipeline-aborted cleanup diagnostic; the test verifies rollback and passes.

No real API/feed access was supplied, no real retailer data was fetched, and no production catalog or GCP deployment was changed. Provider fetching, permitted refresh cadence, automated retention cleanup and serving-time expiry filtering remain pending before live activation. Instructions and the disabled permission template are in `docs/AUTHORIZED-INGESTION.md`. New CI steps install the pinned driver and use a dedicated catalog test database; remote CI has not run for these local changes.

### Ingestion API and schema documentation (December 3, 2026)

Added `docs/INGESTION-API.md` describing implemented CLI/HTTP surfaces, normalization, canonical PostgreSQL schema, Elasticsearch mappings/aliases, failure recovery, retailer adapter responsibilities and retrieval for Walmart/Amazon/Target. Proposed private ingestion-job and all-retailer item endpoints are explicitly marked unimplemented and excluded from the implemented OpenAPI artifact. Linked the reference from README, the authorized-import guide and roadmap.

Validated `docs/api/catalog.openapi.json` as OpenAPI 3.1 with `openapi-spec-validator` 0.9.0, including its local external schema reference. Validated `docs/api/catalog.schema.json` as JSON Schema Draft 2020-12 with `jsonschema` 4.26.0; checked 30 generated synthetic products, 100 normalized authorized test fixtures and the illustrative documentation example. Local API browse requests for all three retailers returned schema-valid items and totals of Walmart 3,334, Amazon 3,333 and Target 3,333. These checks used the existing synthetic catalog; no provider offers were retrieved. Documentation formatting and diff whitespace checks passed. No runtime API changes, deployment or real-data import were performed for this documentation milestone.

### Provider-specific schema and mock design (December 3, 2026)

Reviewed official Walmart OPD, Amazon Creators API and Target/Impact partner documentation. Captured source evidence in `docs/RETAILER-SOURCES.md` and mapping/implementation guidance in `docs/PROVIDER-CONTRACTS.md`. Added three versioned JSON Schema design artifacts: documented Walmart/Amazon subsets and an explicitly proposed Target feed handoff because native Target fields remain unverified. Recorded unresolved Walmart timestamp/file framing and Amazon GetItems envelope differences rather than asserting a complete provider contract.

Added 23 fictional request/response/product mock cases and a mock-only manifest specifying expected structural validity plus future semantic ingestion outcomes. Native fixtures are not canonical authorized feeds. The new unittest validates schemas and valid/invalid shapes only; normalization, quarantine, offer selection and completeness outcomes are specifications for later adapter work.

Ran the full pipeline suite on host Python 3.15 and in the supported Python 3.12.12 container: 16 tests discovered, 13 passed, three opt-in database/Elasticsearch integration tests skipped. All 23 fixture cases passed their expected structural outcomes. Ruff lint/format and documentation/JSON formatting checks passed. No live provider calls, real offers, database updates, deployment or runtime fetch adapters were added. Existing unittest discovery/CI includes the new contract test; remote CI has not run for these local changes.

### Schema-v2 synthetic retailer reingestion (December 3, 2026)

Implemented offline retailer-shaped payload generation, bundled provider-schema validation, deterministic normalization, exact decimal price conversion and schema-v2 synthetic provenance. The canonical JSON Schema, Elasticsearch mapping and frontend/backend types support legacy records plus `schemaVersion`, `sourceAdapter` and `sourceContractVersion` for the new synthetic mode. The new workflow persists only the separate PostgreSQL `synthetic_catalog` table and publishes only default synthetic aliases. Authorized storage/live aliases and the original benchmark input files are not used by this workflow.

Ran `docker compose build data-pipeline`, then `docker compose run --rm data-pipeline refresh --source mock-retailers --count 10000 --seed 42`. Outcome: `complete`, `canonicalCommitted: true`, zero failures. PostgreSQL and Elasticsearch contain 10,000 schema-v2 synthetic products: Walmart 3,334; Amazon 3,333; Target 3,333. Generated NDJSON SHA-256: `7e1c251a5d81cd6f20649959020a7a3037561607d0bb27f3e904b406a8d19429`. Old physical search indices were retained and previous alias coordinates were saved locally for rollback.

An exact API cursor scan of all three retailers covered 102 pages, validated all 10,000 returned records against the revised canonical schema, and confirmed 10,000 unique IDs, retailer isolation, synthetic labels, local image paths and null product links. The initial aggregation check estimated 9,999 distinct IDs: Elasticsearch cardinality is approximate, so that assertion was replaced with the exact cursor scan. The estimate did not indicate lost or duplicated records.

All 25 pipeline tests passed in the supported Python 3.12.12 container with real PostgreSQL/Elasticsearch integration enabled. The PostgreSQL test database was separate from the application database. Tests cover money precision, deterministic raw/normalized generation, changed payload-field mapping, missing/unknown/ambiguous/restricted data, partial-source rejection, schema provenance, persistence rollback and database-committed/projection-pending recovery. An initial unit run caught accidental mutation of the legacy field set when validating v2 records; using an independent set fixed the regression before reingestion. All five existing Playwright catalog smoke tests passed against the refreshed catalog. Frontend/backend production TypeScript builds, canonical JSON Schema/OpenAPI validation, Ruff lint/format and whitespace checks passed.

The input is wholly synthetic; Target remains a proposed mock contract and no provider was contacted. This run did not deploy code or reingest data on GCP. Existing relevance/performance benchmarks still describe generator-v1 runs, not newly measured schema-v2 results. Reproduction and limitations are in `docs/MOCK-REINGESTION.md`.

### Schema-aware products and conversation Chat (December 3, 2026)

Updated product cards for Walmart/Amazon/Target with brand marks, title-cased retailer names and expandable category/department/color/source/catalog-date details from the schema. Legacy records remain supported. Synthetic products retain simulated labels, local images and no real offer links; expired authorized records show stale availability and suppress the source link. This UI handling is not a substitute for backend expiry filtering before real-source activation.

Extracted controlled `components/Chat.tsx` from SearchHelper. Added retailer-attributed conversation turns, clear/reset controls, multiline text with Enter-to-send/Shift+Enter newline, unique field IDs, draft review and visible voice states. SearchHelper owns deterministic search dispatch and browser voice lifecycle; closing/hiding/clearing chat or changing retailer stops capture. No LLM or speech-output service was added. Storybook includes six Chat states and all-retailer/legacy product states.

Verified ten frontend unit tests, production frontend build and rebuilt the local Node 22/Nginx web container. All six Playwright catalog checks passed against the rebuilt localhost:5173 app, including all-retailer details and mocked speech recognition → editable draft → explicit send. Both Storybook interaction checks passed at phone/desktop sizes. Visually inspected desktop and 390px phone layouts; axe reported zero violations in the tested live-app conversation state. Storybook static build and formatting checks passed. Physical microphone transcription remains a manual browser check; no GCP deployment or Git push was performed for this milestone.
