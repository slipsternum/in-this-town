import json
from datetime import datetime, timezone

from app.voice import voice_prompt
from tests.conftest import submit, wait_done
from tests.test_runs import TEXT

RESIDENT = dict(
    age=64,
    age_band="60-74",
    sex="Female",
    stance="support",
    temperament={"trust": "high", "inconvenience_tolerance": "low", "price_sensitivity": "high", "digital_comfort": "low", "attention": "skims"},
    reaction="Finally some peace in the afternoon.",
)


def speech_calls(client):
    if not client.request_log.exists():
        return []
    rows = [json.loads(line) for line in client.request_log.read_text().splitlines()]
    return [r for r in rows if r["kind"] == "speech"]


def finished_run(client):
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert log["status"] == "completed", log["error"]
    return log["run_id"], next(r for r in log["residents"] if r["reaction"])


def test_voice_returns_audio_and_serves_the_second_request_from_cache(client):
    run_id, resident = finished_run(client)
    url = f"/runs/{run_id}/residents/{resident['id']}/voice"
    first = client.get(url)
    assert first.status_code == 200, first.text
    assert first.headers["content-type"] == "audio/mpeg"
    assert "max-age" in first.headers["cache-control"]
    assert first.content
    assert len(speech_calls(client)) == 1
    second = client.get(url)
    assert second.status_code == 200 and second.content == first.content
    assert len(speech_calls(client)) == 1


def test_voice_sends_only_the_direction_and_the_reaction(client):
    run_id, resident = finished_run(client)
    client.get(f"/runs/{run_id}/residents/{resident['id']}/voice")
    (call,) = speech_calls(client)
    assert call["language"] == "en-SG"
    assert call["style"] is None
    assert call["prompt"].endswith("### Transcript\n" + resident["reaction"])
    assert resident["occupation"] not in call["prompt"] and resident["planning_area"] not in call["prompt"]


def test_voice_for_an_unknown_run_or_resident_is_404(client):
    run_id, _ = finished_run(client)
    r = client.get("/runs/nope/residents/r_1/voice")
    assert r.status_code == 404 and r.json()["code"] == "run_not_found"
    r = client.get(f"/runs/{run_id}/residents/r_nope/voice")
    assert r.status_code == 404 and r.json()["code"] == "resident_not_found"
    assert speech_calls(client) == []


def test_voice_for_a_resident_without_a_reaction_is_409(make_client):
    client = make_client(react_concurrency=1, run_cost_cap_usd=0.0015)
    log = wait_done(client, submit(client, text=TEXT, n=20))
    silent = next(r for r in log["residents"] if not r["reaction"])
    r = client.get(f"/runs/{log['run_id']}/residents/{silent['id']}/voice")
    assert r.status_code == 409 and r.json()["code"] == "no_reaction"
    assert speech_calls(client) == []


def test_voice_at_the_daily_cap_serves_stored_clips_and_refuses_new_ones(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    run_id, resident = finished_run(first)
    other = next(r for r in first.get(f"/runs/{run_id}").json()["residents"] if r["reaction"] and r["id"] != resident["id"])
    assert first.get(f"/runs/{run_id}/residents/{resident['id']}/voice").status_code == 200
    assert (tmp_path / "logs" / "voices").is_dir()
    day = datetime.now(timezone.utc).date().isoformat()
    (tmp_path / "logs" / "ledger.json").write_text(json.dumps({"day": day, "spent": 99.0}))
    second = make_client(run_log_dir=tmp_path / "logs")
    assert second.get(f"/runs/{run_id}/residents/{resident['id']}/voice").status_code == 200
    r = second.get(f"/runs/{run_id}/residents/{other['id']}/voice")
    assert r.status_code == 429 and r.json()["code"] == "daily_cap"
    assert "daily" in r.json()["detail"].lower()


def test_voice_is_503_when_the_provider_cannot_speak(make_client, tmp_path, monkeypatch):
    monkeypatch.setenv("TEST_LLM_KEY", "unused")
    first = make_client(run_log_dir=tmp_path / "logs")
    run_id, resident = finished_run(first)
    other = make_client(run_log_dir=tmp_path / "logs", llm_provider="openai_compatible", llm_api_key_env="TEST_LLM_KEY", resident_model="m", strong_model="m", model_prices={"m": (1.0, 1.0)})
    r = other.get(f"/runs/{run_id}/residents/{resident['id']}/voice")
    assert r.status_code == 503 and r.json()["code"] == "speech_unavailable"
    assert "speech" in r.json()["detail"].lower()


def test_direction_is_deterministic_and_uses_only_allowed_fields():
    a, b = voice_prompt(**RESIDENT), voice_prompt(**RESIDENT)
    assert a == b
    assert a.voice == "gacrux"
    assert a.prompt.endswith("### Transcript\n" + RESIDENT["reaction"])
    assert "slower, unhurried" in a.prompt and "warm and relieved" in a.prompt and "Singapore English" in a.prompt
    for other in ("price_sensitivity", "digital_comfort", "skims", "high"):
        assert other not in a.prompt.split("### Transcript")[0].replace("Singapore", "")
    male = voice_prompt(**{**RESIDENT, "sex": "Male", "age": 22, "age_band": "18-29", "stance": "oppose"})
    assert male.voice == "puck" and "noticeably irritated" in male.prompt and "brisk" in male.prompt
