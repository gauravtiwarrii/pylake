"""Development m060 Parquet artifact evaluator.

Only a dedicated worker may call this module. The submitted JSON plan is
executed in a separately pinned container image via isolated_runtime; neither
the API process nor this module parses untrusted Parquet bytes. Production
execution remains disabled.
"""

from __future__ import annotations

import json
import secrets
from random import Random
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from app.arena.isolated_runtime import SandboxPolicy, SandboxUnavailable, run_sql
from app.core.config import get_settings

EVALUATOR_TYPE = "parquet-artifact-v1"
OUTPUT_COLUMNS = ["schema_ok", "rows_ok", "stats_ok", "size_bytes", "row_count"]
SOURCE_COLUMNS = ("order_id", "region", "order_date", "net_amount")
EXPECTED_TYPES = {
    "order_id": "string", "region": "string", "order_date": "date32",
    "net_amount": "decimal128(12,2)",
}
PUBLIC_ROWS = [
    ["o-101", "East", "2027-04-01", 1250],
    ["o-102", "West", "2027-04-02", None],
    ["o-102", "West", "2027-04-02", None],
    ["o-103", "East", "2027-04-03", 9875],
    ["o-104", "North", "2027-04-04", 0],
]


class ParquetPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    format: Literal["parquet"]
    compression: Literal["zstd", "snappy", "none"]
    write_statistics: bool
    row_group_size: int = Field(ge=64, le=512)
    column_order: list[Literal["order_id", "region", "order_date", "net_amount"]] = Field(
        min_length=4, max_length=4
    )
    types: dict[str, Literal["string", "date32", "decimal128(12,2)"]] = Field(
        min_length=4, max_length=4
    )
    deduplicate: bool
    drop_null_amount: bool

    @model_validator(mode="after")
    def complete_schema(self):
        if set(self.column_order) != set(SOURCE_COLUMNS) or set(self.types) != set(SOURCE_COLUMNS):
            raise ValueError("Parquet plan must map each source column exactly once")
        return self


REFERENCE_PLAN = ParquetPlan(
    format="parquet", compression="zstd", write_statistics=True,
    row_group_size=128, column_order=list(SOURCE_COLUMNS),
    types=EXPECTED_TYPES, deduplicate=False, drop_null_amount=False,
).model_dump()

STARTER_PLAN = ParquetPlan(
    format="parquet", compression="snappy", write_statistics=False,
    row_group_size=64, column_order=list(SOURCE_COLUMNS),
    types=EXPECTED_TYPES, deduplicate=False, drop_null_amount=False,
).model_dump()


