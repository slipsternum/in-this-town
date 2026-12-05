"""HTTP routes for the run lifecycle."""

import asyncio
import base64
import binascii
import json
import uuid
from typing import Optional, get_args

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse
from pydantic import ValidationError

from app.core.cost import CostCapReached, DailyLedger, FirestoreLedger
from app.core.firestore import client
from app.core.llm import FirestoreResponseCache, LLMError, ResponseCache
from app.core.providers import Provider
from app.core.runlog import STAGES, ReachScope, RunConfig, RunLog, RunRequest, SenderStake, StageInfo
from app.core.settings import Settings

from app.crowd import planning_areas
from app.ingest import match_areas
from app.ingest.service import MAX_STAKES
from app.voice import SpeechError, VoiceClips

from .audience import preview
from .orchestrator import execute, now
from .replay import replay
from .store import FirestoreRunStore, Run, RunStore

MAGIC = {b"\x89PNG": "image/png", b"\xff\xd8\xff": "image/jpeg", b"RIFF": "image/webp"}


def sniff_image(data: bytes) -> Optional[str]:
    return next((m for k, m in MAGIC.items() if data.startswith(k)), None)


def build_router(settings: Settings, provider: Provider) -> APIRouter:
    router = APIRouter()
    db = client(settings) if settings.store_backend == "firestore" else None
    cache = FirestoreResponseCache(db) if db else ResponseCache(settings.cache_dir)
    store = FirestoreRunStore(db) if db else RunStore(settings.run_log_dir)
    ledger = FirestoreLedger(db) if db else DailyLedger(settings.run_log_dir / "ledger.json" if settings.run_log_dir else None)
    voices = VoiceClips(settings, provider, ledger, db)
    allowed_areas = planning_areas(settings)

    async def read_input(request: Request) -> dict:
        ctype = request.headers.get("content-type", "")
        if ctype.startswith("multipart/form-data") or ctype.startswith("application/x-www-form-urlencoded"):
            form = await request.form()
            body = {k: v for k, v in form.items() if isinstance(v, str)}
            up = form.get("image")
            if up is not None and not isinstance(up, str):
                body["image_bytes"] = await up.read(settings.max_image_bytes + 1)
            return body
        try:
            body = await request.json()
        except Exception:
            raise HTTPException(422, "body must be JSON or a multipart form")
        if not isinstance(body, dict):
            raise HTTPException(422, "body must be a JSON object")
        if body.get("image_base64"):
            try:
                body["image_bytes"] = base64.b64decode(body["image_base64"], validate=True)
            except (binascii.Error, ValueError):
                raise HTTPException(422, "image_base64 is not valid base64")
        return body

    def parse_reach(body: dict) -> tuple[Optional[list[str]], Optional[list[SenderStake]]]:
        """The sender's optional areas (checked against the persona sample) and stakes."""

        def as_list(key: str) -> Optional[list]:
            v = body.get(key)
            if isinstance(v, str) and v.strip().startswith("["):  # a multipart form carries lists as JSON text
                try:
                    v = json.loads(v)
                except ValueError:
                    raise HTTPException(422, f"{key} must be a JSON list")
            if v in (None, "", []):
                return None
            if not isinstance(v, list):
                raise HTTPException(422, f"{key} must be a list")
            return v

        areas, stakes = as_list("areas"), as_list("stakes")
        if areas is not None:
            if not all(isinstance(a, str) for a in areas):
                raise HTTPException(422, "areas must be a list of planning area names")
            areas, unknown = match_areas(areas, allowed_areas)
            if unknown:
                raise HTTPException(422, f"unknown planning areas: {', '.join(unknown)}")
        if stakes is None:
            return areas, None
        if len(stakes) > MAX_STAKES:
            raise HTTPException(422, f"stakes must be a list of at most {MAX_STAKES}")
        try:
            parsed = [SenderStake.model_validate(s) for s in stakes]
        except ValidationError as e:
            raise HTTPException(422, f"invalid stake: {e.errors()[0]['loc']} {e.errors()[0]['msg']}")
        if len({s.id for s in parsed}) != len(parsed):
            raise HTTPException(422, "stake ids must be unique")
        return areas, parsed

    def to_int(body: dict, key: str) -> Optional[int]:
        v = body.get(key)
        if v in (None, ""):
            return None
        try:
            return int(v)
        except (TypeError, ValueError):
            raise HTTPException(422, f"{key} must be an integer")

    def parse_origin(body: dict) -> tuple[Optional[str], Optional[str]]:
        """The optional issuer and source lines, which help the brief place the announcement."""
        out = []
        for key, cap in (("sender", 200), ("source", 400)):
            v = body.get(key)
            if v is not None and not isinstance(v, str):
                raise HTTPException(422, f"{key} must be a string")
            v = " ".join((v or "").split()) or None
            if v and len(v) > cap:
                raise HTTPException(422, f"{key} is longer than {cap} characters")
            out.append(v)
        return out[0], out[1]

    def parse_message(body: dict) -> tuple[Optional[str], Optional[str], Optional[tuple[bytes, str]]]:
        """The validated text, audience note and (bytes, mime) image of a request."""
        text = (body.get("text") or "").strip() or None
        note = (body.get("audience_note") or "").strip() or None
        image = body.get("image_bytes")
        if not text and not image:
            raise HTTPException(422, "provide text, an image, or both")
        if text and len(text) > settings.max_text_chars:
            raise HTTPException(422, f"text is longer than {settings.max_text_chars} characters")
        if note and len(note) > 500:
            raise HTTPException(422, "audience_note is longer than 500 characters")
        img = None
        if image:
            if len(image) > settings.max_image_bytes:
                raise HTTPException(422, "image is too large")
            mime = sniff_image(image)
            if not mime:
                raise HTTPException(422, "image must be PNG, JPEG or WebP")
            img = (image, mime)
        return text, note, img

    @router.post("/audience")
    async def audience(request: Request):
        await ledger.refresh()
        if ledger.spent >= settings.daily_cost_cap_usd:
            raise HTTPException(429, f"the daily spend limit of ${settings.daily_cost_cap_usd:.2f} has been reached; try again tomorrow (UTC)")
        body = await read_input(request)
        text, note, img = parse_message(body)
        n, seed = to_int(body, "n"), to_int(body, "seed")
        n = settings.default_crowd_size if n is None else n
        seed = settings.default_seed if seed is None else seed
        if not settings.min_crowd_size <= n <= settings.max_crowd_size:
            raise HTTPException(422, f"n must be between {settings.min_crowd_size} and {settings.max_crowd_size}")
        try:
            sender, source = parse_origin(body)
            return JSONResponse(await preview(settings, provider, cache, ledger, text, img, note, n, seed, sender, source))
        except CostCapReached:
            raise HTTPException(429, f"the daily spend limit of ${settings.daily_cost_cap_usd:.2f} has been reached; try again tomorrow (UTC)")
        except LLMError as e:
            raise HTTPException(502, f"the announcement could not be read: {str(e)[:200]}")

    @router.post("/runs", status_code=202)
    async def create_run(request: Request):
        await ledger.refresh()
        if ledger.spent >= settings.daily_cost_cap_usd:
            raise HTTPException(429, f"the daily spend limit of ${settings.daily_cost_cap_usd:.2f} has been reached; try again tomorrow (UTC)")
        if sum(not r.finished for r in store.runs.values()) >= settings.max_concurrent_runs:
            raise HTTPException(429, f"{settings.max_concurrent_runs} runs are already in progress; try again when one finishes")
        body = await read_input(request)
        text, note, img = parse_message(body)
        sender, source = parse_origin(body)

        areas, stakes = parse_reach(body)
        scope = body.get("scope") or None
        if scope is not None and scope not in get_args(ReachScope):
            raise HTTPException(422, f"scope must be one of {', '.join(get_args(ReachScope))}")
        if scope and areas and scope != "areas":
            raise HTTPException(422, "areas can only be given with scope areas")
        n, seed, prev_id = to_int(body, "n"), to_int(body, "seed"), body.get("previous_run_id") or None
        if prev_id and (areas or stakes or scope):
            raise HTTPException(422, "a rerun reuses the previous run's areas and stakes; omit them")
        previous = None
        if prev_id:
            previous = await store.log(prev_id)
            if previous is None:
                raise HTTPException(404, "previous_run_id not found")
            if previous.status not in ("completed", "stopped_cost_cap"):
                raise HTTPException(422, "previous run has not finished")
            if (n is not None and n != previous.request.n) or (seed is not None and seed != previous.request.seed):
                raise HTTPException(422, "a rerun reuses the previous run's residents; omit n and seed or repeat the previous values")
            n, seed = previous.request.n, previous.request.seed
        else:
            n = settings.default_crowd_size if n is None else n
            seed = settings.default_seed if seed is None else seed
            if not settings.min_crowd_size <= n <= settings.max_crowd_size:
                raise HTTPException(422, f"n must be between {settings.min_crowd_size} and {settings.max_crowd_size}")

        log = RunLog(
            run_id=uuid.uuid4().hex[:12],
            kind="rerun" if previous else "base",
            previous_run_id=prev_id,
            created_at=now(),
            request=RunRequest(text=text, has_image=img is not None, audience_note=note, sender=sender, source=source, n=n, seed=seed, previous_run_id=prev_id, areas=areas, stakes=stakes, scope="areas" if areas else scope),
            config=RunConfig(
                provider=provider.name,
                resident_model=settings.resident_model,
                strong_model=settings.strong_model,
                cost_cap_usd=settings.run_cost_cap_usd,
                concurrency=settings.react_concurrency or settings.react_concurrency_start,
            ),
            stages={s: StageInfo() for s in STAGES},
        )
        run = Run(log=log, text=text, image=img)
        store.add(run)
        run.task = asyncio.create_task(execute(run, settings, provider, cache, store, ledger))
        return {"run_id": log.run_id, "status": log.status, "events_url": f"/runs/{log.run_id}/events", "run_url": f"/runs/{log.run_id}"}

    async def find(run_id: str) -> RunLog:
        log = await store.log(run_id)
        if log is None:
            raise HTTPException(404, "run not found")
        return log

    @router.get("/runs")
    async def list_runs():
        return JSONResponse(await store.summaries())

    @router.get("/runs/{run_id}")
    async def get_run(run_id: str):
        return JSONResponse((await find(run_id)).model_dump(mode="json"))

    @router.get("/runs/{run_id}/compare")
    async def get_compare(run_id: str):
        log = await find(run_id)
        if log.kind != "rerun":
            raise HTTPException(404, "this run is not a rerun")
        if log.compare is None:
            raise HTTPException(409, f"comparison not available (run status: {log.status})")
        return JSONResponse(log.compare.model_dump(mode="json"))

    @router.get("/runs/{run_id}/events")
    async def get_events(run_id: str, request: Request):
        run = store.get(run_id)
        if run is None:
            run = replay(await find(run_id))

        async def stream():
            try:
                i = int(request.headers.get("last-event-id", "-1")) + 1
            except ValueError:
                i = 0
            while True:
                waiter = run.notify
                while i < len(run.events):
                    e = run.events[i]
                    yield f"id: {e['id']}\nevent: {e['event']}\ndata: {json.dumps(e['data'], ensure_ascii=False)}\n\n"
                    i += 1
                if run.finished and i >= len(run.events):
                    return
                try:
                    await asyncio.wait_for(waiter.wait(), 15)
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"

        return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})

    def voice_error(status: int, code: str, detail: str) -> JSONResponse:
        """Voice failures carry a stable `code` beside `detail` for the page to map to its own copy."""
        return JSONResponse({"detail": detail, "code": code}, status_code=status)

    @router.get("/runs/{run_id}/residents/{resident_id}/voice")
    async def get_voice(run_id: str, resident_id: str):
        log = await store.log(run_id)
        if log is None:
            return voice_error(404, "run_not_found", "run not found")
        resident = next((r for r in log.residents if r.id == resident_id), None)
        if resident is None:
            return voice_error(404, "resident_not_found", "resident not found")
        if not resident.reaction:
            return voice_error(409, "no_reaction", "this resident has no reaction yet")
        clip = await voices.cached(run_id, resident_id)
        if clip is None:
            await ledger.refresh()
            if ledger.spent >= settings.daily_cost_cap_usd:
                return voice_error(429, "daily_cap", f"the daily spend limit of ${settings.daily_cost_cap_usd:.2f} has been reached; try again tomorrow (UTC)")
            try:
                clip = await voices.clip(run_id, resident)
            except SpeechError as e:
                return voice_error(503, e.code, f"speech is unavailable: {e}")
        return Response(clip.audio, media_type=clip.mime_type, headers={"Cache-Control": "public, max-age=31536000, immutable"})

    @router.get("/health")
    @router.get("/healthz")
    async def health():
        """Liveness. Cloud Run reserves /healthz at its front end, so the deployed service answers on /health."""
        return {"status": "ok"}

    return router
