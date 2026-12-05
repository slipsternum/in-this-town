import asyncio
import json

import pytest

from app.core.llm import LLMClient, ResponseCache
from app.core.cost import Budget
from app.core.providers import LLMRequest, ProviderError
from app.react.schemas import ReactionOut
from tests.conftest import submit, wait_done
from tests.test_contract import sse
from tests.test_runs import REWRITE, TEXT


def test_daily_ledger_survives_a_restart(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs", daily_cost_cap_usd=0.01)
    wait_done(first, submit(first, text=TEXT, n=20))
    assert first.post("/runs", json={"text": TEXT}).status_code == 429
    ledger = json.loads((tmp_path / "logs" / "ledger.json").read_text())
    assert ledger["spent"] >= 0.01 and set(ledger) == {"day", "spent"}

    second = make_client(run_log_dir=tmp_path / "logs", daily_cost_cap_usd=0.01)
    assert second.post("/runs", json={"text": TEXT}).status_code == 429


def test_ledger_from_an_earlier_day_is_ignored(make_client, tmp_path):
    logs = tmp_path / "logs"
    logs.mkdir()
    (logs / "ledger.json").write_text(json.dumps({"day": "2020-01-01", "spent": 99.0}))
    client = make_client(run_log_dir=logs, daily_cost_cap_usd=0.01)
    assert client.post("/runs", json={"text": TEXT, "n": 20}).status_code == 202


def test_finished_run_replays_full_history_after_restart(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    run_id = submit(first, text=TEXT, n=20)
    wait_done(first, run_id)
    live = sse(first, run_id)

    second = make_client(run_log_dir=tmp_path / "logs")
    replay = sse(second, run_id)
    names = [e for e, _ in replay]
    assert names[0] == "status" and names[-1] == "done"
    assert names.count("resident") == 20
    assert {"stage", "crowd", "brief", "analysis", "findings"} <= set(names)
    assert [e for e, _ in live] == names
    crowd = next(d for e, d in replay if e == "crowd")
    assert len(crowd["residents"]) == 20 and all("card" not in r for r in crowd["residents"])
    assert next(d for e, d in replay if e == "analysis")["themes"] == next(d for e, d in live if e == "analysis")["themes"]
    ts = [d["t"] for _, d in replay]
    assert ts == sorted(ts) and all("at" in d for _, d in replay)
    assert replay[-1][1]["status"] == "completed" and "totals" in replay[-1][1]


def test_rerun_of_a_run_that_is_only_on_disk(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    base = wait_done(first, submit(first, text=TEXT, n=30))

    second = make_client(run_log_dir=tmp_path / "logs")
    rerun_id = submit(second, text=REWRITE, previous_run_id=base["run_id"])
    rerun = wait_done(second, rerun_id)
    assert rerun["status"] == "completed", rerun["error"]
    assert [r["id"] for r in rerun["residents"]] == [r["id"] for r in base["residents"]]
    before = {r["id"]: r["stance"] for r in base["residents"]}
    assert all(r["previous_stance"] == before[r["id"]] for r in rerun["residents"])
    assert rerun["compare"]["n_paired"] == 30 and rerun["compare"]["previous_run_id"] == base["run_id"]


def test_runs_listing_newest_first(make_client, tmp_path):
    first = make_client(run_log_dir=tmp_path / "logs")
    a = wait_done(first, submit(first, text=TEXT, n=20))
    b = wait_done(first, submit(first, text=REWRITE, previous_run_id=a["run_id"]))

    second = make_client(run_log_dir=tmp_path / "logs")
    rows = second.get("/runs").json()
    assert [r["id"] for r in rows] == [b["run_id"], a["run_id"]]
    assert set(rows[0]) == {"id", "kind", "created_at", "status", "n", "title", "previous_run_id"}
    assert rows[0]["kind"] == "rerun" and rows[0]["previous_run_id"] == a["run_id"]
    assert rows[1]["n"] == 20 and rows[1]["status"] == "completed" and rows[1]["title"] == a["brief"]["title"]


def test_runs_listing_without_a_log_dir(client):
    run_id = submit(client, text=TEXT, n=20)
    rows = client.get("/runs").json()
    assert [r["id"] for r in rows] == [run_id]
    wait_done(client, run_id)


class Throttled:
    name = "throttled"

    def __init__(self):
        self.calls = 0

    async def generate(self, req):
        self.calls += 1
        raise ProviderError("slow down", retryable=True, retry_after=600)


def test_retry_after_is_capped(monkeypatch):
    sleeps = []

    async def fake_sleep(s):
        sleeps.append(s)

    monkeypatch.setattr(asyncio, "sleep", fake_sleep)
    llm = LLMClient(Throttled(), ResponseCache(), Budget(1.0), 1, 2)
    req = LLMRequest(model="m", system="s", user="u", schema=ReactionOut)
    with pytest.raises(Exception):
        asyncio.run(llm.call("react", req))
    assert sleeps and 60 <= max(sleeps) <= 66
