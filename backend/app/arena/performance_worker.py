"""Development-only, disposable DuckDB profiler for Arena m070.

The worker receives only SQL and a fixture seed. It creates synthetic rows in
memory, measures actual scan work, and never prints protected rows on failure.
It is not a production OS sandbox.
"""

import hashlib
import json
import sys
import threading
from datetime import date, datetime
from decimal import Decimal

import duckdb
import sqlglot
from sqlglot import exp

_SUPPORTED_DUCKDB_VERSION = "2.0.1"


def _query(text):
    if not isinstance(text, str) or not 0 < len(text) <= 20_000:
        raise ValueError("Invalid query")
    parsed = sqlglot.parse(text, read="duckdb")
    if len(parsed) != 1 or not isinstance(parsed[0], (exp.Select, exp.Union)):
        raise ValueError("Only one read-only query is allowed")
    return text


def _normalize(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, (str, int, float, bool)) or value is None:
        if isinstance(value, str) and len(value) > 16_384:
            raise ValueError("Oversized result")
        return value
    raise ValueError("Unsupported result value")


def _run(connection, query):
    timer = threading.Timer(2.0, connection.interrupt)
    timer.start()
    try:
        cursor = connection.execute(query)
        columns = [item[0] for item in cursor.description]
        rows = cursor.fetchmany(201)
        if len(columns) > 20 or len(rows) > 200:
            raise ValueError("Oversized result")
        result = {"columns": columns,
                  "rows": [[_normalize(value) for value in row] for row in rows]}
        plan_text = connection.execute("EXPLAIN ANALYZE (FORMAT JSON) " + query).fetchone()[1]
        scanned = json.loads(plan_text)["query"]["total_rows_scanned"]
        if not isinstance(scanned, int) or scanned < 0:
            raise ValueError("Missing performance measurement")
        return result, scanned
    finally:
        timer.cancel()


def main():
    if duckdb.__version__ != _SUPPORTED_DUCKDB_VERSION:
        raise ValueError("Unsupported performance evaluator engine version")
    payload = json.loads(sys.stdin.read(100_000))
    if not isinstance(payload, dict) or set(payload) != {"sql", "reference_sql", "baseline_sql", "seed"}:
        raise ValueError("Invalid workload")
    candidate = _query(payload["sql"])
    reference = _query(payload["reference_sql"])
    baseline = _query(payload["baseline_sql"])
    seed = payload["seed"]
    if not isinstance(seed, str) or len(seed) > 128:
        raise ValueError("Invalid seed")
    digest = hashlib.sha256(seed.encode()).digest()
    salts = [int.from_bytes(digest[index:index + 4], "big") % 1_000_000
             for index in (0, 4, 8)]
    with duckdb.connect(":memory:", config={
        "threads": "1", "memory_limit": "128MB", "enable_external_access": "false",
        "autoinstall_known_extensions": "false", "autoload_known_extensions": "false",
        "max_temp_directory_size": "0B",
    }) as connection:
        connection.execute("""
            CREATE TABLE order_events (
                event_id BIGINT, order_date DATE, customer_id INTEGER,
                net_amount DECIMAL(12,2), is_settled BOOLEAN
            )
        """)
        connection.execute(f"""
            INSERT INTO order_events
            SELECT i,
                   MAKE_DATE(2027, 4, CAST(i // 10000 + 1 AS INTEGER)),
                   CAST((i * 1103515245 + {salts[0]}) % 20 + 1 AS INTEGER),
                   CAST(((i * 214013 + {salts[1]}) % 20000 + 100) / 100.0 AS DECIMAL(12,2)),
                   (i + {salts[2]}) % 7 <> 0
            FROM range(100000) AS generated(i)
        """)
        connection.execute("SET lock_configuration=true")
        expected, _ = _run(connection, reference)
        actual, candidate_scanned = _run(connection, candidate)
        _, baseline_scanned = _run(connection, baseline)
    output = {"expected": expected, "actual": actual,
              "candidate_rows_scanned": candidate_scanned,
              "baseline_rows_scanned": baseline_scanned}
    encoded = json.dumps(output, allow_nan=False, separators=(",", ":"))
    if len(encoded.encode()) > 262_144:
        raise ValueError("Oversized result")
    print(encoded)


if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001 - suppress all private worker errors
        # SQL, seeds, hidden rows, paths, and engine errors stay private.
        print(json.dumps({"error": "Performance fixture could not be evaluated."}))
        sys.exit(1)
