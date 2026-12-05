import asyncio

from app.core.llm import FirestoreResponseCache


class Broken:
    """A Firestore stand-in whose every read and write fails."""

    def collection(self, name):
        return self

    def document(self, key):
        return self

    async def get(self):
        raise RuntimeError("unavailable")

    async def set(self, value):
        raise RuntimeError("unavailable")


def test_a_failing_store_is_a_miss_and_never_raises():
    cache = FirestoreResponseCache(Broken())
    assert asyncio.run(cache.get("k")) is None
    asyncio.run(cache.put("k", {"text": "x", "prompt_tokens": 1, "completion_tokens": 1}))
    assert asyncio.run(cache.get("k"))["text"] == "x"
