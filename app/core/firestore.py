"""Shared Firestore client and the compressed-blob helpers the stores use."""

import json
import logging
import zlib
from functools import lru_cache
from typing import Any, Optional

from .settings import Settings

log = logging.getLogger("store")

# Firestore caps a document at 1 MiB; a stored blob above this is refused and the value stays uncached.
MAX_BLOB = 1_000_000


@lru_cache(maxsize=4)
def _client(project: Optional[str], database: str):
    from google.cloud import firestore

    return firestore.AsyncClient(project=project, database=database)


def client(settings: Settings):
    return _client(settings.firestore_project or None, settings.firestore_database)


def pack(value: Any) -> bytes:
    return zlib.compress(json.dumps(value, ensure_ascii=False).encode(), 6)


def unpack(blob: bytes) -> Any:
    return json.loads(zlib.decompress(blob))
