"""Spoken reactions: generated once per (run, resident), kept in Firestore, on disk when a directory is given, else in memory."""

import asyncio
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

from app.core import logging as telemetry
from app.core.cost import DailyLedger
from app.core.firestore import log as store_log
from app.core.providers import Provider, ProviderError, SpeechResult
from app.core.retry import wait_seconds
from app.core.runlog import ResidentEntry
from app.core.settings import Settings

from .audio import expected_seconds, mp3_seconds
from .direction import LANGUAGE, SEED, voice_prompt

EXTENSIONS = {"audio/mpeg": "mp3", "audio/wav": "wav"}
# Firestore caps a document at 1 MiB; a larger clip is written to the bucket and the document points to it.
MAX_INLINE_AUDIO = 900_000


# Clean clips measured 2.4 to 3.6 words a second; a clip that also speaks the 66-word direction drops to 1.0 to 1.7
# words of transcript a second. The limit sits at 2.0: a false alarm costs one extra call, a miss plays the direction.
LIMIT_FACTOR = 1.25
MIN_LIMIT_S = 4.0


def clip_check(audio: bytes, mime_type: str, transcript: str) -> tuple[Optional[float], float]:
    """The clip's length (None when it cannot be read) and the longest length accepted for the transcript."""
    seconds = mp3_seconds(audio) if mime_type == "audio/mpeg" else None
    return seconds, max(LIMIT_FACTOR * expected_seconds(transcript), MIN_LIMIT_S)


class SpeechError(Exception):
    """The provider could not produce speech. `code` is `speech_unavailable`, `rate_limited` or `provider_error`."""

    def __init__(self, message: str, code: str = "provider_error"):
        super().__init__(message)
        self.code = code


def _code(e: ProviderError) -> str:
    return {501: "speech_unavailable", 429: "rate_limited"}.get(e.status or 0, "provider_error")


@dataclass(frozen=True)
class Clip:
    audio: bytes
    mime_type: str


class VoiceClips:
    def __init__(self, settings: Settings, provider: Provider, ledger: DailyLedger, db=None):
        """With `db`, clips live in the Firestore collection `voice`; a clip too large for a document goes to the
        run log directory (the Cloud Storage bucket) and the document keeps its path."""
        self.settings = settings
        self.col = db.collection("voice") if db is not None else None
        self.provider = provider
        self.ledger = ledger
        self.dir = settings.run_log_dir / "voices" if settings.run_log_dir else None
        self.mem: dict[str, Clip] = {}
        self.pending: dict[str, asyncio.Task] = {}

    async def cached(self, run_id: str, resident_id: str) -> Optional[Clip]:
        key = f"{run_id}_{resident_id}"
        if key in self.mem:
            return self.mem[key]
        if self.col is not None:
            try:
                snap = await self.col.document(key).get()
                if snap.exists:
                    doc = snap.to_dict()
                    if doc.get("audio") is not None:
                        return Clip(doc["audio"], doc["mime_type"])
                    if doc.get("path") and Path(doc["path"]).exists():
                        return Clip(Path(doc["path"]).read_bytes(), doc["mime_type"])
            except Exception as e:
                store_log.warning("voice read failed for %s: %s", key, e)
            return None
        if self.dir:
            for mime, ext in EXTENSIONS.items():
                path = self.dir / f"{key}.{ext}"
                if path.exists():
                    return Clip(path.read_bytes(), mime)
        return None

    async def clip(self, run_id: str, resident: ResidentEntry) -> Clip:
        """The resident's spoken reaction; concurrent requests for one clip share one model call."""
        key = f"{run_id}_{resident.id}"
        hit = await self.cached(run_id, resident.id)
        if hit:
            return hit
        task = self.pending.get(key)
        if task is None:
            task = self.pending[key] = asyncio.create_task(self._generate(key, resident))
            task.add_done_callback(lambda _: self.pending.pop(key, None))
        return await asyncio.shield(task)

    async def _generate(self, key: str, resident: ResidentEntry) -> Clip:
        vp = voice_prompt(
            age=resident.age,
            age_band=resident.age_band,
            sex=resident.sex,
            stance=resident.stance or "neutral",
            temperament=resident.temperament.model_dump(),
            reaction=resident.reaction or "",
        )
        res = await self._speak(vp.prompt, vp.voice)
        seconds, limit = clip_check(res.audio, res.mime_type, vp.transcript)
        if seconds is not None and seconds > limit:
            # The direction was likely read aloud: ask once more with it as a style annotation instead.
            with telemetry.span("speech clip too long, retrying with the style form", key=key, seconds=round(seconds, 1), limit=round(limit, 1)):
                res = await self._speak(vp.transcript, vp.voice, style=vp.direction)
        clip = Clip(res.audio, res.mime_type)
        await self._store(key, clip)
        return clip

    async def _speak(self, text: str, voice: str, style: Optional[str] = None) -> SpeechResult:
        """One speech call with retries; every successful call is counted in the daily ledger."""
        model = self.settings.tts_model
        last = "unknown error"
        for attempt in range(self.settings.llm_retries + 1):
            with telemetry.span("speech call", model=model, provider=self.provider.name, voice=voice, attempt=attempt, style_form=bool(style)):
                try:
                    res = await self.provider.speak(text, voice, model, LANGUAGE, SEED, style=style)
                except ProviderError as e:
                    last = str(e)
                    if not e.retryable or attempt == self.settings.llm_retries:
                        raise SpeechError(last, _code(e)) from e
                    await asyncio.sleep(wait_seconds(attempt, e.retry_after))
                    continue
            self.ledger.add(res.cost_usd or 0.0)
            return res
        raise SpeechError(last)

    def _write_file(self, key: str, clip: Clip) -> Path:
        self.dir.mkdir(parents=True, exist_ok=True)
        final = self.dir / f"{key}.{EXTENSIONS.get(clip.mime_type, 'mp3')}"
        tmp = final.with_suffix(".tmp")
        tmp.write_bytes(clip.audio)
        tmp.replace(final)
        return final

    async def _store(self, key: str, clip: Clip) -> None:
        self.mem[key] = clip
        if self.col is None:
            if self.dir:
                self._write_file(key, clip)
            return
        try:
            if len(clip.audio) <= MAX_INLINE_AUDIO:
                await self.col.document(key).set({"mime_type": clip.mime_type, "audio": clip.audio})
            elif self.dir:
                path = self._write_file(key, clip)
                await self.col.document(key).set({"mime_type": clip.mime_type, "path": str(path)})
            else:
                store_log.warning("voice clip %s is %d bytes and there is no directory for it; kept in memory only", key, len(clip.audio))
        except Exception as e:
            store_log.warning("voice write failed for %s: %s", key, e)
