"""The single settings object. Every environment variable the service reads is declared here."""

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal, Optional

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]

# US$ per 1M tokens (input, output), used when a provider does not report a cost.
DEFAULT_PRICES: dict[str, tuple[float, float]] = {
    "gemini-3.5-flash-lite": (0.30, 2.50),
    "gemini-4-hydrogen": (1.50, 7.50),
    # Assumption to verify: US$1 per 1M text input tokens, US$20 per 1M audio output tokens.
    "gemini-3.8-flash-tts": (1.00, 20.00),
    # Assumption to verify: US$0.20 per 1M input tokens; embeddings have no output tokens.
    "gemini-embedding-2": (0.20, 0.0),
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore", case_sensitive=False)

    llm_provider: Literal["gemini", "openai_compatible", "recorded"] = "gemini"
    llm_base_url: str = "https://openrouter.ai/api/v1"
    llm_api_key_env: str = "OPENROUTER_API_KEY"
    gemini_api_key_env: str = "GEMINI_API_KEY"
    vertex_project: str = ""
    vertex_location: str = "global"
    vertex_models: str = ""
    resident_model: str = "gemini-3.5-flash-lite"
    strong_model: str = "gemini-4-hydrogen"
    strong_fallback_model: str = "gemini-3.5-flash-lite"
    embedding_model: str = ""
    tts_model: str = "gemini-3.8-flash-tts"
    react_concurrency: Optional[int] = None
    react_concurrency_start: int = 64
    react_concurrency_max: int = 96
    react_concurrency_min: int = 8
    run_cost_cap_usd: float = 1.00
    daily_cost_cap_usd: float = 10.0
    max_concurrent_runs: int = 3
    default_crowd_size: int = 300
    default_seed: int = 20261205
    min_crowd_size: int = 20
    max_crowd_size: int = 1000
    llm_retries: int = 4
    llm_timeout_s: float = 90.0
    persona_sample_path: Path = ROOT / "sim/data/personas_clean_sample.parquet"
    census_path: Path = ROOT / "sim/data/census2020_area_dwelling.json"
    run_log_dir: Optional[Path] = None
    cache_dir: Optional[Path] = None
    # Where the response cache, run documents, ledger, voice clips and personas live: local files or Firestore.
    store_backend: Literal["files", "firestore"] = "files"
    firestore_project: str = ""
    firestore_database: str = "(default)"
    max_text_chars: int = 8000
    max_image_bytes: int = 5_000_000
    model_prices: dict[str, tuple[float, float]] = Field(default_factory=lambda: dict(DEFAULT_PRICES))
    recorded_fixtures: Optional[Path] = None
    recorded_request_log: Optional[Path] = None
    logfire_token: Optional[str] = None

    @property
    def llm_api_key(self) -> str:
        return os.environ.get(self.llm_api_key_env, "")

    @property
    def gemini_api_key(self) -> str:
        return os.environ.get(self.gemini_api_key_env, "")

    def lookup_price(self, model: str) -> Optional[tuple[float, float]]:
        """Price for the full model id, else for its last path segment; None when neither is listed."""
        return self.model_prices.get(model) or self.model_prices.get(model.split("/")[-1])

    def price(self, model: str) -> tuple[float, float]:
        return self.lookup_price(model) or (0.0, 0.0)

    def unpriced_models(self) -> list[str]:
        configured = [self.resident_model, self.strong_model, self.embedding_model]
        return [m for m in dict.fromkeys(configured) if m and self.lookup_price(m) is None]


@lru_cache
def default_settings() -> Settings:
    return Settings()
