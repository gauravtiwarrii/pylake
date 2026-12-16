"""Development-only Hard SQL grading in a digest-pinned worker container.

The API process validates the query and compares bounded results. It never
executes learner SQL. Production stays disabled pending independent review.
"""

from __future__ import annotations

import os
from time import monotonic
import secrets
from pathlib import Path
from threading import BoundedSemaphore

from app.arena.isolated_runtime import SandboxPolicy, SandboxUnavailable, run_sql
from app.core.config import get_settings


EVALUATOR_TYPE = "isolated-sql-v1"
_slots = BoundedSemaphore(2)


def _policy() -> SandboxPolicy:
    from app.arena.execution_policy import worker_execution_allowed
    if not worker_execution_allowed(get_settings()):
        raise SandboxUnavailable("Arena Hard SQL execution is disabled in production.")
    image = os.getenv("ARENA_SQL_SANDBOX_IMAGE", "")
    profile = os.getenv("ARENA_SQL_SECCOMP_PROFILE", "")
    if not image or not profile:
        raise SandboxUnavailable("The reviewed SQL worker image and sandbox profile are unavailable.")
    try:
        return SandboxPolicy(image=image, seccomp_profile=Path(profile).resolve(),
                             timeout_seconds=20)
    except ValueError:
        raise SandboxUnavailable("The reviewed SQL worker policy is invalid.") from None


def _run(policy: SandboxPolicy, mission: dict, rows: dict[str, list[list]], sql: str) -> tuple[list[str], list[list]]:
    source = {"tables": [{"table": table["table"], "columns": table["columns"]}
                         for table in mission["tables"]]}
    if not _slots.acquire(blocking=False):
        raise SandboxUnavailable("Arena isolated SQL capacity is busy. Retry shortly.")
    try:
        result = run_sql(policy, {"mission": source, "rows": rows, "sql": sql})
    finally:
        _slots.release()
    return result["columns"], result["rows"]


def practice(mission: dict, sql: str, *, tests: bool) -> dict:
    from app.arena.evaluator import _query

    started = monotonic()
    query = _query(mission, sql)
    rows = {table["table"]: table["rows"] for table in mission["tables"]}
    columns, values = _run(_policy(), mission, rows, query)
    contract = columns == mission["expected_columns"]
    passed = contract and values == mission["expected_rows"]
    return {
        "mode": "tests" if tests else "run", "score": None,
        "passed": passed if tests else None,
        "feedback": ("Public practice checks passed." if passed else
                     "Public practice checks failed. Review the business rules and output order.")
                    if tests else "Public example executed. Submit for protected validation.",
        "criteria": {"public_example": passed, "output_contract": contract} if tests else {},
        "columns": columns, "rows": values[:200], "runtime_ms": round((monotonic() - started) * 1000), "xp_awarded": 0,
    }


def grade(slug: str, sql: str, *, seed: str | None, mission: dict) -> dict:
    from app.arena.evaluator import _query
    from app.arena.hard_sql_missions import generate_hard_rows

    if mission.get("slug") != slug or mission.get("generator_version") != "hard-sql-v1":
        raise ValueError("The Hard SQL fixture contract is unavailable.")
    query = _query(mission, sql)
    reference = _query(mission, mission["reference_sql"])
    policy = _policy()
    rows = {table["table"]: table["rows"] for table in mission["tables"]}
    columns, values = _run(policy, mission, rows, query)
    contract = columns == mission["expected_columns"]
    public = contract and values == mission["expected_rows"]
    protected = contract
    fixture_seed = seed or secrets.token_hex(32)
    for index in range(2):
        fixture = generate_hard_rows(slug, f"{fixture_seed}:{index}")
        expected = _run(policy, mission, fixture, reference)
        actual = _run(policy, mission, fixture, query)
        if actual != expected or expected[0] != mission["expected_columns"]:
            protected = False
    checks = {"public_example": public, "protected_cases": protected,
              "output_contract": contract, "safe_execution": True}
    score = sum(points for name, points in (("public_example", 40),
                ("protected_cases", 30), ("output_contract", 20),
                ("safe_execution", 10)) if checks[name])
    if public and protected:
        feedback = "Public and seeded protected SQL cases passed in the isolated worker."
    else:
        guidance = mission.get("feedback_guidance", {})
        if isinstance(guidance, dict):
            guidance = guidance.get("protected_cases", "Review the business boundary and ordering rules.")
        feedback = ("Public example differs. " if not public else "Public example passed. ") + (
            "Seeded protected cases differ. " if not protected else "Seeded protected cases passed. ") + str(guidance)
    return {"mode": "submit", "score": score, "passed": public and protected,
            "feedback": feedback[:1000], "criteria": checks,
            "columns": columns, "rows": values[:50]}
