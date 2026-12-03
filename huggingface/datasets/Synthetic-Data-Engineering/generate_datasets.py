#!/usr/bin/env python3
"""Generate deterministic, synthetic PyLake data and benchmark files."""

from __future__ import annotations

import argparse
import csv
import io
import json
import random
from datetime import date, timedelta
from pathlib import Path
from typing import Any


SEED = 20261203
DATASETS = (
    "Synthetic-Data-Engineering",
    "Engineering-Arena-Benchmark",
    "Data-Quality-Benchmark",
    "SQL-Challenges",
)

DEMO_ORDERS_CSV = """order_id,region,quantity,unit_price,source
1001,North,4,12.5,web
1002,South,2,18.0,store
1003,North,3,7.25,web
1004,West,,9.5,store
1005,East,6,5.0,web
1006,South,1,44.0,web
1007,East,2,13.75,store
1008,North,5,8.0,web
1009,West,3,22.0,store
1010,South,4,6.5,web
1011,East,2,15.0,web
1012,North,1,32.0,store
1013,West,7,4.0,web
1014,South,3,11.0,store
1015,East,4,9.25,web
1016,North,2,18.5,store
1017,West,1,56.0,web
1018,South,5,7.0,web
1019,East,3,12.0,store
1020,North,4,6.75,web
1020,North,4,6.75,web
"""

ARENA_CHALLENGES = [
    {
        "id": "sql-revenue",
        "track": "SQL debugging",
        "difficulty": "foundation",
        "prompt": "Calculate North's revenue as quantity multiplied by unit_price.",
        "starter_sql": "SELECT region, SUM(quantity * unit_price) AS revenue WHERE region = 'North' GROUP BY region",
        "solution_sql": "SELECT region, SUM(quantity * unit_price) AS revenue FROM orders WHERE region = 'North' GROUP BY region",
        "expected": [{"region": "North", "revenue": 234.75}],
    },
    {
        "id": "data-cleaning",
        "track": "Data cleaning",
        "difficulty": "foundation",
        "prompt": "A supplier quantity is null. Preserve evidence and flag it for review; do not silently impute.",
        "solution": "Preserve null, quarantine or flag for review, retain source provenance.",
    },
    {
        "id": "schema-contract",
        "track": "Schema validation",
        "difficulty": "foundation",
        "prompt": "The declared integer quantity field contains the string 'unknown'.",
        "solution": "Record a contract violation and quarantine or reject the affected batch.",
    },
    {
        "id": "pipeline-failure",
        "track": "Pipeline diagnosis",
        "difficulty": "intermediate",
        "prompt": "The source renamed a required field, so the Silver transform fails.",
        "solution": "Compare the observed schema to the contract and require an approved mapping or fail closed.",
    },
    {
        "id": "quality-investigation",
        "track": "Data quality",
        "difficulty": "intermediate",
        "prompt": "The delivered row count exceeds distinct order IDs by one.",
        "solution": "Investigate the data grain and source semantics before applying a documented deduplication rule.",
    },
    {
        "id": "lakehouse-layers",
        "track": "Lakehouse transformation",
        "difficulty": "intermediate",
        "prompt": "Identify the layer that retains original source bytes before standardization.",
        "solution": "Bronze preserves the source receipt; derived Silver and Gold outputs are versioned separately.",
    },
    {
        "id": "etl-recovery",
        "track": "ETL troubleshooting",
        "difficulty": "advanced",
        "prompt": "An ETL run fails after writing two staging partitions.",
        "solution": "Keep the last known-good output published, mark the run failed, reconcile staging, then retry idempotently.",
    },
    {
        "id": "data-model-grain",
        "track": "Data modeling",
        "difficulty": "advanced",
        "prompt": "A fact table has one row per order line, but order_id repeats.",
        "solution": "Use a key matching line grain, such as a guaranteed (order_id, line_number) composite.",
    },
]

