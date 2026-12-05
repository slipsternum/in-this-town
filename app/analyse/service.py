"""Analyse: stance shares with bootstrap intervals, confusion, reason themes and breakdowns. No model call is needed.

Reason themes group main_reason by normalised-text similarity (or embeddings when an embedding function is given); see themes.py.
Breakdowns cover age band, region and the drawn circumstances only, never ethnicity or sex.
"""

from collections import Counter
from typing import Awaitable, Callable, Optional

import numpy as np

from app.core.runlog import (
    Analysis,
    Breakdown,
    BreakdownGroup,
    Confusion,
    PhraseCount,
    ResidentEntry,
    Share,
    StanceShares,
    Theme,
)

from .themes import OTHER_LABEL, group_reasons

STANCES = ("support", "neutral", "oppose")
SMALL_GROUP = 8
N_BOOT = 2000

Embedder = Callable[[list[str]], Awaitable[np.ndarray]]


def _ci(hits: np.ndarray, rng: np.random.Generator) -> tuple[float, float]:
    n = len(hits)
    idx = rng.integers(0, n, (N_BOOT, n))
    means = hits[idx].mean(axis=1)
    lo, hi = np.percentile(means, [2.5, 97.5])
    return float(lo), float(hi)


def stance_shares(done: list[ResidentEntry], seed: int) -> StanceShares:
    rng = np.random.default_rng(seed)
    n = len(done)
    shares = {}
    half = 0.0
    for s in STANCES:
        hits = np.array([e.stance == s for e in done], dtype=float)
        lo, hi = _ci(hits, rng) if n else (0.0, 0.0)
        shares[s] = Share(count=int(hits.sum()), share=float(hits.mean()) if n else 0.0, ci_low=lo, ci_high=hi)
        half = max(half, (hi - lo) / 2 * 100)
    return StanceShares(n=n, noise_band_points=round(half, 1), **shares)


def confusion(done: list[ResidentEntry], seed: int) -> Confusion:
    from sklearn.feature_extraction.text import CountVectorizer

    n = len(done)
    texts = [e.confused_by for e in done if e.confused_by]
    hits = np.array([bool(e.confused_by) for e in done], dtype=float)
    lo, hi = _ci(hits, np.random.default_rng(seed + 1)) if n else (0.0, 0.0)
    phrases: list[PhraseCount] = []
    if len(texts) >= 2:
        try:
            vec = CountVectorizer(ngram_range=(1, 3), stop_words="english", binary=True, min_df=2)
            counts = np.asarray(vec.fit_transform(texts).sum(axis=0)).ravel()
            ranked = sorted(zip(vec.get_feature_names_out(), counts), key=lambda t: (-t[1], -len(t[0])))
            for ph, c in ranked:
                if any(ph in kept.phrase and c <= kept.count for kept in phrases):
                    continue
                phrases.append(PhraseCount(phrase=ph, count=int(c)))
                if len(phrases) == 8:
                    break
        except ValueError:
            pass
    examples = [t for t, _ in Counter(texts).most_common(5)]
    return Confusion(count=len(texts), rate=float(hits.mean()) if n else 0.0, ci_low=lo, ci_high=hi, phrases=phrases, examples=examples)


async def themes(done: list[ResidentEntry], embedder: Optional[Embedder]) -> list[Theme]:
    """Reason themes, largest first; assigns `theme_id` on the entries. Grouped within each stance; see `themes.group_reasons`."""
    n = len(done)
    if n == 0:
        return []
    reasons = [e.main_reason or "" for e in done]
    vectors = np.asarray(await embedder(reasons)) if embedder else None
    out = []
    for rank, g in enumerate(group_reasons(reasons, vectors, [e.stance or "" for e in done]), start=1):
        tid = f"t{rank}"
        for m in g.members:
            done[m].theme_id = tid
        pick = next((m for m in g.closest_first if len(done[m].reaction or "") <= 220), g.closest_first[0])
        out.append(
            Theme(
                id=tid,
                label=OTHER_LABEL if g.other else done[g.closest_first[0]].main_reason or "",
                keywords=g.keywords,
                count=len(g.members),
                share=len(g.members) / n,
                stance_counts={s: sum(done[m].stance == s for m in g.members) for s in STANCES},
                quote=done[pick].reaction or "",
                quote_resident_id=done[pick].id,
            )
        )
    return out


def _caring(e: ResidentEntry) -> str:
    c = e.circumstances
    return "children and an elderly relative" if c.cares_children and c.cares_elder else "children" if c.cares_children else "an elderly relative" if c.cares_elder else "none"


DIMENSIONS = {
    "age_band": lambda e: e.age_band,
    "region": lambda e: e.region,
    "household": lambda e: e.circumstances.household,
    "housing": lambda e: e.circumstances.housing,
    "income": lambda e: e.circumstances.income,
    "commute": lambda e: e.circumstances.commute,
    "caring_responsibilities": _caring,
}


def breakdowns(done: list[ResidentEntry], stake_ids: Optional[list[str]] = None) -> list[Breakdown]:
    dimensions = {**DIMENSIONS, **{f"stake:{sid}": (lambda e, sid=sid: "true" if e.stakes.get(sid) else "false") for sid in stake_ids or []}}
    out = []
    for dim, key in dimensions.items():
        groups: dict[str, list[ResidentEntry]] = {}
        for e in done:
            groups.setdefault(key(e), []).append(e)
        rows = []
        for value, es in sorted(groups.items()):
            n = len(es)
            rows.append(
                BreakdownGroup(
                    value=value,
                    n=n,
                    support=sum(e.stance == "support" for e in es) / n,
                    neutral=sum(e.stance == "neutral" for e in es) / n,
                    oppose=sum(e.stance == "oppose" for e in es) / n,
                    confused_rate=sum(bool(e.confused_by) for e in es) / n,
                    small=n < SMALL_GROUP,
                )
            )
        out.append(Breakdown(dimension=dim, groups=rows))
    return out


async def analyse(entries: list[ResidentEntry], seed: int, embedder: Optional[Embedder] = None, embedding_model: str = "", stake_ids: Optional[list[str]] = None) -> Analysis:
    """Analyse the residents who reacted; assigns theme_id on those entries.

    With stake_ids, breakdowns gain one `stake:<id>` dimension each and `affected` covers residents with a true stake."""
    done = [e for e in entries if e.status == "done"]
    return Analysis(
        n_reacted=len(done),
        n_failed=len(entries) - len(done),
        stance=stance_shares(done, seed),
        affected=stance_shares([e for e in done if any(e.stakes.values())], seed) if stake_ids else None,
        confusion=confusion(done, seed),
        themes=await themes(done, embedder),
        breakdowns=breakdowns(done, stake_ids),
        theme_method="embedding_kmeans" if embedder else "tfidf_kmeans",
        embedding_model=embedding_model if embedder else None,
    )
