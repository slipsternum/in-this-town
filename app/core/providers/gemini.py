"""Gemini API directly through the google-genai SDK (the production path)."""

import asyncio
import base64
import re
from typing import Optional

from google import genai
from google.genai import errors, types

from app.core.settings import Settings

from .base import EmbedResult, LLMRequest, ProviderError, ProviderResult, SpeechResult

RETRYABLE = (429, 500, 502, 503, 504)


def _retry_after(e: Exception) -> Optional[float]:
    m = re.search(r"retry in ([\d.]+)s|retryDelay\W+(\d+)s", str(e))
    return float(m.group(1) or m.group(2)) if m else None


def _error(e: errors.APIError) -> ProviderError:
    code = getattr(e, "code", 0) or 0
    return ProviderError(f"Gemini {code}: {str(e)[:160]}", retryable=code in RETRYABLE, retry_after=_retry_after(e))


class GeminiProvider:
    name = "gemini"

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        http = types.HttpOptions(timeout=int(settings.llm_timeout_s * 1000))
        self.client = genai.Client(api_key=settings.gemini_api_key, http_options=http) if settings.gemini_api_key else None
        # Vertex AI: billed to the Cloud project, authenticated by the runtime's service account.
        speech_http = types.HttpOptions(api_version="v1beta", timeout=int(settings.llm_timeout_s * 1000))
        self.speech_client = genai.Client(api_key=settings.gemini_api_key, http_options=speech_http) if settings.gemini_api_key else None
        self.vertex = genai.Client(vertexai=True, project=settings.vertex_project, location=settings.vertex_location, http_options=http) if settings.vertex_project else None
        self.vertex_models = {m.strip() for m in settings.vertex_models.split(",") if m.strip()}

    def _client(self, model: str) -> genai.Client:
        """Vertex AI for the models it is configured to serve (all models when the list is empty), else the API key."""
        if self.vertex and (not self.vertex_models or model in self.vertex_models or not self.client):
            return self.vertex
        return self.client

    async def generate(self, req: LLMRequest) -> ProviderResult:
        parts: list = [req.user]
        if req.image:
            data, mime = req.image
            parts.insert(0, types.Part.from_bytes(data=data, mime_type=mime))
        config = types.GenerateContentConfig(
            system_instruction=req.system,
            response_mime_type="application/json",
            response_json_schema=req.schema.model_json_schema(),
            temperature=req.temperature,
            max_output_tokens=req.max_tokens,
            thinking_config=types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW) if req.strong else None,
        )
        try:
            resp = await self._client(req.model).aio.models.generate_content(model=req.model, contents=parts, config=config)
        except errors.APIError as e:
            raise _error(e) from e
        except Exception as e:
            raise ProviderError(type(e).__name__, retryable=True) from e
        u = resp.usage_metadata
        pt = (u.prompt_token_count or 0) if u else 0
        ct = ((u.candidates_token_count or 0) + (u.thoughts_token_count or 0)) if u else 0
        pin, pout = self.settings.price(req.model)
        return ProviderResult(text=resp.text or "", prompt_tokens=pt, completion_tokens=ct, cost_usd=(pt * pin + ct * pout) / 1e6)

    async def embed(self, texts: list[str], model: str) -> EmbedResult:
        # One Content per text: a bare list of strings is read as the parts of a single input and yields one vector.
        contents = [types.Content(parts=[types.Part(text=t)]) for t in texts]
        client = self._client(model)
        try:
            # The API accepts at most 100 inputs per request; the batches go out together and come back in order.
            batches = await asyncio.gather(*(client.aio.models.embed_content(model=model, contents=contents[i : i + 100]) for i in range(0, len(contents), 100)))
        except errors.APIError as e:
            raise _error(e) from e
        vectors = [list(e.values or []) for resp in batches for e in resp.embeddings or []]
        tokens = sum(len(t) for t in texts) // 4
        return EmbedResult(vectors=vectors, prompt_tokens=tokens, cost_usd=tokens * self.settings.price(model)[0] / 1e6)

    async def speak(self, prompt: str, voice: str, model: str, language: str, seed: int, style: Optional[str] = None) -> SpeechResult:
        """Text-to-speech through the Interactions API (v1beta), which the API key serves."""
        if not self.speech_client:
            raise ProviderError("speech needs GEMINI_API_KEY; it is not available through Vertex AI", status=501)
        if style:
            annotation = {"type": "speech_metadata", "style": style, "start_index": 0, "end_index": len(prompt.encode())}
            content = [{"type": "text", "text": prompt, "annotations": [annotation]}]
        else:
            content = prompt
        try:
            r = await self.speech_client.aio.interactions.create(
                model=model,
                input=content,
                response_format={"type": "audio", "mime_type": "audio/mp3"},
                generation_config={"seed": seed, "speech_config": {"speakers": [{"voice": voice, "language": language}]}},
            )
            part = r.steps[0].content[0]
            audio = base64.b64decode(part.data)
        except (IndexError, AttributeError, TypeError, ValueError) as e:
            raise ProviderError(f"no audio in the speech response ({type(e).__name__})") from e
        except Exception as e:
            code = getattr(e, "status_code", None)
            if code is None:
                raise ProviderError(type(e).__name__, retryable=True) from e
            raise ProviderError(f"Gemini {code}: {str(e)[:160]}", retryable=code in RETRYABLE, retry_after=_retry_after(e), status=code) from e
        pt, ct = r.usage.total_input_tokens or 0, r.usage.total_output_tokens or 0
        pin, pout = self.settings.price(model)
        return SpeechResult(audio=audio, mime_type="audio/mpeg" if "mp3" in (part.mime_type or "mp3") else part.mime_type.split(";")[0], prompt_tokens=pt, completion_tokens=ct, cost_usd=(pt * pin + ct * pout) / 1e6)
