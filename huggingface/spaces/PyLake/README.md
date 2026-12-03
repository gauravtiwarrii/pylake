---
title: PyLake Lakehouse Studio
emoji: 🌊
colorFrom: indigo
colorTo: purple
sdk: static
app_file: index.html
short_description: Explore a browser-only lakehouse demo
tags:
  - data-engineering
  - duckdb
  - lakehouse
  - sql
---

# PyLake Lakehouse Studio

An interactive, browser-only product demonstration for [PyLake](https://github.com/gauravtiwarrii/pylake), an open-source AI-native data engineering and lakehouse platform.

## What works here

- Load the built-in synthetic retail-orders sample or a local CSV/JSON file.
- Explore the data and run read-only SQL with DuckDB-Wasm in your browser.
- Profile missing values and duplicates.
- Run a deterministic Bronze → Silver → Gold transformation preview.
- Export query results as CSV or Parquet.
- Preview the Academy, Engineering Arena, and Autopilot demonstrations.

All data stays in this browser session. This public demo does not connect to a PyLake workspace, upload files to a server, or call an LLM. Autopilot and Copilot previews are deterministic and clearly labeled. For the authenticated, multi-user platform, visit [pylake.hellogaurav.me](https://pylake.hellogaurav.me/).

## Limitations

This is a static, free-tier demonstration. Browser memory, file size, and CPU limit its scale. Use synthetic or non-sensitive data only. The live PyLake application has separate authentication, workspace authorization, APIs, and deployment requirements.
