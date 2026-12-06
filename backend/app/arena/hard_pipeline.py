"""Development Hard pipeline simulations over bounded JSON plans and fixtures.

No learner code, shell command, database mutation, or host filesystem operation
is executed. These are deterministic lab simulations, not production runbooks.
"""

from __future__ import annotations

import json
import secrets
from datetime import datetime, timedelta
from random import Random
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.arena.declarative_medium import (
    ConfigPracticeOutcome, ConfigSubmissionInput, ConfigSubmissionOutcome,
)


EVALUATOR_TYPE = "hard-pipeline-v1"


class ExactlyOncePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    idempotency_key: Literal["event_id", "version"]
    write_mode: Literal["upsert", "append"]
    checkpoint_order: Literal["after_commit", "before_commit"]
    restart_mode: Literal["replay_uncommitted", "skip_uncommitted"]
    duplicate_delivery: Literal["ignore", "reapply"]


class WindowPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    time_basis: Literal["event_time", "arrival_time"]
    window_minutes: Literal[10, 15]
    slide_minutes: Literal[5, 10]
    deduplicate_event_ids: bool
    late_event_action: Literal["correct", "drop"]


class WatermarkPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    watermark_delay_minutes: int = Field(ge=0, le=60)
    late_action: Literal["correct", "drop"]
    deduplicate_event_ids: bool
    emit_corrections: bool


class DeadlockPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    repair_feedback_edges: bool
    scheduler: Literal["topological", "source_order"]
    require_all_tasks: bool


class SchemaRecoveryPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    field_mapping: Literal["versioned", "legacy_only"]
    unknown_schema_action: Literal["quarantine", "accept"]
    missing_amount_action: Literal["quarantine", "zero_fill"]
    currency_policy: Literal["usd_only", "accept_any"]
    preserve_raw_lineage: bool
    audit_quarantine: bool


class TenantIsolationPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    tenant_source: Literal["signed_claim", "query_parameter"]
    scope_mode: Literal["request_tenant", "all_rows"]
    unscoped_action: Literal["deny", "allow"]
    mask_sensitive: bool
    audit_denials: bool


_PLAN_TYPES: dict[str, type[BaseModel]] = {
    "arena-h076": ExactlyOncePlan,
    "arena-h077": WindowPlan,
    "arena-h078": WatermarkPlan,
    "arena-h080": SchemaRecoveryPlan,
    "arena-h087": TenantIsolationPlan,
    "arena-h091": DeadlockPlan,
}


def _parse(slug: str, answer: str) -> BaseModel:
    schema = _PLAN_TYPES.get(slug)
    if schema is None:
        raise ValueError("The Hard pipeline evaluator is unavailable for this mission.")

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
            raise ValueError("Configuration must be an object")
        return schema.model_validate(raw)
    except (ValidationError, ValueError, TypeError) as error:
        raise ValueError("Submit a valid, bounded JSON plan matching the mission contract.") from error


