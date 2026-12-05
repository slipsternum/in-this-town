"""React: one independent model call per resident."""

import asyncio
import re
from typing import Awaitable, Callable

from app.core.cost import CostCapReached, Usage
from app.core.llm import LLMClient, LLMError
from app.core.providers import LLMRequest
from app.core.runlog import ResidentEntry

from .prompts import react_system, react_user
from .schemas import ReactionOut

_NOTHING = re.compile(r"^\W*(none|nil|n/?a|nothing|no|null)\W*$", re.I)


def clean_confused(text):
    return None if text is None or _NOTHING.match(text.strip()) or not text.strip() else text.strip()


async def react_all(
    llm: LLMClient,
    model: str,
    entries: list[ResidentEntry],
    announcement: str,
    on_resident: Callable[[ResidentEntry], Awaitable[None]],
) -> tuple[Usage, bool]:
    """Fill every entry in place, emitting each as it completes. Returns usage and whether the cost cap stopped the stage."""
    usage = Usage()
    capped = False
    system = react_system()

    async def one(e: ResidentEntry) -> None:
        nonlocal capped
        req = LLMRequest(model=model, system=system, user=react_user(announcement, e.card), schema=ReactionOut, temperature=1.0, max_tokens=700)
        try:
            res = await llm.call("react", req, resident=e.id)
        except CostCapReached:
            capped = True
            e.status = "skipped_cost_cap"
        except LLMError as err:
            e.status, e.error = "failed", str(err)[:200]
        else:
            r: ReactionOut = res.parsed  # type: ignore[assignment]
            e.status = "done"
            e.stance, e.reaction, e.main_reason, e.would_do = r.stance, r.reaction, r.main_reason, r.would_do
            e.confused_by = clean_confused(r.confused_by)
            e.cost_usd, e.latency_s, e.cached = res.cost_usd, res.latency_s, res.cached
            usage.add(res)
        await on_resident(e)

    await asyncio.gather(*(one(e) for e in entries))
    return usage, capped
