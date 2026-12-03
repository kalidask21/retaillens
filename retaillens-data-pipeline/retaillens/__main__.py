import argparse
import json
import os
from pathlib import Path
from .catalog import generate
from .indexing import ingest
from .adapters import ADAPTERS, AdapterUnavailable


def main():
    parser = argparse.ArgumentParser(
        description="RetailLens synthetic catalog pipeline"
    )
    sub = parser.add_subparsers(dest="command", required=True)
    for name in ("generate", "refresh"):
        p = sub.add_parser(name)
        p.add_argument(
            "--count", type=int, default=int(os.getenv("DATASET_SIZE", "10000"))
        )
        p.add_argument("--seed", type=int, default=int(os.getenv("DATASET_SEED", "42")))
        if name == "refresh":
            p.add_argument(
                "--source",
                choices=["synthetic", *ADAPTERS],
                default=os.getenv("SOURCE_MODE", "synthetic"),
            )
    sub.add_parser("ingest")
    sub.add_parser("status")
    args = parser.parse_args()
    path = Path(os.getenv("DATA_DIR", "data")) / "products.ndjson"
    try:
        if args.command == "status":
            print((path.parent / "status.json").read_text())
            return
        if args.command == "refresh" and args.source != "synthetic":
            try:
                ADAPTERS[args.source].fetch()
            except AdapterUnavailable as e:
                print(str(e) + "; continuing with synthetic refresh")
        if args.command in ("generate", "refresh"):
            print(json.dumps(generate(path, args.count, args.seed), indent=2))
        if args.command in ("ingest", "refresh"):
            print(json.dumps(ingest(path), indent=2))
    except Exception as e:
        parser.exit(1, f"Pipeline failed: {e}\n")


if __name__ == "__main__":
    main()
