"""Autopilot plan â†’ preview â†’ approve â†’ execute â†’ report API."""
from __future__ import annotations

import hashlib
import json
import logging
import time
from datetime import timedelta, timezone
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.encoders import jsonable_encoder
from sqlalchemy.exc import IntegrityError
from app.services.autopilot_approval import canonical_plan_hash as _canonical_plan_hash
from app.services.autopilot_execution import finish_workflow, queue_workflow
from sqlalchemy.orm import Session, joinedload

from app.ai.actions import (
    ACTION_REGISTRY,
    ActionValidationError,
    get_action,
    max_min_role,
    role_satisfies,
    validate_action_arguments,
)
from app.ai.context import WorkspaceResourceNotFound, build_workspace_context, redacted_text
from app.ai.drafts import InvalidAIDraft
from app.ai.engine import run_structured_task
from app.ai.prompts import AUTOPILOT_PLANNING_V1
from app.ai.providers import AIConfigurationError, AIProvider, get_provider, provider_status
from app.api.dependencies import get_current_user
from app.api.v1.workspaces import RANK, membership, require_role
from app.core.audit import record_audit
from app.core.config import Settings, get_settings
from app.core.db import get_db
from app.models.entities import (
    AIConversation,
    AIMessage,
    AutopilotSession,
    AutopilotExecution,
    AutopilotRevision,
    PipelineRun,
    RunStatus,
    AutopilotPlan,
    AutopilotPlanStatus,
    AutopilotRiskLevel,
    AutopilotStep,
    AutopilotStepStatus,
    CatalogAsset,
    User,
    WorkspaceRole,
    utcnow,
)
from app.schemas.autopilot import (
    AutopilotApproveRequest,
    AutopilotPlanCreate,
    AutopilotPlanEdit,
    PlanningTurn,
    PlanningSessionResponse,
    AutopilotPlanResponse,
)
from app.services import trust as trust_service
from app.storage.factory import get_storage

logger = logging.getLogger("pylake.autopilot")
router = APIRouter(prefix="/workspaces", tags=["autopilot"])


def _configured_provider(settings: Settings) -> AIProvider:
    try:
        return get_provider(settings)
    except AIConfigurationError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(error),
        ) from error


def _step_json(step: AutopilotStep) -> dict[str, Any]:
    return {
        "id": step.id,
        "step_order": step.step_order,
        "action_key": step.action_key,
        "title": step.title,
        "rationale": step.rationale,
        "arguments_json": step.arguments_json,
        "evidence_json": step.evidence_json,
        "preview_json": step.preview_json,
        "risk_level": step.risk_level.value if hasattr(step.risk_level, "value") else step.risk_level,
        "requires_approval": step.requires_approval,
        "status": step.status.value if hasattr(step.status, "value") else step.status,
        "result_json": step.result_json,
        "error_message": step.error_message,
        "started_at": step.started_at,
        "completed_at": step.completed_at,
    }


def _plan_json(plan: AutopilotPlan) -> dict[str, Any]:
    steps = sorted(plan.steps, key=lambda item: item.step_order)
    return {
        "id": plan.id,
        "workspace_id": plan.workspace_id,
        "revision": plan.revision,
        "context_snapshot_id": plan.context_snapshot_id,
        "assumptions": plan.assumptions or [],
        "created_by": plan.created_by,
        "goal": plan.goal,
        "status": plan.status.value if hasattr(plan.status, "value") else plan.status,
        "plan_hash": plan.plan_hash,
        "ai_provider": plan.ai_provider,
        "ai_model": plan.ai_model,
        "approved_by": plan.approved_by,
        "approved_at": plan.approved_at,
        "started_at": plan.started_at,
        "completed_at": plan.completed_at,
        "error_message": plan.error_message,
        "report_json": plan.report_json,
        "created_at": plan.created_at,
        "updated_at": plan.updated_at,
        "steps": [_step_json(step) for step in steps],
    }


def _scoped_plan(db: Session, workspace_id: UUID, plan_id: UUID) -> AutopilotPlan:
    plan = db.query(AutopilotPlan).options(
        joinedload(AutopilotPlan.steps),
    ).filter(
        AutopilotPlan.id == plan_id,
        AutopilotPlan.workspace_id == workspace_id,
    ).first()
    if not plan:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Autopilot plan not found")
    return plan


def _lock_plan(db: Session, workspace_id: UUID, plan_id: UUID) -> AutopilotPlan:
    # An UPDATE serializes lifecycle mutations on both SQLite and PostgreSQL.
    db.query(AutopilotPlan).filter_by(id=plan_id, workspace_id=workspace_id).update(
        {AutopilotPlan.updated_at: AutopilotPlan.updated_at}, synchronize_session=False)
    return _scoped_plan(db, workspace_id, plan_id)


def _sanitize_text(value: str, limit: int = 4000) -> str:
    return "".join(character for character in value if character.isprintable() or character in "\n\t")[:limit]


