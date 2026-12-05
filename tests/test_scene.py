import json
import shutil

import jsonschema

from app.core.runlog import RunLog
from tests.conftest import FIXTURES, submit, wait_done
from tests.test_contract import sse
from tests.test_runs import REWRITE, SCHEMA, TEXT

STAKES = [
    {"id": "plays_game", "statement_true": "You play at the court.", "statement_false": "You do not play there.", "share": 0.3},
    {"id": "lives_beside", "statement_true": "You live next to the court.", "statement_false": "You live elsewhere.", "share": 0.2},
]


def boom(*args, **kwargs):
    raise RuntimeError("forced failure")


def test_scene_is_in_the_log_stages_and_events(client):
    run_id = submit(client, text=TEXT, n=20, stakes=STAKES)
    log = wait_done(client, run_id)
    assert log["scene"] == {
        "place": "court",
        "time_of_day": "evening",
        "weather": "clear",
        "vignette": "ball_game",
        "stake_zones": {"plays_game": "at_the_place", "lives_beside": "lives_beside"},
        "basis": "The notice limits play at a court in the evening.",
    }
    assert log["stages"]["scene"]["status"] == "done" and log["stages"]["scene"]["calls"] == 1
    assert list(log["stages"])[:3] == ["ingest", "scene", "sample"]
    jsonschema.validate(log, SCHEMA)
    names = [e for e, _ in sse(client, run_id)]
    assert names.index("brief") < names.index("scene") < names.index("crowd") and names.count("scene") == 1


def test_stake_zones_keys_equal_the_brief_stake_ids(make_client, tmp_path):
    shutil.copytree(FIXTURES, tmp_path / "fx")
    path = tmp_path / "fx" / "scene.json"
    scene = json.loads(path.read_text())
    scene["stake_zones"] = [{"stake_id": "lives_beside", "zone": "lives_beside"}, {"stake_id": "not_a_stake", "zone": "at_the_place"}]
    path.write_text(json.dumps(scene))
    client = make_client(recorded_fixtures=tmp_path / "fx")
    log = wait_done(client, submit(client, text=TEXT, n=20, stakes=STAKES))
    assert log["scene"]["stake_zones"] == {"plays_game": "passing_through", "lives_beside": "lives_beside"}
    assert list(log["scene"]["stake_zones"]) == [s["id"] for s in log["brief"]["stakes"]]


def test_no_stakes_gives_empty_zones(client):
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert log["brief"]["stakes"] == [] and log["scene"]["stake_zones"] == {}


def test_failing_scene_call_leaves_the_run_completed(client, monkeypatch):
    monkeypatch.setattr("app.runs.orchestrator.choose_scene", boom)
    run_id = submit(client, text=TEXT, n=20)
    log = wait_done(client, run_id)
    assert log["status"] == "completed", log["error"]
    assert log["scene"] is None
    assert log["stages"]["scene"]["status"] == "failed" and "forced failure" in log["stages"]["scene"]["note"]
    assert log["analysis"] and log["findings"]
    jsonschema.validate(log, SCHEMA)
    assert "scene" not in [e for e, _ in sse(client, run_id)]


def test_rerun_carries_the_same_scene_without_a_call(client):
    base = wait_done(client, submit(client, text=TEXT, n=20, stakes=STAKES))
    rerun_id = submit(client, text=REWRITE, previous_run_id=base["run_id"])
    rerun = wait_done(client, rerun_id)
    assert rerun["scene"] == base["scene"]
    assert rerun["stages"]["scene"]["status"] == "skipped" and rerun["stages"]["scene"]["calls"] == 0
    assert [d["scene"] for e, d in sse(client, rerun_id) if e == "scene"] == [base["scene"]]


def test_older_log_without_scene_loads_and_replays(make_client, client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    log = wait_done(first, submit(first, text=TEXT, n=20))
    path = tmp_path / "logs" / f"{log['run_id']}.json"
    old = json.loads(path.read_text())
    del old["scene"], old["stages"]["scene"]
    path.write_text(json.dumps(old))
    second = make_client(run_log_dir=tmp_path / "logs")
    loaded = second.get(f"/runs/{log['run_id']}").json()
    assert loaded["scene"] is None and "scene" not in loaded["stages"]
    RunLog.model_validate(old)
    events = [e for e, _ in sse(second, log["run_id"])]
    assert "scene" not in events and events[-1] == "done" and "brief" in events
