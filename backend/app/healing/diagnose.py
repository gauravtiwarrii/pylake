"""Classify pipeline failures using only persisted execution evidence."""

from dataclasses import asdict, dataclass
from uuid import UUID

from app.models.entities import (CatalogAsset, CatalogSchemaHistory, DatasetVersion,
    Dataset, LakehouseTable, LakehouseVersionStatus, PipelineRun, PipelineStep,
    PipelineStepRun, RunStatus, StepStatus)
ROW_COUNT_DEVIATION_THRESHOLD_PERCENT = 50
ERROR_TEXT_MAX_LENGTH = 500


@dataclass
class Diagnosis:
    classification: str
    evidence: dict
    explanation: str
    retryable: bool
    repair_suggestion: dict | None = None

    def as_dict(self):
        return asdict(self)


def _columns(schema):
    return {c.get("name"): c.get("type") for c in (schema or {}).get("columns", []) if c.get("name")}


def _schema_diff(db, run, step):
    config = step.configuration_json or {}
    table_names = [config.get("table_name")] if config.get("table_name") else []
    if step.step_type == "SQL_QUERY" and isinstance(config.get("sql"), str):
        # Reuse the Impact Simulator's read-only SQLGlot parser; do not infer names from raw text.
        from app.impact.sql_refs import extract_sql_refs
        refs = extract_sql_refs(config["sql"])
        if refs["valid"]:
            table_names.extend(refs["tables"])
    if step.step_type == "SOURCE_DATASET" and config.get("dataset_id"):
        try:
            dataset_id = UUID(str(config["dataset_id"]))
            dataset = db.query(Dataset).filter(Dataset.id == dataset_id,
                Dataset.workspace_id == run.workspace_id).first()
        except (ValueError, TypeError, AttributeError):
            dataset = None
        if dataset:
            table_names.append(dataset.name)
    if not table_names:
        return None
    table = None
    for table_name in table_names:
        if not table_name:
            continue
        table = db.query(LakehouseTable).filter(LakehouseTable.workspace_id == run.workspace_id,
            LakehouseTable.name.ilike(str(table_name))).first()
        if table:
            break
    if not table:
        return None
    asset = db.query(CatalogAsset).filter(CatalogAsset.workspace_id == run.workspace_id,
        CatalogAsset.lakehouse_table_id == table.id).first()
    if not asset:
        return None
    previous_success = db.query(PipelineRun).filter(PipelineRun.pipeline_id == run.pipeline_id,
        PipelineRun.status == RunStatus.SUCCEEDED, PipelineRun.completed_at.is_not(None),
        PipelineRun.completed_at < (run.started_at or run.created_at)).order_by(PipelineRun.completed_at.desc()).first()
    if not previous_success:
        return None
    history = db.query(CatalogSchemaHistory).filter(CatalogSchemaHistory.asset_id == asset.id,
        CatalogSchemaHistory.created_at <= previous_success.completed_at).order_by(CatalogSchemaHistory.created_at.desc()).first()
    current = db.query(DatasetVersion).filter(DatasetVersion.lakehouse_table_id == table.id,
        DatasetVersion.status == LakehouseVersionStatus.COMPLETED).order_by(DatasetVersion.created_at.desc()).first()
    if not history or not current:
        return None
    old, new = _columns(history.schema_json), _columns(current.schema_json)
    added, removed = sorted(set(new) - set(old)), sorted(set(old) - set(new))
    changed = [{"column": key, "from": old[key], "to": new[key]} for key in sorted(set(old) & set(new)) if old[key] != new[key]]
    if not added and not removed and not changed:
        return None
    return {"table": table.name, "baseline_history_id": str(history.id),
        "baseline_version_id": str(history.version_id) if history.version_id else None,
        "current_version_id": str(current.id), "added_columns": added, "removed_columns": removed,
        "type_changes": changed, "baseline_schema": history.schema_json, "current_schema": current.schema_json}


