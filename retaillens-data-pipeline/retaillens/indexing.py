import base64
import hashlib
import json
import os
import time
import uuid
import urllib.request
import urllib.error
from pathlib import Path
from .catalog import validate

KEYWORDS = (
    "id",
    "retailer",
    "sourceType",
    "sourceProductId",
    "brand",
    "category",
    "department",
    "tags",
    "interests",
    "styles",
    "color",
    "currency",
    "imageUrl",
    "productUrl",
)


def mapping(suggestions=False):
    properties = {key: {"type": "keyword"} for key in KEYWORDS}
    properties.update(
        name={
            "type": "text",
            "analyzer": "catalog",
            "fields": {
                "exact": {"type": "keyword"},
                "prefix": {"type": "search_as_you_type"},
            },
        },
        description={"type": "text", "analyzer": "catalog"},
        priceCents={"type": "integer"},
        popularity={"type": "float"},
        inStock={"type": "boolean"},
        updatedAt={"type": "date"},
        sourceCheckedAt={"type": "date"},
        sourceExpiresAt={"type": "date"},
        provider={"type": "keyword"},
        offerScope={"type": "keyword"},
        schemaVersion={"type": "integer"},
        sourceAdapter={"type": "keyword"},
        sourceContractVersion={"type": "keyword"},
    )
    if suggestions:
        properties = {
            k: {"type": "keyword"}
            for k in (
                "id",
                "retailer",
                "category",
                "department",
                "tags",
                "interests",
                "styles",
                "brand",
                "color",
            )
        }
        properties.update(
            phrase={"type": "search_as_you_type"},
            normalizedPhrase={"type": "keyword"},
            popularity={"type": "float"},
        )
    return {
        "settings": {
            "number_of_shards": 1,
            "number_of_replicas": 0,
            "analysis": {
                "filter": {
                    "controlled_synonyms": {
                        "type": "synonym_graph",
                        "synonyms": [
                            "cilantro, coriander",
                            "tee, tshirt, t-shirt",
                            "sneakers, trainers, shoes",
                        ],
                    }
                },
                "analyzer": {
                    "catalog": {
                        "tokenizer": "standard",
                        "filter": ["lowercase", "controlled_synonyms"],
                    }
                },
            },
        },
        "mappings": {"dynamic": "strict", "properties": properties},
    }


class Elastic:
    def __init__(self, url=None):
        self.url = (
            url or os.getenv("ELASTICSEARCH_URL", "http://localhost:9200")
        ).rstrip("/")

    def request(self, method, path, body=None, ndjson=False):
        data = (
            body.encode()
            if isinstance(body, str)
            else json.dumps(body).encode()
            if body is not None
            else None
        )
        headers = {
            "Content-Type": "application/x-ndjson" if ndjson else "application/json"
        }
        password = os.getenv("ELASTICSEARCH_PASSWORD")
        if password:
            username = os.getenv("ELASTICSEARCH_USERNAME", "elastic")
            credentials = base64.b64encode(f"{username}:{password}".encode()).decode()
            headers["Authorization"] = "Basic " + credentials
        req = urllib.request.Request(
            self.url + path,
            data=data,
            method=method,
            headers=headers,
        )
        for attempt in range(4):
            try:
                with urllib.request.urlopen(
                    req, timeout=int(os.getenv("REQUEST_TIMEOUT_SECONDS", "15"))
                ) as r:
                    return json.load(r)
            except urllib.error.HTTPError as e:
                if e.code not in (429, 502, 503, 504) or attempt == 3:
                    raise
            except (urllib.error.URLError, TimeoutError):
                if attempt == 3:
                    raise
            time.sleep(0.25 * 2**attempt)

    def bulk(self, index, rows):
        pending = list(rows)
        for attempt in range(4):
            body = "".join(
                json.dumps({"index": {"_index": index, "_id": p["id"]}})
                + "\n"
                + json.dumps(p)
                + "\n"
                for p in pending
            )
            result = self.request("POST", "/_bulk", body, True)
            retry = []
            failures = []
            for p, item in zip(pending, result["items"], strict=True):
                status = item["index"]["status"]
                if status in (429, 502, 503, 504):
                    retry.append(p)
                elif status >= 300:
                    failures.append(
                        {
                            "id": p["id"],
                            "error": item["index"].get("error"),
                            "status": status,
                        }
                    )
            if failures:
                raise ValueError(json.dumps(failures))
            if not retry:
                return
            pending = retry
            time.sleep(0.25 * 2**attempt)
        raise ValueError(
            json.dumps(
                [{"id": p["id"], "error": "bulk retries exhausted"} for p in pending]
            )
        )


