import base64
import json
from collections import Counter

from tests.conftest import wait_done
from tests.test_reach_stakes import BESIDE, fixtures, reach  # noqa: F401
from tests.test_runs import TEXT


def counts(rows):
    return {r["planning_area"]: r["residents"] for r in rows}


def test_areas_scope_gives_two_options_and_matches_a_run(make_client, fixtures):  # noqa: F811
    client = make_client(recorded_fixtures=fixtures(reach("areas", ["Sengkang", "Punggol"], "Sengkang and Punggol town councils"), [BESIDE]))
    r = client.post("/audience", json={"text": TEXT, "n": 40, "seed": 3})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["recommended"] == "suggested" and body["n"] == 40 and body["cost_usd"] > 0
    suggested, national = body["options"]
    assert suggested["id"] == "suggested" and suggested["scope"] == "areas"
    assert suggested["label"] == "Residents of Sengkang and Punggol"
    assert "Sengkang and Punggol town councils" in suggested["reason"]
    assert set(counts(suggested["areas"])) == {"Sengkang", "Punggol"} and sum(counts(suggested["areas"]).values()) == 40
    assert [a["residents"] for a in suggested["areas"]] == sorted((a["residents"] for a in suggested["areas"]), reverse=True)
    assert suggested["stakes"][0]["id"] == "lives_beside_court" and suggested["stakes"] == national["stakes"]
    assert national["id"] == "national" and national["label"] == "All Towns" and national["scope"] == "national"
    assert national["planning_areas"] == [] and national["place"] is None
    assert sum(counts(national["areas"]).values()) == 40 and len({a["region"] for a in national["areas"]}) > 1
    assert "persona" not in json.dumps(body).lower()

    run = wait_done(client, client.post("/runs", json={"text": TEXT, "n": 40, "seed": 3}).json()["run_id"])
    assert counts(suggested["areas"]) == dict(Counter(x["planning_area"] for x in run["residents"]))


def test_national_draw_matches_a_national_run(make_client, fixtures):  # noqa: F811
    client = make_client(recorded_fixtures=fixtures())
    body = client.post("/audience", json={"text": TEXT, "n": 60, "seed": 5}).json()
    assert [o["id"] for o in body["options"]] == ["suggested"]
    only = body["options"][0]
    assert only["label"] == "All Towns" and only["scope"] == "national" and only["note"] is None
    run = wait_done(client, client.post("/runs", json={"text": TEXT, "n": 60, "seed": 5}).json()["run_id"])
    assert counts(only["areas"]) == dict(Counter(x["planning_area"] for x in run["residents"]))


def test_destination_label(make_client, fixtures):  # noqa: F811
    client = make_client(recorded_fixtures=fixtures(reach("destination", [], "a shopping street", "Orchard Road")))
    body = client.post("/audience", json={"text": TEXT}).json()
    assert body["options"][0]["label"] == "People Who Go to Orchard Road" and body["options"][0]["place"] == "Orchard Road"
    assert body["options"][1]["id"] == "national"


def test_many_areas_label_and_small_area_cap(make_client, fixtures):  # noqa: F811
    client = make_client(recorded_fixtures=fixtures(reach("areas", ["Sengkang", "Punggol", "Bedok"], "named")))
    assert client.post("/audience", json={"text": TEXT}).json()["options"][0]["label"] == "Residents of Sengkang and 2 Other Towns"
    client = make_client(recorded_fixtures=fixtures(reach("areas", ["Southern Islands"], "named")))
    body = client.post("/audience", json={"text": TEXT, "n": 20}).json()
    first = body["options"][0]
    assert 0 < body["n"] < 20 and sum(counts(first["areas"]).values()) == body["n"]
    assert first["note"] and "Southern Islands" in first["note"]


def test_following_run_hits_the_ingest_cache(make_client):
    client = make_client()
    assert client.post("/audience", json={"text": TEXT}).status_code == 200
    run = wait_done(client, client.post("/runs", json={"text": TEXT}).json()["run_id"])
    assert run["stages"]["ingest"]["calls"] == run["stages"]["ingest"]["cached_calls"] == 1
    rows = [json.loads(line) for line in client.request_log.read_text().splitlines()]
    assert sum(r["kind"] == "ingest" for r in rows) == 1


def test_multipart_and_validation(client):
    ok = client.post("/audience", data={"text": TEXT, "n": "30"})
    assert ok.status_code == 200 and ok.json()["n"] == 30
    assert client.post("/audience", json={}).status_code == 422
    assert client.post("/audience", json={"text": TEXT, "n": 5}).status_code == 422
    assert client.post("/audience", json={"text": TEXT, "n": "x"}).status_code == 422
    bad = base64.b64encode(b"not an image").decode()
    assert client.post("/audience", json={"image_base64": bad}).status_code == 422


def test_daily_cap_returns_429_like_runs(make_client):
    client = make_client(daily_cost_cap_usd=1e-9)
    assert client.post("/audience", json={"text": TEXT}).status_code == 200
    runs = client.post("/runs", json={"text": TEXT})
    audience = client.post("/audience", json={"text": TEXT})
    assert runs.status_code == audience.status_code == 429 and runs.json() == audience.json()


def test_a_town_council_issuer_places_a_notice_that_names_no_town(make_client, fixtures):  # noqa: F811
    client = make_client(recorded_fixtures=fixtures())
    body = {"text": TEXT, "n": 40, "seed": 3, "sender": "Sengkang Town Council", "source": "Mothership, 2026-10-22"}
    suggested = client.post("/audience", json=body).json()["options"][0]
    assert suggested["scope"] == "areas" and suggested["planning_areas"] == ["Sengkang"]
    assert suggested["label"] == "Residents of Sengkang" and "Sengkang Town Council" in suggested["reason"]
    req = next(json.loads(line) for line in client.request_log.read_text().splitlines() if json.loads(line)["kind"] == "ingest")
    assert "Sengkang Town Council" in req["user"] and "Mothership, 2026-10-22" in req["user"]
    run = wait_done(client, client.post("/runs", json=body).json()["run_id"])
    assert run["request"]["sender"] == "Sengkang Town Council" and run["request"]["source"] == "Mothership, 2026-10-22"
    assert run["brief"]["reach"]["planning_areas"] == ["Sengkang"]
    assert {x["planning_area"] for x in run["residents"]} == {"Sengkang"}


def test_sender_and_source_are_validated(client):
    assert client.post("/audience", json={"text": TEXT, "sender": 3}).status_code == 422
    assert client.post("/runs", json={"text": TEXT, "source": "x" * 401}).status_code == 422
