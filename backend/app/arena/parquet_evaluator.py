"""Typed m060 adapter for the dedicated Parquet artifact container.

The development registry uses this adapter after the image and sandbox profile
passed live-container verification. No artifact work runs in the API process.
"""

from __future__ import annotations

import os
from time import monotonic
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.arena.isolated_runtime import SandboxPolicy, SandboxUnavailable, run_sql
from app.arena.parquet_artifact import (
    ArtifactCheck, OUTPUT_COLUMNS, PUBLIC_ROWS, _decode_check,
    grade_candidate, parse_plan,
)
from app.core.config import get_settings


class ParquetSubmissionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    sql: str = Field(min_length=1, max_length=20_000)


class ParquetCriteria(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    schema_ok: bool
    rows_ok: bool
    statistics_ok: bool
    protected_cases: bool
    safe_execution: bool


class ParquetSubmissionOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["submit"]
    score: int = Field(ge=0, le=100)
    passed: bool
    feedback: str = Field(min_length=1, max_length=1000)
    criteria: ParquetCriteria
    columns: list[str] = Field(max_length=5)
    rows: list[list] = Field(max_length=1)
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent(self):
        checks = self.criteria
        score = (20 if checks.schema_ok else 0) + (20 if checks.rows_ok else 0) + (
            20 if checks.statistics_ok else 0) + (40 if checks.protected_cases else 0)
        if (self.score != score or self.passed != (score == 100 and checks.safe_execution) or
                self.columns != OUTPUT_COLUMNS or len(self.rows) != 1 or
                len(self.rows[0]) != len(OUTPUT_COLUMNS)):
            raise ValueError("Inconsistent Parquet submission result")
        return self


class ParquetPracticeOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["run", "tests"]
    score: None
    passed: bool | None
    feedback: str = Field(min_length=1, max_length=1000)
    criteria: dict[str, bool]
    columns: list[str] = Field(max_length=5)
    rows: list[list] = Field(max_length=1)
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent(self):
        if self.columns != OUTPUT_COLUMNS or len(self.rows) != 1:
            raise ValueError("Invalid Parquet practice result")
        if self.mode == "run" and (self.score is not None or self.passed is not None or self.criteria):
            raise ValueError("Public run cannot grade")
        if self.mode == "tests" and self.passed is None:
            raise ValueError("Practice tests need a result")
        return self


def _policy() -> SandboxPolicy:
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise SandboxUnavailable("Arena Parquet execution is disabled in production.")
    image = os.getenv("ARENA_PARQUET_SANDBOX_IMAGE", "")
    profile = os.getenv("ARENA_PARQUET_SECCOMP_PROFILE", "")
    if not image or not profile:
        raise SandboxUnavailable("The reviewed Parquet worker image and sandbox profile are unavailable.")
    try:
        return SandboxPolicy(image=image, seccomp_profile=Path(profile).resolve(), timeout_seconds=20)
    except ValueError:
        raise SandboxUnavailable("The reviewed Parquet worker policy is invalid.") from None


def _public_result(check: ArtifactCheck) -> tuple[list[str], list[list]]:
    return OUTPUT_COLUMNS, [[check.schema_ok, check.rows_ok, check.stats_ok,
                             check.size_bytes, check.row_count]]


def practice(_mission: dict, sql: str, *, tests: bool) -> dict:
    started = monotonic()
    plan = parse_plan(sql)
    policy = _policy()
    check = _decode_check(run_sql(policy, {"plan": plan.model_dump(), "rows": PUBLIC_ROWS}))
    columns, rows = _public_result(check)
    passed = check.schema_ok and check.rows_ok and check.stats_ok
    return ParquetPracticeOutcome.model_validate({
        "mode": "tests" if tests else "run", "score": None,
        "passed": passed if tests else None,
        "feedback": "Public Parquet artifact checks passed." if tests and passed else
                    "Public Parquet artifact checks failed; inspect schema, rows, and metadata." if tests else
                    "Public Parquet artifact created. Submit for protected validation.",
        "criteria": {"schema_ok": check.schema_ok, "rows_ok": check.rows_ok,
                     "statistics_ok": check.stats_ok} if tests else {},
        "columns": columns, "rows": rows, "runtime_ms": round((monotonic() - started) * 1000), "xp_awarded": 0,
    }).model_dump()


def grade(_slug: str, sql: str, *, seed: str | None, mission: dict) -> dict:
    del mission
    result = grade_candidate(sql, seed=seed, policy=_policy())
    public = ArtifactCheck.model_validate(result["public_example"])
    columns, rows = _public_result(public)
    criteria = {"schema_ok": public.schema_ok, "rows_ok": public.rows_ok,
                "statistics_ok": public.stats_ok,
                "protected_cases": result["protected_passed"], "safe_execution": True}
    return ParquetSubmissionOutcome.model_validate({
        "mode": "submit", "score": result["score"], "passed": result["passed"],
        "feedback": result["feedback"], "criteria": criteria,
        "columns": columns, "rows": rows, "runtime_ms": 0, "xp_awarded": 0,
    }).model_dump()
