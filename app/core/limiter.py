"""In-flight limit for model calls: fixed, or adaptive (additive increase, multiplicative decrease)."""

import asyncio
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass


@dataclass
class LimitStats:
    adaptive: bool
    start: int
    lowest: int
    highest: int
    backoffs: int


class CallLimiter:
    """At most `limit` calls in flight. Adaptive: a rate-limit or retryable error halves the limit (not below `floor`)
    and holds it for `cooloff_s`; after that, every `grow_every` successful calls raise it by one up to `ceiling`.
    Calls already in flight are never cancelled. With start == floor == ceiling it is a fixed limit."""

    def __init__(self, start: int, floor: int, ceiling: int, grow_every: int = 2, cooloff_s: float = 2.0):
        self.floor, self.ceiling = floor, ceiling
        self.limit = max(floor, min(start, ceiling))
        self.adaptive = floor < ceiling
        self.grow_every, self.cooloff_s = grow_every, cooloff_s
        self.in_flight = 0
        self.successes = 0
        self.hold_until = 0.0
        self.cond = asyncio.Condition()
        self.mark()

    def mark(self) -> None:
        """Start a new observation window for stats()."""
        self.start, self.lowest, self.highest, self.backoffs = self.limit, self.limit, self.limit, 0

    def stats(self) -> LimitStats:
        return LimitStats(self.adaptive, self.start, self.lowest, self.highest, self.backoffs)

    @asynccontextmanager
    async def slot(self):
        async with self.cond:
            await self.cond.wait_for(lambda: self.in_flight < self.limit)
            self.in_flight += 1
        try:
            yield
        finally:
            async with self.cond:
                self.in_flight -= 1
                self.cond.notify_all()

    def backoff(self) -> None:
        """A rate-limit or retryable error: halve once per cool-off window, so one burst counts once."""
        if not self.adaptive:
            return
        now = time.monotonic()
        if now < self.hold_until:
            return
        self.limit = max(self.floor, self.limit // 2)
        self.hold_until = now + self.cooloff_s
        self.successes = 0
        self.backoffs += 1
        self.lowest = min(self.lowest, self.limit)

    async def success(self) -> None:
        if not self.adaptive or time.monotonic() < self.hold_until:
            return
        self.successes += 1
        if self.successes >= self.grow_every and self.limit < self.ceiling:
            self.successes = 0
            async with self.cond:
                self.limit += 1
                self.highest = max(self.highest, self.limit)
                self.cond.notify_all()


def react_limiter(fixed: "int | None", start: int, floor: int, ceiling: int) -> CallLimiter:
    """A fixed limit when `fixed` is set (REACT_CONCURRENCY), else an adaptive one from start between floor and ceiling."""
    return CallLimiter(fixed, fixed, fixed) if fixed else CallLimiter(start, floor, ceiling)
