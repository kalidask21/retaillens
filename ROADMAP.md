# RetailLens roadmap

Current phase: 1 — lexical search. Status: Phase 1 implementation verified at 10k, 100k and 1M; accepted by the developer on December 3, 2026.
Next unfinished milestone: Phase 2 semantic retrieval, not yet started.

## First delivery: working lexical slice

- [x] 1a Scaffold three independently runnable projects, Dockerfiles, Compose, health checks, environment templates and README. Document full-stack and smaller baseline startup commands.
- [x] 1b Generate/index 10k synthetic products. Verify deterministic NDJSON/checksums, mappings, expected retailer distribution and exact counts. Validate failed refresh leaves existing aliases active and emits a failure report.
- [x] 1c Ship lexical search API, exact count, retailer themes and cursor grid. Verify with real Elasticsearch integration tests and browser smoke tests: cilantro relevance, retailer isolation, theme switching, duplicate-free scrolling and explicit cursor-expiry restart. Document fresh Compose startup and every failed or unrun check.

Accept 1a–1c together before adding autocomplete or profiles. The detailed first-delivery gate is in AGENTS.md, “First task.”

## Complete the lexical learning baseline

- [x] 1d Add autocomplete, PostgreSQL-backed explicit shopping preferences, anonymous toggle and deterministic bounded boosts. Verify query-intent precedence, profile save/reload/delete, cursor reset on revision change and ranking comparisons. DOB/gender and simulated history are outside this milestone.
- [x] 1e Prepare roughly 20 queries with proposed relevance judgments; obtain user approval and freeze versioned fixtures before tuning. Provide a reproducible benchmark harness and measured 10k baseline, comparing BM25-only, popularity and personalized ranking.
- [x] 1f Benchmark 100k records; report latency, throughput, disk, relevance and exact-count cost, plus autocomplete latency.
- [x] 1g Attempt 1M benchmarks after resource assessment; report measured results or resource limits/failures with reproduction steps.
- [x] 1l Update all-retailer schema-aware product cards and extract a controlled conversation Chat component with voice states, retailer attribution and keyboard support; verify unit, Storybook and real-catalog browser checks.
- [x] 1h Simplify the UX: compact logo/header, centered search, retailer brand switch, settings drawer and bottom catalog-chat composer. Verify phone/tablet/desktop layouts and chat-driven lexical search.
- [x] 1k Refactor reusable product cards, accessible icon buttons and catalog hooks; add themed Storybook docs, state stories and phone/desktop interaction checks. App build, Storybook build, unit tests and five catalog smoke tests verified.
- [x] 1j Add chat microphone dictation with review-before-send, stop control and permission/unsupported-browser feedback; verify mocked recognition lifecycle and production build. Physical microphone transcription remains a manual browser check.
- [x] 1i Deploy the app entirely on GCP: Cloud Run frontend, private container backend, authenticated Elasticsearch, retained data disk and 10k catalog. Verify public health and all five browser smoke tests.
- [x] Phase 1 gate: developer accepted the lexical baseline and documented limitations on December 3, 2026.

Authorized-source adapter interfaces may report unavailable. Live integrations require separate authorization and do not block Phase 1. Full implementation and validation requirements remain in AGENTS.md.

## Authorized source pilot (Phase 1 extension)

- [x] Add offline retailer-shaped synthetic generation/normalization, schema-v2 provenance, separate synthetic PostgreSQL snapshots and local 10k reingestion. Validate all products and exact IDs through cursor retrieval, plus browser regression tests.

- [x] Review official provider documentation and add selected Walmart/Amazon native schemas, an explicitly proposed Target feed contract, field mappings and 23 offline mock cases. Structural contract checks pass; native Target verification and semantic adapter behavior remain pending.

- [x] Document ingestion lifecycle, normalized product/database schemas, adapter contracts for all retailers and per-retailer item retrieval; provide implemented OpenAPI and JSON Schema artifacts.

- [x] Add permission-gated complete-feed import, provenance and HTTPS host validation, PostgreSQL canonical upserts, isolated live aliases and explicit failure reports. Preserve synthetic fixtures and aliases.
- [ ] Obtain approved retailer feed/API access and verify actual product/image/price fields and permitted use.
- [ ] Implement the approved provider's fetch/refresh adapter, refresh schedule, retention/purge controls and serving-time expiry handling; verify real offers before public activation.

## Architecture documentation

- [x] Document the current logical architecture and search request sequence in self-contained HTML; accessibility and geometry checks passed.

## Search evolution

- [ ] 2 Semantic retrieval: embeddings, vector mappings, kNN and offline comparison with the preserved lexical baseline.
- [ ] 3 Hybrid retrieval: validated fusion such as RRF, optional reranking, latency and quality evaluation.
- [ ] 4 Intent-driven search: structured LLM extraction, validated constraints, deterministic filters, lexical fallback and cost tracking.
- [ ] 5 Agentic search: bounded tools, budgets, timeouts, tracing and safe fallbacks; retain the product grid.
- [ ] 6 Cross-mode experimentation: shared queries, relevance and engagement measures, feature flags and observability.

Session reminder: read AGENTS.md, report current phase and next unchecked milestone, and mark work complete only after verification. Update README and this roadmap after verified implementation milestones. Phase 1 is accepted; the next search evolution is semantic retrieval. Begin Phase 2 only when requested.
