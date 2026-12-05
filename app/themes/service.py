"""Theme naming: one cheap model call per reason group gives it a short name and a one-sentence summary."""

import asyncio
import json

from app.core.cost import CostCapReached, Usage
from app.core.delimit import one_line, wrap_untrusted
from app.core.llm import LLMClient, LLMError
from app.core.providers import LLMRequest
from app.core.runlog import Analysis, Brief, ResidentEntry, Theme

from .prompts import SYSTEM
from .schemas import ThemeNameOut

OTHER_LABEL = "Other reasons"
MAX_MEMBERS = 30
NAME_CAP, SUMMARY_CAP = 60, 240
MAX_WORDS = 5
SMALL_WORDS = {"a", "an", "and", "at", "by", "for", "in", "of", "on", "or", "the", "to"}


def _stance(t: Theme) -> str:
    return max(t.stance_counts, key=lambda s: t.stance_counts[s])


def _members(t: Theme, residents: list[ResidentEntry]) -> list[ResidentEntry]:
    """Up to MAX_MEMBERS members; the resident whose reaction is the theme's quote comes first, then draw order."""
    mine = [e for e in residents if e.theme_id == t.id and e.status == "done"]
    mine.sort(key=lambda e: e.id != t.quote_resident_id)
    return mine[:MAX_MEMBERS]


def _user(brief: Brief, t: Theme, residents: list[ResidentEntry], others: list[Theme]) -> str:
    data = {
        "title": one_line(brief.title, 200),
        "what_changes": one_line(brief.what_changes, 400),
        "stance": _stance(t),
        "count": t.count,
        "residents": [{"main_reason": one_line(e.main_reason or "", 160), "reaction": one_line(e.reaction or "", 220)} for e in _members(t, residents)],
        "other_groups": [{"label": one_line(o.label, 120), "stance": _stance(o)} for o in others],
    }
    return f"GROUP (data)\n{wrap_untrusted('GROUP', json.dumps(data, ensure_ascii=False))}\n\nName the group."


def title_case(text: str) -> str:
    """At most MAX_WORDS words, each capitalised except small words after the first; a trailing small word is dropped."""
    words = text.split()[:MAX_WORDS]
    while len(words) > 1 and words[-1].lower() in SMALL_WORDS:
        words.pop()
    out = []
    for i, w in enumerate(words):
        if i and w.lower() in SMALL_WORDS:
            out.append(w.lower())
        else:
            out.append("-".join(p[:1].upper() + p[1:] for p in w.split("-")))
    return " ".join(out)


def _key(name: str) -> frozenset[str]:
    return frozenset(w.strip(".,'\"").lower() for w in name.replace("-", " ").split()) - SMALL_WORDS


def _repeats(a: frozenset[str], b: frozenset[str]) -> bool:
    """Same content words, one set inside the other, or three or more shared with one word swapped."""
    return a <= b or b <= a or (len(a & b) >= 3 and len(a - b) <= 1 and len(b - a) <= 1)


def _distinct(themes: list[Theme]) -> None:
    """Largest group first, a name that repeats an earlier name falls back to the group's own label."""
    seen: list[frozenset[str]] = []
    for t in themes:
        if not t.name:
            continue
        key = _key(t.name)
        if any(_repeats(key, k) for k in seen):
            t.name = one_line(title_case(t.label), NAME_CAP)
            key = _key(t.name)
        seen.append(key)


async def name_themes(llm: LLMClient, model: str, brief: Brief, analysis: Analysis, residents: list[ResidentEntry]) -> tuple[Usage, bool]:
    """Set `name` and `summary` on every theme except "Other reasons", one parallel call each. A failed call leaves that theme unnamed.

    Each call sees the other groups' labels so names differ; afterwards names are put in title case and any that
    still repeat an earlier (larger) group's name take their group's label instead.

    Returns usage and whether the cost cap refused a call."""
    usage = Usage()
    capped = False

    async def one(t: Theme) -> None:
        nonlocal capped
        others = [o for o in named if o is not t]
        req = LLMRequest(model=model, system=SYSTEM, user=_user(brief, t, residents, others), schema=ThemeNameOut, temperature=0.2, max_tokens=300)
        try:
            res = await llm.call("themes", req)
        except CostCapReached:
            capped = True
            return
        except LLMError:
            return
        out: ThemeNameOut = res.parsed  # type: ignore[assignment]
        t.name, t.summary = one_line(title_case(out.name), NAME_CAP), one_line(out.summary, SUMMARY_CAP)
        usage.add(res)

    named = [t for t in analysis.themes if t.label != OTHER_LABEL]
    await asyncio.gather(*(one(t) for t in named))
    _distinct(named)
    return usage, capped
