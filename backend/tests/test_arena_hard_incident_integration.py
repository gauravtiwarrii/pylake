"""Registered and authenticated paths for the bounded Hard incident missions."""

import json
from uuid import uuid4

import pytest

from app.arena import evaluator
from app.arena.catalog import MISSIONS, public_mission
from app.arena.hard_incident_missions import HARD_INCIDENT_MISSIONS, EVALUATOR_TYPE


pytest_plugins = ("test_arena_integrity",)


@pytest.mark.parametrize("mission", HARD_INCIDENT_MISSIONS, ids=lambda item: item["slug"])
def test_registered_incident_reference_and_private_boundary(mission):
    assert sum(item["slug"] == mission["slug"] for item in MISSIONS) == 1
    public = public_mission(mission)
    assert "reference_config" not in public
    assert "expected_rows" not in public
    assert "generator_version" not in public
    answer = json.dumps(mission["reference_config"])
    result = evaluator.evaluate(mission["slug"], answer, seed="integration-seed",
                                mission=mission, evaluator_version=EVALUATOR_TYPE)
    assert result["passed"] and result["score"] == 100
    assert evaluator.practice(mission, answer, tests=True,
                              evaluator_version=EVALUATOR_TYPE)["passed"] is True
    with pytest.raises(evaluator.ExecutionUnavailable):
        evaluator.evaluate(mission["slug"], answer, mission=mission,
                           evaluator_version="hard-pipeline-v2")


@pytest.mark.parametrize("mission", HARD_INCIDENT_MISSIONS, ids=lambda item: item["slug"])
def test_authenticated_incident_submission_awards_xp_once(client, mission):
    created = client.post("/api/v1/arena/attempts", json={
        "mission_slug": mission["slug"], "idempotency_key": str(uuid4()),
    })
    assert created.status_code == 201, created.text
    url = f"/api/v1/arena/attempts/{created.json()['id']}"
    answer = json.dumps(mission["reference_config"])
    public = client.post(url + "/run", json={"sql": answer})
    assert public.status_code == 200, public.text
    assert public.json()["score"] is None and public.json()["xp_awarded"] == 0
    saved = client.patch(url, json={"sql": answer, "revision": 0})
    assert saved.status_code == 200, saved.text
    submitted = client.post(url + "/submit", json={"revision": 1})
    assert submitted.status_code == 200, submitted.text
    body = submitted.json()
    assert body["result"]["passed"] is True
    assert body["result"]["xp_awarded"] == mission["xp_reward"]
    assert body["submission"]["evaluator_version"] == EVALUATOR_TYPE
    assert "reference_config" not in json.dumps(body)
    repeat = client.post(url + "/submit", json={"revision": 1})
    assert repeat.status_code == 200 and repeat.json()["result"]["xp_awarded"] == 0
