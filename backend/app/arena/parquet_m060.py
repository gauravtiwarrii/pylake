"""Published development m060 teaching definition.

The reference plan and fixture generator are server-only grading inputs.
Production execution remains disabled pending its separate security review.
"""

from __future__ import annotations

from copy import deepcopy

from app.arena.parquet_artifact import (
    EVALUATOR_TYPE, EXPECTED_TYPES, PUBLIC_ROWS, REFERENCE_PLAN,
    generated_rows, starter_code,
)


PARQUET_MISSION = {
    "slug": "arena-m060",
    "version": 1,
    "title": "Parquet Storage Optimization",
    "category": "Lakehouse engineering",
    "difficulty": "Data Engineer",
    "difficulty_rank": 3,
    "estimated_minutes": 35,
    "xp_reward": 180,
    "xp_policy": "180 XP for one verified passing mission version; no reward for public runs or failed submissions.",
    "summary": "Write a compact Parquet delivery without losing duplicate or nullable orders.",
    "business_context": (
        "A retail lakehouse receives order exports from regional partners. The finance "
        "reconciliation job must retain duplicate delivery records and null amounts "
        "exactly as received. Analysts also need column statistics for selective "
        "date and amount scans, while storage has a tight per-file budget."
    ),
    "problem_statement": (
        "Submit a JSON write plan for the supplied synthetic orders. Preserve every "
        "source row and value, including duplicate order IDs and null net amounts. "
        "Write order_id and region as strings, order_date as date32, and "
        "net_amount as decimal128(12,2) from source cents. Keep the listed column "
        "order, use ZSTD compression, include date and amount min/max statistics, "
        "and keep row groups within 64–512 rows."
    ),
    "requirements": [
        "Produce a real Parquet artifact with the exact four-column schema and order.",
        "Preserve duplicate records and null net amounts; never coerce cents into whole currency units.",
        "Use ZSTD compression and write min/max statistics for order_date and net_amount.",
        "Keep the artifact below 512 KiB and every row group between 1 and 512 rows.",
        "Return the JSON write plan only; no file paths, code execution, or external data sources.",
    ],
    "acceptance_criteria": [
        "The public artifact reopens with the required Arrow schema and all source rows.",
        "Two reproducible seeded deliveries with different order IDs and nulls also pass.",
        "The reopened Parquet metadata confirms compression, statistics, size, and row-group bounds.",
    ],
    "resource_constraints": (
        "Declarative JSON only. The dedicated, network-isolated artifact worker "
        "enforces input, output, CPU, memory, storage, process, and time limits."
    ),
    "table": "partner_orders",
    "columns": [
        {"name": "order_id", "type": "VARCHAR", "description": "Partner order identifier; duplicates are meaningful deliveries."},
        {"name": "region", "type": "VARCHAR", "description": "Synthetic fulfillment region."},
        {"name": "order_date", "type": "DATE", "description": "Business date, supplied as ISO text."},
        {"name": "net_amount", "type": "INTEGER", "description": "Nullable net amount in cents."},
    ],
    "rows": deepcopy(PUBLIC_ROWS),
    "starter_code": starter_code(),
    "hint_levels": [
        "Separate row preservation from storage metadata. A valid plan can still lose financial evidence.",
        "Keep deduplicate and drop_null_amount disabled; inspect duplicate IDs and null amounts in the sample.",
        "Match each output column to its Arrow type, and keep the schema in source order.",
        "Review compression and write_statistics in the Parquet metadata, not just the row values.",
        "Use ZSTD, enable statistics, retain all rows, and choose a bounded row-group size.",
    ],
    "feedback_guidance": {
        "schema": "Check output field order and Arrow types; net_amount is decimal currency, not integer cents.",
        "rows": "Keep duplicate deliveries and null amounts; compare the reopened artifact with the source multiset.",
        "statistics": "Inspect ZSTD compression and min/max statistics for date and amount columns.",
    },
    "reference_plan": deepcopy(REFERENCE_PLAN),
    "expected_types": deepcopy(EXPECTED_TYPES),
    "generator_version": "parquet-m060-v1",
    "evaluator_type": EVALUATOR_TYPE,
}


def private_fixture(seed: str, index: int) -> list[list]:
    return generated_rows(seed, index)