def _sanitize_evidence(value: Any) -> list[dict[str, str]]:
    if not isinstance(value, list):
        return []
    sanitized: list[dict[str, str]] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        entry = {
            key: _sanitize_text(item[key], limit)
            for key, limit in (("source", 80), ("detail", 500))
            if isinstance(item.get(key), str)
        }
        if entry:
            sanitized.append(entry)
        if len(sanitized) >= 10:
            break
    return sanitized


def _validate_manual_steps(
    db: Session,
    workspace_id: UUID,
    steps: list[Any],
) -> list[dict[str, Any]]:
    if not steps:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="At least one step is required",
        )
    if len(steps) > 20:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Autopilot plans are limited to 20 steps",
        )
    validated: list[dict[str, Any]] = []
    for index, step in enumerate(steps, start=1):
        action_key = step.action_key if hasattr(step, "action_key") else step.get("action_key")
        arguments = step.arguments if hasattr(step, "arguments") else step.get("arguments", {})
        title = step.title if hasattr(step, "title") else step.get("title")
        rationale = step.rationale if hasattr(step, "rationale") else step.get("rationale")
        evidence = step.evidence if hasattr(step, "evidence") else step.get("evidence")
        try:
            action = get_action(str(action_key))
            safe_args = validate_action_arguments(db, workspace_id, action.key, arguments or {})
        except ActionValidationError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Step {index} rejected: {error}",
            ) from error
        validated.append({
            "action_key": action.key,
            "title": _sanitize_text(title or action.title, 200),
            "rationale": _sanitize_text(rationale or "", 2000) or None,
            "arguments": safe_args,
            "evidence": _sanitize_evidence(evidence),
            "risk_level": action.risk_level,
            "requires_approval": action.requires_approval,
        })
    return validated


def _plan_from_ai(
    db: Session,
    workspace_id: UUID,
    user: User,
    goal: str,
    dataset_id: UUID | None,
    table_id: UUID | None,
    pipeline_id: UUID | None = None,
    catalog_asset_id: UUID | None = None,
) -> tuple[list[dict[str, Any]], str, str, str, list[str]]:
    settings = get_settings()
    status_info = provider_status(settings)
    if not status_info["configured"]:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI planning is unavailable because the AI provider is disabled. Supply steps manually.",
        )

    if dataset_id or table_id or pipeline_id or catalog_asset_id:
        from app.models.entities import Dataset, LakehouseTable, Pipeline
        for model, identifier in ((Dataset, dataset_id), (LakehouseTable, table_id), (Pipeline, pipeline_id), (CatalogAsset, catalog_asset_id)):
            if identifier and not db.query(model.id).filter_by(workspace_id=workspace_id, id=identifier).first():
                raise HTTPException(404, "Selected resource not found in workspace")
    if goal.strip(" .!?").casefold() in {"clean my data", "clean this dataset", "clean my dataset", "clean the data"}:
        question = "Which cleaning rules should apply to duplicates and missing values?"
        if not dataset_id and not table_id:
            question = "Which dataset should be cleaned? " + question
        raise HTTPException(422, "Clarification required. " + question)
    allowlist = sorted(ACTION_REGISTRY.keys())

    def validator(raw: dict[str, Any]) -> dict[str, Any]:
        if questions := raw.get("clarification_questions"):
            if set(raw) != {"clarification_questions"} or not isinstance(questions, list) or not 1 <= len(questions) <= 5 or not all(
                isinstance(q, str) and 0 < len(q.strip()) <= 400 for q in questions
            ):
                raise InvalidAIDraft("Invalid clarification questions")
            return {"questions": questions}
        assumptions = raw.get("assumptions", [])
        if not isinstance(assumptions, list) or len(assumptions) > 10 or not all(
            isinstance(a, str) and 0 < len(a.strip()) <= 500 for a in assumptions
        ):
            raise InvalidAIDraft("Invalid assumptions")
        if set(raw) - {"steps", "assumptions"}:
            raise InvalidAIDraft("Unknown plan fields")
        steps = raw.get("steps")
        if not isinstance(steps, list) or not steps:
            raise InvalidAIDraft("Plan must include a non-empty steps array")
        if len(steps) > 20:
            raise InvalidAIDraft("Plan exceeds the step limit")
        accepted: list[dict[str, Any]] = []
        for index, item in enumerate(steps, start=1):
            if not isinstance(item, dict) or item.keys() - {"action_key", "title", "rationale", "arguments", "evidence", "risk_level"}:
                raise InvalidAIDraft(f"Step {index} is invalid")
            action_key = item.get("action_key")
            arguments = item.get("arguments", {})
            if not isinstance(action_key, str) or action_key not in ACTION_REGISTRY:
                raise InvalidAIDraft(f"Step {index} rejected: unknown action")
            if not isinstance(arguments, dict):
                raise InvalidAIDraft(f"Step {index} rejected: invalid arguments")
            try:
                safe_args = validate_action_arguments(db, workspace_id, action_key, arguments)
            except ActionValidationError as error:
                raise InvalidAIDraft(f"Step {index} rejected: {error}") from error
            action = get_action(action_key)
            title = item.get("title")
            rationale = item.get("rationale")
            evidence = item.get("evidence")
            accepted.append({
                "action_key": action.key,
                "title": _sanitize_text(str(title or action.title), 200),
                "rationale": _sanitize_text(str(rationale or ""), 2000) or None,
                "arguments": safe_args,
                "evidence": _sanitize_evidence(evidence),
                "risk_level": action.risk_level,
                "requires_approval": action.requires_approval,
            })
        return {"steps": accepted, "assumptions": [redacted_text(a) for a in assumptions]}

    def generate():
        return run_structured_task(
            db,
            workspace_id,
            user,
            settings,
            provider=_configured_provider(settings),
            task="Create a PyLake Autopilot plan using only allowlisted actions and real workspace IDs",
            request=(
                f"Goal (untrusted user text):\n{_sanitize_text(goal)}\n\n"
                f"Return only JSON with key steps (array). Each step must have action_key, title, "
                f"rationale, arguments, and optional evidence. Allowed action_key values: {allowlist}. "
                "Use only dataset/table/pipeline IDs present in the workspace context. "
                f"{AUTOPILOT_PLANNING_V1}"
            ),
            validator=validator,
            dataset_id=dataset_id,
            table_id=table_id,
            pipeline_id=pipeline_id,
            catalog_asset_id=catalog_asset_id,
            page_type="autopilot",
            reject_detail="Generated Autopilot plan did not pass validation",
            audit_rejected_action="AI_AUTOPILOT_PLAN_REJECTED",
        )
    try:
        result = generate()
    except HTTPException as error:
        if error.status_code != 422 or not settings.ai_max_retries:
            raise
        result = generate()
    if "questions" in result.value:
        raise HTTPException(422, "Clarification required. " + " ".join(result.value["questions"]))
    snapshot = hashlib.sha256(json.dumps(result.context, sort_keys=True).encode()).hexdigest()
    return result.value["steps"], result.provider.name, result.provider.model, snapshot, result.value["assumptions"]


