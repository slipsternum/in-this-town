"""Seeded clothing and build for drawing a resident. Depends only on the persona uuid, age band and sex."""

import numpy as np

TOPS = ("tee", "polo", "oxford_shirt", "linen_shirt", "knit", "light_jacket", "blouse")
BOTTOMS = ("jeans", "chinos", "shorts", "trousers", "midi_skirt")
FOOTWEAR = ("sneakers", "sandals", "loafers", "flats")
FRAMES = ("slim", "medium", "broad")

PALETTE = (
    "#F4F4F1",  # white
    "#E8E2D2",  # off-white
    "#8C8F94",  # grey
    "#27344D",  # navy
    "#212226",  # black
    "#6B6D3C",  # olive
    "#CDBC9B",  # beige
    "#7F9AB2",  # dusty blue
    "#9DB09A",  # sage
    "#B4624A",  # terracotta
    "#C8A53A",  # mustard
    "#6C2D38",  # burgundy
)

_OLDER = ("60-74", "75+")
_YOUNG = ("18-29",)

# (height mean, sd, floor, ceiling) in metres
_HEIGHT = {"Male": (1.71, 0.07, 1.50, 1.95), "Female": (1.59, 0.065, 1.42, 1.80)}


def _rng(uuid: str, salt: int) -> np.random.Generator:
    return np.random.default_rng([int(uuid[:8], 16), salt])


def _pick(rng: np.random.Generator, options: tuple, weights: list[float]) -> str:
    p = np.asarray(weights, dtype=float)
    return options[int(rng.choice(len(options), p=p / p.sum()))]


def clothing_for(uuid: str, age_band: str, sex: str) -> dict:
    """Plain high-street basics, no logos. Skirts, blouses and flats only for women; shorts and sneakers less likely at 60 and over."""
    rng = _rng(uuid, 11)
    female, older, young = sex == "Female", age_band in _OLDER, age_band in _YOUNG
    top = _pick(rng, TOPS, [4, 2, 2, 1.5, 1.5, 1 if not young else 0.7, 2.5 if female else 0])
    bottom = _pick(rng, BOTTOMS, [4, 2, 0.6 if older else 2, 2.5, 2 if female else 0])
    footwear = _pick(rng, FOOTWEAR, [2 if older else 4, 2, 2, 2 if female else 0])
    top_colour = int(rng.integers(len(PALETTE)))
    bottom_colour = int(rng.integers(len(PALETTE) - 1))
    if bottom_colour >= top_colour:
        bottom_colour += 1
    return {"top": top, "bottom": bottom, "footwear": footwear, "top_colour": PALETTE[top_colour], "bottom_colour": PALETTE[bottom_colour]}


def build_for(uuid: str, sex: str) -> dict:
    rng = _rng(uuid, 12)
    mean, sd, lo, hi = _HEIGHT.get(sex, _HEIGHT["Female"])
    height = float(np.clip(rng.normal(mean, sd), lo, hi))
    return {"height_m": round(height, 2), "frame": _pick(rng, FRAMES, [3, 5, 2])}
