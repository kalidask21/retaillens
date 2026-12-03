# Ingestion and catalog API contract

Status: documentation first, December 3, 2026. RetailLens is in Phase 1 lexical search. No approved real-data source is connected. This document covers Walmart, Amazon and Target without assuming any provider API is available.

Related artifacts:

- [Public catalog OpenAPI 3.1](api/catalog.openapi.json): implemented search/suggestion routes only.
- [Normalized catalog JSON Schema](api/catalog.schema.json): stored/indexed product contract, including authorized provenance.
- [Authorized import setup](AUTHORIZED-INGESTION.md): permission file, feed preparation and operating commands.

## 1. Supported surfaces

| Surface                                            | Status               | Purpose                                                                                       |
| -------------------------------------------------- | -------------------- | --------------------------------------------------------------------------------------------- |
| `GET /api/v1/search`                               | Implemented          | Retrieve paged products for exactly one retailer                                              |
| `GET /api/v1/suggestions`                          | Implemented          | Up to eight query phrases for exactly one retailer; product previews are currently empty      |
| `GET /actuator/health`                             | Implemented          | Elasticsearch reachability; does not establish feed freshness or PostgreSQL health            |
| `generate`, `ingest`, `refresh --source synthetic` | Implemented CLI      | Deterministic synthetic generation/index publication                                          |
| `import-authorized --feed PATH --permission PATH`  | Implemented CLI      | Validate/persist one approved retailer snapshot and publish isolated aliases                  |
| `status`, `status --authorized`                    | Implemented CLI      | Read the last synthetic or authorized run report; not a durable job history                   |
| `refresh --source walmart\|amazon\|target`         | Unavailable adapters | Fails nonzero, writes failure status and leaves catalogs unchanged                            |
| Ingestion job HTTP API                             | Proposed below       | Not registered in Fastify; do not call it yet                                                 |
| One HTTP request for all retailers                 | Not implemented      | Use one existing search cursor per retailer, or operator SQL for canonical authorized records |

The public API reads its configured `CATALOG_INDEX` / `SUGGEST_INDEX`, defaulting to synthetic `products-read` / `suggestions-read`. It does not automatically combine real and synthetic data. No public source-type selector, catalog-export endpoint, arbitrary index selector or product-by-ID endpoint exists.

## 2. Ingestion process

1. Establish approved provider access for the chosen retailer, including indexing, display, image use and retention rights.
2. A provider-specific adapter retrieves permitted fields using the provider's documented pagination and rate limits. This fetching step remains unimplemented for all three retailers.
3. Normalize a complete single-retailer snapshot into NDJSON. The pilot accepts 100–500 records, not delta updates or a mixed-retailer file.
4. Validate the permission record, snapshot freshness, exact HTTPS product/image hosts, field types and duplicate retailer/source IDs. Unknown price or stock values are rejected rather than inferred.
5. Derive stable IDs, set unknown real demand/popularity to zero, and attach provider, offer scope, observation and expiry timestamps.
6. Hold a per-retailer PostgreSQL advisory lock. Build new Elasticsearch catalog/suggestion indices and validate their counts.
7. Transactionally upsert the retailer's canonical PostgreSQL records and remove that retailer's records absent from this complete snapshot. Other retailers and demo profiles remain untouched.
8. Move both retailer-specific Elasticsearch aliases in one alias operation. Keep default synthetic aliases unchanged.
9. Write completion/failure status. Remove normalized temporary files. The operator retains responsibility for source-file retention.

PostgreSQL and Elasticsearch do not share a transaction. Index failure occurs before database replacement; database failure prevents alias publication. If the database commits and alias publication then fails, status is `projection_pending`. Retry the same still-current complete feed to rebuild/publish the projection. Never interpret `canonicalCommitted: true` alone as a successful search refresh.

## 3. Product schema

The optional schema-v2 synthetic mode adds `schemaVersion: 2`, retailer-matched `sourceAdapter` and `sourceContractVersion: "0.1.0"` together. They are forbidden on authorized records. The [mock reingestion guide](MOCK-REINGESTION.md) describes normalization, the separate `synthetic_catalog` table and `refresh --source mock-retailers` / `status --mock`. Legacy benchmark records remain supported without these fields.

All canonical fields below are required unless identified as authorized-only. Prices are integer cents; `4999` means USD 49.99. A record represents a retailer offer within the stated scope, not a globally unique product shared across stores or sellers.

