"""Disposable SQL process. Only synthetic rows arrive on stdin; no app imports.

This process is a development containment layer, NOT a production OS sandbox.
"""
import json
import sys
import threading
from datetime import date, datetime
from decimal import Decimal

import duckdb


def normalize(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, bytes):
        raise ValueError("Binary output is not supported.")
    if isinstance(value, str) and len(value) > 16384:
        raise ValueError("A result cell exceeds the output limit.")
    return value


def main():
    payload = json.loads(sys.stdin.read(1_000_000))
    mission, rows, sql = payload["mission"], payload["rows"], payload["sql"]
    tables = mission.get("tables") or [{"table": mission["table"], "columns": mission["columns"]}]
    with duckdb.connect(":memory:", config={"threads": "1", "memory_limit": "128MB",
        "enable_external_access": "false", "autoinstall_known_extensions": "false",
        "autoload_known_extensions": "false", "max_temp_directory_size": "0B"}) as connection:
        for source in tables:
            columns = ", ".join(f'"{col["name"]}" {"DECIMAL(12,2)" if col["type"] == "DECIMAL" else col["type"]}' for col in source["columns"])
            connection.execute(f'CREATE TABLE "{source["table"]}" ({columns})')
            source_rows = rows[source["table"]] if isinstance(rows, dict) else rows
            if source_rows:
                placeholders = ",".join("?" for _ in source["columns"])
                connection.executemany(f'INSERT INTO "{source["table"]}" VALUES ({placeholders})', source_rows)
        connection.execute("SET lock_configuration=true")
        timer = threading.Timer(3.0, connection.interrupt)
        timer.start()
        try:
            cursor = connection.execute(sql)
            names = [col[0] for col in cursor.description]
            values = cursor.fetchmany(201)
        finally:
            timer.cancel()
        if len(names) > 20 or len(values) > 200:
            raise ValueError("Output exceeds the 200 row / 20 column limit.")
        encoded = json.dumps({"columns": names, "rows": [[normalize(cell) for cell in row] for row in values]}, allow_nan=False)
        if len(encoded.encode()) > 262144:
            raise ValueError("Output exceeds 256 KiB.")
        print(encoded)


if __name__ == "__main__":
    try:
        main()
    except duckdb.InterruptException:
        print(json.dumps({"error": "Query exceeded its execution deadline.", "code": "TIMED_OUT"}))
        sys.exit(1)
    except Exception:
        # Never echo private input, SQL errors containing private values or paths.
        print(json.dumps({"error": "Query could not execute within the SQL and output limits. Check syntax, column names and result size."}))
        sys.exit(1)
