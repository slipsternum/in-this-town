"""Any OpenAI-compatible endpoint (OpenRouter, APIYI, ...) through the openai SDK, with strict JSON-schema output."""

import base64
from typing import Optional

import openai
from openai import AsyncOpenAI

from app.core.settings import Settings

from .base import EmbedResult, LLMRequest, ProviderError, ProviderResult, SpeechResult, flat_schema


class OpenAICompatibleProvider:
    name = "openai_compatible"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self.client = AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key, timeout=settings.llm_timeout_s, max_retries=0)

    async def generate(self, req: LLMRequest) -> ProviderResult:
        content: list | str = req.user
        if req.image:
            data, mime = req.image
            url = f"data:{mime};base64,{base64.b64encode(data).decode()}"
            content = [{"type": "text", "text": req.user}, {"type": "image_url", "image_url": {"url": url}}]
        body: dict = {"usage": {"include": True}}
        if req.strong:
            body["reasoning"] = {"effort": "low"}
        try:
            resp = await self.client.chat.completions.create(
                model=req.model,
                messages=[{"role": "system", "content": req.system}, {"role": "user", "content": content}],
                response_format={"type": "json_schema", "json_schema": {"name": req.schema.__name__, "strict": True, "schema": flat_schema(req.schema)}},
                max_tokens=req.max_tokens,
                temperature=req.temperature,
                extra_body=body,
            )
        except (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError) as e:
            raise ProviderError(type(e).__name__, retryable=True) from e
        except openai.APIStatusError as e:
            raise ProviderError(f"{type(e).__name__} {e.status_code}: {str(e)[:160]}", retryable=e.status_code >= 500) from e
        u = resp.usage
        pt, ct = (u.prompt_tokens, u.completion_tokens) if u else (0, 0)
        reported = float((u.model_extra or {}).get("cost") or 0.0) if u else 0.0
        pin, pout = self.settings.price(req.model)
        cost = reported if reported > 0 else (pt * pin + ct * pout) / 1e6
        return ProviderResult(text=resp.choices[0].message.content or "", prompt_tokens=pt, completion_tokens=ct, cost_usd=cost)

    async def embed(self, texts: list[str], model: str) -> EmbedResult:
        try:
            resp = await self.client.embeddings.create(model=model, input=texts)
        except (openai.RateLimitError, openai.APITimeoutError, openai.APIConnectionError) as e:
            raise ProviderError(type(e).__name__, retryable=True) from e
        except openai.APIStatusError as e:
            raise ProviderError(f"{type(e).__name__} {e.status_code}", retryable=False) from e
        vectors = [d.embedding for d in sorted(resp.data, key=lambda d: d.index)]
        tokens = resp.usage.prompt_tokens if resp.usage else sum(len(t) for t in texts) // 4
        return EmbedResult(vectors=vectors, prompt_tokens=tokens, cost_usd=tokens * self.settings.price(model)[0] / 1e6)

    async def speak(self, prompt: str, voice: str, model: str, language: str, seed: int, style: Optional[str] = None) -> SpeechResult:
        raise ProviderError("speech is not supported by the openai_compatible provider; use LLM_PROVIDER=gemini", status=501)
