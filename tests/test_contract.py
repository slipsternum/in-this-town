import json
import shutil
from datetime import datetime

import jsonschema

from app.compare import compare
from app.core.runlog import ResidentEntry
from sim.generic import CHANNEL_IDS
from tests.conftest import FIXTURES, submit, wait_done
from tests.test_runs import REWRITE, SCHEMA, TEXT

TOPS = {"tee", "polo", "oxford_shirt", "linen_shirt", "knit", "light_jacket", "blouse"}
BOTTOMS = {"jeans", "chinos", "shorts", "trousers", "midi_skirt"}
FOOTWEAR = {"sneakers", "sandals", "loafers", "flats"}


def sse(client, run_id):
    with client.stream("GET", f"/runs/{run_id}/events") as r:
        body = "".join(r.iter_text())
    out = []
    for block in body.split("\n\n"):
        lines = dict(line.split(": ", 1) for line in block.splitlines() if ": " in line and not line.startswith(":"))
        if "event" in lines:
            out.append((lines["event"], json.loads(lines["data"])))
    return out


def test_clothing_and_build_are_seeded_per_resident_and_stable_on_rerun(client):
    base = wait_done(client, submit(client, text=TEXT, n=40))
    rerun = wait_done(client, submit(client, text=REWRITE, previous_run_id=base["run_id"]))
    for a, b in zip(base["residents"], rerun["residents"]):
        assert a["clothing"] == b["clothing"] and a["build"] == b["build"]
    for r in base["residents"]:
        c, b = r["clothing"], r["build"]
        assert c["top"] in TOPS and c["bottom"] in BOTTOMS and c["footwear"] in FOOTWEAR
        assert all(len(c[k]) == 7 and c[k].startswith("#") for k in ("top_colour", "bottom_colour"))
        assert b["frame"] in ("slim", "medium", "broad") and 1.4 <= b["height_m"] <= 1.95
        if r["sex"] == "Male":
            assert c["top"] != "blouse" and c["bottom"] != "midi_skirt" and c["footwear"] != "flats"
    assert len({json.dumps(r["clothing"], sort_keys=True) for r in base["residents"]}) > 20


def test_channel_is_an_id_with_the_card_sentence(client):
    log = wait_done(client, submit(client, text=TEXT, n=30))
    for r in log["residents"]:
        assert r["channel"] in CHANNEL_IDS and r["channel_text"]
        assert f"They come across it as {r['channel_text']}." in r["card"]


def test_stated_channel(make_client, tmp_path):
    shutil.copytree(FIXTURES, tmp_path / "fx")
    path = tmp_path / "fx" / "ingest.json"
    brief = json.loads(path.read_text())
    brief["delivery_channel"] = "a letter in the post"
    path.write_text(json.dumps(brief))
    client = make_client(recorded_fixtures=tmp_path / "fx")
    log = wait_done(client, submit(client, text=TEXT, n=20))
    assert {(r["channel"], r["channel_text"]) for r in log["residents"]} == {("stated", "a letter in the post")}


def test_events_carry_timestamps_and_stages_use_running(client):
    run_id = submit(client, text=TEXT, n=20)
    wait_done(client, run_id)
    events = sse(client, run_id)
    ts = [d["t"] for _, d in events]
    assert ts == sorted(ts) and all(isinstance(t, float) and t >= 0 for t in ts)
    assert all(datetime.fromisoformat(d["at"]).utcoffset().total_seconds() == 0 for _, d in events)
    stages = [d for e, d in events if e == "stage"]
    assert {d["status"] for d in stages} <= {"running", "done", "failed"}
    assert stages[0]["status"] == "running"


def test_rerun_carries_previous_stance_and_theme(client):
    base = wait_done(client, submit(client, text=TEXT, n=30))
    assert all(r["previous_stance"] is None and r["previous_theme_id"] is None for r in base["residents"])
    rerun_id = submit(client, text=REWRITE, previous_run_id=base["run_id"])
    rerun = wait_done(client, rerun_id)
    before = {r["id"]: r for r in base["residents"]}
    for r in rerun["residents"]:
        assert r["previous_stance"] == before[r["id"]]["stance"]
        assert r["previous_theme_id"] == before[r["id"]]["theme_id"]
    crowd = next(d for e, d in sse(client, rerun_id) if e == "crowd")
    assert [r["previous_stance"] for r in crowd["residents"]] == [r["previous_stance"] for r in rerun["residents"]]
    assert all(r["previous_theme_id"] for r in crowd["residents"])


