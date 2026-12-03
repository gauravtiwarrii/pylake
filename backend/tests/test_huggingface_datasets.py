import io

import pytest
from fastapi import HTTPException

import app.api.v1.datasets as datasets_api
from test_milestone10_autopilot import create_workspace, environment


def test_huggingface_search_returns_license_and_public_metadata(environment, monkeypatch):
    client, _, _, _ = environment
    workspace_id, headers = create_workspace(client, "hf-search@example.com", "hf-search")

    def fake_json(url, params=None):
        assert params["search"] == "retail"
        return [{
            "id": "Pylake/synthetic-retail",
            "downloads": 42,
            "likes": 3,
            "gated": False,
            "sha": "a" * 40,
            "cardData": {"license": "cc0-1.0", "description": "Synthetic retail rows"},
            "tags": ["synthetic", "tabular"],
        }, {"id": "Pylake/another-dataset"}]

    monkeypatch.setattr(datasets_api, "_hf_json", fake_json)
    response = client.get(
        f"/api/v1/workspaces/{workspace_id}/datasets/huggingface/search?search=retail&limit=1",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["items"] == [{
        "repo_id": "Pylake/synthetic-retail",
        "description": "Synthetic retail rows",
        "license": "cc0-1.0",
        "downloads": 42,
        "likes": 3,
        "gated": False,
        "sha": "a" * 40,
        "tags": ["synthetic", "tabular"],
    }]


def test_huggingface_files_lists_only_supported_and_size_bounded_files(environment, monkeypatch):
    client, _, _, _ = environment
    workspace_id, headers = create_workspace(client, "hf-files@example.com", "hf-files")

    def fake_json(url, params=None):
        if url.endswith("/api/datasets/Pylake/synthetic-retail"):
            return {"id": "Pylake/synthetic-retail", "gated": False, "sha": "a" * 40, "cardData": {"license": "cc0-1.0"}}
        if url.endswith("/tree/" + "a" * 40):
            return [
                {"type": "file", "path": "data/orders.csv", "size": 20},
                {"type": "file", "path": "notes.txt", "size": 10},
                {"type": "file", "path": "data/large.json", "size": 200 * 1024 * 1024},
            ]
        raise AssertionError(f"Unexpected Hugging Face URL: {url}")

    monkeypatch.setattr(datasets_api, "_hf_json", fake_json)
    response = client.get(
        f"/api/v1/workspaces/{workspace_id}/datasets/huggingface/files",
        params={"repo_id": "Pylake/synthetic-retail"},
        headers=headers,
    )
    assert response.status_code == 200
    body = response.json()
    assert body["license"] == "cc0-1.0"
    assert body["revision"] == "a" * 40
    assert body["files"][0] == {
        "path": "data/orders.csv",
        "format": "csv",
        "size_bytes": 20,
        "importable": True,
    }
    assert body["files"][1]["importable"] is False


def test_huggingface_preview_selects_first_split_and_bounds_rows(environment, monkeypatch):
    client, _, _, _ = environment
    workspace_id, headers = create_workspace(client, "hf-preview@example.com", "hf-preview")

    def fake_json(url, params=None):
        if url.endswith("/api/datasets/Pylake/synthetic-retail"):
            return {"id": "Pylake/synthetic-retail", "gated": False, "sha": "a" * 40, "cardData": {"license": "cc0-1.0"}}
        if url.endswith("/splits"):
            assert params["revision"] == "a" * 40
            return {"splits": [{"config": "default", "split": "train"}]}
        if url.endswith("/rows"):
            assert params["revision"] == "a" * 40
            assert params["length"] == 2
            return {
                "features": [{"feature_idx": 0, "name": "order_id", "type": {"dtype": "string"}}],
                "rows": [{"row_idx": 0, "row": {"order_id": "O-1"}}, {"row_idx": 1, "row": {"order_id": "O-2"}}],
                "num_rows_total": 12,
            }
        raise AssertionError(f"Unexpected Hugging Face URL: {url}")

    monkeypatch.setattr(datasets_api, "_hf_json", fake_json)
    response = client.get(
        f"/api/v1/workspaces/{workspace_id}/datasets/huggingface/preview",
        params={"repo_id": "Pylake/synthetic-retail", "limit": 2},
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json() == {
        "repo_id": "Pylake/synthetic-retail",
        "license": "cc0-1.0",
        "config": "default",
        "split": "train",
        "features": [{"feature_idx": 0, "name": "order_id", "type": {"dtype": "string"}}],
        "rows": [{"order_id": "O-1"}, {"order_id": "O-2"}],
        "num_rows_total": 12,
    }


def test_huggingface_import_checks_file_and_uses_existing_ingestion(environment, monkeypatch):
    client, _, _, _ = environment
    workspace_id, headers = create_workspace(client, "hf-import@example.com", "hf-import")
    csv_bytes = b"order_id,quantity\nO-1,2\nO-2,3\n"

    def fake_json(url, params=None):
        if url.endswith("/api/datasets/Pylake/synthetic-retail"):
            return {"id": "Pylake/synthetic-retail", "gated": False, "sha": "b" * 40, "cardData": {"license": "cc0-1.0"}}
        if url.endswith("/tree/" + "a" * 40):
            return [{"type": "file", "path": "data/orders.csv", "size": len(csv_bytes)}]
        raise AssertionError(f"Unexpected Hugging Face URL: {url}")

    def fake_download(repo_id, revision, filename, max_bytes):
        assert revision == "a" * 40
        return io.BytesIO(csv_bytes), len(csv_bytes)

    monkeypatch.setattr(datasets_api, "_hf_json", fake_json)
    monkeypatch.setattr(datasets_api, "_download_hf_file", fake_download)
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/datasets/huggingface/import",
        json={"repo_id": "Pylake/synthetic-retail", "filename": "data/orders.csv", "revision": "a" * 40},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    imported = response.json()
    assert imported["original_filename"] == "orders.csv"
    assert imported["file_format"] == "csv"
    assert imported["ingestion_status"] == "COMPLETED"
    assert imported["row_count"] == 2
    assert "revision " + "a" * 40 in imported["description"]
    assert "Pylake/synthetic-retail" in imported["description"]
    assert "cc0-1.0" in imported["description"]
    preview = client.get(
        f"/api/v1/workspaces/{workspace_id}/datasets/{imported['id']}/preview",
        headers=headers,
    )
    assert preview.status_code == 200
    assert preview.json()["rows"] == [{"order_id": "O-1", "quantity": 2}, {"order_id": "O-2", "quantity": 3}]


def test_huggingface_import_rejects_gated_datasets_and_unsafe_paths(environment, monkeypatch):
    client, _, _, _ = environment
    workspace_id, headers = create_workspace(client, "hf-unsafe@example.com", "hf-unsafe")
    monkeypatch.setattr(
        datasets_api,
        "_hf_json",
        lambda *_args, **_kwargs: {"id": "Pylake/private", "gated": "auto"},
    )
    monkeypatch.setattr(
        datasets_api,
        "_download_hf_file",
        lambda *_args, **_kwargs: pytest.fail("A gated dataset must not be downloaded"),
    )
    response = client.post(
        f"/api/v1/workspaces/{workspace_id}/datasets/huggingface/import",
        json={"repo_id": "Pylake/private", "filename": "orders.csv"},
        headers=headers,
    )
    assert response.status_code == 403

    invalid_path = client.post(
        f"/api/v1/workspaces/{workspace_id}/datasets/huggingface/import",
        json={"repo_id": "Pylake/private", "filename": "../orders.csv"},
        headers=headers,
    )
    assert invalid_path.status_code == 422


def test_huggingface_download_redirects_are_https_and_allowlisted():
    assert datasets_api._safe_hf_redirect(
        "https://huggingface.co/datasets/Pylake/data",
        "https://cdn-lfs.huggingface.co/object",
    ) == "https://cdn-lfs.huggingface.co/object"
    with pytest.raises(HTTPException) as unsafe_http:
        datasets_api._safe_hf_redirect(
            "https://huggingface.co/datasets/Pylake/data",
            "http://127.0.0.1/admin",
        )
    assert unsafe_http.value.detail == "Hugging Face returned an unsafe download redirect"
    with pytest.raises(HTTPException) as unsafe_domain:
        datasets_api._safe_hf_redirect(
            "https://huggingface.co/datasets/Pylake/data",
            "https://example.com/object",
        )
    assert unsafe_domain.value.detail == "Hugging Face returned an unsafe download redirect"
