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
from dataclasses import dataclass
from typing import Callable, Literal

import sqlglot
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.arena.catalog import get_mission
from app.arena.execution_control import execution_cancelled
from app.arena.declarative_medium import (
    EVALUATOR_TYPE as CONFIG_EVALUATOR_VERSION,
    ConfigPracticeOutcome, ConfigSubmissionInput, ConfigSubmissionOutcome,
    grade as grade_config, practice as practice_config,
)
from app.arena.query_performance import (
    EVALUATOR_TYPE as PERFORMANCE_EVALUATOR_VERSION,
    PerformancePracticeOutcome, PerformanceSubmissionInput,
    PerformanceSubmissionOutcome, grade as grade_performance,
    practice as practice_performance,
)
from app.arena.parquet_evaluator import (
    ParquetPracticeOutcome, ParquetSubmissionInput, ParquetSubmissionOutcome,
    grade as grade_parquet, practice as practice_parquet,
)
from app.arena.parquet_artifact import EVALUATOR_TYPE as PARQUET_EVALUATOR_VERSION
from app.arena.isolated_runtime import SandboxCancelled, SandboxDeadline, SandboxUnavailable
from app.arena.hard_pipeline import (
    EVALUATOR_TYPE as HARD_PIPELINE_VERSION,
    grade as grade_hard_pipeline, practice as practice_hard_pipeline,
)
from app.arena.hard_incident_missions import (
    HARD_INCIDENT_MISSIONS,
    grade as grade_hard_incident, practice as practice_hard_incident,
)
from app.arena.hard_capstone_missions import (
    EVALUATOR_TYPE as HARD_CAPSTONE_VERSION,
    grade as grade_hard_capstone, practice as practice_hard_capstone,
)
from app.arena.isolated_sql_evaluator import (
    EVALUATOR_TYPE as ISOLATED_SQL_VERSION,
    grade as grade_isolated_sql, practice as practice_isolated_sql,
)
from app.arena.protected_cases import generate_cases
from app.arena.private_sql_evaluator import (
    EVALUATOR_TYPE as PRIVATE_SQL_VERSION, grade as grade_private_sql,
    practice as practice_private_sql,
)
from app.arena.versioning import EVALUATOR_VERSION
from app.core.config import get_settings
from app.engines.query_validator import SQLValidationError, validate_read_only_sql


class EvaluationError(ValueError):
    pass


class ExecutionUnavailable(EvaluationError):
    pass


class ExecutionTimedOut(ExecutionUnavailable):
    pass


class ExecutionCancelled(ExecutionUnavailable):
    pass


class SqlSubmissionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    sql: str = Field(min_length=1, max_length=20_000)


