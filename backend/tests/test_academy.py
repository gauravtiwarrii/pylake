from uuid import UUID, uuid4
import csv
from io import StringIO

import pytest
from fastapi import HTTPException

from app.academy.revoke import revoke
from app.academy import lab
from app.academy.curriculum import CHECKS, COUNTS, INTRO, RECEIVING, QUESTIONS, COURSES
from app.services import pipeline_engine
from test_milestone10_autopilot import actions, create_workspace, environment, login

BASE = "/api/v1/academy"
SOLUTIONS = {
    INTRO: "SELECT region, SUM(quantity*unit_price) AS revenue FROM (SELECT DISTINCT * FROM orders WHERE quantity>0) d GROUP BY region",
    COUNTS: "SELECT region, COUNT(DISTINCT order_id) AS valid_orders FROM orders WHERE quantity>0 GROUP BY region",
    RECEIVING: "SELECT region, COUNT(*) - COUNT(quantity) AS missing_quantity FROM orders GROUP BY region",
}


def test_learning_path(environment, monkeypatch, tmp_path):
    client, _, _, sessions = environment
    storage = actions.get_storage()
    monkeypatch.setattr(lab, "get_storage", lambda: storage)
    monkeypatch.setattr(pipeline_engine, "SessionLocal", sessions)
    monkeypatch.setattr(pipeline_engine, "get_storage", lambda: storage)
    catalog = client.get(BASE + "/catalog").json()
    source = list(
        csv.DictReader(StringIO(client.get(BASE + "/datasets/orders.csv").text))
    )
    assert len(source) == 5 and source[-1]["quantity"] == ""
    assert catalog["paths"][0]["courses"] == [INTRO, COUNTS]
    assert client.get(BASE + "/me").status_code == 401
    personal, headers = create_workspace(client, "learner@example.com", "learn")
    assert (
        client.post(f"{BASE}/courses/{COUNTS}/enroll", headers=headers).status_code
        == 409
    )
    for slug in (INTRO, COUNTS, RECEIVING):
        url = f"{BASE}/courses/{slug}"
        course = client.get(url).json()

        def post(route, data=None):
            response = client.post(url + route, json=data, headers=headers)
            assert response.status_code == 200, response.text
            return response.json()

        assert post("/enroll") == post("/enroll")
        assert client.post(url + "/lab", headers=headers).status_code == 409
        lessons = course["lessons"]
        for index, lesson in enumerate(lessons):
            route = "/lessons/" + lesson["slug"]
            assert not post(
                route + "/check", {"answer": (CHECKS[slug][index] + 1) % 3}
            )["passed"]
            assert post(route + "/check", {"answer": CHECKS[slug][index]})["passed"]
            assert post("/sql", {"sql": lesson["example_sql"]})["rows"]
        note = {"text": "Keep delivery grain explicit", "bookmarked": True}
        assert (
            client.put(
                url + "/lessons/" + lessons[0]["slug"] + "/note",
                json=note,
                headers=headers,
            ).status_code
            == 200
        )
        assert not post("/sql", {"sql": "select * from orders", "submit": True})[
            "passed"
        ]
        assert post("/sql", {"sql": SOLUTIONS[slug], "submit": True})["passed"]
        if slug == RECEIVING:
            workspace = post("/receiving-workspace")["workspace_id"]
            assert workspace != personal and post("/receiving-workspace")["workspace_id"] == workspace
            fixture = client.get(BASE + "/datasets/orders.csv").content

            def upload(target, content):
                response = client.post(
                    f"/api/v1/workspaces/{target}/datasets/upload", headers=headers,
                    files={"file": ("orders.csv", content, "text/csv")},
                )
                assert response.status_code == 201, response.text
                return response.json()["id"]

            upload(personal, fixture)
            assert client.post(url + "/lab", headers=headers).status_code == 409
            upload(workspace, fixture.replace(b"East", b"West"))
            assert client.post(url + "/lab", headers=headers).status_code == 409
            dataset_id = upload(workspace, fixture)
        run = post("/lab")
        assert post("/lab") == run
        assert client.post(url + "/lab/verify", headers=headers).status_code == 409
        job = pipeline_engine.claim_next_job("academy-test")
        assert str(job.id) == run["run_id"]
        pipeline_engine.execute_pipeline_run(job.id)
        output = post("/lab/verify")
        assert dict(output["rows"]) == {
            INTRO: {"East": 42, "West": 4}, COUNTS: {"East": 2, "West": 1},
            RECEIVING: {"East": 0, "West": 1},
        }[slug]
        answers = {k: v for k, _, _, v in QUESTIONS[slug]}
        assert (
            post(
                "/assessment",
                {
                    "answers": {k: (v + 1) % 3 for k, v in answers.items()},
                    "submission_key": str(uuid4()),
                },
            )["score"]
            == 0
        )
        payload = {"answers": answers, "submission_key": str(uuid4())}
        assert (
            post("/assessment", payload)["score"]
            == post("/assessment", payload)["score"]
            == 100
        )
        snapshot = next(
            e for e in client.get(BASE + "/me").json() if e["course"] == slug
        )
        assert (
            len(snapshot["attempts"]) == 2
            and snapshot["notes"][lessons[0]["slug"]] == note
        )
        identifier = snapshot["credential"]["id"]
        if slug == RECEIVING:
            assert snapshot["dataset_id"] == dataset_id
        cert = BASE + "/certificates/" + identifier
        verify = BASE + "/verify/" + identifier
        private = client.get(verify)
        unknown = client.get(f"{BASE}/verify/{uuid4()}")
        assert private.status_code == unknown.status_code == 404
        assert private.json()["detail"] == unknown.json()["detail"]
        pdf = client.get(cert + "/pdf").content
        assert pdf.startswith(b"%PDF")
        (tmp_path / f"{slug}.pdf").write_bytes(pdf)
        assert (
            client.patch(cert, json={"public": True}, headers=headers).status_code
            == 200
        )
        del client.headers["Authorization"]
        assert client.get(verify).json()["course"] == course["title"]
        assert client.get(cert + "/pdf").status_code == 401
        headers = login(client, "learner@example.com")
        client.patch(cert, json={"public": False}, headers=headers).raise_for_status()
        assert client.get(verify).status_code == 404
        client.patch(cert, json={"public": True}, headers=headers).raise_for_status()
        snapshot["credential"]["public"] = True
        assert snapshot in client.get(BASE + "/me").json()
    with sessions() as db:
        revoke(db, UUID(identifier))
    assert client.get(verify).json()["status"] == "Revoked"
    assert client.get(cert + "/pdf").status_code == 410
    _, other = create_workspace(client, "other@example.com", "other")
    assert client.get(cert + "/pdf").status_code == 404
    assert client.patch(cert, json={"public": False}, headers=other).status_code == 404
    assert client.get(BASE + "/me").json() == []
    assert client.get(f"/api/v1/workspaces/{workspace}/datasets/{dataset_id}", headers=other).status_code in (403, 404)
    assert client.post(f"{BASE}/courses/{RECEIVING}/receiving-workspace", headers=other).status_code == 404


