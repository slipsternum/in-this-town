"""Scenario-independent cards: a deterministic personal-impact line built from the brief's stated facts."""

from typing import Callable, Optional

import numpy as np

from .attributes import Attributes
from .cards import circumstances, dispositions, structured_line
from .personas import strip_name

AUDIENCES = (
    "everyone",
    "seniors_60plus",
    "students",
    "low_income_households",
    "public_transport_users",
    "car_or_motorcycle_users",
    "parents_of_dependent_children",
    "carers_of_elderly_relatives",
    "working_adults",
    "people_who_prefer_in_person_service",
    "other",
)

_NON_WORKING = ("Retired", "Homemaker", "Unemployed", "Student", "National Service")

# audience -> (predicate, why it applies, why it does not)
_RULES: dict[str, tuple[Callable[[dict, Attributes], bool], str, str]] = {
    "seniors_60plus": (lambda r, a: r["age"] >= 60, "they are 60 or over", "they are under 60"),
    "students": (lambda r, a: r["occupation"] in ("Student", "National Service"), "they are a student or in national service", "they are not a student"),
    "low_income_households": (lambda r, a: a.income_band == 0, "their household income is in the lowest band", "their household income is above the lowest band"),
    "public_transport_users": (lambda r, a: a.commute == "MRT and bus", "they usually travel by MRT and bus", "they do not usually travel by MRT and bus"),
    "car_or_motorcycle_users": (lambda r, a: a.commute in ("drives a car", "rides a motorcycle"), "they drive or ride", "they do not usually drive or ride"),
    "parents_of_dependent_children": (lambda r, a: a.cares_children, "they look after dependent children", "they have no dependent children to look after"),
    "carers_of_elderly_relatives": (lambda r, a: a.cares_elder, "they look after an elderly relative", "they do not look after an elderly relative"),
    "working_adults": (lambda r, a: r["occupation"] not in _NON_WORKING, "they are in work", "they are not in paid work"),
    "people_who_prefer_in_person_service": (lambda r, a: a.digital_comfort == "low", "they prefer face-to-face or phone service", "they are comfortable with apps and online service"),
}

_PER_MONTH = {"day": 30.0, "week": 4.33, "month": 1.0, "year": 1 / 12}

CHANNELS = [
    ("a text message or app notification on the phone", [0.1, 0.35, 0.6]),
    ("a forwarded message in a family or neighbourhood chat group", [0.3, 0.3, 0.25]),
    ("a headline on a news site or social feed", [0.1, 0.2, 0.3]),
    ("a printed notice put up where they live or pass through, glanced at on the way", [0.5, 0.15, 0.05]),
]


CHANNEL_IDS = ("phone_message", "chat_group", "news_feed", "printed_notice", "stated")


def _money(x: float) -> str:
    return f"${round(x):,}"


def applicability(audience: str, r: dict, a: Attributes) -> Optional[tuple[bool, str]]:
    """Whether a fact's stated audience includes this person; None when it cannot be computed."""
    rule = _RULES.get(audience)
    if rule is None:
        return None
    ok = rule[0](r, a)
    return ok, rule[1] if ok else rule[2]


def fact_line(fact: dict, r: dict, a: Attributes) -> str:
    """One sentence for one stated fact: the fact, whether it covers this person, and a monthly amount if it states a price."""
    text = f"{fact['label']}: {fact['value']}."
    app = applicability(fact["audience"], r, a)
    covered = True
    if app is not None:
        covered = app[0]
        text += f" This {'covers' if app[0] else 'does not cover'} them, because {app[1]}."
    if covered and fact.get("unit") == "dollars" and fact.get("amount") is not None and fact.get("per") in _PER_MONTH:
        text += f" At that rate it comes to about {_money(fact['amount'] * _PER_MONTH[fact['per']])} a month."
    return text


def impact_line(facts: list[dict], r: dict, a: Attributes) -> str:
    if not facts:
        return "The message states no specific facts that bear on them."
    return " ".join(fact_line(f, r, a) for f in facts)


def channel_choice(r: dict, a: Attributes, seed: int, delivery_channel: Optional[str]) -> tuple[str, str]:
    """(channel id, sentence): the stated channel as `stated`, else a seeded draw weighted by digital comfort."""
    if delivery_channel:
        return "stated", delivery_channel
    rng = np.random.default_rng([seed, int(r["uuid"][:8], 16), 7])
    col = {"low": 0, "medium": 1, "high": 2}[a.digital_comfort]
    w = np.array([c[1][col] for c in CHANNELS]) + 0.02
    i = int(rng.choice(len(CHANNELS), p=w / w.sum()))
    return CHANNEL_IDS[i], CHANNELS[i][0]


def channel_for(r: dict, a: Attributes, seed: int, delivery_channel: Optional[str]) -> str:
    """How this person comes across the message, as the sentence used on the card."""
    return channel_choice(r, a, seed, delivery_channel)[1]


def framing(r: dict, a: Attributes, seed: int, delivery_channel: Optional[str]) -> str:
    """Where and how the person comes across the message, and how much attention they give it."""
    return f"They come across it as {channel_for(r, a, seed, delivery_channel)}. In that moment they {a.attention}."


def person_card(r: dict, a: Attributes) -> str:
    """The person section: structured line, persona, circumstances, temperament without the trust sentence."""
    return "\n".join(
        [
            f"{structured_line(r)}",
            f"Persona: {strip_name(r['persona'])}",
            circumstances(r, a),
            f"Temperament: {dispositions(a, 'notrust')}",
        ]
    )


def announcement_lines(r: dict, a: Attributes, brief_facts: list[dict], delivery_channel: Optional[str], seed: int, stake_statements: Optional[list[str]] = None) -> str:
    """Situation and personal-impact lines, which carry text derived from the announcement.

    stake_statements are this person's answers to the brief's stakes, already reduced to one line each."""
    impact = impact_line(brief_facts, r, a)
    if stake_statements:
        impact += " Their own situation: " + " ".join(stake_statements)
    return "\n".join([f"Situation: {framing(r, a, seed, delivery_channel)}", f"Personal impact: {impact}"])
