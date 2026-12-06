"""Competition rankings must derive only from post-enrollment submissions."""

from datetime import timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from test_arena_integrity import save, start

from app.arena.competition_models import ArenaCompetition, ArenaCompetitionEntry
from app.arena.competitions import (
    CompetitionCreate,
    _organizer,
    create_competition,
    enroll,
    leaderboard,
    my_enrollment,
)
from app.arena.versioning import mission_version
from app.models.entities import User, utcnow

pytest_plugins = ("test_arena_integrity",)


def _user(db):
    return db.query(User).filter_by(email="integrity@example.com").one()


def _competition(db):
    version = mission_version(db, "payment-duplicate-audit", 1)
    item = ArenaCompetition(
        slug="payments-clinic", title="Payments clinic",
        mission_version_id=version.id,
        opens_at=utcnow() - timedelta(minutes=1),
        closes_at=utcnow() + timedelta(hours=1),
        created_by_clerk_id="organizer-test",
    )
    db.add(item)
    db.commit()
    return item


def _ranking(db):
    return leaderboard("payments-clinic", limit=50, offset=0, db=db, _user=_user(db))


def test_rankings_require_enrollment_before_attempt_and_verified_submit(client):
    prior = start(client)
    save(client, prior).raise_for_status()
    client.post(prior + "/submit").raise_for_status()
    with client.arena_factory() as db:
        _competition(db)
        user = _user(db)
        enrollment = enroll("payments-clinic", db=db, user=user)
        assert enrollment == enroll("payments-clinic", db=db, user=user)
        assert enrollment == my_enrollment("payments-clinic", db=db, user=user)
        assert enrollment["alias"].startswith("engineer-")
        assert _ranking(db)["rankings"] == []
        assert _ranking(db)["enrolled_count"] == 1

    current = start(client)
    save(client, current).raise_for_status()
    submission = client.post(current + "/submit")
    assert submission.status_code == 200, submission.text
    assert submission.json()["result"]["passed"] is True
    with client.arena_factory() as db:
        ranking = _ranking(db)
        assert ranking["verified_count"] == 1
        assert ranking["rankings"][0]["rank"] == 1
        assert ranking["rankings"][0]["alias"] == enrollment["alias"]
        assert "user_id" not in str(ranking)
        assert "sql" not in str(ranking).lower()


def test_authenticated_competition_api_exposes_only_evidence(client):
    with client.arena_factory() as db:
        _competition(db)
    listing = client.get("/api/v1/arena/competitions")
    assert listing.status_code == 200
    assert listing.json()["total"] == 1
    assert listing.json()["competitions"][0]["slug"] == "payments-clinic"
    assert client.get("/api/v1/arena/competitions/payments-clinic/me").status_code == 404
    enrollment = client.post("/api/v1/arena/competitions/payments-clinic/enrollment")
    assert enrollment.status_code == 201
    assert enrollment.json()["alias"].startswith("engineer-")
    leaderboard_response = client.get("/api/v1/arena/competitions/payments-clinic/leaderboard")
    assert leaderboard_response.status_code == 200
    assert leaderboard_response.json()["verified_count"] == 0
    assert leaderboard_response.json()["rankings"] == []


def test_assisted_or_unpassed_submissions_cannot_rank(client):
    with client.arena_factory() as db:
        _competition(db)
        enroll("payments-clinic", db=db, user=_user(db))
    attempt = start(client)
    client.post(attempt + "/hints", json={"level": 1}).raise_for_status()
    save(client, attempt).raise_for_status()
    response = client.post(attempt + "/submit")
    assert response.status_code == 200
    assert response.json()["submission"]["assisted"] is True
    with client.arena_factory() as db:
        assert _ranking(db)["rankings"] == []


def test_owner_scope_and_immutable_enrollment(client):
    with client.arena_factory() as db:
        competition = _competition(db)
        entry = enroll("payments-clinic", db=db, user=_user(db))
        other = User(email="different@example.com", full_name="Different",
                     hashed_password="clerk-managed:no-local-password",
                     clerk_user_id="user_different")
        db.add(other)
        db.commit()
        with pytest.raises(HTTPException) as error:
            my_enrollment("payments-clinic", db=db, user=other)
        assert error.value.status_code == 404
        stored = db.query(ArenaCompetitionEntry).filter_by(competition_id=competition.id).one()
        assert stored.alias == entry["alias"]
        stored.alias = "changed"
        with pytest.raises(ValueError, match="append-only"):
            db.commit()
        db.rollback()
        competition.title = "changed"
        with pytest.raises(ValueError, match="append-only"):
            db.commit()


def test_organizer_allowlist_and_production_creation_gate(client, monkeypatch):
    with client.arena_factory() as db:
        user = _user(db)
        body = CompetitionCreate(
            slug="future-clinic-" + uuid4().hex[:8], title="Future clinic",
            mission_slug="payment-duplicate-audit", mission_version=1,
            opens_at=utcnow() + timedelta(days=1),
            closes_at=utcnow() + timedelta(days=2),
        )
        monkeypatch.setattr("app.arena.competitions.get_settings", lambda: SimpleNamespace(
            arena_author_ids="", app_env="development",
        ))
        with pytest.raises(HTTPException) as error:
            _organizer(user)
        assert error.value.status_code == 403
        monkeypatch.setattr("app.arena.competitions.get_settings", lambda: SimpleNamespace(
            arena_author_ids=user.clerk_user_id, app_env="production",
        ))
        assert _organizer(user) is user
        with pytest.raises(HTTPException) as error:
            create_competition(body, db=db, organizer=user)
        assert error.value.status_code == 503
        monkeypatch.setattr("app.arena.competitions.get_settings", lambda: SimpleNamespace(
            arena_author_ids=user.clerk_user_id, app_env="development",
        ))
        created = create_competition(body, db=db, organizer=user)
        assert created["mission_slug"] == "payment-duplicate-audit"
        with pytest.raises(HTTPException) as error:
            create_competition(body, db=db, organizer=user)
        assert error.value.status_code == 409
