"""Pydantic models: model-facing outputs and the run log (the contract with the renderer)."""

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

from sim.generic import AUDIENCES

SCHEMA_VERSION = "2"

Stance = Literal["support", "neutral", "oppose"]
RunStatus = Literal["queued", "running", "completed", "stopped_cost_cap", "failed"]
StageStatus = Literal["pending", "running", "done", "skipped", "failed"]
ChannelId = Literal["phone_message", "chat_group", "news_feed", "printed_notice", "stated"]
Frame = Literal["slim", "medium", "broad"]
ThemeMethod = Literal["tfidf_kmeans", "embedding_kmeans"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


# ---- model-facing outputs: every field required, so providers can enforce them ----


class Fact(Strict):
    label: str = Field(description="Short name of the stated fact, for example 'Fare rise' or 'Last walk-in day'.")
    value: str = Field(description="The fact exactly as the message states it.")
    audience: Literal[AUDIENCES] = Field(description="Who the message says this fact applies to; 'everyone' if no group is named.")  # type: ignore[valid-type]
    amount: Optional[float] = Field(description="The number, only if the fact is a quantity the message states; otherwise null.")
    unit: Optional[Literal["dollars", "percent", "days", "other"]] = Field(description="Unit of amount, or null.")
    per: Optional[Literal["use", "day", "week", "month", "year", "once"]] = Field(description="How often the amount is charged or applies, or null.")


ShareBasis = Literal["stated", "sender", "assumed"]


class Stake(Strict):
    id: str = Field(description="Short lowercase slug with underscores, for example 'lives_beside_court'.")
    statement_true: str = Field(description="One sentence about the person's own situation, written for a person for whom it is true.")
    statement_false: str = Field(description="One sentence for a person for whom it is not true.")
    share: float = Field(description="Share of the people reached for whom it is true, between 0 and 1.")
    share_basis: ShareBasis = Field(description="'stated' only if the announcement or sender note gives the number; otherwise 'assumed'.")
    note: str = Field(description="One line on how the share was estimated; empty when stated.")


ReachScope = Literal["national", "areas", "destination"]


class Reach(Strict):
    scope: ReachScope = Field(description="'areas' for a residential-scale change tied to named towns; 'destination' for a place people travel to (business district, shopping street, interchange); otherwise 'national'.")
    planning_areas: list[str] = Field(description="Planning areas from the allowed list when scope is 'areas'; empty otherwise.")
    place: Optional[str] = Field(description="Short text naming the destination when scope is 'destination'; otherwise null.")
    basis: str = Field(description="A short phrase quoting what the scope relied on.")
    reason: str = Field(description="One specific sentence on who receives it and why, naming the issuer, the towns or place, and the people it touches.")
    note: Optional[str] = Field(description="Always null; the service sets it.")

    @model_validator(mode="before")
    @classmethod
    def _stored_without_reason(cls, data):
        """Logs stored before `reason` existed load with an empty one."""
        if isinstance(data, dict) and "reason" not in data:
            return {**data, "reason": ""}
        return data


class SenderStake(Strict):
    """A stake supplied by the sender in the request."""

    model_config = ConfigDict(extra="forbid", json_schema_serialization_defaults_required=True)

    id: str = Field(pattern=r"^[a-z][a-z0-9_]{0,39}$")
    statement_true: str = Field(min_length=1, max_length=240)
    statement_false: str = Field(min_length=1, max_length=240)
    share: float = Field(ge=0, le=1)
    note: str = Field(default="", max_length=200)


class Brief(Strict):
    title: str
    summary: str = Field(description="Two plain sentences saying what the message tells people.")
    message_text: str = Field(description="The full text of the message, verbatim; for an image, the text read from it.")
    what_changes: str
    for_whom: str
    effective_from: Optional[str] = Field(description="When it starts, as the message states it, or null.")
    stated_reason: Optional[str] = Field(description="The reason the message gives for the change, or null if it gives none.")
    stated_help: Optional[str] = Field(description="Help, concessions or alternatives the message states, or null.")
    delivery_channel: Optional[str] = Field(description="How the message reaches people if the message or the sender's note says so (for example 'a notice at the lift lobby'), or null.")
    facts: list[Fact] = Field(description="Every concrete fact the message states that could affect a person, at most 8.")
    ambiguities: list[str] = Field(description="Things in the message a reader could misread or could not tell, at most 5.")
    reach: Reach = Field(description="Who receives it: the whole country, or the named towns.")
    stakes: list[Stake] = Field(description="Up to 4 yes/no facts about a person's own situation that decide how this change touches them; empty if none apply.")


# ---- run log ----


class Log(BaseModel):
    """Base for run-log models: fields with defaults are still always present, so the schema marks them required."""

    model_config = ConfigDict(json_schema_serialization_defaults_required=True)


class Concurrency(Log):
    """How the in-flight limit for the stage's calls behaved."""

    adaptive: bool = Field(description="True when the limit adapts to errors; false for a fixed REACT_CONCURRENCY.")
    start: int = Field(description="The limit when the stage began.")
    lowest: int = Field(description="The lowest limit reached.")
    highest: int = Field(description="The highest limit reached.")
    backoffs: int = Field(description="Times a rate-limit or retryable error halved the limit.")


class StageInfo(Log):
    status: StageStatus = "pending"
    started_at: Optional[str] = None
    seconds: float = 0.0
    model: Optional[str] = None
    calls: int = 0
    cached_calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    cost_usd: float = 0.0
    note: Optional[str] = None
    concurrency: Optional[Concurrency] = Field(default=None, description="Set on the react stage only; null elsewhere and in logs stored before it existed.")


class Circumstances(Log):
    household: str
    household_size: int
    housing: str
    income_band: int
    income: str
    commute: str
    cares_children: bool
    cares_elder: bool


class Temperament(Log):
    trust: str
    price_sensitivity: str
    inconvenience_tolerance: str
    digital_comfort: str
    attention: str


class Build(Log):
    height_m: float
    frame: Frame


class Clothing(Log):
    top: str
    bottom: str
    footwear: str
    top_colour: str = Field(description="Hex colour, for example #27344D.")
    bottom_colour: str


class ResidentEntry(Log):
    id: str
    persona_uuid: str
    index: int
    age: int
    age_band: str
    sex: str
    region: str
    planning_area: str
    occupation: str
    build: Build
    clothing: Clothing
    circumstances: Circumstances
    temperament: Temperament
    channel: ChannelId
    channel_text: str = Field(description="The sentence used on the card, for example 'a text message or app notification on the phone'.")
    stakes: dict[str, bool] = Field(default_factory=dict, description="Answer to each of brief.stakes for this resident, by stake id; empty when the brief has none.")
    card: str
    status: Literal["pending", "done", "failed", "skipped_cost_cap"] = "pending"
    stance: Optional[Stance] = None
    reaction: Optional[str] = None
    main_reason: Optional[str] = None
    would_do: Optional[str] = None
    confused_by: Optional[str] = None
    theme_id: Optional[str] = None
    previous_stance: Optional[Stance] = Field(default=None, description="Stance in the previous run; null on a base run or when that resident did not react.")
    previous_theme_id: Optional[str] = Field(default=None, description="Theme id in the previous run (previous run's analysis.themes); null on a base run.")
    cost_usd: float = 0.0
    latency_s: Optional[float] = None
    cached: bool = False
    error: Optional[str] = None


class Share(Log):
    count: int
    share: float
    ci_low: float
    ci_high: float


class StanceShares(Log):
    n: int
    support: Share
    neutral: Share
    oppose: Share
    noise_band_points: float = Field(description="Largest half-width of the 95% bootstrap interval across the three shares, in percentage points.")


class PhraseCount(Log):
    phrase: str
    count: int


class Confusion(Log):
    count: int
    rate: float
    ci_low: float
    ci_high: float
    phrases: list[PhraseCount]
    examples: list[str]


class Theme(Log):
    id: str
    label: str
    keywords: list[str]
    count: int
    share: float
    stance_counts: dict[str, int]
    quote: str
    quote_resident_id: str
    name: Optional[str] = Field(default=None, description="Two to five word name of the reason, written by the model; null for 'Other reasons' and when naming failed.")
    summary: Optional[str] = Field(default=None, description="One sentence on what these residents say and why; null as for name.")


class BreakdownGroup(Log):
    value: str
    n: int
    support: float
    neutral: float
    oppose: float
    confused_rate: float
    small: bool = Field(description="True when n is under 8; read the shares as anecdote.")


class Breakdown(Log):
    dimension: str
    groups: list[BreakdownGroup]


class Analysis(Log):
    n_reacted: int
    n_failed: int
    stance: StanceShares
    affected: Optional[StanceShares] = Field(description="Stance over residents with at least one true stake; null when the brief has no stakes.")
    confusion: Confusion
    themes: list[Theme]
    breakdowns: list[Breakdown]
    theme_method: ThemeMethod
    embedding_model: Optional[str] = Field(description="Embedding model used for themes; null for tfidf_kmeans.")


class Suggestion(Log):
    suggestion: str
    evidence: str
    theme_id: Optional[str] = None


class Findings(Log):
    headline: str
    what_is_unclear: list[str]
    reason_stated: bool
    reason_comment: str
    rewrite_suggestions: list[Suggestion]


class StanceChange(Log):
    stance: Stance
    before: float
    after: float
    change_points: float
    ci_low_points: float
    ci_high_points: float
    exceeds_noise: bool


class Transition(Log):
    before: Stance
    after: Stance
    count: int


class ResidentMove(Log):
    resident_id: str
    before: Optional[Stance]
    after: Optional[Stance]
    direction: Literal["toward_support", "toward_oppose", "unchanged", "unpaired"]


class Compare(Log):
    previous_run_id: str
    n_paired: int
    transitions: list[Transition]
    toward_support: int
    toward_oppose: int
    unchanged: int
    changes: list[StanceChange]
    confusion_before: float
    confusion_after: float
    flip_noise_band_points: float = Field(description="Expected random wobble of a share difference at this n, from the measured per-resident flip rate.")
    flip_rate_floor: float
    statement: str
    moves: list[ResidentMove]


class RunRequest(Log):
    text: Optional[str] = None
    has_image: bool = False
    audience_note: Optional[str] = None
    sender: Optional[str] = Field(default=None, description="Who issued the announcement, as given by the sender, or null.")
    source: Optional[str] = Field(default=None, description="Where the announcement appeared (outlet, date, link), as given by the sender, or null.")
    n: int
    seed: int
    previous_run_id: Optional[str] = None
    areas: Optional[list[str]] = Field(default=None, description="Planning areas set by the sender, or null.")
    scope: Optional[ReachScope] = Field(default=None, description="Reach scope forced by the sender, or null.")
    stakes: Optional[list[SenderStake]] = Field(default=None, description="Stakes set by the sender, or null.")


class RunConfig(Log):
    provider: str
    resident_model: str
    strong_model: str
    cost_cap_usd: float
    concurrency: int = Field(description="The fixed in-flight limit for resident calls, or the adaptive limit's starting value.")


class Totals(Log):
    """The run's readout, set once when the run ends (zeros while it is in progress) and repeated in the `done` event."""

    seconds: float = Field(default=0.0, description="Wall time of the run in seconds, from the start of ingest to the end of the last stage.")
    cost_usd: float = Field(default=0.0, description="Model spend of the run in US$, the sum of every stage's cost_usd; cached calls cost nothing.")
    calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0


ScenePlace = Literal["court", "void_deck", "station", "airport", "street", "estate"]
SceneTime = Literal["early_morning", "day", "evening", "night"]
SceneWeather = Literal["clear", "overcast", "rain"]
SceneVignette = Literal["ball_game", "none"]
SceneZone = Literal["at_the_place", "lives_beside", "passing_through"]


class SceneStakeZone(Strict):
    stake_id: str
    zone: SceneZone = Field(description="'at_the_place' if the person uses or does the thing at the place, 'lives_beside' if they live next to it, else 'passing_through'.")


class Scene(Log):
    place: ScenePlace
    time_of_day: SceneTime
    weather: SceneWeather
    vignette: SceneVignette
    stake_zones: dict[str, SceneZone] = Field(description="Exactly the ids of brief.stakes, each mapped to a zone.")
    basis: str


class RunLog(Log):
    schema_version: str = SCHEMA_VERSION
    run_id: str
    kind: Literal["base", "rerun"] = "base"
    previous_run_id: Optional[str] = None
    status: RunStatus = "queued"
    error: Optional[str] = None
    created_at: str
    finished_at: Optional[str] = None
    request: RunRequest
    config: RunConfig
    stages: dict[str, StageInfo]
    totals: Totals = Field(default_factory=Totals)
    brief: Optional[Brief] = None
    scene: Optional[Scene] = None
    residents: list[ResidentEntry] = Field(default_factory=list)
    analysis: Optional[Analysis] = None
    findings: Optional[Findings] = None
    compare: Optional[Compare] = None


STAGES = ("ingest", "scene", "sample", "cards", "react", "analyse", "themes", "findings", "compare")


if __name__ == "__main__":
    import json
    from pathlib import Path

    out = Path(__file__).resolve().parents[1] / "schemas/run_log.schema.json"
    out.write_text(json.dumps(RunLog.model_json_schema(mode="serialization"), indent=2) + "\n")
    print(f"wrote {out}")
