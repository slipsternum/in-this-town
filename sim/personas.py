"""Load, clean and sample dataset personas."""

import re

import numpy as np
import polars as pl

STRATA = ("region", "band5", "sex")


def load_clean(path: str) -> pl.DataFrame:
    """Load the baked sample and drop rows the EDA flags as implausible or label-conflicted."""
    df = pl.read_parquet(path)
    return df.filter(~pl.col("implausible") & ~pl.col("label_text_conflict"))


def _largest_remainder(shares: np.ndarray, n: int) -> np.ndarray:
    raw = shares * n
    base = np.floor(raw).astype(int)
    short = n - base.sum()
    order = np.argsort(-(raw - base), kind="stable")
    base[order[:short]] += 1
    return base


AREA_STRATA = ("band5", "sex")


def quota_sample(df: pl.DataFrame, n: int, seed: int, strata: tuple[str, ...] = STRATA) -> pl.DataFrame:
    """Proportional quota sample over region x age band x sex (or the given strata).

    Each cell gets its population share of n (largest remainder), members are drawn at random
    inside a cell, and the result is ordered so that any prefix keeps the proportions.
    """
    rng = np.random.default_rng(seed)
    cells = df.group_by(list(strata)).agg(pl.col("uuid").sort().alias("ids")).sort(list(strata))
    sizes = np.array([len(x) for x in cells["ids"]])
    quota = np.minimum(_largest_remainder(sizes / sizes.sum(), n), sizes)
    picked = []
    for ids, q in zip(cells["ids"], quota):
        if q == 0:
            continue
        chosen = list(rng.permutation(ids)[:q])
        offset = rng.random()
        for j, uid in enumerate(chosen):
            picked.append((uid, (j + offset) / q))
    picked.sort(key=lambda t: t[1])
    order = {uid: i for i, (uid, _) in enumerate(picked)}
    out = df.filter(pl.col("uuid").is_in(list(order))).with_columns(
        pl.col("uuid").replace_strict(order).alias("rank")
    )
    return out.sort("rank")


_PREFIX = re.compile(r"^(At \d+,\s+)?")
_NAME_TOKEN = re.compile(
    r"\s*(?:“[^”]+”|\"[^\"]+\"|\([^)]*\)|([A-Z][\w'\-]*\.?)|(?:bin|binte|bte|bt|s/o|d/o|a/l|a/p|abd)\b)"
)
_ALIAS = re.compile(r"^,\s*(?:\w+\s+)?(?:known as|called)\s+([A-Z][\w'\-]*),")


def strip_name(text: str) -> str:
    """Replace the person's name (full name, nickname and later mentions) with "this person"."""
    text = text.replace("‑", "-").replace("’", "'").replace("‐", "-")
    start = _PREFIX.match(text).end()
    pos, tokens = start, []
    while len(tokens) < 8:
        m = _NAME_TOKEN.match(text, pos)
        if not m:
            break
        tokens.append(m.group(0))
        pos = m.end()
    if not tokens:
        return text
    alias = _ALIAS.match(text[pos:])
    if alias:
        tokens.append(alias.group(1))
        pos += alias.end() - 1
    words = {w for t in tokens for w in re.findall(r"[A-Za-z][\w'\-]{2,}", t)}
    words -= {"bin", "binte", "bte", "abd"}
    sub = "This person" if start == 0 else "this person"
    rest = text[pos:]
    for w in sorted(words, key=len, reverse=True):
        rest = re.sub(rf"\b{re.escape(w)}'s\b", "this person's", rest)
        rest = re.sub(rf"\b{re.escape(w)}\b", "this person", rest)
    return text[:start] + sub + rest
