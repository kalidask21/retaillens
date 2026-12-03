# Retailer schemas and offline ingestion mocks

Reviewed December 3, 2026. This is a contract-design milestone for later provider ingestion. No retailer is connected; no credentials, database updates or live requests are included. Phase 1 lexical search remains unchanged.

## Artifacts and confidence

| Retailer | Schema                                                   | Scope and limitation                                                                                                                          |
| -------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Walmart  | [walmart.schema.json](api/providers/walmart.schema.json) | Documented access-specific OPD catalog query, snapshot response and product subset; file framing/timestamp semantics await an approved sample |
| Amazon   | [amazon.schema.json](api/providers/amazon.schema.json)   | Creators API keyword SearchItems and batch GetItems subset; resource-dependent fields may be absent/null; envelope discrepancy noted below    |
| Target   | [target.schema.json](api/providers/target.schema.json)   | **RetailLens proposed feed handoff**, not a verified Target-native response or Impact export header contract                                  |

[Research evidence](RETAILER-SOURCES.md) links the official references and access gaps. These are selected schema projections, not exhaustive vendor SDK models. Unknown response fields remain allowed. Request schemas select a supported subset rather than every provider option. Structural validation cannot establish rights, freshness, completeness or real inventory.

## Walmart request and response

The candidate OPD operation is `GET https://developer.api.walmart.com/api-proxy/service/affil/catalog-api/v2/product/feeds/items`. `$defs/CatalogQuery` models query fields; `SnapshotResponse` models signed gzip-file references and snapshot date. `ProductRecord` models one decoded record separately: JSON array versus NDJSON framing remains unconfirmed. [Official snapshot example](https://www.walmart.io/docs/opd/recipe-register/catalog-product-snapshot)

Authentication uses client credentials at `/identity/oauth/v1/token`, a consumer-ID header and bearer authorization for catalog requests. Working credentials and signed URL query strings are excluded from mocks/logs. This is an access-specific candidate, not an unrestricted public affiliate endpoint. [Official OPD reference](https://www.walmart.io/docs/opd/stores/catalog-product-snapshot)

| Upstream field                              | Proposed canonical mapping / decision                                                                     |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `itemId`, `offerId`                         | Compose `sourceProductId` from the confirmed offer/store scope; retain numeric IDs losslessly             |
| `name`                                      | `name`                                                                                                    |
| `salePrice`                                 | USD major units → exact integer `priceCents` using decimal arithmetic                                     |
| `mediumImage`, `largeImage`, `productImage` | Choose a permitted `imageUrl` rendition; verify CDN hosts/rights                                          |
| `productUrlText`                            | May be relative; resolve only against an approved origin before validating `productUrl`                   |
| `stock`, `availableOnline`                  | Confirm inventory enum/fulfillment meaning before mapping `inStock`; online listing alone is insufficient |
| `brandName`, descriptions, `categoryPath`   | Map brand/taxonomy; sanitize permitted HTML                                                               |

These mappings derive from the [documented fields](https://www.walmart.io/docs/opd/stores/catalog-product-snapshot) and are not implemented adapters. Timestamp spelling/units differ in the source examples; conversion remains blocked until verified. Store pricing is a separate feed and cannot silently replace online pricing. [Pricing snapshot reference](https://www.walmart.io/docs/opd/product-snapshot/catalog-pricing-and-availability-snapshot)

## Amazon request and response

Use the current Creators API lowerCamelCase fields. The modeled request subset supports keyword search with page/count 1–10 and GetItems batches of at most ten identifiers. Search results are discovery, not evidence of a complete retailer snapshot. [SearchItems](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/operations/search-items), [GetItems](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/operations/get-items)

Operations are POST `/catalog/v1/searchItems` and `/catalog/v1/getItems` at `https://creatorsapi.amazon`. Requests use OAuth bearer authorization and `x-marketplace`, with approved marketplace/partner settings. [Migration examples](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/migrating-to-creatorsapi-from-paapi), [cURL/authentication reference](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started/using-curl)

The cURL guide shows `itemsResult.items`; another GetItems sample shows `itemResults.items`. The schema includes both as explicit offline alternatives, not a claim that a live endpoint accepts both. Confirm its actual response before activation. Search uses `searchResult.items`; never treat an unrecognized envelope as an empty catalog. [cURL sample](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started/using-curl), [GetItems sample](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/operations/get-items)

| Upstream path                                     | Proposed canonical mapping / decision                                                     |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `asin` plus selected listing identity             | Explicit `sourceProductId` scope; ASIN alone may not distinguish sellers/conditions       |
| `itemInfo.title.displayValue`                     | `name`; missing title → quarantine                                                        |
| `images.primary.medium.url`                       | Permitted `imageUrl`; missing image → approved alternate or quarantine                    |
| `detailPageURL`                                   | Preserve attribution parameters in validated `productUrl`                                 |
| `offersV2.listings[].price.money.amount/currency` | Select one permitted offer, then exact decimal USD conversion; missing price → quarantine |
| `offersV2.listings[].availability.type`           | Explicit inventory mapping; unknown → quarantine                                          |
| `offersV2.listings[].violatesMAP`                 | Restricted price → quarantine pending display policy                                      |

Identity/image/title paths follow the [cURL response](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started/using-curl); price/inventory paths follow [OffersV2](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/resources/offersV2). The availability examples use inconsistent spellings. Preserve unknown values in staging; never blindly select the first listing, default missing prices to zero or infer in-stock from a product's existence.

The mocks intentionally omit enrichment resources. A valid native payload may still lack brand, description, category/color or provider update time required by our canonical schema. The manifest marks such cases as requiring enrichment, not directly importable products.

## Target proposed handoff

Target's partner program uses Impact, but the public material reviewed does not establish native Target product fields. Impact distinguishes advertiser and standardized catalog formats. A transport option does not prove access to a Target catalog or its field dictionary. [Target FAQ](https://partners.target.com/faqs), [Impact catalog access](https://help.impact.com/partner/what-would-you-like-to-learn-about/platform-features/marketing-content/product-marketplace-and-catalogs/download-product-catalogs-as-a-partner)

The proposed request selects a `registeredFeedRef` with `complete_snapshot` mode. The proposed response includes `contractStatus: proposed_not_target_native`, completeness and items. Price is a decimal string with currency; missing price/image and unknown availability stay explicit. These names are our design; no Target endpoint, TCIN mapping, auth or native error envelope is invented. Replace assumptions after receiving a permitted sample/header dictionary. Do not confuse Impact advertiser catalog-management access with partner read access.

## Offline fixtures

[Mock manifest](../retaillens-data-pipeline/tests/fixtures/providers/manifest.json) declares `isMock: true` and selects a schema definition per fixture. Cases cover successful shapes, empty/partial results, missing offers/images, multiple offers, restricted prices, incomplete feeds, bad price types and invalid search pages. All product names/prices/identifiers are invented; URLs use reserved `.invalid` hosts.

Each `laterIngestionOutcome` specifies desired future adapter behavior. **The current test validates schema shape only; it does not execute those normalization policies.** No fixture is a canonical `sourceType: authorized` record or directly accepted by `import-authorized`.

```bash
# Repository root:
pip install -r retaillens-data-pipeline/requirements-dev.txt
cd retaillens-data-pipeline
python -m unittest discover -s tests -p 'test_provider_contracts.py' -v
```

The check validates Draft 2020-12 schemas and expected valid/invalid fixture shapes without network, PostgreSQL or Elasticsearch. Existing pipeline unittest discovery includes it. This does not test live authentication, quotas, availability or image rights.

## Later ingestion work

1. Obtain access and approved sample contracts; resolve uncertain fields, envelopes and pricing scope.
2. Implement auth refresh, rate limits/backoff, provider paging/files, compression/size limits and snapshot completeness. Suppress signed URL secrets.
3. Add deterministic offer selection, decimal money conversion, HTML/taxonomy normalization and explicit missing-data quarantine.
4. Test the manifest's semantic outcomes; only then produce the [canonical product schema](api/catalog.schema.json).
5. Enforce licensed retention/expiry and run a controlled import through the existing PostgreSQL/Elasticsearch workflow.

This milestone adds schemas and offline examples only. Fetch adapters, a mock server, normalization, scheduled import and live catalog activation remain future work.

## Implemented offline simulation follow-up

[Schema-v2 mock reingestion](MOCK-REINGESTION.md) now generates retailer-shaped synthetic payloads and normalizes those controlled payloads into simulated catalog records. It implements explicit rejection of selected missing/ambiguous/restricted cases and persists a separate synthetic snapshot. This does not turn the 23 raw design fixtures or incomplete native payloads into a live provider adapter; real fetching, field enrichment, offer policy and provider-specific retention remain pending.
