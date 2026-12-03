# RetailLens roadmap

Current phase: 1 — lexical search. Status: specification agreed; implementation not started.
Next unfinished milestone: 1a — scaffold the monorepo and local infrastructure.

## First delivery: working lexical slice

- [ ] 1a Scaffold three independently runnable projects, Dockerfiles, Compose, health checks, environment templates and README. Document full-stack and smaller baseline startup commands.
- [ ] 1b Generate/index 10k synthetic products. Verify deterministic NDJSON/checksums, mappings, expected retailer distribution and exact counts. Validate failed refresh leaves existing aliases active and emits a failure report.
- [ ] 1c Ship lexical search API, exact count, retailer themes and cursor grid. Verify with real Elasticsearch integration tests and browser smoke tests: cilantro relevance, retailer isolation, theme switching, duplicate-free scrolling and explicit cursor-expiry restart. Document fresh Compose startup and every failed or unrun check.

Accept 1a–1c together before adding autocomplete or profiles. The detailed first-delivery gate is in AGENTS.md, “First task.”

## Complete the lexical learning baseline

- [ ] 1d Add autocomplete, PostgreSQL-backed explicit shopping preferences, anonymous toggle and deterministic bounded boosts. Verify query-intent precedence, profile save/reload/delete, cursor reset on revision change and ranking comparisons. DOB/gender and simulated history are outside this milestone.
- [ ] 1e Prepare roughly 20 queries with proposed relevance judgments; obtain user approval and freeze versioned fixtures before tuning. Provide a reproducible benchmark harness and measured 10k baseline, comparing BM25-only, popularity and personalized ranking.
- [ ] 1f Benchmark 100k records; report latency, throughput, disk, relevance and exact-count cost, plus autocomplete latency.
- [ ] 1g Attempt 1M benchmarks after resource assessment; report measured results or resource limits/failures with reproduction steps.
- [ ] Phase 1 gate: user explicitly accepts the measured lexical baseline and any documented scale limitations before Phase 2 begins.

Authorized-source adapter interfaces may report unavailable. Live integrations require separate authorization and do not block Phase 1. Full implementation and validation requirements remain in AGENTS.md.

## Search evolution

- [ ] 2 Semantic retrieval: embeddings, vector mappings, kNN and offline comparison with the preserved lexical baseline.
- [ ] 3 Hybrid retrieval: validated fusion such as RRF, optional reranking, latency and quality evaluation.
- [ ] 4 Intent-driven search: structured LLM extraction, validated constraints, deterministic filters, lexical fallback and cost tracking.
- [ ] 5 Agentic search: bounded tools, budgets, timeouts, tracing and safe fallbacks; retain the product grid.
- [ ] 6 Cross-mode experimentation: shared queries, relevance and engagement measures, feature flags and observability.

Session reminder: read AGENTS.md, report current phase and next unchecked milestone, and mark work complete only after verification. Update README and this roadmap after verified implementation milestones. The next search evolution is semantic retrieval, gated on explicit acceptance of the lexical baseline.
