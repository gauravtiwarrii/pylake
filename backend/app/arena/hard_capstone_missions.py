"""Bounded, deterministic Hard capstone labs over synthetic incident records.

Plans are typed JSON data. No learner code, SQL, network request, or filesystem
operation is executed here. Protected fixtures are generated server-side.
"""

from __future__ import annotations

import json
import secrets
from collections import defaultdict
from datetime import datetime, timedelta
from random import Random
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.arena.declarative_medium import (
    ConfigPracticeOutcome, ConfigSubmissionInput, ConfigSubmissionOutcome,
)


EVALUATOR_TYPE = "hard-capstone-v1"


class RetailLakehousePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    bronze_mode: Literal["append_only", "overwrite"]
    silver_key: Literal["source_record_id", "order_id"]
    invalid_action: Literal["quarantine", "drop"]
    gold_grain: Literal["order", "customer"]
    reconcile_payments: bool
    preserve_lineage: bool


class FraudFeaturePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    time_basis: Literal["event_time", "arrival_time"]
    lookback_minutes: Literal[30, 60]
    point_in_time: bool
    exclude_current: bool
    deduplicate_ids: bool
    late_action: Literal["correct", "drop"]


class CapacityPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    scaling: Literal["autoscale", "fixed"]
    workers: int = Field(ge=1, le=8)
    scheduling: Literal["priority", "fifo"]
    storage: Literal["compact", "raw"]
    retry_transient: bool
    enforce_budget: bool


class PeakTrafficPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    partition_key: Literal["event_id", "customer_id"]
    workers: int = Field(ge=1, le=8)
    backpressure: Literal["queue", "drop"]
    deduplicate_ids: bool
    checkpoint_order: Literal["after_commit", "before_commit"]
    replay_overflow: bool


class FinanceWarehousePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    fact_grain: Literal["journal_line", "journal"]
    account_history: Literal["type2", "overwrite"]
    revision_policy: Literal["latest", "first"]
    date_basis: Literal["posted", "loaded"]
    reconcile_journals: bool
    preserve_lineage: bool


class SRERecoveryPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    restart: Literal["replay", "skip"]
    checkpoint_order: Literal["after_commit", "before_commit"]
    idempotent_output: bool
    fence_stale_worker: bool
    audit_recovery: bool
    cleanup_orphans: bool


class UltimatePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    invalid_action: Literal["quarantine", "drop"]
    deduplicate_ids: bool
    tenant_source: Literal["signed_claim", "client_parameter"]
    mask_pii: bool
    checkpoint_order: Literal["after_commit", "before_commit"]
    workers: int = Field(ge=1, le=8)
    alert_failures: bool
    preserve_lineage: bool


_PLAN_TYPES: dict[str, type[BaseModel]] = {
    "arena-h071": RetailLakehousePlan,
    "arena-h075": FraudFeaturePlan,
    "arena-h095": CapacityPlan,
    "arena-h096": PeakTrafficPlan,
    "arena-h098": FinanceWarehousePlan,
    "arena-h099": SRERecoveryPlan,
    "arena-h100": UltimatePlan,
}


def _parse(slug: str, answer: str) -> BaseModel:
    schema = _PLAN_TYPES.get(slug)
    if schema is None:
        raise ValueError("The Hard capstone evaluator is unavailable for this mission.")

    def unique_keys(pairs: list[tuple[str, object]]) -> dict:
        result = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("Duplicate JSON key")
            result[key] = value
        return result

    try:
        raw = json.loads(ConfigSubmissionInput.model_validate({"sql": answer}).sql,
                         object_pairs_hook=unique_keys)
        if not isinstance(raw, dict):
            raise ValueError("Plan must be a JSON object")
        return schema.model_validate(raw)
    except (ValidationError, ValueError, TypeError) as error:
        raise ValueError("Submit a valid, bounded JSON plan matching the mission contract.") from error


