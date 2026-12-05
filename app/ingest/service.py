"""Ingest: one multimodal call turns the text and/or image into a structured brief, then code fixes reach and stakes."""

import re
from typing import Optional

from app.core.delimit import one_line
from app.core.llm import CallResult, LLMClient
from app.core.providers import LLMRequest
from app.core.runlog import Brief, Reach, SenderStake, Stake

from .prompts import SYSTEM, build_user

MAX_STAKES = 4
SHARE_RANGE = (0.01, 0.99)


async def ingest(
    llm: LLMClient,
    model: str,
    text: Optional[str],
    image: Optional[tuple[bytes, str]],
    audience_note: Optional[str],
    areas: list[str],
    sender: Optional[str] = None,
    source: Optional[str] = None,
) -> CallResult:
    req = LLMRequest(
        model=model,
        system=SYSTEM,
        user=build_user(text, audience_note, image is not None, areas, sender, source),
        schema=Brief,
        image=image,
        temperature=0.2,
        max_tokens=4000,
        strong=True,
    )
    return await llm.call("ingest", req)


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "_", text.lower()).strip("_")[:40]


def match_areas(names: list[str], allowed: list[str]) -> tuple[list[str], list[str]]:
    """(canonical names, unknown names), matching case-insensitively and keeping the order given."""
    canon = {a.lower(): a for a in allowed}
    found, unknown = [], []
    for name in names:
        hit = canon.get(" ".join(name.lower().split()))
        if hit is None:
            unknown.append(name)
        elif hit not in found:
            found.append(hit)
    return found, unknown


def clean_stakes(stakes: list[Stake]) -> list[Stake]:
    """Valid unique slug ids, one-line statements, shares clamped to [0.01, 0.99], at most four."""
    out: list[Stake] = []
    for s in stakes:
        sid = slug(s.id)
        if not sid or sid in {o.id for o in out} or len(out) == MAX_STAKES:
            continue
        true, false = one_line(s.statement_true, 240), one_line(s.statement_false, 240)
        if not true or not false:
            continue
        share = min(max(s.share, SHARE_RANGE[0]), SHARE_RANGE[1])
        out.append(Stake(id=sid, statement_true=true, statement_false=false, share=share, share_basis=s.share_basis, note=one_line(s.note, 200)))
    return out


TOWN_COUNCIL = re.compile(r"([A-Z][A-Za-z' ]*(?:-[A-Z][A-Za-z' ]*)*) Town Council")


def issuer_areas(issuer: Optional[str], allowed: list[str]) -> list[str]:
    """Planning areas named by an "<Area>[-<Area>] Town Council" issuer, matched against the allowed names."""
    found: list[str] = []
    for m in TOWN_COUNCIL.finditer(issuer or ""):
        for name in m.group(1).split("-"):
            for hit in match_areas([name.strip()], allowed)[0]:
                if hit not in found:
                    found.append(hit)
    return found


def from_sender(stakes: list[SenderStake]) -> list[Stake]:
    return clean_stakes([Stake(**s.model_dump(), share_basis="sender") for s in stakes])


def finalise(
    brief: Brief,
    allowed: list[str],
    sender_areas: Optional[list[str]],
    sender_stakes: Optional[list[SenderStake]],
    previous: Optional[Brief],
    sender_scope: Optional[str] = None,
    issuer: Optional[str] = None,
) -> Brief:
    """Apply the rules the model cannot be trusted with.

    A rerun keeps the previous brief's reach and stakes. Otherwise the sender's scope, areas and stakes replace the model's;
    the model's areas are limited to the allowed names, and an areas scope with none left drops to national. When the model
    finds no towns but the issuer is a town council named after allowed planning areas, those areas are used."""
    if previous is not None:
        return brief.model_copy(update={"reach": previous.reach, "stakes": previous.stakes})
    model = brief.reach
    scope = "areas" if sender_areas else sender_scope or model.scope
    found = match_areas(sender_areas or model.planning_areas, allowed)[0] if scope == "areas" else []
    place = (one_line(model.place, 80) or None) if scope == "destination" and model.place else None
    basis = "set by the sender" if sender_areas or sender_scope else one_line(model.basis, 200)
    reason = "" if sender_areas or sender_scope else one_line(model.reason, 300)
    if not (sender_areas or sender_scope) and not found and scope in ("areas", "national"):
        from_issuer = issuer_areas(issuer, allowed)
        if from_issuer:
            scope, found = "areas", from_issuer
            council = TOWN_COUNCIL.search(issuer or "").group(0)  # type: ignore[union-attr]
            basis = one_line(f"issued by {council}", 200)
            reason = f"{council} issued it, so it concerns residents of {' and '.join(found)}."
    if scope == "areas" and not found:
        scope = "national"
    reach = Reach(scope=scope, planning_areas=found, place=place, basis=basis, reason=reason, note=None)  # type: ignore[arg-type]
    stakes = from_sender(sender_stakes) if sender_stakes else clean_stakes(brief.stakes)
    return brief.model_copy(update={"reach": reach, "stakes": stakes})
