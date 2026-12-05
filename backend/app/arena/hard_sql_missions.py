"""Unpublished Hard SQL mission candidates with reproducible private fixtures.

These definitions prove only their declared result-set contracts. They do not
grant production execution or claim to evaluate side effects in a real pipeline.
"""

from __future__ import annotations

from copy import deepcopy
from random import Random

from app.arena.medium_missions import reference_result


GENERATOR_VERSION = "hard-sql-v1"


def _table(name: str, schema: str, rows: list[list]) -> dict:
    columns = []
    for declaration in schema.split(","):
        field, kind = declaration.strip().split(":")
        columns.append({"name": field, "type": kind,
                        "description": f"Synthetic {field.replace('_', ' ')}."})
    return {"table": name, "columns": columns, "rows": rows}


def _mission(slug: str, title: str, context: str, task: str,
             tables: list[dict], reference_sql: str,
             hints: tuple[str, str, str], *, minutes: int = 65) -> dict:
    columns, rows = reference_result(tables, reference_sql)
    first = tables[0]
    return {
        "slug": slug, "version": 1, "title": title,
        "category": "Data engineering", "difficulty": "Data Engineer",
        "difficulty_rank": 4, "estimated_minutes": minutes, "xp_reward": 300,
        "summary": task, "business_context": context, "problem_statement": task,
        "requirements": [task, f"Return {', '.join(columns)} in that order.",
                         "Preserve the documented ordering and boundary rules."],
        "acceptance_criteria": ["Match the public example and both seeded protected cases.",
                                "Return exact output columns and ordered rows.",
                                "Use only the supplied synthetic source tables."],
        "resource_constraints": "Read-only DuckDB SQL over bounded synthetic relations; no file or network access.",
        "table": first["table"], "columns": first["columns"], "rows": first["rows"],
        "tables": tables, "expected_columns": columns, "expected_rows": rows,
        "required_columns": [], "reference_sql": reference_sql,
        "starter_code": f"-- {task}\nSELECT * FROM {first['table']} LIMIT 5;",
        "hint_levels": [
            *hints,
            f"Check the exact output columns: {', '.join(columns)}.",
            "Compare the public result with the rules, then submit against seeded private data.",
        ],
        "feedback_guidance": {
            "output_contract": "Check the required output names, types, and order.",
            "public_example": "Trace each public row through the stated business rules.",
            "protected_cases": "Recheck ties, missing matches, and time boundaries on unseen rows.",
        },
        "generator_version": GENERATOR_VERSION, "evaluator_type": "sql-result-v2",
    }


