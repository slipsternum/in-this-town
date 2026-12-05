import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.settings import Settings
from app.main import create_app

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def make_client(tmp_path):
    clients = []

    def make(**overrides):
        opts = dict(
            llm_provider="recorded",
            recorded_fixtures=FIXTURES,
            recorded_request_log=tmp_path / "requests.jsonl",
            logfire_token=None,
            run_cost_cap_usd=10.0,
        )
        s = Settings(**{**opts, **overrides})
        c = TestClient(create_app(s))
        c.__enter__()
        clients.append(c)
        c.request_log = tmp_path / "requests.jsonl"
        return c

    yield make
    for c in clients:
        c.__exit__(None, None, None)


@pytest.fixture
def client(make_client):
    return make_client()


def wait_done(client, run_id, timeout=60):
    t0 = time.time()
    while time.time() - t0 < timeout:
        log = client.get(f"/runs/{run_id}").json()
        if log["status"] in ("completed", "stopped_cost_cap", "failed"):
            return log
        time.sleep(0.05)
    raise TimeoutError(run_id)


def submit(client, **body):
    r = client.post("/runs", json=body)
    assert r.status_code == 202, r.text
    return r.json()["run_id"]
