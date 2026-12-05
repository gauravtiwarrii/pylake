"""Bounded, deterministic configuration missions; no learner code is executed.

The public fixtures describe the engineering problem. A submitted JSON object is
parsed into a mission-specific strict type and applied to public and seeded
private fixtures. Reference configurations stay in server-side mission data.
"""

from __future__ import annotations

import json
import secrets
from datetime import date, datetime, time, timedelta, timezone
from random import Random
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator


EVALUATOR_TYPE = "pipeline-config-v1"


class ConfigSubmissionInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    sql: str = Field(min_length=2, max_length=20_000)


class ConfigCriteria(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    public_example: bool
    protected_cases: bool
    output_contract: bool
    safe_execution: bool


class ConfigSubmissionOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["submit"]
    score: int = Field(ge=0, le=100)
    passed: bool
    feedback: str = Field(max_length=1000)
    criteria: ConfigCriteria
    columns: list[str] = Field(max_length=20)
    rows: list[list] = Field(max_length=50)
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent_grading(self):
        checks = self.criteria
        expected_pass = all((checks.public_example, checks.protected_cases,
                             checks.output_contract, checks.safe_execution))
        expected_score = (40 if checks.public_example else 0) + (30 if checks.protected_cases else 0) + (20 if checks.output_contract else 0) + (10 if checks.safe_execution else 0)
        if self.passed != expected_pass or self.score != expected_score:
            raise ValueError("Inconsistent configuration grading result")
        return self


class ConfigPracticeOutcome(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    mode: Literal["run", "tests"]
    score: None
    passed: bool | None
    feedback: str = Field(max_length=1000)
    criteria: dict[str, bool]
    columns: list[str] = Field(max_length=20)
    rows: list[list] = Field(max_length=200)
    runtime_ms: int = Field(ge=0)
    xp_awarded: Literal[0]

    @model_validator(mode="after")
    def consistent_practice(self):
        if self.mode == "run" and (self.passed is not None or self.criteria):
            raise ValueError("Run mode cannot grade")
        if self.mode == "tests" and self.passed is None:
            raise ValueError("Tests mode requires a result")
        return self


class RetryPolicy(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    max_attempts: int = Field(ge=1, le=6)
    retry_on: list[Literal["transient", "rate_limit", "validation", "auth"]] = Field(max_length=4)
    initial_delay_seconds: int = Field(ge=0, le=120)
    backoff: Literal["constant", "exponential"]

    @model_validator(mode="after")
    def unique_errors(self):
        if len(self.retry_on) != len(set(self.retry_on)):
            raise ValueError("Retry error classes must be unique")
        return self


class PartitionPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    partition_by: Literal["event_date", "customer_id", "event_id"]
    grain: Literal["day", "month", "year"]
    cluster_by: Literal["region", "customer_id"] | None
    target_file_mb: int = Field(ge=16, le=512)


class SchedulePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    timezone: str = Field(min_length=1, max_length=64)
    local_hour: int = Field(ge=0, le=23)
    local_minute: int = Field(ge=0, le=59)
    weekdays: list[int] = Field(min_length=1, max_length=7)
    catchup: bool
    max_concurrent_runs: int = Field(ge=1, le=8)

    @model_validator(mode="after")
    def valid_schedule(self):
        if len(set(self.weekdays)) != len(self.weekdays) or any(day < 0 or day > 6 for day in self.weekdays):
            raise ValueError("weekdays must be unique integers from 0 (Monday) to 6")
        try:
            ZoneInfo(self.timezone)
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise ValueError("Unknown IANA timezone") from error
        return self


class BronzePlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    write_mode: Literal["append_only", "overwrite"]
    preserve_raw: bool
    capture_source_uri: bool
    capture_ingested_at: bool
    invalid_payload: Literal["quarantine", "drop", "coerce"]


class BatchPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    write_mode: Literal["append", "upsert"]
    key_field: Literal["event_id", "source_version"]
    checkpoint_after_commit: bool
    replay_on_restart: bool


class StarSchemaPlan(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    fact_grain: Literal["order_line", "order", "customer"]
    customer_dimension_key: Literal["customer_id", "customer_name"]
    product_dimension_key: Literal["product_id", "product_name"]
    dimension_mode: Literal["distinct", "append"]
    measures: list[Literal["quantity", "gross_amount"]] = Field(min_length=1, max_length=2)
    unknown_member: Literal["quarantine", "map_to_unknown"]

    @model_validator(mode="after")
    def unique_measures(self):
        if len(set(self.measures)) != len(self.measures):
            raise ValueError("Measures must be unique")
        return self


_SCHEMAS: dict[str, type[BaseModel]] = {
    "arena-m045": StarSchemaPlan,
    "arena-m058": RetryPolicy,
    "arena-m059": PartitionPlan,
    "arena-m061": BronzePlan,
    "arena-m065": BatchPlan,
    "arena-m066": SchedulePlan,
}


def _parse(slug: str, text: str) -> BaseModel:
    schema = _SCHEMAS.get(slug)
    if schema is None:
        raise ValueError("The configuration evaluator is unavailable for this mission.")
    try:
        def unique_object(pairs: list[tuple[str, object]]) -> dict:
            result = {}
            for key, value in pairs:
                if key in result:
                    raise ValueError("Duplicate JSON key")
                result[key] = value
            return result

        raw = json.loads(ConfigSubmissionInput.model_validate({"sql": text}).sql,
                         object_pairs_hook=unique_object)
        if not isinstance(raw, dict):
            raise ValueError("Configuration must be a JSON object")
        return schema.model_validate(raw)
    except (ValidationError, ValueError, TypeError) as error:
        raise ValueError("Submit a valid, bounded JSON configuration matching the mission contract.") from error


def _retry_rows(policy: RetryPolicy, cases: list[list]) -> list[list]:
    output = []
    for job_id, failures in cases:
        attempt = 1
        elapsed = 0
        outcome = "succeeded"
        for failure in failures:
            if failure not in policy.retry_on or attempt >= policy.max_attempts:
                outcome = "failed"
                break
            elapsed += policy.initial_delay_seconds * (2 ** (attempt - 1) if policy.backoff == "exponential" else 1)
            attempt += 1
        output.append([job_id, outcome, attempt, elapsed])
    return sorted(output)


def _partition_rows(plan: PartitionPlan, cases: list[list]) -> list[list]:
    output = []
    for workload_id, days, customer_count, events, regions, filter_month, filter_region in cases:
        if plan.partition_by == "event_date":
            partitions = {"day": days, "month": max(1, (days + 29) // 30), "year": max(1, (days + 364) // 365)}[plan.grain]
            scan_fraction = min(1.0, {"day": 1 / days, "month": 30 / days, "year": 365 / days}[plan.grain]) if filter_month else 1.0
        else:
            partitions = customer_count if plan.partition_by == "customer_id" else events
            scan_fraction = 1.0
        if filter_region and plan.cluster_by == "region":
            scan_fraction /= regions
        # Synthetic capacity model: 1 MiB per 1000 events. A target smaller
        # than 64 MiB creates too many files for the platform's workload.
        data_mb = max(1, events // 1000)
        files = max(partitions, (data_mb + plan.target_file_mb - 1) // plan.target_file_mb)
        acceptable = partitions <= 36 and scan_fraction <= 0.2 and 64 <= plan.target_file_mb <= 256 and files <= 48
        output.append([workload_id, partitions, round(scan_fraction, 4), files, acceptable])
    return sorted(output)


def _schedule_rows(plan: SchedulePlan, cases: list[list]) -> list[list]:
    zone = ZoneInfo(plan.timezone)
    output = []
    for window_id, start_utc in cases:
        start = datetime.fromisoformat(start_utc.replace("Z", "+00:00"))
        local_start = start.astimezone(zone)
        day = local_start.date()
        found = 0
        while found < 3:
            if day.weekday() in plan.weekdays:
                local = datetime.combine(day, time(plan.local_hour, plan.local_minute), zone)
                # Roundtrip excludes nonexistent wall-clock times during DST.
                utc = local.astimezone(timezone.utc)
                if utc > start and utc.astimezone(zone).replace(tzinfo=None) == local.replace(tzinfo=None):
                    output.append([window_id, found + 1, utc.strftime("%Y-%m-%dT%H:%M:%SZ")])
                    found += 1
            day += timedelta(days=1)
            if (day - local_start.date()).days > 15:
                raise ValueError("Schedule does not produce the required upcoming runs")
    return sorted(output)


def _bronze_rows(plan: BronzePlan, cases: list[list]) -> list[list]:
    records: list[list] = []
    for record_id, source_uri, raw_payload, ingested_at in cases:
        try:
            parsed = json.loads(raw_payload)
            valid = isinstance(parsed, dict)
        except (ValueError, TypeError):
            valid = False
            parsed = None
        if not valid and plan.invalid_payload == "drop":
            continue
        status = "raw" if valid else "quarantine" if plan.invalid_payload == "quarantine" else "coerced"
        payload = raw_payload if plan.preserve_raw else json.dumps(parsed, sort_keys=True)
        row = [record_id, payload, source_uri if plan.capture_source_uri else None,
               ingested_at if plan.capture_ingested_at else None, status]
        if plan.write_mode == "overwrite":
            records = [existing for existing in records if existing[0] != record_id]
        records.append(row)
    return sorted(records, key=lambda row: (row[0], row[3] or ""))


def _batch_rows(plan: BatchPlan, cases: list[list]) -> list[list]:
    """Replay the batch after a simulated restart and inspect durable state."""
    durable: list[list] = []
    for run in range(2):
        if run == 1 and not plan.replay_on_restart:
            break
        for event_id, source_version, amount in cases:
            if plan.write_mode == "upsert":
                key_index = 0 if plan.key_field == "event_id" else 1
                durable = [row for row in durable if row[key_index] != (event_id if key_index == 0 else source_version)]
            durable.append([event_id, source_version, amount])
        if run == 0 and not plan.checkpoint_after_commit:
            # A premature checkpoint causes the restart to skip a pending
            # record after a crash between checkpoint and durable commit.
            durable = durable[:-1]
    return sorted(durable, key=lambda row: (row[0], row[1], row[2]))


def _star_rows(plan: StarSchemaPlan, cases: list[list]) -> list[list]:
    """Materialize a compact, inspectable fact/dimension artifact manifest."""
    customers: list[list] = []
    products: list[list] = []
    facts: list[list] = []
    seen_customers: set[str] = set()
    seen_products: set[str] = set()
    for order_id, line_id, customer_id, customer_name, product_id, product_name, category, quantity, unit_price in cases:
        if (customer_id is None or product_id is None) and plan.unknown_member == "quarantine":
            continue
        customer_key = customer_id if plan.customer_dimension_key == "customer_id" else customer_name
        product_key = product_id if plan.product_dimension_key == "product_id" else product_name
        customer_key = customer_key or "UNKNOWN"
        product_key = product_key or "UNKNOWN"
        if plan.dimension_mode == "append" or customer_key not in seen_customers:
            customers.append(["dim_customer", customer_key,
                              json.dumps({"customer_id": customer_id, "customer_name": customer_name}, sort_keys=True)])
        if plan.dimension_mode == "append" or product_key not in seen_products:
            products.append(["dim_product", product_key,
                             json.dumps({"product_id": product_id, "product_name": product_name,
                                         "category": category}, sort_keys=True)])
        seen_customers.add(customer_key)
        seen_products.add(product_key)
        fact_key = line_id if plan.fact_grain == "order_line" else order_id if plan.fact_grain == "order" else customer_key
        payload = {"order_id": order_id, "customer_key": customer_key, "product_key": product_key}
        if "quantity" in plan.measures:
            payload["quantity"] = quantity
        if "gross_amount" in plan.measures:
            payload["gross_amount"] = round(quantity * unit_price, 2)
        facts.append(["fact_sales", fact_key, json.dumps(payload, sort_keys=True)])
    if plan.fact_grain != "order_line":
        # An order/customer grain cannot retain every product foreign key.
        # Its collisions are represented as fewer rows and rejected by the
        # protected reference comparison.
        grouped: dict[str, list] = {}
        for row in facts:
            grouped[row[1]] = row
        facts = list(grouped.values())
    return sorted(customers + products + facts, key=lambda row: (row[0], row[1], row[2]))


def _policy_ok(slug: str, plan: BaseModel, rows: list[list]) -> bool:
    if slug == "arena-m045":
        return plan.fact_grain == "order_line" and plan.unknown_member == "quarantine"
    if slug == "arena-m059":
        return all(row[-1] for row in rows)
    if slug == "arena-m065":
        return plan.checkpoint_after_commit and plan.replay_on_restart
    if slug == "arena-m066":
        return plan.timezone == "America/New_York" and not plan.catchup and plan.max_concurrent_runs == 1
    return True


def _result(slug: str, plan: BaseModel, cases: list[list]) -> tuple[list[str], list[list]]:
    if slug == "arena-m045":
        return ["artifact", "business_key", "payload_json"], _star_rows(plan, cases)
    if slug == "arena-m058":
        return ["job_id", "outcome", "attempts", "delay_seconds"], _retry_rows(plan, cases)
    if slug == "arena-m059":
        return ["workload_id", "partitions", "scan_fraction", "file_count", "acceptable"], _partition_rows(plan, cases)
    if slug == "arena-m061":
        return ["record_id", "raw_payload", "source_uri", "ingested_at", "status"], _bronze_rows(plan, cases)
    if slug == "arena-m065":
        return ["event_id", "source_version", "amount"], _batch_rows(plan, cases)
    if slug == "arena-m066":
        return ["window_id", "ordinal", "scheduled_utc"], _schedule_rows(plan, cases)
    raise ValueError("The configuration evaluator is unavailable for this mission.")


def generate_fixture(slug: str, seed: str) -> list[list]:
    """Reproducible protected cases, independent of Python's process hash seed."""
    rng = Random(f"pipeline-config-v1:{slug}:{seed}")
    if slug == "arena-m045":
        rows = []
        for index in range(12):
            customer = rng.randrange(1, 5)
            product = rng.randrange(1, 5)
            rows.append([f"order-{index // 2}", f"line-{index}",
                         None if index == 9 else f"c-{customer}",
                         "Shared Name" if customer in (1, 2) else f"Customer {customer}",
                         None if index == 10 else f"p-{product}",
                         "Common Product" if product in (1, 2) else f"Product {product}",
                         rng.choice(["home", "office"]), rng.randrange(1, 5), rng.randrange(10, 90)])
        return rows
    if slug == "arena-m058":
        kinds = ["transient", "rate_limit", "validation", "auth"]
        return [[f"hidden-{index}", [rng.choice(kinds) for _ in range(rng.randrange(0, 4))]] for index in range(18)]
    if slug == "arena-m059":
        return [[f"hidden-{index}", rng.choice([180, 360, 720]), rng.randrange(100, 5000),
                 rng.randrange(120_000, 360_000), rng.choice([4, 6, 8]), True, True]
                for index in range(8)]
    if slug == "arena-m061":
        return [[f"hidden-{index // 2}", f"s3://landing/batch-{rng.randrange(1, 5)}.jsonl",
                 (json.dumps({"event_id": index, "amount": rng.randrange(1, 500)}, separators=(",", ":"))
                  if index % 4 else "{invalid"),
                 f"2027-04-{rng.randrange(1, 25):02d}T08:00:00Z"]
                for index in range(12)]
    if slug == "arena-m065":
        return [[f"event-{rng.randrange(1, 8)}", index + 1, rng.randrange(10, 500)]
                for index in range(12)]
    if slug == "arena-m066":
        starts = [date(2027, 3, 10), date(2027, 3, 15), date(2027, 11, 5), date(2027, 11, 8)]
        return [[f"hidden-{index}", (datetime.combine(rng.choice(starts), time(rng.randrange(0, 23), 0), timezone.utc)
                 + timedelta(days=rng.randrange(0, 3))).strftime("%Y-%m-%dT%H:%M:%SZ")]
                for index in range(8)]
    raise ValueError("The protected fixture generator is unavailable.")


def grade(slug: str, text: str, *, seed: str | None, mission: dict) -> dict:
    """Return the standard grading fields, excluding measured runtime and XP."""
    if mission.get("slug") != slug or mission.get("generator_version") != EVALUATOR_TYPE:
        raise ValueError("The mission configuration contract is unavailable.")
    plan = _parse(slug, text)
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    public_cases = mission["tables"][0]["rows"]
    columns, rows = _result(slug, plan, public_cases)
    expected_columns, expected_rows = _result(slug, reference, public_cases)
    output_contract = columns == expected_columns
    public_passed = output_contract and rows == expected_rows and _policy_ok(slug, plan, rows)
    protected_passed = True
    evaluation_seed = seed or secrets.token_hex(32)
    for index in range(2):
        hidden = generate_fixture(slug, f"{evaluation_seed}:{index}")
        hidden_result = _result(slug, plan, hidden)
        protected_passed = protected_passed and hidden_result == _result(slug, reference, hidden) and _policy_ok(slug, plan, hidden_result[1])
    passed = public_passed and protected_passed and output_contract
    score = (40 if public_passed else 0) + (30 if protected_passed else 0) + (20 if output_contract else 0) + 10
    feedback = ("Published and seeded protected scenarios passed." if passed else
                "Configuration behavior differs from the expected public or protected scenarios. "
                + mission["feedback_guidance"])
    return {"mode": "submit", "score": score, "passed": passed, "feedback": feedback,
            "criteria": {"public_example": public_passed, "protected_cases": protected_passed,
                         "output_contract": output_contract, "safe_execution": True},
            "columns": columns, "rows": rows[:50]}


def practice(mission: dict, text: str, *, tests: bool = False) -> dict:
    """Run only published synthetic examples; never touch private fixtures."""
    from time import monotonic

    started = monotonic()
    slug = mission["slug"]
    plan = _parse(slug, text)
    reference = _parse(slug, json.dumps(mission["reference_config"]))
    columns, rows = _result(slug, plan, mission["tables"][0]["rows"])
    expected = _result(slug, reference, mission["tables"][0]["rows"])
    passed = (columns, rows) == expected and _policy_ok(slug, plan, rows)
    result = {"mode": "tests" if tests else "run", "score": None,
              "passed": passed if tests else None,
              "feedback": ("Public scenarios passed." if passed else "Public scenarios differ from the expected behavior.") if tests else "Public scenarios executed. Submit for seeded protected verification.",
              "criteria": {"public_example": passed, "output_contract": columns == expected[0]} if tests else {},
              "columns": columns, "rows": rows[:200],
              "runtime_ms": round((monotonic() - started) * 1000), "xp_awarded": 0}
    return ConfigPracticeOutcome.model_validate(result).model_dump()


def _table(name: str, schema: list[tuple[str, str, str]], rows: list[list]) -> dict:
    return {"table": name, "columns": [{"name": field, "type": kind, "description": description}
                                       for field, kind, description in schema], "rows": rows}


def _mission(slug: str, title: str, scenario: str, task: str, table: dict,
             reference: dict, starter: dict, hints: list[str], guidance: str,
             *, minutes: int = 30) -> dict:
    return {"slug": slug, "version": 1, "title": title, "category": "Pipeline engineering",
            "difficulty": "Data Engineer", "difficulty_rank": 3, "estimated_minutes": minutes,
            "xp_reward": 180, "xp_policy": "180 XP once for a verified unassisted completion; hints reduce the award under the Arena ledger policy.",
            "summary": task, "business_context": scenario, "problem_statement": task,
            "requirements": [task, "Submit a JSON object with exactly the documented configuration fields.",
                             "Use the public scenarios to verify behavior before submitting."],
            "acceptance_criteria": ["Typed configuration is valid and contains no unknown fields.",
                                    "Public and seeded protected scenarios match the expected behavior.",
                                    "Evaluation is deterministic from the mission version and protected seed."],
            "resource_constraints": "Declarative JSON only; no learner code or external resources are executed.",
            "table": table["table"], "columns": table["columns"], "rows": table["rows"],
            "tables": [table], "starter_code": json.dumps(starter, indent=2),
            "reference_config": reference, "generator_version": EVALUATOR_TYPE,
            "evaluator_type": EVALUATOR_TYPE, "feedback_guidance": guidance,
            "hint_levels": hints}


DECLARATIVE_MISSIONS = [
    _mission("arena-m045", "Retail Star Schema",
        "A retailer's order-line feed repeats customer and product attributes. Finance wants a line-grain sales fact and reusable customer and product dimensions. Shared display names are not unique business keys, and rows with missing source keys require quarantine.",
        "Construct a fact_sales artifact with one row per valid order line, distinct customer and product dimensions keyed by source IDs, quantity and gross amount measures, and quarantine rows with missing foreign keys.",
        _table("order_lines", [("order_id", "VARCHAR", "Source order identifier."),
                               ("line_id", "VARCHAR", "Unique source line identifier and fact grain."),
                               ("customer_id", "VARCHAR", "Stable customer business key."),
                               ("customer_name", "VARCHAR", "Non-unique display name."),
                               ("product_id", "VARCHAR", "Stable product business key."),
                               ("product_name", "VARCHAR", "Non-unique display name."),
                               ("category", "VARCHAR", "Product category."),
                               ("quantity", "INTEGER", "Units on this line."),
                               ("unit_price", "DECIMAL", "Price per unit in USD.")],
               [["o-1", "l-1", "c-1", "Taylor", "p-1", "Desk", "office", 2, 40],
                ["o-1", "l-2", "c-1", "Taylor", "p-2", "Lamp", "home", 1, 20],
                ["o-2", "l-3", "c-2", "Taylor", "p-1", "Desk", "office", 1, 40],
                ["o-3", "l-4", None, "Unknown", "p-3", "Chair", "office", 1, 30]]),
        {"fact_grain": "order_line", "customer_dimension_key": "customer_id",
         "product_dimension_key": "product_id", "dimension_mode": "distinct",
         "measures": ["quantity", "gross_amount"], "unknown_member": "quarantine"},
        {"fact_grain": "order", "customer_dimension_key": "customer_name",
         "product_dimension_key": "product_name", "dimension_mode": "append",
         "measures": ["quantity"], "unknown_member": "map_to_unknown"},
        ["First fix the grain: each valid source line is a distinct sales fact.",
         "Use stable source IDs as dimension business keys; names can collide.",
         "Deduplicate dimensions while retaining all line facts.",
         "Gross amount is quantity multiplied by unit price.",
         "Quarantine missing foreign keys before fact materialization."],
        "Review the line grain, stable dimension keys, deduplication, measures, and unknown-member policy.",
        minutes=40),
    _mission("arena-m058", "Pipeline Retry Configuration",
        "An order ingestion pipeline intermittently receives transient and provider rate-limit errors. Validation and authentication failures need an immediate operator alert. Repeated retries increase cost and can delay the morning load.",
        "Configure at most three attempts, retry only transient and rate-limit failures, and use 10-second exponential backoff. Return each job's final outcome, attempt count, and total delay.",
        _table("pipeline_failures", [("job_id", "VARCHAR", "Synthetic pipeline job."),
                                     ("failures", "JSON", "Failure class on each attempt before success.")],
               [["orders-01", ["transient", "rate_limit"]], ["orders-02", ["validation"]],
                ["orders-03", ["transient", "transient", "transient"]], ["orders-04", []]]),
        {"max_attempts": 3, "retry_on": ["transient", "rate_limit"],
         "initial_delay_seconds": 10, "backoff": "exponential"},
        {"max_attempts": 1, "retry_on": [], "initial_delay_seconds": 0, "backoff": "constant"},
        ["Decide which failures can succeed on a later attempt.",
         "Validation and authentication failures should stop immediately.",
         "Count the first execution as an attempt, then cap retries after attempt three.",
         "The retry delays grow after each retry.",
         "Check the two-failure public job and the three-failure exhausted job."],
        "Review retryable error classes, the attempt cap, and delay progression."),
    _mission("arena-m059", "Partition Strategy Design",
        "A retail event lake receives hundreds of thousands of events. Analysts filter by reporting month and region; partitioning by individual event or customer would create too many fragments.",
        "Choose a bounded date partition plan that keeps no more than 36 partitions, scans at most 20% of each representative filtered workload, and targets 64 to 256 MiB files.",
        _table("workloads", [("workload_id", "VARCHAR", "Synthetic query workload."),
                             ("days", "INTEGER", "Days of retained events."),
                             ("customer_count", "INTEGER", "Distinct customer keys."),
                             ("events", "INTEGER", "Event count."),
                             ("regions", "INTEGER", "Distinct reporting regions."),
                             ("filter_month", "BOOLEAN", "Query filters one reporting month."),
                             ("filter_region", "BOOLEAN", "Query filters one region.")],
               [["sales-180", 180, 900, 180000, 4, True, True],
                ["sales-360", 360, 2600, 240000, 6, True, True]]),
        {"partition_by": "event_date", "grain": "month", "cluster_by": "region", "target_file_mb": 128},
        {"partition_by": "event_id", "grain": "day", "cluster_by": None, "target_file_mb": 16},
        ["Start from the query's date predicate and the retention horizon.",
         "One partition per event or customer creates excessive fragments.",
         "Monthly date partitions keep the count bounded for these workloads.",
         "Regional clustering helps the second query predicate prune data.",
         "Target files in the 64 to 256 MiB operating band."],
        "Review date grain, regional clustering, partition count, and file target."),
    _mission("arena-m061", "Bronze Layer Ingestion",
        "A commerce event feed lands raw JSON lines in object storage. Some lines are malformed, and duplicate event identifiers can occur in separate source files. Audit and replay require the original bytes and source metadata.",
        "Configure append-only Bronze ingestion that preserves the raw payload and source URI/time metadata, including duplicate IDs; quarantine malformed JSON lines without losing their raw contents.",
        _table("landed_records", [("record_id", "VARCHAR", "Source event identifier, not a unique Bronze key."),
                                  ("source_uri", "VARCHAR", "Synthetic landing object path."),
                                  ("raw_payload", "VARCHAR", "Original JSON line or malformed source bytes."),
                                  ("ingested_at", "TIMESTAMP", "Source landing timestamp in UTC.")],
               [["evt-1", "s3://landing/a.jsonl", "{\"amount\":10}", "2027-04-01T08:00:00Z"],
                ["evt-1", "s3://landing/b.jsonl", "{\"amount\":11}", "2027-04-01T08:01:00Z"],
                ["evt-2", "s3://landing/b.jsonl", "{invalid", "2027-04-01T08:02:00Z"]]),
        {"write_mode": "append_only", "preserve_raw": True, "capture_source_uri": True,
         "capture_ingested_at": True, "invalid_payload": "quarantine"},
        {"write_mode": "overwrite", "preserve_raw": False, "capture_source_uri": False,
         "capture_ingested_at": False, "invalid_payload": "drop"},
        ["Bronze is an auditable record of source arrival, including duplicate identifiers.",
         "Keep the original payload string instead of normalizing JSON in Bronze.",
         "Retain both the source location and ingestion timestamp.",
         "Malformed lines should remain inspectable in quarantine.",
         "Check that both evt-1 rows survive."],
        "Review append-only preservation, source metadata, and malformed-line handling."),
    _mission("arena-m065", "Idempotent Batch Processing",
        "An invoice adjustment batch may be delivered twice after a worker restart. A crash can occur between writing output and saving its checkpoint; invoice event IDs identify the logical record, while source versions identify corrections.",
        "Configure replay-safe upserts by event ID with checkpoint-after-commit and restart replay. The simulated batch is run twice and must leave one latest row per event ID.",
        _table("batch_events", [("event_id", "VARCHAR", "Logical invoice adjustment identifier."),
                                ("source_version", "INTEGER", "Monotonic version for this event."),
                                ("amount", "INTEGER", "Synthetic adjustment amount.")],
               [["event-1", 1, 100], ["event-2", 1, 200], ["event-1", 2, 125]]),
        {"write_mode": "upsert", "key_field": "event_id", "checkpoint_after_commit": True,
         "replay_on_restart": True},
        {"write_mode": "append", "key_field": "source_version", "checkpoint_after_commit": False,
         "replay_on_restart": False},
        ["Repeated source delivery should not create repeated durable rows.",
         "The event ID, not the source version, is the logical identity.",
         "An upsert can replace the older version of an event.",
         "Persist the checkpoint only after the output commit succeeds.",
         "Replay after restart, then inspect the final durable rows."],
        "Review the upsert key, checkpoint order, and restart behavior."),
    _mission("arena-m066", "Data Pipeline Scheduling",
        "A New York finance export must run at 06:30 local time on weekdays. The team needs stable UTC execution times through daylight saving changes and cannot overlap or replay missed exports automatically.",
        "Configure the local run time, IANA timezone, weekdays (Monday=0), catchup and concurrency; return the next three UTC runs for each supplied start instant.",
        _table("schedule_windows", [("window_id", "VARCHAR", "Synthetic planning window."),
                                    ("start_utc", "TIMESTAMP", "UTC instant after which three runs are due.")],
               [["spring", "2027-03-12T12:00:00Z"], ["fall", "2027-11-05T12:00:00Z"]]),
        {"timezone": "America/New_York", "local_hour": 6, "local_minute": 30,
         "weekdays": [0, 1, 2, 3, 4], "catchup": False, "max_concurrent_runs": 1},
        {"timezone": "UTC", "local_hour": 6, "local_minute": 30,
         "weekdays": [0, 1, 2, 3, 4], "catchup": True, "max_concurrent_runs": 2},
        ["Schedule against local civil time, then convert each result to UTC.",
         "Use an IANA timezone so daylight saving offsets change automatically.",
         "The business runs Monday through Friday only.",
         "No missed-run catchup or overlapping exports are allowed.",
         "Compare the March and November windows around offset changes."],
        "Review the timezone, local time, weekday set, catchup and concurrency."),
]
