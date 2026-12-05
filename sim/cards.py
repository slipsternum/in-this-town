"""Build the four card conditions and the prompt for one resident and one message."""

import numpy as np

from . import priors as P
from .attributes import Attributes, age_band
from .personas import strip_name

CONDITIONS = ("A", "B", "C", "D")

SYSTEM_PROMPT = """You are role-playing one resident of Singapore, described on a card. You will see an announcement, then the card of the person who receives it.

Answer as that person would react in real life, from their own circumstances and temperament. You are not a commentator or analyst, and you are not judging how well the announcement is written.

Fill in the fields in this order:
- stance: the person's own position on the change as it affects them: support, neutral or oppose. Commit to this before explaining.
- reaction: one or two sentences in the person's own voice, in the first person, as they would say it to a friend or type in a chat. Use natural Singapore English only where it fits this person, since many people speak plain or formal English. Never force slang and never caricature.
- main_reason: a short phrase naming the one thing that decides it for them.
- would_do: a short phrase on what they would actually do.
- confused_by: something in the announcement they would not understand, or null.

Base everything on the card. Do not assume anything about the person's views from their ethnicity, religion or culture. People with different circumstances and temperaments react differently, so do not default to polite agreement. Return JSON only."""

CHANNELS = {
    "m1": [
        ("a push notification from a transport app on the phone, seen while commuting", [0.1, 0.35, 0.6]),
        ("a forwarded message in a family chat group", [0.3, 0.3, 0.2]),
        ("a headline on a news site or social feed", [0.1, 0.25, 0.3]),
        ("a notice posted at the station or bus interchange, glanced at while waiting", [0.5, 0.1, 0.0]),
    ],
    "m2": [
        ("a text message from the clinic", [0.2, 0.35, 0.5]),
        ("a printed notice on the clinic counter, seen while waiting for a consultation", [0.5, 0.2, 0.1]),
        ("a forwarded message in a neighbourhood chat group", [0.1, 0.3, 0.3]),
        ("a poster at the lift lobby of the block", [0.2, 0.15, 0.1]),
    ],
    "m3": [
        ("a poster at the store entrance, seen while shopping", [0.45, 0.25, 0.1]),
        ("a message in the supermarket's loyalty app", [0.05, 0.3, 0.6]),
        ("a forwarded message in a family chat group", [0.2, 0.3, 0.25]),
        ("a notice at the checkout counter", [0.3, 0.15, 0.05]),
    ],
}

TRUST_TEXT = {
    "low": "Tends to be wary of institutions and large companies, and assumes announcements put their interests first.",
    "medium": "Gives institutions and companies the benefit of the doubt when reasons are explained, but not blindly.",
    "high": "Generally trusts institutions and large companies to act in good faith and to have thought a change through.",
}
PRICE_TEXT = {
    "low": "Does not watch small price changes closely; money is not a daily worry.",
    "medium": "Notices price changes and weighs them against what is gained.",
    "high": "Watches every dollar closely; small recurring costs add up and get noticed.",
}
TOLERANCE_TEXT = {
    "low": "Has little patience for extra steps, queues or changes to routine.",
    "medium": "Puts up with some inconvenience if there is a good reason.",
    "high": "Adapts to changes in routine easily and rarely minds a bit of extra effort.",
}
DIGITAL_TEXT = {
    "low": "Prefers face-to-face or phone service and finds apps fiddly or stressful.",
    "medium": "Uses common apps when needed but is not at ease with new ones.",
    "high": "Is at ease with apps and does most things on the phone.",
}


def _money(x: float) -> str:
    return f"${round(x):,}"


def structured_line(r: dict) -> str:
    return (
        f"{r['age']}-year-old {r['sex'].lower()} living in {r['planning_area']}. "
        f"Occupation: {r['occupation']}. Education: {r['education_level']}. Marital status: {r['marital_status'].lower()}."
    )


def card_a(r: dict) -> str:
    return f"{structured_line(r)}\nPersona: {strip_name(r['persona'])}"


