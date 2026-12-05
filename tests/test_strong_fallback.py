from app.core.llm import LLMError
from app.ingest import ingest as real_ingest
from tests.conftest import submit, wait_done

TEXT = "From 1 March the clinic will no longer accept walk-in patients. Please book through the CareNow app."


def failing_for(model_name):
    async def ingest(llm, model, *args, **kwargs):
        if model == model_name:
            raise LLMError("Gemini 429: quota")
        return await real_ingest(llm, model, *args, **kwargs)

    return ingest


def test_brief_falls_back_when_the_strong_model_fails(make_client, monkeypatch):
    client = make_client(strong_model="strong-x", strong_fallback_model="fallback-y")
    monkeypatch.setattr("app.runs.orchestrator.ingest", failing_for("strong-x"))
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert log["status"] == "completed", log["error"]
    stage = log["stages"]["ingest"]
    assert stage["status"] == "done" and stage["model"] == "fallback-y"
    assert "strong-x" in stage["note"]
    assert log["brief"] is not None


def test_no_fallback_configured_fails_the_run(make_client, monkeypatch):
    client = make_client(strong_model="strong-x", strong_fallback_model="")
    monkeypatch.setattr("app.runs.orchestrator.ingest", failing_for("strong-x"))
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert log["status"] == "failed"
