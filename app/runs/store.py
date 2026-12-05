"""In-memory run state with an optional directory for finished run logs."""

import asyncio
import json
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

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
    def __init__(self, directory: Optional[Path]):
        self.runs: dict[str, Run] = {}
        self.dir = directory
        if directory:
            directory.mkdir(parents=True, exist_ok=True)

    def add(self, run: Run) -> None:
        self.runs[run.log.run_id] = run

    def get(self, run_id: str) -> Optional[Run]:
        return self.runs.get(run_id)

    def log(self, run_id: str) -> Optional[RunLog]:
        """A run's log from memory, else from the log directory."""
        if run_id in self.runs:
            return self.runs[run_id].log
        if self.dir and run_id.isalnum() and (self.dir / f"{run_id}.json").exists():
            return RunLog.model_validate_json((self.dir / f"{run_id}.json").read_text())
        return None

    def persist(self, log: RunLog) -> None:
        if self.dir:
            tmp = self.dir / f"{log.run_id}.tmp"
            tmp.write_text(json.dumps(log.model_dump(mode="json"), ensure_ascii=False))
            tmp.replace(self.dir / f"{log.run_id}.json")

    def summaries(self) -> list[dict]:
        """Every run in memory or in the log directory, newest first."""
        logs = {r.log.run_id: r.log for r in self.runs.values()}
        if self.dir:
            for path in self.dir.glob("*.json"):
                if path.stem != "ledger" and path.stem not in logs:
                    try:
                        logs[path.stem] = RunLog.model_validate_json(path.read_text())
                    except ValueError:
                        continue
        rows = [
            {
                "id": g.run_id,
                "kind": g.kind,
                "created_at": g.created_at,
                "status": g.status,
                "n": g.request.n,
                "title": g.brief.title if g.brief else None,
                "previous_run_id": g.previous_run_id,
            }
            for g in logs.values()
        ]
        return sorted(rows, key=lambda r: r["created_at"], reverse=True)