def circumstances(r: dict, a: Attributes) -> str:
    care = []
    if a.cares_children:
        care.append("looks after dependent children")
    if a.cares_elder:
        care.append("looks after an elderly parent or relative")
    return (
        f"Household: {a.household} ({a.household_size} {'person' if a.household_size == 1 else 'people'}).\n"
        f"Home: {a.housing}.\n"
        f"Household income: about {a.income_label} a month.\n"
        f"Usual way of getting around: {a.commute}.\n"
        f"Caring responsibilities: {'; '.join(care) if care else 'none'}."
    )


def card_b(r: dict, a: Attributes) -> str:
    return f"{card_a(r)}\n{circumstances(r, a)}"


MILD_TRUST_TEXT = {
    "low": "Tends to take announcements from institutions and large companies with a pinch of salt, though not always.",
    "medium": "Tends to give institutions and companies the benefit of the doubt, depending on the reasons given.",
    "high": "Tends to give official bodies and large companies the benefit of the doubt.",
}
MILD_PRICE_TEXT = {
    "low": "Tends not to dwell on small price changes.",
    "medium": "Tends to notice price changes and weigh them up.",
    "high": "Tends to keep a close eye on spending, and small costs can add up.",
}
MILD_TOLERANCE_TEXT = {
    "low": "Tends to find extra steps and queues a bit of a nuisance.",
    "medium": "Tends to put up with some inconvenience when there is a reason.",
    "high": "Tends to adapt to changes in routine without much fuss.",
}
MILD_DIGITAL_TEXT = {
    "low": "Tends to prefer face-to-face or phone service over apps.",
    "medium": "Tends to use common apps when needed, less so new ones.",
    "high": "Tends to be comfortable doing things on the phone.",
}

VOICE_REACTION_LINE = (
    "- reaction: one or two sentences, written the way this person would actually write to a friend. "
    "Use particles, slang or Singlish only where this person would really use them, and only if the card gives a reason to think so; otherwise write plain English. Never caricature."
)
_ORIG_REACTION_LINE = next(l for l in SYSTEM_PROMPT.split("\n") if l.startswith("- reaction:"))


def system_prompt(variant: str | None) -> str:
    if variant and variant.startswith("voice"):
        return SYSTEM_PROMPT.replace(_ORIG_REACTION_LINE, VOICE_REACTION_LINE)
    return SYSTEM_PROMPT


def dispositions(a: Attributes, variant: str | None = None) -> str:
    if variant == "mild":
        parts = [MILD_TRUST_TEXT[a.trust], MILD_PRICE_TEXT[a.price_sensitivity], MILD_TOLERANCE_TEXT[a.inconvenience_tolerance], MILD_DIGITAL_TEXT[a.digital_comfort]]
    else:
        parts = [TRUST_TEXT[a.trust], PRICE_TEXT[a.price_sensitivity], TOLERANCE_TEXT[a.inconvenience_tolerance], DIGITAL_TEXT[a.digital_comfort]]
    if variant and "notrust" in variant:
        parts = parts[1:]
    return " ".join(parts)


def card_c(r: dict, a: Attributes, variant: str | None = None) -> str:
    return f"{card_b(r, a)}\nTemperament: {dispositions(a, variant)}"


def _is_worker(r: dict) -> bool:
    return r["occupation"] not in ("Retired", "Homemaker", "Unemployed")