def ingest(
    path, elastic=None, *, catalog_alias=None, suggest_alias=None, before_publish=None
):
    es = elastic or Elastic()
    path = Path(path)
    started = time.monotonic()
    report_path = path.parent / "status.json"
    version = str(time.time_ns()) + "-" + uuid.uuid4().hex[:6]
    catalog = "products-" + version
    suggestions = "suggestions-" + version
    catalog_alias = catalog_alias or os.getenv("CATALOG_INDEX", "products-read")
    suggest_alias = suggest_alias or os.getenv("SUGGEST_INDEX", "suggestions-read")
    db = None
    report = {
        "status": "running",
        "catalogIndex": catalog,
        "suggestionIndex": suggestions,
        "failures": [],
    }
    report_path.write_text(json.dumps(report, indent=2))
    try:
        # Complete validation before mutating Elasticsearch. SQLite keeps deduplication off heap at scale.
        import sqlite3

        db = sqlite3.connect(
            ":memory:"
            if os.getenv("TEST_MEMORY_DEDUP")
            else str(path.parent / "dedup.sqlite")
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS seen (retailer TEXT, source_id TEXT, id TEXT UNIQUE, PRIMARY KEY(retailer,source_id))"
        )
        db.execute("DELETE FROM seen")
        count = 0
        digest = hashlib.sha256()
        distribution = {}
        with path.open("rb") as f:
            for line_no, line in enumerate(f, 1):
                try:
                    p = validate(json.loads(line))
                    if p["sourceType"] == "authorized":
                        expected = f"live-{p['retailer']}-"
                        if (
                            catalog_alias != expected + "products-read"
                            or suggest_alias != expected + "suggestions-read"
                            or before_publish is None
                        ):
                            raise ValueError(
                                "authorized records require isolated import-authorized workflow"
                            )
                    elif catalog_alias.startswith("live-") or suggest_alias.startswith(
                        "live-"
                    ):
                        raise ValueError("synthetic data cannot enter a live alias")
                    db.execute(
                        "INSERT INTO seen VALUES (?,?,?)",
                        (p["retailer"], p["sourceProductId"], p["id"]),
                    )
                except Exception as e:
                    raise ValueError(f"line {line_no}: {e}") from e
                count += 1
                digest.update(line)
                distribution[p["retailer"]] = distribution.get(p["retailer"], 0) + 1
        db.close()
        manifest = json.loads(path.with_suffix(".manifest.json").read_text())
        if (
            count != manifest["count"]
            or digest.hexdigest() != manifest["sha256"]
            or distribution != manifest["retailers"]
        ):
            raise ValueError("manifest count/checksum/distribution mismatch")
        es.request("PUT", "/" + catalog, mapping())
        es.request("PUT", "/" + suggestions, mapping(True))
        batch_size = int(os.getenv("BULK_BATCH_SIZE", "1000"))
        if not 1 <= batch_size <= 10000:
            raise ValueError("batch size must be 1..10000")
        batch = []
        suggestion_rows = {}
        with path.open() as f:
            for line in f:
                p = json.loads(line)
                batch.append(p)
                phrase = p["name"].split(" — ")[0]
                sid = p["retailer"] + ":" + phrase
                if sid not in suggestion_rows:
                    suggestion_rows[sid] = {
                        k: p[k]
                        for k in (
                            "retailer",
                            "category",
                            "department",
                            "tags",
                            "interests",
                            "styles",
                            "brand",
                            "color",
                        )
                    }
                    suggestion_rows[sid].update(
                        id=sid,
                        phrase=phrase,
                        normalizedPhrase=phrase.lower(),
                        popularity=0,
                    )
                # Deterministic synthetic query-frequency prior plus observed catalog popularity.
                if p["sourceType"] == "synthetic":
                    suggestion_rows[sid]["popularity"] += 1 + p["popularity"] / 1000
                if len(batch) >= batch_size:
                    es.bulk(catalog, batch)
                    batch = []
        if batch:
            es.bulk(catalog, batch)
        es.bulk(suggestions, list(suggestion_rows.values()))
        es.request("POST", "/" + catalog + "," + suggestions + "/_refresh")
        actual = es.request("GET", "/" + catalog + "/_count")["count"]
        if actual != count:
            raise ValueError(f"expected {count} indexed records, found {actual}")
        if es.request("GET", "/" + suggestions + "/_count")["count"] != len(
            suggestion_rows
        ):
            raise ValueError("suggestion count mismatch")
        if before_publish:
            before_publish()
        # Both aliases move in one cluster-state operation. Existing PITs retain their old snapshot.
        es.request(
            "POST",
            "/_aliases",
            {
                "actions": [
                    {
                        "remove": {
                            "index": "*",
                            "alias": catalog_alias,
                            "must_exist": False,
                        }
                    },
                    {
                        "remove": {
                            "index": "*",
                            "alias": suggest_alias,
                            "must_exist": False,
                        }
                    },
                    {"add": {"index": catalog, "alias": catalog_alias}},
                    {"add": {"index": suggestions, "alias": suggest_alias}},
                ]
            },
        )
        report.update(
            status="complete",
            count=count,
            retailers=distribution,
            elapsedSeconds=time.monotonic() - started,
        )
        report["documentsPerSecond"] = count / report["elapsedSeconds"]
    except Exception as e:
        report.update(
            status="failed",
            failures=[str(e)],
            elapsedSeconds=time.monotonic() - started,
        )
        raise
    finally:
        if db is not None:
            db.close()
        report_path.write_text(json.dumps(report, indent=2) + "\n")
    return report
