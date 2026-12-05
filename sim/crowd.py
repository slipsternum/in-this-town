"""Seeded crowd of residents drawn from the baked persona sample."""

import hashlib
from functools import lru_cache
from pathlib import Path
from typing import Optional

import numpy as np
import polars as pl

from .attributes import age_band, draw_attributes, load_dwelling_mix
from .personas import AREA_STRATA, quota_sample


@lru_cache(maxsize=2)
def pool(path: Path) -> pl.DataFrame:
    return pl.read_parquet(path)


@lru_cache(maxsize=2)
def dwelling_mix(path: Path) -> dict:
    return load_dwelling_mix(str(path))


def resident_id(uuid: str) -> str:
    return f"r_{uuid[:10]}"


def _attach(rows: list[dict], seed: int, census: Path) -> list[dict]:
    mix = dwelling_mix(census)
    return [{"row": r, "attrs": draw_attributes(r, mix, seed), "id": resident_id(r["uuid"]), "band": age_band(r["age"])} for r in rows]


def planning_areas(personas: Path) -> list[str]:
    return sorted(pool(personas)["planning_area"].unique().to_list())


def area_count(personas: Path, areas: list[str]) -> int:
    return pool(personas).filter(pl.col("planning_area").is_in(areas)).height


def build_crowd(personas: Path, census: Path, n: int, seed: int, areas: Optional[list[str]] = None) -> list[dict]:
    """Proportional quota sample over region x age band x sex (age band x sex within the given planning areas).

    The same (n, seed, areas) gives the same residents in the same order."""
    df = pool(personas)
    if areas:
        sample = quota_sample(df.filter(pl.col("planning_area").is_in(areas)), n, seed, AREA_STRATA)
    else:
        sample = quota_sample(df, n, seed)
    return _attach(list(sample.iter_rows(named=True)), seed, census)


def stake_draw(uuid: str, stake_id: str, seed: int) -> float:
    """A uniform draw in [0, 1) fixed by the resident, the stake id and the seed; a stake is true when the draw is below its share."""
    key = int(hashlib.sha256(stake_id.encode()).hexdigest()[:8], 16)
    return float(np.random.default_rng([seed, int(uuid[:8], 16), key]).random())


def crowd_from_uuids(personas: Path, census: Path, uuids: list[str], seed: int) -> list[dict]:
    """Rebuild the exact residents of an earlier run, in the same order."""
    by_id = {r["uuid"]: r for r in pool(personas).filter(pl.col("uuid").is_in(uuids)).iter_rows(named=True)}
    missing = [u for u in uuids if u not in by_id]
    if missing:
        raise ValueError(f"{len(missing)} residents of the previous run are not in the persona sample")
    return _attach([by_id[u] for u in uuids], seed, census)
