"""Check that the Firestore persona store draws the same residents, in the same order, as the parquet.

    uv run python -m sim.check_firestore_draw [--n 150] [--seed 20261205] [--areas Punggol Sengkang]

Exits non-zero when the resident ids or their persona rows differ."""

import argparse
import sys

from app.core.settings import Settings
from app.crowd import sample_crowd


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=150)
    ap.add_argument("--seed", type=int, default=20261205)
    ap.add_argument("--areas", nargs="*", default=None)
    args = ap.parse_args()
    files = sample_crowd(Settings(store_backend="files"), args.n, args.seed, None, args.areas or None)
    store = sample_crowd(Settings(store_backend="firestore"), args.n, args.seed, None, args.areas or None)
    same_ids = [c["id"] for c in files] == [c["id"] for c in store]
    # The parquet draw carries the sampler's own `rank` column; the persona fields are what must match.
    same_rows = all({k: v for k, v in a["row"].items() if k != "rank"} == b["row"] and a["attrs"] == b["attrs"] for a, b in zip(files, store))
    print(f"n={args.n} seed={args.seed} areas={args.areas or 'national'}: files {len(files)}, firestore {len(store)}, same ids in order: {same_ids}, same rows: {same_rows}")
    return 0 if same_ids and same_rows and len(files) == len(store) else 1


if __name__ == "__main__":
    sys.exit(main())