SQL_CHALLENGES = [
    {
        "id": "repair-revenue",
        "difficulty": "foundation",
        "prompt": "Repair the missing FROM clause and calculate North revenue.",
        "starter_sql": "SELECT region, SUM(quantity * unit_price) AS revenue WHERE region = 'North' GROUP BY region",
        "solution_sql": "SELECT region, SUM(quantity * unit_price) AS revenue FROM orders WHERE region = 'North' GROUP BY region",
        "expected": [{"region": "North", "revenue": 234.75}],
    },
    {
        "id": "count-delivery",
        "difficulty": "foundation",
        "prompt": "Count physical delivered rows without confusing them with unique orders.",
        "solution_sql": "SELECT COUNT(*) AS delivered_rows, COUNT(DISTINCT order_id) AS unique_orders FROM orders",
        "expected": [{"delivered_rows": 21, "unique_orders": 20}],
    },
    {
        "id": "find-null-quantity",
        "difficulty": "foundation",
        "prompt": "Count rows whose quantity is missing without converting null to zero.",
        "solution_sql": "SELECT COUNT(*) AS missing_quantity FROM orders WHERE quantity IS NULL",
        "expected": [{"missing_quantity": 1}],
    },
    {
        "id": "highest-revenue-region",
        "difficulty": "intermediate",
        "prompt": "Find the region with the highest revenue, excluding null quantities.",
        "solution_sql": "SELECT region, ROUND(SUM(quantity * unit_price), 2) AS revenue FROM orders WHERE quantity IS NOT NULL GROUP BY region ORDER BY revenue DESC LIMIT 1",
        "expected": [{"region": "North", "revenue": 234.75}],
    },
    {
        "id": "revenue-by-channel",
        "difficulty": "intermediate",
        "prompt": "Compare total revenue by source channel.",
        "solution_sql": "SELECT source, ROUND(SUM(quantity * unit_price), 2) AS revenue FROM orders GROUP BY source ORDER BY revenue DESC",
        "expected": [{"source": "web", "revenue": 451.75}, {"source": "store", "revenue": 267.5}],
    },
    {
        "id": "find-repeated-order",
        "difficulty": "intermediate",
        "prompt": "Return order identifiers appearing on multiple delivered rows.",
        "solution_sql": "SELECT order_id, COUNT(*) AS records FROM orders GROUP BY order_id HAVING COUNT(*) > 1",
        "expected": [{"order_id": 1020, "records": 2}],
    },
    {
        "id": "average-unit-price",
        "difficulty": "advanced",
        "prompt": "Calculate the average unit price to two decimal places.",
        "solution_sql": "SELECT ROUND(AVG(unit_price), 2) AS avg_unit_price FROM orders",
        "expected": [{"avg_unit_price": 15.46}],
    },
    {
        "id": "units-by-region",
        "difficulty": "advanced",
        "prompt": "Sum measured units by region in alphabetical region order.",
        "solution_sql": "SELECT region, SUM(quantity) AS units FROM orders GROUP BY region ORDER BY region",
        "expected": [
            {"region": "East", "units": 17},
            {"region": "North", "units": 23},
            {"region": "South", "units": 15},
            {"region": "West", "units": 11},
        ],
    },
]


