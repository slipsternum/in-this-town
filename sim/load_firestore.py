"""One-off loader: write the baked personas to Firestore.

    uv run python -m sim.load_firestore [--path sim/data/personas_clean_sample.parquet]

Writes one document per persona to `personas` (id = persona uuid, fields as in the parquet) in batches of 500,
then the strata index document the sampler reads. Rerunning overwrites the same documents."""

import argparse
import time

import polars as pl

from app.core.settings import Settings

from .persona_store import COLLECTION, INDEX, index_blob, sync_client

BATCH = 500


def main() -> None:
    settings = Settings()
    ap = argparse.ArgumentParser()
    ap.add_argument("--path", default=str(settings.persona_sample_path))
    args = ap.parse_args()
    df = pl.read_parquet(args.path)
    db = sync_client(settings.firestore_project or None, settings.firestore_database)
    col = db.collection(COLLECTION)
    t0 = time.perf_counter()
    rows = list(df.iter_rows(named=True))
    for i in range(0, len(rows), BATCH):
        batch = db.batch()
        for r in rows[i : i + BATCH]:
            batch.set(col.document(r["uuid"]), r)
        batch.commit()
    blob = index_blob(df)
    db.collection(INDEX[0]).document(INDEX[1]).set({"z": blob, "rows": df.height})
    print(f"wrote {len(rows)} personas and a {len(blob)}-byte strata index in {time.perf_counter() - t0:.1f}s")


if __name__ == "__main__":
    main()
