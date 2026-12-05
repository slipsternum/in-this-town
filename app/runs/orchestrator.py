"""Run orchestrator: composes the feature stages and writes the run log."""

import asyncio
import time
from datetime import datetime, timezone
from typing import Optional

import numpy as np

from app.analyse import analyse
from app.compare import compare
from app.core.cost import Budget, CostCapReached, DailyLedger, Usage
from app.core.llm import LLMClient, LLMError, ResponseCache
from app.core.providers import Provider
from app.core.limiter import react_limiter
from app.core.runlog import STAGES, Concurrency, StageInfo
from app.core.settings import Settings
from app.crowd import build_entries, planning_areas, sample_crowd, sample_plan
from app.findings import write_findings
from app.ingest import finalise, ingest
from app.react import react_all
from app.scene import choose_scene
from app.themes import name_themes

from .store import Run, RunStore


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


class StageTimer:
    """Marks a stage running, times it, and writes usage into the log section on exit."""

    def __init__(self, run: Run, name: str, model: Optional[str] = None):
        self.run, self.name, self.model = run, name, model
        self.usage = Usage()
        self.note: Optional[str] = None

    def __enter__(self):
        self.info: StageInfo = self.run.log.stages[self.name]
        self.info.status, self.info.started_at, self.info.model = "running", now(), self.model
        self.t0 = time.perf_counter()
        self.run.emit("stage", {"stage": self.name, "status": "running"})
        return self

    def __exit__(self, exc_type, exc, tb):
        i = self.info
        i.seconds = round(time.perf_counter() - self.t0, 3)
        u = self.usage
        i.calls, i.cached_calls, i.prompt_tokens, i.completion_tokens, i.cost_usd = u.calls, u.cached_calls, u.prompt_tokens, u.completion_tokens, round(u.cost_usd, 6)
        i.note = self.note or (f"{exc_type.__name__}: {str(exc)[:200]}" if exc_type else None)
        i.status = "failed" if exc_type else "done"
        self.run.emit("stage", {"stage": self.name, **i.model_dump(mode="json")})
        return False


async def strong_call(settings: Settings, st: StageTimer, call):
    """Run `call(model)` on the strong model; if it fails after its retries, run it once on the fallback model and say so on the stage."""
    try:
        return await call(settings.strong_model)
    except LLMError as e:
        fallback = settings.strong_fallback_model
        if not fallback or fallback == settings.strong_model:
            raise
        st.info.model = fallback
        st.note = f"{settings.strong_model} failed ({str(e)[:80]}); {fallback} wrote this"
        return await call(fallback)