| Field                             | Type             | Rules and meaning                                                                                                                                                          |
| --------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                              | string           | Synthetic generator ID, or `retailer:authorized:SHA256(sourceProductId)` generated by the importer                                                                         |
| `retailer`                        | enum             | `walmart`, `amazon`, `target`                                                                                                                                              |
| `sourceType`                      | enum             | `synthetic` or `authorized`; approval is recorded separately, not proven by this flag                                                                                      |
| `sourceProductId`                 | string           | Stable provider offer identifier within the retailer; include store/seller/variant identity if needed to prevent collisions                                                |
| `name`, `description`, `brand`    | string           | Nonblank, max 4,000 characters each; no invented descriptions or brand values                                                                                              |
| `category`, `department`, `color` | string           | Nonblank, max 4,000 characters each; provider adapter must normalize consistently                                                                                          |
| `tags`, `interests`, `styles`     | string[]         | Max 20 entries each, max 100 characters per entry; empty arrays allowed                                                                                                    |
| `priceCents`                      | integer          | Nonnegative USD cents. Elasticsearch supports a signed 32-bit integer; values above 2,147,483,647 fail indexing even though Python validation currently has no upper bound |
| `currency`                        | string           | Currently only `USD`                                                                                                                                                       |
| `imageUrl`                        | string           | Synthetic: local `/images/` asset. Authorized: HTTPS URL with exact approved image host; binary image data is not stored                                                   |
| `productUrl`                      | string or null   | Synthetic: null. Authorized: approved HTTPS product URL, no embedded credentials                                                                                           |
| `popularity`                      | number           | 0–1,000. Synthetic deterministic signal; authorized importer forces zero until a permitted measured signal exists                                                          |
| `inStock`                         | boolean          | Observed availability within offer scope; unknown availability cannot be silently converted to true                                                                        |
| `updatedAt`                       | timestamp string | Provider product/offer update time, or synthetic fixed generation time                                                                                                     |
| `sourceCheckedAt`                 | timestamp string | Authorized-only; observation timestamp from the permission record, not the importer runtime                                                                                |
| `sourceExpiresAt`                 | timestamp string | Authorized-only; must be after observation and after import time; pilot window capped at 24 hours                                                                          |
| `provider`, `offerScope`          | string           | Authorized-only; provider identity and confirmed market/store/seller/price scope                                                                                           |

The importer's input uses the base fields; it overwrites `id` and `popularity` and adds the four authorized-only fields. The JSON Schema describes normalized output, not a raw upstream retailer response. Unexpected fields are rejected. Permission metadata, contracts and credentials are not part of the public product schema.

Dates should use timezone-qualified ISO 8601. Authorized ingestion enforces this and requires `updatedAt <= checkedAt <= now < expiresAt`. The existing general synthetic validator accepts some broader Python ISO date formats; the schema's `date-time` format expresses the intended interoperable wire format.

### Illustrative normalized authorized record

This example is deliberately fictional, uses reserved `.invalid` hosts and is **not an offer or importable feed**. A real import needs 100–500 actual provider records and current, authorized observation timestamps. The sample hash is illustrative rather than a computed source-ID hash.

```json
{
  "id": "walmart:authorized:illustrative-hash",
  "retailer": "walmart",
  "sourceType": "authorized",
  "sourceProductId": "example-offer-id",
  "name": "Example product — documentation fixture",
  "description": "Fictional example used to explain the schema.",
  "brand": "Example brand",
  "category": "shoes",
  "department": "sports",
  "tags": ["running"],
  "interests": [],
  "styles": [],
  "color": "blue",
  "priceCents": 4999,
  "currency": "USD",
  "imageUrl": "https://images.example.invalid/product.jpg",
  "productUrl": "https://products.example.invalid/product",
  "popularity": 0,
  "inStock": true,
  "updatedAt": "2026-12-03T10:00:00Z",
  "sourceCheckedAt": "2026-12-03T11:00:00Z",
  "sourceExpiresAt": "2026-12-03T12:00:00Z",
  "provider": "Documentation fixture only",
  "offerScope": "US fictional example"
}
```

## 4. PostgreSQL schema design

Implemented table, created by the importer:

```sql
CREATE TABLE IF NOT EXISTS authorized_catalog (
    retailer TEXT NOT NULL,
    source_product_id TEXT NOT NULL,
    product JSONB NOT NULL,
    provenance JSONB NOT NULL,
    checked_at TIMESTAMPTZ NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (retailer, source_product_id)
);
```

`product` contains the normalized record; `provenance` contains the permission record including the internal approval reference. Keep provenance private. The composite key provides retailer isolation and idempotent upserts. Profile tables remain separate. The current database does not enforce retailer enums or product JSON structure with SQL constraints: validation belongs to the importer. There are no dedicated JSONB search indices yet; Elasticsearch is the search projection.

Operator-only retrieval of current canonical offers for all three retailers:

```sql
SELECT retailer, source_product_id,
       product->>'name' AS name,
       (product->>'priceCents')::integer AS price_cents,
       product->>'currency' AS currency,
       product->>'imageUrl' AS image_url,
       product->>'productUrl' AS product_url,
       checked_at, expires_at
FROM authorized_catalog
WHERE retailer IN ('walmart', 'amazon', 'target')
  AND expires_at > CURRENT_TIMESTAMP
ORDER BY retailer, source_product_id
LIMIT 100;
```

