"""Deterministic educational catalog; all prices and products are simulated."""

import hashlib
import json
import random
from pathlib import Path

VERSION = "1"
TIMESTAMP = "2026-01-01T00:00:00Z"
RETAILERS = ("walmart", "amazon", "target")
# name, category, department, interest, style, simulated base price cents
TEMPLATES = [
    ("cilantro bunch", "grocery", "grocery", "cooking", "fresh", 99),
    ("organic cilantro bunch", "grocery", "grocery", "cooking", "organic", 149),
    ("fresh coriander leaves cilantro", "grocery", "grocery", "cooking", "fresh", 129),
    ("men's running shoes", "shoes", "men", "running", "athletic", 6500),
    ("women's running shoes", "shoes", "women", "running", "athletic", 6900),
    ("men's dress shoes", "shoes", "men", "work", "formal", 8900),
    ("women's dress shoes", "shoes", "women", "work", "formal", 7900),
    ("kids trail shoes", "shoes", "kids", "hiking", "outdoor", 4200),
    ("women's yoga leggings", "apparel", "women", "yoga", "athletic", 3500),
    ("men's cotton tee shirt t-shirt", "apparel", "men", "casual", "casual", 1500),
    ("wireless headphones", "electronics", "electronics", "movies", "modern", 5900),
    (
        "portable bluetooth speaker",
        "electronics",
        "electronics",
        "music",
        "modern",
        3900,
    ),
    ("reusable kitchen towels", "household", "home", "cooking", "classic", 1200),
    ("ceramic coffee mug", "household", "home", "cooking", "classic", 900),
    (
        "family movie collection",
        "entertainment",
        "entertainment",
        "movies",
        "classic",
        2000,
    ),
    ("strategy board game", "entertainment", "entertainment", "games", "modern", 2800),
    ("organic ground coffee", "grocery", "grocery", "cooking", "organic", 1199),
    ("kids waterproof jacket", "apparel", "kids", "hiking", "outdoor", 4500),
]
COLORS = ("green", "black", "blue", "red", "white", "sand")
BRANDS = ("Meadow Lab", "Stride Lab", "Cedar Lab", "Orbit Lab", "Everyday Lab")


