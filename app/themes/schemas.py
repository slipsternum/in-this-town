from pydantic import Field

from app.core.runlog import Strict


class ThemeNameOut(Strict):
    name: str = Field(min_length=2, description="2 to 5 words, Title Case, a noun phrase naming the reason.")
    summary: str = Field(min_length=2, description="One plain sentence, at most 25 words, in the third person.")
