"""Versioned synthetic challenge data. Reference outcomes remain server-side."""

from copy import deepcopy

from app.arena.easy_missions import EASY_MISSIONS
from app.arena.medium_missions import MEDIUM_MISSIONS
from app.arena.declarative_medium import DECLARATIVE_MISSIONS
from app.arena.query_performance import PERFORMANCE_MISSION
from app.arena.parquet_m060 import PARQUET_MISSION
from app.arena.hard_pipeline import HARD_PIPELINE_MISSIONS
from app.arena.hard_incident_missions import HARD_INCIDENT_MISSIONS
from app.arena.hard_capstone_missions import HARD_CAPSTONE_MISSIONS
from app.arena.hard_sql_missions import HARD_SQL_MISSIONS


MISSIONS = [
    {
        "slug": "customer-retention-sql",
        "version": 1,
        "title": "Find customers who came back",
        "category": "SQL engineering",
        "difficulty": "Junior Engineer",
        "difficulty_rank": 2,
        "estimated_minutes": 20,
        "xp_reward": 120,
        "summary": "Build a reliable repeat-customer view for the growth team.",
        "business_context": "The growth team is measuring whether first-time buyers return. Cancelled orders must not count as purchases.",
        "problem_statement": "For each customer with at least two completed orders, return the order count and total completed spend. Sort by spend from highest to lowest, then customer ID.",
        "requirements": [
            "Count completed orders only.",
            "Exclude customers with fewer than two completed orders.",
            "Return customer_id, order_count, and total_spend in that order.",
            "Sort total_spend descending, then customer_id ascending.",
        ],
        "acceptance_criteria": [
            "Output column names and order match the contract.",
            "All rows match on the published example and a protected second dataset.",
            "The query reads the supplied orders table and uses its source columns.",
        ],
        "resource_constraints": "Read-only SQL; one in-memory DuckDB connection; synthetic data only; 3 second execution limit.",
        "table": "orders",
        "columns": [
            {"name": "order_id", "type": "VARCHAR", "description": "Unique synthetic order identifier."},
            {"name": "customer_id", "type": "VARCHAR", "description": "Synthetic customer key."},
            {"name": "order_date", "type": "DATE", "description": "Business date of the order."},
            {"name": "amount", "type": "DECIMAL", "description": "Order amount in USD."},
            {"name": "status", "type": "VARCHAR", "description": "Order status; only completed orders count."},
        ],
        "rows": [
            ["o-101", "c-01", "2026-10-01", 50.0, "completed"],
            ["o-102", "c-01", "2026-10-15", 70.0, "completed"],
            ["o-103", "c-01", "2026-10-20", 999.0, "cancelled"],
            ["o-201", "c-02", "2026-10-02", 40.0, "completed"],
            ["o-202", "c-02", "2026-10-20", 25.0, "completed"],
            ["o-301", "c-03", "2026-10-05", 95.0, "completed"],
            ["o-401", "c-04", "2026-10-06", 30.0, "completed"],
            ["o-402", "c-04", "2026-10-22", 30.0, "completed"],
        ],
        "expected_columns": ["customer_id", "order_count", "total_spend"],
        "expected_rows": [["c-01", 2, 120.0], ["c-02", 2, 65.0], ["c-04", 2, 60.0]],
        "required_columns": ["customer_id", "amount", "status"],
        "hint_levels": [
            "Think about which rows qualify as revenue before you aggregate.",
            "Filter the source rows first, then group by customer.",
            "Use COUNT and SUM with a HAVING clause for the repeat-order threshold.",
            "Round total_spend to two decimal places and explicitly order both sort keys.",
            "After completion, compare a WHERE status = 'completed' grouped query with HAVING COUNT(*) >= 2.",
        ],
    },
    {
        "slug": "payment-duplicate-audit",
        "version": 1,
        "title": "Audit repeated payment references",
        "category": "Data quality",
        "difficulty": "Junior Engineer",
        "difficulty_rank": 2,
        "estimated_minutes": 15,
        "xp_reward": 100,
        "summary": "Surface payment references that were ingested more than once.",
        "business_context": "Finance has noticed duplicate ledger postings after a source retry. They need a compact exception list before reconciliation.",
        "problem_statement": "Return each payment reference that appears more than once and how many rows it has. Do not hide valid distinct references.",
        "requirements": [
            "Group by payment_ref and count source rows.",
            "Return payment_ref and row_count in that order.",
            "Only include references with more than one row.",
            "Sort by payment_ref ascending.",
        ],
        "acceptance_criteria": [
            "Output matches the public and protected datasets.",
            "Output schema is payment_ref, row_count.",
            "The supplied payments table and source columns are used.",
        ],
        "resource_constraints": "Read-only SQL; one in-memory DuckDB connection; synthetic data only; 3 second execution limit.",
        "table": "payments",
        "columns": [
            {"name": "payment_id", "type": "VARCHAR", "description": "Synthetic source-row identifier."},
            {"name": "payment_ref", "type": "VARCHAR", "description": "Idempotency reference sent by the payment provider."},
            {"name": "amount", "type": "DECIMAL", "description": "Amount recorded by the source."},
            {"name": "ingested_at", "type": "TIMESTAMP", "description": "Synthetic ingestion time."},
        ],
        "rows": [
            ["p-01", "ref-a", 20.0, "2026-10-01 10:00:00"],
            ["p-02", "ref-b", 14.0, "2026-10-01 10:05:00"],
            ["p-03", "ref-a", 20.0, "2026-10-01 10:06:00"],
            ["p-04", "ref-c", 8.5, "2026-10-01 10:08:00"],
            ["p-05", "ref-b", 14.0, "2026-10-01 10:10:00"],
            ["p-06", "ref-b", 14.0, "2026-10-01 10:12:00"],
        ],
        "expected_columns": ["payment_ref", "row_count"],
        "expected_rows": [["ref-a", 2], ["ref-b", 3]],
        "required_columns": ["payment_ref"],
        "hint_levels": [
            "You need one row per payment reference, not one row per payment ID.",
            "Aggregate the source by the provider's reference.",
            "COUNT(*) and HAVING COUNT(*) > 1 form the core of this exception query.",
            "Order the grouped result by payment_ref ascending.",
            "The completed solution groups payments by payment_ref and keeps groups whose row count exceeds one.",
        ],
    },
]

