from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


AutopilotPlanStatus = Literal[
    "REJECTED", "DRAFT", "PREVIEWED", "APPROVED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED"
]
AutopilotStepStatus = Literal[
    "PENDING", "SKIPPED", "RUNNING", "SUCCEEDED", "FAILED", "CANCELLED"
]
RiskLevel = Literal["LOW", "MEDIUM", "HIGH"]


class AutopilotStepInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action_key: str = Field(min_length=1, max_length=60)
    title: str | None = Field(default=None, max_length=200)
    rationale: str | None = Field(default=None, max_length=2000)
    arguments: dict[str, Any] = Field(default_factory=dict)
    evidence: list[dict[str, str]] | None = None
    risk_level: RiskLevel | None = None


class AutopilotPlanCreate(BaseModel):
    goal: str = Field(min_length=1, max_length=4000)
    dataset_id: UUID | None = None
    table_id: UUID | None = None
    steps: list[AutopilotStepInput] | None = Field(default=None, max_length=20)


class PlanningTurn(BaseModel):
    pipeline_id: UUID | None = None
    catalog_asset_id: UUID | None = None
    message: str = Field(min_length=1, max_length=4000)
    turn: int = Field(ge=0, le=20)
    dataset_id: UUID | None = None
    table_id: UUID | None = None


class PlanningSessionResponse(BaseModel):
    status: Literal["DRAFT", "NEEDS_CLARIFICATION", "PLANNED"]
    id: UUID
    title: str
    turn: int
    plan_id: UUID | None
    messages: list[dict[str, str]]


class AutopilotPlanEdit(BaseModel):
    assumptions: list[Annotated[str, Field(min_length=1, max_length=500)]] | None = Field(default=None, max_length=10)
    revision: int = Field(ge=1)
    goal: str = Field(min_length=1, max_length=4000)
    steps: list[AutopilotStepInput] = Field(min_length=1, max_length=20)


class AutopilotApproveRequest(BaseModel):
    plan_hash: str = Field(min_length=64, max_length=64)


class AutopilotStepResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    step_order: int
    action_key: str
    title: str
    rationale: str | None
    arguments_json: dict[str, Any]
    evidence_json: list | None
    preview_json: dict[str, Any] | None
    risk_level: RiskLevel
    requires_approval: bool
    status: AutopilotStepStatus
    result_json: dict[str, Any] | None
    error_message: str | None
    started_at: datetime | None
    completed_at: datetime | None


class AutopilotPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    workspace_id: UUID
    revision: int
    schema_version: Literal[1] = 1
    assumptions: list[str] = Field(default_factory=list)
    context_snapshot_id: str | None = None
    created_by: UUID | None
    goal: str
    status: AutopilotPlanStatus
    plan_hash: str | None
    ai_provider: str | None
    ai_model: str | None
    approved_by: UUID | None
    approved_at: datetime | None
    started_at: datetime | None
    completed_at: datetime | None
    error_message: str | None
    report_json: dict[str, Any] | None
    created_at: datetime
    updated_at: datetime
    steps: list[AutopilotStepResponse] = Field(default_factory=list)
