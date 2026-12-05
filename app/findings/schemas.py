from typing import Optional

from pydantic import Field

from app.core.runlog import Strict


class SuggestionOut(Strict):
    suggestion: str = Field(description="One concrete rewrite, saying what to add, remove or change in the message.")
    evidence: str = Field(description="The counts or quotes from this run that justify it.")
    theme_id: Optional[str] = Field(description="The id of the reason theme it answers, or null.")


class FindingsOut(Strict):
    headline: str
    what_is_unclear: list[str] = Field(description="At most 4 points residents found unclear, each with its count.")
    reason_comment: str = Field(description="One or two sentences on whether the message gives a reason and how residents responded to it.")
    rewrite_suggestions: list[SuggestionOut] = Field(description="At most 3.")
