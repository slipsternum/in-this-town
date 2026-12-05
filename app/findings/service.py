"""Findings: one stronger-model call that turns the analysis into a headline and rewrite suggestions."""

import json

from app.core.delimit import wrap_untrusted
from app.core.llm import CallResult, LLMClient
from app.core.providers import LLMRequest
from app.core.runlog import Analysis, Brief, Findings, Suggestion

from .prompts import SYSTEM
from .schemas import FindingsOut


def _evidence(brief: Brief, announcement: str, a: Analysis) -> str:
    s = a.stance
    data = {
        "brief": brief.model_dump(exclude={"message_text"}),
        "n_residents": s.n,
        "stance": {k: {"count": getattr(s, k).count, "share": round(getattr(s, k).share, 3)} for k in ("support", "neutral", "oppose")},
        "noise_band_points": s.noise_band_points,
        "confusion": {"count": a.confusion.count, "rate": round(a.confusion.rate, 3), "phrases": [p.model_dump() for p in a.confusion.phrases], "examples": a.confusion.examples},
        "themes": [{"id": t.id, "label": t.label, "count": t.count, "stance_counts": t.stance_counts, "quote": t.quote} for t in a.themes],
        "notable_groups": [
            {"dimension": b.dimension, "value": g.value, "n": g.n, "support": round(g.support, 2), "oppose": round(g.oppose, 2)}
            for b in a.breakdowns
            for g in b.groups
            if g.n >= 10 and abs(g.oppose - s.oppose.share) >= 0.15
        ],
    }
    return f"ANNOUNCEMENT (data)\n{wrap_untrusted('MESSAGE', announcement)}\n\nANALYSIS (data)\n{wrap_untrusted('ANALYSIS', json.dumps(data, ensure_ascii=False))}\n\nWrite the findings."


async def write_findings(llm: LLMClient, model: str, brief: Brief, announcement: str, analysis: Analysis) -> tuple[Findings, CallResult]:
    req = LLMRequest(model=model, system=SYSTEM, user=_evidence(brief, announcement, analysis), schema=FindingsOut, temperature=0.3, max_tokens=4000, strong=True)
    res = await llm.call("findings", req)
    out: FindingsOut = res.parsed  # type: ignore[assignment]
    theme_ids = {t.id for t in analysis.themes}
    return (
        Findings(
            headline=out.headline,
            what_is_unclear=out.what_is_unclear[:4],
            reason_stated=brief.stated_reason is not None,
            reason_comment=out.reason_comment,
            rewrite_suggestions=[
                Suggestion(suggestion=s.suggestion, evidence=s.evidence, theme_id=s.theme_id if s.theme_id in theme_ids else None)
                for s in out.rewrite_suggestions[:3]
            ],
        ),
        res,
    )
