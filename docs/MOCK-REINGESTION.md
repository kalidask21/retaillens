# Reingest schema-v2 synthetic retailer data

This Phase 1 workflow exercises retailer-shaped payloads and normalization entirely offline. It generates invented Walmart/Amazon records using the documented schema subsets and invented Target records using the explicitly proposed handoff contract. It makes no provider requests, stores no real prices/images and cannot publish to authorized `live-*` aliases.

## Run

```bash
docker compose up -d --wait elasticsearch postgres search-service web
docker compose build data-pipeline
docker compose run --rm data-pipeline refresh --source mock-retailers --count 10000 --seed 42
docker compose run --rm data-pipeline status --mock
```

PostgreSQL must be running for this workflow. The existing Compose `DATABASE_URL` connects to it; host execution uses the localhost URL and `ELASTICSEARCH_URL` documented in `.env.example`. No new provider credentials are needed. The command changes the **local** synthetic catalog and is not a GCP deployment command.

## Processing and schema

1. The fixed-seed generator produces synthetic product names, prices, stock, taxonomy and preferences metadata.
2. Each product is represented as a Walmart product record, Amazon SearchItems response fragment or proposed Target feed response. These raw payloads are validated against the bundled provider schema.
3. The normalizer reads identity/title/price/stock/image fields from the payload. Synthetic enrichment explicitly supplies brand, description and preference taxonomy where the selected provider subset lacks them; these are not claimed upstream observations.
4. Price conversion uses decimal arithmetic and rejects fractional cents, nonfinite values, negatives and values outside Elasticsearch's integer range. Missing/restricted/ambiguous Amazon offers, unknown inventory, partial errors and incomplete Target handoffs fail the run instead of publishing a partial snapshot.
5. Raw mock image references must match the reserved `images.example.invalid` category illustration. Normalization maps them to locally authored `/images/CATEGORY.svg` assets and always sets `productUrl: null`. No remote image is fetched.
6. Validate all canonical records, checksum and distribution, build fresh Elasticsearch indices and verify their counts.
7. Transactionally upsert the full PostgreSQL `synthetic_catalog` snapshot, remove rows absent from that synthetic snapshot, then move `products-read` and `suggestions-read` together.

The provider schemas are bundled in `retaillens/contracts/` for installed/container execution. A contract test compares them with the documentation copies to prevent drift. They remain selected mock contracts, not production provider adapters.

New optional canonical metadata:

| Field                   | Schema-v2 value                                                                         |
| ----------------------- | --------------------------------------------------------------------------------------- |
| `schemaVersion`         | `2`                                                                                     |
| `sourceAdapter`         | `mock-walmart-opd`, `mock-amazon-creators` or `mock-target-proposed`, matching retailer |
| `sourceContractVersion` | `0.1.0`                                                                                 |
| `sourceType`            | Always `synthetic`                                                                      |

The metadata fields must be present together, and are forbidden for authorized records. Legacy generator-v1 products remain supported without these metadata fields. The [canonical JSON Schema](api/catalog.schema.json), Elasticsearch mapping and frontend/backend types support both formats.

Amazon mock identifiers are deterministic ten-character identifiers; other simulated offer IDs retain the generator's seed/version identity. The mock stock mapping is deliberately narrow (`LimitedSupply` / `NotAvailable` for Walmart and explicit in/out values for the other simulators); it is not a verified exhaustive retailer enum mapping. Unknown values fail. Do not reuse these normalization assumptions for real provider traffic.

## Persistence and outputs

```sql
CREATE TABLE IF NOT EXISTS synthetic_catalog (
    retailer TEXT NOT NULL,
    source_product_id TEXT NOT NULL,
    schema_version INTEGER NOT NULL,
    product JSONB NOT NULL,
    snapshot_id TEXT NOT NULL,
    PRIMARY KEY (retailer, source_product_id)
);
```

`synthetic_catalog` is separate from `authorized_catalog` and demo profiles. Writes occur in bounded batches in one transaction, with a snapshot ID for deletion/count validation. A synthetic-snapshot advisory lock serializes mock refreshes. Default search reads Elasticsearch and does not add per-hit PostgreSQL lookups.

Files are under `DATA_DIR/mock-retailers/` (container: `/data/mock-retailers/`):

- `provider-mocks.ndjson`: mock-only raw payloads, tagged `isMock: true`; these require the fixed seed's enrichment context and are not authorized input feeds.
- `products.ndjson`: normalized schema-v2 synthetic records.
- `products.manifest.json`: count, seed, generator/schema/contract versions, hash, retailer distribution and provenance.
- `status.json`: outcome, failure report, counts and canonical/projection commit state.

The original `DATA_DIR/products.ndjson` benchmark input is preserved. `generate` and `refresh --source synthetic` retain the legacy benchmark path and do not update the mock workflow's PostgreSQL snapshot. Previously recorded benchmarks remain generator-v1 results; do not relabel them as measurements of schema v2.

PostgreSQL and Elasticsearch do not share a transaction. Index failure prevents database mutation; database failure preserves active aliases. If the database commits but alias publication fails, mock status is `projection_pending` with `canonicalCommitted: true`. Rerun the same count/seed after resolving the failure. Old physical search indices remain available for active cursors/rollback; index cleanup is not added here.

## Verify

```bash
# Default development database/user; adjust if your .env differs.
docker compose exec -T postgres psql -U retaillens -d retaillens -c \
  'SELECT retailer, schema_version, count(*) FROM synthetic_catalog GROUP BY retailer, schema_version ORDER BY retailer;'
curl --get http://localhost:8080/api/v1/search \
  --data-urlencode retailer=walmart --data-urlencode q=cilantro --data-urlencode personalized=false
npm --prefix retaillens-web run test:e2e
```

Expected distribution at 10,000 records: Walmart 3,334; Amazon 3,333; Target 3,333. All records remain visibly simulated. Check unique IDs by exact cursor enumeration; Elasticsearch cardinality aggregations are approximate and are not a duplicate detector.

The pipeline suite covers deterministic raw/normalized output, decimal conversion, reading changed payload fields, rejected missing/ambiguous/restricted data, provenance restrictions, database rollback and projection recovery. PostgreSQL integration tests require a dedicated disposable test database, as described in the authorized-ingestion guide.
