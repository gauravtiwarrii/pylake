---
pretty_name: PyLake Engineering Arena Benchmark
license: cc0-1.0
language:
- en
tags:
- synthetic
- tabular
- data-engineering
- benchmark
configs:
- config_name: challenges
  default: true
  data_files:
  - split: train
    path: data/challenges.jsonl
- config_name: retail_orders
  data_files:
  - split: train
    path: data/retail_orders.csv
---

# PyLake Engineering Arena Benchmark

Eight reproducible training scenarios covering SQL debugging, data cleaning, schema validation, pipeline failure diagnosis, quality investigation, lakehouse layers, ETL recovery, and data modeling.

## Files and evaluation

- `data/challenges.jsonl` contains the prompt, track, difficulty, and verified reference answer or SQL.
- `data/retail_orders.csv` is the fixed 21-row SQL challenge fixture.
- `data/MANIFEST.json` records the fixed seed and file count.
- `generate_datasets.py` reproduces the benchmark records.

The SQL exercise uses a deterministic synthetic retail fixture: 21 delivered rows, 20 distinct order identifiers, and one null quantity. Reference outputs are included for exact validation. Choice questions have one stated best answer; explanations describe the evidence and safe operational behavior. The benchmark is educational and does not award professional certification.

## Sample use

```python
import json
with open("data/challenges.jsonl", encoding="utf-8") as source:
    challenges = [json.loads(line) for line in source]
print(challenges[0]["id"], challenges[0]["difficulty"])
```

```python
import pandas as pd
import polars as pl
import duckdb
from pyspark.sql import SparkSession

frame = pd.read_json("data/challenges.jsonl", lines=True)
polars_frame = pl.read_ndjson("data/challenges.jsonl")
print(duckdb.sql("SELECT track, COUNT(*) n FROM read_json_auto('data/challenges.jsonl') GROUP BY track").df())
spark = SparkSession.builder.appName("arena-benchmark").getOrCreate()
spark.read.json("data/challenges.jsonl").groupBy("difficulty").count().show()
```

## Synthetic-data and license disclosure

Prompts and fixtures are authored for this project and use no real user, employer, or production data. Dataset records are released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). PyLake software is MIT-licensed.
