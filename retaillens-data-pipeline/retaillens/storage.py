"""Canonical authorized catalog snapshots, independent of demo profiles."""

import os
from contextlib import contextmanager


def connect():
    import psycopg

    url = os.getenv("DATABASE_URL")
    if not url:
        raise ValueError("DATABASE_URL is required for authorized imports")
    return psycopg.connect(url, connect_timeout=15)


@contextmanager
def retailer_lock(retailer):
    # A session lock spans the PostgreSQL commit and ES projection publication.
    with connect() as connection:
        connection.execute("SET lock_timeout = '15s'")
        connection.execute(
            "SELECT pg_advisory_lock(hashtext(%s))", ("retaillens-live-" + retailer,)
        )
        connection.commit()
        try:
            yield connection
        finally:
            connection.rollback()
            connection.execute(
                "SELECT pg_advisory_unlock(hashtext(%s))",
                ("retaillens-live-" + retailer,),
            )


def replace_snapshot(connection, rows, policy):
    from psycopg.types.json import Jsonb

    # Upsert and remove missing records for this retailer in one transaction.
    # Other retailers and profiles remain untouched.
    with connection.transaction():
        connection.execute("""
            CREATE TABLE IF NOT EXISTS authorized_catalog (
                retailer TEXT NOT NULL,
                source_product_id TEXT NOT NULL,
                product JSONB NOT NULL,
                provenance JSONB NOT NULL,
                checked_at TIMESTAMPTZ NOT NULL,
                expires_at TIMESTAMPTZ NOT NULL,
                PRIMARY KEY (retailer, source_product_id)
            )
        """)
        current = connection.execute(
            "SELECT max(checked_at) FROM authorized_catalog WHERE retailer=%s",
            (policy["retailer"],),
        ).fetchone()[0]
        from .authorized import timestamp

        if current is not None and timestamp(policy["checkedAt"]) < current:
            raise ValueError("refusing to replace a newer retailer snapshot")
        with connection.cursor() as cursor:
            cursor.executemany(
                """
                INSERT INTO authorized_catalog VALUES (%s,%s,%s,%s,%s,%s)
                ON CONFLICT (retailer, source_product_id) DO UPDATE SET
                    product=EXCLUDED.product, provenance=EXCLUDED.provenance,
                    checked_at=EXCLUDED.checked_at, expires_at=EXCLUDED.expires_at
            """,
                [
                    (
                        p["retailer"],
                        p["sourceProductId"],
                        Jsonb(p),
                        Jsonb(policy),
                        policy["checkedAt"],
                        policy["expiresAt"],
                    )
                    for p in rows
                ],
            )
        connection.execute(
            "DELETE FROM authorized_catalog WHERE retailer=%s AND NOT (source_product_id = ANY(%s))",
            (policy["retailer"], [p["sourceProductId"] for p in rows]),
        )


def replace_synthetic_snapshot(connection, path, snapshot_id, expected_count):
    """Replace only the separate synthetic canonical table after ES validation."""
    import json
    from psycopg.types.json import Jsonb

    with connection.transaction():
        connection.execute("""
            CREATE TABLE IF NOT EXISTS synthetic_catalog (
                retailer TEXT NOT NULL,
                source_product_id TEXT NOT NULL,
                schema_version INTEGER NOT NULL,
                product JSONB NOT NULL,
                snapshot_id TEXT NOT NULL,
                PRIMARY KEY (retailer, source_product_id)
            )
        """)
        sql = """
            INSERT INTO synthetic_catalog VALUES (%s,%s,%s,%s,%s)
            ON CONFLICT (retailer, source_product_id) DO UPDATE SET
                schema_version=EXCLUDED.schema_version, product=EXCLUDED.product,
                snapshot_id=EXCLUDED.snapshot_id
        """
        with connection.cursor() as cursor, open(path) as source:
            batch = []
            for line in source:
                p = json.loads(line)
                if p["sourceType"] != "synthetic" or p.get("schemaVersion") != 2:
                    raise ValueError(
                        "synthetic snapshot requires schema-v2 synthetic records"
                    )
                batch.append(
                    (p["retailer"], p["sourceProductId"], 2, Jsonb(p), snapshot_id)
                )
                if len(batch) == 1000:
                    cursor.executemany(sql, batch)
                    batch = []
            if batch:
                cursor.executemany(sql, batch)
        actual = connection.execute(
            "SELECT count(*) FROM synthetic_catalog WHERE snapshot_id=%s",
            (snapshot_id,),
        ).fetchone()[0]
        if actual != expected_count:
            raise ValueError("synthetic canonical count mismatch")
        connection.execute(
            "DELETE FROM synthetic_catalog WHERE snapshot_id<>%s", (snapshot_id,)
        )
