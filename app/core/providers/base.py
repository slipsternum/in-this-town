"""The one interface every model provider implements."""

from dataclasses import dataclass
from typing import Optional, Protocol

from pydantic import BaseModel


@dataclass
class LLMRequest:
    model: str
    system: str
    user: str
    schema: type[BaseModel]
    image: Optional[tuple[bytes, str]] = None
    temperature: float = 1.0
    max_tokens: int = 700
    strong: bool = False


@dataclass
class ProviderResult:
    """Raw JSON text that follows the request's schema, plus usage."""

    text: str
    prompt_tokens: int
    completion_tokens: int
    cost_usd: Optional[float] = None


@dataclass
class EmbedResult:
    vectors: list[list[float]]
    prompt_tokens: int
    cost_usd: Optional[float] = None


@dataclass
class SpeechResult:
    audio: bytes
    mime_type: str
    prompt_tokens: int
    completion_tokens: int
    cost_usd: Optional[float] = None


class ProviderError(Exception):
    """`status` is the provider's HTTP status when it gave one; 501 means the provider cannot do this at all."""

    def __init__(self, message: str, retryable: bool = False, retry_after: Optional[float] = None, status: Optional[int] = None):
        super().__init__(message)
        self.retryable = retryable
        self.retry_after = retry_after
        self.status = status


class Provider(Protocol):
    name: str

    async def generate(self, req: LLMRequest) -> ProviderResult:
        """One structured call: the returned text is JSON for req.schema."""

    async def embed(self, texts: list[str], model: str) -> EmbedResult:
        """Embed texts."""

    async def speak(self, prompt: str, voice: str, model: str, language: str, seed: int, style: Optional[str] = None) -> SpeechResult:
        """Speak the prompt in a prebuilt voice; with `style`, the prompt is the transcript alone and `style` directs its delivery.

        Raises ProviderError(retryable=False) when the provider cannot.
        """


def flat_schema(model: type[BaseModel]) -> dict:
    """Self-contained strict JSON schema: refs inlined, nullable unions as type lists, every property required."""
    root = model.model_json_schema()
    defs = root.get("$defs", {})

    def walk(node):
        if isinstance(node, list):
            return [walk(x) for x in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return walk(defs[node["$ref"].split("/")[-1]])
        out = {k: walk(v) for k, v in node.items() if k not in ("title", "default", "$defs", "properties")}
        if "properties" in node:
            out["properties"] = {name: walk(spec) for name, spec in node["properties"].items()}
        if "anyOf" in out:
            kinds = [x for x in out["anyOf"] if x.get("type") != "null"]
            if len(kinds) == 1 and len(out["anyOf"]) == 2 and isinstance(kinds[0].get("type"), str):
                merged = {**kinds[0], "type": [kinds[0]["type"], "null"]}
                if "enum" in merged:
                    merged["enum"] = merged["enum"] + [None]
                if "description" in out:
                    merged["description"] = out["description"]
                return merged
        if out.get("type") == "object":
            out["additionalProperties"] = False
            out["required"] = list(out.get("properties", {}))
        return out

    return walk(root)