This is a bounded query, not a full export. Continue with keyset predicate `(retailer, source_product_id) > (:last_retailer, :last_source_product_id)`, keeping the ordering fixed. For a consistent multi-page operator export, use a read-only repeatable-read transaction and a fixed observation cutoff; do not expose the database directly to browsers. An empty result is expected until approved feeds are imported.

## 5. Elasticsearch schema and aliases

| Concern            | Implemented design                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Text retrieval     | `name`, `description` analyzed text with controlled synonyms; `name.exact` keyword and `name.prefix` search-as-you-type                |
| Filters/identity   | Retailer, ID, brand, category, department, tags, interests/styles/color and provenance labels as keywords                              |
| Typed values       | `priceCents` integer, `popularity` float, `inStock` boolean, update/check/expiry fields as dates                                       |
| Mapping            | Strict; one primary shard and zero replicas initially                                                                                  |
| Suggestions        | Separate phrase index with normalized phrase and retailer metadata; authorized demand score stays zero                                 |
| Synthetic aliases  | `products-read`, `suggestions-read`                                                                                                    |
| Real pilot aliases | `live-walmart-products-read`, `live-amazon-products-read`, `live-target-products-read`; corresponding `live-RETAILER-suggestions-read` |
| Physical indices   | Current implementation uses `products-TIMESTAMP-RANDOM` / `suggestions-TIMESTAMP-RANDOM` for both modes; aliases distinguish ownership |

No automatic union alias across the three real catalogs exists. Do not configure the public API to these pilot aliases until provider-specific retention cleanup and serving-time expiry enforcement are implemented. A stored expiry timestamp alone does not remove documents from search or old index versions.

## 6. Retrieve items through the implemented public API

Base URL locally: `http://localhost:8080`. The frontend's GCP deployment uses same-origin `/api/v1`. Credentials are not required for the existing demo search routes; ingestion operations must remain private.

```bash
# Search one retailer; query is optional and defaults to browse mode.
curl --get 'http://localhost:8080/api/v1/search' \
  --data-urlencode 'retailer=walmart' \
  --data-urlencode 'q=cilantro' \
  --data-urlencode 'limit=24' \
  --data-urlencode 'personalized=false'

# Retrieve the first browse page for every retailer with separate requests.
for retailer in walmart amazon target; do
  curl --get 'http://localhost:8080/api/v1/search' \
    --data-urlencode "retailer=$retailer" \
    --data-urlencode 'limit=24' \
    --data-urlencode 'personalized=false'
done
```

The loop emits three separate JSON documents, not one combined response. Each request is scoped to one retailer; `retailer=all`, omitted retailer and repeated retailer values are unsupported. This retrieves the configured catalog, currently synthetic—not upstream retailer websites.

### Parameters

| Parameter                        | Search behavior                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `retailer`                       | Required enum: Walmart/Amazon/Target lowercase values                                 |
| `q`                              | Optional string, max 200; trimmed/lowercased; empty means browse by popularity and ID |
| `limit`                          | 1–100; default 24                                                                     |
| `cursor`                         | Opaque signed cursor, max 16,000 characters; absent on first request                  |
| `personalized`                   | Boolean, default true; use false for anonymous baseline                               |
| `profileId`                      | Optional demo profile ID: 1–64 letters/digits/underscore/hyphen                       |
| `brand`                          | Optional exact brand filter, max 100 characters                                       |
| `minPriceCents`, `maxPriceCents` | Optional integers 0–2,147,483,647; min must not exceed max                            |
| `inStock`                        | Optional boolean availability filter                                                  |
| `bm25Only`                       | Boolean, default false; evaluation baseline control                                   |

Search returns `{items,total,nextCursor,tookMs}`. Items contain the indexed catalog record. Total is exact on the first page and retained in the cursor snapshot. `nextCursor: null` means completion. Cursor sessions use PIT + search_after; there is no numbered or offset pagination. Do not use one retailer's cursor for another or change query/filter/profile parameters during pagination. The default TTL is 120 seconds, refreshed on progression; a service restart also invalidates its in-memory signing key.

```bash
# Paste nextCursor from the prior response; preserve all original parameters.
curl --get 'http://localhost:8080/api/v1/search' \
  --data-urlencode 'retailer=walmart' \
  --data-urlencode 'q=cilantro' \
  --data-urlencode 'limit=24' \
  --data-urlencode 'personalized=false' \
  --data-urlencode 'cursor=PASTE_OPAQUE_NEXT_CURSOR'

curl --get 'http://localhost:8080/api/v1/suggestions' \
  --data-urlencode 'retailer=target' \
  --data-urlencode 'q=shoe' \
  --data-urlencode 'personalized=false'
```

