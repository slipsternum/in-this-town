"""Logfire instrumentation, active only when a Logfire token is configured."""

from contextlib import nullcontext

from .settings import Settings

_enabled = False


def setup(settings: Settings, app=None) -> bool:
    global _enabled
    _enabled = False
    if not settings.logfire_token:
        return False
    try:
        import logfire

        logfire.configure(service_name="crowd-preview", token=settings.logfire_token, send_to_logfire="if-token-present", console=False)
        if app is not None:
            logfire.instrument_fastapi(app)
        logfire.instrument_openai()
        logfire.instrument_google_genai()
        _enabled = True
    except Exception as e:
        print(f"logfire setup failed, continuing without it: {type(e).__name__}", flush=True)
    return _enabled


def span(name: str, **attrs):
    if not _enabled:
        return nullcontext()
    try:
        import logfire

        return logfire.span(name, **attrs)
    except Exception:
        return nullcontext()
