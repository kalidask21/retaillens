"""Import operator-supplied authorized snapshots; never retrieve arbitrary URLs."""

import hashlib
import json
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlsplit

from .catalog import RETAILERS, validate


def timestamp(value):
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if parsed.tzinfo is None:
        raise ValueError("timestamps must include a timezone")
    return parsed


def allowed_url(value, hosts):
    if not isinstance(value, str):
        raise ValueError("missing authorized URL")
    url = urlsplit(value)
    if (
        url.scheme != "https"
        or url.hostname not in hosts
        or url.username
        or url.password
        or url.port not in (None, 443)
    ):
        raise ValueError("authorized URL must use HTTPS and an approved exact host")
    return value


def prepare_feed(feed, permission, output, now=None):
    """Validate a complete small snapshot before any database/search mutation."""
    now = now or datetime.now(timezone.utc)
    policy = json.loads(Path(permission).read_text())
    retailer = policy.get("retailer")
    if retailer not in RETAILERS:
        raise ValueError("invalid permission retailer")
    for field in ("provider", "authorizationReference", "offerScope"):
        if not isinstance(policy.get(field), str) or not policy[field].strip():
            raise ValueError(f"permission requires {field}")
    if policy.get("displayAndIndexAllowed") is not True:
        raise ValueError("display and indexing permission must be confirmed")
    for field in ("productHosts", "imageHosts"):
        if (
            not isinstance(policy.get(field), list)
            or not policy[field]
            or any(
                not isinstance(host, str) or not host or "/" in host or ":" in host
                for host in policy[field]
            )
        ):
            raise ValueError(f"permission requires exact {field}")
    checked = timestamp(policy["checkedAt"])
    expires = timestamp(policy["expiresAt"])
    if not checked <= now < expires or expires - checked > timedelta(hours=24):
        raise ValueError(
            "feed must be current with an explicit validity window of at most 24 hours"
        )
    rows = []
    seen = set()
    # Initial pilot is bounded. Stop before reading an unbounded file into memory.
    with Path(feed).open() as source:
        for number, line in enumerate(iter(lambda: source.readline(65537), ""), 1):
            if number > 500 or len(line) > 65536:
                raise ValueError("pilot feed limited to 500 records, 64 KiB per record")
            p = json.loads(line)
            if p.get("retailer") != retailer or p.get("sourceType") != "authorized":
                raise ValueError(f"line {number}: retailer/source mismatch")
            source_id = p.get("sourceProductId")
            if (
                not isinstance(source_id, str)
                or not source_id.strip()
                or source_id in seen
            ):
                raise ValueError(f"line {number}: missing or duplicate source ID")
            seen.add(source_id)
            p["id"] = (
                retailer
                + ":authorized:"
                + hashlib.sha256(source_id.encode()).hexdigest()
            )
            allowed_url(p.get("imageUrl"), policy["imageHosts"])
            allowed_url(p.get("productUrl"), policy["productHosts"])
            if timestamp(p["updatedAt"]) > checked:
                raise ValueError("offer updatedAt cannot be later than checkedAt")
            # Provider demand is unknown; do not fabricate a popularity signal.
            p["popularity"] = 0
            p.update(
                sourceCheckedAt=policy["checkedAt"],
                sourceExpiresAt=policy["expiresAt"],
                provider=policy["provider"],
                offerScope=policy["offerScope"],
            )
            rows.append(validate(p))
    if not 100 <= len(rows) <= 500:
        raise ValueError("pilot requires a complete snapshot of 100..500 records")
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    content = "".join(json.dumps(p, sort_keys=True) + "\n" for p in rows).encode()
    output.write_bytes(content)
    output.with_suffix(".manifest.json").write_text(
        json.dumps(
            {
                "count": len(rows),
                "sha256": hashlib.sha256(content).hexdigest(),
                "retailers": {retailer: len(rows)},
            }
        )
    )
    return rows, policy