HARD_SQL_MISSIONS = [
    _mission(
        "arena-h072", "Slowly Changing Dimension Type 2",
        "A retail customer dimension receives late corrections for effective-dated city changes. Analytics must preserve the historical city visible at any event time.",
        "Deduplicate changes at the same customer and effective time by latest ingestion time, then highest change ID. Return non-overlapping half-open city intervals and identify the current interval, ordered by customer and start time.",
        [_table("customer_changes", "change_id:VARCHAR,customer_id:VARCHAR,city:VARCHAR,effective_at:TIMESTAMP,ingested_at:TIMESTAMP", [
            ["a1", "c1", "Pune", "2026-01-01 00:00:00", "2026-01-01 01:00:00"],
            ["a2", "c1", "Mumbai", "2026-03-01 00:00:00", "2026-03-01 01:00:00"],
            ["a3", "c1", "Delhi", "2026-03-01 00:00:00", "2026-03-02 01:00:00"],
            ["a4", "c1", "Goa", "2026-06-01 00:00:00", "2026-06-01 01:00:00"],
            ["b1", "c2", "Kochi", "2026-02-01 00:00:00", "2026-02-01 01:00:00"],
        ])],
        """WITH ranked AS (
          SELECT *, row_number() OVER (PARTITION BY customer_id,effective_at
            ORDER BY ingested_at DESC,change_id DESC) AS rn FROM customer_changes
        ), intervals AS (
          SELECT customer_id,city,effective_at AS valid_from,
            lead(effective_at) OVER (PARTITION BY customer_id ORDER BY effective_at) AS valid_to
          FROM ranked WHERE rn=1
        ) SELECT customer_id,city,valid_from,valid_to,valid_to IS NULL AS is_current
          FROM intervals ORDER BY customer_id,valid_from""",
        ("A source correction can share an effective timestamp with an older value.",
         "Rank corrections before computing validity intervals.",
         "LEAD supplies the exclusive end of each half-open interval; a null end is current."),
    ),
    _mission(
        "arena-h073", "Change Data Capture Engine",
        "A billing service exports insert, update, and delete events. Recovery must derive the latest visible account state after retries and re-creation.",
        "Choose each entity's final event by event timestamp then event ID; omit entities whose final operation is delete. Return entity ID, status, balance, and last event time ordered by entity ID.",
        [_table("cdc_events", "event_id:VARCHAR,entity_id:VARCHAR,event_at:TIMESTAMP,operation:VARCHAR,status:VARCHAR,balance:DECIMAL", [
            ["a1", "acct1", "2026-10-01 09:00:00", "insert", "open", 100],
            ["a2", "acct1", "2026-10-01 10:00:00", "update", "active", 120],
            ["b1", "acct2", "2026-10-01 09:00:00", "insert", "open", 50],
            ["b2", "acct2", "2026-10-01 11:00:00", "delete", None, None],
            ["c1", "acct3", "2026-10-01 08:00:00", "insert", "open", 20],
            ["c2", "acct3", "2026-10-01 08:00:00", "update", "active", 25],
            ["d1", "acct4", "2026-10-01 08:00:00", "insert", "open", 10],
            ["d2", "acct4", "2026-10-01 09:00:00", "delete", None, None],
            ["d3", "acct4", "2026-10-01 10:00:00", "insert", "reopened", 15],
        ])],
        """WITH latest AS (
          SELECT *,row_number() OVER (PARTITION BY entity_id ORDER BY event_at DESC,event_id DESC) AS rn
          FROM cdc_events
        ) SELECT entity_id,status,balance,event_at AS last_event_at FROM latest
          WHERE rn=1 AND operation<>'delete' ORDER BY entity_id""",
        ("Order all events within each entity, including delete events.",
         "Use event ID to break identical timestamp ties deterministically.",
         "Filter deleted entities only after selecting the final event, so a later insert can re-create one."),
    ),
    _mission(
        "arena-h074", "Payment System Reconciliation",
        "Finance must close a synthetic payment ledger across orders, settlements, refunds, chargebacks, and processor fees without multiplying amounts through joins.",
        "For every completed order, return gross amount, captured amount, refund amount, chargeback amount, fee amount, net cash, and capture status. Net cash is captures minus refunds, chargebacks, and fees. Capture status compares captures with gross: unpaid, partial, matched, or overpaid. Sort by order ID.",
        [
            _table("orders", "order_id:VARCHAR,gross_amount:DECIMAL,status:VARCHAR", [
                ["o1", 100, "completed"], ["o2", 80, "completed"], ["o3", 50, "completed"],
                ["o4", 40, "completed"], ["o5", 20, "cancelled"],
            ]),
            _table("settlements", "settlement_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["s1", "o1", 60, "settled"], ["s2", "o1", 40, "settled"],
                ["s3", "o2", 50, "settled"], ["s4", "o3", 60, "settled"],
                ["s5", "o4", 40, "failed"],
            ]),
            _table("refunds", "refund_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["r1", "o1", 15, "paid"], ["r2", "o1", 5, "pending"],
                ["r3", "o3", 10, "paid"],
            ]),
            _table("chargebacks", "chargeback_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["c1", "o1", 10, "lost"], ["c2", "o2", 20, "won"],
            ]),
            _table("processor_fees", "fee_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL", [
                ["f1", "o1", 2], ["f2", "o1", 1], ["f3", "o2", 1], ["f4", "o3", 2],
            ]),
        ],
        """WITH s AS (SELECT order_id,sum(amount) AS amount FROM settlements WHERE state='settled' GROUP BY order_id),
          r AS (SELECT order_id,sum(amount) AS amount FROM refunds WHERE state='paid' GROUP BY order_id),
          c AS (SELECT order_id,sum(amount) AS amount FROM chargebacks WHERE state='lost' GROUP BY order_id),
          f AS (SELECT order_id,sum(amount) AS amount FROM processor_fees GROUP BY order_id)
          SELECT o.order_id,o.gross_amount,coalesce(s.amount,0) AS captured_amount,
            coalesce(r.amount,0) AS refund_amount,coalesce(c.amount,0) AS chargeback_amount,
            coalesce(f.amount,0) AS fee_amount,
            coalesce(s.amount,0)-coalesce(r.amount,0)-coalesce(c.amount,0)-coalesce(f.amount,0) AS net_cash,
            CASE WHEN s.amount IS NULL THEN 'unpaid' WHEN s.amount<o.gross_amount THEN 'partial'
              WHEN s.amount>o.gross_amount THEN 'overpaid' ELSE 'matched' END AS capture_status
          FROM orders o LEFT JOIN s USING(order_id) LEFT JOIN r USING(order_id)
            LEFT JOIN c USING(order_id) LEFT JOIN f USING(order_id)
          WHERE o.status='completed' ORDER BY o.order_id""",
        ("Aggregate each one-to-many ledger separately by order ID.",
         "Only settled captures, paid refunds, and lost chargebacks affect the result.",
         "Coalesce absent ledger totals to zero before computing net cash; compare captures to gross for status."),
        minutes=75,
    ),
    _mission(
        "arena-h085", "Temporal Join Engineering",
        "An order fact must retain the customer region that was valid when the order occurred, even after the customer later moves.",
        "Left join each order to its customer history using valid_from inclusive and valid_to exclusive; report unknown for an unmatched interval. Return fact ID, customer ID, region at event, and amount ordered by fact ID.",
        [
            _table("order_facts", "fact_id:VARCHAR,customer_id:VARCHAR,event_at:TIMESTAMP,amount:DECIMAL", [
                ["f1", "c1", "2026-01-31 23:59:59", 10],
                ["f2", "c1", "2026-02-01 00:00:00", 20],
                ["f3", "c2", "2026-03-01 00:00:00", 15],
                ["f4", "c3", "2026-03-01 00:00:00", 8],
                ["f5", "c1", "2025-12-01 00:00:00", 4],
            ]),
            _table("customer_region_history", "customer_id:VARCHAR,region:VARCHAR,valid_from:TIMESTAMP,valid_to:TIMESTAMP", [
                ["c1", "west", "2026-01-01 00:00:00", "2026-02-01 00:00:00"],
                ["c1", "north", "2026-02-01 00:00:00", None],
                ["c2", "south", "2026-02-01 00:00:00", "2026-03-01 00:00:00"],
                ["c2", "east", "2026-03-01 00:00:00", None],
            ]),
        ],
        """SELECT f.fact_id,f.customer_id,coalesce(h.region,'unknown') AS region_at_event,f.amount
          FROM order_facts f LEFT JOIN customer_region_history h
            ON f.customer_id=h.customer_id AND f.event_at>=h.valid_from
              AND (h.valid_to IS NULL OR f.event_at<h.valid_to)
          ORDER BY f.fact_id""",
        ("Join on both customer and the fact's event timestamp.",
         "An interval's start is inclusive; its end is exclusive.",
         "Retain unmatched facts with a left join and label their region unknown."),
    ),
    _mission(
        "arena-h086", "Point-in-Time ML Feature Store",
        "A fraud model training set needs account behavior known at prediction time. Late-arriving transactions must never leak into earlier samples.",
        "For every training sample, count and sum positive transactions in the preceding 24 hours: occurred_at strictly before as_of_at and at or after as_of_at minus 24 hours, with available_at no later than as_of_at. Return sample ID, transaction count, and total amount ordered by sample ID.",
        [
            _table("training_samples", "sample_id:VARCHAR,account_id:VARCHAR,as_of_at:TIMESTAMP", [
                ["s1", "a1", "2026-10-02 12:00:00"],
                ["s2", "a1", "2026-10-03 12:00:00"],
                ["s3", "a2", "2026-10-02 12:00:00"],
                ["s4", "a3", "2026-10-02 12:00:00"],
            ]),
            _table("account_transactions", "transaction_id:VARCHAR,account_id:VARCHAR,occurred_at:TIMESTAMP,available_at:TIMESTAMP,amount:DECIMAL", [
                ["t1", "a1", "2026-10-01 12:00:00", "2026-10-01 12:01:00", 10],
                ["t2", "a1", "2026-10-02 11:00:00", "2026-10-02 11:01:00", 20],
                ["t3", "a1", "2026-10-02 10:00:00", "2026-10-02 13:00:00", 30],
                ["t4", "a1", "2026-10-02 12:00:00", "2026-10-02 12:00:00", 40],
                ["t5", "a1", "2026-10-03 11:00:00", "2026-10-03 11:00:00", 5],
                ["t6", "a2", "2026-10-01 11:59:59", "2026-10-01 12:00:00", 99],
                ["t7", "a2", "2026-10-02 11:00:00", "2026-10-02 11:30:00", -7],
            ]),
        ],
        """SELECT s.sample_id,count(t.transaction_id) AS transaction_count,
            coalesce(sum(t.amount),0) AS total_amount
          FROM training_samples s LEFT JOIN account_transactions t
            ON s.account_id=t.account_id AND t.amount>0
              AND t.occurred_at>=s.as_of_at-INTERVAL 24 HOUR
              AND t.occurred_at<s.as_of_at AND t.available_at<=s.as_of_at
          GROUP BY s.sample_id ORDER BY s.sample_id""",
        ("Anchor every feature to its own sample's prediction timestamp.",
         "Check both occurrence and availability times to avoid delayed-data leakage.",
         "A left join preserves samples with no eligible transactions; count the transaction ID."),
        minutes=75,
    ),
]


