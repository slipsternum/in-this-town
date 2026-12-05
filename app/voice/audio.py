"""Clip length from MP3 frame headers, and the length a transcript should take to say."""

from typing import Optional

WORDS_PER_SECOND = 2.5

# Bitrates in kbit/s by (MPEG-1, layer III) and (MPEG-2/2.5, layer III); index 0 is "free", 15 is invalid.
BITRATES = {
    1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
}
SAMPLE_RATES = {3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000]}


def expected_seconds(transcript: str) -> float:
    return len(transcript.split()) / WORDS_PER_SECOND


def mp3_seconds(audio: bytes) -> Optional[float]:
    """Duration of a layer III MP3 by walking its frames; None when the bytes hold no frames."""
    i = 0
    if audio[:3] == b"ID3" and len(audio) >= 10:
        size = (audio[6] & 0x7F) << 21 | (audio[7] & 0x7F) << 14 | (audio[8] & 0x7F) << 7 | (audio[9] & 0x7F)
        i = 10 + size
    seconds, frames = 0.0, 0
    while i + 4 <= len(audio):
        b1, b2 = audio[i + 1], audio[i + 2]
        version, layer = (b1 >> 3) & 0b11, (b1 >> 1) & 0b11
        bitrate_ix, rate_ix = b2 >> 4, (b2 >> 2) & 0b11
        if audio[i] != 0xFF or b1 & 0xE0 != 0xE0 or version == 1 or layer != 1 or bitrate_ix in (0, 15) or rate_ix == 3:
            if frames:
                break
            i += 1
            continue
        rate = SAMPLE_RATES[version][rate_ix]
        samples = 1152 if version == 3 else 576
        bitrate = BITRATES[1 if version == 3 else 2][bitrate_ix] * 1000
        size = samples // 8 * bitrate // rate + ((b2 >> 1) & 1)
        seconds += samples / rate
        frames += 1
        i += size
    return seconds if frames else None
