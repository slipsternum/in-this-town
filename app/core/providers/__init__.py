from app.core.settings import Settings

from .base import EmbedResult, LLMRequest, Provider, ProviderError, ProviderResult, SpeechResult


def make_provider(settings: Settings) -> Provider:
    """Select the implementation by LLM_PROVIDER: gemini, openai_compatible or recorded."""
    if settings.llm_provider == "gemini":
        from .gemini import GeminiProvider

        return GeminiProvider(settings)
    if settings.llm_provider == "openai_compatible":
        from .openai_compatible import OpenAICompatibleProvider

        return OpenAICompatibleProvider(settings)
    from .recorded import RecordedProvider

    return RecordedProvider(settings)


__all__ = ["EmbedResult", "LLMRequest", "Provider", "ProviderError", "ProviderResult", "SpeechResult", "make_provider"]
