"""Offline provider-shaped simulation, never an authorized/live source adapter."""

import hashlib
import json
from decimal import Decimal, InvalidOperation
from functools import lru_cache
from importlib.resources import files
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker

from .catalog import TIMESTAMP, products, validate

CONTRACT_VERSION = "0.1.0"
ADAPTERS = {
    "walmart": "mock-walmart-opd",
    "amazon": "mock-amazon-creators",
    "target": "mock-target-proposed",
}


@lru_cache(maxsize=3)
def contract(retailer):
    schema = json.loads(
        files("retaillens").joinpath(f"contracts/{retailer}.schema.json").read_text()
    )
    definition = {
        "walmart": "ProductRecord",
        "amazon": "SearchResponse",
        "target": "FeedResponse",
    }[retailer]
    return Draft202012Validator(
        {**schema, "$ref": "#/$defs/" + definition}, format_checker=FormatChecker()
    )


def cents(value):
    if isinstance(value, bool):
        raise ValueError("invalid mock money")
    try:
        scaled = Decimal(str(value)) * 100
        if (
            not scaled.is_finite()
            or scaled < 0
            or scaled != scaled.to_integral_value()
            or scaled > 2147483647
        ):
            raise ValueError("mock price must fit exact nonnegative USD cents")
        return int(scaled)
    except InvalidOperation as error:
        raise ValueError("invalid mock money") from error


def payload_for(product, ordinal):
    p = product
    image = f"https://images.example.invalid/{p['category']}.svg"
    link = f"https://products.example.invalid/{p['retailer']}/{p['sourceProductId']}"
    price = float(Decimal(p["priceCents"]) / 100)
    if p["retailer"] == "walmart":
        return {
            "itemId": 1_000_000_000 + ordinal,
            "offerId": p["sourceProductId"],
            "name": p["name"],
            "salePrice": price,
            "mediumImage": image,
            "productUrlText": "/ip/" + p["sourceProductId"],
            "availableOnline": True,
            "stock": "LimitedSupply" if p["inStock"] else "NotAvailable",
        }
    if p["retailer"] == "amazon":
        return {
            "searchResult": {
                "items": [
                    {
                        "asin": f"M{ordinal:09d}",
                        "detailPageURL": link,
                        "itemInfo": {"title": {"displayValue": p["name"]}},
                        "images": {"primary": {"medium": {"url": image}}},
                        "offersV2": {
                            "listings": [
                                {
                                    "price": {
                                        "money": {"amount": price, "currency": "USD"}
                                    },
                                    "availability": {
                                        "type": "IN_STOCK"
                                        if p["inStock"]
                                        else "OUTOFSTOCK"
                                    },
                                    "violatesMAP": False,
                                }
                            ]
                        },
                    }
                ],
                "totalResultCount": 1,
            }
        }
    return {
        "contractStatus": "proposed_not_target_native",
        "retailer": "target",
        "complete": True,
        "items": [
            {
                "sourceProductId": p["sourceProductId"],
                "name": p["name"],
                "price": {
                    "amount": f"{Decimal(p['priceCents']) / 100:.2f}",
                    "currency": "USD",
                },
                "imageUrl": image,
                "productUrl": link,
                "availability": "in_stock" if p["inStock"] else "out_of_stock",
                "observedAt": TIMESTAMP,
            }
        ],
    }


