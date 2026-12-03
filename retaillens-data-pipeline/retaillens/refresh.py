"""Authorized snapshot orchestration; PostgreSQL is canonical, ES is a projection."""

import json
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from .authorized import prepare_feed, timestamp
from .indexing import ingest
from .storage import retailer_lock, replace_snapshot


def import_authorized(feed, permission, directory, elastic=None):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    report_path = directory / "authorized-status.json"
    report = {"status": "validating", "canonicalCommitted": False, "failures": []}
    try:
        # Provider content stays in a temporary workspace, not the synthetic dataset.
        with tempfile.TemporaryDirectory(dir=directory) as workspace:
            path = Path(workspace) / "products.ndjson"
            rows, policy = prepare_feed(feed, permission, path)
            retailer = policy["retailer"]
            report.update(retailer=retailer, count=len(rows))
            with retailer_lock(retailer) as connection:

                def persist():
                    if datetime.now(timezone.utc) >= timestamp(policy["expiresAt"]):
                        raise ValueError("feed expired before publication")
                    replace_snapshot(connection, rows, policy)
                    report["canonicalCommitted"] = True
                    report["status"] = "projection_pending"
                    report_path.write_text(json.dumps(report, indent=2))

                indexed = ingest(
                    path,
                    elastic,
                    catalog_alias=f"live-{retailer}-products-read",
                    suggest_alias=f"live-{retailer}-suggestions-read",
                    before_publish=persist,
                )
                report.update(indexed)
                report.update(canonicalCommitted=True, status="complete")
    except Exception as error:
        report["status"] = (
            "projection_pending" if report["canonicalCommitted"] else "failed"
        )
        report["failures"] = [str(error)]
        raise
    finally:
        report_path.write_text(json.dumps(report, indent=2) + "\n")
    return report
