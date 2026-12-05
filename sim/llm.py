"""OpenRouter client: json_schema output, Pydantic validation, disk cache, budget guard, retries."""

import asyncio
import hashlib
import json
import os
import time
from pathlib import Path
from typing import Literal, Optional

from pydantic import BaseModel, Field

BASE_URL = "https://openrouter.ai/api/v1"


class Reaction(BaseModel):
    stance: Literal["support", "neutral", "oppose"]
    reaction: str = Field(min_length=3)
    main_reason: str = Field(min_length=2)
    would_do: str = Field(min_length=2)
    confused_by: Optional[str] = None


class BudgetExceeded(Exception):
    pass


class Budget:
    """Running spend. A call is refused once the total has passed the stop limit."""

    def __init__(self, stop_at: float, start: float = 0.0):
        self.stop_at = stop_at
        self.total = start
        self.calls = 0

    def add(self, cost: float):
        self.total += cost
        self.calls += 1

    def check(self):
        if self.total >= self.stop_at:
            raise BudgetExceeded(f"spend {self.total:.4f} reached stop limit {self.stop_at}")


def setup_logfire() -> bool:
    try:
        import logfire

        logfire.configure(service_name="justbuildlah-exp", send_to_logfire="if-token-present", console=False)
        logfire.instrument_openai()
        return True
    except Exception as e:
        print(f"logfire setup failed, continuing without it: {type(e).__name__}", flush=True)
        return False


def _span(name, **attrs):
    try:
        import logfire

        return logfire.span(name, **attrs)
    except Exception:
        from contextlib import nullcontext

        return nullcontext()


# US$ per 1M tokens (input, output), from the OpenRouter models endpoint.
PRICES = {
    "google/gemini-3.5-flash-lite": (0.30, 2.50),
    "openai/gpt-5.4-nano": (0.20, 1.25),
    "mistralai/mistral-small-2603": (0.15, 0.60),
    "google/gemini-4-hydrogen": (1.50, 7.50),
}


def estimate_cost(model: str, usage) -> float:
    """Reported cost when positive (own-key calls report zero), else tokens times list price."""
    if usage is None:
        return 0.0
    extra = usage.model_extra or {}
    reported = float(extra.get("cost") or 0.0)
    if reported > 0:
        return reported
    pin, pout = PRICES.get(model, (0.0, 0.0))
    return (usage.prompt_tokens * pin + usage.completion_tokens * pout) / 1e6


def cache_key(model: str, system: str, user: str, extra: str = "") -> str:
    raw = json.dumps([model, system, user, extra], ensure_ascii=False)
    return hashlib.sha256(raw.encode()).hexdigest()


def response_schema() -> dict:
    return {
        "name": "reaction",
        "strict": True,
        "schema": {
            "type": "object",
            "properties": {
                "stance": {"type": "string", "enum": ["support", "neutral", "oppose"]},
                "reaction": {"type": "string"},
                "main_reason": {"type": "string"},
                "would_do": {"type": "string"},
                "confused_by": {"type": ["string", "null"]},
            },
            "required": ["stance", "reaction", "main_reason", "would_do", "confused_by"],
            "additionalProperties": False,
        },
    }


class Client:
    def __init__(self, cache_dir: Path, budget: Budget, concurrency: int = 12, retries: int = 2):
        from openai import AsyncOpenAI

        self.client = AsyncOpenAI(base_url=BASE_URL, api_key=os.environ["OPENROUTER_API_KEY"], timeout=90, max_retries=0)
        self.cache_dir = Path(cache_dir)
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.budget = budget
        self.sem = asyncio.Semaphore(concurrency)
        self.retries = retries
        self.max_tokens = 700

    async def react(self, model: str, system: str, user: str, tags: dict, reasoning: dict | None = None, repeat: int = 0) -> dict:
        """One reaction. Returns a record with the parsed fields, cost, latency and cache flag.

        repeat > 0 adds the repeat index to the cache key, so repeats are fresh calls.
        """
        extra = json.dumps(reasoning, sort_keys=True) if reasoning else ""
        if repeat:
            extra += f"|repeat={repeat}"
        key = cache_key(model, system, user, extra)
        path = self.cache_dir / f"{key}.json"
        if path.exists():
            rec = json.loads(path.read_text())
            rec["cached"] = True
            return rec
        async with self.sem:
            last_err = None
            spent = 0.0
            for attempt in range(self.retries + 1):
                self.budget.check()
                t0 = time.perf_counter()
                with _span("react {experiment} {condition} {message} {resident}", **tags, model=model, attempt=attempt):
                    try:
                        kwargs = dict(
                            model=model,
                            messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
                            response_format={"type": "json_schema", "json_schema": response_schema()},
                            max_tokens=self.max_tokens,
                            temperature=1.0,
                        )
                        body = {"usage": {"include": True}}
                        if reasoning:
                            body["reasoning"] = reasoning
                        resp = await self.client.chat.completions.create(extra_body=body, **kwargs)
                        latency = time.perf_counter() - t0
                        u = resp.usage
                        cost = estimate_cost(model, u)
                        self.budget.add(cost)
                        spent += cost
                        content = resp.choices[0].message.content or ""
                        parsed = Reaction.model_validate_json(content)
                        rec = {
                            "model": model,
                            **parsed.model_dump(),
                            "cost": spent,
                            "latency_s": latency,
                            "prompt_tokens": u.prompt_tokens if u else None,
                            "completion_tokens": u.completion_tokens if u else None,
                            "attempts": attempt + 1,
                            "key": key,
                        }
                        path.write_text(json.dumps(rec, ensure_ascii=False))
                        rec["cached"] = False
                        return rec
                    except BudgetExceeded:
                        raise
                    except Exception as e:
                        last_err = f"{type(e).__name__}: {str(e)[:200]}"
                        await asyncio.sleep(2 * (attempt + 1))
            return {"model": model, "error": last_err, "cost": spent, "attempts": self.retries + 1, "key": key, "cached": False}


async def embed(texts: list[str], model: str = "openai/text-embedding-3-small", cache_path: Path | None = None) -> tuple[list[list[float]], float]:
    """Embed texts through OpenRouter, caching per text. Returns (vectors, estimated cost in USD)."""
    import httpx

    cache = {}
    if cache_path and Path(cache_path).exists():
        cache = json.loads(Path(cache_path).read_text())
    todo = [t for t in dict.fromkeys(texts) if f"{model}|{t}" not in cache]
    cost = 0.0
    async with httpx.AsyncClient(timeout=60) as c:
        for i in range(0, len(todo), 100):
            batch = todo[i : i + 100]
            r = await c.post(
                f"{BASE_URL}/embeddings",
                headers={"Authorization": f"Bearer {os.environ['OPENROUTER_API_KEY']}"},
                json={"model": model, "input": batch},
            )
            r.raise_for_status()
            j = r.json()
            for t, d in zip(batch, sorted(j["data"], key=lambda d: d["index"])):
                cache[f"{model}|{t}"] = d["embedding"]
            u = j.get("usage", {})
            cost += float(u.get("cost") or 0) or float(u.get("prompt_tokens", 0)) * 0.02e-6
    if cache_path:
        Path(cache_path).write_text(json.dumps(cache))
    return [cache[f"{model}|{t}"] for t in texts], cost
