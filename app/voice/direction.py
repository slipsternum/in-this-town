"""Voice and delivery direction for one resident's reaction.

A pure function of age, age band, sex, stance, two temperament traits and the reaction text.
Nothing else about the resident reaches the model, and ethnicity is not used anywhere.
"""

from dataclasses import dataclass
from typing import Mapping

LANGUAGE = "en-SG"
SEED = 7

# Prebuilt Gemini voices by sex and age band; none is specific to Singapore.
VOICES = {
    "female": {"under30": "leda", "30to59": "callirrhoe", "60plus": "gacrux"},
    "male": {"under30": "puck", "30to59": "achird", "60plus": "rasalgethi"},
}
BANDS = {"18-29": "under30", "30-44": "30to59", "45-59": "30to59", "60-74": "60plus", "75+": "60plus"}

STYLE = (
    "Speak in everyday Singapore English, the way a real resident talks in casual conversation: "
    "natural local rhythm and intonation, relaxed and conversational. Keep it natural and understated, "
    "no exaggerated or comedic accent, no caricature. Say exactly the words of the transcript and add nothing."
)


@dataclass(frozen=True)
class VoicePrompt:
    voice: str
    prompt: str
    direction: str
    transcript: str


def _band(age: int, age_band: str) -> str:
    return BANDS.get(age_band) or ("under30" if age < 30 else "30to59" if age < 60 else "60plus")


def _mood(stance: str, trust: str, tolerance: str) -> str:
    if stance == "support":
        return "warm and relieved, a little pleased"
    if stance == "oppose":
        if tolerance == "low":
            return "noticeably irritated and put out, but still controlled"
        return "firm and mildly irritated, frustrated but not angry"
    mood = "easy-going and matter-of-fact, mildly indifferent"
    return mood + " with a hint of scepticism" if trust == "low" else mood


def voice_prompt(*, age: int, age_band: str, sex: str, stance: str, temperament: Mapping[str, str], reaction: str) -> VoicePrompt:
    """The voice and the text to send: a delivery direction, then the reaction as the transcript.

    `direction` and `transcript` are also given apart, for the form that sends the direction as a style annotation.
    """
    voice = VOICES[sex.lower()][_band(age, age_band)]
    pace = "a slower, unhurried pace" if age >= 60 else "a brisk, quick pace" if age < 30 else "a steady, moderate pace"
    energy = "low energy and a settled tone" if age >= 60 else "higher energy" if age < 30 else "moderate energy"
    mood = _mood(stance, temperament.get("trust", ""), temperament.get("inconvenience_tolerance", ""))
    direction = f"Speak at {pace} with {energy}. Tone: {mood}. {STYLE}"
    return VoicePrompt(voice, f"### Delivery direction\n{direction}\n\n### Transcript\n{reaction}", direction, reaction)
