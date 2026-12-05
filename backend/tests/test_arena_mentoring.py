"""Arena mentoring uses only owner-scoped public context."""

from types import SimpleNamespace

import pytest
from clerk_sessions import bearer
from fastapi import HTTPException
from test_arena_integrity import start

from app.academy.curriculum import RECEIVING, course_for
from app.academy.models import Enrollment
from app.arena.models import ArenaAttempt
from app.core.config import Settings
from app.models.entities import Workspace, WorkspaceMember, WorkspaceRole

pytest_plugins = ["test_arena_integrity"]


@pytest.fixture
def arena_client(client):
    return client


def test_mentor_requires_attempt_owner_and_rejects_extra_input(arena_client):
    url = start(arena_client)
    assert arena_client.post(url + "/mentor", json={"mode": "concept", "sql": "SELECT 1"}).status_code == 422
    arena_client.headers.update(bearer("other-mentor@example.com"))
    assert arena_client.post(url + "/mentor", json={"mode": "concept"}).status_code == 404


def test_mentor_without_academy_workspace_uses_published_lesson(arena_client, monkeypatch):
    url = start(arena_client)
    monkeypatch.setattr("app.arena.mentoring.run_structured_task", lambda *a, **k: (_ for _ in ()).throw(AssertionError("AI called")))
    response = arena_client.post(url + "/mentor", json={"mode": "next_step"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["source"] == "course_guide"
    assert body["academy"]["course_slug"] == "receiving-retail-orders"
    assert body["academy"]["lesson_slug"] == "measure-completeness"
    assert "protected_cases" not in response.text


def test_mentor_provider_context_excludes_hidden_and_submission_data(arena_client, monkeypatch):
    url = start(arena_client)
    # This mission recommends the receiving course, so create that owned lab.
    with arena_client.arena_factory() as db:
        user_id = db.query(ArenaAttempt).first().user_id
        workspace = Workspace(name="Mentor Lab", slug="mentor-lab", owner_id=user_id)
        db.add(workspace)
        db.flush()
        db.add(WorkspaceMember(workspace_id=workspace.id, user_id=user_id, role=WorkspaceRole.OWNER))
        db.add(Enrollment(user_id=user_id, course=RECEIVING, version=course_for(RECEIVING)["version"], workspace_id=workspace.id))
        db.commit()
    arena_client.patch(url, json={"sql": "SELECT 'PRIVATE_SQL_123'", "revision": 0}).raise_for_status()
    observed = {}
    def fake_task(db, workspace_id, user, settings, **kwargs):
        observed.update(kwargs)
        assert kwargs["validator"]({"explanation": "Check the row grain.", "question": "What repeats?"})
        return SimpleNamespace(value={"explanation": "Check the row grain.", "question": "What repeats?"})
    monkeypatch.setattr("app.arena.mentoring.run_structured_task", fake_task)
    response = arena_client.post(url + "/mentor", json={"mode": "debug"})
    assert response.status_code == 200, response.text
    assert response.json()["source"] == "ai"
    assert observed["context_override"]["academy"]["lesson"] == "Measure completeness at delivery grain"
    context = str(observed["context_override"])
    for secret in ("PRIVATE_SQL_123", "protected_cases", "reference_sql", "expected_rows", "evaluation_seed"):
        assert secret not in context
    with pytest.raises(ValueError, match="executable SQL"):
        observed["validator"]({"explanation": "```sql SELECT * FROM payments ```", "question": "Why?"})
    def provider_unavailable(*args, **kwargs):
        raise HTTPException(502, "provider failed")
    monkeypatch.setattr("app.arena.mentoring.run_structured_task", provider_unavailable)
    fallback = arena_client.post(url + "/mentor", json={"mode": "debug"})
    assert fallback.status_code == 200
    assert fallback.json()["source"] == "course_guide"
    def quota_reached(*args, **kwargs):
        raise HTTPException(429, "quota reached")
    monkeypatch.setattr("app.arena.mentoring.run_structured_task", quota_reached)
    assert arena_client.post(url + "/mentor", json={"mode": "debug"}).status_code == 429


def test_mentor_production_gate_uses_safe_guide(arena_client, monkeypatch):
    url = start(arena_client)
    monkeypatch.setattr("app.arena.mentoring.get_settings", lambda: Settings(app_env="production"))
    monkeypatch.setattr("app.arena.mentoring.run_structured_task", lambda *a, **k: (_ for _ in ()).throw(AssertionError("AI called")))
    response = arena_client.post(url + "/mentor", json={"mode": "concept"})
    assert response.status_code == 200
    assert response.json()["source"] == "course_guide"
