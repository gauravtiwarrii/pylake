"""Submit an approved native DAG and reflect actual worker outcomes."""

from uuid import UUID

from sqlalchemy.orm import Session, aliased

from app.ai.actions import ActionValidationError, get_action, validate_action_arguments
from app.services.autopilot_approval import canonical_plan_hash
from app.core.audit import record_audit
from app.core.config import get_settings
from app.schemas.pipelines import PipelineCreate
from app.models.entities import (
    AutopilotExecution,
    AutopilotPlan,
    AutopilotPlanStatus,
    AutopilotStepStatus,
    PipelineRun,
    RunStatus,
    Workspace,
    WorkspaceMember,
    WorkspaceRole,
    utcnow,
)


def queue_workflow(db: Session, plan: AutopilotPlan, user) -> None:
    db.query(Workspace.id).filter_by(id=plan.workspace_id).with_for_update().one()
    active = (
        db.query(PipelineRun)
        .filter(
            PipelineRun.workspace_id == plan.workspace_id,
            PipelineRun.status.in_([RunStatus.RUNNING, RunStatus.QUEUED]),
        )
        .count()
    )
    if active >= get_settings().workflow_max_active_runs:
        raise ActionValidationError("Workspace active-run quota reached")
    step = plan.steps[0]
    args = validate_action_arguments(
        db, plan.workspace_id, step.action_key, step.arguments_json
    )
    result = get_action(step.action_key).execute(db, plan.workspace_id, user, args)
    pipeline_id = UUID(result["pipeline_id"])
    if args.get("schedule"):
        schedule = get_action("create_schedule").execute(
            db,
            plan.workspace_id,
            user,
            {
                **args["schedule"],
                "pipeline_id": pipeline_id,
            },
        )
        result["schedule_id"] = schedule["schedule_id"]
    run = PipelineRun(
        workspace_id=plan.workspace_id,
        pipeline_id=pipeline_id,
        status=RunStatus.QUEUED,
        triggered_by=user.id,
    )
    db.add(run)
    db.flush()
    db.add(AutopilotExecution(plan_id=plan.id, run_id=run.id))
    step.result_json = {**result, "run_id": str(run.id)}
    step.started_at = plan.started_at = utcnow()
    step.status = AutopilotStepStatus.RUNNING
    plan.status = AutopilotPlanStatus.RUNNING
    record_audit(
        db,
        plan.workspace_id,
        user.id,
        "AUTOPILOT_WORKFLOW_QUEUED",
        "autopilot_plan",
        plan.id,
        {
            "revision": plan.revision,
            "run_id": str(run.id),
            "pipeline_id": str(pipeline_id),
        },
    )


def verify_worker_approval(db, run, steps):
    link = db.query(AutopilotExecution).filter_by(run_id=run.id).first()
    initial = run
    if not link and run.schedule_id:
        first_run = aliased(PipelineRun)
        record = (
            db.query(AutopilotExecution, first_run)
            .join(first_run, first_run.id == AutopilotExecution.run_id)
            .filter(
                first_run.pipeline_id == run.pipeline_id,
                first_run.workspace_id == run.workspace_id,
            )
            .first()
        )
        if record:
            link, initial = record
    if not link:
        return True
    plan = db.get(AutopilotPlan, link.plan_id)
    if initial.id != run.id and str(run.schedule_id) != (
        plan.steps[0].result_json or {}
    ).get("schedule_id"):
        return True
    editors = {WorkspaceRole.EDITOR, WorkspaceRole.ADMIN, WorkspaceRole.OWNER}
    actors = {initial.triggered_by, plan.approved_by}
    permitted = (
        db.query(WorkspaceMember.user_id)
        .filter(
            WorkspaceMember.workspace_id == run.workspace_id,
            WorkspaceMember.user_id.in_(actors),
            WorkspaceMember.role.in_(editors),
        )
        .all()
    )
    if {row[0] for row in permitted} != actors or (
        initial.id == run.id and plan.status != AutopilotPlanStatus.RUNNING
    ):
        return False
    if canonical_plan_hash(plan.steps) != plan.plan_hash:
        return False
    draft = PipelineCreate.model_validate(plan.steps[0].arguments_json)
    expected = sorted(draft.steps, key=lambda node: node.execution_order)
    return len(expected) == len(steps) and all(
        (
            a.step_key,
            a.name,
            a.step_type,
            a.execution_order,
            a.dependencies,
            a.configuration,
        )
        == (
            b.step_key,
            b.name,
            b.step_type,
            b.execution_order,
            b.dependencies_json,
            b.configuration_json,
        )
        for a, b in zip(expected, steps)
    )


def finish_workflow(db: Session, run: PipelineRun) -> None:
    if run.status not in {RunStatus.CANCELLED, RunStatus.FAILED, RunStatus.SUCCEEDED}:
        return
    link = db.query(AutopilotExecution).filter_by(run_id=run.id).first()
    if link is None:
        return
    plan = db.get(AutopilotPlan, link.plan_id)
    if plan.status != AutopilotPlanStatus.RUNNING:
        return
    step = plan.steps[0]
    plan.status = AutopilotPlanStatus(run.status.value)
    step.status = AutopilotStepStatus(run.status.value)
    plan.completed_at = step.completed_at = run.completed_at or utcnow()
    plan.error_message = step.error_message = (
        "Pipeline execution failed. Inspect the pipeline run."
        if run.status == RunStatus.FAILED
        else None
    )
    record_audit(
        db,
        plan.workspace_id,
        run.triggered_by,
        "AUTOPILOT_WORKFLOW_FINISHED",
        "autopilot_plan",
        plan.id,
        {"revision": plan.revision, "run_id": str(run.id), "status": run.status.value},
    )