def test_rerun_validates_against_schema_and_compare_names(client):
    base = wait_done(client, submit(client, text=TEXT, n=30))
    rerun = wait_done(client, submit(client, text=REWRITE, previous_run_id=base["run_id"]))
    jsonschema.validate(base, SCHEMA)
    jsonschema.validate(rerun, SCHEMA)
    assert base["schema_version"] == "2"
    assert "flip_noise_band_points" in rerun["compare"] and "noise_band_points" not in rerun["compare"]
    assert "noise_band_points" in rerun["analysis"]["stance"]
    assert rerun["analysis"]["theme_method"] == "tfidf_kmeans" and rerun["analysis"]["embedding_model"] is None


def test_schema_requires_every_field():
    def check(node, path):
        if isinstance(node, dict):
            if "properties" in node:
                assert set(node.get("required", [])) == set(node["properties"]), path
            for k, v in node.items():
                check(v, f"{path}/{k}")
        elif isinstance(node, list):
            for i, v in enumerate(node):
                check(v, f"{path}/{i}")

    check(SCHEMA, "")


# ---- compare maths on hand-built stances ----


def entry(i, stance, confused=None):
    return ResidentEntry.model_validate(
        {
            "id": f"r{i}",
            "persona_uuid": f"u{i}",
            "index": i,
            "age": 40,
            "age_band": "30-44",
            "sex": "Female",
            "region": "East",
            "planning_area": "Bedok",
            "occupation": "Clerk",
            "build": {"height_m": 1.6, "frame": "medium"},
            "clothing": {"top": "tee", "bottom": "jeans", "footwear": "sneakers", "top_colour": "#FFFFFF", "bottom_colour": "#000000"},
            "circumstances": {"household": "x", "household_size": 1, "housing": "x", "income_band": 0, "income": "x", "commute": "x", "cares_children": False, "cares_elder": False},
            "temperament": {"trust": "low", "price_sensitivity": "low", "inconvenience_tolerance": "low", "digital_comfort": "low", "attention": "x"},
            "channel": "stated",
            "channel_text": "x",
            "card": "",
            "status": "done",
            "stance": stance,
            "confused_by": confused,
        }
    )


def paired(moves):
    """moves: [(before, after, count)] -> (before entries, after entries)."""
    before, after, i = [], [], 0
    for b, a, count in moves:
        for _ in range(count):
            before.append(entry(i, b))
            after.append(entry(i, a, "unclear" if i % 10 == 0 else None))
            i += 1
    return before, after


def change(cmp, stance):
    return next(c for c in cmp.changes if c.stance == stance)


def test_compare_counts_transitions_and_flags_large_moves():
    before, after = paired(
        [("oppose", "support", 20), ("oppose", "oppose", 20), ("neutral", "support", 10), ("neutral", "neutral", 30), ("support", "support", 20)]
    )
    cmp = compare("prev", before, after, seed=1)
    assert cmp.n_paired == 100
    counts = {(t.before, t.after): t.count for t in cmp.transitions}
    assert counts[("oppose", "support")] == 20 and counts[("neutral", "support")] == 10 and counts[("support", "oppose")] == 0
    assert (cmp.toward_support, cmp.toward_oppose, cmp.unchanged) == (30, 0, 70)
    assert cmp.flip_noise_band_points == 6.5
    s, o, n = change(cmp, "support"), change(cmp, "oppose"), change(cmp, "neutral")
    assert (s.before, s.after, s.change_points) == (0.2, 0.5, 30.0)
    assert (o.change_points, n.change_points) == (-20.0, -10.0)
    assert s.exceeds_noise and o.exceeds_noise and n.exceeds_noise
    assert s.ci_low_points > 0 and o.ci_high_points < 0


def test_compare_small_but_significant_move_stays_inside_the_noise_band():
    before, after = paired([("neutral", "support", 5), ("neutral", "neutral", 45), ("support", "support", 50)])
    cmp = compare("prev", before, after, seed=1)
    s = change(cmp, "support")
    assert s.change_points == 5.0 and s.ci_low_points > 0
    assert cmp.flip_noise_band_points == 6.5
    assert not s.exceeds_noise


def test_compare_balanced_swaps_show_no_net_change():
    before, after = paired([("oppose", "support", 4), ("support", "oppose", 4), ("neutral", "neutral", 92)])
    cmp = compare("prev", before, after, seed=1)
    assert (cmp.toward_support, cmp.toward_oppose) == (4, 4)
    assert change(cmp, "support").change_points == 0.0 and not change(cmp, "support").exceeds_noise
