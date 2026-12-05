import asyncio
import json
import re
from pathlib import Path

from app.analyse.service import themes
from app.core.runlog import ResidentEntry

REASONS = json.loads((Path(__file__).parent / "fixtures" / "pickle_reasons.json").read_text())
NOT_AFFECTED = re.compile(r"affect|impact|does not play|not my|not applicable|don't play", re.I)
QUIET = re.compile(r"quiet", re.I)


def entries(reasons, stances=None):
    return [
        ResidentEntry.model_construct(
            id=f"r{i}", status="done", stance=stances[i] if stances else "neutral", reaction=f"reaction {i}", main_reason=r, theme_id=None
        )
        for i, r in enumerate(reasons)
    ]


def run(reasons, stances=None):
    done = entries(reasons, stances)
    out = asyncio.run(themes(done, None))
    return done, out


def test_near_duplicate_reasons_merge_into_a_few_themes():
    done, out = run(REASONS)
    assert 3 <= len(out) <= 6
    assert sum(t.count for t in out) == len(REASONS)
    assert [t.id for t in out] == [f"t{i}" for i in range(1, len(out) + 1)]
    assert all(t.count >= 0.03 * len(REASONS) for t in out)


def test_not_affected_family_is_one_theme():
    done, _ = run(REASONS)
    ids = {e.theme_id for e, r in zip(done, REASONS) if re.search(r"affect|impact", r, re.I) and re.search(r"\bno|not|n't", r, re.I)}
    assert len(ids) == 1


def test_quiet_family_is_one_theme_apart_from_the_not_affected_family():
    done, _ = run(REASONS)
    quiet = {e.theme_id for e, r in zip(done, REASONS) if QUIET.search(r)}
    unaffected = {e.theme_id for e, r in zip(done, REASONS) if re.search(r"affect|impact", r, re.I) and re.search(r"\bno|not|n't", r, re.I)}
    assert len(quiet) == 1
    assert quiet.isdisjoint(unaffected)


def test_theme_ids_are_stable_for_the_same_input():
    first, out1 = run(REASONS)
    second, out2 = run(REASONS)
    assert [e.theme_id for e in first] == [e.theme_id for e in second]
    assert [(t.id, t.label, t.count) for t in out1] == [(t.id, t.label, t.count) for t in out2]


def test_label_is_one_of_the_reasons_and_matches_its_theme():
    done, out = run(REASONS)
    for t in out:
        assert t.label == "Other reasons" or t.label in {e.main_reason for e in done if e.theme_id == t.id}
    assert "Other reasons" not in [t.label for t in out[:-1]]


def test_small_crowds_do_not_fail():
    done, out = run(["too noisy", "too noisy", "cost"])
    assert sum(t.count for t in out) == 3
    assert asyncio.run(themes([], None)) == []


OPPOSE = ["slows down walking on escalators", "slows down my routine", "slows down daily routine", "slows down my commute"]
NEUTRAL = ["does not affect my commute", "no personal impact on my routine", "not affected by the trial", "does not affect me"]


def mixed():
    reasons = NEUTRAL * 10 + OPPOSE * 2 + ["improves commuter safety", "better safety for commuters", "commuter safety"] * 5
    stances = ["neutral"] * 40 + ["oppose"] * 8 + ["support"] * 15
    return reasons, stances


def test_opposers_get_their_own_theme_beside_a_larger_neutral_group():
    reasons, stances = mixed()
    done, out = run(reasons, stances)
    for t in out:
        if t.label != "Other reasons":
            assert sum(c > 0 for c in t.stance_counts.values()) == 1
    oppose = [t for t in out if t.stance_counts["oppose"] > 0]
    assert len(oppose) == 1 and oppose[0].count == 8 and oppose[0].label != "Other reasons"


def test_paraphrases_within_a_stance_still_merge():
    reasons, stances = mixed()
    _, out = run(reasons, stances)
    neutral = [t for t in out if t.stance_counts["neutral"] > 0]
    assert len(neutral) == 1 and neutral[0].count == 40


def test_mixed_stance_counts_sum_ids_and_order():
    reasons, stances = mixed()
    done, out = run(reasons, stances)
    again, out2 = run(reasons, stances)
    assert sum(t.count for t in out) == len(reasons)
    assert [t.id for t in out] == [f"t{i}" for i in range(1, len(out) + 1)]
    assert [e.theme_id for e in done] == [e.theme_id for e in again]
    assert [(t.id, t.label, t.count) for t in out] == [(t.id, t.label, t.count) for t in out2]
    assert "Other reasons" not in [t.label for t in out[:-1]]
