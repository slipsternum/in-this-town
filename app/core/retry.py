"""How long to wait before retrying a model call."""

import random
from typing import Callable, Optional

MAX_WAIT_S = 60.0


def wait_seconds(attempt: int, retry_after: Optional[float], jitter: Callable[[], float] = random.random) -> float:
    """The server's stated delay when it gives one, else 2, 4, 8... seconds; capped, with jitter added on top.

    Jitter is up to a tenth of the wait (at least a second), so calls that were told the same delay do not retry together.
    """
    base = min(retry_after if retry_after is not None else 2.0 ** (attempt + 1), MAX_WAIT_S)
    return base + jitter() * max(1.0, 0.1 * base)
