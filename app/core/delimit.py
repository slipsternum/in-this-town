"""Delimiting untrusted text inside a prompt."""

import hashlib
import re

_MARKER = re.compile(r"[A-Z0-9_]*(?:<<<|>>>)[A-Z0-9_]*")


def strip_markers(text: str) -> str:
    """Remove anything shaped like a block marker (`<<<NAME`, `NAME>>>`)."""
    while True:
        out = _MARKER.sub("", text)
        if out == text:
            return out
        text = out


def one_line(text: str, cap: int) -> str:
    """Untrusted text for inline use: markers removed, whitespace collapsed, length capped."""
    return " ".join(strip_markers(text).split())[:cap]


def wrap_untrusted(label: str, text: str) -> str:
    """Wrap text in `<<<LABEL_token ... LABEL_token>>>` with markers removed from the text.

    The token is a hash of the cleaned text, so the same input always yields the same prompt (the response cache keys on it)
    and the text cannot contain its own closing marker.
    """
    clean = strip_markers(text)
    token = hashlib.sha256(f"{label}\n{clean}".encode()).hexdigest()[:8]
    tag = f"{label}_{token}"
    return f"<<<{tag}\n{clean}\n{tag}>>>"
