from pathlib import Path

from fastapi.testclient import TestClient

from app.desktop.sidecar import create_app


def test_local_workspace_import_and_sql(tmp_path: Path):
    client = TestClient(create_app(tmp_path, "s" * 40))
    headers = {"X-PyLake-Session": "s" * 40}

    assert client.get("/health").status_code == 401
    assert client.get("/health", headers={**headers, "Origin": "http://evil.local"}).status_code == 401
    assert client.get("/health", headers=headers).json() == {"status": "ok"}

    workspace = client.post("/workspaces", headers=headers, json={"name": "Local lab"})
    assert workspace.status_code == 201
    workspace_id = workspace.json()["id"]
    assert len(client.get("/workspaces", headers=headers).json()) == 1

    imported = client.post(
        f"/workspaces/{workspace_id}/datasets", headers=headers,
        files={"file": ("orders.csv", b"order_id,amount\n1,12\n2,18\n", "text/csv")},
    )
    assert imported.status_code == 201, imported.text
    assert imported.json()["schema"]["row_count"] == 2
    assert len(client.get(f"/workspaces/{workspace_id}/datasets", headers=headers).json()) == 1
    preview = client.get(f"/workspaces/{workspace_id}/datasets/{imported.json()['id']}/preview", headers=headers)
    assert preview.status_code == 200, preview.text
    assert len(preview.json()["rows"]) == 2

    query = client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                        json={"sql": "SELECT sum(amount) AS total FROM orders"})
    assert query.status_code == 200, query.text
    assert query.json()["rows"] == [{"total": 30}]
    assert client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                       json={"sql": "SELECT * FROM read_csv('/etc/passwd')"}).status_code == 400
    assert client.post(f"/workspaces/{workspace_id}/sql", headers=headers,
                       json={"sql": "SELECT * FROM unknown"}).status_code == 400


def test_rejects_traversal_and_duplicate_names(tmp_path: Path):
    client = TestClient(create_app(tmp_path, "s" * 40))
    headers = {"X-PyLake-Session": "s" * 40}
    workspace_id = client.post("/workspaces", headers=headers, json={"name": "Lab"}).json()["id"]
    assert client.get("/workspaces/../datasets", headers=headers).status_code in {404, 422}
    url = f"/workspaces/{workspace_id}/datasets"
    payload = {"file": ("orders.csv", b"id\n1\n", "text/csv")}
    assert client.post(url, headers=headers, files=payload).status_code == 201
    assert client.post(url, headers=headers, files=payload).status_code == 409
    assert len(client.get(url, headers=headers).json()) == 1
