---
pretty_name: PyLake Data Quality Benchmark
license: cc0-1.0
language:
- en
tags:
- synthetic
- tabular
- data-quality
- benchmark
configs:
- config_name: clean_orders
  default: true
  data_files:
  - split: train
    path: data/clean_orders.csv
- config_name: corrupted_orders
  data_files:
  - split: train
    path: data/corrupted_orders.csv
- config_name: quality_cases
  data_files:
  - split: train
    path: data/quality_cases.jsonl
---

# PyLake Data Quality Benchmark

A compact clean/corrupt pair with labeled quality checks for nulls, invalid values, missing dimensions, exact duplicates, and delivered-row counts.

## Contents

- `data/clean_orders.csv`: 40 baseline synthetic records.
- `data/corrupted_orders.csv`: 41 records with two missing quantities, one negative quantity, one missing region, and one repeated row.
- `data/quality_cases.jsonl`: five checks and their expected affected-row counts.
- `data/MANIFEST.json`: deterministic seed and record counts.
- `generate_datasets.py`: reproducible generator.

The expected cases are deliberately independent; one record can violate more than one rule. Exact duplicates are byte-for-byte equal across the benchmark columns. Use the `order_id` and full row content to distinguish identifier repetition from exact-row repetition.

## Sample use

```python
import pandas as pd
orders = pd.read_csv("data/corrupted_orders.csv")
print(orders.isna().sum())
```

```python
import polars as pl
orders = pl.read_csv("data/corrupted_orders.csv", null_values=[""])
print(orders.select(pl.all().null_count()))
```

```python
import duckdb
print(duckdb.sql("SELECT COUNT(*) AS missing FROM read_csv_auto('data/corrupted_orders.csv') WHERE quantity IS NULL").df())
```

```python
from pyspark.sql import SparkSession
spark = SparkSession.builder.appName("quality-benchmark").getOrCreate()
orders = spark.read.option("header", True).option("inferSchema", True).csv("data/corrupted_orders.csv")
orders.filter(orders.quantity < 0).show()
```

## Reproducibility, privacy, and license

All records are generated with seed `20261203`; no production or personal data is used. The files are small test fixtures, not a statistically representative quality benchmark. Released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). PyLake source code is MIT-licensed.
