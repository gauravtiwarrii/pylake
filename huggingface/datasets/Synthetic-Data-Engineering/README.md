---
pretty_name: PyLake Synthetic Data Engineering
license: cc0-1.0
language:
- en
tags:
- synthetic
- tabular
- data-engineering
- data-quality
configs:
- config_name: ecommerce_transactions
  default: true
  data_files:
  - split: train
    path: data/ecommerce_transactions.csv
- config_name: retail_sales
  data_files:
  - split: train
    path: data/retail_sales.csv
- config_name: financial_transactions
  data_files:
  - split: train
    path: data/financial_transactions.csv
- config_name: iot_sensor_readings
  data_files:
  - split: train
    path: data/iot_sensor_readings.csv
- config_name: application_logs
  data_files:
  - split: train
    path: data/application_logs.csv
- config_name: supply_chain_shipments
  data_files:
  - split: train
    path: data/supply_chain_shipments.csv
- config_name: intentionally_corrupted_orders
  data_files:
  - split: train
    path: data/intentionally_corrupted_orders.csv
- config_name: schema_drift_before
  data_files:
  - split: train
    path: data/schema_drift_before.csv
- config_name: schema_drift_after
  data_files:
  - split: train
    path: data/schema_drift_after.csv
- config_name: data_dictionary
  data_files:
  - split: train
    path: data/data_dictionary.csv
---

# PyLake Synthetic Data Engineering

Small, deterministic synthetic datasets for data-engineering tutorials, pipeline demos, quality checks, and schema-drift exercises. No row represents a real person, company, account, device, or transaction.

## Contents

| File | Rows | Description |
|---|---:|---|
| `data/ecommerce_transactions.csv` | 120 | Synthetic orders and product/customer keys |
| `data/retail_sales.csv` | 60 | Store sales with fictional regions |
| `data/financial_transactions.csv` | 75 | Fictional account IDs and transaction categories; no credentials |
| `data/iot_sensor_readings.csv` | 200 | Synthetic readings from fictional devices |
| `data/application_logs.csv` | 80 | Synthetic service events without IPs or user identifiers |
| `data/supply_chain_shipments.csv` | 50 | Fictional shipments and hubs |
| `data/intentionally_corrupted_orders.csv` | 31 | Missing, invalid, negative, and duplicate values |
| `data/schema_drift_before.csv` / `data/schema_drift_after.csv` | 10 each | Field rename and type-drift example |
| `data/data_dictionary.csv` | 9 | Core transaction field descriptions |
| `data/MANIFEST.json` | — | Seed and per-file record counts |

The generator is [`generate_datasets.py`](https://github.com/gauravtiwarrii/pylake/blob/main/huggingface/datasets/generate_datasets.py). Run `python generate_datasets.py --dataset Synthetic-Data-Engineering --output .` to reproduce this repository's data. The fixed random seed is `20261203`.

## Quick use

From a clone of this repository:

```python
import pandas as pd
orders = pd.read_csv("data/ecommerce_transactions.csv")
print(orders.head())
```

```python
import polars as pl
orders = pl.read_csv("data/ecommerce_transactions.csv")
print(orders.group_by("region").agg(pl.col("quantity").sum()))
```

```python
import duckdb
result = duckdb.sql("""
    SELECT region, SUM(quantity * unit_price) AS revenue
    FROM read_csv_auto('data/ecommerce_transactions.csv')
    GROUP BY region ORDER BY revenue DESC
""").df()
```

```python
from pyspark.sql import SparkSession
spark = SparkSession.builder.appName("pylake-synthetic").getOrCreate()
orders = spark.read.option("header", True).option("inferSchema", True).csv("data/ecommerce_transactions.csv")
orders.groupBy("region").sum("quantity").show()
```

## Intended use and limitations

These are compact examples, not representative production distributions or financial advice. Identifiers are synthetic and not joinable to external systems. Corruption is intentional only in files with `corrupted` in the filename and is documented in the manifest. Do not use the examples to infer real-world customer, market, sensor, or operational behavior.

## License and provenance

Data is dedicated to the public domain under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The generator uses Python's standard library and a fixed seed. PyLake source code remains under the repository's MIT license.