def impact_line(r: dict, a: Attributes, mid: str, params: dict) -> str:
    """One personal-impact line computed from the person's attributes."""
    if mid == "m1":
        pct = params["fare_rise_pct"] / 100
        concession = r["age"] >= 60 or r["occupation"] == "Student"
        if a.commute == "MRT and bus":
            spend = P.MONTHLY_FARE_WORKER if _is_worker(r) else P.MONTHLY_FARE_NON_WORKER
        elif a.commute in ("walks or cycles", "works from home or rarely commutes"):
            spend = P.MONTHLY_FARE_OCCASIONAL / 2
        else:
            spend = P.MONTHLY_FARE_OCCASIONAL
        if concession:
            own = "Their own fares stay the same under the concession."
        else:
            own = f"Their own fares rise by roughly {_money(spend * pct)} a month (about {_money(spend)} a month in fares now)."
        others = round((a.household_size - 1) * 0.5) if a.commute == "MRT and bus" else 0
        extra = f" Other household members who ride regularly add roughly {_money(others * 60 * pct)} a month." if others else ""
        voucher = ""
        if a.income_band == 0 and params.get("voucher_stated", True):
            voucher = f" Household income is under the voucher threshold, so they could apply for up to {_money(params['voucher'])} a month."
        return own + extra + voucher
    if mid == "m2":
        if a.walk_in_visits:
            return f"They have used this clinic's walk-in about {a.walk_in_visits} time{'s' if a.walk_in_visits > 1 else ''} in the past year."
        return "They have not used this clinic's walk-in in the past year."
    if mid == "m3":
        trips = 4 + (2 if a.household_size >= 3 else 0)
        bags = trips * (2 + (1 if a.household_size >= 4 else 0))
        cost = bags * params["bag_price"]
        shop = (
            "They usually shop at this chain after 9 pm, using the staffed counters."
            if a.late_shopper
            else "They rarely or never shop at this chain after 9 pm."
        )
        return f"{shop} They shop there about {trips} times a month and use roughly {bags} bags a month, which would cost about {_money(cost)} a month if they do not bring their own."
    raise ValueError(mid)


def framing(r: dict, a: Attributes, mid: str, seed: int) -> str:
    """Where and how the person comes across the message, and how much attention they give it."""
    rng = np.random.default_rng([seed, int(r["uuid"][:8], 16), int(mid[1:])])
    col = {"low": 0, "medium": 1, "high": 2}[a.digital_comfort]
    options = CHANNELS[mid]
    w = np.array([o[1][col] for o in options]) + 0.02
    channel = options[int(rng.choice(len(options), p=w / w.sum()))][0]
    return f"They come across it as {channel}. In that moment they {a.attention}."


def cultural_sentence(r: dict) -> str:
    """First sentence of the cultural background, name removed."""
    first = r["cultural_background"].split(". ")[0].rstrip(".") + "."
    return strip_name(first)


def card_d(r: dict, a: Attributes, mid: str, params: dict, seed: int, variant: str | None = None) -> str:
    card = card_c(r, a, variant)
    if variant == "voice_nopersona":
        card = card.replace(f"\nPersona: {strip_name(r['persona'])}", "")
    if variant == "voice_cultural":
        card = card.replace(f"\nPersona: {strip_name(r['persona'])}", f"\nPersona: {strip_name(r['persona'])}\nBackground: {cultural_sentence(r)}")
    return f"{card}\nSituation: {framing(r, a, mid, seed)}\nPersonal impact: {impact_line(r, a, mid, params)}"


def build_card(cond: str, r: dict, a: Attributes, mid: str, params: dict, seed: int, variant: str | None = None) -> str:
    if cond == "A":
        return card_a(r)
    if cond == "B":
        return card_b(r, a)
    if cond == "C":
        return card_c(r, a)
    if cond == "D":
        return card_d(r, a, mid, params, seed, variant)
    raise ValueError(cond)


def build_prompt(cond: str, message: dict, r: dict, a: Attributes, seed: int, variant: str | None = None) -> tuple[str, str]:
    """Return (system, user). The shared instructions and the message come first, the card last."""
    card = build_card(cond, r, a, message["id"], message["params"], seed, variant)
    closing = (
        "React as this person, in the moment described above: what do they think and what do they do?"
        if cond == "D"
        else "React as this person: what do they think and what do they do?"
    )
    user = f"ANNOUNCEMENT\n{message['text']}\n\nPERSON\n{card}\n\n{closing}"
    return system_prompt(variant), user
