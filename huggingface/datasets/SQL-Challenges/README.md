---
pretty_name: PyLake SQL Challenges
license: cc0-1.0
language:
- en
tags:
- synthetic
- sql
- data-engineering
- benchmark
configs:
- config_name: challenges
  default: true
  data_files:
  - split: train
    path: data/sql_challenges.jsonl
- config_name: retail_orders
  data_files:
  - split: train
    path: data/retail_orders.csv
---

# PyLake SQL Challenges

A small set of deterministic SQL exercises with runnable reference queries and expected outputs over the synthetic PyLake retail-orders fixture. Challenges cover aggregation, row-versus-key counts, null handling, and ranking.

## Files and scoring

- `data/sql_challenges.jsonl`: eight prompts, difficulty levels, solutions, and expected values.
- `data/retail_orders.csv`: the fixed 21-row synthetic query fixture.
- `data/MANIFEST.json`: seed and challenge count.
- `generate_datasets.py`: source generator.

Reference outputs were executed against a fixed 21-row fixture. Numeric comparisons should use a documented tolerance for rounded monetary values. The SQL is for learning and should not be used as an authorization or security boundary.

## Sample use

```python
import json
with open("data/sql_challenges.jsonl", encoding="utf-8") as f:
    tasks = [json.loads(line) for line in f]
print(tasks[0]["solution_sql"])
```

```python
import pandas as pd
import polars as pl
import duckdb
from pyspark.sql import SparkSession

tasks = pd.read_json("data/sql_challenges.jsonl", lines=True)
pl_tasks = pl.read_ndjson("data/sql_challenges.jsonl")
print(duckdb.sql("SELECT difficulty, COUNT(*) FROM read_json_auto('data/sql_challenges.jsonl') GROUP BY difficulty").df())
spark = SparkSession.builder.appName("sql-challenges").getOrCreate()
spark.read.json("data/sql_challenges.jsonl").groupBy("difficulty").count().show()
```

## Data disclosure and license

The fixture uses only fictional values and stable synthetic IDs. Nothing is sourced from customers, public-personal records, or production systems. Licensed under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/); PyLake software itself is MIT-licensed.
