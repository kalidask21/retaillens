# Authorized retailer catalog pilot

This implements an import path, not an active retailer connection. No approved API credentials, contract or feed has been supplied. Walmart/Amazon/Target network adapters still report unavailable. A retailer refresh now exits nonzero and leaves the catalog unchanged instead of silently generating synthetic products.

## Source selection

Start with one approved retailer feed and a complete snapshot of 100–500 products. Confirm that the provider permits this app to index and display names, prices, product links and images. A permission JSON is an operator record of an existing approval; it does not grant rights. Do not put API keys, tokens or private contracts in it or in Git.

Official starting points: [Walmart affiliate feeds](https://affiliates.walmart.com/faqs), [Walmart API terms](https://walmart.io/termsandcondition), [Amazon Creators API](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/introduction), [Amazon content policies](https://affiliate-program.amazon.com/help/operating/policies?redirect=false), [Target Partners](https://partners.target.com/faqs). These programs require access review; none is assumed configured. The exact provider adapter, credentials, pricing geography, refresh schedule and retention controls must be configured from its approved contract before enabling a live site. No scraping or image downloading is implemented.

## Feed contract

Supply local NDJSON using the existing catalog fields (see AGENTS.md). Each record must use `sourceType: "authorized"` and the same retailer. Required values include a stable `sourceProductId`, real `name`, integer USD `priceCents`, HTTPS `imageUrl` and `productUrl`, observed `updatedAt`, known `inStock`, description, brand and category/department. Unknown prices or inventory must be resolved from the provider or rejected; never invent values. Tags/interests/styles may be empty lists. The importer replaces IDs with a retailer/source-derived hash and sets popularity to zero because no real demand signal exists.

The importer adds `sourceCheckedAt`, `sourceExpiresAt`, `provider` and `offerScope`. Exact product/image hosts come from the approved feed contract, including any permitted CDN hosts. It validates URLs and timestamps but does not verify remote image bytes or availability. The full schema is checked before persistence, including duplicate source IDs, record limits and retailer isolation.

Create a private permission JSON outside Git. This example is intentionally disabled and contains placeholders:

```json
{
  "retailer": "walmart",
  "provider": "APPROVED_PROVIDER_NAME",
  "authorizationReference": "INTERNAL_APPROVAL_REFERENCE",
  "displayAndIndexAllowed": false,
  "offerScope": "CONFIRMED_MARKET_STORE_SELLER_AND_PRICE_SCOPE",
  "productHosts": ["APPROVED_PRODUCT_HOST"],
  "imageHosts": ["APPROVED_IMAGE_CDN_HOST"],
  "checkedAt": "REPLACE_WITH_OBSERVATION_TIMESTAMP_WITH_TIMEZONE",
  "expiresAt": "REPLACE_WITH_PROVIDER_PERMITTED_EXPIRY_WITH_TIMEZONE"
}
```

Only confirm `displayAndIndexAllowed` after approval. Set the validity window to the provider's permitted period, capped at 24 hours by this pilot. Expired snapshots, future observation times and product updates later than observation are rejected. This is an admission check, not an automatic retention system: scheduled refresh, purge of expired content/old indices and serving-time expiry filtering remain required before public real-data activation. Do not point the public API at these pilot aliases yet.

## Run locally

```bash
# From repository root; use the existing development .env.
docker compose up -d postgres elasticsearch
docker compose build data-pipeline
# Input paths are mounted read-only; the default synthetic files stay separate.
docker compose run --rm \
  -v /absolute/private/feed-directory:/input:ro \
  data-pipeline import-authorized \
  --feed /input/products.ndjson --permission /input/permission.json
docker compose run --rm data-pipeline status --authorized
```

The existing Compose `DATABASE_URL` points to the container PostgreSQL host. For a host process, install the project with Python 3.12 (`pip install -e ./retaillens-data-pipeline`), set `DATABASE_URL` to the localhost exposed port and set `ELASTICSEARCH_URL=http://localhost:9200`; then run the same `python -m retaillens import-authorized ...` command. Do not print or commit credential-bearing environment values.

## Persistence and failure behavior

- `authorized_catalog` stores canonical JSONB records and provenance with checked/expiry timestamps; its primary key is `(retailer, source_product_id)`. Demo profiles are untouched.
- Per-retailer advisory locks serialize imports. A transaction upserts the complete snapshot and removes missing rows only for that retailer. Older snapshots cannot replace newer ones. Only complete snapshots are supported; this is not a delta-feed importer.
- Elasticsearch validates/indexes into fresh versioned indices first. After both index counts pass, PostgreSQL commits, then catalog and suggestion aliases move together: `live-RETAILER-products-read` and `live-RETAILER-suggestions-read`. Default `products-read` / `suggestions-read` remain synthetic.
- PostgreSQL failure prevents alias publication; indexing failure prevents database mutation. PostgreSQL and Elasticsearch have no shared transaction. If alias publication fails after the database commit, `authorized-status.json` reports `projection_pending` with `canonicalCommitted: true`. Retry the same still-current complete feed to reconcile. Do not claim the databases committed atomically.
- Provider files are supplied by the operator; normalized working files are temporary and removed. Status includes indices/counts/failure details, not product payloads. Store permissions and input feeds privately and apply the provider's retention rules.

## Verification

```bash
pip install -e ./retaillens-data-pipeline -r retaillens-data-pipeline/requirements-dev.txt
cd retaillens-data-pipeline
python -m unittest discover -s tests -v
# With DATABASE_URL pointing to a disposable PostgreSQL database and local ES:
RUN_PG_INTEGRATION=true RUN_ES_INTEGRATION=true RUN_AUTH_INTEGRATION=true \
  python -m unittest discover -s tests -v
```

The integration suite uses deliberately fictional `example.invalid` URLs, never real offers. It replaces catalog rows in the dedicated test database. It skips the full import test if live Walmart aliases already exist, preserves synthetic aliases and deletes only indices it created. CI creates a separate test database. Do not run database integration tests against a real catalog database.

For the full field dictionary, canonical database design, retailer retrieval contracts and implemented HTTP endpoints, see [Ingestion and catalog API documentation](INGESTION-API.md). Machine-readable [OpenAPI](api/catalog.openapi.json) and [catalog JSON Schema](api/catalog.schema.json) accompany it.

For later upstream adapter work, see [provider contract designs and mocks](PROVIDER-CONTRACTS.md). Native fixtures are deliberately separate from canonical authorized feeds and must not be imported as real offers.
