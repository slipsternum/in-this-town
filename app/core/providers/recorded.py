"""Provider that replays recorded responses from a fixtures directory (settings.recorded_fixtures).

Layout:
  ingest.json    one Brief object, or a list of them
  react.json     {"responses": [reaction, ...], "rules": [{"contains": "text", "response": reaction}, ...]}
  findings.json  one FindingsOut object
  meta.json      optional {"cost_usd": 0.001} charged per call
A reaction is picked by the first rule whose text appears in the prompt, else by a hash of the prompt.
If settings.recorded_request_log is set, every request is appended to it as a JSON line.
"""

import hashlib
import json
from typing import Optional

from app.core.settings import Settings

from .base import EmbedResult, LLMRequest, ProviderError, ProviderResult, SpeechResult

KINDS = {"Brief": "ingest", "SceneOut": "scene", "ReactionOut": "react", "FindingsOut": "findings", "ThemeNameOut": "themes"}


class RecordedProvider:
    name = "recorded"

    def __init__(self, settings: Settings) -> None:
        if not settings.recorded_fixtures:
            raise ValueError("RECORDED_FIXTURES must be set for the recorded provider")
        self.dir = settings.recorded_fixtures
        self.log = settings.recorded_request_log
        meta = self.dir / "meta.json"
        self.cost = json.loads(meta.read_text()).get("cost_usd", 0.0) if meta.exists() else 0.0

    def _load(self, name: str):
        return json.loads((self.dir / f"{name}.json").read_text())

    async def generate(self, req: LLMRequest) -> ProviderResult:
        kind = KINDS.get(req.schema.__name__)
        if kind is None:
            raise ProviderError(f"no recorded fixture for {req.schema.__name__}")
        if self.log:
            with self.log.open("a") as f:
                f.write(json.dumps({"kind": kind, "model": req.model, "system": req.system, "user": req.user, "has_image": req.image is not None,
                                    "schema": req.schema.model_json_schema()}) + "\n")
        h = int(hashlib.sha256(req.user.encode()).hexdigest(), 16)
        data = self._load(kind)
        if kind == "react":
            hit = next((r["response"] for r in data.get("rules", []) if r["contains"] in req.user), None)
            out = hit if hit is not None else data["responses"][h % len(data["responses"])]
        elif kind == "ingest" and isinstance(data, list):
            out = data[h % len(data)]
        else:
            out = data
        text = json.dumps(out)
        return ProviderResult(text=text, prompt_tokens=len(req.system + req.user) // 4, completion_tokens=len(text) // 4, cost_usd=self.cost)

    async def embed(self, texts: list[str], model: str) -> EmbedResult:
        vecs = [[b / 255 for b in hashlib.sha256(t.encode()).digest()[:16]] for t in texts]
        return EmbedResult(vectors=vecs, prompt_tokens=0, cost_usd=0.0)

    async def speak(self, prompt: str, voice: str, model: str, language: str, seed: int, style: Optional[str] = None) -> SpeechResult:
        if self.log:
            with self.log.open("a") as f:
                f.write(json.dumps({"kind": "speech", "model": model, "voice": voice, "language": language, "seed": seed, "prompt": prompt, "style": style}) + "\n")
        audio = b"ID3recorded-speech:" + hashlib.sha256(f"{voice}\n{prompt}".encode()).digest()
        return SpeechResult(audio=audio, mime_type="audio/mpeg", prompt_tokens=len(prompt) // 4, completion_tokens=100, cost_usd=self.cost)
