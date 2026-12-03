"""Run documented generation/indexing commands and collect their real reports."""

import argparse
import json
import subprocess
import time
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("--count", type=int, required=True)
parser.add_argument("--label", required=True)
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]


def run(*command):
    result = subprocess.run(
        command, cwd=root, text=True, capture_output=True, check=True
    )
    return result.stdout


start = time.perf_counter()
print(f"Generating {args.count} records", flush=True)
manifest = json.loads(
    run(
        "docker",
        "compose",
        "run",
        "--rm",
        "data-pipeline",
        "generate",
        "--count",
        str(args.count),
        "--seed",
        "42",
    )
)
generation = time.perf_counter() - start
print(f"Generation complete in {generation:.2f}s; indexing", flush=True)
report = json.loads(run("docker", "compose", "run", "--rm", "data-pipeline", "ingest"))
output = root / "docs/benchmarks" / f"{args.label}-ingest.json"
output.parent.mkdir(parents=True, exist_ok=True)
output.write_text(
    json.dumps(
        {"manifest": manifest, "generationSeconds": generation, "ingest": report},
        indent=2,
    )
    + "\n"
)
print(
    json.dumps(
        {"output": str(output), "generationSeconds": generation, "ingest": report},
        indent=2,
    ),
    flush=True,
)
