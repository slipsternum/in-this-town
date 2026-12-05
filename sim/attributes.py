"""Draw the attributes the dataset lacks, seeded per resident."""

import json
from dataclasses import asdict, dataclass

import numpy as np

from . import priors as P

DWELLING_COLUMNS = {
    "HDB 1-2 room flat": "HDBDwellings_1_and2_RoomFlats1",
    "HDB 3-room flat": "HDBDwellings_3_RoomFlats",
    "HDB 4-room flat": "HDBDwellings_4_RoomFlats",
    "HDB 5-room or executive flat": "HDBDwellings_5_RoomandExecutiveFlats",
    "condominium or private apartment": "CondominiumsandOtherApartments",
    "landed house": "LandedProperties",
}


def load_dwelling_mix(path: str) -> dict[str, dict[str, float]]:
    """Per planning area dwelling shares from the Census 2020 table (the "<Area> - Total" rows)."""
    mix = {}
    for row in json.load(open(path)):
        name = row["Number"]
        if not name.endswith("Total") or name == "Total":
            continue
        area = name.rsplit("-", 1)[0].strip()
        vals = {}
        for label, col in DWELLING_COLUMNS.items():
            v = row.get(col, "-")
            vals[label] = float(v) if v not in ("-", "", None) else 0.0
        tot = sum(vals.values())
        if tot > 0:
            mix[area] = {k: v / tot for k, v in vals.items()}
    return mix


def age_band(age: int) -> str:
    return "18-29" if age < 30 else "30-44" if age < 45 else "45-59" if age < 60 else "60-74" if age < 75 else "75+"


def marital_group(m: str) -> str:
    return {"Single": "single", "Married": "married"}.get(m, "previously_married")


def _pick(rng, options, probs):
    p = np.asarray(probs, dtype=float)
    return options[int(rng.choice(len(options), p=p / p.sum()))]


@dataclass
class Attributes:
    household: str
    household_size: int
    housing: str
    income_band: int
    income_label: str
    commute: str
    cares_children: bool
    cares_elder: bool
    trust: str
    price_sensitivity: str
    inconvenience_tolerance: str
    digital_comfort: str
    attention: str
    walk_in_visits: int
    late_shopper: bool

    def to_dict(self):
        return asdict(self)


def draw_attributes(row: dict, dwelling_mix: dict, seed: int) -> Attributes:
    """Draw every attribute for one resident. The stream depends only on (seed, uuid)."""
    rng = np.random.default_rng([seed, int(row["uuid"][:8], 16)])
    band = age_band(row["age"])
    occ = row["occupation"]
    working = occ not in ("Retired", "Homemaker", "Unemployed")

    household = _pick(rng, P.HOUSEHOLD_COMPOSITIONS, P.HOUSEHOLD_PRIOR[(marital_group(row["marital_status"]), band)])
    sizes = P.HOUSEHOLD_SIZE[household]
    size = int(_pick(rng, sizes["sizes"], sizes["probs"]))

    mix = dwelling_mix.get(row["planning_area"], P.DWELLING_FALLBACK)
    housing = _pick(rng, list(mix), list(mix.values()))

    income = _pick(rng, range(5), P.INCOME_BY_DWELLING_AND_OCCUPATION[housing][occ])

    probs = P.COMMUTE_BY_INCOME[income] if working else P.COMMUTE_NON_WORKING
    commute = _pick(rng, P.COMMUTE_MODES, probs)

    cares_children = bool(rng.random() < P.CARES_FOR_CHILDREN_PROB.get(household, 0.0))
    cares_elder = bool(rng.random() < P.CARES_FOR_ELDER_PROB.get(household, 0.0)) and row["age"] >= 30

    trust = _pick(rng, P.LEVELS, P.TRUST_PRIOR)
    tolerance = _pick(rng, P.LEVELS, P.TOLERANCE_PRIOR)
    price = _pick(rng, P.LEVELS, P.PRICE_SENSITIVITY_BY_INCOME[income])
    digital = _pick(rng, P.LEVELS, P.DIGITAL_COMFORT_BY_AGE[band])
    attention = _pick(rng, P.ATTENTION_LEVELS, P.ATTENTION_PRIOR_BY_AGE[band])

    p_walk = P.WALK_IN_BASE_PROB + P.WALK_IN_AGE_BONUS[band]
    p_walk += P.WALK_IN_LOW_DIGITAL_BONUS if digital == "low" else 0.0
    p_walk += P.WALK_IN_YOUNG_CHILDREN_BONUS if household == "lives with spouse and young children" else 0.0
    walk_visits = int(rng.integers(1, 7)) if rng.random() < min(max(p_walk, 0.05), 0.95) else 0

    p_late = P.LATE_SHOP_BASE_PROB
    p_late += P.LATE_SHOP_WORKING_AGE_BONUS if working and row["age"] < 55 else 0.0
    p_late += P.LATE_SHOP_STUDENT_BONUS if occ in ("Student", "National Service") else 0.0
    p_late -= P.LATE_SHOP_RETIRED_PENALTY if occ == "Retired" else 0.0
    p_late -= P.LATE_SHOP_YOUNG_CHILDREN_PENALTY if cares_children else 0.0
    late = bool(rng.random() < min(max(p_late, 0.03), 0.9))

    return Attributes(
        household=household,
        household_size=size,
        housing=housing,
        income_band=income,
        income_label=P.INCOME_BANDS[income],
        commute=commute,
        cares_children=cares_children,
        cares_elder=cares_elder,
        trust=trust,
        price_sensitivity=price,
        inconvenience_tolerance=tolerance,
        digital_comfort=digital,
        attention=attention,
        walk_in_visits=walk_visits,
        late_shopper=late,
    )
