"""Build the seeded resident set used across experiments."""

from pathlib import Path

from .attributes import draw_attributes, load_dwelling_mix
from .personas import load_clean, quota_sample

ROOT = Path(__file__).resolve().parents[1]
SAMPLE = ROOT / "data/nemotron-sg/sample_2000.parquet"
CENSUS = ROOT / "research/dataset/outputs/census2020_area_dwelling.json"
SEED_SAMPLE = 20261205
SEED_ATTR = 777


def build_residents(n: int = 150, n_core: int = 40) -> list[dict]:
    df = load_clean(str(SAMPLE))
    sample = quota_sample(df, n, SEED_SAMPLE)
    mix = load_dwelling_mix(str(CENSUS))
    out = []
    for i, r in enumerate(sample.iter_rows(named=True)):
        out.append({"rank": i, "core": i < n_core, "row": r, "attrs": draw_attributes(r, mix, SEED_ATTR)})
    return out
