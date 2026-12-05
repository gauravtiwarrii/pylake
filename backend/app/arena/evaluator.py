"""Versioned result evaluation. Private fixtures never enter public results."""
import json
import os
from pathlib import Path
from random import Random
import secrets
import subprocess
import sys
import tempfile
import threading
import time

import sqlglot

from app.arena.catalog import get_mission
from app.arena.protected_cases import generate_cases
from app.arena.versioning import EVALUATOR_VERSION
from app.core.config import get_settings
from app.engines.query_validator import SQLValidationError, validate_read_only_sql


class EvaluationError(ValueError):
    pass


class ExecutionUnavailable(EvaluationError):
    pass


_slots = threading.BoundedSemaphore(2)


def _execute(mission: dict, rows: list[list], sql: str) -> tuple[list[str], list[list]]:
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise ExecutionUnavailable("Arena execution is disabled until an isolated production worker is configured and reviewed.")
    if not _slots.acquire(blocking=False):
        raise ExecutionUnavailable("Arena execution capacity is busy. Retry shortly.")
    try:
        with tempfile.TemporaryDirectory(prefix="pylake-arena-") as workdir:
            # Do not inherit database, AI, Clerk or storage credentials.
            env = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ}
            env.update({"TEMP": workdir, "TMP": workdir, "TMPDIR": workdir, "HOME": workdir})
            payload = {"mission": {key: mission[key] for key in ("columns", "table")}, "rows": rows, "sql": sql}
            try:
                process = subprocess.run(
                    [sys.executable, "-I", str(Path(__file__).with_name("sql_worker.py"))],
                    input=json.dumps(payload, default=str), text=True, capture_output=True,
                    cwd=workdir, env=env, timeout=5,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                )
            except subprocess.TimeoutExpired as error:
                raise EvaluationError("Query exceeded the 5 second worker deadline.") from error
            if process.returncode or len(process.stdout.encode()) > 262145:
                raise EvaluationError("Query could not execute within the SQL and output limits. Check syntax, column names and result size.")
            try:
                result = json.loads(process.stdout)
                return result["columns"], result["rows"]
            except (ValueError, KeyError) as error:
                raise EvaluationError("The SQL worker did not return a valid result.") from error
    finally:
        _slots.release()


def _query(mission, sql):
    if len(sql) > 20000:
        raise EvaluationError("SQL is limited to 20,000 characters.")
    try:
        tables, _ = validate_read_only_sql(sql)
    except SQLValidationError as error:
        raise EvaluationError(str(error)) from error
    if set(name.lower() for name in tables) != {mission["table"].lower()}:
        raise EvaluationError(f"Use the supplied {mission['table']} table to complete this mission.")
    # DuckDB resolves aliases/types; requiring literal column tokens here would
    # incorrectly reject equivalent SELECT * and derived-table solutions.
    try:
        return sqlglot.parse_one(sql, dialect="duckdb").sql(dialect="duckdb")
    except sqlglot.errors.ParseError as error:
        raise EvaluationError("SQL could not be parsed.") from error


def practice(mission, sql, *, tests=False):
    started = time.monotonic()
    columns, rows = _execute(mission, mission["rows"], _query(mission, sql))
    contract = columns == mission["expected_columns"]
    passed = contract and rows == mission["expected_rows"]
    return {"mode": "tests" if tests else "run", "score": None, "passed": passed if tests else None,
            "feedback": ("Public practice checks passed." if passed else "Public practice checks failed. Check the output contract and business requirements.") if tests else "Public example executed. Submit Solution to verify completion.",
            "criteria": {"public_example": passed, "output_contract": contract} if tests else {},
            "columns": columns, "rows": rows, "runtime_ms": round((time.monotonic() - started) * 1000),
            "xp_awarded": 0}


def evaluate(slug: str, sql: str, *, seed: str | None = None, mission: dict | None = None,
             evaluator_version=EVALUATOR_VERSION) -> dict:
    if evaluator_version != EVALUATOR_VERSION:
        raise ExecutionUnavailable("The historical evaluator is unavailable; submission is disabled.")
    mission = mission or get_mission(slug)
    if not mission:
        raise EvaluationError("Mission is unavailable.")
    query = _query(mission, sql)
    public_columns, public_rows = _execute(mission, mission["rows"], query)
    contract = public_columns == mission["expected_columns"]
    public_passed = contract and public_rows == mission["expected_rows"]
    hidden_passed = False
    if contract:
        try:
            private_cases = mission.get("protected_cases")
            if private_cases:
                hidden_passed = True
                evaluation_seed = seed or secrets.token_hex(32)
                for index, case in enumerate(private_cases):
                    private_rows = [list(row) for row in case["rows"]]
                    Random(f"{evaluation_seed}:{index}").shuffle(private_rows)
                    hidden_columns, hidden_rows = _execute(mission, private_rows, query)
                    if hidden_columns != mission["expected_columns"] or hidden_rows != case["expected_rows"]:
                        hidden_passed = False
                        break
            else:
                private_rows, private_expected = generate_cases(slug, seed or secrets.token_hex(32))
                hidden_columns, hidden_rows = _execute(mission, private_rows, query)
                hidden_passed = hidden_columns == mission["expected_columns"] and hidden_rows == private_expected
        except ExecutionUnavailable:
            raise
        except EvaluationError:
            hidden_passed = False
    passed = public_passed and hidden_passed
    score = (40 if public_passed else 0) + (30 if hidden_passed else 0) + (20 if contract else 0) + 10
    return {"mode": "submit", "score": score, "passed": passed,
            "feedback": "Published and protected cases passed." if passed else "Some checks failed. Recheck the output columns, filtering, grouping and ordering for unseen data.",
            "criteria": {"public_example": public_passed, "protected_cases": hidden_passed, "output_contract": contract, "safe_execution": True},
            "columns": public_columns, "rows": public_rows[:50]}