def normalize(retailer, payload, enrichment):
    """Enrichment is explicitly synthetic metadata, never inferred provider data."""
    contract(retailer).validate(payload)
    if enrichment["sourceType"] != "synthetic" or enrichment["retailer"] != retailer:
        raise ValueError(
            "mock normalization requires synthetic enrichment for this retailer"
        )
    if retailer == "walmart":
        row = payload
        source_id, name, amount, image = (
            row.get("offerId"),
            row.get("name"),
            row.get("salePrice"),
            row.get("mediumImage"),
        )
        stock = {"LimitedSupply": True, "NotAvailable": False}.get(row.get("stock"))
        currency = "USD"  # This simulator models only the documented USD feed.
    elif retailer == "amazon":
        if (
            payload.get("errors")
            or not payload.get("searchResult")
            or len(payload["searchResult"]["items"]) != 1
        ):
            raise ValueError("mock response must contain exactly one complete item")
        row = payload["searchResult"]["items"][0]
        listings = (row.get("offersV2") or {}).get("listings", [])
        if len(listings) != 1 or listings[0].get("violatesMAP"):
            raise ValueError("mock offer must be unique with an unrestricted price")
        money = (listings[0].get("price") or {}).get("money") or {}
        source_id = row["asin"]
        name = ((row.get("itemInfo") or {}).get("title") or {}).get("displayValue")
        amount, currency = money.get("amount"), money.get("currency")
        image = (
            ((row.get("images") or {}).get("primary") or {}).get("medium") or {}
        ).get("url")
        stock = {"IN_STOCK": True, "OUTOFSTOCK": False}.get(
            (listings[0].get("availability") or {}).get("type")
        )
    else:
        if not payload["complete"] or len(payload["items"]) != 1:
            raise ValueError("mock Target handoff must be complete")
        row = payload["items"][0]
        price = row.get("price") or {}
        source_id, name, image = (
            row["sourceProductId"],
            row["name"],
            row.get("imageUrl"),
        )
        amount, currency = price.get("amount"), price.get("currency")
        stock = {"in_stock": True, "out_of_stock": False}.get(row["availability"])
    if (
        not source_id
        or not name
        or amount is None
        or currency != "USD"
        or stock is None
    ):
        raise ValueError(
            "mock product missing identity, title, USD price or known inventory"
        )
    if image != f"https://images.example.invalid/{enrichment['category']}.svg":
        raise ValueError(
            "mock image must identify the local synthetic category illustration"
        )
    p = {
        **enrichment,
        "sourceProductId": source_id,
        "id": f"{retailer}-{source_id}",
        "name": name,
        "priceCents": cents(amount),
        "inStock": stock,
        "imageUrl": f"/images/{enrichment['category']}.svg",
        "productUrl": None,
        "schemaVersion": 2,
        "sourceAdapter": ADAPTERS[retailer],
        "sourceContractVersion": CONTRACT_VERSION,
    }
    return validate(p)


def generate_mock_catalog(path, count, seed):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    distribution = {}
    temporary = path.with_suffix(".tmp")
    raw_path = path.parent / "provider-mocks.ndjson"
    raw_temporary = raw_path.with_suffix(".tmp")
    try:
        with temporary.open("wb") as output, raw_temporary.open("w") as raw:
            for ordinal, p in enumerate(products(count, seed)):
                payload = payload_for(p, ordinal)
                normalized = normalize(p["retailer"], payload, p)
                line = (
                    json.dumps(normalized, sort_keys=True, separators=(",", ":")) + "\n"
                ).encode()
                output.write(line)
                digest.update(line)
                raw.write(
                    json.dumps(
                        {"isMock": True, "retailer": p["retailer"], "payload": payload},
                        sort_keys=True,
                    )
                    + "\n"
                )
                distribution[p["retailer"]] = distribution.get(p["retailer"], 0) + 1
        temporary.replace(path)
        raw_temporary.replace(raw_path)
    finally:
        temporary.unlink(missing_ok=True)
        raw_temporary.unlink(missing_ok=True)
    manifest = {
        "count": count,
        "seed": seed,
        "generatorVersion": "mock-retailers-2",
        "schemaVersion": 2,
        "generatedAt": TIMESTAMP,
        "sha256": digest.hexdigest(),
        "retailers": distribution,
        "sourceAdapters": ADAPTERS,
        "sourceContractVersion": CONTRACT_VERSION,
        "provenance": "Offline retailer-shaped mocks; invented products/prices, local SVG images, no real offers.",
    }
    path.with_suffix(".manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return manifest