def _persist_steps(db: Session, plan: AutopilotPlan, steps: list[dict[str, Any]]) -> None:
    if len(steps) > 1 and any(s["action_key"] == "create_pipeline" and s["arguments"].get("queue_run") for s in steps):
        raise HTTPException(422, "Put all workflow nodes in a single queued pipeline DAG")
    for index, item in enumerate(steps, start=1):
        db.add(AutopilotStep(
            plan_id=plan.id,
            step_order=index,
            action_key=item["action_key"],
            title=item["title"],
            rationale=item.get("rationale"),
            arguments_json=item["arguments"],
            evidence_json=item.get("evidence") or [],
            risk_level=AutopilotRiskLevel(item["risk_level"]),
            requires_approval=bool(item["requires_approval"]),
            status=AutopilotStepStatus.PENDING,
        ))


@router.post(
    "/{workspace_id}/ai/autopilot/plans",
    response_model=AutopilotPlanResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_plan(
    workspace_id: UUID,
    payload: AutopilotPlanCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    membership(db, workspace_id, user.id)
    goal = redacted_text(payload.goal.strip(), 4000) or ""
    if not goal:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Goal cannot be blank")

    if payload.steps is not None and (payload.dataset_id or payload.table_id):
        from app.models.entities import Dataset, LakehouseTable
        for model, identifier in ((Dataset, payload.dataset_id), (LakehouseTable, payload.table_id)):
            if identifier and not db.query(model.id).filter_by(workspace_id=workspace_id, id=identifier).first():
                raise HTTPException(404, "Selected resource not found in workspace")
    if payload.steps is not None:
        steps = _validate_manual_steps(db, workspace_id, payload.steps)
        provider_name = None
        model_name = None
        snapshot = None
        assumptions = []
    else:
        steps, provider_name, model_name, snapshot, assumptions = _plan_from_ai(
            db, workspace_id, user, goal, payload.dataset_id, payload.table_id,
        )

    return _save_draft(db, workspace_id, user, goal, steps, provider_name, model_name, snapshot, assumptions)


def _save_draft(db, workspace_id, user, goal, steps, provider_name, model_name, snapshot, assumptions, *, commit=True):
    plan = AutopilotPlan(
        workspace_id=workspace_id,
        created_by=user.id,
        goal=goal,
        status=AutopilotPlanStatus.DRAFT,
        ai_provider=provider_name,
        ai_model=model_name,
        context_snapshot_id=snapshot,
        assumptions=assumptions,
    )
    db.add(plan)
    db.flush()
    _persist_steps(db, plan, steps)
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_CREATED", "autopilot_plan", plan.id, {
        "step_count": len(steps),
        "manual": provider_name is None,
    })
    if not commit:
        db.flush()
        return plan
    db.commit()
    return _plan_json(_scoped_plan(db, workspace_id, plan.id))


