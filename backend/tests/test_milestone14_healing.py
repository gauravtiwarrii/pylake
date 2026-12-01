from datetime import timedelta
from uuid import UUID

from app.services import pipeline_engine
from app.models.entities import (CatalogAsset, CatalogSchemaHistory,
    Pipeline, PipelineRun, PipelineStep, PipelineStepRun, PipelineStatus, RunStatus, StepStatus,
    WorkspaceMember, WorkspaceRole, utcnow)
from test_milestone12_ask import ask_env, data_asset, workspace


def _failed_run(sessions, workspace_id, user_id, *, error="unmatched failure", rows=None, pipeline_id=None, step_id=None):
    with sessions() as db:
        pipeline = db.query(Pipeline).filter(Pipeline.id == pipeline_id).first() if pipeline_id else None
        if not pipeline:
            pipeline = Pipeline(workspace_id=UUID(workspace_id), name=f"healing pipeline {utcnow().timestamp()}", status=PipelineStatus.ACTIVE)
            db.add(pipeline)
            db.flush()
        step = db.query(PipelineStep).filter(PipelineStep.id == step_id).first() if step_id else None
        if not step:
            step = PipelineStep(pipeline_id=pipeline.id, step_key="source", name="Source",
                step_type="DATA_QUALITY", configuration_json={"table_name": "sales"}, dependencies_json=[], execution_order=1)
            db.add(step)
            db.flush()
        now = utcnow()
        run = PipelineRun(pipeline_id=pipeline.id, workspace_id=UUID(workspace_id), triggered_by=UUID(user_id),
            status=RunStatus.FAILED, started_at=now, completed_at=now + timedelta(seconds=1),
            created_at=now, error_message=error)
        db.add(run)
        db.flush()
        step_run = PipelineStepRun(pipeline_run_id=run.id, pipeline_step_id=step.id, status=StepStatus.FAILED,
            error_message=error, rows_processed=rows, completed_at=run.completed_at)
        db.add(step_run)
        db.commit()
        return run.id, pipeline.id, step.id


def test_timeout_missing_permission_and_unclassified_are_evidence_based(ask_env):
    client, sessions, _ = ask_env
    workspace_id, _ = workspace(client, "heal-classes@example.com", "heal-classes")
    user_id = client.get("/api/v1/auth/me").json()["id"]
    expectations = [("Pipeline step exceeded its execution timeout", "TIMEOUT", True),
                    ("Dataset source object is unavailable", "MISSING_SOURCE", True),
                    ("Permission denied for object", "PERMISSION_ERROR", False),
                    ("unexpected parse failure", "UNCLASSIFIED", True)]
    for error, classification, retryable in expectations:
        run_id, _, _ = _failed_run(sessions, workspace_id, user_id, error=error)
        response = client.get(f"/api/v1/workspaces/{workspace_id}/pipelines/runs/{run_id}/diagnosis")
        assert response.status_code == 200
        body = response.json()
        assert body["classification"] == classification
        assert body["retryable"] is retryable
        if classification == "UNCLASSIFIED":
            assert "unexpected parse failure" in body["evidence"]["error"]


def test_schema_drift_returns_real_diff_and_human_approved_draft(ask_env):
    client, sessions, _ = ask_env
    workspace_id, headers = workspace(client, "heal-schema@example.com", "heal-schema")
    _, table, asset = data_asset(client, workspace_id, headers)
    user_id = client.get("/api/v1/auth/me").json()["id"]
    run_id, pipeline_id, _ = _failed_run(sessions, workspace_id, user_id,
        error="column revenue is missing")
    with sessions() as db:
        run = db.query(PipelineRun).filter(PipelineRun.id == run_id).one()
        asset_row = db.query(CatalogAsset).filter(CatalogAsset.id == UUID(asset["id"])).one()
        baseline = db.query(CatalogSchemaHistory).filter(CatalogSchemaHistory.asset_id == asset_row.id).order_by(
            CatalogSchemaHistory.created_at.desc()).first()
        previous = PipelineRun(pipeline_id=pipeline_id, workspace_id=UUID(workspace_id), status=RunStatus.SUCCEEDED,
            started_at=baseline.created_at - timedelta(minutes=1), completed_at=baseline.created_at + timedelta(microseconds=1),
            created_at=baseline.created_at - timedelta(minutes=1))
        db.add(previous)
        run.started_at = baseline.created_at + timedelta(seconds=1)
        run.completed_at = run.started_at + timedelta(seconds=1)
        db.commit()
    changed = client.post(f"/api/v1/workspaces/{workspace_id}/datasets/upload",
        files={"file": ("sales-revised.csv", b"product,order_date,comment\nA,2026-02-01,updated\nB,2026-02-02,updated\n", "text/csv")},
        data={"name": "sales"}, headers=headers)
    assert changed.status_code == 201, changed.text
    versions = client.get(f"/api/v1/workspaces/{workspace_id}/lakehouse/tables/{table['id']}/versions",
        headers=headers).json()
    changed_bronze = next(version for version in versions
        if version["dataset_id"] == changed.json()["id"] and version["layer"] == "BRONZE")
    promoted = client.post(f"/api/v1/workspaces/{workspace_id}/lakehouse/tables/{table['id']}/promote",
        json={"target_layer": "SILVER", "source_version_id": changed_bronze["id"]}, headers=headers)
    assert promoted.status_code == 200, promoted.text
    assert "revenue" not in {column["name"] for column in promoted.json()["schema_json"]["columns"]}
    body = client.get(f"/api/v1/workspaces/{workspace_id}/pipelines/runs/{run_id}/diagnosis", headers=headers).json()
    assert body["classification"] == "SCHEMA_DRIFT"
    assert body["retryable"] is False
    assert body["evidence"]["schema_diff"]["removed_columns"] == ["revenue"]
    assert body["repair_suggestion"]["status"] == "DRAFT"
    assert body["repair_suggestion"]["requires_human_approval"] is True