class SqlCriteria(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    public_example: bool
    protected_cases: bool
    output_contract: bool
    safe_execution: bool


class SqlSubmissionOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["submit"]
    score: int = Field(ge=0, le=100)
    passed: bool
    feedback: str = Field(max_length=1000)
    criteria: SqlCriteria
    columns: list[str] = Field(max_length=20)
    rows: list[list] = Field(max_length=50)
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent_grading(self):
        checks = self.criteria
        expected_pass = all((checks.public_example, checks.protected_cases,
                             checks.output_contract, checks.safe_execution))
        expected_score = (40 if checks.public_example else 0) + (
            30 if checks.protected_cases else 0) + (
            20 if checks.output_contract else 0) + (10 if checks.safe_execution else 0)
        if self.passed != expected_pass or self.score != expected_score:
            raise ValueError("Inconsistent SQL grading result")
        return self


class SqlPracticeOutcome(BaseModel):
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
            raise ValueError("Public run cannot grade")
        if self.mode == "tests" and self.passed is None:
            raise ValueError("Practice tests need a result")
        return self


@dataclass(frozen=True)
class EvaluatorContract:
    evaluator_type: str
    version: str
    input_schema: type[BaseModel]
    outcome_schema: type[BaseModel]
    practice_schema: type[BaseModel]
    run: Callable


_slots = threading.BoundedSemaphore(2)
_HARD_INCIDENT_SLUGS = frozenset(mission["slug"] for mission in HARD_INCIDENT_MISSIONS)


def _grade_hard_scenario(slug: str, answer: str, *, seed: str | None, mission: dict) -> dict:
    if slug in _HARD_INCIDENT_SLUGS:
        return grade_hard_incident(slug, answer, seed=seed, mission=mission)
    return grade_hard_pipeline(slug, answer, seed=seed, mission=mission)


def _practice_hard_scenario(mission: dict, answer: str, *, tests: bool) -> dict:
    if mission["slug"] in _HARD_INCIDENT_SLUGS:
        return practice_hard_incident(mission, answer, tests=tests)
    return practice_hard_pipeline(mission, answer, tests=tests)


def _execute(mission: dict, rows: list[list] | dict[str, list[list]], sql: str) -> tuple[list[str], list[list]]:
    if execution_cancelled():
        raise ExecutionCancelled("Arena execution was cancelled.")
    from app.arena.execution_policy import worker_execution_allowed
    if not worker_execution_allowed(get_settings()):
        raise ExecutionUnavailable("Arena execution is disabled until an isolated production worker is configured and reviewed.")
    if os.getenv("ARENA_SQL_EXECUTION_MODE", "process") == "isolated":
        from app.arena.isolated_sql_evaluator import _policy
        from app.arena.isolated_runtime import run_sql
        source = ({"tables": [{"table": table["table"], "columns": table["columns"]}
                               for table in mission["tables"]]} if mission.get("tables") else
                  {key: mission[key] for key in ("columns", "table")})
        try:
            result = run_sql(_policy(), {"mission": source, "rows": rows, "sql": sql})
            return result["columns"], result["rows"]
        except SandboxDeadline as error:
            raise ExecutionTimedOut(str(error)) from error
        except SandboxCancelled as error:
            raise ExecutionCancelled(str(error)) from error
        except SandboxUnavailable as error:
            raise ExecutionUnavailable(str(error)) from error
        except ValueError as error:
            raise EvaluationError(str(error)) from error
    if not _slots.acquire(blocking=False):
        raise ExecutionUnavailable("Arena execution capacity is busy. Retry shortly.")
    try:
        with tempfile.TemporaryDirectory(prefix="pylake-arena-") as workdir:
            # Do not inherit database, AI, Clerk or storage credentials.
            env = {key: os.environ[key] for key in ("SYSTEMROOT", "WINDIR") if key in os.environ}
            env.update({"TEMP": workdir, "TMP": workdir, "TMPDIR": workdir, "HOME": workdir})
            source = ({"tables": [{"table": table["table"], "columns": table["columns"]}
                                   for table in mission["tables"]]} if mission.get("tables") else
                      {key: mission[key] for key in ("columns", "table")})
            payload = {"mission": source, "rows": rows, "sql": sql}
            try:
                process = subprocess.run(
                    [sys.executable, "-I", str(Path(__file__).with_name("sql_worker.py"))],
                    input=json.dumps(payload, default=str), text=True, capture_output=True,
                    cwd=workdir, env=env, timeout=5,
                    creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
                )
            except subprocess.TimeoutExpired as error:
                raise ExecutionTimedOut("Query exceeded the 5 second worker deadline.") from error
            if execution_cancelled():
                raise ExecutionCancelled("Arena execution was cancelled.")
            if process.returncode and process.stdout.strip() == '{"error": "Query exceeded its execution deadline.", "code": "TIMED_OUT"}':
                raise ExecutionTimedOut("Query exceeded its execution deadline.")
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
    allowed = ({table["table"].lower() for table in mission["tables"]} if mission.get("tables")
               else {mission["table"].lower()})
    referenced = {name.lower() for name in tables}
    if not referenced or not referenced.issubset(allowed):
        raise EvaluationError("Use only the supplied mission tables to complete this mission.")
    # DuckDB resolves aliases/types; requiring literal column tokens here would
    # incorrectly reject equivalent SELECT * and derived-table solutions.
    try:
        return sqlglot.parse_one(sql, dialect="duckdb").sql(dialect="duckdb")
    except sqlglot.errors.ParseError as error:
        raise EvaluationError("SQL could not be parsed.") from error


def practice(mission, sql, *, tests=False, evaluator_version=EVALUATOR_VERSION):
    _require_development_execution()
    contract = _resolve_contract(mission, evaluator_version)
    sql = _validated_sql(contract, sql)
    if contract.evaluator_type == CONFIG_EVALUATOR_VERSION:
        _require_development_execution()
        try:
            result = practice_config(mission, sql, tests=tests)
            return contract.practice_schema.model_validate(result).model_dump()
        except ValidationError:
            raise EvaluationError("The evaluator returned an invalid practice result.") from None
        except ValueError as error:
            raise EvaluationError(str(error)) from error
    if contract.evaluator_type == HARD_PIPELINE_VERSION:
        _require_development_execution()
        try:
            result = _practice_hard_scenario(mission, sql, tests=tests)
            return contract.practice_schema.model_validate(result).model_dump()
        except ValidationError:
            raise EvaluationError("The evaluator returned an invalid practice result.") from None
        except ValueError as error:
            raise EvaluationError(str(error)) from error
    if contract.evaluator_type == HARD_CAPSTONE_VERSION:
        _require_development_execution()
        try:
            result = practice_hard_capstone(mission, sql, tests=tests)
            return contract.practice_schema.model_validate(result).model_dump()
        except ValidationError:
            raise EvaluationError("The evaluator returned an invalid practice result.") from None
        except ValueError as error:
            raise EvaluationError(str(error)) from error
    if contract.evaluator_type == PERFORMANCE_EVALUATOR_VERSION:
        result = practice_performance(mission, sql, tests=tests)
        try:
            return contract.practice_schema.model_validate(result).model_dump()
        except ValidationError:
            raise EvaluationError("The evaluator returned an invalid practice result.") from None
    if contract.evaluator_type == PARQUET_EVALUATOR_VERSION:
        try:
            result = practice_parquet(mission, sql, tests=tests)
            return contract.practice_schema.model_validate(result).model_dump()
        except SandboxDeadline as error:
            raise ExecutionTimedOut(str(error)) from error
        except SandboxCancelled as error:
            raise ExecutionCancelled(str(error)) from error
        except SandboxUnavailable as error:
            raise ExecutionUnavailable(str(error)) from error
        except ValidationError:
            raise EvaluationError("The evaluator returned an invalid practice result.") from None
        except ValueError as error:
            raise EvaluationError(str(error)) from error
    if contract.evaluator_type in {ISOLATED_SQL_VERSION, PRIVATE_SQL_VERSION}:
        try:
            adapter = practice_private_sql if contract.evaluator_type == PRIVATE_SQL_VERSION else practice_isolated_sql
            result = adapter(mission, sql, tests=tests)
            return contract.practice_schema.model_validate(result).model_dump()
        except SandboxDeadline as error:
            raise ExecutionTimedOut(str(error)) from error
        except SandboxCancelled as error:
            raise ExecutionCancelled(str(error)) from error
        except SandboxUnavailable as error:
            raise ExecutionUnavailable(str(error)) from error
        except ValidationError:
            raise EvaluationError("The evaluator returned an invalid practice result.") from None
        except ValueError as error:
            raise EvaluationError(str(error)) from error
    started = time.monotonic()
    columns, rows = _execute(mission, _public_rows(mission), _query(mission, sql))
    output_contract = columns == mission["expected_columns"]
    passed = output_contract and rows == mission["expected_rows"]
    result = {"mode": "tests" if tests else "run", "score": None, "passed": passed if tests else None,
            "feedback": ("Public practice checks passed." if passed else "Public practice checks failed. Check the output contract and business requirements.") if tests else "Public example executed. Submit Solution to verify completion.",
            "criteria": {"public_example": passed, "output_contract": output_contract} if tests else {},
            "columns": columns, "rows": rows, "runtime_ms": round((time.monotonic() - started) * 1000),
            "xp_awarded": 0}
    try:
        return contract.practice_schema.model_validate(result).model_dump()
    except ValidationError:
        raise EvaluationError("The evaluator returned an invalid practice result.") from None


def _evaluate_sql(slug: str, sql: str, *, seed: str | None, mission: dict) -> dict:
    query = _query(mission, sql)
    public_columns, public_rows = _execute(mission, _public_rows(mission), query)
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
            elif mission.get("generator_version"):
                if not mission.get("reference_sql"):
                    raise ExecutionUnavailable("The mission's reference evaluator is unavailable.")
                reference = _query(mission, mission["reference_sql"])
                hidden_passed = True
                for index in range(2):
                    private_rows = _generated_rows(mission, f"{seed or secrets.token_hex(32)}:{index}")
                    expected_columns, expected_rows = _execute(mission, private_rows, reference)
                    hidden_columns, hidden_rows = _execute(mission, private_rows, query)
                    if (expected_columns != mission["expected_columns"] or
                            hidden_columns != expected_columns or hidden_rows != expected_rows):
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
    feedback = "Published and protected cases passed." if passed else "Some checks failed. Recheck the output columns, filtering, grouping and ordering for unseen data."
    if mission.get("generator_version") and not passed:
        failed = []
        if not contract:
            failed.append("Output column names or order differ from the contract.")
        if not public_passed:
            failed.append("The public example does not match.")
        if not hidden_passed:
            failed.append("Seeded protected cases do not match.")
        guidance_key = "output_contract" if not contract else "public_example" if not public_passed else "protected_cases"
        guidance = mission.get("feedback_guidance", {}).get(guidance_key)
        if not guidance:
            hints = mission.get("hint_levels", [])
            guidance = hints[1] if len(hints) > 1 else "Review the business rule and boundary cases."
        feedback = " ".join(failed + [guidance])[:1000]
    return {"mode": "submit", "score": score, "passed": passed,
            "feedback": feedback,
            "criteria": {"public_example": public_passed, "protected_cases": hidden_passed, "output_contract": contract, "safe_execution": True},
            "columns": public_columns, "rows": public_rows[:50]}


def _public_rows(mission: dict) -> list[list] | dict[str, list[list]]:
    if mission.get("tables"):
        return {table["table"]: table["rows"] for table in mission["tables"]}
    return mission["rows"]


def _generated_rows(mission: dict, seed: str) -> list[list] | dict[str, list[list]]:
    version = mission["generator_version"]
    if version == "easy-v1":
        from app.arena.easy_missions import generate_easy_rows
        return generate_easy_rows(mission["slug"], seed)
    if version == "medium-v1":
        from app.arena.medium_missions import generate_medium_rows
        return generate_medium_rows(mission["slug"], seed)
    if version == "hard-sql-v1":
        from app.arena.hard_sql_missions import generate_hard_rows
        return generate_hard_rows(mission["slug"], seed)
    raise ExecutionUnavailable("The mission fixture generator is unavailable.")


_REGISTRY: dict[tuple[str, str], EvaluatorContract] = {}


def register_evaluator(contract: EvaluatorContract) -> None:
    """Register an exact immutable evaluator contract; never replace a live version."""
    if (not contract.evaluator_type or not contract.version or
            not issubclass(contract.input_schema, BaseModel) or
            not issubclass(contract.outcome_schema, BaseModel) or
            not issubclass(contract.practice_schema, BaseModel) or
            not callable(contract.run)):
        raise ValueError("Invalid evaluator contract")
    key = (contract.evaluator_type, contract.version)
    if key in _REGISTRY:
        raise ValueError("Evaluator version is already registered")
    _REGISTRY[key] = contract


register_evaluator(EvaluatorContract(
        evaluator_type=EVALUATOR_VERSION,
        version=EVALUATOR_VERSION,
        input_schema=SqlSubmissionInput,
        outcome_schema=SqlSubmissionOutcome,
        practice_schema=SqlPracticeOutcome,
        run=_evaluate_sql,
))
register_evaluator(EvaluatorContract(
        evaluator_type=CONFIG_EVALUATOR_VERSION,
        version=CONFIG_EVALUATOR_VERSION,
        input_schema=ConfigSubmissionInput,
        outcome_schema=ConfigSubmissionOutcome,
        practice_schema=ConfigPracticeOutcome,
        run=grade_config,
))
register_evaluator(EvaluatorContract(
        evaluator_type=PERFORMANCE_EVALUATOR_VERSION,
        version=PERFORMANCE_EVALUATOR_VERSION,
        input_schema=PerformanceSubmissionInput,
        outcome_schema=PerformanceSubmissionOutcome,
        practice_schema=PerformancePracticeOutcome,
        run=grade_performance,
))
register_evaluator(EvaluatorContract(
        evaluator_type=PARQUET_EVALUATOR_VERSION,
        version=PARQUET_EVALUATOR_VERSION,
        input_schema=ParquetSubmissionInput,
        outcome_schema=ParquetSubmissionOutcome,
        practice_schema=ParquetPracticeOutcome,
        run=grade_parquet,
))
register_evaluator(EvaluatorContract(
        evaluator_type=HARD_PIPELINE_VERSION,
        version=HARD_PIPELINE_VERSION,
        input_schema=ConfigSubmissionInput,
        outcome_schema=ConfigSubmissionOutcome,
        practice_schema=ConfigPracticeOutcome,
        run=_grade_hard_scenario,
))
register_evaluator(EvaluatorContract(
        evaluator_type=HARD_CAPSTONE_VERSION,
        version=HARD_CAPSTONE_VERSION,
        input_schema=ConfigSubmissionInput,
        outcome_schema=ConfigSubmissionOutcome,
        practice_schema=ConfigPracticeOutcome,
        run=grade_hard_capstone,
))
register_evaluator(EvaluatorContract(
        evaluator_type=ISOLATED_SQL_VERSION,
        version=ISOLATED_SQL_VERSION,
        input_schema=SqlSubmissionInput,
        outcome_schema=SqlSubmissionOutcome,
        practice_schema=SqlPracticeOutcome,
        run=grade_isolated_sql,
))
register_evaluator(EvaluatorContract(
        evaluator_type=PRIVATE_SQL_VERSION, version=PRIVATE_SQL_VERSION,
        input_schema=SqlSubmissionInput, outcome_schema=SqlSubmissionOutcome,
        practice_schema=SqlPracticeOutcome, run=grade_private_sql,
))


def _require_development_execution() -> None:
    from app.arena.execution_policy import worker_execution_allowed
    if not worker_execution_allowed(get_settings()):
        raise ExecutionUnavailable("Arena execution is disabled until an isolated production worker is configured and reviewed.")


def _resolve_contract(mission: dict, evaluator_version: str) -> EvaluatorContract:
    declared = mission.get("evaluator_type")
    if declared is None and mission.get("slug") in {
        "customer-retention-sql", "payment-duplicate-audit"
    } and mission.get("version") == 1:
        # Frozen v1 catalog predates the type field. Do not apply this exception
        # to new missions or later versions.
        declared = EVALUATOR_VERSION
    contract = _REGISTRY.get((declared, evaluator_version))
    if contract is None:
        raise ExecutionUnavailable("The mission evaluator version is unavailable; execution is disabled.")
    return contract


def _validated_sql(contract: EvaluatorContract, sql: str) -> str:
    try:
        request = contract.input_schema.model_validate({"sql": sql})
    except ValidationError:
        label = "JSON configuration" if contract.evaluator_type in {
            CONFIG_EVALUATOR_VERSION, PARQUET_EVALUATOR_VERSION, HARD_PIPELINE_VERSION,
            HARD_CAPSTONE_VERSION,
        } else "SQL"
        raise EvaluationError(f"{label} must contain 1 to 20,000 characters.") from None
    return request.sql


def evaluate(slug: str, sql: str, *, seed: str | None = None, mission: dict | None = None,
             evaluator_version=EVALUATOR_VERSION) -> dict:
    mission = mission or get_mission(slug)
    if not mission:
        raise EvaluationError("Mission is unavailable.")
    _require_development_execution()
    contract = _resolve_contract(mission, evaluator_version)
    sql = _validated_sql(contract, sql)
    if contract.evaluator_type in {CONFIG_EVALUATOR_VERSION, HARD_PIPELINE_VERSION, HARD_CAPSTONE_VERSION}:
        _require_development_execution()
    started = time.monotonic()
    try:
        result = contract.run(slug, sql, seed=seed, mission=mission)
    except EvaluationError:
        raise
    except SandboxDeadline as error:
        raise ExecutionTimedOut(str(error)) from error
    except SandboxCancelled as error:
        raise ExecutionCancelled(str(error)) from error
    except SandboxUnavailable as error:
        raise ExecutionUnavailable(str(error)) from error
    except ValueError as error:
        raise EvaluationError(str(error)) from error
    result = {**result, "runtime_ms": round((time.monotonic() - started) * 1000), "xp_awarded": 0}
    try:
        return contract.outcome_schema.model_validate(result).model_dump()
    except ValidationError:
        raise EvaluationError("The evaluator returned an invalid result.") from None