@router.get("/{workspace_id}/ai/autopilot/plans", response_model=list[AutopilotPlanResponse])
def list_plans(
    workspace_id: UUID,
    status_filter: AutopilotPlanStatus | None = None,
    q: str = Query("", max_length=200), offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[dict[str, Any]]:
    membership(db, workspace_id, user.id)
    plans = db.query(AutopilotPlan).options(
        joinedload(AutopilotPlan.steps),
    ).filter(
        AutopilotPlan.workspace_id == workspace_id,
    )
    if status_filter:
        plans = plans.filter_by(status=status_filter)
    if q.strip():
        plans = plans.filter(AutopilotPlan.goal.icontains(q.strip(), autoescape=True))
    plans = plans.order_by(AutopilotPlan.created_at.desc(), AutopilotPlan.id).offset(offset).limit(limit).all()
    return [_plan_json(plan) for plan in plans]


@router.get("/{workspace_id}/ai/autopilot/plans/{plan_id}", response_model=AutopilotPlanResponse)
def get_plan(
    workspace_id: UUID,
    plan_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    membership(db, workspace_id, user.id)
    return _plan_json(_scoped_plan(db, workspace_id, plan_id))


@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/validate", response_model=AutopilotPlanResponse)
@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/preview", response_model=AutopilotPlanResponse)
def preview_plan(
    workspace_id: UUID,
    plan_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    membership(db, workspace_id, user.id)
    plan = _lock_plan(db, workspace_id, plan_id)
    if plan.status not in {AutopilotPlanStatus.DRAFT, AutopilotPlanStatus.PREVIEWED}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only DRAFT or PREVIEWED plans can be previewed",
        )
    steps = sorted(plan.steps, key=lambda item: item.step_order)
    for step in steps:
        try:
            action = get_action(step.action_key)
            # Re-validate arguments and run pure preview (no writes).
            safe_args = validate_action_arguments(db, workspace_id, step.action_key, step.arguments_json or {})
            step.arguments_json = safe_args
            step.preview_json = action.preview(db, workspace_id, safe_args)
        except ActionValidationError as error:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Step {step.step_order} preview failed: {error}",
            ) from error
    plan.plan_hash = _canonical_plan_hash(steps)
    plan.status = AutopilotPlanStatus.PREVIEWED
    plan.updated_at = utcnow()
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_PREVIEWED", "autopilot_plan", plan.id, {
        "plan_hash": plan.plan_hash,
    })
    db.commit()
    return _plan_json(_scoped_plan(db, workspace_id, plan.id))


@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/approve", response_model=AutopilotPlanResponse)
def approve_plan(
    workspace_id: UUID,
    plan_id: UUID,
    payload: AutopilotApproveRequest,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    member = membership(db, workspace_id, user.id)
    plan = _lock_plan(db, workspace_id, plan_id)
    if plan.status != AutopilotPlanStatus.PREVIEWED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only PREVIEWED plans can be approved",
        )
    steps = sorted(plan.steps, key=lambda item: item.step_order)
    required = max_min_role([step.action_key for step in steps]) if steps else "EDITOR"
    # Approving always requires at least EDITOR so viewers cannot unlock mutating plans.
    required_rank = max(RANK[required], RANK["EDITOR"])
    if RANK[member.role.value] < required_rank:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient workspace permissions",
        )
    for step in steps:
        try:
            validate_action_arguments(db, workspace_id, step.action_key, step.arguments_json)
        except ActionValidationError as error:
            raise HTTPException(422, str(error)) from error
    expected = _canonical_plan_hash(steps)
    if not plan.plan_hash or payload.plan_hash != plan.plan_hash or payload.plan_hash != expected:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plan hash does not match the previewed plan",
        )
    plan.status = AutopilotPlanStatus.APPROVED
    plan.approved_by = user.id
    plan.approved_at = utcnow()
    plan.updated_at = utcnow()
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_APPROVED", "autopilot_plan", plan.id, {
        "plan_hash": plan.plan_hash,
    })
    db.commit()
    return _plan_json(_scoped_plan(db, workspace_id, plan.id))


