import jsonschema

from app.core.providers import ProviderError
from app.core.providers.recorded import RecordedProvider
from tests.conftest import submit, wait_done
from tests.test_runs import SCHEMA, TEXT


def test_a_run_records_the_adaptive_limit(client):
    log = wait_done(client, submit(client, text=TEXT, n=60))
    assert log["status"] == "completed"
    c = log["stages"]["react"]["concurrency"]
    # The ingest and scene calls before the stage may already have raised the limit by one.
    assert c["adaptive"] is True and 64 <= c["start"] <= 65 and c["backoffs"] == 0
    assert c["start"] <= c["highest"] <= 96 and c["lowest"] == c["start"]
    assert log["config"]["concurrency"] == 64
    assert log["stages"]["ingest"]["concurrency"] is None
    jsonschema.validate(log, SCHEMA)


def test_a_burst_of_rate_limits_backs_off_and_every_resident_still_reacts(make_client, monkeypatch):
    real = RecordedProvider.generate
    refused = {"n": 0}

    async def burst(self, req):
        # The provider refuses the first 20 resident calls with a 429, then answers normally.
        if req.schema.__name__ == "ReactionOut" and refused["n"] < 20:
            refused["n"] += 1
            raise ProviderError("Gemini 429: resource exhausted", retryable=True, retry_after=0.0, status=429)
        return await real(self, req)

    monkeypatch.setattr(RecordedProvider, "generate", burst)
    client = make_client()
    log = wait_done(client, submit(client, text=TEXT, n=60), timeout=120)
    assert log["status"] == "completed", log["error"]
    assert refused["n"] == 20
    assert all(r["status"] == "done" for r in log["residents"]) and log["analysis"]["n_reacted"] == 60
    c = log["stages"]["react"]["concurrency"]
    assert c["backoffs"] >= 1 and c["lowest"] == c["start"] // 2 and 64 <= c["start"] <= 65


def test_a_fixed_react_concurrency_does_not_adapt(make_client, monkeypatch):
    real = RecordedProvider.generate
    refused = {"n": 0}

    async def burst(self, req):
        if req.schema.__name__ == "ReactionOut" and refused["n"] < 5:
            refused["n"] += 1
            raise ProviderError("Gemini 429", retryable=True, retry_after=0.0, status=429)
        return await real(self, req)

    monkeypatch.setattr(RecordedProvider, "generate", burst)
    client = make_client(react_concurrency=24)
    log = wait_done(client, submit(client, text=TEXT, n=40), timeout=120)
    assert all(r["status"] == "done" for r in log["residents"])
    assert log["stages"]["react"]["concurrency"] == {"adaptive": False, "start": 24, "lowest": 24, "highest": 24, "backoffs": 0}
    assert log["config"]["concurrency"] == 24
