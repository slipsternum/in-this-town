"""Baked personas in Firestore: one document per persona in `personas`, plus one strata index document.

The sampler needs the stratification columns of every row; reading them from one compressed index document
costs a single read per process instead of 12,000, and the full documents are fetched only for the residents drawn."""

from functools import lru_cache
from typing import Optional

import polars as pl

from app.core.firestore import pack, unpack

COLLECTION = "personas"
INDEX = ("persona_index", "strata")
INDEX_COLUMNS = ["uuid", "planning_area", "region", "band5", "sex"]


@lru_cache(maxsize=2)
def sync_client(project: Optional[str], database: str):
    from google.cloud import firestore

    return firestore.Client(project=project, database=database)


def index_blob(df: pl.DataFrame) -> bytes:
    return pack({c: df[c].to_list() for c in INDEX_COLUMNS})


@lru_cache(maxsize=2)
def strata_index(project: Optional[str], database: str) -> pl.DataFrame:
    """The stratification columns of every persona, read once and kept in memory."""
    snap = sync_client(project, database).collection(INDEX[0]).document(INDEX[1]).get()
    if not snap.exists:
        raise RuntimeError("the persona index is missing; run `uv run python -m sim.load_firestore`")
    return pl.DataFrame(unpack(snap.get("z")))


def fetch(project: Optional[str], database: str, uuids: list[str]) -> list[dict]:
    """Full persona rows for the given ids, in the given order."""
    db = sync_client(project, database)
    col = db.collection(COLLECTION)
    by_id = {s.id: s.to_dict() for s in db.get_all([col.document(u) for u in uuids]) if s.exists}
    missing = [u for u in uuids if u not in by_id]
    if missing:
        raise ValueError(f"{len(missing)} residents are not in the persona collection")
    return [by_id[u] for u in uuids]