@router.patch("/{workspace_id}/ai/autopilot/plans/{plan_id}", response_model=AutopilotPlanResponse)
def revise_plan(workspace_id: UUID, plan_id: UUID, payload: AutopilotPlanEdit,
                db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    plan = _lock_plan(db, workspace_id, plan_id)
    if plan.status not in {AutopilotPlanStatus.DRAFT, AutopilotPlanStatus.PREVIEWED, AutopilotPlanStatus.APPROVED} or plan.revision != payload.revision:
        raise HTTPException(409, "This revision is no longer editable")
    goal = redacted_text(payload.goal.strip(), 4000) or ""
    if not goal:
        raise HTTPException(422, "Goal cannot be blank")
    steps = _validate_manual_steps(db, workspace_id, payload.steps)
    db.add(AutopilotRevision(plan_id=plan.id, revision=plan.revision, snapshot=jsonable_encoder(_plan_json(plan))))
    plan.steps.clear()
    db.flush()
    if plan.assumptions is None:
        plan.assumptions = []
    plan.revision += 1
    plan.status = AutopilotPlanStatus.DRAFT
    plan.plan_hash = plan.approved_at = plan.approved_by = None
    plan.goal = goal
    if payload.assumptions is not None:
        plan.assumptions = [redacted_text(item, 500) for item in payload.assumptions]
    _persist_steps(db, plan, steps)
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_REVISED", "autopilot_plan", plan.id, {"revision": plan.revision})
    db.commit()
    return _plan_json(_scoped_plan(db, workspace_id, plan_id))


@router.get("/{workspace_id}/ai/autopilot/plans/{plan_id}/revisions", response_model=list[AutopilotPlanResponse])
def plan_revisions(workspace_id: UUID, plan_id: UUID, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50),
                   db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    membership(db, workspace_id, user.id)
    plan = _scoped_plan(db, workspace_id, plan_id)
    history = db.query(AutopilotRevision).filter_by(plan_id=plan.id).order_by(AutopilotRevision.revision.desc())
    current = [_plan_json(plan)] if offset == 0 else []
    return current + [r.snapshot for r in history.offset(max(0, offset - 1)).limit(limit - len(current))]


@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/reject", response_model=AutopilotPlanResponse)
def reject_plan(workspace_id: UUID, plan_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    plan = _lock_plan(db, workspace_id, plan_id)
    if plan.status not in {AutopilotPlanStatus.DRAFT, AutopilotPlanStatus.PREVIEWED, AutopilotPlanStatus.APPROVED}:
        raise HTTPException(409, "Only an unexecuted plan can be rejected")
    plan.status = AutopilotPlanStatus.REJECTED
    plan.completed_at = utcnow()
    for step in plan.steps:
        step.status = AutopilotStepStatus.SKIPPED
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_REJECTED", "autopilot_plan", plan.id,
                 {"revision": plan.revision, "plan_hash": plan.plan_hash})
    db.commit()
    return _plan_json(plan)


@router.get("/{workspace_id}/ai/autopilot/context")
def planning_context(workspace_id: UUID, dataset_id: UUID | None = None, table_id: UUID | None = None,
                     db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    membership(db, workspace_id, user.id)
    try:
        context, _ = build_workspace_context(db, workspace_id, user.id, get_settings(), dataset_id=dataset_id,
                                             table_id=table_id, page_type="autopilot")
    except WorkspaceResourceNotFound as error:
        raise HTTPException(404, "Selected resource not found in workspace") from error
    return {"metadata": context, "supported_actions": sorted(ACTION_REGISTRY)}


@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/dry-run")
def dry_run(workspace_id: UUID, plan_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    membership(db, workspace_id, user.id)
    plan = _scoped_plan(db, workspace_id, plan_id)
    findings = []
    for step in plan.steps:
        try:
            validate_action_arguments(db, workspace_id, step.action_key, step.arguments_json)
        except (ActionValidationError, OSError) as error:
            findings.append({"step": step.step_order, "status": "BLOCKING_ERROR", "detail": str(error)})
        else:
            findings.append({"step": step.step_order, "status": "PASSED", "detail": "Configuration preflight passed"})
    return {"revision": plan.revision, "findings": findings, "data_executed": False,
            "limitation": "Preflight validates configuration and binds workflow projection SQL against empty input schemas. Actual rows are processed only after approval."}


def _build_report(plan: AutopilotPlan) -> dict[str, Any]:
    steps = sorted(plan.steps, key=lambda item: item.step_order)
    created: dict[str, list[str]] = {
        "run_ids": [],
        "version_ids": [],
        "pipeline_ids": [],
        "schedule_ids": [],
        "dataset_ids": [],
    }
    summaries = []
    not_done = []
    for step in steps:
        duration = None
        if step.started_at and step.completed_at:
            duration = int((step.completed_at - step.started_at).total_seconds() * 1000)
        summaries.append({
            "step_order": step.step_order,
            "action_key": step.action_key,
            "title": step.title,
            "status": step.status.value,
            "duration_ms": duration,
            "error_message": step.error_message,
            "result": step.result_json,
        })
        result = step.result_json or {}
        if result.get("run_id"):
            created["run_ids"].append(result["run_id"])
        if step.status == AutopilotStepStatus.SUCCEEDED:
            if result.get("version_id"):
                created["version_ids"].append(str(result["version_id"]))
            if result.get("pipeline_id"):
                created["pipeline_ids"].append(str(result["pipeline_id"]))
            if result.get("schedule_id"):
                created["schedule_ids"].append(str(result["schedule_id"]))
            if result.get("dataset_id"):
                created["dataset_ids"].append(str(result["dataset_id"]))
        if step.status in {AutopilotStepStatus.SKIPPED, AutopilotStepStatus.CANCELLED, AutopilotStepStatus.FAILED}:
            not_done.append({
                "step_order": step.step_order,
                "action_key": step.action_key,
                "status": step.status.value,
                "reason": step.error_message or step.status.value,
            })
    return {
        "plan_id": str(plan.id),
        "status": plan.status.value,
        "goal": plan.goal,
        "steps": summaries,
        "created": created,
        "not_done": not_done,
        "error_message": plan.error_message,
    }


@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/execute", response_model=AutopilotPlanResponse)
def execute_plan(
    workspace_id: UUID,
    plan_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    member = membership(db, workspace_id, user.id)
    plan = _lock_plan(db, workspace_id, plan_id)
    workflow = len(plan.steps) == 1 and plan.steps[0].action_key == "create_pipeline" and plan.steps[0].arguments_json.get("queue_run")
    if workflow and db.get(AutopilotExecution, plan.id):
        require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
        return _plan_json(plan)
    if plan.status != AutopilotPlanStatus.APPROVED:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only APPROVED plans can be executed",
        )
    steps = sorted(plan.steps, key=lambda item: item.step_order)
    required = max_min_role([step.action_key for step in steps]) if steps else "EDITOR"
    required_rank = max(RANK[required], RANK["EDITOR"])
    if RANK[member.role.value] < required_rank:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Insufficient workspace permissions",
        )
    expected = _canonical_plan_hash(steps)
    if not plan.plan_hash or plan.plan_hash != expected:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plan arguments changed after approval; re-preview and approve again",
        )

    if workflow:
        approved_at = plan.approved_at
        if not approved_at or approved_at.replace(tzinfo=approved_at.tzinfo or timezone.utc) + timedelta(
            hours=get_settings().workflow_approval_ttl_hours) <= utcnow():
            plan.status = AutopilotPlanStatus.DRAFT
            plan.approved_at = plan.approved_by = plan.plan_hash = None
            record_audit(db, workspace_id, user.id, "AUTOPILOT_APPROVAL_EXPIRED", "autopilot_plan", plan.id,
                         {"revision": plan.revision})
            db.commit()
            raise HTTPException(409, "Approval expired. Preview the workflow and approve it again.")
        try:
            queue_workflow(db, plan, user)
            db.commit()
        except ActionValidationError as error:
            db.rollback()
            raise HTTPException(409, str(error)) from error
        except IntegrityError as error:
            db.rollback()
            raise HTTPException(409, "Workflow preflight failed. Review the current resources and revise the plan.") from error
        return _plan_json(_scoped_plan(db, workspace_id, plan_id))

    started_at = utcnow()
    claimed = db.query(AutopilotPlan).filter(
        AutopilotPlan.id == plan.id,
        AutopilotPlan.workspace_id == workspace_id,
        AutopilotPlan.status == AutopilotPlanStatus.APPROVED,
    ).update(
        {
            AutopilotPlan.status: AutopilotPlanStatus.RUNNING,
            AutopilotPlan.started_at: started_at,
            AutopilotPlan.updated_at: started_at,
        },
        synchronize_session=False,
    )
    db.commit()
    if claimed != 1:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plan is already running or no longer approved",
        )
    db.refresh(plan)

    failed = False
    for index, step in enumerate(steps):
        if failed:
            step.status = AutopilotStepStatus.SKIPPED
            step.completed_at = utcnow()
            continue
        action = get_action(step.action_key)
        if not role_satisfies(member.role.value, action.min_role):
            step.status = AutopilotStepStatus.FAILED
            step.error_message = "Insufficient permissions for this action"
            step.completed_at = utcnow()
            failed = True
            for remaining in steps[index + 1:]:
                remaining.status = AutopilotStepStatus.SKIPPED
                remaining.completed_at = utcnow()
            break
        db.refresh(plan)
        if plan.status == AutopilotPlanStatus.CANCELLED:
            return _plan_json(_scoped_plan(db, workspace_id, plan.id))
        step.status = AutopilotStepStatus.RUNNING
        step.started_at = utcnow()
        db.commit()
        started = time.perf_counter()
        try:
            # Re-hash check per step: refuse if arguments were tampered with.
            if _canonical_plan_hash(steps) != plan.plan_hash:
                raise ActionValidationError("Plan hash mismatch during execution")
            safe_args = validate_action_arguments(db, workspace_id, step.action_key, step.arguments_json or {})
            result = action.execute(db, workspace_id, user, safe_args)
            step.result_json = result
            step.status = AutopilotStepStatus.SUCCEEDED
            step.completed_at = utcnow()
            record_audit(
                db,
                workspace_id,
                user.id,
                "AUTOPILOT_STEP_SUCCEEDED",
                "autopilot_step",
                step.id,
                {"action_key": step.action_key, "duration_ms": int((time.perf_counter() - started) * 1000)},
            )
            db.commit()
            if step.action_key in {"promote_table", "apply_transformation"}:
                table_id = result.get("table_id") if isinstance(result, dict) else None
                asset = db.query(CatalogAsset).filter(
                    CatalogAsset.workspace_id == workspace_id,
                    CatalogAsset.lakehouse_table_id == UUID(table_id),
                    CatalogAsset.asset_type == "TABLE",
                ).first() if table_id else None
                if asset:
                    trust_service.compute_trust_best_effort(db, get_storage(), workspace_id, asset, "LAKEHOUSE_VERSION", user.id)
        except ActionValidationError as error:
            db.rollback()
            logger.warning("Autopilot step failed plan_id=%s step=%s", plan.id, step.step_order)
            step.status = AutopilotStepStatus.FAILED
            step.error_message = str(error)[:1000]
            step.completed_at = utcnow()
            failed = True
            for remaining in steps[index + 1:]:
                remaining.status = AutopilotStepStatus.SKIPPED
                remaining.completed_at = utcnow()
            record_audit(
                db,
                workspace_id,
                user.id,
                "AUTOPILOT_STEP_FAILED",
                "autopilot_step",
                step.id,
                {"action_key": step.action_key},
            )
            db.commit()
        except Exception:
            db.rollback()
            logger.error("Unexpected Autopilot step failure plan_id=%s step=%s", plan.id, step.step_order)
            step.status = AutopilotStepStatus.FAILED
            step.error_message = "Action execution failed"
            step.completed_at = utcnow()
            record_audit(
                db,
                workspace_id,
                user.id,
                "AUTOPILOT_STEP_FAILED",
                "autopilot_step",
                step.id,
                {"action_key": step.action_key},
            )
            failed = True
            for remaining in steps[index + 1:]:
                remaining.status = AutopilotStepStatus.SKIPPED
                remaining.completed_at = utcnow()
            db.commit()

    plan = _lock_plan(db, workspace_id, plan_id)
    db.refresh(plan)
    if plan.status == AutopilotPlanStatus.CANCELLED:
        return _plan_json(plan)
    plan.completed_at = utcnow()
    plan.updated_at = utcnow()
    if failed:
        plan.status = AutopilotPlanStatus.FAILED
        plan.error_message = next(
            (step.error_message for step in plan.steps if step.status == AutopilotStepStatus.FAILED),
            "Autopilot execution failed",
        )
    else:
        plan.status = AutopilotPlanStatus.SUCCEEDED
        plan.error_message = None
    plan.report_json = _build_report(plan)
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_EXECUTED", "autopilot_plan", plan.id, {
        "status": plan.status.value,
    })
    db.commit()
    return _plan_json(_scoped_plan(db, workspace_id, plan_id))


