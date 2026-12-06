"""Deterministic, bounded Hard incident labs for the development catalog.

Submitted JSON selects simulator policies. It is never executed as code and it
never touches a production pipeline, database, credential, or filesystem.
"""

from __future__ import annotations

import json
import secrets
from random import Random
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.arena.declarative_medium import (
    ConfigPracticeOutcome, ConfigSubmissionInput, ConfigSubmissionOutcome,
)


EVALUATOR_TYPE = "hard-pipeline-v1"


class DisasterRecoveryPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    checkpoint_source: Literal["committed", "latest"]
    replay_mode: Literal["from_checkpoint", "skip_replay"]
    write_mode: Literal["upsert", "append"]
    verify_manifest: bool
    publish_after_validation: bool


class CorruptionRecoveryPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    recovery_mode: Literal["raw_replay", "snapshot_copy"]
    verify_hashes: bool
    quarantine_unrecoverable: bool
    rebuild_downstream: bool
    retain_lineage: bool


class CostPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    partition_pruning: bool
    materialization: Literal["selective", "full"]
    file_compaction: bool
    cold_tier_after_days: int = Field(ge=30, le=180)
    enforce_budget: bool


class SkewPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    detect_hot_keys: bool
    salt_hot_keys: bool
    salt_buckets: int = Field(ge=1, le=8)
    preserve_join_keys: bool
    rebalance_small_keys: bool


class PartitionRecoveryPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    inventory_source: Literal["object_manifest", "catalog"]
    recovery_mode: Literal["replay_missing", "ignore_missing"]
    checksum_validation: bool
    deduplicate_rows: bool
    atomic_publish: bool


class QualityIncidentPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    threshold_policy: Literal["contract", "baseline"]
    root_cause_action: Literal["quarantine_bad_source", "recompute_metric"]
    backfill_window: Literal["all_affected", "latest_only"]
    verify_downstream: bool
    incident_audit: bool


_PLAN_TYPES: dict[str, type[BaseModel]] = {
    "arena-h079": DisasterRecoveryPlan,
    "arena-h081": CorruptionRecoveryPlan,
    "arena-h082": CostPlan,
    "arena-h083": SkewPlan,
    "arena-h092": PartitionRecoveryPlan,
    "arena-h093": QualityIncidentPlan,
}


def _parse(slug: str, answer: str) -> BaseModel:
    schema = _PLAN_TYPES.get(slug)
    if schema is None:
        raise ValueError("The Hard incident evaluator is unavailable for this mission.")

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