def diagnose_step_failure(db, run, step_run, step) -> Diagnosis:
    error = (step_run.error_message or "")[:ERROR_TEXT_MAX_LENGTH]
    folded = error.casefold()
    if "exceeded its execution timeout" in folded or "timed out" in folded or "timeout" in folded:
        try:
            from app.core.config import get_settings
            timeout = get_settings().pipeline_step_timeout_seconds
        except Exception:
            timeout = None
        return Diagnosis("TIMEOUT", {"error": error, "configured_timeout_seconds": timeout},
            "The recorded step error indicates its configured execution timeout was reached.", True)
    diff = _schema_diff(db, run, step)
    if diff:
        return Diagnosis("SCHEMA_DRIFT", {"error": error, "schema_diff": diff},
            "The current table schema differs from the schema recorded at the last successful pipeline run.", False,
            {"status": "DRAFT", "step_id": str(step.id), "suggested_configuration": step.configuration_json,
             "observed_schema": diff["current_schema"], "requires_human_approval": True})
    if any(word in folded for word in ("permission denied", "permissionerror", "forbidden", "unauthorized", "not authorized", "access denied")):
        return Diagnosis("PERMISSION_ERROR", {"error": error}, "The recorded error contains an authorization or permission failure.", False)
    if any(word in folded for word in ("dataset not found", "source object is unavailable", "table not found", "no source version available", "no queryable table version", "file not found", "no such file")):
        return Diagnosis("MISSING_SOURCE", {"error": error}, "The recorded error reports a missing source dataset, table, version, or object.", True)
    previous = db.query(PipelineStepRun).join(PipelineRun, PipelineRun.id == PipelineStepRun.pipeline_run_id).filter(
        PipelineStepRun.pipeline_step_id == step.id, PipelineStepRun.status == StepStatus.SUCCEEDED,
        PipelineRun.status == RunStatus.SUCCEEDED, PipelineRun.completed_at < (run.started_at or run.created_at)
    ).order_by(PipelineRun.completed_at.desc()).first()
    if previous and previous.rows_processed is not None and step_run.rows_processed is not None:
        before, now = previous.rows_processed, step_run.rows_processed
        deviation = abs(now - before) / max(abs(before), 1) * 100
        if deviation > ROW_COUNT_DEVIATION_THRESHOLD_PERCENT:
            return Diagnosis("ROW_COUNT_ANOMALY", {"error": error, "previous_successful_rows": before, "current_rows": now,
                "deviation_percent": round(deviation, 2), "threshold_percent": ROW_COUNT_DEVIATION_THRESHOLD_PERCENT},
                "The recorded row count differs from the previous successful run by more than the configured threshold.", True)
    return Diagnosis("UNCLASSIFIED", {"error": error} if error else {},
        "No supported failure classification matched the recorded evidence; the cause is unknown, so a bounded retry remains reasonable.", True)


def diagnose_failed_steps(db, run):
    failures = db.query(PipelineStepRun, PipelineStep).join(PipelineStep,
        PipelineStep.id == PipelineStepRun.pipeline_step_id).filter(
        PipelineStepRun.pipeline_run_id == run.id, PipelineStepRun.status == StepStatus.FAILED
    ).order_by(PipelineStep.execution_order).all()
    return [(step_run, step, diagnose_step_failure(db, run, step_run, step))
            for step_run, step in failures]


def diagnose_run(db, run) -> Diagnosis:
    failures = diagnose_failed_steps(db, run)
    if not failures:
        error = (run.error_message or "")[:ERROR_TEXT_MAX_LENGTH]
        return Diagnosis("UNCLASSIFIED", {"error": error} if error else {},
            "No failed step evidence is available for this run; a bounded retry remains reasonable.", True)
    return next((diagnosis for _, _, diagnosis in failures if not diagnosis.retryable), failures[0][2])