@router.post("/{workspace_id}/ai/autopilot/plans/{plan_id}/cancel", response_model=AutopilotPlanResponse)
def cancel_plan(
    workspace_id: UUID,
    plan_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    require_role(db, workspace_id, user, WorkspaceRole.EDITOR)
    plan = _lock_plan(db, workspace_id, plan_id)
    if plan.status not in {
        AutopilotPlanStatus.DRAFT,
        AutopilotPlanStatus.PREVIEWED,
        AutopilotPlanStatus.APPROVED,
        AutopilotPlanStatus.RUNNING,
    }:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Plan cannot be cancelled in its current status",
        )
    link = db.get(AutopilotExecution, plan.id)
    if link:
        run = db.get(PipelineRun, link.run_id)
        run.status = RunStatus.CANCELLED
        run.completed_at = utcnow()
        finish_workflow(db, run)
    if plan.status == AutopilotPlanStatus.RUNNING:
        for step in plan.steps:
            if step.status in {AutopilotStepStatus.PENDING, AutopilotStepStatus.RUNNING}:
                step.status = AutopilotStepStatus.CANCELLED
                step.completed_at = utcnow()
    else:
        for step in plan.steps:
            if step.status == AutopilotStepStatus.PENDING:
                step.status = AutopilotStepStatus.CANCELLED
                step.completed_at = utcnow()
    plan.status = AutopilotPlanStatus.CANCELLED
    plan.completed_at = utcnow()
    plan.updated_at = utcnow()
    plan.report_json = _build_report(plan)
    record_audit(db, workspace_id, user.id, "AUTOPILOT_PLAN_CANCELLED", "autopilot_plan", plan.id)
    db.commit()
    return _plan_json(_scoped_plan(db, workspace_id, plan_id))


