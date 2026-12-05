from pydantic import Field

from app.core.runlog import SceneStakeZone, ScenePlace, SceneTime, SceneVignette, SceneWeather, Strict


class SceneOut(Strict):
    place: ScenePlace
    time_of_day: SceneTime
    weather: SceneWeather
    vignette: SceneVignette
    stake_zones: list[SceneStakeZone] = Field(description="One entry per stake id given.")
    basis: str = Field(description="One short sentence on why.")
