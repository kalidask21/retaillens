"""Sequential local benchmark; raw output is evidence, not a production capacity claim."""

import argparse
import base64
import hashlib
import json
import math
import platform
import statistics
import time
import urllib.parse
import urllib.request
from pathlib import Path


def http(url, method="GET", body=None):
    data = None if body is None else json.dumps(body).encode()
    req = urllib.request.Request(
        url,
        data=data,
        method=method,
        headers={"Content-Type": "application/json"} if body is not None else {},
    )
    with urllib.request.urlopen(req, timeout=30) as response:
        return json.load(response)


def percentiles(values):
    ordered = sorted(values)
    return {
        "p50Ms": statistics.median(ordered),
        "p95Ms": ordered[max(0, math.ceil(len(ordered) * 0.95) - 1)],
        "samples": len(values),
    }


def metrics(items, relevant):
    if not relevant:
        return {"emptyCorrect": len(items) == 0}
    grades = [3 if p["name"].split(" — ")[0] in relevant else 0 for p in items[:10]]
    dcg = sum((2**g - 1) / math.log2(i + 2) for i, g in enumerate(grades))
    # Every relevant family has >=10 variants at all benchmark sizes.
    ideal = sum(7 / math.log2(i + 2) for i in range(10))
    return {
        "ndcgAt10": dcg / ideal,
        "mrr": next((1 / (i + 1) for i, g in enumerate(grades) if g), 0),
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--label", required=True)
    parser.add_argument("--repeats", type=int, default=10)
    parser.add_argument("--api", default="http://localhost:8080/api/v1")
    parser.add_argument("--elastic", default="http://localhost:9200")
    args = parser.parse_args()
    if args.repeats < 1:
        parser.error("repeats must be positive")
    root = Path(__file__).resolve().parents[1]
    fixtures = json.loads((root / "docs/relevance-fixtures.json").read_text())
    report = {
        "label": args.label,
        "measuredAtUtc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "platform": platform.platform(),
        "fixtureVersion": fixtures["version"],
        "judgmentsApproved": fixtures["approved"],
        "repeats": args.repeats,
        "queries": [],
    }
    report["searchSourceSha256"] = hashlib.sha256(
        (root / "retaillens-search-service/src/search.ts").read_bytes()
    ).hexdigest()
    report["catalogCount"] = http(args.elastic + "/products-read/_count")["count"]
    report["indexStats"] = http(args.elastic + "/products-read/_stats/store,docs")[
        "_all"
    ]["primaries"]
    profile_id = "benchmark-explicit-preferences"
    profile = {
        "displayName": "Benchmark",
        "departments": ["men"],
        "interests": ["running"],
        "styles": [],
        "brands": [],
        "colors": [],
        "minPriceCents": None,
        "maxPriceCents": None,
    }
    http(args.api + "/profiles/" + profile_id, "PUT", profile)

    def close(result):
        token = result.get("nextCursor")
        if token:
            body = token.split(".")[0]
            state = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
            http(args.elastic + "/_pit", "DELETE", {"id": state["pit"]})

    try:
        for fixture in fixtures["queries"]:
            record = {"q": fixture["q"], "retailer": fixture["retailer"], "modes": {}}
            for mode in ("bm25", "popularity", "personalized"):
                params = {
                    "q": fixture["q"],
                    "retailer": fixture["retailer"],
                    "limit": 24,
                    "personalized": "true" if mode == "personalized" else "false",
                    "bm25Only": "true" if mode == "bm25" else "false",
                }
                if mode == "personalized":
                    params["profileId"] = profile_id
                url = args.api + "/search?" + urllib.parse.urlencode(params)
                close(http(url))
                samples = []
                for _ in range(args.repeats):
                    start = time.perf_counter()
                    result = http(url)
                    samples.append((time.perf_counter() - start) * 1000)
                    close(result)
                record["modes"][mode] = {
                    **percentiles(samples),
                    **metrics(result["items"], fixture["relevantNames"]),
                    "total": result["total"],
                }
            report["queries"].append(record)
        samples = []
        url = args.api + "/suggestions?q=shoe&retailer=walmart"
        http(url)
        for _ in range(args.repeats):
            start = time.perf_counter()
            http(url)
            samples.append((time.perf_counter() - start) * 1000)
        report["autocomplete"] = percentiles(samples)
        report["exactCountComparison"] = {}
        for exact in (True, False):
            body = {
                "size": 24,
                "track_total_hits": exact,
                "query": {
                    "bool": {
                        "filter": [{"term": {"retailer": "walmart"}}],
                        "must": [{"match": {"name": "shoes"}}],
                    }
                },
            }
            samples = []
            http(args.elastic + "/products-read/_search", "POST", body)
            for _ in range(args.repeats):
                start = time.perf_counter()
                http(args.elastic + "/products-read/_search", "POST", body)
                samples.append((time.perf_counter() - start) * 1000)
            report["exactCountComparison"][str(exact).lower()] = percentiles(samples)
    finally:
        http(args.api + "/profiles/" + profile_id, "DELETE")
    output = root / "docs/benchmarks" / (args.label + ".json")
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2) + "\n")
    print(
        json.dumps(
            {
                "output": str(output),
                "count": report["catalogCount"],
                "autocomplete": report["autocomplete"],
                "exactCountComparison": report["exactCountComparison"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