MISSIONS.extend(EASY_MISSIONS)
MISSIONS.extend(MEDIUM_MISSIONS)
MISSIONS.extend(DECLARATIVE_MISSIONS)
MISSIONS.append(PERFORMANCE_MISSION)
MISSIONS.append(PARQUET_MISSION)
MISSIONS.extend(HARD_PIPELINE_MISSIONS)
MISSIONS.extend(HARD_INCIDENT_MISSIONS)
MISSIONS.extend(HARD_CAPSTONE_MISSIONS)
MISSIONS.extend({**mission, "evaluator_type": "isolated-sql-v1"} for mission in HARD_SQL_MISSIONS)

COMING_SOON = [
    {"slug": "incremental-etl-recovery", "title": "Recover an incremental load", "category": "Pipeline engineering", "difficulty": "Data Engineer"},
    {"slug": "medallion-quality-gates", "title": "Add quality gates to a medallion flow", "category": "Lakehouse engineering", "difficulty": "Senior Engineer"},
    {"slug": "late-arriving-events", "title": "Reconcile late arriving events", "category": "Production operations", "difficulty": "Senior Engineer"},
]


def public_mission(mission: dict) -> dict:
    """Return user-facing content without hidden fixtures or grading data."""
    allowed = {"slug", "version", "title", "category", "difficulty", "difficulty_rank",
               "estimated_minutes", "xp_reward", "summary", "business_context",
               "problem_statement", "requirements", "acceptance_criteria",
               "resource_constraints", "table", "columns", "rows", "tables", "starter_code", "xp_policy", "evaluator_type",
               "public_cases", "output_ordered", "numeric_tolerance"}
    result = {key: deepcopy(value) for key, value in mission.items() if key in allowed}
    if "public_cases" in result:
        result["public_cases"] = [{key: deepcopy(value) for key, value in case.items()
                                   if key in {"rows", "expected_rows"}}
                                  for case in result["public_cases"] if isinstance(case, dict)]
    return result


def get_mission(slug: str) -> dict | None:
    return next((mission for mission in MISSIONS if mission["slug"] == slug), None)
