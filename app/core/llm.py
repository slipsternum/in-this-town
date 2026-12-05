"""Provider-agnostic model client: schema validation, retries with backoff, per-call cache, per-run cost cap."""

import asyncio
import hashlib
import json
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional, Union

from pydantic import BaseModel, ValidationError

from . import logging as telemetry
from .cost import Budget
from .firestore import MAX_BLOB, pack, unpack
from .firestore import log as store_log
from .limiter import CallLimiter
from .providers import LLMRequest, Provider, ProviderError
from .retry import wait_seconds




class LLMError(Exception):
    pass


class ResponseCache:
    """Raw provider responses keyed by request, in memory and optionally on disk."""

    def __init__(self, directory: Optional[Path] = None):
        self.mem: dict[str, dict] = {}
        self.dir = directory
        if directory:
            directory.mkdir(parents=True, exist_ok=True)

    async def get(self, key: str) -> Optional[dict]:
        if key in self.mem:
            return self.mem[key]
        if self.dir and (self.dir / f"{key}.json").exists():
            self.mem[key] = json.loads((self.dir / f"{key}.json").read_text())
            return self.mem[key]
        return None

    async def put(self, key: str, value: dict) -> None:
        self.mem[key] = value
        if self.dir:
            (self.dir / f"{key}.json").write_text(json.dumps(value))


class FirestoreResponseCache(ResponseCache):
    """Responses in the Firestore collection `cache`, one document per key, the value zlib-compressed.

    The key hashes the model and the exact input, so an entry never goes stale and is never invalidated.
    A read or write failure counts as a miss and is logged; it never fails the call."""

    def __init__(self, db):
        super().__init__(None)
        self.col = db.collection("cache")

    async def get(self, key: str) -> Optional[dict]:
        if key in self.mem:
            return self.mem[key]
        try:
            snap = await self.col.document(key).get()
            if snap.exists:
                self.mem[key] = unpack(snap.get("z"))
                return self.mem[key]
        except Exception as e:
            store_log.warning("cache read failed for %s: %s", key, e)
        return None

    async def put(self, key: str, value: dict) -> None:
        self.mem[key] = value
        blob = pack(value)
        if len(blob) > MAX_BLOB:
            store_log.warning("cache value for %s is %d bytes compressed; not cached", key, len(blob))
            return
        try:
            await self.col.document(key).set({"z": blob})
        except Exception as e:
            store_log.warning("cache write failed for %s: %s", key, e)


@dataclass
class CallResult:
    parsed: BaseModel
    cost_usd: float
    prompt_tokens: int
    completion_tokens: int
    latency_s: float
    cached: bool
    attempts: int


class LLMClient:
    def __init__(self, provider: Provider, cache: ResponseCache, budget: Budget, concurrency: Union[int, CallLimiter], retries: int):
        """`concurrency` is a fixed in-flight limit, or a CallLimiter that adapts it."""
        self.provider = provider
        self.cache = cache
        self.budget = budget
        self.limiter = concurrency if isinstance(concurrency, CallLimiter) else CallLimiter(concurrency, concurrency, concurrency)
        self.retries = retries

    def _key(self, req: LLMRequest) -> str:
        img = hashlib.sha256(req.image[0]).hexdigest() if req.image else ""
        raw = json.dumps([self.provider.name, req.model, req.system, req.user, req.schema.__name__, img, req.temperature, req.max_tokens, req.strong])
        return hashlib.sha256(raw.encode()).hexdigest()

    async def call(self, stage: str, req: LLMRequest, **tags) -> CallResult:
        key = self._key(req)
        hit = await self.cache.get(key)
        if hit:
            try:
                parsed = req.schema.model_validate_json(hit["text"])
                return CallResult(parsed, 0.0, hit["prompt_tokens"], hit["completion_tokens"], 0.0, True, 0)
            except ValidationError:
                pass
        async with self.limiter.slot():
            spent = 0.0
            last = "unknown error"
            for attempt in range(self.retries + 1):
                self.budget.check()
                t0 = time.perf_counter()
                with telemetry.span("model call {stage}", stage=stage, model=req.model, provider=self.provider.name, attempt=attempt, **tags):
                    try:
                        res = await self.provider.generate(req)
                    except ProviderError as e:
                        last = str(e)
                        if e.retryable:
                            self.limiter.backoff()
                        if not e.retryable or attempt == self.retries:
                            raise LLMError(last) from e
                        await asyncio.sleep(wait_seconds(attempt, e.retry_after))
                        continue
                await self.limiter.success()
                latency = time.perf_counter() - t0
                cost = res.cost_usd or 0.0
                self.budget.add(cost)
                spent += cost
                try:
                    parsed = req.schema.model_validate_json(res.text)
                except ValidationError as e:
                    last = f"invalid output: {str(e.errors()[0]['msg'])[:120]}"
                    await asyncio.sleep(0.5)
                    continue
                await self.cache.put(key, {"text": res.text, "prompt_tokens": res.prompt_tokens, "completion_tokens": res.completion_tokens})
                return CallResult(parsed, spent, res.prompt_tokens, res.completion_tokens, latency, False, attempt + 1)
            raise LLMError(last)

    async def embed(self, texts: list[str], model: str):
        self.budget.check()
        async with self.limiter.slot():
            try:
                res = await self.provider.embed(texts, model)
            except ProviderError as e:
                raise LLMError(str(e)) from e
        self.budget.add(res.cost_usd or 0.0)
        return res
