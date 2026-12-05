"""Group the residents' `main_reason` texts into a few distinct themes.

Reasons are normalised (lowercase, light stemming, filler words dropped, negations kept), then clustered within each stance by cosine
similarity with average linkage, so a theme never mixes supporters and opponents. Clusters that are still near-duplicates are merged. Themes below a minimum size fold into the nearest large
theme, or into "Other reasons" when none is close; at most `MAX_THEMES` come out. Everything is deterministic.
"""

import math
import re
from collections import Counter
from dataclasses import dataclass
from typing import Optional

import numpy as np
from scipy.cluster.hierarchy import fcluster, linkage

MAX_THEMES = 6
MIN_SHARE = 0.03
OTHER_LABEL = "Other reasons"

# TF-IDF vectors (reasons are a few words long, so thresholds are loose); embeddings are denser and need tighter ones.
TFIDF_LINK_SIM, TFIDF_MERGE_SIM, TFIDF_FOLD_SIM = 0.30, 0.50, 0.25
EMBED_LINK_SIM, EMBED_MERGE_SIM, EMBED_FOLD_SIM = 0.75, 0.78, 0.60
CORE_OVERLAP = 0.6
# A negation changes what a reason means more than any other word, so reasons that deny an effect ("not affected",
# "does not play") weigh it up and group together.
NEGATION_WEIGHT = 2.5

NEGATIONS = {"not", "no", "never", "without", "nothing", "none"}
STOP = {
    "a", "an", "the", "of", "to", "and", "or", "in", "on", "at", "for", "by", "with", "from", "as", "is", "are", "be", "been", "am",
    "it", "its", "this", "that", "these", "those", "i", "me", "my", "mine", "we", "our", "us", "you", "your", "they", "their", "them",
    "since", "so", "because", "do", "does", "did", "will", "would", "can", "could", "just", "still", "also", "any", "own", "s", "t", "d",
    "personal", "personally", "direct", "directly", "daily", "all", "some", "more", "very", "than", "about", "around", "near", "while",
    "block", "flat", "home", "house", "estate", "neighbourhood", "neighborhood", "routine", "life",
}
# Looked up by the written word, then by its stem; "not" stands for every negation.
SYNONYMS = {
    "impact": ["affect"], "concern": ["affect"], "relevant": ["affect"], "irrelevant": ["not", "affect"], "unaffected": ["not", "affect"],
    "doesnt": ["not"], "dont": ["not"], "isnt": ["not"], "cant": ["not"], "wont": ["not"],
    "noise": ["quiet"], "noisy": ["quiet"], "loud": ["quiet"], "racket": ["quiet"], "peace": ["quiet"], "peaceful": ["quiet"],
    "calm": ["quiet"], "rest": ["quiet"], "sleep": ["quiet"], "disturbance": ["quiet"], "disturb": ["quiet"],
    "guideline": ["rule"], "regulation": ["rule"], "disrupt": ["slow"], "disruption": ["slow"],
}
_SUFFIXES = ("ing", "ed", "er", "ly", "s")


def _stem(word: str) -> str:
    for suffix in _SUFFIXES:
        if word.endswith(suffix) and len(word) - len(suffix) >= 4:
            return word[: -len(suffix)]
    return word


def tokens(text: str) -> list[str]:
    """Normalised content tokens of one reason; negations are kept and synonyms collapsed to one form."""
    out: list[str] = []
    for w in re.findall(r"[a-z']+", text.lower().replace("n't", "nt").replace("’", "'")):
        w = w.strip("'")
        if not w or w in STOP:
            continue
        for t in SYNONYMS.get(w) or SYNONYMS.get(_stem(w)) or [_stem(w)]:
            out.append("not" if t in NEGATIONS else t)
    return out


def tfidf_vectors(reasons: list[str]) -> tuple[np.ndarray, list[list[str]]]:
    """L2-normalised bag-of-token vectors (idf-weighted) and each reason's tokens."""
    toks = [tokens(r) or ["_"] for r in reasons]
    vocab = {t: i for i, t in enumerate(sorted({t for ts in toks for t in ts}))}
    df = Counter(t for ts in toks for t in set(ts))
    n = len(reasons)
    x = np.zeros((n, len(vocab)))
    for i, ts in enumerate(toks):
        for t in set(ts):
            x[i, vocab[t]] = (math.log((1 + n) / (1 + df[t])) + 1.0) * (NEGATION_WEIGHT if t == "not" else 1.0)
    return _unit(x), toks