def _disaster(plan: DisasterRecoveryPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    durable: list[list] = []
    for delivery_id, order_id, version, amount, phase, manifest_ok in cases:
        if phase == "crash" and plan.checkpoint_source != "committed":
            continue
        if phase == "replay" and plan.replay_mode != "from_checkpoint":
            continue
        if not manifest_ok and plan.verify_manifest:
            continue
        row = [order_id, version, amount,
               "validated" if plan.publish_after_validation else "unverified"]
        if plan.write_mode == "upsert":
            previous = next((old for old in durable if old[0] == order_id), None)
            if previous is not None:
                if previous[1] > version:
                    continue
                durable.remove(previous)
        durable.append(row)
    return ["order_id", "version", "amount_cents", "publish_state"], sorted(durable)


def _corruption(plan: CorruptionRecoveryPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    output = []
    for record_id, snapshot_value, raw_value, snapshot_ok, raw_ok, downstream_value in cases:
        value = raw_value if plan.recovery_mode == "raw_replay" else snapshot_value
        valid = raw_ok if plan.recovery_mode == "raw_replay" else snapshot_ok
        if not plan.verify_hashes:
            valid = True
        status = ("recovered" if valid else
                  "quarantined" if plan.quarantine_unrecoverable else "accepted_invalid")
        published_value = value if status != "quarantined" else None
        downstream = (published_value if plan.rebuild_downstream else downstream_value)
        lineage = ("raw:" if plan.recovery_mode == "raw_replay" else "snapshot:") + record_id
        output.append([record_id, status, published_value, downstream,
                       lineage if plan.retain_lineage else None])
    return ["record_id", "status", "restored_value", "downstream_value", "lineage"], sorted(output)


def _cost(plan: CostPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    output = []
    for workload_id, scanned_gb, selectivity_pct, files, retention_days, storage_gb, budget in cases:
        scan = scanned_gb * selectivity_pct // 100 if plan.partition_pruning else scanned_gb
        query = scan * (1 if plan.materialization == "selective" else 2)
        query += (files + 9) // 10 if plan.file_compaction else files
        hot_days = min(retention_days, plan.cold_tier_after_days)
        storage = (storage_gb * hot_days * 10 +
                   storage_gb * (retention_days - hot_days) * 2) // retention_days
        total = query + storage
        status = ("budget_met" if total <= budget else "budget_exceeded") if plan.enforce_budget else "unchecked"
        output.append([workload_id, query, storage, total, status])
    return ["workload_id", "query_units", "storage_units", "total_units", "budget_status"], sorted(output)


def _skew(plan: SkewPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    total = sum(row[1] for row in cases)
    workers = max(row[2] for row in cases)
    ideal = max(1, (total + workers - 1) // workers)
    output = []
    for key, frequency, _workers, join_rows in cases:
        hot = plan.detect_hot_keys and frequency > ideal * 2
        buckets = plan.salt_buckets if hot and plan.salt_hot_keys else 1
        peak = (frequency + buckets - 1) // buckets
        if not plan.rebalance_small_keys and not hot:
            peak += ideal
        joined = join_rows if plan.preserve_join_keys else join_rows * buckets
        output.append([key, hot, buckets, peak, joined])
    return ["join_key", "hot_key", "salt_buckets", "peak_partition_rows", "joined_rows"], sorted(output)


def _partitions(plan: PartitionRecoveryPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    output = []
    for partition, manifest_rows, actual_rows, replay_rows, checksum_ok, duplicates in cases:
        expected = manifest_rows if plan.inventory_source == "object_manifest" else actual_rows
        rows = actual_rows
        if plan.checksum_validation and not checksum_ok:
            rows = replay_rows if plan.recovery_mode == "replay_missing" else actual_rows
        elif rows < expected and plan.recovery_mode == "replay_missing":
            rows += replay_rows
        if plan.deduplicate_rows:
            rows -= duplicates
        complete = rows == expected and (checksum_ok or plan.checksum_validation and
                                         plan.recovery_mode == "replay_missing")
        state = ("published" if complete else "held") if plan.atomic_publish else "published_unverified"
        output.append([partition, expected, rows, complete, state])
    return ["partition", "expected_rows", "recovered_rows", "complete", "publish_state"], sorted(output)


def _quality(plan: QualityIncidentPlan, cases: list[list]) -> tuple[list[str], list[list]]:
    output = []
    for batch, source, nulls, total, contract_max, baseline_max, window, downstream_rows in cases:
        threshold = contract_max if plan.threshold_policy == "contract" else baseline_max
        incident = nulls * 100 > total * threshold
        affected = incident and (window != "historical" or plan.backfill_window == "all_affected")
        if affected and plan.root_cause_action == "quarantine_bad_source":
            state, valid = "remediated", total - nulls
        elif incident:
            state, valid = "unresolved", total
        else:
            state, valid = "healthy", total
        downstream = valid if plan.verify_downstream and state != "unresolved" else downstream_rows
        audit = "QUALITY_REMEDIATED" if incident and plan.incident_audit and state == "remediated" else (
            "QUALITY_OPEN" if incident and plan.incident_audit else None)
        output.append([batch, source, state, valid, downstream, audit])
    return ["batch_id", "source_id", "state", "valid_rows", "downstream_rows", "audit_code"], sorted(output)


def simulate(slug: str, plan: BaseModel, cases: list[list]) -> tuple[list[str], list[list]]:
    if len(cases) > 40:
        raise ValueError("The lab fixture exceeds its bounded case limit.")
    if slug == "arena-h079" and isinstance(plan, DisasterRecoveryPlan):
        return _disaster(plan, cases)
    if slug == "arena-h081" and isinstance(plan, CorruptionRecoveryPlan):
        return _corruption(plan, cases)
    if slug == "arena-h082" and isinstance(plan, CostPlan):
        return _cost(plan, cases)
    if slug == "arena-h083" and isinstance(plan, SkewPlan):
        return _skew(plan, cases)
    if slug == "arena-h092" and isinstance(plan, PartitionRecoveryPlan):
        return _partitions(plan, cases)
    if slug == "arena-h093" and isinstance(plan, QualityIncidentPlan):
        return _quality(plan, cases)
    raise ValueError("The Hard incident evaluator is unavailable for this mission.")


def generate_fixture(slug: str, seed: str) -> list[list]:
    mission = next((item for item in HARD_INCIDENT_MISSIONS if item["slug"] == slug), None)
    if mission is None:
        raise ValueError("The Hard incident fixture generator is unavailable.")
    rng = Random(f"{EVALUATOR_TYPE}:{slug}:{seed}")
    suffix = f"{rng.getrandbits(32):08x}"
    rows = [list(row) for row in mission["tables"][0]["rows"]]
    if slug == "arena-h079":
        for row in rows:
            row[0] += suffix
            row[1] += suffix
            row[3] += rng.randrange(1, 90)
        rows += [["seed-replay-" + suffix, "seed-order-" + suffix, 2, 250, "replay", True]]
    elif slug == "arena-h081":
        for row in rows:
            row[0] += suffix
            row[1] += rng.randrange(1, 90)
            row[2] += rng.randrange(1, 90)
        rows += [["seed-corrupt-" + suffix, 210, 205, False, True, 210]]
    elif slug == "arena-h082":
        for row in rows:
            row[0] += suffix
            row[1] += rng.randrange(10, 90)
            row[5] += rng.randrange(1, 20)
        rows += [["seed-cost-" + suffix, 480, 10, 80, 360, 60, 510]]
    elif slug == "arena-h083":
        for row in rows:
            row[0] += suffix
            row[1] += rng.randrange(1, 60)
        rows += [["seed-hot-" + suffix, 1100, 8, 600]]
    elif slug == "arena-h092":
        for index, row in enumerate(rows):
            row[0] += suffix
            row[1] += rng.randrange(1, 20)
            if row[4]:
                if row[5]:
                    row[2] = row[1] + row[5]
                else:
                    original = mission["tables"][0]["rows"][index]
                    row[2] = row[1] - (original[1] - original[2])
                row[3] = max(0, row[1] - row[2])
            else:
                row[2] += rng.randrange(1, 20)
                row[3] = row[1]
        rows += [["seed-missing-" + suffix, 100, 60, 40, True, 0]]
    else:
        for row in rows:
            row[0] += suffix
            row[1] += suffix
            row[3] += rng.randrange(1, 40)
        rows += [["seed-quality-" + suffix, "partner-" + suffix, 18, 100, 5, 25,
                  "historical", 100]]
    return rows


def _grading(slug: str, answer: str, mission: dict, seed: str | None) -> tuple[dict, list[str], list[list]]:
    if mission.get("slug") != slug or mission.get("generator_version") != EVALUATOR_TYPE:
        raise ValueError("The Hard incident contract is unavailable.")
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
    checks, columns, rows = _grading(slug, answer, mission, seed)
    passed = all(checks.values())
    score = sum(points for name, points in (("public_example", 40),
                ("protected_cases", 30), ("output_contract", 20), ("safe_execution", 10))
                if checks[name])
    if passed:
        feedback = "Public and seeded incident simulations passed; recovery and evidence invariants held."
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
              "feedback": feedback[:1000], "criteria": checks,
              "columns": columns, "rows": rows[:50], "runtime_ms": 0, "xp_awarded": 0}
    return ConfigSubmissionOutcome.model_validate(result).model_dump(exclude={"runtime_ms", "xp_awarded"})


def practice(mission: dict, answer: str, *, tests: bool = False) -> dict:
    slug = mission["slug"]
    plan = _parse(slug, answer)
    columns, rows = simulate(slug, plan, mission["tables"][0]["rows"])
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    expected = simulate(slug, reference, mission["tables"][0]["rows"])
    passed = (columns, rows) == expected and plan == reference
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
             reference_config: dict, starter_config: dict, hints: list[str], guidance: str) -> dict:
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
                                "Preserve incident recovery, completeness, and audit invariants.",
                                "Reject unknown plan fields and out-of-range values."],
        "resource_constraints": "Strict bounded JSON; deterministic in-memory simulation; no learner code or external resource execution.",
        "table": table["table"], "columns": table["columns"], "rows": table["rows"],
        "tables": [table], "expected_columns": columns, "expected_rows": rows,
        "reference_config": reference_config,
        "starter_code": json.dumps(starter_config, indent=2),
        "hint_levels": hints, "feedback_guidance": guidance,
        "generator_version": EVALUATOR_TYPE, "evaluator_type": EVALUATOR_TYPE,
    }


HARD_INCIDENT_MISSIONS = [
    _mission(
        "arena-h079", "Production Pipeline Disaster Recovery",
        "A checkout export failed between writing an order correction and committing its checkpoint. A replay delivery and a damaged manifest entry are present. Finance must see one validated latest value per order after recovery.",
        "Restore from the last committed checkpoint, replay eligible deliveries, upsert by order ID, reject invalid manifests, and publish only validated rows.",
        _table("checkout_recovery_events", [
            ("delivery_id", "VARCHAR", "Unique transport delivery ID."),
            ("order_id", "VARCHAR", "Logical order ID."),
            ("version", "INTEGER", "Monotonic order correction version."),
            ("amount_cents", "INTEGER", "Order amount."),
            ("phase", "VARCHAR", "Committed, crash, or replay delivery."),
            ("manifest_ok", "BOOLEAN", "Source object manifest validation."),
        ], [["d1", "o1", 1, 100, "committed", True],
            ["d2", "o1", 2, 125, "crash", True],
            ["d3", "o1", 2, 125, "replay", True],
            ["d4", "o2", 1, 80, "committed", True],
            ["d5", "o3", 1, 900, "replay", False],
            ["d6", "o4", 1, 45, "replay", True],
            ["d7", "o5", 1, 55, "crash", True]]),
        {"checkpoint_source": "committed", "replay_mode": "from_checkpoint",
         "write_mode": "upsert", "verify_manifest": True, "publish_after_validation": True},
        {"checkpoint_source": "latest", "replay_mode": "skip_replay",
         "write_mode": "append", "verify_manifest": False, "publish_after_validation": False},
        ["Identify the last checkpoint whose output commit is durable.",
         "A crashed delivery may be replayed after restart.",
         "Use logical order identity and version to make replay idempotent.",
         "Validate the source object manifest before accepting its row.",
         "Only validated recovered values should be published to Finance."],
        "Check checkpoint durability, replay coverage, logical upsert, manifest validation, and publish ordering."),
    _mission(
        "arena-h081", "Data Corruption Investigation",
        "An hourly customer balance snapshot has a hash mismatch. Raw events still retain valid values for most records; one raw record is also damaged. A downstream ledger copied the stale snapshot and needs reconciliation with lineage evidence.",
        "Replay verified raw values, quarantine records without a valid raw hash, rebuild downstream values, and retain raw lineage for every decision.",
        _table("balance_lineage", [
            ("record_id", "VARCHAR", "Logical balance record."),
            ("snapshot_value", "INTEGER", "Possibly corrupted snapshot value."),
            ("raw_value", "INTEGER", "Replayable raw event value."),
            ("snapshot_hash_ok", "BOOLEAN", "Snapshot integrity check."),
            ("raw_hash_ok", "BOOLEAN", "Raw event integrity check."),
            ("downstream_value", "INTEGER", "Current downstream ledger value."),
        ], [["b1", 105, 100, False, True, 105],
            ["b2", 200, 200, True, True, 200],
            ["b3", 350, 300, False, False, 350],
            ["b4", 425, 400, False, True, 425]]),
        {"recovery_mode": "raw_replay", "verify_hashes": True,
         "quarantine_unrecoverable": True, "rebuild_downstream": True,
         "retain_lineage": True},
        {"recovery_mode": "snapshot_copy", "verify_hashes": False,
         "quarantine_unrecoverable": False, "rebuild_downstream": False,
         "retain_lineage": False},
        ["Start at immutable raw evidence rather than a damaged snapshot.",
         "Verify both candidate value and its hash status.",
         "An invalid raw event cannot safely be recovered as a balance.",
         "Rebuild the downstream ledger from each recovery decision.",
         "Lineage must identify the source used for every restored value."],
        "Review the raw source, hash checks, unrecoverable quarantine, downstream rebuild, and source lineage."),
    _mission(
        "arena-h082", "Warehouse Cost Optimization",
        "The commerce warehouse exceeded its monthly compute and storage envelope. Workload samples include selective date filters, many small files, and long retention. The finance team needs a measured plan that stays within each simulated budget.",
        "Prune filtered scans, materialize only selective results, compact files, tier data after 30 days, and enforce each workload budget.",
        _table("warehouse_cost_workloads", [
            ("workload_id", "VARCHAR", "Representative measured workload."),
            ("scanned_gb", "INTEGER", "Unpruned query scan size."),
            ("selectivity_pct", "INTEGER", "Percent retained by filters."),
            ("small_files", "INTEGER", "Files read before compaction."),
            ("retention_days", "INTEGER", "Days of retained data."),
            ("storage_gb", "INTEGER", "Stored data size."),
            ("budget_units", "INTEGER", "Maximum combined simulated units."),
        ], [["orders", 600, 10, 80, 360, 50, 320],
            ["clicks", 900, 5, 120, 180, 80, 420]]),
        {"partition_pruning": True, "materialization": "selective",
         "file_compaction": True, "cold_tier_after_days": 30, "enforce_budget": True},
        {"partition_pruning": False, "materialization": "full",
         "file_compaction": False, "cold_tier_after_days": 180, "enforce_budget": False},
        ["Measure query and storage units separately.",
         "Date pruning reduces each selective scan.",
         "Small-file compaction reduces query overhead.",
         "Move old retained data to the lower-cost tier after 30 days.",
         "Enforce each workload's combined budget, not just a global average."],
        "Review pruning, materialization, compaction, tier age, and per-workload budget enforcement."),
    _mission(
        "arena-h083", "Data Skew Mitigation",
        "A product engagement join stalls because one promotion key dominates traffic. Other keys must keep their correct join cardinality; a plan should detect the hot key, salt only that key, and distribute smaller keys safely.",
        "Detect hot keys relative to worker capacity, salt them across eight buckets, preserve join cardinality, and rebalance ordinary keys.",
        _table("join_key_profiles", [
            ("join_key", "VARCHAR", "Synthetic product or promotion key."),
            ("frequency", "INTEGER", "Fact rows for the key."),
            ("workers", "INTEGER", "Available join workers."),
            ("join_rows", "INTEGER", "Expected joined row count."),
        ], [["promo-hot", 1600, 8, 1200], ["product-a", 80, 8, 60],
            ["product-b", 50, 8, 40], ["product-c", 30, 8, 20]]),
        {"detect_hot_keys": True, "salt_hot_keys": True, "salt_buckets": 8,
         "preserve_join_keys": True, "rebalance_small_keys": True},
        {"detect_hot_keys": False, "salt_hot_keys": False, "salt_buckets": 1,
         "preserve_join_keys": False, "rebalance_small_keys": False},
        ["Estimate a balanced worker load from total rows and worker count.",
         "Only the promotion key exceeds twice that target.",
         "Salt the hot key across eight worker buckets.",
         "Keep the original join key semantics when spreading a hot key.",
         "Rebalance ordinary keys without inflating their row counts."],
        "Review hot-key detection, bucket count, join-key preservation, and ordinary-key placement."),
    _mission(
        "arena-h092", "Partition Recovery Incident",
        "An object store manifest lists daily invoice partitions, but the catalog has stale counts. One partition lost rows, another has a failed checksum, and a third contains replay duplicates. Month-end reporting needs complete, validated partitions.",
        "Use the object manifest as inventory, replay missing or damaged partitions, remove replay duplicates, verify checksums, and atomically publish only complete partitions.",
        _table("invoice_partition_inventory", [
            ("partition", "VARCHAR", "Invoice business-date partition."),
            ("manifest_rows", "INTEGER", "Expected source manifest row count."),
            ("actual_rows", "INTEGER", "Current partition row count."),
            ("replay_rows", "INTEGER", "Rows available from durable replay."),
            ("checksum_ok", "BOOLEAN", "Current object checksum validation."),
            ("duplicate_rows", "INTEGER", "Replay duplicate count in current partition."),
        ], [["2026-10-01", 100, 100, 0, True, 0],
            ["2026-10-02", 120, 80, 40, True, 0],
            ["2026-10-03", 90, 90, 90, False, 0],
            ["2026-10-04", 60, 65, 0, True, 5]]),
        {"inventory_source": "object_manifest", "recovery_mode": "replay_missing",
         "checksum_validation": True, "deduplicate_rows": True, "atomic_publish": True},
        {"inventory_source": "catalog", "recovery_mode": "ignore_missing",
         "checksum_validation": False, "deduplicate_rows": False,
         "atomic_publish": False},
        ["Inventory from the durable object manifest, not stale catalog counts.",
         "Replay the missing rows for the incomplete date.",
         "A failed checksum requires a full valid replay.",
         "Remove duplicate deliveries before comparing counts.",
         "Publish only after every partition reaches its validated row count."],
        "Review manifest authority, replay completeness, checksum repair, deduplication, and atomic publication."),
    _mission(
        "arena-h093", "Data Quality Incident Command Center",
        "A partner feed spiked in null customer IDs. Its rolling baseline drifted upward, so only the contractual threshold can identify the incident. Old and recent batches reached a downstream customer mart and need an auditable repair.",
        "Apply the contract null-rate threshold, quarantine invalid source rows, backfill all affected batches, verify downstream counts, and audit each incident decision.",
        _table("partner_quality_batches", [
            ("batch_id", "VARCHAR", "Synthetic ingest batch."),
            ("source_id", "VARCHAR", "Partner source."),
            ("null_customer_ids", "INTEGER", "Rows with missing customer ID."),
            ("total_rows", "INTEGER", "Source batch row count."),
            ("contract_max_pct", "INTEGER", "Maximum contractual null percent."),
            ("baseline_max_pct", "INTEGER", "Drifted observed baseline percent."),
            ("window", "VARCHAR", "Historical or latest affected batch."),
            ("downstream_rows", "INTEGER", "Current downstream row count."),
        ], [["old-batch", "partner-x", 14, 100, 5, 20, "historical", 100],
            ["new-batch", "partner-x", 11, 100, 5, 20, "latest", 100],
            ["healthy", "partner-y", 2, 100, 5, 20, "latest", 100]]),
        {"threshold_policy": "contract", "root_cause_action": "quarantine_bad_source",
         "backfill_window": "all_affected", "verify_downstream": True,
         "incident_audit": True},
        {"threshold_policy": "baseline", "root_cause_action": "recompute_metric",
         "backfill_window": "latest_only", "verify_downstream": False,
         "incident_audit": False},
        ["The contractual null-rate limit is independent of a drifted baseline.",
         "Identify both historical and latest affected batches.",
         "Quarantine invalid source rows before rebuilding valid counts.",
         "Reconcile each downstream batch with its valid source rows.",
         "Record an audit decision for every incident batch."],
        "Review the contractual threshold, source quarantine, historical backfill, downstream reconciliation, and audit trail."),
]