def products(count, seed):
    if count < 1 or count > 5_000_000:
        raise ValueError("count must be between 1 and 5000000")
    rng = random.Random(seed)
    for i in range(count):
        retailer = RETAILERS[i % 3]
        # Each retailer traverses all templates rather than only every third template.
        name, category, department, interest, style, base = TEMPLATES[
            (i // 3) % len(TEMPLATES)
        ]
        variant = i // (3 * len(TEMPLATES))
        color = COLORS[rng.randrange(len(COLORS))]
        brand = BRANDS[rng.randrange(len(BRANDS))]
        size = ("small", "medium", "large", "extra large")[variant % 4]
        material = ("lightweight", "durable", "soft", "everyday", "premium")[
            variant // 4 % 5
        ]
        label = f"{name} — {size} {material} {color}, edition {variant // 20 + 1}"
        source_id = f"v{VERSION}-{seed}-{i:09d}"
        yield dict(
            id=f"{retailer}-{source_id}",
            retailer=retailer,
            sourceType="synthetic",
            sourceProductId=source_id,
            name=label,
            description=f"Simulated {brand} {name}. {material} {size} variant for {interest}; {color}. Educational catalog edition {variant // 20 + 1}, not an offer.",
            brand=brand,
            category=category,
            department=department,
            tags=[category, size, material],
            interests=[interest],
            styles=[style],
            color=color,
            priceCents=base + rng.randrange(0, 15) * 25,
            currency="USD",
            imageUrl=f"/images/{category}.svg",
            productUrl=None,
            popularity=rng.randrange(0, 1001),
            inStock=rng.random() > 0.12,
            updatedAt=TIMESTAMP,
        )


FIELDS = {
    "id",
    "retailer",
    "sourceType",
    "sourceProductId",
    "name",
    "description",
    "brand",
    "category",
    "department",
    "tags",
    "interests",
    "styles",
    "color",
    "priceCents",
    "currency",
    "imageUrl",
    "productUrl",
    "popularity",
    "inStock",
    "updatedAt",
}


AUTHORIZED_FIELDS = {"sourceCheckedAt", "sourceExpiresAt", "provider", "offerScope"}


MOCK_FIELDS = {"schemaVersion", "sourceAdapter", "sourceContractVersion"}


def validate(p):
    expected = (
        FIELDS | AUTHORIZED_FIELDS
        if p.get("sourceType") == "authorized"
        else set(FIELDS)
    )
    if p.get("schemaVersion") == 2:
        from .mock_retailers import ADAPTERS, CONTRACT_VERSION

        expected |= MOCK_FIELDS
        if (
            p.get("sourceType") != "synthetic"
            or p.get("sourceAdapter") != ADAPTERS.get(p.get("retailer"))
            or p.get("sourceContractVersion") != CONTRACT_VERSION
        ):
            raise ValueError("invalid mock schema provenance")
    if set(p) != expected:
        raise ValueError("catalog fields mismatch")
    if p["retailer"] not in RETAILERS:
        raise ValueError("invalid retailer")
    if p["sourceType"] not in ("synthetic", "authorized"):
        raise ValueError("invalid source type")
    for key in (
        "id",
        "sourceProductId",
        "name",
        "description",
        "brand",
        "category",
        "department",
        "color",
        "updatedAt",
    ):
        if not isinstance(p[key], str) or not p[key].strip() or len(p[key]) > 4000:
            raise ValueError(f"invalid {key}")
    if type(p["priceCents"]) is not int or p["priceCents"] < 0:
        raise ValueError("invalid cents")
    if type(p["inStock"]) is not bool or p["currency"] != "USD":
        raise ValueError("invalid stock/currency")
    if type(p["popularity"]) not in (int, float) or not 0 <= p["popularity"] <= 1000:
        raise ValueError("invalid popularity")
    for key in ("tags", "interests", "styles"):
        if (
            not isinstance(p[key], list)
            or len(p[key]) > 20
            or any(not isinstance(v, str) or len(v) > 100 for v in p[key])
        ):
            raise ValueError(f"invalid {key}")
    if p["sourceType"] == "synthetic" and (
        p["productUrl"] is not None or not p["imageUrl"].startswith("/images/")
    ):
        raise ValueError("synthetic provenance violation")
    from datetime import datetime

    datetime.fromisoformat(p["updatedAt"].replace("Z", "+00:00"))
    if p["sourceType"] == "authorized":
        from .authorized import timestamp
        from urllib.parse import urlsplit

        for field in ("imageUrl", "productUrl"):
            url = urlsplit(p[field])
            if (
                url.scheme != "https"
                or not url.hostname
                or url.username
                or url.password
            ):
                raise ValueError("invalid authorized URL")
        for field in ("provider", "offerScope"):
            if not isinstance(p[field], str) or not p[field].strip():
                raise ValueError(f"invalid {field}")
        if timestamp(p["sourceCheckedAt"]) >= timestamp(p["sourceExpiresAt"]):
            raise ValueError("invalid offer validity")
    return p


def generate(path, count, seed):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    distribution = dict.fromkeys(RETAILERS, 0)
    temporary = path.with_suffix(".tmp")
    with temporary.open("wb") as f:
        for p in products(count, seed):
            validate(p)
            distribution[p["retailer"]] += 1
            line = (
                json.dumps(p, sort_keys=True, separators=(",", ":")) + "\n"
            ).encode()
            digest.update(line)
            f.write(line)
    temporary.replace(path)
    manifest = dict(
        count=count,
        seed=seed,
        generatorVersion=VERSION,
        generatedAt=TIMESTAMP,
        sha256=digest.hexdigest(),
        retailers=distribution,
        provenance="Original synthetic data and locally authored SVG illustrations; no real offers.",
    )
    path.with_suffix(".manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    return manifest
