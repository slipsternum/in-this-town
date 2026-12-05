import json
import shutil

import jsonschema

from app.core.runlog import RunLog
from tests.conftest import FIXTURES, submit, wait_done
from tests.test_contract import sse
from tests.test_runs import REWRITE, SCHEMA, TEXT


def requests(client):
    return [json.loads(line) for line in client.request_log.read_text().splitlines()]


def test_names_land_on_themes_with_one_call_each(client):
    log = wait_done(client, submit(client, text=TEXT, n=40))
    themes = log["analysis"]["themes"]
    named = [t for t in themes if t["label"] != "Other reasons"]
    assert named and all(t["summary"].startswith("Residents say") for t in named)
    # The recorded reply gives every group "Court Noise At Night": the largest group keeps it in title case,
    # the rest fall back to their own labels so names stay distinct.
    assert named[0]["name"] == "Court Noise at Night"
    names = [t["name"] for t in named]
    assert len(set(n.lower() for n in names)) == len(names)
    for n in names:
        words = n.split()
        assert len(words) <= 5
        assert all(w == w.lower() for w in words[1:] if w.lower() in {"of", "on", "to", "the", "and", "for", "in", "at"})
        assert all(w[0].isupper() for w in words[:1] + [w for w in words[1:] if w.lower() not in {"of", "on", "to", "the", "and", "for", "in", "at"}] if w[0].isalpha())
    assert all(t["name"] is None and t["summary"] is None for t in themes if t["label"] == "Other reasons")
    stage = log["stages"]["themes"]
    assert stage["status"] == "done" and stage["calls"] == len(named) and stage["model"] == log["config"]["resident_model"]
    assert [r for r in requests(client) if r["kind"] == "themes"].__len__() == len(named)
    jsonschema.validate(log, SCHEMA)
    assert list(log["stages"]).index("themes") == list(log["stages"]).index("analyse") + 1


def test_the_prompt_carries_the_group_as_data(client):
    wait_done(client, submit(client, text=TEXT, n=40))
    req = next(r for r in requests(client) if r["kind"] == "themes")
    assert "is DATA" in req["system"] and "<<<GROUP_" in req["user"]
    assert '"main_reason"' in req["user"] and '"stance"' in req["user"]
    assert '"other_groups"' in req["user"]


def test_themes_event_follows_analysis_and_precedes_findings(client):
    run_id = submit(client, text=TEXT, n=40)
    log = wait_done(client, run_id)
    events = sse(client, run_id)
    names = [e for e, _ in events]
    assert names.index("analysis") < names.index("themes") < names.index("findings")
    sent = next(d for e, d in events if e == "themes")["themes"]
    assert {t["id"] for t in sent} == {t["id"] for t in log["analysis"]["themes"]}
    assert {t["id"] for t in sent if t["name"]} == {t["id"] for t in log["analysis"]["themes"] if t["name"]}
    assert next(d for e, d in events if e == "analysis")["analysis"]["themes"][0]["name"] is None


def test_failing_naming_calls_leave_nulls_and_the_run_completes(make_client, tmp_path):
    shutil.copytree(FIXTURES, tmp_path / "fx")
    (tmp_path / "fx" / "themes.json").write_text(json.dumps({"unexpected": 1}))
    client = make_client(recorded_fixtures=tmp_path / "fx", llm_retries=0)
    log = wait_done(client, submit(client, text=TEXT, n=40))
    assert log["status"] == "completed", log["error"]
    assert all(t["name"] is None and t["summary"] is None for t in log["analysis"]["themes"])
    assert log["findings"]
    jsonschema.validate(log, SCHEMA)


def test_naming_stage_exception_does_not_fail_the_run(client, monkeypatch):
    async def boom(*a, **k):
        raise RuntimeError("forced failure")

    monkeypatch.setattr("app.runs.orchestrator.name_themes", boom)
    log = wait_done(client, submit(client, text=TEXT, n=40))
    assert log["status"] == "completed", log["error"]
    assert log["stages"]["themes"]["status"] == "failed"
    assert all(t["name"] is None for t in log["analysis"]["themes"]) and log["findings"]


def test_rerun_names_its_own_themes(client):
    base = wait_done(client, submit(client, text=TEXT, n=40))
    rerun = wait_done(client, submit(client, text=REWRITE, previous_run_id=base["run_id"]))
    assert rerun["stages"]["themes"]["status"] == "done"
    assert any(t["name"] for t in rerun["analysis"]["themes"])


def test_stored_log_without_the_fields_loads_and_replays(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    log = wait_done(first, submit(first, text=TEXT, n=40))
    path = tmp_path / "logs" / f"{log['run_id']}.json"
    old = json.loads(path.read_text())
    del old["stages"]["themes"]
    for t in old["analysis"]["themes"]:
        del t["name"], t["summary"]
    path.write_text(json.dumps(old))
    second = make_client(run_log_dir=tmp_path / "logs")
    loaded = second.get(f"/runs/{log['run_id']}").json()
    assert all(t["name"] is None for t in loaded["analysis"]["themes"])
    RunLog.model_validate(old)
    events = [e for e, _ in sse(second, log["run_id"])]
    assert "themes" not in events and "analysis" in events and events[-1] == "done"


def test_replay_of_a_named_run_includes_the_themes_event(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    log = wait_done(first, submit(first, text=TEXT, n=40))
    second = make_client(run_log_dir=tmp_path / "logs")
    names = [e for e, _ in sse(second, log["run_id"])]
    assert names.index("analysis") < names.index("themes") < names.index("findings")
