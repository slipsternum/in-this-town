from typing import Optional

from pydantic import Field

from app.core.runlog import Stance, Strict


class ReactionOut(Strict):
    stance: Stance
    reaction: str = Field(min_length=3)
    main_reason: str = Field(min_length=2)
    would_do: str = Field(min_length=2)
    confused_by: Optional[str]