Suggestions return `{queries,products}` with at most eight phrases and currently `products: []`. The route shares search parameter validation, but pagination, limit and price/brand/stock filters are not implemented as suggestion controls; only query, retailer, personalization/profile and BM25-mode controls drive its ranking. An empty query returns empty arrays.

### Errors

Public errors use `{error:{code,message,requestId}}`; responses also carry `X-Request-ID`.

| HTTP | Code                                                              | Action                                                 |
| ---- | ----------------------------------------------------------------- | ------------------------------------------------------ |
| 400  | `INVALID_INPUT`                                                   | Correct retailer, parameter types or price range       |
| 400  | `INVALID_CURSOR`                                                  | Restart with no cursor                                 |
| 400  | `CURSOR_MISMATCH`                                                 | Restart after changed search/profile parameters        |
| 410  | `CURSOR_EXPIRED`                                                  | Preserve visible results and offer an explicit restart |
| 404  | `PROFILE_NOT_FOUND`                                               | Select anonymous mode or use an existing demo profile  |
| 503  | `CATALOG_UNAVAILABLE`, `SEARCH_INCOMPLETE`, `SERVICE_UNAVAILABLE` | Retry or inspect dependency/ingestion status           |

The CLI does not use HTTP error contracts: failures exit 1 and report an error; authorized run reports use `failed`, `projection_pending` or `complete` and a `canonicalCommitted` flag. Do not expose raw operator reports as public API responses.

## 7. Retailer adapter retrieval contracts

Reviewed native subsets, mapping decisions and offline examples are now in [Provider contracts](PROVIDER-CONTRACTS.md), with [official-source evidence](RETAILER-SOURCES.md). These design artifacts do not enable any network adapter.

These describe adapter responsibilities, not callable upstream endpoints. Actual URLs, pagination tokens, authentication and field paths must come from the approved provider's documentation; they are deliberately not invented here.

| Adapter | Provider fields to obtain                                                                             | Current access                  |
| ------- | ----------------------------------------------------------------------------------------------------- | ------------------------------- |
| Walmart | Stable offer ID, title, observed USD price, permitted image URL, deep link, inventory and offer scope | No approved source; unavailable |
| Amazon  | Same normalized fields, including offer/seller/variant identity where required                        | No approved source; unavailable |
| Target  | Same normalized fields, including store/fulfillment scope where required                              | No approved source; unavailable |

For each retailer: load credentials from secrets/configuration, retrieve provider pages with its permitted rate limits, obey retry-after on throttling, and normalize records before publication. Never claim partial retrieval is a complete snapshot: deleting absent canonical rows after a failed page would lose valid products. A failed retailer fetch must leave that retailer's previous catalog in place and must not prevent an independently approved retailer from being refreshed. No cross-retailer global snapshot guarantee is currently provided.

No approved source is available yet. Existing approval guidance is linked from the [authorized pilot guide](AUTHORIZED-INGESTION.md); provider mapping, schedule, retention and real-image checks remain unfinished work.

## 8. Proposed ingestion HTTP API — not implemented

If a remote control plane is needed later, use a private authenticated job API rather than exposing SQL, credentials, arbitrary fetch URLs or filesystem paths. Proposed version-one contracts:

| Method/path                                                        | Proposed contract                                                                                                                 |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `GET /internal/v1/ingestion/sources`                               | List all three retailers with availability, configured provider, last-success timestamp and a non-secret unavailable reason       |
| `POST /internal/v1/ingestion/jobs`                                 | Submit `{retailer,inputRef,idempotencyKey}` for one registered, approved feed reference; respond 202 with `{jobId,statusUrl}`     |
| `GET /internal/v1/ingestion/jobs/{jobId}`                          | Return sanitized state, counts, per-item validation failure references and canonical/projection commit state                      |
| `GET /internal/v1/catalog/items?retailer=all&limit=100&cursor=...` | Read canonical authorized products across all retailers, excluding expired offers; opaque keyset cursor bound to filters/snapshot |

Proposed states: `queued → fetching → validating → indexing → persisting → publishing → complete`, or `failed` / `projection_pending`. The current CLI does not expose all these intermediate states, durable jobs, HTTP idempotency keys or a source-list endpoint. A later all-retailer orchestration request should create one child job per available retailer and report unavailable retailers explicitly, rather than fail silently or relabel synthetic data.

The proposed item response is `{items,nextCursor,asOf,retailers}`, where each retailer has an availability/freshness status. Do not label the result complete if one source is unavailable. Global relevance-ranked multi-retailer search is a separate product decision, not implied by canonical item retrieval.

Before implementing this HTTP layer: settle administrative authentication/authorization, registered input storage, durable job history, expiry enforcement, provider-specific quotas and licensed retention cleanup. These endpoints are intentionally absent from the implemented OpenAPI artifact.