def generate_hard_rows(slug: str, seed: str) -> dict[str, list[list]]:
    """Build private rows from a versioned seed without exposing reference data."""
    mission = next((item for item in HARD_SQL_MISSIONS if item["slug"] == slug), None)
    if mission is None:
        raise ValueError("Unknown Hard SQL mission")
    rng = Random(f"{GENERATOR_VERSION}:{slug}:{seed}")
    sources = deepcopy(mission["tables"])
    aliases: dict[tuple[str, str], str] = {}
    for source in sources:
        for row in source["rows"]:
            for index, column in enumerate(source["columns"]):
                value = row[index]
                name = column["name"]
                if value is None:
                    continue
                if name.endswith("_id") and isinstance(value, str):
                    key = (name, value)
                    if key not in aliases:
                        aliases[key] = f"{value}-x{rng.getrandbits(28):07x}"
                    row[index] = aliases[key]
                elif column["type"] == "DECIMAL" and isinstance(value, (int, float)) and value > 0:
                    row[index] = round(value * rng.choice((0.8, 1.2, 1.5)), 2)
        rng.shuffle(source["rows"])

    suffix = f"{rng.getrandbits(32):08x}"
    if slug == "arena-h072":
        sources[0]["rows"].extend([
            [f"z1-{suffix}", f"seed-{suffix}", "Jaipur", "2026-01-01 00:00:00", "2026-01-01 01:00:00"],
            [f"z2-{suffix}", f"seed-{suffix}", "Surat", "2026-04-01 00:00:00", "2026-04-01 01:00:00"],
            [f"z3-{suffix}", f"seed-{suffix}", "Bhopal", "2026-04-01 00:00:00", "2026-04-02 01:00:00"],
        ])
    elif slug == "arena-h073":
        sources[0]["rows"].extend([
            [f"z1-{suffix}", f"seed-{suffix}", "2026-10-01 08:00:00", "insert", "open", 25],
            [f"z2-{suffix}", f"seed-{suffix}", "2026-10-01 09:00:00", "delete", None, None],
            [f"z3-{suffix}", f"seed-{suffix}", "2026-10-01 10:00:00", "insert", "reopened", 35],
        ])
    elif slug == "arena-h074":
        order = f"seed-{suffix}"
        sources[0]["rows"].append([order, 100 + rng.randrange(1, 50), "completed"])
        sources[1]["rows"].extend([[f"s1-{suffix}", order, 60, "settled"],
                                     [f"s2-{suffix}", order, 25, "settled"]])
        sources[2]["rows"].append([f"r-{suffix}", order, 10, "paid"])
        sources[3]["rows"].append([f"c-{suffix}", order, 5, "lost"])
        sources[4]["rows"].append([f"f-{suffix}", order, 2,])
    elif slug == "arena-h085":
        customer = f"seed-{suffix}"
        sources[0]["rows"].extend([
            [f"f1-{suffix}", customer, "2026-02-01 00:00:00", 17],
            [f"f2-{suffix}", customer, "2026-01-31 23:59:59", 19],
        ])
        sources[1]["rows"].extend([
            [customer, "central", "2026-01-01 00:00:00", "2026-02-01 00:00:00"],
            [customer, "coastal", "2026-02-01 00:00:00", None],
        ])
    elif slug == "arena-h086":
        account = f"seed-{suffix}"
        sources[0]["rows"].append([f"sample-{suffix}", account, "2026-10-02 12:00:00"])
        sources[1]["rows"].extend([
            [f"t1-{suffix}", account, "2026-10-01 12:00:00", "2026-10-01 12:01:00", 13],
            [f"t2-{suffix}", account, "2026-10-02 11:59:59", "2026-10-02 13:00:00", 29],
        ])
    return {source["table"]: source["rows"] for source in sources}
