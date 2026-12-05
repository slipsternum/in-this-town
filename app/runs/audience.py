"""Audience preview: the ingest call a run would make, then the draw a run would make, without starting a run."""

from collections import Counter
from typing import Optional

from app.core.cost import Budget, DailyLedger
from app.core.llm import LLMClient, ResponseCache
from app.core.providers import Provider
from app.core.runlog import Brief
from app.core.settings import Settings
from app.crowd import planning_areas, sample_crowd, sample_plan
from app.ingest import finalise, ingest

from .orchestrator import strong_call


class _Timer:
    """The part of a stage timer `strong_call` uses."""

    def __init__(self) -> None:
        self.info = type("Info", (), {"model": None})()
        self.note: Optional[str] = None


def label_for(brief: Brief) -> str:
    reach = brief.reach
    if reach.scope == "destination" and reach.place:
        return f"People Who Go to {reach.place}"
    if reach.scope == "areas" and reach.planning_areas:
        names = reach.planning_areas
        if len(names) == 1:
            return f"Residents of {names[0]}"
        if len(names) == 2:
            return f"Residents of {names[0]} and {names[1]}"
        others = len(names) - 1
        return f"Residents of {names[0]} and {others} Other Towns"
    return "All Towns"


def reason_for(brief: Brief) -> str:
    reach = brief.reach
    if reach.reason:
        return reach.reason
    basis = reach.basis.strip().rstrip(".")
    if reach.scope == "areas":
        return f"The announcement is about {', '.join(reach.planning_areas)}; basis: {basis}."
    if reach.scope == "destination":
        return f"The announcement is about a place people travel to, {reach.place}; basis: {basis}."
    return f"The announcement is not tied to particular towns; basis: {basis}."


def area_counts(settings: Settings, n: int, seed: int, areas: list[str]) -> list[dict]:
    """Residents per planning area for the draw a run makes, largest first."""
    crowd = sample_crowd(settings, n, seed, None, areas)
    counts = Counter((c["row"]["planning_area"], c["row"]["region"]) for c in crowd)
    rows = [{"planning_area": a, "region": r, "residents": k} for (a, r), k in counts.items()]
    return sorted(rows, key=lambda x: (-x["residents"], x["planning_area"]))


async def preview(
    settings: Settings,
    provider: Provider,
    cache: ResponseCache,
    ledger: DailyLedger,
    text: Optional[str],
    image: Optional[tuple[bytes, str]],
    note: Optional[str],
    n: int,
    seed: int,
    sender: Optional[str] = None,
    source: Optional[str] = None,
) -> dict:
    budget = Budget(settings.run_cost_cap_usd, ledger)
    llm = LLMClient(provider, cache, budget, settings.react_concurrency or settings.react_concurrency_start, settings.llm_retries)
    allowed = planning_areas(settings)
    timer = _Timer()
    res = await strong_call(settings, timer, lambda m: ingest(llm, m, text, image, note, allowed, sender, source))  # type: ignore[arg-type]
    issuer = " ".join(x for x in (sender, text) if x)
    brief = finalise(res.parsed, allowed, None, None, None, None, issuer)  # type: ignore[arg-type]
    n_draw, reach_note = sample_plan(settings, n, brief.reach.planning_areas)
    stakes = [s.model_dump(mode="json") for s in brief.stakes]
    suggested = {
        "id": "suggested",
        "label": label_for(brief),
        "scope": brief.reach.scope,
        "planning_areas": brief.reach.planning_areas,
        "place": brief.reach.place,
        "reason": reason_for(brief),
        "note": reach_note,
        "areas": area_counts(settings, n_draw, seed, brief.reach.planning_areas),
        "stakes": stakes,
    }
    options = [suggested]
    if brief.reach.scope != "national":
        options.append(
            {
                "id": "national",
                "label": "All Towns",
                "scope": "national",
                "planning_areas": [],
                "place": None,
                "reason": "Residents drawn from every town in proportion to population.",
                "note": None,
                "areas": area_counts(settings, n, seed, []),
                "stakes": stakes,
            }
        )
    return {
        "title": brief.title,
        "summary": brief.summary,
        "n": n_draw,
        "recommended": "suggested",
        "options": options,
        "cost_usd": round(res.cost_usd, 6),
    }