def _instant(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def _exactly_once(plan: ExactlyOncePlan, cases: list[list]) -> tuple[list[str], list[list]]:
    durable: list[list] = []

    def apply(row: list) -> None:
        event_id, version, amount, _delivery, _crash = row
        key = event_id if plan.idempotency_key == "event_id" else version
        if plan.write_mode == "upsert":
            prior = next((item for item in durable
                          if (item[0] if plan.idempotency_key == "event_id" else item[1]) == key), None)
            if prior is not None:
                if plan.duplicate_delivery == "ignore" and prior[1] >= version:
                    return
                durable.remove(prior)
        durable.append([event_id, version, amount])

    ordered = sorted(cases, key=lambda row: row[3])
    for row in ordered:
        if row[4] and plan.checkpoint_order == "before_commit":
            continue  # checkpoint advanced before the simulated crash and write
        apply(row)
    if plan.restart_mode == "replay_uncommitted":
        for row in ordered:
            if row[4] or plan.duplicate_delivery == "reapply":
                apply(row)
    rows = sorted(durable, key=lambda row: (row[0], row[1], row[2]))
    return ["event_id", "version", "amount"], rows


def _windows(plan: WindowPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    buckets: dict[datetime, list[int]] = {}
    seen: set[str] = set()
    for event_id, event_at, arrival_at, amount in sorted(cases, key=lambda row: row[2]):
        if plan.deduplicate_event_ids and event_id in seen:
            continue
        seen.add(event_id)
        event = _instant(event_at)
        arrival = _instant(arrival_at)
        if plan.late_event_action == "drop" and arrival - event > timedelta(minutes=10):
            continue
        point = event if plan.time_basis == "event_time" else arrival
        aligned_minute = point.minute - point.minute % plan.slide_minutes
        start = point.replace(minute=aligned_minute, second=0, microsecond=0)
        for offset in range(0, plan.window_minutes, plan.slide_minutes):
            window = start - timedelta(minutes=offset)
            if window <= point < window + timedelta(minutes=plan.window_minutes):
                counts = buckets.setdefault(window, [0, 0])
                counts[0] += 1
                counts[1] += amount
    rows = [[start.isoformat(), counts[0], counts[1]]
            for start, counts in sorted(buckets.items())]
    return ["window_start", "event_count", "total_amount"], rows


def _watermark(plan: WatermarkPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    buckets: dict[datetime, list[int]] = {}
    seen: set[str] = set()
    max_event: datetime | None = None
    for event_id, event_at, arrival_at, amount in sorted(cases, key=lambda row: row[2]):
        if plan.deduplicate_event_ids and event_id in seen:
            continue
        seen.add(event_id)
        event = _instant(event_at)
        late = max_event is not None and event < max_event - timedelta(minutes=plan.watermark_delay_minutes)
        max_event = max(event, max_event) if max_event is not None else event
        if late and plan.late_action == "drop":
            continue
        start = event.replace(minute=event.minute - event.minute % 10, second=0, microsecond=0)
        counts = buckets.setdefault(start, [0, 0, 0])
        counts[0] += 1
        counts[1] += amount
        if late and plan.emit_corrections:
            counts[2] += 1
    rows = [[start.isoformat(), *counts] for start, counts in sorted(buckets.items())]
    return ["window_start", "event_count", "total_amount", "correction_count"], rows


def _deadlock(plan: DeadlockPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    edges = [(source, target) for _, source, target, kind in cases
             if not (plan.repair_feedback_edges and kind == "feedback")]
    tasks = sorted({task for _, source, target, _ in cases for task in (source, target)})
    remaining = set(tasks)
    output: list[list] = []
    source_order = list(dict.fromkeys(task for _, source, target, _ in cases
                                      for task in (source, target)))
    while remaining:
        ready = [task for task in remaining if not any(
            target == task and source in remaining for source, target in edges)]
        if not ready:
            output.extend([task, None, "blocked_cycle"] for task in sorted(remaining))
            break
        task = (sorted(ready)[0] if plan.scheduler == "topological" else
                next(item for item in source_order if item in ready))
        output.append([task, len(output) + 1, "completed"])
        remaining.remove(task)
    if not plan.require_all_tasks:
        output = [row for row in output if row[2] == "completed"]
    return ["task_id", "execution_order", "status"], output


def _schema_recovery(plan: SchemaRecoveryPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    output: list[list] = []
    for source_id, version, legacy_cents, new_cents, currency in cases:
        amount = (legacy_cents if plan.field_mapping == "legacy_only" or version == 1
                  else new_cents)
        reason = ("unknown_schema" if version not in (1, 2) and
                  plan.unknown_schema_action == "quarantine" else
                  "missing_amount" if amount is None and
                  plan.missing_amount_action == "quarantine" else
                  "unsupported_currency" if currency != "USD" and
                  plan.currency_policy == "usd_only" else None)
        if amount is None and plan.missing_amount_action == "zero_fill":
            amount = 0
        output.append([source_id, "quarantined" if reason else "recovered",
                       None if reason else amount,
                       reason if plan.audit_quarantine else None,
                       source_id if plan.preserve_raw_lineage else None])
    return ["source_id", "status", "amount_cents", "quarantine_reason", "raw_source_id"], sorted(output)


def _tenant_isolation(plan: TenantIsolationPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    output: list[list] = []
    for record_id, row_tenant, email, amount, query_tenant, signed_tenant in cases:
        tenant = signed_tenant if plan.tenant_source == "signed_claim" else query_tenant
        allowed = (plan.unscoped_action == "allow" if tenant is None else
                   plan.scope_mode == "all_rows" or tenant == row_tenant)
        exposed = (email.split("@", 1)[0][:1] + "***@" + email.split("@", 1)[1]
                   if allowed and plan.mask_sensitive else email if allowed else None)
        output.append([record_id, "allowed" if allowed else "denied", exposed,
                       amount if allowed else None,
                       "ACCESS_DENIED" if not allowed and plan.audit_denials else None])
    return ["record_id", "access", "email", "amount", "audit_code"], sorted(output)


def simulate(slug: str, plan: BaseModel, cases: list[list]) -> tuple[list[str], list[list]]:
    if len(cases) > 40:
        raise ValueError("The lab fixture exceeds its bounded case limit.")
    if slug == "arena-h076" and isinstance(plan, ExactlyOncePlan):
        return _exactly_once(plan, cases)
    if slug == "arena-h077" and isinstance(plan, WindowPlan):
        return _windows(plan, cases)
    if slug == "arena-h078" and isinstance(plan, WatermarkPlan):
        return _watermark(plan, cases)
    if slug == "arena-h080" and isinstance(plan, SchemaRecoveryPlan):
        return _schema_recovery(plan, cases)
    if slug == "arena-h087" and isinstance(plan, TenantIsolationPlan):
        return _tenant_isolation(plan, cases)
    if slug == "arena-h091" and isinstance(plan, DeadlockPlan):
        return _deadlock(plan, cases)
    raise ValueError("The Hard pipeline evaluator is unavailable for this mission.")


def generate_fixture(slug: str, seed: str) -> list[list]:
    """Generate two replayable private cases with changed identifiers and values."""
    mission = next((item for item in HARD_PIPELINE_MISSIONS if item["slug"] == slug), None)
    if mission is None:
        raise ValueError("The Hard pipeline fixture generator is unavailable.")
    rng = Random(f"{EVALUATOR_TYPE}:{slug}:{seed}")
    suffix = f"{rng.getrandbits(32):08x}"
    rows = [list(row) for row in mission["tables"][0]["rows"]]
    if slug in {"arena-h077", "arena-h078"}:
        aliases = {}
        for row in rows:
            aliases.setdefault(row[0], f"{row[0]}-{suffix}")
            row[0] = aliases[row[0]]
            row[3] += rng.randrange(1, 15)
        rows.append([f"seed-{suffix}", "2026-10-01T09:04:00Z",
                     "2026-10-01T09:35:00Z", rng.randrange(5, 30)])
    elif slug == "arena-h076":
        aliases = {}
        for row in rows:
            aliases.setdefault(row[0], f"{row[0]}-{suffix}")
            row[0] = aliases[row[0]]
            row[2] += rng.randrange(1, 25)
        rows.extend([[f"seed-{suffix}", 1, 40, 20, True],
                     [f"seed-{suffix}", 2, 45, 21, False]])
    elif slug == "arena-h080":
        for row in rows:
            row[0] += "-" + suffix
            for index in (2, 3):
                if row[index] is not None:
                    row[index] += rng.randrange(1, 90)
        rows.extend([[f"seed-v2-{suffix}", 2, None, rng.randrange(100, 900), "USD"],
                     [f"seed-v3-{suffix}", 3, None, rng.randrange(100, 900), "USD"]])
    elif slug == "arena-h087":
        for row in rows:
            row[0] += "-" + suffix
            row[2] = row[2].replace("@", f"-{suffix}@")
            row[3] += rng.randrange(1, 90)
        rows.extend([[f"seed-cross-{suffix}", "tenant-b", f"cross-{suffix}@example.test",
                      75, "tenant-b", "tenant-a"],
                     [f"seed-null-{suffix}", "tenant-a", f"null-{suffix}@example.test",
                      45, "tenant-a", None]])
    else:
        aliases = {}
        for row in rows:
            for index in (1, 2):
                aliases.setdefault(row[index], f"{row[index]}-{suffix}")
                row[index] = aliases[row[index]]
        rows.extend([[f"feedback-{suffix}", f"gold-{suffix}", f"transform-{suffix}", "feedback"],
                     [f"normal-{suffix}", f"transform-{suffix}", f"gold-{suffix}", "required"]])
    return rows


def _grading(slug: str, answer: str, mission: dict, *, seed: str | None) -> tuple[dict, list[str], list[list]]:
    if mission.get("slug") != slug or mission.get("generator_version") != EVALUATOR_TYPE:
        raise ValueError("The Hard pipeline contract is unavailable.")
    plan = _parse(slug, answer)
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    columns, rows = simulate(slug, plan, mission["tables"][0]["rows"])
    expected_columns, expected_rows = simulate(slug, reference, mission["tables"][0]["rows"])
    output_contract = columns == expected_columns
    public = output_contract and rows == expected_rows and plan == reference
    protected = True
    evaluation_seed = seed or secrets.token_hex(32)
    for index in range(2):
        fixture = generate_fixture(slug, f"{evaluation_seed}:{index}")
        protected = protected and simulate(slug, plan, fixture) == simulate(slug, reference, fixture)
    protected = protected and plan == reference
    return {"public_example": public, "protected_cases": protected,
            "output_contract": output_contract, "safe_execution": True}, columns, rows


def grade(slug: str, answer: str, *, seed: str | None, mission: dict) -> dict:
    checks, columns, rows = _grading(slug, answer, mission, seed=seed)
    passed = all(checks.values())
    score = sum(points for name, points in (("public_example", 40),
                ("protected_cases", 30), ("output_contract", 20), ("safe_execution", 10))
                if checks[name])
    if passed:
        feedback = "Public and seeded incident simulations passed. The declared recovery policy preserved the mission invariants."
    else:
        submitted = _parse(slug, answer).model_dump()
        mismatched = [name for name, value in mission["reference_config"].items()
                      if submitted[name] != value]
        feedback = ("Public simulation differs. " if not checks["public_example"] else
                    "Public simulation passed. ")
        feedback += ("Seeded incident cases differ. " if not checks["protected_cases"] else
                     "Seeded incident cases passed. ")
        if mismatched:
            feedback += "Review policy fields: " + ", ".join(mismatched) + ". "
        feedback += mission["feedback_guidance"]
    result = {"mode": "submit", "score": score, "passed": passed,
              "feedback": feedback[:1000],
              "criteria": checks, "columns": columns, "rows": rows[:50],
              "runtime_ms": 0, "xp_awarded": 0}
    return ConfigSubmissionOutcome.model_validate(result).model_dump(exclude={"runtime_ms", "xp_awarded"})


def practice(mission: dict, answer: str, *, tests: bool = False) -> dict:
    slug = mission["slug"]
    plan = _parse(slug, answer)
    columns, rows = simulate(slug, plan, mission["tables"][0]["rows"])
    expected = simulate(slug, _parse(slug, json.dumps(mission["reference_config"])),
                        mission["tables"][0]["rows"])
    passed = (columns, rows) == expected and plan.model_dump() == mission["reference_config"]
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
             reference_config: dict, starter_config: dict, hints: list[str]) -> dict:
    plan = _parse(slug, json.dumps(reference_config))
    columns, rows = simulate(slug, plan, table["rows"])
    return {
        "slug": slug, "version": 1, "title": title, "category": "Production engineering",
        "difficulty": "Senior Engineer", "difficulty_rank": 4,
        "estimated_minutes": 75, "xp_reward": 320,
        "xp_policy": "320 XP once per verified passing mission version; public runs, failed submissions, and duplicate submissions grant no XP.",
        "summary": task, "business_context": context, "problem_statement": task,
        "requirements": [task, f"Return {', '.join(columns)} in that order.",
                         "Use the JSON plan fields in the starter configuration."],
        "acceptance_criteria": ["Match the public simulation and two seeded protected cases.",
                                "Preserve the declared recovery and ordering invariants.",
                                "Reject unknown plan fields and out-of-range values."],
        "resource_constraints": "Strict bounded JSON; deterministic in-memory simulation; no learner code or external resource execution.",
        "table": table["table"], "columns": table["columns"], "rows": table["rows"],
        "tables": [table], "expected_columns": columns, "expected_rows": rows,
        "reference_config": reference_config,
        "starter_code": json.dumps(starter_config, indent=2),
        "hint_levels": hints,
        "feedback_guidance": "Review the incident boundary, idempotency, and ordering rules.",
        "generator_version": EVALUATOR_TYPE, "evaluator_type": EVALUATOR_TYPE,
    }


HARD_PIPELINE_MISSIONS = [
    _mission(
        "arena-h076", "Exactly-Once Processing Simulation",
        "An invoice stream replays deliveries after a worker crash. Event IDs identify logical changes; source versions can revise values, and a checkpoint must not advance before durable commit.",
        "Configure event-ID upserts, checkpoint after commit, and replay of uncommitted deliveries. The resulting durable ledger must retain exactly one latest version per event after crash and duplicate delivery.",
        _table("invoice_deliveries", [
            ("event_id", "VARCHAR", "Logical invoice event key."),
            ("version", "INTEGER", "Monotonic source revision."),
            ("amount", "INTEGER", "Synthetic invoice amount."),
            ("delivery_order", "INTEGER", "Delivery sequence."),
            ("crash_after_write", "BOOLEAN", "Worker crash at this delivery boundary."),
        ], [["e1", 1, 100, 1, False], ["e2", 1, 50, 2, True],
            ["e1", 2, 120, 3, False], ["e2", 1, 50, 4, False]]),
        {"idempotency_key": "event_id", "write_mode": "upsert",
         "checkpoint_order": "after_commit", "restart_mode": "replay_uncommitted",
         "duplicate_delivery": "ignore"},
        {"idempotency_key": "version", "write_mode": "append",
         "checkpoint_order": "before_commit", "restart_mode": "skip_uncommitted",
         "duplicate_delivery": "reapply"},
        ["Treat event ID as the durable identity, while version orders corrections.",
         "An append-only retry duplicates a delivered event.",
         "A checkpoint written before commit can skip a lost row.",
         "Replay the uncertain delivery after restart and deduplicate it.",
         "Inspect final durable rows after both crash and duplicate delivery."],
    ),
    _mission(
        "arena-h077", "Streaming Window Aggregation",
        "A telemetry stream arrives out of order. Operations needs reproducible ten-minute event-time windows emitted every five minutes without counting retransmitted event IDs twice.",
        "Configure event-time sliding windows of ten minutes with a five-minute slide, deduplicate event IDs, and correct late arrivals. Return window start, event count, and total amount ordered by window start.",
        _table("stream_events", [
            ("event_id", "VARCHAR", "Logical event identity."),
            ("event_at", "TIMESTAMP", "UTC business event time."),
            ("arrival_at", "TIMESTAMP", "UTC arrival time."),
            ("amount", "INTEGER", "Synthetic event measure."),
        ], [["e1", "2026-10-01T09:02:00Z", "2026-10-01T09:03:00Z", 10],
            ["e2", "2026-10-01T09:07:00Z", "2026-10-01T09:08:00Z", 20],
            ["e3", "2026-10-01T09:12:00Z", "2026-10-01T09:25:00Z", 15],
            ["e3", "2026-10-01T09:12:00Z", "2026-10-01T09:26:00Z", 15],
            ["e4", "2026-10-01T09:20:00Z", "2026-10-01T09:20:00Z", 5]]),
        {"time_basis": "event_time", "window_minutes": 10, "slide_minutes": 5,
         "deduplicate_event_ids": True, "late_event_action": "correct"},
        {"time_basis": "arrival_time", "window_minutes": 15, "slide_minutes": 10,
         "deduplicate_event_ids": False, "late_event_action": "drop"},
        ["Anchor windows to event time, not arrival time.",
         "A sliding ten-minute window is emitted every five minutes.",
         "Deduplicate retransmissions by logical event ID.",
         "Late events update their event-time windows.",
         "Check half-open boundaries when an event lands exactly on a slide."],
    ),
    _mission(
        "arena-h078", "Out-of-Order Event Recovery",
        "A device feed can deliver a valid event after later timestamps have already advanced the watermark. The analytics output must correct the event-time bucket and show correction evidence.",
        "Use a five-minute watermark delay, deduplicate event IDs, include late events as corrections, and emit a correction count per ten-minute event-time bucket. Return bucket start, event count, total amount, and correction count ordered by bucket.",
        _table("device_events", [
            ("event_id", "VARCHAR", "Logical source event ID."),
            ("event_at", "TIMESTAMP", "UTC event time."),
            ("arrival_at", "TIMESTAMP", "UTC arrival time."),
            ("amount", "INTEGER", "Synthetic sensor measure."),
        ], [["e1", "2026-10-01T09:00:00Z", "2026-10-01T09:00:00Z", 10],
            ["e2", "2026-10-01T09:20:00Z", "2026-10-01T09:21:00Z", 20],
            ["e3", "2026-10-01T09:05:00Z", "2026-10-01T09:30:00Z", 15],
            ["e4", "2026-10-01T09:22:00Z", "2026-10-01T09:32:00Z", 5],
            ["e3", "2026-10-01T09:05:00Z", "2026-10-01T09:33:00Z", 15]]),
        {"watermark_delay_minutes": 5, "late_action": "correct",
         "deduplicate_event_ids": True, "emit_corrections": True},
        {"watermark_delay_minutes": 30, "late_action": "drop",
         "deduplicate_event_ids": False, "emit_corrections": False},
        ["Track the maximum event timestamp seen in arrival order.",
         "An arrival is late when its event time falls behind the delayed watermark.",
         "Keep late events in their original event-time bucket.",
         "Count a correction when a late event changes an already advanced bucket.",
         "Retransmitted event IDs must not inflate totals or correction evidence."],
    ),
    _mission(
        "arena-h080", "Schema Breaking Change Incident",
        "A payment partner renamed its cents field in version 2 while a new version 3 arrived before contract review. Finance needs valid USD records recovered with their raw lineage, and incompatible records quarantined with a reason.",
        "Map the amount field by supported schema version. Recover valid version 1 and 2 USD records, quarantine unknown versions, missing amounts, and non-USD records, preserve raw source IDs, and audit each quarantine. Return one decision per source record.",
        _table("partner_payment_events", [
            ("source_id", "VARCHAR", "Immutable raw delivery ID."),
            ("schema_version", "INTEGER", "Partner contract version."),
            ("gross_amount_cents", "INTEGER", "Version 1 cents field."),
            ("gross_cents", "INTEGER", "Version 2 cents field."),
            ("currency", "VARCHAR", "Source currency."),
        ], [["raw-1", 1, 1250, None, "USD"],
            ["raw-2", 2, None, 1420, "USD"],
            ["raw-3", 3, None, 900, "USD"],
            ["raw-4", 2, None, None, "USD"],
            ["raw-5", 1, 700, None, "EUR"]]),
        {"field_mapping": "versioned", "unknown_schema_action": "quarantine",
         "missing_amount_action": "quarantine", "currency_policy": "usd_only",
         "preserve_raw_lineage": True, "audit_quarantine": True},
        {"field_mapping": "legacy_only", "unknown_schema_action": "accept",
         "missing_amount_action": "zero_fill", "currency_policy": "accept_any",
         "preserve_raw_lineage": False, "audit_quarantine": False},
        ["Separate contract versions before selecting the amount field.",
         "The version 2 rename is compatible when mapped explicitly.",
         "Unknown contracts and missing cents cannot be silently accepted.",
         "Finance reconciliation is USD-only and needs the raw source ID.",
         "Every quarantined record needs an auditable reason."],
    ),
    _mission(
        "arena-h087", "Multi-Tenant Analytics Isolation",
        "An analytics service receives signed tenant claims and client query parameters. A client can spoof the query tenant to ask for another tenant's invoices; permitted views still must mask contact emails and denied reads must be auditable.",
        "Use the signed claim as the tenant source, scope every record to that tenant, deny requests without a claim, mask permitted email addresses, and audit denied reads. Return one access decision for each synthetic invoice request.",
        _table("invoice_access_requests", [
            ("record_id", "VARCHAR", "Synthetic invoice record ID."),
            ("row_tenant", "VARCHAR", "Owner tenant on the invoice."),
            ("contact_email", "VARCHAR", "Sensitive invoice contact."),
            ("amount", "INTEGER", "Synthetic amount in cents."),
            ("query_tenant", "VARCHAR", "Untrusted client-supplied tenant parameter."),
            ("signed_tenant", "VARCHAR", "Verified tenant identity claim, or null."),
        ], [["inv-1", "tenant-a", "asha@example.test", 150, "tenant-a", "tenant-a"],
            ["inv-2", "tenant-b", "ben@example.test", 250, "tenant-b", "tenant-a"],
            ["inv-3", "tenant-a", "mira@example.test", 350, "tenant-a", None],
            ["inv-4", "tenant-b", "lee@example.test", 450, "tenant-a", "tenant-b"]]),
        {"tenant_source": "signed_claim", "scope_mode": "request_tenant",
         "unscoped_action": "deny", "mask_sensitive": True, "audit_denials": True},
        {"tenant_source": "query_parameter", "scope_mode": "all_rows",
         "unscoped_action": "allow", "mask_sensitive": False, "audit_denials": False},
        ["Treat the query parameter as untrusted input.",
         "The signed claim is the tenant authority for access decisions.",
         "Deny cross-tenant and claimless requests before exposing invoice data.",
         "Permitted views still mask contact email addresses.",
         "A denied access needs an audit code without leaking row details."],
    ),
    _mission(
        "arena-h091", "Pipeline Dependency Deadlock",
        "A warehouse DAG has a feedback metadata edge that introduced a cycle. Normal dependency edges are required for correctness; the scheduler must remove only feedback edges and then execute all tasks in valid order.",
        "Remove feedback edges, retain required dependencies, and topologically execute every task. Return task ID, execution order, and status in execution order; no task may remain blocked by a cycle.",
        _table("dependency_edges", [
            ("edge_id", "VARCHAR", "Synthetic dependency edge ID."),
            ("upstream_task", "VARCHAR", "Must complete before downstream."),
            ("downstream_task", "VARCHAR", "Depends on upstream."),
            ("edge_kind", "VARCHAR", "Required or erroneous feedback edge."),
        ], [["d1", "extract", "transform", "required"],
            ["d2", "transform", "gold", "required"],
            ["d3", "gold", "transform", "feedback"],
            ["d4", "load", "audit", "required"],
            ["d5", "audit", "gold", "required"]]),
        {"repair_feedback_edges": True, "scheduler": "topological", "require_all_tasks": True},
        {"repair_feedback_edges": False, "scheduler": "source_order", "require_all_tasks": False},
        ["Find the cycle before scheduling tasks.",
         "Only edges marked feedback are safe to remove.",
         "A topological scheduler runs tasks with no remaining predecessors first.",
         "Retain all required edges so the result preserves lineage order.",
         "Verify every task completed and none is blocked by a cycle."],
    ),
]