@pytest.mark.parametrize(
    "sql",
    [
        "select * from other",
        "select * from orders;select * from orders",
        "select * from range(1000)",
        "select * from orders cross join orders o",
    ],
)
def test_lab_scope(sql):
    with pytest.raises(HTTPException):
        lab.projection(sql, INTRO)


def test_hidden_fixture_rejects_deduplication_by_amount():
    sql = "SELECT region, SUM(DISTINCT quantity*unit_price) AS revenue FROM orders WHERE quantity>0 GROUP BY region"
    assert not lab.practice(sql, INTRO, True)["passed"]


def test_receiving_tutor_scope_fallback_and_limits(environment, monkeypatch):
    from app.academy import tutor
    from app.ai import engine
    from app.ai.providers import AICompletion

    client, provider, settings, _ = environment
    base = f"{BASE}/courses/{RECEIVING}"
    url = base + "/lessons/receive-a-delivery/tutor"
    payload = {"mode": "hint"}
    assert client.post(url, json=payload).status_code == 401
    _, headers = create_workspace(client, "tutor@example.com", "tutor")
    assert client.post(url, json=payload, headers=headers).status_code == 404
    client.post(base + "/enroll", headers=headers).raise_for_status()
    del client.headers["Authorization"]
    assert client.post(url, json=payload).status_code == 401
    assert client.post(url, json=payload, headers=headers).json()["source"] == "course_guide"
    client.post(base + "/receiving-workspace", headers=headers).raise_for_status()
    monkeypatch.setattr(engine, "_configured_provider", lambda _: provider)
    monkeypatch.setattr(tutor, "get_settings", lambda: settings.model_copy(update={"ai_rate_limit_requests": 2}))
    provider.completion = AICompletion('{"explanation":"Trace the two receipts.","question":"Which ID repeats?"}', 5, 5)
    response = client.post(url, json=payload, headers=headers)
    assert response.json()["source"] == "ai"
    context = provider.messages[-1]["content"]
    assert "Receive the original delivery" in context and "synthetic_dataset" in context
    assert "example.com" not in context and "submission_key" not in context
    provider.completion = AICompletion("unusable reply", 5, 1)
    assert client.post(url, json=payload, headers=headers).json()["source"] == "course_guide"
    assert client.post(url, json=payload, headers=headers).status_code == 429


