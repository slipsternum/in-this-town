"""Rebuild the event history of a finished run from its stored log."""

from datetime import datetime, timedelta

from app.core.runlog import RunLog

from .store import Run


ORDER = ("ingest", "scene", "sample", "cards", "react", "analyse", "themes", "findings", "compare")


def replay(log: RunLog) -> Run:
    """A finished Run whose events match a live run's, in the same order.

    Stage events are timed from the stored stage start and duration; the events a stage produced carry its end time."""
    run = Run(log=log)
    created = datetime.fromisoformat(log.created_at)
    last = created

    def emit(event: str, data: dict, when: datetime) -> None:
        nonlocal last
        last = max(when, last)
        run.emit(event, data, at=last, t=round((last - created).total_seconds(), 3))

    def residents(drop_theme: bool = False) -> list[dict]:
        return [{**r.model_dump(mode="json", exclude={"card"}), **({"theme_id": None} if drop_theme else {})} for r in log.residents]

    named = [{"id": t.id, "name": t.name, "summary": t.summary} for t in log.analysis.themes if t.name] if log.analysis else []
    inside = {
        "sample": lambda: [("crowd", {"residents": residents()})] if log.residents else [],
        "ingest": lambda: [("brief", {"brief": log.brief.model_dump(mode="json")})] if log.brief else [],
        "scene": lambda: [("scene", {"scene": log.scene.model_dump(mode="json")})] if log.scene else [],
        "react": lambda: [("resident", {"resident": r}) for r in residents(drop_theme=True)],
        "analyse": lambda: [("analysis", {"analysis": log.analysis.model_dump(mode="json"), "themes": {e.id: e.theme_id for e in log.residents if e.theme_id}})] if log.analysis else [],
        "themes": lambda: [("themes", {"themes": named})] if named else [],
        "findings": lambda: [("findings", {"findings": log.findings.model_dump(mode="json")})] if log.findings else [],
        "compare": lambda: [("compare", {"compare": log.compare.model_dump(mode="json")})] if log.compare else [],
    }

    emit("status", {"status": "running"}, created)
    for name in ORDER:
        info = log.stages.get(name)
        if name == "scene" and log.scene and info and info.status == "skipped":
            emit("scene", {"scene": log.scene.model_dump(mode="json")}, last)
        if info is None or info.status not in ("done", "failed"):
            continue
        start = datetime.fromisoformat(info.started_at) if info.started_at else last
        end = start + timedelta(seconds=info.seconds)
        emit("stage", {"stage": name, "status": "running"}, start)
        for event, data in inside.get(name, lambda: [])():
            emit(event, data, end)
        emit("stage", {"stage": name, **info.model_dump(mode="json")}, end)
    finished = datetime.fromisoformat(log.finished_at) if log.finished_at else last
    if log.error:
        emit("error", {"error": log.error}, finished)
    emit("done", {"status": log.status, "totals": log.totals.model_dump(mode="json")}, finished)
    return run