class ArtifactCheck(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    schema_ok: bool
    rows_ok: bool
    stats_ok: bool
    size_bytes: int = Field(gt=0, le=524288)
    row_count: int = Field(ge=0, le=1500)


class CandidateOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    evaluator_type: Literal["parquet-artifact-v1"]
    passed: bool
    score: int = Field(ge=0, le=100)
    public_example: ArtifactCheck
    protected_passed: bool
    feedback: str = Field(min_length=1, max_length=500)
    protected_fixture_count: Literal[2]
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent(self):
        check = self.public_example
        score = (20 if check.rows_ok else 0) + (20 if check.schema_ok else 0) + (
            20 if check.stats_ok else 0) + (40 if self.protected_passed else 0)
        if self.score != score or self.passed != (score == 100):
            raise ValueError("Inconsistent Parquet artifact result")
        return self


def generated_rows(seed: str, index: int) -> list[list]:
    """Reproducible synthetic deliveries; seed never enters feedback."""
    if not isinstance(seed, str) or not 1 <= len(seed) <= 128 or index not in (0, 1):
        raise ValueError("Invalid fixture seed")
    rng = Random(f"arena-m060:{seed}:{index}")
    rows = []
    for number in range(384 + index * 73):
        rows.append([
            f"o-{index}-{number}-{rng.randrange(1000000)}",
            rng.choice(["East", "West", "North", "South"]),
            f"2027-04-{rng.randrange(1, 29):02d}",
            None if number % 11 == 0 else rng.randrange(0, 500000),
        ])
    # Duplicate delivery rows and null amounts are intentional integrity traps.
    rows.extend([list(rows[2]), list(rows[37]), list(rows[-1])])
    rng.shuffle(rows)
    return rows


def _decode_check(result: dict) -> ArtifactCheck:
    if not isinstance(result, dict) or result.get("columns") != OUTPUT_COLUMNS:
        raise SandboxUnavailable("Parquet artifact worker returned an invalid result.")
    rows = result.get("rows")
    if not isinstance(rows, list) or len(rows) != 1 or not isinstance(rows[0], list) or len(rows[0]) != 5:
        raise SandboxUnavailable("Parquet artifact worker returned an invalid result.")
    values = rows[0]
    if any(type(value) is not bool for value in values[:3]) or any(type(value) is not int for value in values[3:]):
        raise SandboxUnavailable("Parquet artifact worker returned an invalid result.")
    try:
        return ArtifactCheck.model_validate(dict(zip(OUTPUT_COLUMNS, values)))
    except ValidationError:
        raise SandboxUnavailable("Parquet artifact worker returned an invalid result.") from None


def parse_plan(plan_json: str) -> ParquetPlan:
    """Reject duplicate keys and non-finite JSON before strict schema validation."""
    if not isinstance(plan_json, str) or not 1 <= len(plan_json) <= 20_000:
        raise ValueError("Parquet plan must be 1 to 20,000 characters.")

    def unique_keys(pairs: list[tuple[str, object]]) -> dict:
        value = {}
        for key, item in pairs:
            if key in value:
                raise ValueError("Duplicate Parquet plan key")
            value[key] = item
        return value

    def reject_constant(_value: str):
        raise ValueError("Non-finite Parquet plan value")

    try:
        raw = json.loads(plan_json, object_pairs_hook=unique_keys,
                         parse_constant=reject_constant)
        if not isinstance(raw, dict):
            raise ValueError("Parquet plan must be an object")
        return ParquetPlan.model_validate(raw)
    except (ValidationError, ValueError, TypeError):
        raise ValueError("Parquet plan does not match the versioned contract.") from None


def grade_candidate(plan_json: str, *, seed: str | None, policy: SandboxPolicy) -> dict:
    """Evaluate public and protected artifacts; never grant XP directly.

    The policy must identify the reviewed Parquet worker image, not the SQL
    worker image. Deployment must independently verify its digest/entrypoint.
    """
    if get_settings().app_env.lower() not in {"local", "development", "test"}:
        raise SandboxUnavailable("Arena Parquet execution is disabled in production.")
    plan = parse_plan(plan_json)
    fixture_seed = seed or secrets.token_hex(32)
    if not isinstance(fixture_seed, str) or not 1 <= len(fixture_seed) <= 128:
        raise ValueError("Invalid fixture seed")

    def check(rows):
        return _decode_check(run_sql(policy, {"plan": plan.model_dump(), "rows": rows}))

    public = check(PUBLIC_ROWS)
    hidden = [check(generated_rows(fixture_seed, index)) for index in (0, 1)]
    protected_passed = all(item.rows_ok and item.schema_ok and item.stats_ok for item in hidden)
    score = (20 if public.rows_ok else 0) + (20 if public.schema_ok else 0) + (
        20 if public.stats_ok else 0) + (40 if protected_passed else 0)
    feedback = (
        "Parquet schema, row integrity, compression and statistics passed on public and seeded fixtures."
        if score == 100 else
        "The Parquet artifact failed a schema, row integrity, compression or statistics check. "
        "Preserve source rows and nulls, then inspect file metadata."
    )
    return CandidateOutcome.model_validate({
        "evaluator_type": EVALUATOR_TYPE, "passed": score == 100, "score": score,
        "public_example": public.model_dump(), "protected_passed": protected_passed,
        "feedback": feedback, "protected_fixture_count": 2, "xp_awarded": 0,
    }).model_dump()


def starter_code() -> str:
    """A valid but incomplete plan; never expose the private reference."""
    return json.dumps(STARTER_PLAN, indent=2)
