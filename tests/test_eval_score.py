import json

import pytest

from eval import score as sc


def share(count, n):
    return {"count": count, "share": count / n, "ci_low": max(count / n - 0.1, 0), "ci_high": min(count / n + 0.1, 1)}


def stance(n, s, u, o):
    return {"n": n, "support": share(s, n), "neutral": share(u, n), "oppose": share(o, n), "noise_band_points": 10.0}


RUN = {
    "brief": {"reach": {"scope": "areas", "planning_areas": ["Sengkang"], "note": None}},
    "analysis": {
        "stance": stance(100, 20, 50, 30),
        "affected": stance(25, 15, 5, 5),
        "themes": [
            {"label": "noise from the ball hitting paddles", "keywords": ["noise", "sleep", "night"]},
            {"label": "want more courts", "keywords": ["courts", "space"]},
        ],
    },
}
CASE = {
    "id": "x",
    "title": "Case",
    "source_note": "coded by one coder",
    "n_coded": 20,
    "stance_counts": {"support": 10, "neutral": 4, "oppose": 6},
    "themes": [{"label": "noise relief", "count": 3}, {"label": "need more courts", "count": 2}, {"label": "town council responsiveness", "count": 2}],
}


def test_score_shares_intervals_and_theme_matching():
    out = sc.score(RUN, CASE)
    assert out["real"] == {"n": 20, "support": 0.5, "neutral": 0.2, "oppose": 0.3}
    assert out["simulated"]["n"] == 100 and out["simulated"]["neutral"] == 0.5
    assert out["simulated"]["ci"]["support"] == pytest.approx([0.1, 0.3])
    assert out["simulated_affected"]["n"] == 25 and out["simulated_affected"]["support"] == 0.6
    got = {t["real_theme"]: t["matched_sim_theme"] for t in out["theme_overlap"]}
    assert got == {"noise relief": "noise from the ball hitting paddles", "need more courts": "want more courts", "town council responsiveness": None}
    for caveat in ("choose to comment", "small", "one coder"):
        assert caveat in out["notes"]
    assert "Sengkang" in out["notes"]


def test_no_affected_gives_null_and_merge_combines(tmp_path):
    run = {**RUN, "analysis": {**RUN["analysis"], "affected": None}}
    assert sc.score(run, CASE)["simulated_affected"] is None
    a, b = tmp_path / "a.json", tmp_path / "b.json"
    a.write_text(json.dumps({"cases": [sc.score(RUN, CASE)]}))
    b.write_text(json.dumps({"cases": [sc.score(run, {**CASE, "title": "Other"})]}))
    import subprocess, sys

    out = tmp_path / "all.json"
    subprocess.run([sys.executable, "-m", "eval.score", "--merge", str(a), str(b), "--out", str(out)], check=True, capture_output=True)
    assert [c["title"] for c in json.loads(out.read_text())["cases"]] == ["Case", "Other"]
