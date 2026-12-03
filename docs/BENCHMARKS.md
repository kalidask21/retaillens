# Benchmarks

Use `python3 scripts/benchmark.py --label 10k --repeats 10` against the running local stack. The harness saves JSON in `docs/benchmarks/`. Each run records server count, index/store statistics, local platform, API first-page wall latency per mode, autocomplete, direct Elasticsearch exact-count true/false comparison, and NDCG@10/MRR@10 against approved v1 template-family judgments. Each measured API PIT is explicitly closed to avoid exhausting the open-PIT limit.

Warm-up requests precede samples. This is a single sequential client without concurrent shoppers. First-page API latency includes network/client overhead; Elasticsearch took time alone is not end-to-end latency. Exact-count comparison uses one fixed lexical query and compares the same request with `track_total_hits=true` versus false. Indexing throughput comes from the pipeline status report and includes validation, index creation, bulk upload, count checks and alias publication; generation is timed separately, including one-shot Compose startup overhead.

Fixture version 1 is approved. Relevance numbers measure agreement with these synthetic judgments; acceptance of the overall Phase 1 baseline remains a separate developer gate. No customer behavior metrics are available. Scale runs replace current aliases; restore the 10k dataset before functional smoke tests. Record Docker memory and disk before scaling, and retain or clean old indices deliberately.

## Measured local baseline — December 3, 2026

Docker had 16,746,622,976 bytes of allocated memory; host filesystem had approximately 623 GiB free before scaling. One Elasticsearch node, 1 GB heap, one primary shard and zero replicas. Ten measured samples per query/mode after one warm-up; 20 queries. Catalog primary-store size excludes suggestion indices, translogs, generated NDJSON, retained versions and Docker images.

|   Records | Generation incl. container startup (s) | Ingest/publication (s) | Documents/s | Catalog primary store (MiB) |
| --------: | -------------------------------------: | ---------------------: | ----------: | --------------------------: |
|    10,000 |                                   1.01 |                   0.64 |      15,508 |                        3.62 |
|   100,000 |                                   1.64 |                   5.30 |      18,855 |                       35.44 |
| 1,000,000 |                                   8.90 |                  45.33 |      22,062 |                      346.36 |

The following summarizes per-query measurements: the median of the 20 query p50 values and the largest query p95. These are not pooled percentiles or load-test capacity estimates.

|   Records | Mode         | Median query p50 (ms) | Worst query p95 (ms) | Mean NDCG@10 | Mean MRR@10 |
| --------: | ------------ | --------------------: | -------------------: | -----------: | ----------: |
|    10,000 | bm25         |                  1.56 |                 4.34 |        1.000 |       1.000 |
|    10,000 | popularity   |                  1.61 |                 3.38 |        1.000 |       1.000 |
|    10,000 | personalized |                  1.80 |                 5.93 |        1.000 |       1.000 |
|   100,000 | bm25         |                  2.16 |                 4.38 |        1.000 |       1.000 |
|   100,000 | popularity   |                  2.30 |                 4.34 |        1.000 |       1.000 |
|   100,000 | personalized |                  2.41 |                 4.02 |        1.000 |       1.000 |
| 1,000,000 | bm25         |                  7.65 |                19.07 |        1.000 |       1.000 |
| 1,000,000 | popularity   |                  7.99 |                18.33 |        1.000 |       1.000 |
| 1,000,000 | personalized |                  8.47 |                21.18 |        1.000 |       1.000 |

Relevance averages cover 19 positive queries. All three modes returned no hits for the no-match fixture at all sizes. Perfect scores reflect the deliberately simple template-family judgments; these fixtures cannot distinguish preference quality within a family or establish real shopping quality. Add harder, independently judged fixtures before drawing broader relevance conclusions.

|   Records | Autocomplete p50 / p95 (ms) | Exact count on p50 / p95 (ms) | Exact count off p50 / p95 (ms) |
| --------: | --------------------------: | ----------------------------: | -----------------------------: |
|    10,000 |                 0.96 / 1.15 |                   1.17 / 2.59 |                    1.05 / 1.35 |
|   100,000 |                 0.95 / 1.42 |                   1.60 / 1.85 |                    1.10 / 3.74 |
| 1,000,000 |                 1.15 / 1.45 |                   2.83 / 4.02 |                    1.44 / 1.63 |

Exact-count cost is visible at 1M in this query, but ten samples and a warm local node are insufficient for robust capacity planning. Raw reports retain per-query measurements, platform, timestamps, fixture version and search-source SHA-256. All sizes were rerun after the final autocomplete scoring fix; the demo was then restored to 10k records.
