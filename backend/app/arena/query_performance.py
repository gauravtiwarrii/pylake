"""Measured, development-only Arena query performance mission.

Correctness is checked on public rows and two seeded 100,000-row fixtures.
Efficiency uses DuckDB EXPLAIN ANALYZE's actual rows scanned, not noisy wall
time. The pinned evaluator version defines the metric and workload shape.
"""

from __future__ import annotations

import json
import os
import secrets
import subprocess
import sys
import tempfile
import threading
from pathlib import Path
from time import monotonic
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.core.config import get_settings

EVALUATOR_TYPE = "query-performance-v1"
_slots = threading.BoundedSemaphore(2)


class PerformanceSubmissionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    sql: str = Field(min_length=1, max_length=20_000)


class PerformanceCriteria(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    public_example: bool
    protected_cases: bool
    output_contract: bool
    performance_budget: bool
    safe_execution: bool


class ScanMeasurement(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    candidate_rows_scanned: int = Field(ge=0)
    baseline_rows_scanned: int = Field(gt=0)
    budget_rows_scanned: int = Field(gt=0)
    fixture_count: Literal[2]


class PerformanceSubmissionOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["submit"]
    score: int = Field(ge=0, le=100)
    passed: bool
    feedback: str = Field(max_length=1000)
    criteria: PerformanceCriteria
    columns: list[str] = Field(max_length=20)
    rows: list[list] = Field(max_length=50)
    measurement: ScanMeasurement
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent_grading(self):
        checks = self.criteria
        passed = all((checks.public_example, checks.protected_cases,
                      checks.output_contract, checks.performance_budget,
                      checks.safe_execution))
        score = (30 if checks.public_example else 0) + (30 if checks.protected_cases else 0) + (
            10 if checks.output_contract else 0) + (20 if checks.performance_budget else 0) + (
            10 if checks.safe_execution else 0)
        if self.passed != passed or self.score != score:
            raise ValueError("Inconsistent performance grading result")
        if checks.performance_budget and (
            not checks.protected_cases or
            self.measurement.candidate_rows_scanned > self.measurement.budget_rows_scanned
        ):
            raise ValueError("Inconsistent performance budget result")
        return self


class PerformancePracticeOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["run", "tests"]
    score: None
    passed: bool | None
    feedback: str = Field(max_length=1000)
    criteria: dict[str, bool]
    columns: list[str] = Field(max_length=20)
    rows: list[list] = Field(max_length=200)
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def practice_never_grades_run(self):
        if self.mode == "run" and (self.passed is not None or self.criteria):
            raise ValueError("Run mode cannot grade")
        if self.mode == "tests" and self.passed is None:
            raise ValueError("Tests mode requires a result")
        return self


_REFERENCE_SQL = """SELECT customer_id, SUM(net_amount) AS net_revenue
FROM order_events
WHERE order_date >= MAKE_DATE(2027, 4, 9) AND is_settled
GROUP BY customer_id
ORDER BY customer_id"""

_BASELINE_SQL = """SELECT customer_id, SUM(net_amount) AS net_revenue
FROM order_events
WHERE TRY_CAST(CAST(order_date AS VARCHAR) AS DATE) >= MAKE_DATE(2027, 4, 9)
  AND is_settled
GROUP BY customer_id
ORDER BY customer_id"""

PERFORMANCE_MISSION = {
    "slug": "arena-m070", "version": 1, "title": "Query Performance Clinic",
    "category": "Query optimization", "difficulty": "Data Engineer",
    "difficulty_rank": 3, "estimated_minutes": 35, "xp_reward": 180,
    "xp_policy": "180 XP once for a verified unassisted completion; hints reduce the award under the Arena ledger policy.",
    "summary": "Reduce scanned order rows while preserving settled revenue by customer.",
    "business_context": (
        "A commerce finance dashboard aggregates settled order revenue for the final two days of a ten-day "
        "reporting window. The inherited query converts every order date to text and back before filtering, "
        "so DuckDB cannot prune older row groups. Synthetic orders are physically clustered by order date."
    ),
    "problem_statement": (
        "Return customer_id and net_revenue for settled orders on or after 9 April 2027, ordered by customer_id. "
        "Preserve the baseline result while reducing measured rows scanned to at most 60% of the baseline "
        "on each seeded workload."
    ),
    "requirements": [
        "Use only the supplied order_events table and return customer_id, net_revenue in that order.",
        "Include settled orders dated 9 and 10 April 2027; exclude earlier and unsettled orders.",
        "Match the reference results on the public sample and two seeded 100,000-row workloads.",
        "Scan no more than 60% of baseline rows on each protected workload, measured by DuckDB EXPLAIN ANALYZE.",
    ],
    "acceptance_criteria": [
        "Public and protected aggregate results and output columns match.",
        "Actual total_rows_scanned is at most 60% of the measured baseline on each protected fixture.",
        "The same mission version, SQL, and seed reproduce the same correctness and scan counts.",
    ],
    "resource_constraints": (
        "Development worker only, verified with DuckDB 2.0.1; each query has a two-second DuckDB interrupt and the disposable process "
        "has a ten-second deadline, 128 MiB DuckDB memory limit, no external access, and no temp spill. "
        "Production execution is disabled pending the isolated worker review."
    ),
    "table": "order_events",
    "columns": [
        {"name": "event_id", "type": "BIGINT", "description": "Synthetic order event identifier."},
        {"name": "order_date", "type": "DATE", "description": "Business date, clustered in storage order."},
        {"name": "customer_id", "type": "INTEGER", "description": "Revenue reporting customer."},
        {"name": "net_amount", "type": "DECIMAL", "description": "Net order amount after discounts."},
        {"name": "is_settled", "type": "BOOLEAN", "description": "Whether the order reached settlement."},
    ],
    "rows": [
        [1, "2027-04-08", 1, 20.00, True], [2, "2027-04-09", 1, 10.00, True],
        [3, "2027-04-09", 1, 5.00, False], [4, "2027-04-10", 1, 7.00, True],
        [5, "2027-04-09", 2, 100.00, True], [6, "2027-04-10", 2, 40.00, False],
        [7, "2027-04-08", 3, 99.00, True], [8, "2027-04-10", 3, 12.00, True],
        [9, "2027-04-10", 3, 8.00, True], [10, "2027-04-09", 4, 15.00, True],
        [11, "2027-04-09", 4, 5.00, True], [12, "2027-04-10", 4, 2.00, False],
    ],
    "expected_columns": ["customer_id", "net_revenue"],
    "expected_rows": [[1, 17.00], [2, 100.00], [3, 20.00], [4, 20.00]],
    "starter_code": _BASELINE_SQL,
    "reference_sql": _REFERENCE_SQL,
    "baseline_sql": _BASELINE_SQL,
    "generator_version": EVALUATOR_TYPE,
    "evaluator_type": EVALUATOR_TYPE,
    "feedback_guidance": {
        "correctness": "Check the settlement predicate, inclusive date boundary, grouping, and sort order.",
        "performance": "Compare the native DATE column directly with a DATE value so the storage scan can prune older row groups.",
    },
    "hint_levels": [
        "Inspect which predicate can be evaluated before reading every order row.",
        "The inherited query transforms the order_date column before comparing it.",
        "DuckDB can use date zone maps when the predicate leaves order_date in its native DATE type.",
        "Keep the settled filter and customer aggregation unchanged while simplifying the date predicate.",
        "Compare order_date directly with MAKE_DATE(2027, 4, 9).",
    ],
}
PERFORMANCE_MISSION["tables"] = [{key: PERFORMANCE_MISSION[key] for key in ("table", "columns", "rows")}]


def _development_only():
    from app.arena.evaluator import ExecutionUnavailable
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise ExecutionUnavailable("Arena execution requires a reviewed production sandbox.")


def _measured_case(mission: dict, sql: str, seed: str) -> dict:
    from app.arena.evaluator import EvaluationError, ExecutionUnavailable
    _development_only()
    if os.getenv("ARENA_SQL_EXECUTION_MODE") == "isolated":
        raise ExecutionUnavailable("The performance evaluator needs its own reviewed isolated adapter.")
    if not _slots.acquire(blocking=False):
        raise ExecutionUnavailable("Arena performance worker capacity is busy. Retry shortly.")
    try:
        payload = {"sql": sql, "reference_sql": mission["reference_sql"],
                   "baseline_sql": mission["baseline_sql"], "seed": seed}
        encoded = json.dumps(payload, allow_nan=False)
        if len(encoded.encode()) > 100_000:
            raise EvaluationError("Query exceeds the performance worker input limit.")
        with tempfile.TemporaryDirectory(prefix="pylake-arena-performance-") as workdir:
            env = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ}
            env.update({"TEMP": workdir, "TMP": workdir, "TMPDIR": workdir, "HOME": workdir})
            try:
                process = subprocess.run(
                    [sys.executable, "-I", str(Path(__file__).with_name("performance_worker.py"))],
                    input=encoded, text=True, capture_output=True, cwd=workdir, check=False,
                    env=env, timeout=10,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                )
            except subprocess.TimeoutExpired as error:
                raise EvaluationError("Performance query exceeded the worker deadline.") from error
            if process.returncode or len(process.stdout.encode()) > 262_144:
                raise EvaluationError("Performance fixture could not be evaluated within limits.")
            try:
                result = json.loads(process.stdout)
                if set(result) != {"expected", "actual", "candidate_rows_scanned", "baseline_rows_scanned"}:
                    raise ValueError("Unexpected worker result")
                for key in ("expected", "actual"):
                    if not isinstance(result[key]["columns"], list) or not isinstance(result[key]["rows"], list):
                        raise TypeError("Invalid result shape")
                if not all(type(result[key]) is int and result[key] >= 0
                           for key in ("candidate_rows_scanned", "baseline_rows_scanned")):
                    raise ValueError("Invalid measurement")
                if result["baseline_rows_scanned"] == 0:
                    raise ValueError("Missing baseline measurement")
                return result
            except (ValueError, KeyError, TypeError) as error:
                raise EvaluationError("Performance worker returned an invalid result.") from error
    finally:
        _slots.release()


def grade(slug: str, sql: str, *, seed: str | None, mission: dict) -> dict:
    """Grade equivalence and actual scan work; runtime and XP are added by dispatch."""
    from app.arena.evaluator import EvaluationError, _execute, _query
    _development_only()
    if slug != "arena-m070" or mission.get("slug") != slug or mission.get("generator_version") != EVALUATOR_TYPE:
        raise EvaluationError("The performance mission contract is unavailable.")
    sql = _query(mission, sql)
    reference_sql = _query(mission, mission["reference_sql"])
    _query(mission, mission["baseline_sql"])
    columns, rows = _execute(mission, mission["rows"], sql)
    expected_columns, expected_rows = _execute(mission, mission["rows"], reference_sql)
    output_contract = columns == mission["expected_columns"] == expected_columns
    public_passed = output_contract and rows == expected_rows == mission["expected_rows"]
    case_seed = seed or secrets.token_hex(32)
    measurements = [_measured_case(mission, sql, f"{case_seed}:{index}") for index in range(2)]
    protected_passed = all(case["actual"] == case["expected"] and
                           case["actual"]["columns"] == mission["expected_columns"]
                           for case in measurements)
    per_case_budget = [case["baseline_rows_scanned"] * 60 // 100 for case in measurements]
    performance_passed = protected_passed and all(
        case["candidate_rows_scanned"] <= budget
        for case, budget in zip(measurements, per_case_budget)
    )
    candidate_scanned = sum(case["candidate_rows_scanned"] for case in measurements)
    baseline_scanned = sum(case["baseline_rows_scanned"] for case in measurements)
    budget_scanned = sum(per_case_budget)
    passed = public_passed and protected_passed and output_contract and performance_passed
    score = (30 if public_passed else 0) + (30 if protected_passed else 0) + (
        10 if output_contract else 0) + (20 if performance_passed else 0) + 10
    if not public_passed or not protected_passed:
        feedback = "Results differ from the public or seeded workloads. " + mission["feedback_guidance"]["correctness"]
    elif not performance_passed:
        feedback = (f"Results match, but the query scanned {candidate_scanned:,} rows across two protected "
                    f"workloads; the per-workload budget is 60% of baseline ({baseline_scanned:,} total). "
                    + mission["feedback_guidance"]["performance"])
    else:
        feedback = (f"Results match on public and seeded workloads. The query scanned {candidate_scanned:,} "
                    f"rows across two protected workloads, within the 60% baseline budget.")
    return {"mode": "submit", "score": score, "passed": passed, "feedback": feedback[:1000],
            "criteria": {"public_example": public_passed, "protected_cases": protected_passed,
                         "output_contract": output_contract, "performance_budget": performance_passed,
                         "safe_execution": True},
            "columns": columns, "rows": rows[:50],
            "measurement": {"candidate_rows_scanned": candidate_scanned,
                            "baseline_rows_scanned": baseline_scanned,
                            "budget_rows_scanned": budget_scanned, "fixture_count": 2}}


def practice(mission: dict, sql: str, *, tests: bool = False) -> dict:
    """Public sample only; protected scan work is measured at submission."""
    from app.arena.evaluator import _execute, _query
    _development_only()
    started = monotonic()
    sql = _query(mission, sql)
    columns, rows = _execute(mission, mission["rows"], sql)
    matches = columns == mission["expected_columns"] and rows == mission["expected_rows"]
    result = {"mode": "tests" if tests else "run", "score": None,
              "passed": matches if tests else None,
              "feedback": ("Public results match; submit to measure protected scan work." if matches else
                           "Public results differ from the required revenue result.") if tests else
                          "Public sample executed; submit to check protected correctness and scan work.",
              "criteria": {"public_example": matches,
                           "output_contract": columns == mission["expected_columns"]} if tests else {},
              "columns": columns, "rows": rows[:200],
              "runtime_ms": round((monotonic() - started) * 1000), "xp_awarded": 0}
    try:
        return PerformancePracticeOutcome.model_validate(result).model_dump()
    except ValidationError:
        from app.arena.evaluator import EvaluationError
        raise EvaluationError("The performance evaluator returned an invalid practice result.") from None