def test_tutor_checks_current_membership_and_per_learner_token_usage(environment, monkeypatch):
    from app.academy import tutor
    from app.ai import engine
    from app.ai.providers import AICompletion
    from app.models.entities import WorkspaceMember
    from clerk_sessions import bearer

    client, provider, settings, sessions = environment
    base = f"{BASE}/courses/{RECEIVING}"
    tutor_url = base + "/lessons/receive-a-delivery/tutor"
    monkeypatch.setattr(engine, "_configured_provider", lambda _: provider)
    monkeypatch.setattr(tutor, "get_settings", lambda: settings.model_copy(update={"ai_daily_token_limit": 10}))
    provider.completion = AICompletion('{"explanation":"Count deliveries.","question":"Which ID repeats?"}', 5, 5)

    for email in ("one@example.com", "two@example.com"):
        headers = bearer(email)
        client.post(base + "/enroll", headers=headers).raise_for_status()
        workspace = client.post(base + "/receiving-workspace", headers=headers).json()["workspace_id"]
        reply = client.post(tutor_url, headers=headers, json={"mode": "hint"})
        assert reply.json()["source"] == "ai"
        limited = client.post(tutor_url, headers=headers, json={"mode": "hint"})
        assert limited.status_code == 429 and "token limit" in limited.json()["detail"]

    # The enrollment survives a membership change, but provider access must end.
    with sessions() as db:
        member = db.query(WorkspaceMember).filter_by(workspace_id=UUID(workspace)).one()
        db.delete(member)
        db.commit()
    denied = client.post(tutor_url, headers=headers, json={"mode": "hint"})
    assert denied.status_code == 404 and denied.json()["detail"] == "Workspace not found"


def test_enrolled_peers_have_separate_progress_and_receiving_workspaces(environment):
    from clerk_sessions import bearer

    client, _, _, _ = environment
    first, second = bearer("first@example.com"), bearer("second@example.com")
    base = f"{BASE}/courses/{RECEIVING}"
    note_url = base + "/lessons/receive-a-delivery/note"
    note = {"text": "Ask about the missing quantity", "bookmarked": True}

    for headers in (first, second):
        client.post(base + "/enroll", headers=headers).raise_for_status()
    client.put(note_url, json=note, headers=first).raise_for_status()
    first_workspace = client.post(base + "/receiving-workspace", headers=first).json()["workspace_id"]
    second_workspace = client.post(base + "/receiving-workspace", headers=second).json()["workspace_id"]
    assert first_workspace != second_workspace
    assert client.get(f"/api/v1/workspaces/{first_workspace}", headers=first).status_code == 200
    assert client.get(f"/api/v1/workspaces/{first_workspace}", headers=second).status_code == 404
    second_state, = client.get(BASE + "/me", headers=second).json()
    assert second_state["workspace_id"] == second_workspace
    assert second_state["notes"] == {}
    client.put(note_url, json={"text": "My copy"}, headers=second).raise_for_status()
    first_state, = client.get(BASE + "/me", headers=first).json()
    assert first_state["notes"] == {"receive-a-delivery": note}


def test_reconciliation_rejects_the_swapped_regional_report():
    # The draft in the lesson has the right grand total but assigns it incorrectly.
    draft = lab.practice(
        "SELECT region, 3 - COUNT(DISTINCT order_id) AS valid_orders "
        "FROM orders WHERE quantity > 0 GROUP BY region ORDER BY region",
        COUNTS,
        submit=True,
    )
    assert draft["rows"] == [("East", 1), ("West", 2)]
    assert not draft["passed"]


def test_published_examples_match_the_lesson_outputs():
    expected = {
        "engineering": [(5,)],
        "responsibilities": [(1,)],
        "roles": [("East",), ("West",)],
        "representations": [(4, None)],
        "batch-stream": [(1, 2)],
        "lifecycle": [(3,)],
        "stack": [(4,)],
        "architecture": [("East", 2), ("West", 2)],
        "pylake": [(4,)],
        "first-pipeline": [(1, "East", 3, 10), (2, "East", 2, 6), (3, "West", 1, 4)],
        "count-the-grain": [(1, 2, 2), (2, 1, 1), (3, 1, 1), (4, 1, 0)],
        "reconcile-by-region": [("East", 3, 2), ("West", 1, 1)],
        "receive-a-delivery": [(5, 4)],
        "inspect-the-contract": [(4, "West")],
        "measure-completeness": [("East", 3, 3), ("West", 2, 1)],
        "verify-the-receipt": [(1,)],
    }
    for slug, course in COURSES.items():
        for lesson in course["lessons"]:
            assert (
                lab.practice(lesson["example_sql"], slug, False)["rows"]
                == expected[lesson["slug"]]
            )
