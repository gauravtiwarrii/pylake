"""Conservative retry policy for diagnosed pipeline failures."""

from app.models.entities import AuditLog

NON_RETRYABLE_CLASSIFICATIONS = frozenset({"SCHEMA_DRIFT", "PERMISSION_ERROR"})
AUTO_RECOVERY_CLASSIFICATIONS = frozenset({"MISSING_SOURCE"})
MAX_AUTO_RECOVERY_ATTEMPTS = 10
MAX_AUTO_RECOVERY_DELAY_SECONDS = 3600


def is_retryable(classification: str) -> bool:
    """Only positive evidence of a persistent failure blocks another attempt."""
    return classification not in NON_RETRYABLE_CLASSIFICATIONS


def auto_recovery_config(configuration: dict) -> dict | None:
    """Return a validated, bounded opt-in policy; malformed or unsafe policies stay off."""
    policy = configuration.get("auto_recovery") if isinstance(configuration, dict) else None
    if not isinstance(policy, dict) or policy.get("enabled") is not True:
        return None
    classes = policy.get("classes")
    attempts = policy.get("max_auto_attempts")
    delay = policy.get("delay_seconds")
    if not isinstance(classes, list) or "MISSING_SOURCE" not in classes:
        return None
    if isinstance(attempts, bool) or not isinstance(attempts, int) or not 1 <= attempts <= MAX_AUTO_RECOVERY_ATTEMPTS:
        return None
    if isinstance(delay, bool) or not isinstance(delay, int) or not 0 <= delay <= MAX_AUTO_RECOVERY_DELAY_SECONDS:
        return None
    return {"max_auto_attempts": attempts, "delay_seconds": delay}


def auto_recovery_attempt_count(db, workspace_id, pipeline_run_id, step_id) -> int:
    """Count prior policy-driven retries for this exact run and step."""
    records = db.query(AuditLog).filter(
        AuditLog.workspace_id == workspace_id,
        AuditLog.action == "PIPELINE_AUTO_RECOVERY_ATTEMPT",
        AuditLog.target_type == "pipeline_step",
        AuditLog.target_id == str(step_id),
    ).all()
    run_key = str(pipeline_run_id)
    return sum(1 for record in records if (record.metadata_json or {}).get("pipeline_run_id") == run_key)
