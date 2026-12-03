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
