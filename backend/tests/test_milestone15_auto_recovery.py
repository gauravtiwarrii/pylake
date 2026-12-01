from datetime import timedelta
from uuid import uuid4

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.services.pipeline_engine as pipeline_engine
from app.api.v1.pipelines import _as_utc
from app.core.db import Base
from app.models.entities import (
    AuditLog,
    Pipeline,
    PipelineRun,
    PipelineStep,
    PipelineStepRun,
    PipelineStatus,
    RunStatus,
    StepStatus,
    User,
    Workspace,
    utcnow,
)


@pytest.fixture()
def auto_recovery_env(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    monkeypatch.setattr(pipeline_engine, "SessionLocal", sessions)
    monkeypatch.setattr(pipeline_engine, "get_settings", lambda: type("Settings", (), {
        "pipeline_step_timeout_seconds": 60,
        "pipeline_job_claim_seconds": 300,
        "pipeline_max_retries": 4,
    })())
    yield sessions
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def create_run(sessions, *, auto_recovery=None, row_anomaly=False):
    user_id, workspace_id = uuid4(), uuid4()
    pipeline_id, step_id, run_id = uuid4(), uuid4(), uuid4()
    with sessions() as db:
        db.add(User(id=user_id, email=f"{user_id}@example.com", hashed_password="test-hash", full_name="Test User"))
        db.add(Workspace(id=workspace_id, name="Healing Test", slug=f"healing-{workspace_id}", owner_id=user_id))
        db.add(Pipeline(id=pipeline_id, workspace_id=workspace_id, name="Healing pipeline", status=PipelineStatus.ACTIVE))
        configuration = {"dataset_id": str(uuid4())}
        if auto_recovery is not None:
            configuration["auto_recovery"] = auto_recovery
        step = PipelineStep(id=step_id, pipeline_id=pipeline_id, step_key="source", name="Source",
            step_type="SOURCE_DATASET", configuration_json=configuration, dependencies_json=[], execution_order=1)
        now = utcnow()
        run = PipelineRun(id=run_id, pipeline_id=pipeline_id, workspace_id=workspace_id, triggered_by=user_id,
            status=RunStatus.QUEUED, max_retries=4, created_at=now)
        db.add_all([step, run])
        if row_anomaly:
            previous = PipelineRun(pipeline_id=pipeline_id, workspace_id=workspace_id, triggered_by=user_id,
                status=RunStatus.SUCCEEDED, started_at=now - timedelta(hours=2), completed_at=now - timedelta(hours=1),
                created_at=now - timedelta(hours=2))
            db.add(previous)
            db.flush()
            db.add(PipelineStepRun(pipeline_run_id=previous.id, pipeline_step_id=step_id,
                status=StepStatus.SUCCEEDED, rows_processed=100, completed_at=previous.completed_at))
            db.add(PipelineStepRun(pipeline_run_id=run_id, pipeline_step_id=step_id,
                status=StepStatus.FAILED, rows_processed=10, error_message="row count changed", completed_at=now))
        db.commit()
    return run_id, workspace_id, step_id


def fail_with(message):
    def fail(*args, **kwargs):
        raise ValueError(message)
    return fail


def test_opt_in_missing_source_auto_recovers_up_to_separate_limit_and_audits(auto_recovery_env, monkeypatch):
    sessions = auto_recovery_env
    policy = {"enabled": True, "classes": ["MISSING_SOURCE"], "max_auto_attempts": 1, "delay_seconds": 30}
    run_id, workspace_id, step_id = create_run(sessions, auto_recovery=policy)
    monkeypatch.setattr(pipeline_engine, "execute_step", fail_with("Dataset source object is unavailable"))

    pipeline_engine.execute_pipeline_run(run_id)
    with sessions() as db:
        run = db.get(PipelineRun, run_id)
        assert run.status == RunStatus.QUEUED
        assert run.retry_count == 1
        assert run.retry_after is not None and _as_utc(run.retry_after) > _as_utc(utcnow())
        event = db.query(AuditLog).filter(AuditLog.action == "PIPELINE_AUTO_RECOVERY_ATTEMPT").one()
        assert event.workspace_id == workspace_id
        assert event.target_type == "pipeline_step" and event.target_id == str(step_id)
        assert event.metadata_json == {
            "pipeline_run_id": str(run_id), "pipeline_id": str(run.pipeline_id),
            "classification": "MISSING_SOURCE", "auto_attempt": 1,
            "max_auto_attempts": 1, "delay_seconds": 30,
        }
        assert db.query(AuditLog).filter(AuditLog.workspace_id != workspace_id,
            AuditLog.action == "PIPELINE_AUTO_RECOVERY_ATTEMPT").count() == 0
    assert pipeline_engine.claim_next_job("healing-test-worker") is None
    with sessions() as db:
        db.get(PipelineRun, run_id).retry_after = _as_utc(utcnow()) - timedelta(seconds=1)
        db.commit()

    claimed = pipeline_engine.claim_next_job("healing-test-worker")
    assert claimed is not None and claimed.id == run_id
    pipeline_engine.execute_pipeline_run(run_id)
    with sessions() as db:
        run = db.get(PipelineRun, run_id)
        assert run.status == RunStatus.FAILED
        assert run.retry_count == 1
        assert run.failure_class == "MISSING_SOURCE"
        assert db.query(AuditLog).filter(AuditLog.workspace_id == workspace_id,
            AuditLog.action == "PIPELINE_AUTO_RECOVERY_ATTEMPT").count() == 1


def test_default_off_keeps_existing_missing_source_retry_without_auto_audit(auto_recovery_env, monkeypatch):
    sessions = auto_recovery_env
    run_id, workspace_id, _ = create_run(sessions)
    monkeypatch.setattr(pipeline_engine, "execute_step", fail_with("Dataset source object is unavailable"))
    pipeline_engine.execute_pipeline_run(run_id)
    with sessions() as db:
        run = db.get(PipelineRun, run_id)
        assert run.status == RunStatus.QUEUED
        assert run.retry_count == 1
        assert run.retry_after is None
        assert db.query(AuditLog).filter(AuditLog.workspace_id == workspace_id,
            AuditLog.action == "PIPELINE_AUTO_RECOVERY_ATTEMPT").count() == 0


def test_enabled_policy_does_not_auto_recover_row_count_anomaly(auto_recovery_env, monkeypatch):
    sessions = auto_recovery_env
    policy = {"enabled": True, "classes": ["MISSING_SOURCE"], "max_auto_attempts": 2, "delay_seconds": 0}
    run_id, workspace_id, _ = create_run(sessions, auto_recovery=policy, row_anomaly=True)
    monkeypatch.setattr(pipeline_engine, "execute_step", fail_with("quality threshold failed"))
    pipeline_engine.execute_pipeline_run(run_id)
    with sessions() as db:
        run = db.get(PipelineRun, run_id)
        assert run.status == RunStatus.QUEUED  # Existing bounded retry behavior remains separate.
        assert run.failure_class == "ROW_COUNT_ANOMALY"
        assert run.retry_after is None
        assert db.query(AuditLog).filter(AuditLog.workspace_id == workspace_id,
            AuditLog.action == "PIPELINE_AUTO_RECOVERY_ATTEMPT").count() == 0
