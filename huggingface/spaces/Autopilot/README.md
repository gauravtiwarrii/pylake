---
title: PyLake Autopilot Preview
emoji: 🤖
colorFrom: purple
colorTo: indigo
sdk: static
app_file: index.html
short_description: Review explainable data workflow plans
tags:
  - data-engineering
  - sql
  - workflow
---

# PyLake Autopilot Preview

Describe a data-engineering goal and review a deterministic, rule-selected workflow plan. The preview includes a small DAG, generated read-only SQL, schema/quality checks, an explicit human approval step, and an execution simulation against a synthetic dataset.

This free Static Space does not call an LLM, connect to a PyLake workspace, or write durable data. Every generated recommendation is labeled deterministic. The production Autopilot API supports workspace-scoped plans, server-side action validation, preview hashes, explicit role-based approval, and execution through the configured backend and worker.
