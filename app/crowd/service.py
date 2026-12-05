"""Sample the crowd and build each resident's card."""

from typing import Optional

from app.core.delimit import one_line, wrap_untrusted
from app.core.runlog import Brief, Build, Circumstances, Clothing, ResidentEntry, Temperament
from app.core.settings import Settings
from sim import generic
from sim.appearance import build_for, clothing_for
import polars as pl

from sim import persona_store
from sim.crowd import attach, build_crowd, crowd_from_uuids, draw, pool, stake_draw

STATEMENT_CAP = 240


def strata(settings: Settings) -> pl.DataFrame:
    """Every persona's uuid and strata columns: the parquet with the files backend, the Firestore index otherwise."""
    if settings.store_backend == "firestore":
        return persona_store.strata_index(settings.firestore_project or None, settings.firestore_database)
    return pool(settings.persona_sample_path)


def planning_areas(settings: Settings) -> list[str]:
    """The planning areas present in the persona sample, which are the only areas a run can be about."""
    return sorted(strata(settings)["planning_area"].unique().to_list())


def area_draw(settings: Settings, n: int, seed: int, areas: Optional[list[str]] = None) -> list[dict]:
    """The uuid, planning area and region of each resident a run would draw, without fetching full personas."""
    return list(draw(strata(settings), n, seed, areas).select("uuid", "planning_area", "region").iter_rows(named=True))


def sample_plan(settings: Settings, n: int, areas: list[str]) -> tuple[int, Optional[str]]:
    """The crowd size to draw and a note when the areas hold fewer than twice the residents asked for."""
    if not areas:
        return n, None
    available = strata(settings).filter(pl.col("planning_area").is_in(areas)).height
    if available >= 2 * n:
        return n, None
    n_eff = min(n, available)
    where = ", ".join(areas)
    if n_eff < n:
        return n_eff, f"The sample holds only {available} residents in {where}; {n_eff} drawn instead of the {n} asked for."
    return n_eff, f"The sample holds only {available} residents in {where}, so the {n} drawn are most of them and vary less than a national crowd."


def sample_crowd(settings: Settings, n: int, seed: int, previous_uuids: Optional[list[str]] = None, areas: Optional[list[str]] = None) -> list[dict]:
    """New seeded crowd (within the areas, if any), or the exact residents of a previous run.

    With Firestore the draw runs on the strata index and only the drawn residents' documents are fetched."""
    if settings.store_backend == "firestore":
        uuids = previous_uuids or [r["uuid"] for r in area_draw(settings, n, seed, areas)]
        rows = persona_store.fetch(settings.firestore_project or None, settings.firestore_database, uuids)
        return attach(rows, seed, settings.census_path)
    if previous_uuids:
        return crowd_from_uuids(settings.persona_sample_path, settings.census_path, previous_uuids, seed)
    return build_crowd(settings.persona_sample_path, settings.census_path, n, seed, areas)


def _card(r: dict, a, facts: list[dict], delivery: Optional[str], seed: int, statements: list[str]) -> str:
    """The person section, then the announcement-derived lines in their own data block."""
    derived = wrap_untrusted("ANNOUNCEMENT_DERIVED", generic.announcement_lines(r, a, facts, delivery, seed, statements))
    return f"{generic.person_card(r, a)}\n\n{derived}"


def build_entries(crowd: list[dict], brief: Optional[Brief], seed: int, previous: Optional[list[ResidentEntry]] = None, with_cards: bool = True) -> list[ResidentEntry]:
    """One entry per resident, with their answers to the brief's stakes.

    A rerun passes the previous run's entries: each resident keeps their previous stance, theme and stake answers."""
    before = {e.id: e for e in previous or []}
    facts = [{**f.model_dump(), "label": one_line(f.label, 80), "value": one_line(f.value, 200)} for f in brief.facts] if brief else []
    stakes = brief.stakes if brief else []
    delivery = (one_line(brief.delivery_channel, 120) or None) if brief and brief.delivery_channel else None
    out = []
    for i, c in enumerate(crowd):
        r, a = c["row"], c["attrs"]
        channel, channel_text = generic.channel_choice(r, a, seed, delivery)
        prev = before.get(c["id"])
        answers = {s.id: (prev.stakes[s.id] if prev and s.id in prev.stakes else stake_draw(r["uuid"], s.id, seed) < s.share) for s in stakes}
        statements = [one_line(s.statement_true if answers[s.id] else s.statement_false, STATEMENT_CAP) for s in stakes]
        out.append(
            ResidentEntry(
                id=c["id"],
                persona_uuid=r["uuid"],
                index=i,
                age=r["age"],
                age_band=c["band"],
                sex=r["sex"],
                region=r["region"],
                planning_area=r["planning_area"],
                occupation=r["occupation"],
                build=Build(**build_for(r["uuid"], r["sex"])),
                clothing=Clothing(**clothing_for(r["uuid"], c["band"], r["sex"])),
                previous_stance=prev.stance if prev else None,
                previous_theme_id=prev.theme_id if prev else None,
                circumstances=Circumstances(
                    household=a.household,
                    household_size=a.household_size,
                    housing=a.housing,
                    income_band=a.income_band,
                    income=a.income_label,
                    commute=a.commute,
                    cares_children=a.cares_children,
                    cares_elder=a.cares_elder,
                ),
                temperament=Temperament(
                    trust=a.trust,
                    price_sensitivity=a.price_sensitivity,
                    inconvenience_tolerance=a.inconvenience_tolerance,
                    digital_comfort=a.digital_comfort,
                    attention=a.attention,
                ),
                channel=channel,
                channel_text=channel_text,
                stakes=answers,
                card=_card(r, a, facts, delivery, seed, statements) if brief and with_cards else "",
            )
        )
    return out