@router.get("/{workspace_id}/ai/autopilot/plans/{plan_id}/report")
def get_report(
    workspace_id: UUID,
    plan_id: UUID,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> dict[str, Any]:
    membership(db, workspace_id, user.id)
    plan = _scoped_plan(db, workspace_id, plan_id)
    if plan.report_json:
        return plan.report_json
    return _build_report(plan)


def _session_query(db, workspace_id, user):
    membership(db, workspace_id, user.id)
    return db.query(AutopilotSession, AIConversation).join(
        AIConversation, AIConversation.id == AutopilotSession.id).filter(
            AIConversation.workspace_id == workspace_id, AIConversation.user_id == user.id)


def _session_view(db, session, conversation, include_messages=True):
    messages = db.query(AIMessage).filter_by(conversation_id=session.id).order_by(
        AIMessage.created_at, AIMessage.id).all() if include_messages else []
    state = "PLANNED" if session.plan_id else ("NEEDS_CLARIFICATION" if session.turn else "DRAFT")
    return {"id": session.id, "status": state, "turn": session.turn, "plan_id": session.plan_id, "title": conversation.title,
            "messages": [{"role": m.role, "content": m.content} for m in messages]}


@router.post("/{workspace_id}/ai/autopilot/sessions", response_model=PlanningSessionResponse, status_code=201)
def start_session(workspace_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    membership(db, workspace_id, user.id)
    conversation = AIConversation(workspace_id=workspace_id, user_id=user.id, title="New workflow")
    db.add(conversation)
    db.flush()
    session = AutopilotSession(id=conversation.id)
    db.add(session)
    db.commit()
    return _session_view(db, session, conversation)


@router.get("/{workspace_id}/ai/autopilot/sessions", response_model=list[PlanningSessionResponse])
def list_sessions(workspace_id: UUID, offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50),
                  db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    query = _session_query(db, workspace_id, user).order_by(AIConversation.updated_at.desc())
    return [_session_view(db, s, c, False) for s, c in query.offset(offset).limit(limit)]


@router.get("/{workspace_id}/ai/autopilot/sessions/{session_id}", response_model=PlanningSessionResponse)
def read_session(workspace_id: UUID, session_id: UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    row = _session_query(db, workspace_id, user).filter(AutopilotSession.id == session_id).first()
    if not row:
        raise HTTPException(404, "Planning session not found")
    return _session_view(db, *row)


@router.post("/{workspace_id}/ai/autopilot/sessions/{session_id}/messages", response_model=PlanningSessionResponse)
def submit_turn(workspace_id: UUID, session_id: UUID, payload: PlanningTurn, db: Session = Depends(get_db),
                user: User = Depends(get_current_user)):
    row = _session_query(db, workspace_id, user).filter(AutopilotSession.id == session_id).first()
    if not row:
        raise HTTPException(404, "Planning session not found")
    session, conversation = row
    if session.turn != payload.turn or session.plan_id or session.turn >= 20:
        raise HTTPException(409, "The session has changed or is complete")
    message = redacted_text(payload.message.strip(), 4000)
    if not message:
        raise HTTPException(422, "Enter an engineering objective or clarification")
    transcript = _session_view(db, session, conversation)["messages"]
    objective = "\n".join([m["role"] + ": " + m["content"] for m in transcript] + [message])
    if len(objective) > 4000:
        raise HTTPException(422, "Summarize the requirements in a new session")
    try:
        steps, provider, model, snapshot, assumptions = _plan_from_ai(db, workspace_id, user, objective, payload.dataset_id, payload.table_id, payload.pipeline_id, payload.catalog_asset_id)
        answer = "The draft is ready for review and validation."
    except HTTPException as error:
        if error.status_code != 422 or not str(error.detail).startswith("Clarification required. "):
            raise
        steps = None
        answer = redacted_text(str(error.detail), 2000)
    claimed = db.query(AutopilotSession).filter_by(id=session_id, turn=payload.turn, plan_id=None).update(
        {AutopilotSession.turn: payload.turn + 1}, synchronize_session=False)
    if not claimed:
        raise HTTPException(409, "Another reply has been saved. Reload the session.")
    if steps:
        plan = _save_draft(db, workspace_id, user, objective, steps, provider, model, snapshot, assumptions, commit=False)
        session.plan_id = plan.id
    if not payload.turn:
        conversation.title = message[:200]
    conversation.updated_at = utcnow()
    # A UUID is not a chronological tie-breaker. Give each turn an explicit
    # order even when the database stores both messages at the same clock tick.
    message_time = utcnow()
    db.add(AIMessage(conversation_id=session_id, role="user", content=message,
                     created_at=message_time))
    db.flush()
    db.add(AIMessage(conversation_id=session_id, role="assistant", content=answer,
                     created_at=message_time + timedelta(microseconds=1)))
    db.commit()
    return _session_view(db, session, conversation)
