# Retailer provider contract evidence

Reviewed December 3, 2026 against primary documentation. No provider credentials or approved access are available. These findings support offline schema design; they do not establish permission to retrieve, retain, index or display offers/images. Provider subsets and invented fixtures must remain distinguishable from production integrations.

## Walmart: access-specific OPD snapshot

The OPD catalog documentation describes daily snapshots. Its base is `https://developer.api.walmart.com/api-proxy/service`: token request `POST /identity/oauth/v1/token`, form fields `grant_type=client_credentials`, `client_id`, `client_secret`, and `WM_CONSUMER.ID` header; catalog request `GET /affil/catalog-api/v2/product/feeds/items`, bearer token plus consumer header. Optional query keys are `categoryId` and `feedType=catalog`. The default excludes marketplace offers. This is an access-specific feed candidate, not confirmation that RetailLens qualifies. [Official catalog documentation](https://www.walmart.io/docs/opd/stores/catalog-product-snapshot)

The documented feed subset includes `itemId` (number), `offerId`, `name`, `salePrice` (USD), `brandName`, `categoryPath`, `shortDescription`, `longDescription`, `productImage`, `largeImage`, `mediumImage`, `productUrlText`, `availableOnline`, and `stock`. Descriptions can contain HTML; product paths may be relative. The timestamp table and examples disagree in spelling/unit: verify against an approved sample before conversion. [Official field reference](https://www.walmart.io/docs/opd/stores/catalog-product-snapshot)

The documented envelope is `product_snapshot_data` (signed gzip-file URLs) and `snapshot_date` (UTC text). This is file enumeration rather than a documented cursor/page API. Keep signed URLs out of logs and committed fixtures; confirm JSON file framing with an approved sample. [Official snapshot response example](https://www.walmart.io/docs/opd/recipe-register/catalog-product-snapshot)

Do not mix online catalog prices with store-specific pricing: the separate pricing feed uses `offerId`, `storeCode`, `currentPrice`, `availability`, and `updateTstamp` (seconds), delivered as gzip caret-delimited data. [Official pricing snapshot](https://www.walmart.io/docs/opd/product-snapshot/catalog-pricing-and-availability-snapshot)

## Amazon: Creators API catalog subset

Creators API documents OAuth client credentials using Login with Amazon; the US token endpoint is `https://api.amazon.com/auth/o2/token`. API calls use bearer authentication, `x-marketplace`, and JSON. `POST https://creatorsapi.amazon/catalog/v1/getItems` accepts `itemIds`, `itemIdType`, `marketplace`, `partnerTag`, and `resources`. The response nests products under `itemsResult.items`, with `asin`, `detailPageURL`, `images.primary.small.url`, and `itemInfo.title.displayValue`. Resource selection controls returned data; absent/null fields must be handled. [Official cURL guide](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/get-started/using-curl)

Price is documented at `offersV2.listings[].price.money.amount`, with sibling `currency` and `displayAmount`; availability is at `availability.type`. `violatesMAP` can prevent price display. Documentation mixes underscore and compact availability labels; a live adapter must confirm them. Treat listings as offers, not interchangeable product prices; never substitute missing price with zero. These are design choices derived from the documented structure. [Official OffersV2 reference](https://affiliate-program.amazon.com/creatorsapi/docs/en-us/api-reference/resources/offersV2)

This research verifies GetItems batch shape, not exhaustive catalog enumeration, a SearchItems pagination contract, quotas, full errors, or storage/image retention permissions. Verify those before implementing a network adapter. The schema in this repository is a selected subset, not Amazon's complete SDK model.

## Target: partner feed contract remains unverified

Target's public partner site identifies Impact as its affiliate platform, but does not provide a public native product response schema in the pages reviewed. Do not invent or call an undocumented consumer endpoint. [Official Target Partners](https://partners.target.com/?level=2), [official FAQ](https://partners.target.com/faqs)

Impact documents catalog download through its platform, FTP or enabled API, after joining a brand with a catalog. Advertiser format and Impact standardized format are distinct downloads; gzip is supported. This confirms a potential transport route, not Target-specific field names, authentication settings or an entitled catalog. [Official Impact catalog access guide](https://help.impact.com/partner/what-would-you-like-to-learn-about/platform-features/marketing-content/product-marketplace-and-catalogs/download-product-catalogs-as-a-partner)

Therefore Target schemas/mocks must be explicitly labeled **RetailLens proposed partner-feed contract**, pending an approved Target sample and its data dictionary. No verified Target TCIN, price, image, pagination or error envelope is claimed here. A generic Impact model must not be presented as Target's API.

## Integration gates

Before replacing offline fixtures, record the approved program, permitted territories/use, contractual cache and purge limits, image/display rights, exact sample field mappings, monetary precision, offer/store scope, pagination/completeness, quotas and error behavior. Test failure preservation, duplicate identities and missing prices/images. Offline provider examples remain synthetic and must never enter the authorized/live aliases through an approval flag alone.