def _unit(x: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(x, axis=1, keepdims=True)
    return x / np.where(norm == 0, 1, norm)


@dataclass
class Group:
    members: list[int]
    closest_first: list[int]
    keywords: list[str]
    other: bool = False


def _centroid(x: np.ndarray, members: list[int]) -> np.ndarray:
    c = x[members].mean(axis=0)
    n = np.linalg.norm(c)
    return c / n if n else c


def _core(toks: list[list[str]], members: list[int]) -> set[str]:
    """Tokens that appear in at least half of the members."""
    counts = Counter(t for m in members for t in set(toks[m]))
    return {t for t, c in counts.items() if c >= len(members) / 2}


def _jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a | b else 0.0


def _average_linkage(x: np.ndarray, min_sim: float) -> list[list[int]]:
    """Agglomerative clustering, average cosine similarity, stopping below `min_sim`."""
    if len(x) == 1:
        return [[0]]
    labels = fcluster(linkage(x, method="average", metric="cosine"), t=1 - min_sim, criterion="distance")
    clusters: dict[int, list[int]] = {}
    for i, c in enumerate(labels):
        clusters.setdefault(int(c), []).append(i)
    return sorted(clusters.values(), key=lambda c: c[0])


def _merge_close(clusters: list[list[int]], x: np.ndarray, toks: list[list[str]], merge_sim: float) -> list[list[int]]:
    """Join clusters whose centroids are close, or whose common tokens overlap; the best-scoring pair first, one pair at a time.

    Centroids, token cores and pair scores are cached and only the merged cluster's are recomputed, so a 1000-resident
    crowd groups in well under a second."""
    clusters = [list(c) for c in clusters]
    cents = [_centroid(x, c) for c in clusters]
    cores = [_core(toks, c) for c in clusters]

    def score(a: int, b: int) -> float:
        s = float(cents[a] @ cents[b])
        core = _jaccard(cores[a], cores[b])
        return max(s / merge_sim if s >= merge_sim else 0.0, core / CORE_OVERLAP if core >= CORE_OVERLAP else 0.0)

    k = len(clusters)
    scores = np.zeros((k, k))
    for a in range(k):
        for b in range(a + 1, k):
            scores[a, b] = score(a, b)
    while len(clusters) > 1:
        flat = int(np.argmax(scores))
        a, b = divmod(flat, len(clusters))
        if scores[a, b] <= 1e-12:
            break
        clusters[a] = sorted(clusters[a] + clusters[b])
        del clusters[b], cents[b], cores[b]
        scores = np.delete(np.delete(scores, b, axis=0), b, axis=1)
        cents[a], cores[a] = _centroid(x, clusters[a]), _core(toks, clusters[a])
        for o in range(len(clusters)):
            if o != a:
                lo, hi = min(a, o), max(a, o)
                scores[lo, hi] = score(lo, hi)
    return clusters


def _keywords(toks: list[list[str]], members: list[int], surface: dict[str, str]) -> list[str]:
    counts = Counter(t for m in members for t in set(toks[m]) if t not in ("not", "_"))
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))
    return [surface.get(t, t) for t, _ in ranked[:3]]


def group_reasons(reasons: list[str], embeddings: Optional[np.ndarray] = None, stances: Optional[list[str]] = None) -> list[Group]:
    """Themes for the reasons, largest first, with "Other reasons" last when present.

    With `stances` (one per reason) the reasons are grouped within each stance, so a theme never mixes supporters and opponents.
    """
    n = len(reasons)
    if n == 0:
        return []
    toks = [tokens(r) or ["_"] for r in reasons]
    emb = _unit(np.asarray(embeddings, dtype=float)) if embeddings is not None else None
    surface = _surface_forms(reasons)
    minimum = max(1, math.ceil(MIN_SHARE * n))
    parts: dict[str, list[int]] = {}
    for i in range(n):
        parts.setdefault(stances[i] if stances else "", []).append(i)

    themes: list[tuple[list[int], bool]] = []  # (members, is the largest group of a stance that must keep its own theme)
    other: list[int] = []
    for key in sorted(parts):
        idx = parts[key]
        if emb is not None:
            x, link, merge, fold = emb[idx], EMBED_LINK_SIM, EMBED_MERGE_SIM, EMBED_FOLD_SIM
        else:
            x, _ = tfidf_vectors([reasons[i] for i in idx])
            link, merge, fold = TFIDF_LINK_SIM, TFIDF_MERGE_SIM, TFIDF_FOLD_SIM
        local_toks = [toks[i] for i in idx]
        clusters = _order(_merge_close(_average_linkage(x, link), x, local_toks, merge))
        qualifies = len(idx) >= max(minimum, 3)
        big = [c for c in clusters if len(c) >= minimum]
        small = [c for c in clusters if len(c) < minimum]
        if qualifies and not big:
            big, small = clusters[:1], clusters[1:]
        for c in small:
            sims = [float(_centroid(x, c) @ _centroid(x, b)) for b in big]
            j = int(np.argmax(sims)) if sims else -1
            if j >= 0 and sims[j] >= fold:
                big[j] = sorted(big[j] + c)
            else:
                other += [idx[m] for m in c]
        big = _order(big)
        for rank, c in enumerate(big):
            members = [idx[m] for m in c]
            themes.append((members, rank == 0 and qualifies))

    themes.sort(key=lambda t: (-len(t[0]), t[0][0]))
    if len(themes) > MAX_THEMES - (1 if other or len(themes) > MAX_THEMES else 0):
        keep = MAX_THEMES - 1
        kept = {i for i, (_, must) in enumerate(themes) if must}
        kept |= set([i for i in range(len(themes)) if i not in kept][: keep - len(kept)])
        other += [m for i, (c, _) in enumerate(themes) if i not in kept for m in c]
        themes = [t for i, t in enumerate(themes) if i in kept]

    def closest_first(c: list[int], centre: np.ndarray) -> list[int]:
        return sorted(c, key=lambda m: (-round(float(xs[m] @ centre), 9), m))

    xs = emb if emb is not None else tfidf_vectors(reasons)[0]
    groups = [Group(sorted(c), closest_first(c, _centroid(xs, c)), _keywords(toks, c, surface)) for c, _ in themes]
    if other:
        groups.append(Group(sorted(other), closest_first(other, _centroid(xs, other)), [], other=True))
    return groups


def _order(clusters: list[list[int]]) -> list[list[int]]:
    return sorted(clusters, key=lambda c: (-len(c), c[0]))


def _surface_forms(reasons: list[str]) -> dict[str, str]:
    """The most common written word for each normalised token, for readable keywords."""
    seen: dict[str, Counter] = {}
    for r in reasons:
        for w in re.findall(r"[a-z']+", r.lower()):
            for t in tokens(w):
                seen.setdefault(t, Counter())[w] += 1
    return {t: c.most_common(1)[0][0] for t, c in seen.items()}