def test_row_count_swing_and_three_repeated_failures(ask_env):
    client, sessions, _ = ask_env
    workspace_id, _ = workspace(client, "heal-rows@example.com", "heal-rows")
    user_id = client.get("/api/v1/auth/me").json()["id"]
    run_id, pipeline_id, step_id = _failed_run(sessions, workspace_id, user_id, error="quality assertion failed", rows=25)
    with sessions() as db:
        run = db.query(PipelineRun).filter(PipelineRun.id == run_id).one()
        prior = PipelineRun(pipeline_id=pipeline_id, workspace_id=UUID(workspace_id), status=RunStatus.SUCCEEDED,
            started_at=run.started_at - timedelta(days=2), completed_at=run.started_at - timedelta(days=1),
            created_at=run.started_at - timedelta(days=2))
        db.add(prior)
        db.flush()
        db.add(PipelineStepRun(pipeline_run_id=prior.id, pipeline_step_id=UUID(str(step_id)), status=StepStatus.SUCCEEDED,
            rows_processed=100, completed_at=prior.completed_at))
        run.started_at = prior.completed_at + timedelta(minutes=1)
        run.completed_at = run.started_at + timedelta(seconds=1)
        # This failure's step has no matching table version and uses row evidence only.
        db.commit()
    body = client.get(f"/api/v1/workspaces/{workspace_id}/pipelines/runs/{run_id}/diagnosis").json()
    assert body["classification"] == "ROW_COUNT_ANOMALY"
    assert body["evidence"]["previous_successful_rows"] == 100
    assert body["evidence"]["current_rows"] == 25
    assert body["retryable"] is True
    # The endpoint reports three consecutive failures only when their classifications agree.
    _failed_run(sessions, workspace_id, user_id, error="quality assertion failed", rows=25,
        pipeline_id=pipeline_id, step_id=step_id)
    _failed_run(sessions, workspace_id, user_id, error="quality assertion failed", rows=25,
        pipeline_id=pipeline_id, step_id=step_id)
    repeated = client.get(f"/api/v1/workspaces/{workspace_id}/pipelines/{pipeline_id}/repeated-failures").json()
    assert repeated["repeated"] is True
    assert repeated["consecutive_failures"] == 3


def test_viewer_can_read_diagnosis_and_cross_workspace_is_404(ask_env):
    client, sessions, _ = ask_env
    workspace_id, headers = workspace(client, "heal-viewer@example.com", "heal-viewer")
    user_id = UUID(client.get("/api/v1/auth/me").json()["id"])
    run_id, _, _ = _failed_run(sessions, workspace_id, str(user_id))
    with sessions() as db:
        member = db.query(WorkspaceMember).filter(WorkspaceMember.workspace_id == UUID(workspace_id),
            WorkspaceMember.user_id == user_id).one()
        member.role = WorkspaceRole.VIEWER
        db.commit()
    assert client.get(f"/api/v1/workspaces/{workspace_id}/pipelines/runs/{run_id}/diagnosis", headers=headers).status_code == 200
    other_workspace, _ = workspace(client, "heal-other@example.com", "heal-other")
    assert client.get(f"/api/v1/workspaces/{other_workspace}/pipelines/runs/{run_id}/diagnosis", headers=headers).status_code == 404


def test_retry_policy_fails_fast_for_permission_and_queues_missing_source(ask_env, monkeypatch):
    client, sessions, settings = ask_env
    workspace_id, _ = workspace(client, "heal-retry@example.com", "heal-retry")
    user_id = client.get("/api/v1/auth/me").json()["id"]
    monkeypatch.setattr(pipeline_engine, "SessionLocal", sessions)
    monkeypatch.setattr(pipeline_engine, "get_settings", lambda: settings)
    for error, expected_status, expected_class, expected_retries in [
        ("Permission denied for object", RunStatus.FAILED, "PERMISSION_ERROR", 0),
        ("Dataset source object is unavailable", RunStatus.QUEUED, "MISSING_SOURCE", 1),
        ("Pipeline step exceeded its execution timeout", RunStatus.QUEUED, "TIMEOUT", 1),
    ]:
        run_id, _, _ = _failed_run(sessions, workspace_id, user_id, error="original error")
        with sessions() as db:
            run = db.query(PipelineRun).filter(PipelineRun.id == run_id).one()
            run.status = RunStatus.QUEUED
            run.completed_at = None
            run.max_retries = 2
            db.commit()
        if expected_class == "TIMEOUT":
            monkeypatch.setattr(pipeline_engine, "run_step_with_timeout", lambda *args, **kwargs: (_ for _ in ()).throw(
                pipeline_engine.PipelineStepTimeoutError(error)))
        else:
            monkeypatch.setattr(pipeline_engine, "execute_step", lambda *args, **kwargs: (_ for _ in ()).throw(ValueError(error)))
        pipeline_engine.execute_pipeline_run(run_id)
        with sessions() as db:
            run = db.query(PipelineRun).filter(PipelineRun.id == run_id).one()
            assert run.status == expected_status
            assert run.failure_class == expected_class
            assert run.retry_count == expected_retries
