"""Publish offline mock-derived synthetic data; no provider access or live aliases."""

import json
import uuid
from pathlib import Path

from .indexing import ingest
from .mock_retailers import generate_mock_catalog
from .storage import retailer_lock, replace_synthetic_snapshot


def refresh_mocks(directory, count, seed, elastic=None):
    directory = Path(directory) / "mock-retailers"
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / "products.ndjson"
    status_path = directory / "status.json"
    report = {
        "status": "running",
        "sourceMode": "mock-retailers",
        "schemaVersion": 2,
        "canonicalCommitted": False,
        "failures": [],
    }
    try:
        with retailer_lock("synthetic-snapshot") as connection:
            manifest = generate_mock_catalog(path, count, seed)
            report.update(manifest)

            def persist():
                replace_synthetic_snapshot(connection, path, uuid.uuid4().hex, count)
                report.update(canonicalCommitted=True, status="projection_pending")
                status_path.write_text(json.dumps(report, indent=2))

            indexed = ingest(
                path,
                elastic,
                catalog_alias="products-read",
                suggest_alias="suggestions-read",
                before_publish=persist,
            )
            report.update(indexed)
            report.update(canonicalCommitted=True, status="complete")
    except Exception as error:
        report.update(
            status="projection_pending" if report["canonicalCommitted"] else "failed",
            failures=[str(error)],
        )
        raise
    finally:
        status_path.write_text(json.dumps(report, indent=2) + "\n")
    return report
