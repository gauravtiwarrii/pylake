"""One-shot Parquet artifact worker for the isolated m060 candidate image.

No import from the API application is permitted in this image. The worker
creates an artifact from a bounded declarative plan and source rows, reopens
the bytes, and reports only fixed-schema checks, never rows or file contents.
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import date
from decimal import Decimal
from io import BytesIO

import pyarrow as pa
import pyarrow.parquet as pq

_PYARROW_VERSION = "26.0.1"
_NAMES = ("order_id", "region", "order_date", "net_amount")
_TYPES = {"order_id": "string", "region": "string", "order_date": "date32",
          "net_amount": "decimal128(12,2)"}
_SCHEMA = pa.schema([
    pa.field("order_id", pa.string()), pa.field("region", pa.string()),
    pa.field("order_date", pa.date32()), pa.field("net_amount", pa.decimal128(12, 2)),
])
_OUTPUT = ["schema_ok", "rows_ok", "stats_ok", "size_bytes", "row_count"]


def _valid_plan(plan: object) -> dict:
    if not isinstance(plan, dict) or set(plan) != {
        "format", "compression", "write_statistics", "row_group_size",
        "column_order", "types", "deduplicate", "drop_null_amount",
    }:
        raise ValueError("Invalid Parquet plan")
    if (plan["format"] != "parquet" or plan["compression"] not in ("zstd", "snappy", "none") or
            type(plan["write_statistics"]) is not bool or type(plan["deduplicate"]) is not bool or
            type(plan["drop_null_amount"]) is not bool or type(plan["row_group_size"]) is not int or
            not 64 <= plan["row_group_size"] <= 512):
        raise ValueError("Invalid Parquet options")
    names = plan["column_order"]
    types = plan["types"]
    if (not isinstance(names, list) or len(names) != 4 or set(names) != set(_NAMES) or
            not isinstance(types, dict) or set(types) != set(_NAMES) or
            any(value not in ("string", "date32", "decimal128(12,2)") for value in types.values())):
        raise ValueError("Invalid Parquet schema")
    return plan


def _valid_rows(rows: object) -> list[list]:
    if not isinstance(rows, list) or not 1 <= len(rows) <= 1500:
        raise ValueError("Invalid source rows")
    for row in rows:
        if not isinstance(row, list) or len(row) != 4:
            raise ValueError("Invalid source row")
        order_id, region, order_date, cents = row
        if (not isinstance(order_id, str) or not 1 <= len(order_id) <= 64 or
                not isinstance(region, str) or not 1 <= len(region) <= 32 or
                not isinstance(order_date, str) or len(order_date) != 10 or
                (cents is not None and (type(cents) is not int or not 0 <= cents <= 999999999))):
            raise ValueError("Invalid source value")
        date.fromisoformat(order_date)
    return rows


def _field_type(type_name: str):
    return {"string": pa.string(), "date32": pa.date32(),
            "decimal128(12,2)": pa.decimal128(12, 2)}[type_name]


def _field_value(name: str, type_name: str, value):
    if value is None:
        return None
    if name == "net_amount":
        decimal = Decimal(value) / 100
        return str(decimal) if type_name == "string" else decimal
    if name == "order_date":
        return date.fromisoformat(value) if type_name == "date32" else value
    return value


def _canonical(row: dict) -> tuple:
    when = row["order_date"]
    amount = row["net_amount"]
    return (row["order_id"], row["region"],
            when.isoformat() if isinstance(when, date) else when,
            None if amount is None else int(Decimal(amount) * 100))


def evaluate(payload: object) -> dict:
    if pa.__version__ != _PYARROW_VERSION:
        raise ValueError("Unsupported artifact engine version")
    if not isinstance(payload, dict) or set(payload) != {"plan", "rows"}:
        raise ValueError("Invalid artifact workload")
    plan = _valid_plan(payload["plan"])
    source = _valid_rows(payload["rows"])
    selected = [row for row in source if not plan["drop_null_amount"] or row[3] is not None]
    if plan["deduplicate"]:
        selected = list(dict.fromkeys(map(tuple, selected)))
    schema = pa.schema([pa.field(name, _field_type(plan["types"][name]))
                        for name in plan["column_order"]])
    columns = {name: [] for name in plan["column_order"]}
    for row in selected:
        values = dict(zip(_NAMES, row))
        for name in plan["column_order"]:
            columns[name].append(_field_value(name, plan["types"][name], values[name]))
    table = pa.Table.from_arrays([
        pa.array(columns[name], type=_field_type(plan["types"][name]))
        for name in plan["column_order"]
    ], schema=schema)
    destination = BytesIO()
    pq.write_table(table, destination, compression=plan["compression"],
                   write_statistics=plan["write_statistics"],
                   row_group_size=plan["row_group_size"], version="2.6")
    artifact = destination.getvalue()
    if len(artifact) > 524288 or not artifact.startswith(b"PAR1") or not artifact.endswith(b"PAR1"):
        raise ValueError("Artifact exceeds limits or is not Parquet")
    reader = pq.ParquetFile(BytesIO(artifact))
    restored = reader.read()
    schema_ok = restored.schema == _SCHEMA and reader.schema_arrow == _SCHEMA
    actual = Counter(_canonical(item) for item in restored.to_pylist())
    expected = Counter(tuple(item) for item in source)
    rows_ok = actual == expected and restored.num_rows == len(source)
    metadata = reader.metadata
    stats_ok = 1 <= metadata.num_row_groups <= 24
    for group_index in range(metadata.num_row_groups):
        group = metadata.row_group(group_index)
        stats_ok &= 0 < group.num_rows <= plan["row_group_size"]
        for column_index in range(group.num_columns):
            column = group.column(column_index)
            stats_ok &= column.compression == "ZSTD"
            if column.path_in_schema in ("order_date", "net_amount"):
                stats_ok &= column.statistics is not None and column.statistics.has_min_max
    return {"columns": _OUTPUT,
            "rows": [[bool(schema_ok), bool(rows_ok), bool(stats_ok), len(artifact), restored.num_rows]]}


def main() -> None:
    data = sys.stdin.buffer.read(1_000_001)
    if len(data) > 1_000_000:
        raise ValueError("Artifact input exceeds limit")
    result = evaluate(json.loads(data))
    print(json.dumps(result, allow_nan=False, separators=(",", ":")))


if __name__ == "__main__":
    try:
        main()
    except Exception:  # noqa: BLE001 - never expose source rows or parser errors
        print('{"error":"Parquet artifact could not be evaluated."}')
        sys.exit(1)
