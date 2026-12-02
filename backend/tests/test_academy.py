from uuid import UUID, uuid4
import csv
from io import StringIO

import pytest
from fastapi import HTTPException

from app.academy.revoke import revoke
from app.academy import lab
from app.academy.curriculum import CHECKS, COUNTS, INTRO, QUESTIONS, COURSES
from app.services import pipeline_engine
from test_milestone10_autopilot import actions, create_workspace, environment, login

BASE = "/api/v1/academy"
SOLUTIONS = {
    INTRO: "SELECT region, SUM(quantity*unit_price) AS revenue FROM (SELECT DISTINCT * FROM orders WHERE quantity>0) d GROUP BY region",
    COUNTS: "SELECT region, COUNT(DISTINCT order_id) AS valid_orders FROM orders WHERE quantity>0 GROUP BY region",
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
    _, headers = create_workspace(client, "learner@example.com", "learn")
    assert (
        client.post(f"{BASE}/courses/{COUNTS}/enroll", headers=headers).status_code
        == 409
    )
    for slug in (INTRO, COUNTS):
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
        run = post("/lab")
        assert post("/lab") == run
        assert client.post(url + "/lab/verify", headers=headers).status_code == 409
        job = pipeline_engine.claim_next_job("academy-test")
        assert str(job.id) == run["run_id"]
        pipeline_engine.execute_pipeline_run(job.id)
        output = post("/lab/verify")
        assert {k: int(v) for k, v in output["rows"]} == (
            {"East": 42, "West": 4} if slug == INTRO else {"East": 2, "West": 1}
        )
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
        cert = BASE + "/certificates/" + identifier
        verify = BASE + "/verify/" + identifier
        assert client.get(verify).status_code == 404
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
        "count-the-grain": [(5, 4)],
        "reconcile-by-region": [(3,)],
    }
    for slug, course in COURSES.items():
        for lesson in course["lessons"]:
            assert (
                lab.practice(lesson["example_sql"], slug, False)["rows"]
                == expected[lesson["slug"]]
            )
