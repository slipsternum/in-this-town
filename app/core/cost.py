"""Per-run cost tracking."""

import asyncio
import json
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

log = logging.getLogger("store")


class CostCapReached(Exception):
    pass


class DailyLedger:
    """Spend across all runs for the current UTC day; kept in `path` (written atomically) when one is given, so it survives a restart."""

    def __init__(self, path: Optional[Path] = None) -> None:
        self.path = path
        self.day = datetime.now(timezone.utc).date()
        self._spent = 0.0
        self._load()

    def _load(self) -> None:
        if not self.path or not self.path.exists():
            return
        try:
            saved = json.loads(self.path.read_text())
            if saved["day"] == self.day.isoformat():
                self._spent = float(saved["spent"])
        except (OSError, ValueError, KeyError, TypeError):
            pass

    @property
    def spent(self) -> float:
        today = datetime.now(timezone.utc).date()
        if today != self.day:
            self.day, self._spent = today, 0.0
            self._load()
        return self._spent

    def add(self, cost: float) -> None:
        self._spent = self.spent + cost
        if self.path:
            tmp = self.path.with_suffix(".tmp")
            tmp.write_text(json.dumps({"day": self.day.isoformat(), "spent": self._spent}))
            tmp.replace(self.path)

    async def refresh(self) -> None:
        """Bring `spent` up to date with other instances; a no-op for the file ledger."""


class FirestoreLedger(DailyLedger):
    """Spend per UTC day in the Firestore collection `ledger`, one document per day.

    Each cost is added with an atomic Increment, so concurrent runs and instances never lose an update.
    `spent` is this instance's view, brought up to date by `refresh` before each cap check."""

    def __init__(self, db) -> None:
        self.col = db.collection("ledger")
        self.pending: set[asyncio.Task] = set()
        super().__init__(None)

    async def refresh(self) -> None:
        day = datetime.now(timezone.utc).date()
        try:
            snap = await self.col.document(day.isoformat()).get()
            server = float(snap.get("spent")) if snap.exists else 0.0
        except Exception as e:
            log.warning("ledger read failed: %s", e)
            return
        if day != self.day:
            self.day, self._spent = day, 0.0
        self._spent = max(self._spent, server)

    def add(self, cost: float) -> None:
        self._spent = self.spent + cost
        if cost <= 0:
            return
        from google.cloud import firestore

        async def write(day: str) -> None:
            try:
                await self.col.document(day).set({"day": day, "spent": firestore.Increment(cost)}, merge=True)
            except Exception as e:
                log.warning("ledger write of %.6f failed: %s", cost, e)

        task = asyncio.get_running_loop().create_task(write(self.day.isoformat()))
        self.pending.add(task)
        task.add_done_callback(self.pending.discard)


class Budget:
    """Spend for one run. Calls are refused once the cap is reached; calls already in flight can overshoot it."""

    def __init__(self, cap_usd: float, ledger: Optional[DailyLedger] = None):
        self.cap = cap_usd
        self.spent = 0.0
        self.ledger = ledger

    def check(self) -> None:
        if self.spent >= self.cap:
            raise CostCapReached(f"run cost {self.spent:.4f} reached the cap {self.cap:.4f}")

    def add(self, cost: float) -> None:
        self.spent += cost
        if self.ledger:
            self.ledger.add(cost)


@dataclass
class Usage:
    """Accumulated usage for one stage."""

    calls: int = 0
    cached_calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cost_usd: float = 0.0

    def add(self, r) -> None:
        self.calls += 1
        self.cached_calls += 1 if r.cached else 0
        self.prompt_tokens += r.prompt_tokens
        self.completion_tokens += r.completion_tokens
        self.cost_usd += r.cost_usd