async def execute(run: Run, settings: Settings, provider: Provider, cache: ResponseCache, store: RunStore, ledger: DailyLedger) -> None:
    log = run.log
    budget = Budget(settings.run_cost_cap_usd, ledger)
    limiter = react_limiter(settings.react_concurrency, settings.react_concurrency_start, settings.react_concurrency_min, settings.react_concurrency_max)
    llm = LLMClient(provider, cache, budget, limiter, settings.llm_retries)
    t0 = time.perf_counter()
    log.status = "running"
    run.emit("status", {"status": "running"})
    capped = False
    try:
        previous = await store.log(log.previous_run_id) if log.previous_run_id else None
        n, seed = log.request.n, log.request.seed

        areas = planning_areas(settings)
        with StageTimer(run, "ingest", settings.strong_model) as st:
            res = await strong_call(settings, st, lambda m: ingest(llm, m, run.text, run.image, log.request.audience_note, areas, log.request.sender, log.request.source))
            st.usage.add(res)
            req = log.request
            issuer = " ".join(x for x in (req.sender, run.text) if x)
            log.brief = finalise(res.parsed, areas, req.areas, req.stakes, previous.brief if previous else None, req.scope, issuer)  # type: ignore[arg-type]
            n_draw, note = (n, None) if previous else sample_plan(settings, n, log.brief.reach.planning_areas)
            if not previous:
                log.brief.reach.note = note
            run.emit("brief", {"brief": log.brief.model_dump(mode="json")})
        announcement = run.text or log.brief.message_text

        # A failure in the scene stage leaves `scene` null; the run continues. A rerun keeps the previous run's scene.
        if previous and previous.scene:
            log.scene = previous.scene
            log.stages["scene"].status = "skipped"
            log.stages["scene"].note = "copied from the previous run"
            run.emit("scene", {"scene": log.scene.model_dump(mode="json")})
        else:
            try:
                with StageTimer(run, "scene", settings.resident_model) as st:
                    log.scene, res = await choose_scene(llm, settings.resident_model, log.brief)
                    st.usage.add(res)
                    run.emit("scene", {"scene": log.scene.model_dump(mode="json")})
            except Exception:
                log.scene = None

        with StageTimer(run, "sample") as st:
            st.note = note
            crowd = await asyncio.to_thread(sample_crowd, settings, n_draw, seed, [r.persona_uuid for r in previous.residents] if previous else None, log.brief.reach.planning_areas)
            log.residents = build_entries(crowd, log.brief, seed, previous.residents if previous else None, with_cards=False)
            run.emit("crowd", {"residents": [r.model_dump(mode="json", exclude={"card"}) for r in log.residents]})

        with StageTimer(run, "cards"):
            log.residents = build_entries(crowd, log.brief, seed, previous.residents if previous else None)

        with StageTimer(run, "react", settings.resident_model) as st:
            async def on_resident(e):
                run.emit("resident", {"resident": e.model_dump(mode="json", exclude={"card"})})

            limiter.mark()
            try:
                st.usage, capped = await react_all(llm, settings.resident_model, log.residents, announcement, on_resident)
            finally:
                st.info.concurrency = Concurrency(**vars(limiter.stats()))
            if capped:
                st.note = "cost cap reached; remaining residents were not asked"

        if any(e.status == "done" for e in log.residents):
            # A failure in analyse or findings leaves that stage `failed` with its note and the run completes without that section.
            try:
                with StageTimer(run, "analyse"):
                    embedder = None
                    if settings.embedding_model:
                        async def embedder(texts):
                            r = await llm.embed(texts, settings.embedding_model)
                            return np.asarray(r.vectors)

                    log.analysis = await analyse(log.residents, seed, embedder, settings.embedding_model, [k.id for k in log.brief.stakes])
                    run.emit("analysis", {"analysis": log.analysis.model_dump(mode="json"), "themes": {e.id: e.theme_id for e in log.residents if e.theme_id}})
            except CostCapReached:
                raise
            except Exception:
                log.analysis = None
                for e in log.residents:
                    e.theme_id = None

            # A failed or cost-capped naming call leaves that theme's name and summary null; the run continues.
            if not capped and log.analysis and any(t.label != "Other reasons" for t in log.analysis.themes):
                try:
                    with StageTimer(run, "themes", settings.resident_model) as st:
                        st.usage, capped = await name_themes(llm, settings.resident_model, log.brief, log.analysis, log.residents)
                        if capped:
                            st.note = "cost cap reached; remaining themes were not named"
                        run.emit("themes", {"themes": [{"id": t.id, "name": t.name, "summary": t.summary} for t in log.analysis.themes]})
                except Exception:
                    pass

            if not capped and log.analysis:
                try:
                    with StageTimer(run, "findings", settings.strong_model) as st:
                        log.findings, res = await strong_call(settings, st, lambda m: write_findings(llm, m, log.brief, announcement, log.analysis))
                        st.usage.add(res)
                        run.emit("findings", {"findings": log.findings.model_dump(mode="json")})
                except CostCapReached:
                    capped = True
                except Exception:
                    log.findings = None

            if previous:
                with StageTimer(run, "compare"):
                    log.compare = compare(previous.run_id, previous.residents, log.residents, seed)
                    run.emit("compare", {"compare": log.compare.model_dump(mode="json")})
        log.status = "stopped_cost_cap" if capped else "completed"
    except CostCapReached:
        log.status = "stopped_cost_cap"
    except Exception as e:
        log.status, log.error = "failed", f"{type(e).__name__}: {str(e)[:300]}"
        run.emit("error", {"error": log.error})
    finally:
        for name in STAGES:
            if log.stages[name].status == "pending":
                log.stages[name].status = "skipped"
        s = log.stages.values()
        log.totals.seconds = round(time.perf_counter() - t0, 3)
        log.totals.cost_usd = round(sum(i.cost_usd for i in s), 6)
        log.totals.calls = sum(i.calls for i in s)
        log.totals.prompt_tokens = sum(i.prompt_tokens for i in s)
        log.totals.completion_tokens = sum(i.completion_tokens for i in s)
        log.finished_at = now()
        await store.persist(log)
        run.emit("done", {"status": log.status, "totals": log.totals.model_dump(mode="json")})
