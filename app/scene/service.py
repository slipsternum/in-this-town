"""Scene direction: one cheap model call picks how the 3D scene stages the announcement; code fixes the stake zones."""

import json

from app.core.delimit import one_line, wrap_untrusted
from app.core.llm import CallResult, LLMClient
from app.core.providers import LLMRequest
from app.core.runlog import Brief, Scene

from .prompts import SYSTEM
from .schemas import SceneOut


def _user(brief: Brief) -> str:
    data = {
        "title": brief.title,
        "summary": brief.summary,
        "what_changes": brief.what_changes,
        "effective_from": brief.effective_from,
        "stated_reason": brief.stated_reason,
        "facts": [{"label": f.label, "value": f.value} for f in brief.facts],
        "stakes": [{"id": s.id, "statement": s.statement_true} for s in brief.stakes],
    }
    return f"BRIEF (data)\n{wrap_untrusted('BRIEF', json.dumps(data, ensure_ascii=False))}\n\nChoose the scene."


async def choose_scene(llm: LLMClient, model: str, brief: Brief) -> tuple[Scene, CallResult]:
    req = LLMRequest(model=model, system=SYSTEM, user=_user(brief), schema=SceneOut, temperature=0.2, max_tokens=1000)
    res = await llm.call("scene", req)
    out: SceneOut = res.parsed  # type: ignore[assignment]
    given = {z.stake_id: z.zone for z in out.stake_zones}
    zones = {s.id: given.get(s.id, "passing_through") for s in brief.stakes}
    return (
        Scene(place=out.place, time_of_day=out.time_of_day, weather=out.weather, vignette=out.vignette, stake_zones=zones, basis=one_line(out.basis, 300)),
        res,
    )
