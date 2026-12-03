"""Deterministic, bounded SQL evaluation over isolated synthetic rows."""

from decimal import Decimal
import threading

import duckdb
import sqlglot

from app.arena.catalog import get_mission
from app.engines.query_validator import SQLValidationError, validate_read_only_sql


class EvaluationError(ValueError):
    pass


def _normalized(value):
    if isinstance(value, Decimal):
        return round(float(value), 2)
    if isinstance(value, float):
        return round(value, 2)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return value


def _execute(mission: dict, rows: list[list], sql: str) -> tuple[list[str], list[list]]:
    connection = duckdb.connect(database=":memory:")
    try:
        connection.execute("SET threads=1")
        connection.execute("SET max_memory='128MB'")
        column_defs = ", ".join(
            f'"{column["name"]}" {"DECIMAL(12,2)" if column["type"] == "DECIMAL" else column["type"]}'
            for column in mission["columns"]
        )
        connection.execute(f'CREATE TABLE "{mission["table"]}" ({column_defs})')
        placeholders = ", ".join(["?"] * len(mission["columns"]))
        connection.executemany(
            f'INSERT INTO "{mission["table"]}" VALUES ({placeholders})',
            rows,
        )
        connection.execute("SET enable_external_access=false")
        connection.execute("SET autoinstall_known_extensions=false")
        connection.execute("SET autoload_known_extensions=false")
        connection.execute("SET lock_configuration=true")
        timer = threading.Timer(3.0, connection.interrupt)
        timer.start()
        try:
            cursor = connection.execute(sql)
            names = [column[0] for column in cursor.description or []]
            if len(names) > 20:
                raise EvaluationError("The query returned too many columns.")
            result = cursor.fetchmany(201)
            if len(result) > 200:
                raise EvaluationError("The query returned too many rows (limit: 200).")
            return names, [[_normalized(value) for value in row] for row in result]
        finally:
            timer.cancel()
    except duckdb.Error as error:
        if "interrupt" in str(error).lower():
            raise EvaluationError("Query exceeded the 3 second execution limit.") from error
        raise EvaluationError("DuckDB could not execute this query. Check the syntax and column names.") from error
    finally:
        connection.close()


def evaluate(slug: str, sql: str) -> dict:
    mission = get_mission(slug)
    if not mission:
        raise EvaluationError("Mission is unavailable.")
    try:
        tables, columns = validate_read_only_sql(sql)
    except SQLValidationError as error:
        raise EvaluationError(str(error)) from error
    if set(name.lower() for name in tables) != {mission["table"].lower()}:
        raise EvaluationError(f"Use the supplied {mission['table']} table to complete this mission.")
    source_columns = {column["name"].lower() for column in mission["columns"]}
    if not set(mission["required_columns"]).issubset({name.lower() for name in columns}):
        raise EvaluationError("The query must use the required source fields: " + ", ".join(mission["required_columns"]) + ".")
    if any(name != "*" and name.lower() not in source_columns and name.lower() not in mission["expected_columns"] for name in columns):
        raise EvaluationError("The query references an unavailable source column.")

    query = sqlglot.parse_one(sql, dialect="duckdb").sql(dialect="duckdb")
    try:
        public_columns, public_rows = _execute(mission, mission["rows"], query)
    except EvaluationError:
        raise
    except Exception as error:
        raise EvaluationError("Query execution failed. Check the SQL and try again.") from error

    expected_columns = mission["expected_columns"]
    if public_columns != expected_columns:
        return {
            "score": 10,
            "passed": False,
            "feedback": "The query runs against the example data, but its output columns must be " + ", ".join(expected_columns) + ".",
            "criteria": {"public_example": False, "protected_cases": False, "output_contract": False, "safe_execution": True},
            "columns": public_columns,
            "rows": public_rows[:50],
        }
    public_passed = public_rows == mission["expected_rows"]
    try:
        hidden_columns, hidden_rows = _execute(mission, mission["hidden_rows"], query)
        hidden_passed = hidden_columns == expected_columns and hidden_rows == mission["hidden_expected_rows"]
    except EvaluationError:
        hidden_passed = False

    score = (40 if public_passed else 0) + (30 if hidden_passed else 0) + 20 + 10
    passed = public_passed and hidden_passed
    if passed:
        feedback = "Both the published example and protected edge cases match. Output contract and read-only execution checks passed."
    elif public_passed:
        feedback = "The published example matches, but a protected edge case does not. Recheck filtering and aggregation so the query works for unseen rows."
    else:
        feedback = "The query ran safely, but its rows do not match the expected business result. Recheck the filters, grouping, and ordering."
    return {
        "score": score,
        "passed": passed,
        "feedback": feedback,
        "criteria": {"public_example": public_passed, "protected_cases": hidden_passed, "output_contract": True, "safe_execution": True},
        "columns": public_columns,
        "rows": public_rows[:50],
    }
