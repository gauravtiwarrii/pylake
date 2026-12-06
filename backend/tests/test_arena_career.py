"""Career pathways expose only persisted, owner-scoped solve evidence."""

import json
from uuid import UUID

import pytest
from clerk_sessions import bearer
from test_arena_integrity import save, start

from app.arena.career import _progress
from app.arena.models import ArenaAttempt, ArenaMissionVersion, ArenaSubmission

pytest_plugins = ["test_arena_integrity"]


@pytest.fixture
def arena_client(client):
    return client


def test_career_has_explicit_unmet_criteria_without_evidence(arena_client):
    response = arena_client.get("/api/v1/arena/career")
    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    body = response.json()
    assert body["verified_mission_count"] == 0
    assert body["available_mission_count"] > 0
    assert body["evidence"] == []
    assert all(not path["ready_for_practice"] for path in body["pathways"])
    assert all(check["actual"] == 0 and check["remaining"] == check["required"]
               for path in body["pathways"] for check in path["requirements"])
    assert body["next_mission"]["difficulty_rank"] == 1
    assert "employment" in body["scope"]


def test_career_counts_one_verified_mission_and_hides_private_evidence(arena_client):
    first = start(arena_client)
    save(arena_client, first).raise_for_status()
    result = arena_client.post(first + "/submit", json={"revision": 1})
    assert result.status_code == 200 and result.json()["result"]["passed"]
    second = start(arena_client)
    arena_client.post(second + "/hints", json={"level": 1}).raise_for_status()
    save(arena_client, second).raise_for_status()
    result = arena_client.post(second + "/submit", json={"revision": 1})
    assert result.status_code == 200 and result.json()["result"]["passed"]

    response = arena_client.get("/api/v1/arena/career")
    body = response.json()
    assert body["verified_mission_count"] == 1
    assert body["counts"]["unassisted_missions"] == 1
    assert body["evidence"][0]["mission_slug"] == "payment-duplicate-audit"
    assert body["evidence"][0]["assisted"] is False
    assert body["evidence"][0]["score"] == 100
    assert body["evidence"][0]["mission_version"] == 1
    assert body["next_mission"]["slug"] != "payment-duplicate-audit"
    serialized = json.dumps(body)
    for private in ("sql_text", "evaluation_seed", "reference_sql", "protected_cases", "expected_rows"):
        assert private not in serialized
    arena_client.headers.update(bearer("other-career@example.com"))
    other = arena_client.get("/api/v1/arena/career")
    assert other.status_code == 200
    assert other.json()["verified_mission_count"] == 0
    assert other.json()["evidence"] == []


def test_pathway_thresholds_use_real_counts_and_target_next_gap():
    missions = {}
    evidence = []
    for index in range(1, 11):
        slug = f"mission-{index}"
        rank = 1 if index <= 3 else 3
        category = ("SQL engineering" if index <= 3 else
                    "Pipeline engineering" if index <= 6 else "Data quality")
        missions[slug] = {"slug": slug, "version": 1, "title": slug,
                          "category": category, "difficulty_rank": rank}
        if index <= 6:
            evidence.append({"mission_slug": slug, "difficulty_rank": rank,
                             "skill_category": category, "assisted": index in (5, 6)})
    result = _progress(missions, evidence)
    foundation, practitioner, cross_domain = result["pathways"]
    assert foundation["ready_for_practice"]
    assert practitioner["ready_for_practice"]
    assert not cross_domain["ready_for_practice"]
    unmet = {item["id"]: item for item in cross_domain["requirements"] if not item["met"]}
    assert unmet["medium_missions"]["actual"] == 3
    assert unmet["medium_missions"]["remaining"] == 5
    assert unmet["skill_categories"]["actual"] == 2
    assert result["next_mission"]["difficulty_rank"] == 3
    assert result["next_mission"]["category"] == "Data quality"


def test_career_rejects_inconsistent_persisted_grading_evidence(arena_client):
    urls = [start(arena_client), start(arena_client)]
    with arena_client.arena_factory() as db:
        for index, url in enumerate(urls):
            attempt = db.get(ArenaAttempt, UUID(url.rsplit("/", 1)[1]))
            version = db.query(ArenaMissionVersion).filter_by(
                slug=attempt.mission_slug, version=attempt.mission_version
            ).one()
            attempt.status = "COMPLETED"
            db.add(ArenaSubmission(
                attempt_id=attempt.id, mission_version_id=version.id,
                revision=0, sql_text="SELECT 1", fingerprint="test", evaluation_seed="test",
                evaluator_version=("unsupported" if index == 0 else version.evaluator_version),
                assisted=False, hint_level=0,
                result={"passed": True, "score": (100 if index == 0 else 40)},
            ))
        db.commit()
    body = arena_client.get("/api/v1/arena/career").json()
    assert body["verified_mission_count"] == 0
    assert body["evidence"] == []