def _instant(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _retail(plan: RetailLakehousePlan, cases: list[list]) -> tuple[list[str], list[list]]:
    bronze = list(cases) if plan.bronze_mode == "append_only" else list({r[2]: r for r in cases}.values())
    valid = [r for r in bronze if r[5] and r[4] is not None]
    invalid = [r for r in bronze if not r[5] or r[4] is None]
    silver = {}
    for row in valid:
        key = row[2] if plan.silver_key == "source_record_id" else row[1]
        if key not in silver or row[6] >= silver[key][6]:
            silver[key] = row
    orders = [r for r in silver.values() if r[0] == "order"]
    payments = [r for r in silver.values() if r[0] == "payment"]
    groups: dict[str, list] = defaultdict(list)
    for row in orders:
        groups[row[1] if plan.gold_grain == "order" else row[3]].append(row)
    output = []
    for key, group in sorted(groups.items()):
        order_ids = {r[1] for r in group}
        paid = sum(r[4] for r in payments if r[1] in order_ids)
        amount = sum(r[4] for r in group)
        output.append([key, amount, paid, paid == amount if plan.reconcile_payments else None,
                       sorted(r[2] for r in group) if plan.preserve_lineage else None,
                       len(invalid) if plan.invalid_action == "quarantine" else 0,
                       len(bronze)])
    return ["gold_key", "order_cents", "payment_cents", "reconciled", "source_ids", "quarantined", "bronze_rows"], output


def _fraud(plan: FraudFeaturePlan, cases: list[list]) -> tuple[list[str], list[list]]:
    ordered = sorted(cases, key=lambda r: r[3])
    seen: set[str] = set()
    accepted = []
    for row in ordered:
        if plan.deduplicate_ids and row[0] in seen:
            continue
        seen.add(row[0])
        if plan.late_action == "drop" and _instant(row[3]) - _instant(row[2]) > timedelta(minutes=15):
            continue
        accepted.append(row)
    output = []
    for row in accepted:
        point = _instant(row[2] if plan.time_basis == "event_time" else row[3])
        history = []
        for prior in accepted:
            prior_point = _instant(prior[2] if plan.time_basis == "event_time" else prior[3])
            if prior[1] != row[1] or point - prior_point > timedelta(minutes=plan.lookback_minutes):
                continue
            if prior is row and plan.exclude_current:
                continue
            if plan.point_in_time and prior_point >= point and prior is not row:
                continue
            history.append(prior)
        output.append([row[0], len(history), sum(r[4] for r in history),
                       sum(1 for r in history if r[5])])
    return ["transaction_id", "prior_count", "prior_amount_cents", "prior_risk_count"], sorted(output)


def _capacity(plan: CapacityPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    ordered = sorted(cases, key=lambda r: (r[1], r[0])) if plan.scheduling == "priority" else list(cases)
    elapsed = 0
    spent = 0
    output = []
    for job_id, _priority, units, deadline, transient, size_gb in ordered:
        effective_workers = plan.workers if plan.scaling == "autoscale" else 1
        duration = (units + effective_workers - 1) // effective_workers
        if transient and plan.retry_transient:
            duration += 1
        elif transient:
            output.append([job_id, "failed", elapsed, spent, False])
            continue
        job_cost = duration * effective_workers * 2 + size_gb * (1 if plan.storage == "compact" else 3)
        if plan.enforce_budget and spent + job_cost > 160:
            output.append([job_id, "budget_blocked", elapsed, spent, False])
            continue
        elapsed += duration
        spent += job_cost
        output.append([job_id, "completed", elapsed, spent, elapsed <= deadline])
    return ["job_id", "status", "finish_minute", "cumulative_cost_units", "sla_met"], output


def _traffic(plan: PeakTrafficPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    batches: dict[int, list[list]] = defaultdict(list)
    for row in cases:
        batches[row[3]].append(row)
    pending: list[list] = []
    seen: set[str] = set()
    durable = 0
    output = []
    for batch in sorted(batches):
        incoming = pending + batches[batch]
        capacity = plan.workers * (2 if plan.partition_key == "event_id" else 1)
        handling, overflow = incoming[:capacity], incoming[capacity:]
        pending = overflow if plan.backpressure == "queue" and plan.replay_overflow else []
        committed = 0
        for event_id, _customer, cents, _batch, crash in handling:
            if plan.deduplicate_ids and event_id in seen:
                continue
            seen.add(event_id)
            if crash and plan.checkpoint_order == "before_commit":
                continue
            durable += cents
            committed += 1
        output.append([batch, committed, len(pending), durable, len(overflow) if plan.backpressure == "drop" else 0])
    if pending:
        batch = max(batches)
        while pending:
            batch += 1
            handling, pending = pending[:capacity], pending[capacity:]
            committed = 0
            for event_id, _, cents, _, crash in handling:
                if plan.deduplicate_ids and event_id in seen:
                    continue
                seen.add(event_id)
                if crash and plan.checkpoint_order == "before_commit":
                    continue
                durable += cents
                committed += 1
            output.append([batch, committed, len(pending), durable, 0])
    return ["batch", "committed_events", "queued_events", "durable_cents", "dropped_events"], output


def _finance(plan: FinanceWarehousePlan, cases: list[list]) -> tuple[list[str], list[list]]:
    selected: dict[str, list] = {}
    for row in cases:
        key = row[1] if plan.fact_grain == "journal_line" else row[0]
        if key not in selected or (plan.revision_policy == "latest" and row[7] >= selected[key][7]):
            selected[key] = row
    journals: dict[str, list[list]] = defaultdict(list)
    for row in selected.values():
        journals[row[0]].append(row)
    output = []
    for journal_id, lines in sorted(journals.items()):
        debit = sum(max(0, r[6]) for r in lines)
        credit = -sum(min(0, r[6]) for r in lines)
        dimension = sorted({(r[2], r[3]) for r in cases if r[0] == journal_id})
        output.append([journal_id, debit, credit,
                       debit == credit if plan.reconcile_journals else None,
                       len(dimension) if plan.account_history == "type2" else len({r[2] for r in lines}),
                       min(r[4] if plan.date_basis == "posted" else r[5] for r in lines),
                       sorted(r[1] for r in lines) if plan.preserve_lineage else None])
    return ["journal_id", "debit_cents", "credit_cents", "balanced", "dimension_versions", "accounting_date", "lineage"], output


def _sre(plan: SRERecoveryPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    jobs: dict[str, list[list]] = defaultdict(list)
    for row in cases:
        jobs[row[0]].append(row)
    output = []
    for job_id, attempts in sorted(jobs.items()):
        latest_epoch = max(r[3] for r in attempts)
        durable: dict[str, int] = {}
        orphans = 0
        audited = 0
        for index, (_job, event_id, cents, epoch, crashed, orphan) in enumerate(
                sorted(attempts, key=lambda r: r[3])):
            if crashed and plan.audit_recovery:
                audited += 1
            if orphan and not plan.cleanup_orphans:
                orphans += 1
            if plan.fence_stale_worker and epoch < latest_epoch:
                continue
            if crashed:
                if plan.checkpoint_order == "before_commit" or plan.restart == "skip":
                    continue
            if plan.idempotent_output:
                durable[event_id] = cents
            else:
                durable[f"{event_id}:{epoch}:{index}"] = cents
        output.append([job_id, sum(durable.values()), len(durable), audited, orphans])
    return ["job_id", "durable_cents", "output_rows", "recovery_audits", "orphan_resources"], output


def _ultimate(plan: UltimatePlan, cases: list[list]) -> tuple[list[str], list[list]]:
    seen: set[str] = set()
    output = []
    for batch, rows in sorted(_group(cases, 0).items()):
        processed = quarantined = denied = alerts = amount = 0
        lineage = []
        for row in rows[:plan.workers * 2]:
            _, event_id, tenant, signed_tenant, client_tenant, cents, valid, pii, crashed = row
            if plan.deduplicate_ids and event_id in seen:
                continue
            seen.add(event_id)
            if not valid:
                quarantined += int(plan.invalid_action == "quarantine")
                alerts += int(plan.alert_failures)
                continue
            authority = signed_tenant if plan.tenant_source == "signed_claim" else client_tenant
            if authority != tenant:
                denied += 1
                alerts += int(plan.alert_failures)
                continue
            if crashed and plan.checkpoint_order == "before_commit":
                alerts += int(plan.alert_failures)
                continue
            processed += 1
            amount += cents
            lineage.append(event_id)
        output.append([batch, processed, amount, quarantined, denied, alerts,
                       sorted(lineage) if plan.preserve_lineage else None,
                       "masked" if plan.mask_pii else ",".join(r[7] for r in rows[:1])])
    return ["batch", "processed", "amount_cents", "quarantined", "denied", "alerts", "lineage", "pii_view"], output


def _group(cases: list[list], index: int) -> dict[int, list[list]]:
    grouped: dict[int, list[list]] = defaultdict(list)
    for row in cases:
        grouped[row[index]].append(row)
    return grouped


def simulate(slug: str, plan: BaseModel, cases: list[list]) -> tuple[list[str], list[list]]:
    if len(cases) > 40:
        raise ValueError("The capstone fixture exceeds its bounded case limit.")
    functions = {
        "arena-h071": (RetailLakehousePlan, _retail),
        "arena-h075": (FraudFeaturePlan, _fraud),
        "arena-h095": (CapacityPlan, _capacity),
        "arena-h096": (PeakTrafficPlan, _traffic),
        "arena-h098": (FinanceWarehousePlan, _finance),
        "arena-h099": (SRERecoveryPlan, _sre),
        "arena-h100": (UltimatePlan, _ultimate),
    }
    pair = functions.get(slug)
    if pair is None or not isinstance(plan, pair[0]):
        raise ValueError("The Hard capstone evaluator is unavailable for this mission.")
    return pair[1](plan, cases)


def generate_fixture(slug: str, seed: str) -> list[list]:
    mission = next((item for item in HARD_CAPSTONE_MISSIONS if item["slug"] == slug), None)
    if mission is None:
        raise ValueError("The Hard capstone fixture generator is unavailable.")
    rng = Random(f"{EVALUATOR_TYPE}:{slug}:{seed}")
    suffix = f"{rng.getrandbits(32):08x}"
    rows = [list(row) for row in mission["rows"]]
    if slug == "arena-h071":
        increments: dict[str, int] = {}
        for row in rows:
            order_id = row[1]
            increments.setdefault(order_id, rng.randrange(1, 100))
            row[1] += suffix
            row[2] += suffix
            row[3] += suffix
            if row[4] is not None:
                row[4] += increments[order_id]
        seed_amount = rng.randrange(100, 900)
        rows.extend([["order", "seed-order-" + suffix, "seed-raw-" + suffix,
                      "seed-customer-" + suffix, seed_amount, True, 1],
                     ["payment", "seed-order-" + suffix, "seed-pay-" + suffix,
                      "seed-customer-" + suffix, seed_amount, True, 1]])
    elif slug == "arena-h075":
        aliases = {}
        increments: dict[str, int] = {}
        for row in rows:
            increments.setdefault(row[0], rng.randrange(1, 50))
            row[4] += increments[row[0]]
            aliases.setdefault(row[0], row[0] + suffix)
            row[0] = aliases[row[0]]
            row[1] += suffix
        rows.append(["seed-" + suffix, rows[0][1], "2026-11-01T10:25:00Z",
                     "2026-11-01T10:40:00Z", rng.randrange(10, 80), True])
    elif slug == "arena-h095":
        for row in rows:
            row[0] += suffix
            row[2] += rng.randrange(1, 4)
        rows.append(["seed-" + suffix, 2, rng.randrange(3, 10), 40, False, 2])
    elif slug == "arena-h096":
        aliases = {}
        increments: dict[str, int] = {}
        for row in rows:
            increments.setdefault(row[0], rng.randrange(1, 20))
            row[2] += increments[row[0]]
            aliases.setdefault(row[0], row[0] + suffix)
            row[0] = aliases[row[0]]
            row[1] += suffix
        seed_amount = rng.randrange(1, 50)
        rows.extend([["seed-" + suffix, "customer-" + suffix, seed_amount, 2, False],
                     ["seed-" + suffix, "customer-" + suffix, seed_amount, 2, False]])
    elif slug == "arena-h098":
        increments: dict[str, int] = {}
        for row in rows:
            increments.setdefault(row[0], rng.randrange(1, 10))
            delta = increments[row[0]]
            row[0] += suffix
            row[1] += suffix
            row[2] += suffix
            row[6] += delta * (1 if row[6] >= 0 else -1)
        rows.extend([["seed-" + suffix, "debit-" + suffix, "cash-" + suffix, "current",
                      "2026-11-02", "2026-11-04", 75, 1],
                     ["seed-" + suffix, "credit-" + suffix, "revenue-" + suffix, "current",
                      "2026-11-02", "2026-11-04", -75, 1]])
    elif slug == "arena-h099":
        increments: dict[str, int] = {}
        for row in rows:
            increments.setdefault(row[1], rng.randrange(1, 15))
            row[2] += increments[row[1]]
            row[0] += suffix
            row[1] += suffix
        rows.extend([["seed-" + suffix, "event-" + suffix, 50, 1, True, True],
                     ["seed-" + suffix, "event-" + suffix, 50, 2, False, False]])
    else:
        aliases = {}
        increments: dict[str, int] = {}
        for row in rows:
            increments.setdefault(row[1], rng.randrange(1, 20))
            row[5] += increments[row[1]]
            aliases.setdefault(row[1], row[1] + suffix)
            row[1] = aliases[row[1]]
            row[2] += suffix
            if row[3] is not None:
                row[3] += suffix
            row[4] += suffix
            row[7] = row[7].replace("@", f"-{suffix}@")
        rows.extend([[3, "seed-" + suffix, "tenant-" + suffix, "tenant-" + suffix,
                      "tenant-" + suffix, 25, True, "seed@example.test", False]])
    return rows


def _grading(slug: str, answer: str, mission: dict, *, seed: str | None) -> tuple[dict, list[str], list[list]]:
    if mission.get("slug") != slug or mission.get("generator_version") != EVALUATOR_TYPE:
        raise ValueError("The Hard capstone contract is unavailable.")
    plan = _parse(slug, answer)
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    columns, rows = simulate(slug, plan, mission["rows"])
    expected = simulate(slug, reference, mission["rows"])
    output_contract = columns == expected[0]
    public = output_contract and rows == expected[1] and plan == reference
    evaluation_seed = seed or secrets.token_hex(32)
    protected = all(simulate(slug, plan, generate_fixture(slug, f"{evaluation_seed}:{index}")) ==
                    simulate(slug, reference, generate_fixture(slug, f"{evaluation_seed}:{index}"))
                    for index in range(2)) and plan == reference
    return {"public_example": public, "protected_cases": protected,
            "output_contract": output_contract, "safe_execution": True}, columns, rows


def grade(slug: str, answer: str, *, seed: str | None, mission: dict) -> dict:
    checks, columns, rows = _grading(slug, answer, mission, seed=seed)
    passed = all(checks.values())
    score = sum(points for name, points in (("public_example", 40),
                ("protected_cases", 30), ("output_contract", 20), ("safe_execution", 10))
                if checks[name])
    if passed:
        feedback = "Public and seeded capstone simulations passed. The plan preserved the declared engineering invariants."
    else:
        submitted = _parse(slug, answer).model_dump()
        mismatched = [name for name, value in mission["reference_config"].items()
                      if submitted[name] != value]
        feedback = ("Public simulation differs. " if not checks["public_example"] else "Public simulation passed. ")
        feedback += ("Seeded incident cases differ. " if not checks["protected_cases"] else "Seeded incident cases passed. ")
        if mismatched:
            feedback += "Review policy fields: " + ", ".join(mismatched) + ". "
        feedback += mission["feedback_guidance"]
    result = {"mode": "submit", "score": score, "passed": passed,
              "feedback": feedback[:1000], "criteria": checks, "columns": columns,
              "rows": rows[:50], "runtime_ms": 0, "xp_awarded": 0}
    return ConfigSubmissionOutcome.model_validate(result).model_dump(exclude={"runtime_ms", "xp_awarded"})


def practice(mission: dict, answer: str, *, tests: bool = False) -> dict:
    slug = mission["slug"]
    plan = _parse(slug, answer)
    columns, rows = simulate(slug, plan, mission["rows"])
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    passed = (columns, rows) == simulate(slug, reference, mission["rows"]) and plan == reference
    result = {"mode": "tests" if tests else "run", "score": None,
              "passed": passed if tests else None,
              "feedback": "Public simulation checked." if tests else "Public simulation executed.",
              "criteria": {"public_example": passed} if tests else {},
              "columns": columns, "rows": rows[:200], "runtime_ms": 0, "xp_awarded": 0}
    return ConfigPracticeOutcome.model_validate(result).model_dump()


def _table(name: str, columns: list[tuple[str, str, str]], rows: list[list]) -> dict:
    return {"table": name, "columns": [
        {"name": field, "type": kind, "description": description}
        for field, kind, description in columns], "rows": rows}


def _mission(slug: str, title: str, context: str, task: str, table: dict,
             reference: dict, starter: dict, hints: list[str], guidance: str) -> dict:
    plan = _parse(slug, json.dumps(reference))
    columns, rows = simulate(slug, plan, table["rows"])
    return {
        "slug": slug, "version": 1, "title": title, "category": "Production engineering",
        "difficulty": "Senior Engineer", "difficulty_rank": 4,
        "estimated_minutes": 90, "xp_reward": 320,
        "xp_policy": "320 XP once per verified passing mission version; public runs, failed submissions, and duplicate submissions grant no XP.",
        "summary": task, "business_context": context, "problem_statement": task,
        "requirements": [task, f"Return {', '.join(columns)} in that order.",
                         "Use the bounded JSON fields in the starter plan."],
        "acceptance_criteria": ["Match the public and two seeded protected simulations.",
                                "Preserve lineage, correctness, and operational limits stated in the task.",
                                "Reject unknown JSON fields and out-of-range values."],
        "resource_constraints": "Strict bounded JSON; deterministic in-memory simulation; no learner code or external resource execution.",
        "table": table["table"], "columns": table["columns"], "rows": table["rows"],
        "tables": [table], "expected_columns": columns, "expected_rows": rows,
        "reference_config": reference, "starter_code": json.dumps(starter, indent=2),
        "hint_levels": hints, "feedback_guidance": guidance,
        "generator_version": EVALUATOR_TYPE, "evaluator_type": EVALUATOR_TYPE,
    }


HARD_CAPSTONE_MISSIONS = [
    _mission(
        "arena-h071", "End-to-End Retail Lakehouse",
        "A retailer combines order and payment source deliveries. Retries repeat raw IDs, corrections carry higher versions, and malformed amounts must remain auditable. The Gold order ledger must reconcile with payments and retain source lineage.",
        "Build an append-only Bronze, deduplicate Silver by raw record ID and latest version, quarantine invalid rows, and materialize order-grain Gold with payment reconciliation and source lineage.",
        _table("retail_source_deliveries", [("source", "VARCHAR", "Order or payment stream."),
            ("order_id", "VARCHAR", "Stable order identity."), ("source_record_id", "VARCHAR", "Raw delivery identity."),
            ("customer_id", "VARCHAR", "Customer business key."), ("amount_cents", "INTEGER", "Source amount."),
            ("valid", "BOOLEAN", "Source contract validation."), ("version", "INTEGER", "Correction version.")],
            [["order", "o1", "ord1", "c1", 100, True, 1],
             ["order", "o1", "ord1", "c1", 120, True, 2],
             ["payment", "o1", "pay1", "c1", 120, True, 1],
             ["order", "o2", "ord2", "c1", 80, True, 1],
             ["payment", "o2", "pay2", "c1", 80, True, 1],
             ["order", "o3", "ord3", "c2", None, False, 1]]),
        {"bronze_mode": "append_only", "silver_key": "source_record_id", "invalid_action": "quarantine",
         "gold_grain": "order", "reconcile_payments": True, "preserve_lineage": True},
        {"bronze_mode": "overwrite", "silver_key": "order_id", "invalid_action": "drop",
         "gold_grain": "customer", "reconcile_payments": False, "preserve_lineage": False},
        ["Bronze keeps every delivery, including corrections and bad records.",
         "Silver selects the latest version for each source record identity.",
         "Quarantine invalid amounts with evidence rather than silently dropping them.",
         "Gold uses order grain, then compares each order amount with its payments.",
         "Retain raw source IDs so Finance can trace every Gold row."],
        "Review Bronze retention, Silver identity, quarantine, Gold grain, reconciliation, and lineage."),
    _mission(
        "arena-h075", "Real-Time Fraud Feature Pipeline",
        "A card issuer scores transactions at authorization time. Arrival can lag event time, retransmissions reuse transaction IDs, and a current or future transaction must never leak into its own historical feature window.",
        "Compute 30-minute event-time account features with point-in-time exclusion, deduplicate retransmissions, and correct late arrivals rather than dropping them.",
        _table("card_transactions", [("transaction_id", "VARCHAR", "Logical transaction ID."),
            ("account_id", "VARCHAR", "Account business key."), ("event_at", "TIMESTAMP", "Authorization event time."),
            ("arrival_at", "TIMESTAMP", "Worker receipt time."), ("amount_cents", "INTEGER", "Synthetic amount."),
            ("risk_flag", "BOOLEAN", "Prior known risk indicator.")],
            [["t1", "a1", "2026-11-01T10:00:00Z", "2026-11-01T10:01:00Z", 30, False],
             ["t2", "a1", "2026-11-01T10:10:00Z", "2026-11-01T10:11:00Z", 45, True],
             ["t3", "a1", "2026-11-01T10:05:00Z", "2026-11-01T10:25:00Z", 20, False],
             ["t2", "a1", "2026-11-01T10:10:00Z", "2026-11-01T10:26:00Z", 45, True],
             ["t4", "a2", "2026-11-01T10:35:00Z", "2026-11-01T10:36:00Z", 90, False],
             ["t5", "a1", "2026-11-01T10:40:00Z", "2026-11-01T10:41:00Z", 35, False]]),
        {"time_basis": "event_time", "lookback_minutes": 30, "point_in_time": True,
         "exclude_current": True, "deduplicate_ids": True, "late_action": "correct"},
        {"time_basis": "arrival_time", "lookback_minutes": 60, "point_in_time": False,
         "exclude_current": False, "deduplicate_ids": False, "late_action": "drop"},
        ["Features must use authorization time, not arrival time.",
         "Apply a bounded 30-minute lookback per account.",
         "Exclude the current transaction and events later than its event time.",
         "Retransmitted transaction IDs must contribute only once.",
         "A late arrival can correct a prior event-time feature window."],
        "Review event time, lookback, point-in-time boundaries, deduplication, and late correction."),
    _mission(
        "arena-h095", "Cloud Cost and Capacity Crisis",
        "A reporting platform has a fixed synthetic budget and morning deadlines. Transient failures require one safe retry; priority workloads must finish first. Compact storage reduces the simulated cost footprint.",
        "Autoscale to four workers, schedule by priority, compact storage, retry transient work, and enforce the 160-unit budget while meeting feasible deadlines.",
        _table("capacity_jobs", [("job_id", "VARCHAR", "Reporting job."),
            ("priority", "INTEGER", "Lower number is more urgent."), ("work_units", "INTEGER", "Synthetic compute units."),
            ("deadline_minute", "INTEGER", "Minutes from incident start."), ("transient_failure", "BOOLEAN", "One retryable failure."),
            ("storage_gb", "INTEGER", "Synthetic retained data size.")],
            [["rebuild-gold", 1, 16, 8, True, 4], ["replay-raw", 3, 12, 20, False, 6],
             ["audit-finance", 2, 8, 12, False, 2], ["defer-backfill", 4, 80, 45, False, 30]]),
        {"scaling": "autoscale", "workers": 4, "scheduling": "priority",
         "storage": "compact", "retry_transient": True, "enforce_budget": True},
        {"scaling": "fixed", "workers": 1, "scheduling": "fifo",
         "storage": "raw", "retry_transient": False, "enforce_budget": False},
        ["Urgent jobs should consume capacity before lower-priority replay.",
         "Autoscaling reduces job duration within the worker cap.",
         "Retry the transient worker failure once, then account for its cost.",
         "Compact storage has a lower synthetic cost than raw retention.",
         "Enforce the budget while checking per-job finish deadlines."],
        "Review scheduling priority, bounded workers, retry, storage cost, and budget enforcement."),
    _mission(
        "arena-h096", "E-Commerce Peak Traffic Simulation",
        "A checkout event stream surges during a promotion. Duplicate deliveries and a crash can inflate revenue; an overloaded batch needs queued replay without data loss.",
        "Partition by event ID, use four workers, queue and replay overflow, deduplicate event IDs, and checkpoint only after a committed event.",
        _table("checkout_events", [("event_id", "VARCHAR", "Logical checkout event."),
            ("customer_id", "VARCHAR", "Customer business key."), ("amount_cents", "INTEGER", "Checkout amount."),
            ("arrival_batch", "INTEGER", "Synthetic arrival interval."), ("worker_crash", "BOOLEAN", "Crash after delivery.")],
            [["e1", "c1", 40, 1, False], ["e2", "c1", 60, 1, True], ["e2", "c1", 60, 1, False],
             ["e3", "c2", 30, 1, False], ["e4", "c3", 20, 1, False], ["e5", "c4", 10, 1, False],
             ["e6", "c5", 15, 1, False], ["e7", "c6", 25, 1, False], ["e8", "c7", 35, 1, False],
             ["e9", "c8", 45, 2, False]]),
        {"partition_key": "event_id", "workers": 4, "backpressure": "queue",
         "deduplicate_ids": True, "checkpoint_order": "after_commit", "replay_overflow": True},
        {"partition_key": "customer_id", "workers": 1, "backpressure": "drop",
         "deduplicate_ids": False, "checkpoint_order": "before_commit", "replay_overflow": False},
        ["Partition on stable event identity to spread the burst.",
         "The worker count bounds per-batch processing capacity.",
         "Queue overflow and drain it in the next available interval.",
         "Deduplicate repeated event IDs before durable writes.",
         "Checkpoint after commit so a crash can safely replay."],
        "Review partitioning, capacity, queued replay, idempotency, and checkpoint order."),
    _mission(
        "arena-h098", "Financial Data Warehouse Capstone",
        "A finance warehouse receives journal lines, revised entries, and account classification changes. Auditors need a balanced journal, line-level facts, historical dimension versions, posting dates, and source lineage.",
        "Keep journal-line grain, latest corrections, Type 2 account history, posted dates, journal reconciliation, and line provenance.",
        _table("journal_deliveries", [("journal_id", "VARCHAR", "Balanced journal identity."),
            ("line_id", "VARCHAR", "Stable line identity."), ("account_id", "VARCHAR", "Account business key."),
            ("account_class", "VARCHAR", "Historical account classification."),
            ("posted_date", "DATE", "Business accounting date."), ("loaded_date", "DATE", "Ingest date."),
            ("signed_cents", "INTEGER", "Debit positive, credit negative."), ("revision", "INTEGER", "Source correction version.")],
            [["j1", "l1", "cash", "asset", "2026-11-01", "2026-11-03", 100, 1],
             ["j1", "l1", "cash", "current_asset", "2026-11-01", "2026-11-04", 120, 2],
             ["j1", "l2", "revenue", "income", "2026-11-01", "2026-11-03", -120, 1],
             ["j2", "l3", "expense", "operating", "2026-11-02", "2026-11-05", 50, 1],
             ["j2", "l4", "cash", "current_asset", "2026-11-02", "2026-11-05", -50, 1]]),
        {"fact_grain": "journal_line", "account_history": "type2", "revision_policy": "latest",
         "date_basis": "posted", "reconcile_journals": True, "preserve_lineage": True},
        {"fact_grain": "journal", "account_history": "overwrite", "revision_policy": "first",
         "date_basis": "loaded", "reconcile_journals": False, "preserve_lineage": False},
        ["The fact grain is each stable journal line, not the entire journal.",
         "Select the latest revision of a line before aggregation.",
         "Preserve historical account classification versions.",
         "Compare debits and credits for every journal on posted date.",
         "Keep source line IDs available for audit traceability."],
        "Review fact grain, corrections, Type 2 history, dates, balance, and provenance."),
    _mission(
        "arena-h099", "Production Data Platform SRE Challenge",
        "A worker crashes during a batch. A restarted worker takes a newer lease while the stale process may still report output. Recovery must avoid duplicate durable rows and clean temporary resources with an audit trail.",
        "Replay after restart, checkpoint after commit, write idempotently, fence stale workers by epoch, audit recovery, and clean orphaned resources.",
        _table("worker_attempts", [("job_id", "VARCHAR", "Pipeline job."),
            ("event_id", "VARCHAR", "Logical output identity."), ("amount_cents", "INTEGER", "Synthetic output amount."),
            ("lease_epoch", "INTEGER", "Monotonic worker lease epoch."), ("crashed", "BOOLEAN", "Attempt interrupted before checkpoint."),
            ("orphan_resource", "BOOLEAN", "Temporary resource left by attempt.")],
            [["job-a", "e1", 100, 1, True, True], ["job-a", "e5", 25, 1, False, False],
             ["job-a", "e1", 100, 2, False, False], ["job-a", "e2", 50, 2, False, False],
             ["job-b", "e3", 70, 1, False, False], ["job-b", "e3", 70, 1, False, False],
             ["job-c", "e4", 40, 1, True, True]]),
        {"restart": "replay", "checkpoint_order": "after_commit", "idempotent_output": True,
         "fence_stale_worker": True, "audit_recovery": True, "cleanup_orphans": True},
        {"restart": "skip", "checkpoint_order": "before_commit", "idempotent_output": False,
         "fence_stale_worker": False, "audit_recovery": False, "cleanup_orphans": False},
        ["A crash before checkpoint requires replay of uncommitted work.",
         "Only commit a checkpoint after the durable output is written.",
         "Use event identity to make repeated worker attempts idempotent.",
         "Fence attempts from older lease epochs.",
         "Audit recovery and clean temporary resources after restart."],
        "Review replay, checkpoint timing, idempotency, lease fencing, auditing, and cleanup."),
    _mission(
        "arena-h100", "Ultimate Data Engineer Capstone",
        "A multi-tenant event platform receives valid, malformed, duplicate, spoofed, and crash-affected source records. A bounded processing window must enforce security and correctness while exposing audit and lineage evidence.",
        "Quarantine invalid events, deduplicate IDs, authorize with signed tenant claims, mask PII, checkpoint after commit, use four workers, alert failures, and retain source lineage.",
        _table("platform_events", [("batch", "INTEGER", "Arrival window."),
            ("event_id", "VARCHAR", "Logical source event."), ("row_tenant", "VARCHAR", "Owner tenant."),
            ("signed_tenant", "VARCHAR", "Verified identity or null."), ("client_tenant", "VARCHAR", "Untrusted request parameter."),
            ("amount_cents", "INTEGER", "Synthetic amount."), ("valid", "BOOLEAN", "Source validation."),
            ("contact_email", "VARCHAR", "Sensitive contact."), ("crashed", "BOOLEAN", "Worker interruption.")],
            [[1, "e1", "alpha", "alpha", "alpha", 50, True, "a@example.test", False],
             [1, "e1", "alpha", "alpha", "alpha", 50, True, "a@example.test", False],
             [1, "e2", "alpha", "alpha", "alpha", 25, False, "b@example.test", False],
             [1, "e3", "beta", "alpha", "beta", 80, True, "c@example.test", False],
             [2, "e4", "beta", "beta", "beta", 40, True, "d@example.test", True],
             [2, "e5", "alpha", None, "alpha", 30, True, "e@example.test", False]]),
        {"invalid_action": "quarantine", "deduplicate_ids": True, "tenant_source": "signed_claim",
         "mask_pii": True, "checkpoint_order": "after_commit", "workers": 4,
         "alert_failures": True, "preserve_lineage": True},
        {"invalid_action": "drop", "deduplicate_ids": False, "tenant_source": "client_parameter",
         "mask_pii": False, "checkpoint_order": "before_commit", "workers": 1,
         "alert_failures": False, "preserve_lineage": False},
        ["Quarantine malformed source records with an alert.",
         "Deduplicate logical IDs before materialization.",
         "Only signed claims may authorize tenant data; mask sensitive contacts.",
         "Checkpoint after durable commit within bounded worker capacity.",
         "Retain lineage for accepted events and alert on failures."],
        "Review validation, identity, privacy, replay, capacity, alerts, and lineage."),
]
