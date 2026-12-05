import jsonschema
import json

from app.core.runlog import RunLog
from tests.conftest import submit, wait_done

TEXT = "From 1 March the clinic will no longer accept walk-in patients. Please book through the CareNow app."
SCHEMA = json.load(open("app/schemas/run_log.schema.json"))


def boom(*args, **kwargs):
    raise RuntimeError("forced failure")


def test_analyse_failure_completes_the_run_without_analysis(client, monkeypatch):
    monkeypatch.setattr("app.runs.orchestrator.analyse", boom)
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert log["status"] == "completed", log["error"]
    assert log["stages"]["analyse"]["status"] == "failed"
    assert "forced failure" in log["stages"]["analyse"]["note"]
    assert log["analysis"] is None and log["findings"] is None
    assert log["stages"]["findings"]["status"] == "skipped"
    assert all(r["status"] == "done" and r["theme_id"] is None for r in log["residents"])
    jsonschema.validate(log, SCHEMA)
    RunLog.model_validate(log)
    assert client.get(f"/runs/{log['run_id']}/events").status_code == 200


def test_findings_failure_keeps_the_analysis(client, monkeypatch):
    monkeypatch.setattr("app.runs.orchestrator.write_findings", boom)
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert log["status"] == "completed", log["error"]
    assert log["stages"]["findings"]["status"] == "failed"
    assert "forced failure" in log["stages"]["findings"]["note"]
    assert log["findings"] is None and log["analysis"]["themes"]
    assert log["stages"]["analyse"]["status"] == "done"
    jsonschema.validate(log, SCHEMA)
