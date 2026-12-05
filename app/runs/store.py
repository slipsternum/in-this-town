"""In-flight run state in memory; finished run logs in a directory or in Firestore."""

import asyncio
import json
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from app.core.firestore import MAX_BLOB, pack, unpack
from app.core.firestore import log as store_log
from app.core.runlog import RunLog


@dataclass
class Run:
    log: RunLog
    text: Optional[str] = None
    image: Optional[tuple[bytes, str]] = None
    events: list[dict] = field(default_factory=list)
    notify: asyncio.Event = field(default_factory=asyncio.Event)
    task: Optional[asyncio.Task] = None
    t0: float = field(default_factory=time.monotonic)

    @property
    def finished(self) -> bool:
        return self.log.status in ("completed", "stopped_cost_cap", "failed")

    def emit(self, event: str, data: dict, at: Optional[datetime] = None, t: Optional[float] = None) -> None:
        """Record an event; `at` and `t` (seconds since the run was created) default to the present."""
        at = at or datetime.now(timezone.utc)
        t = round(time.monotonic() - self.t0, 3) if t is None else t
        data = {**data, "at": at.isoformat(timespec="milliseconds"), "t": t}
        self.events.append({"id": len(self.events), "event": event, "data": data})
        old, self.notify = self.notify, asyncio.Event()
        old.set()


class RunStore:
    """In-flight runs in memory; finished runs in the log directory when one is given.

    With a directory, a run leaves memory once its log is written, and later reads come from the file."""

    def __init__(self, directory: Optional[Path]):
        self.runs: dict[str, Run] = {}
        self.dir = directory
        if directory:
            directory.mkdir(parents=True, exist_ok=True)

    @property
    def durable(self) -> bool:
        return self.dir is not None

    def add(self, run: Run) -> None:
        self.runs[run.log.run_id] = run

    def get(self, run_id: str) -> Optional[Run]:
        return self.runs.get(run_id)

    async def log(self, run_id: str) -> Optional[RunLog]:
        """A run's log from memory, else from the store."""
        if run_id in self.runs:
            return self.runs[run_id].log
        if not run_id.isalnum():
            return None
        return await self._read(run_id)

    async def persist(self, log: RunLog) -> None:
        """Write a finished run; once it is stored durably it is dropped from memory."""
        try:
            await self._write(log)
        except Exception as e:
            store_log.warning("run %s could not be stored, kept in memory: %s", log.run_id, e)
            return
        if self.durable:
            self.runs.pop(log.run_id, None)

    async def summaries(self) -> list[dict]:
        """Every run in memory or in the store, newest first."""
        rows = {r.log.run_id: summary(r.log) for r in self.runs.values()}
        for row in await self._summaries():
            rows.setdefault(row["id"], row)
        return sorted(rows.values(), key=lambda r: r["created_at"], reverse=True)

    async def _read(self, run_id: str) -> Optional[RunLog]:
        if self.dir and (self.dir / f"{run_id}.json").exists():
            return RunLog.model_validate_json((self.dir / f"{run_id}.json").read_text())
        return None

    async def _write(self, log: RunLog) -> None:
        if self.dir:
            tmp = self.dir / f"{log.run_id}.tmp"
            tmp.write_text(json.dumps(log.model_dump(mode="json"), ensure_ascii=False))
            tmp.replace(self.dir / f"{log.run_id}.json")

    async def _summaries(self) -> list[dict]:
        out = []
        if self.dir:
            for path in self.dir.glob("*.json"):
                if path.stem != "ledger" and path.stem not in self.runs:
                    try:
                        out.append(summary(RunLog.model_validate_json(path.read_text())))
                    except ValueError:
                        continue
        return out


def summary(g: RunLog) -> dict:
    return {
        "id": g.run_id,
        "kind": g.kind,
        "created_at": g.created_at,
        "status": g.status,
        "n": g.request.n,
        "title": g.brief.title if g.brief else None,
        "previous_run_id": g.previous_run_id,
    }


# Residents per chunk document; a 1000-resident run is ten documents, each well under Firestore's 1 MiB.
CHUNK = 100


class FirestoreRunStore(RunStore):
    """Finished runs in Firestore: the header (summary fields for listing, totals, and the log without residents,
    compressed) in `runs/{id}`, the residents in chunk documents `runs/{id}/residents/{0000..}`."""

    def __init__(self, db):
        super().__init__(None)
        self.db = db
        self.col = db.collection("runs")

    @property
    def durable(self) -> bool:
        return True

    async def _read(self, run_id: str) -> Optional[RunLog]:
        ref = self.col.document(run_id)
        snap = await ref.get()
        if not snap.exists:
            return None
        body = unpack(snap.get("body"))
        residents = []
        async for chunk in ref.collection("residents").order_by("__name__").stream():
            residents.extend(unpack(chunk.get("z")))
        body["residents"] = residents
        return RunLog.model_validate(body)

    async def _write(self, log: RunLog) -> None:
        data = log.model_dump(mode="json")
        residents = data.pop("residents")
        ref = self.col.document(log.run_id)
        batch = self.db.batch()
        for i in range(0, len(residents), CHUNK):
            blob = pack(residents[i : i + CHUNK])
            if len(blob) > MAX_BLOB:
                raise ValueError(f"resident chunk {i // CHUNK} is {len(blob)} bytes compressed")
            batch.set(ref.collection("residents").document(f"{i // CHUNK:04d}"), {"z": blob})
        body = pack(data)
        if len(body) > MAX_BLOB:
            raise ValueError(f"run header is {len(body)} bytes compressed")
        req = log.request
        header = {
            **summary(log),
            "totals": data["totals"],
            "request": {"text": (req.text or "")[:500], "has_image": req.has_image, "n": req.n, "seed": req.seed, "areas": req.areas, "scope": req.scope},
            "body": body,
        }
        batch.set(ref, header)
        await batch.commit()

    async def _summaries(self) -> list[dict]:
        fields = ["id", "kind", "created_at", "status", "n", "title", "previous_run_id"]
        query = self.col.select(fields).order_by("created_at", direction="DESCENDING").limit(500)
        return [{f: d.get(f) for f in fields} async for d in query.stream()]
