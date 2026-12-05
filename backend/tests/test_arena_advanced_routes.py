"""HTTP wiring for consent-based Passport and grade-preserving appeals."""

from test_arena_integrity import save, start

pytest_plugins = ("test_arena_integrity",)


def test_passport_and_appeal_routes_use_authenticated_evidence(client):
    attempt_url = start(client)
    save(client, attempt_url).raise_for_status()
    submitted = client.post(attempt_url + "/submit")
    submitted.raise_for_status()
    submission_id = submitted.json()["submission"]["id"]

    passport = client.get("/api/v1/arena/passport")
    passport.raise_for_status()
    assert passport.json()["verified_mission_count"] == 1
    assert passport.headers["cache-control"] == "private, no-store"

    share = client.post("/api/v1/arena/passport/shares", json={
        "consent": True, "display_name": "Engineer", "expires_in_days": 7,
    })
    assert share.status_code == 201
    share_id, token = share.json()["id"], share.json()["token"]
    public = client.get(f"/api/v1/arena/passport/public/{token}",
                        headers={"Authorization": ""})
    public.raise_for_status()
    assert public.json()["verified_mission_count"] == 1
    assert "token" not in public.json()
    assert client.post(f"/api/v1/arena/passport/shares/{share_id}/revoke").status_code == 200
    assert client.get(f"/api/v1/arena/passport/public/{token}",
                      headers={"Authorization": ""}).status_code == 404

    appeal = client.post("/api/v1/arena/appeals", json={
        "submission_id": submission_id,
        "reason": "Please review whether the protected grouping check matches the stated business rule.",
    })
    assert appeal.status_code == 201
    assert appeal.json()["grading_evidence_unchanged"] is True
    listed = client.get("/api/v1/arena/appeals")
    listed.raise_for_status()
    assert listed.json()["total"] == 1
    assert client.get(attempt_url).json()["feedback"]["score"] == 100
