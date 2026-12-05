"""Every distribution table used to draw attributes the dataset lacks.

Tables read from `data/sourced_priors.json` come from published SingStat and IMDA figures
(source and method per table in that file; research in `research/priors/`). Tables marked
ASSUMPTION have no published source and are invented.
"""

import json
from pathlib import Path

_S = json.loads((Path(__file__).parent / "data" / "sourced_priors.json").read_text())

# Band edges are ordered low to high; the index is the band number used elsewhere.
INCOME_BANDS = [
    "below $3,000",
    "$3,000 to $5,999",
    "$6,000 to $9,999",
    "$10,000 to $14,999",
    "$15,000 and above",
]

# Household income band by (housing type, occupation): rows of five probabilities.
INCOME_BY_DWELLING_AND_OCCUPATION = _S["household_income_band"]["by_dwelling_and_occupation"]

# Household composition by (marital group, age band).
# Marital groups: single, married, previously_married (widowed, divorced, separated).
HOUSEHOLD_COMPOSITIONS = _S["household_composition"]["compositions"]
HOUSEHOLD_PRIOR = {
    tuple(key.split("|")): probs
    for key, probs in _S["household_composition"]["by_marital_group_and_age_band"].items()
}

# Household size within each composition: {"sizes": [...], "probs": [...]}.
HOUSEHOLD_SIZE = _S["household_size"]["by_composition"]

# ASSUMPTION, replace with a sourced figure: probability the person is the carer of
# dependent children, by composition.
CARES_FOR_CHILDREN_PROB = {
    "lives with spouse and young children": 1.0,
    "lives with spouse, children and a parent": 0.8,
    "lives as a single parent with children": 0.8,
    "lives with spouse and older children": 0.25,
}

# ASSUMPTION, replace with a sourced figure: probability the person looks after an elderly
# parent or relative, by composition.
CARES_FOR_ELDER_PROB = {
    "lives with spouse, children and a parent": 0.85,
    "lives with parents and siblings": 0.2,
    "lives with spouse and older children": 0.08,
    "lives with spouse only": 0.06,
    "lives alone": 0.05,
}

# Usual commute mode by income band (index 0 to 4) for people who commute
# (working, student, national service).
COMMUTE_MODES = _S["commute_mode"]["modes"]
COMMUTE_BY_INCOME = _S["commute_mode"]["by_income_band"]
# ASSUMPTION, replace with a sourced figure: commute for retired, homemaker and unemployed people.
COMMUTE_NON_WORKING = [0.55, 0.08, 0.02, 0.05, 0.28, 0.02]

# ASSUMPTION, replace with a sourced figure: dispositions on a low / medium / high scale.
LEVELS = ["low", "medium", "high"]
TRUST_PRIOR = [0.25, 0.45, 0.30]
TOLERANCE_PRIOR = [0.30, 0.40, 0.30]

# ASSUMPTION, replace with a sourced figure: price sensitivity by income band, correlated
# with income (lower income, more sensitive). Rows are income bands 0 to 4.
PRICE_SENSITIVITY_BY_INCOME = [
    [0.05, 0.30, 0.65],
    [0.15, 0.35, 0.50],
    [0.30, 0.40, 0.30],
    [0.45, 0.40, 0.15],
    [0.60, 0.32, 0.08],
]

# Comfort with apps and digital services by age band. Low means no smartphone; high means
# using the Singpass app, mobile payment in person and online payment.
DIGITAL_COMFORT_BY_AGE = _S["digital_comfort"]["by_age_band"]

# ASSUMPTION, replace with a sourced figure: how often the person reads a notice properly.
ATTENTION_LEVELS = [
    "barely look at it, a few seconds while doing something else",
    "skim it, reading the headline and a few lines",
    "read it through properly",
]
ATTENTION_PRIOR_BY_AGE = {
    "18-29": [0.35, 0.45, 0.20],
    "30-44": [0.35, 0.40, 0.25],
    "45-59": [0.25, 0.40, 0.35],
    "60-74": [0.15, 0.35, 0.50],
    "75+": [0.10, 0.30, 0.60],
}

# ASSUMPTION, replace with a sourced figure: baseline monthly public-transport fare spend (S$)
# for a regular rider, by role.
MONTHLY_FARE_WORKER = 110.0
MONTHLY_FARE_NON_WORKER = 45.0
MONTHLY_FARE_OCCASIONAL = 12.0

# ASSUMPTION, replace with a sourced figure: walk-in clinic use in the past year.
WALK_IN_BASE_PROB = 0.55
WALK_IN_AGE_BONUS = {"18-29": -0.1, "30-44": 0.0, "45-59": 0.05, "60-74": 0.2, "75+": 0.3}
WALK_IN_LOW_DIGITAL_BONUS = 0.1
WALK_IN_YOUNG_CHILDREN_BONUS = 0.15

# ASSUMPTION, replace with a sourced figure: probability of shopping after 9 pm.
LATE_SHOP_BASE_PROB = 0.25
LATE_SHOP_WORKING_AGE_BONUS = 0.2
LATE_SHOP_STUDENT_BONUS = 0.15
LATE_SHOP_RETIRED_PENALTY = 0.2
LATE_SHOP_YOUNG_CHILDREN_PENALTY = 0.1

# National housing mix, used when a planning area has no census row.
DWELLING_FALLBACK = _S["dwelling_national_mix"]["values"]
