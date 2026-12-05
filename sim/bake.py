"""Bake the cleaned persona sample shipped in the container image.

Usage (repo root):
    uv run python -m sim.bake [--n 12000] [--seed 20261205] [--flags PATH] [--data PATH]

Reads the full dataset from data/nemotron-sg/data, drops rows the EDA rules flag as implausible
or label-conflicted, draws a proportional sample over region x age band x sex, and writes only the
columns the cards need to sim/data/personas_clean_sample.parquet.
"""

import argparse
from pathlib import Path

import numpy as np
import polars as pl

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/nemotron-sg/data"
FLAGS = ROOT / "research/dataset/outputs/implausible_flags.parquet"
OUT = ROOT / "sim/data/personas_clean_sample.parquet"

AREA_REGION = {
    "Central": ["Bishan", "Bukit Merah", "Bukit Timah", "Downtown Core", "Geylang", "Kallang", "Marina East", "Marina South",
                "Marine Parade", "Museum", "Newton", "Novena", "Orchard", "Outram", "Queenstown", "River Valley", "Rochor",
                "Singapore River", "Southern Islands", "Straits View", "Tanglin", "Toa Payoh"],
    "East": ["Bedok", "Changi", "Changi Bay", "Paya Lebar", "Pasir Ris", "Tampines"],
    "North": ["Central Water Catchment", "Lim Chu Kang", "Mandai", "Sembawang", "Simpang", "Sungei Kadut", "Woodlands", "Yishun"],
    "North-East": ["Ang Mo Kio", "Hougang", "North-Eastern Islands", "Punggol", "Seletar", "Sengkang", "Serangoon"],
    "West": ["Boon Lay", "Bukit Batok", "Bukit Panjang", "Choa Chu Kang", "Clementi", "Jurong East", "Jurong West", "Pioneer",
             "Tengah", "Tuas", "Western Islands", "Western Water Catchment"],
}
AREA_TO_REGION = {a: r for r, areas in AREA_REGION.items() for a in areas}

COLUMNS = ["uuid", "age", "sex", "marital_status", "education_level", "occupation", "planning_area", "region", "band5", "persona"]
UNEMPLOYED_OR_HOMEMAKER = ["Unemployed", "Homemaker"]


def clean_pool(flags_path: Path, data: Path = DATA) -> pl.DataFrame:
    cols = ["uuid", "age", "sex", "marital_status", "education_level", "occupation", "planning_area", "persona", "professional_persona"]
    df = pl.read_parquet(str(data / "train-*.parquet"), columns=cols)
    flags = pl.read_parquet(flags_path)
    df = df.join(flags, on="uuid", how="left", maintain_order="left")
    conflict = pl.col("occupation").is_in(UNEMPLOYED_OR_HOMEMAKER) & pl.col("professional_persona").str.to_lowercase().str.contains(r"\bretire")
    df = df.filter(~pl.col("implausible").fill_null(False) & ~conflict)
    return df.with_columns(
        pl.col("age").cut([29, 44, 59, 74], labels=["18-29", "30-44", "45-59", "60-74", "75+"]).cast(pl.Utf8).alias("band5"),
        pl.col("planning_area").replace_strict(AREA_TO_REGION).alias("region"),
    )


def systematic_sample(pool: pl.DataFrame, n: int, seed: int) -> pl.DataFrame:
    """Equal-probability systematic draw from a pool sorted by region, age band, sex, occupation and education.

    Sorting first keeps every stratum at its population share without boosting anyone.
    """
    rng = np.random.default_rng(seed)
    shuffled = pool.with_columns(pl.Series("_r", rng.random(pool.height))).sort(
        ["region", "band5", "sex", "occupation", "education_level", "_r"]
    )
    step = pool.height / n
    idx = np.floor(rng.random() * step + step * np.arange(n)).astype(int)
    return shuffled[idx.tolist()].drop("_r")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=12000)
    ap.add_argument("--seed", type=int, default=20261205)
    ap.add_argument("--flags", type=Path, default=FLAGS)
    ap.add_argument("--data", type=Path, default=DATA, help="folder holding the dataset's train-*.parquet files")
    args = ap.parse_args()
    pool = clean_pool(args.flags, args.data)
    sample = systematic_sample(pool, args.n, args.seed).select(COLUMNS)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    sample.write_parquet(OUT, compression="zstd", compression_level=9)
    print(f"clean pool {pool.height}, wrote {sample.height} rows to {OUT} ({OUT.stat().st_size / 1e6:.2f} MB)")
    for col in ("region", "band5", "sex"):
        frame = pool[col].value_counts().sort(col).with_columns((pl.col("count") / pool.height * 100).round(1).alias("frame_pct"))
        samp = sample[col].value_counts().sort(col).with_columns((pl.col("count") / sample.height * 100).round(1).alias("sample_pct"))
        print(frame.join(samp, on=col, suffix="_s").select(col, "frame_pct", "sample_pct"))


if __name__ == "__main__":
    main()
