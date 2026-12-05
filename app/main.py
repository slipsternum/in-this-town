"""FastAPI entry point: API routes plus the static placeholder page."""

from pathlib import Path
from typing import Optional

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.core import logging as telemetry
from app.core.providers import make_provider
from app.core.settings import Settings
from app.runs import build_router
from app.crowd.service import strata
from sim.crowd import dwelling_mix, pool

WEB = Path(__file__).resolve().parents[1] / "web"


def create_app(settings: Optional[Settings] = None) -> FastAPI:
    settings = settings or Settings()
    unpriced = settings.unpriced_models()
    if unpriced and settings.llm_provider != "recorded":
        raise RuntimeError(f"no price for model(s) {', '.join(unpriced)}; add them to MODEL_PRICES so the cost caps apply")
    if settings.store_backend == "firestore":
        strata(settings)
    else:
        pool(settings.persona_sample_path)
    dwelling_mix(settings.census_path)
    app = FastAPI(title="Crowd preview")
    app.include_router(build_router(settings, make_provider(settings)))
    app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
    telemetry.setup(settings, app)
    return app


def app_factory() -> FastAPI:
    return create_app()