def write_csv(path: Path, fields: list[str], rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for row in rows:
            handle.write(json.dumps(row, sort_keys=True, ensure_ascii=False) + "\n")


def write_demo_fixture(path: Path) -> int:
    rows = list(csv.DictReader(io.StringIO(DEMO_ORDERS_CSV)))
    write_csv(path, list(rows[0]), rows)
    return len(rows)


def make_orders(rng: random.Random, count: int = 120) -> list[dict[str, Any]]:
    regions = ["North", "South", "East", "West"]
    channels = ["web", "store", "marketplace"]
    methods = ["card", "invoice", "wallet"]
    start = date(2026, 1, 1)
    rows = []
    for index in range(count):
        rows.append({
            "order_id": f"ORD-{1000 + index}",
            "customer_id": f"C-{rng.randrange(100, 160):04d}",
            "product_id": f"SKU-{rng.randrange(10, 40):03d}",
            "region": regions[rng.randrange(len(regions))],
            "quantity": rng.randrange(1, 9),
            "unit_price": f"{rng.randrange(5, 151) + rng.randrange(0, 100) / 100:.2f}",
            "event_date": (start + timedelta(days=rng.randrange(0, 120))).isoformat(),
            "channel": channels[rng.randrange(len(channels))],
            "payment_method": methods[rng.randrange(len(methods))],
        })
    return rows


def build_synthetic(root: Path) -> dict[str, int]:
    rng = random.Random(SEED)
    data = root / "Synthetic-Data-Engineering" / "data"
    orders = make_orders(rng, 120)
    retail = [
        {
            "sale_id": f"SALE-{i + 1:05d}",
            "store_id": f"STORE-{rng.randrange(1, 9):02d}",
            "region": row["region"],
            "product_id": row["product_id"],
            "units": row["quantity"],
            "unit_price": row["unit_price"],
            "sale_date": row["event_date"],
        }
        for i, row in enumerate(orders[:60])
    ]
    financial = [
        {
            "transaction_id": f"TX-{i + 1:06d}",
            "account_id": f"ACCT-{rng.randrange(1000, 1100)}",
            "transaction_type": ["debit", "credit", "refund"][rng.randrange(3)],
            "amount": f"{rng.randrange(100, 200000) / 100:.2f}",
            "currency": "USD",
            "status": ["settled", "pending", "reversed"][rng.randrange(3)],
            "event_date": row["event_date"],
        }
        for i, row in enumerate(orders[:75])
    ]
    iot_start = date(2026, 4, 1)
    iot = [
        {
            "reading_id": f"READ-{i + 1:06d}",
            "device_id": f"DEV-{rng.randrange(1, 21):03d}",
            "site_id": f"SITE-{rng.randrange(1, 6):02d}",
            "event_time": (iot_start + timedelta(minutes=15 * i)).isoformat() + "T00:00:00Z",
            "temperature_c": f"{rng.randrange(150, 351) / 10:.1f}",
            "humidity_pct": f"{rng.randrange(250, 851) / 10:.1f}",
            "battery_pct": rng.randrange(10, 101),
        }
        for i in range(200)
    ]
    logs = [
        {
            "event_id": f"EVT-{i + 1:05d}",
            "event_time": (iot_start + timedelta(minutes=7 * i)).isoformat() + "T00:00:00Z",
            "service": ["ingest", "catalog", "worker", "query"][rng.randrange(4)],
            "level": ["INFO", "INFO", "WARN", "ERROR"][rng.randrange(4)],
            "event_code": ["JOB_ACCEPTED", "ROW_COUNT_CHECK", "SCHEMA_DRIFT", "RETRY"][rng.randrange(4)],
            "duration_ms": rng.randrange(2, 12001),
        }
        for i in range(80)
    ]
    shipments = [
        {
            "shipment_id": f"SHP-{i + 1:05d}",
            "supplier_id": f"SUP-{rng.randrange(1, 26):03d}",
            "origin": ["North Hub", "Coastal Hub", "Central Hub"][rng.randrange(3)],
            "destination_region": row["region"],
            "status": ["planned", "in_transit", "delivered", "delayed"][rng.randrange(4)],
            "units": row["quantity"],
            "expected_date": row["event_date"],
        }
        for i, row in enumerate(orders[:50])
    ]
    corrupted = [dict(row) for row in orders[:30]]
    corrupted[2]["quantity"] = ""
    corrupted[7]["unit_price"] = "not-a-number"
    corrupted[12]["region"] = ""
    corrupted[18]["quantity"] = -4
    corrupted.append(dict(corrupted[5]))
    drift_old = [{"order_id": row["order_id"], "quantity": row["quantity"], "order_total": row["unit_price"]} for row in orders[:10]]
    drift_new = [{"order_id": row["order_id"], "quantity": str(row["quantity"]), "total_amount": row["unit_price"]} for row in orders[10:20]]

    all_fields = list(orders[0])
    write_csv(data / "ecommerce_transactions.csv", all_fields, orders)
    write_csv(data / "retail_sales.csv", list(retail[0]), retail)
    write_csv(data / "financial_transactions.csv", list(financial[0]), financial)
    write_csv(data / "iot_sensor_readings.csv", list(iot[0]), iot)
    write_csv(data / "application_logs.csv", list(logs[0]), logs)
    write_csv(data / "supply_chain_shipments.csv", list(shipments[0]), shipments)
    write_csv(data / "intentionally_corrupted_orders.csv", all_fields, corrupted)
    write_csv(data / "schema_drift_before.csv", ["order_id", "quantity", "order_total"], drift_old)
    write_csv(data / "schema_drift_after.csv", ["order_id", "quantity", "total_amount"], drift_new)
    dictionary = [
        {"dataset": "ecommerce_transactions.csv", "field": field, "description": description}
        for field, description in [
            ("order_id", "Stable synthetic order identifier."),
            ("customer_id", "Synthetic customer key; not a real person."),
            ("product_id", "Synthetic product key."),
            ("region", "One of four fictional reporting regions."),
            ("quantity", "Integer units in the transaction."),
            ("unit_price", "Synthetic price per unit in USD."),
            ("event_date", "Synthetic event date in ISO-8601 format."),
            ("channel", "Synthetic transaction channel."),
            ("payment_method", "Synthetic method category; no payment credentials."),
        ]
    ]
    write_csv(data / "data_dictionary.csv", ["dataset", "field", "description"], dictionary)
    return {
        "ecommerce_transactions.csv": len(orders),
        "retail_sales.csv": len(retail),
        "financial_transactions.csv": len(financial),
        "iot_sensor_readings.csv": len(iot),
        "application_logs.csv": len(logs),
        "supply_chain_shipments.csv": len(shipments),
        "intentionally_corrupted_orders.csv": len(corrupted),
        "schema_drift_before.csv": len(drift_old),
        "schema_drift_after.csv": len(drift_new),
        "data_dictionary.csv": len(dictionary),
    }


def build_arena(root: Path) -> dict[str, int]:
    data = root / "Engineering-Arena-Benchmark" / "data"
    write_jsonl(data / "challenges.jsonl", ARENA_CHALLENGES)
    return {
        "challenges.jsonl": len(ARENA_CHALLENGES),
        "retail_orders.csv": write_demo_fixture(data / "retail_orders.csv"),
    }


def build_quality(root: Path) -> dict[str, int]:
    rng = random.Random(SEED)
    rows = make_orders(rng, 40)
    corrupted = [dict(row) for row in rows]
    corrupted[1]["quantity"] = ""
    corrupted[2]["quantity"] = ""
    corrupted[3]["quantity"] = -3
    corrupted[4]["region"] = ""
    corrupted.append(dict(corrupted[5]))
    data = root / "Data-Quality-Benchmark" / "data"
    fields = list(rows[0])
    write_csv(data / "clean_orders.csv", fields, rows)
    write_csv(data / "corrupted_orders.csv", fields, corrupted)
    cases = [
        {"case_id": "missing-quantity", "file": "corrupted_orders.csv", "check": "quantity IS NULL OR quantity = ''", "expected_rows": 2, "severity": "medium"},
        {"case_id": "negative-quantity", "file": "corrupted_orders.csv", "check": "CAST(quantity AS INTEGER) < 0", "expected_rows": 1, "severity": "high"},
        {"case_id": "missing-region", "file": "corrupted_orders.csv", "check": "region IS NULL OR region = ''", "expected_rows": 1, "severity": "high"},
        {"case_id": "exact-duplicate", "file": "corrupted_orders.csv", "check": "exact row duplicate", "expected_rows": 1, "severity": "medium"},
        {"case_id": "row-count", "file": "corrupted_orders.csv", "check": "delivered record count", "expected_rows": 41, "severity": "info"},
    ]
    write_jsonl(data / "quality_cases.jsonl", cases)
    return {"clean_orders.csv": len(rows), "corrupted_orders.csv": len(corrupted), "quality_cases.jsonl": len(cases)}


def build_sql(root: Path) -> dict[str, int]:
    data = root / "SQL-Challenges" / "data"
    write_jsonl(data / "sql_challenges.jsonl", SQL_CHALLENGES)
    return {
        "sql_challenges.jsonl": len(SQL_CHALLENGES),
        "retail_orders.csv": write_demo_fixture(data / "retail_orders.csv"),
    }


def generate(output: Path, selected: str = "all") -> dict[str, dict[str, int]]:
    selected_datasets = DATASETS if selected == "all" else (selected,)
    builders = {
        "Synthetic-Data-Engineering": build_synthetic,
        "Engineering-Arena-Benchmark": build_arena,
        "Data-Quality-Benchmark": build_quality,
        "SQL-Challenges": build_sql,
    }
    manifests = {}
    for name in selected_datasets:
        counts = builders[name](output)
        manifest_path = output / name / "data" / "MANIFEST.json"
        manifest_path.parent.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(
            json.dumps({"dataset": name, "synthetic": True, "seed": SEED, "row_counts": counts}, indent=2) + "\n",
            encoding="utf-8",
        )
        manifests[name] = counts
    return manifests


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dataset", choices=("all", *DATASETS), default="all")
    parser.add_argument("--output", type=Path, default=Path(__file__).parent)
    args = parser.parse_args()
    result = generate(args.output, args.dataset)
    print(json.dumps({"seed": SEED, "generated": result}, indent=2))


if __name__ == "__main__":
    main()
