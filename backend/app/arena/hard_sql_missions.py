"""Unpublished Hard SQL mission candidates with reproducible private fixtures.

These definitions prove only their declared result-set contracts. They do not
grant production execution or claim to evaluate side effects in a real pipeline.
"""

from __future__ import annotations

from copy import deepcopy
from random import Random

from app.arena.medium_missions import reference_result


GENERATOR_VERSION = "hard-sql-v1"


def _table(name: str, schema: str, rows: list[list]) -> dict:
    columns = []
    for declaration in schema.split(","):
        field, kind = declaration.strip().split(":")
        columns.append({"name": field, "type": kind,
                        "description": f"Synthetic {field.replace('_', ' ')}."})
    return {"table": name, "columns": columns, "rows": rows}


def _mission(slug: str, title: str, context: str, task: str,
             tables: list[dict], reference_sql: str,
             hints: tuple[str, str, str], *, minutes: int = 65) -> dict:
    columns, rows = reference_result(tables, reference_sql)
    first = tables[0]
    return {
        "slug": slug, "version": 1, "title": title,
        "category": "Data engineering", "difficulty": "Data Engineer",
        "difficulty_rank": 4, "estimated_minutes": minutes, "xp_reward": 300,
        "xp_policy": "300 XP once per verified passing mission version; public runs, failed submissions, and duplicate submissions grant no XP.",
        "summary": task, "business_context": context, "problem_statement": task,
        "requirements": [task, f"Return {', '.join(columns)} in that order.",
                         "Preserve the documented ordering and boundary rules."],
        "acceptance_criteria": ["Match the public example and both seeded protected cases.",
                                "Return exact output columns and ordered rows.",
                                "Use only the supplied synthetic source tables."],
        "resource_constraints": "Read-only DuckDB SQL over bounded synthetic relations; no file or network access.",
        "table": first["table"], "columns": first["columns"], "rows": first["rows"],
        "tables": tables, "expected_columns": columns, "expected_rows": rows,
        "required_columns": [], "reference_sql": reference_sql,
        "starter_code": f"-- {task}\nSELECT * FROM {first['table']} LIMIT 5;",
        "hint_levels": [
            *hints,
            f"Check the exact output columns: {', '.join(columns)}.",
            "Compare the public result with the rules, then submit against seeded private data.",
        ],
        "feedback_guidance": {
            "output_contract": "Check the required output names, types, and order.",
            "public_example": "Trace each public row through the stated business rules.",
            "protected_cases": "Recheck ties, missing matches, and time boundaries on unseen rows.",
        },
        "generator_version": GENERATOR_VERSION, "evaluator_type": "sql-result-v2",
    }


HARD_SQL_MISSIONS = [
    _mission(
        "arena-h072", "Slowly Changing Dimension Type 2",
        "A retail customer dimension receives late corrections for effective-dated city changes. Analytics must preserve the historical city visible at any event time.",
        "Deduplicate changes at the same customer and effective time by latest ingestion time, then highest change ID. Return non-overlapping half-open city intervals and identify the current interval, ordered by customer and start time.",
        [_table("customer_changes", "change_id:VARCHAR,customer_id:VARCHAR,city:VARCHAR,effective_at:TIMESTAMP,ingested_at:TIMESTAMP", [
            ["a1", "c1", "Pune", "2026-01-01 00:00:00", "2026-01-01 01:00:00"],
            ["a2", "c1", "Mumbai", "2026-03-01 00:00:00", "2026-03-01 01:00:00"],
            ["a3", "c1", "Delhi", "2026-03-01 00:00:00", "2026-03-02 01:00:00"],
            ["a4", "c1", "Goa", "2026-06-01 00:00:00", "2026-06-01 01:00:00"],
            ["b1", "c2", "Kochi", "2026-02-01 00:00:00", "2026-02-01 01:00:00"],
        ])],
        """WITH ranked AS (
          SELECT *, row_number() OVER (PARTITION BY customer_id,effective_at
            ORDER BY ingested_at DESC,change_id DESC) AS rn FROM customer_changes
        ), intervals AS (
          SELECT customer_id,city,effective_at AS valid_from,
            lead(effective_at) OVER (PARTITION BY customer_id ORDER BY effective_at) AS valid_to
          FROM ranked WHERE rn=1
        ) SELECT customer_id,city,valid_from,valid_to,valid_to IS NULL AS is_current
          FROM intervals ORDER BY customer_id,valid_from""",
        ("A source correction can share an effective timestamp with an older value.",
         "Rank corrections before computing validity intervals.",
         "LEAD supplies the exclusive end of each half-open interval; a null end is current."),
    ),
    _mission(
        "arena-h073", "Change Data Capture Engine",
        "A billing service exports insert, update, and delete events. Recovery must derive the latest visible account state after retries and re-creation.",
        "Choose each entity's final event by event timestamp then event ID; omit entities whose final operation is delete. Return entity ID, status, balance, and last event time ordered by entity ID.",
        [_table("cdc_events", "event_id:VARCHAR,entity_id:VARCHAR,event_at:TIMESTAMP,operation:VARCHAR,status:VARCHAR,balance:DECIMAL", [
            ["a1", "acct1", "2026-10-01 09:00:00", "insert", "open", 100],
            ["a2", "acct1", "2026-10-01 10:00:00", "update", "active", 120],
            ["b1", "acct2", "2026-10-01 09:00:00", "insert", "open", 50],
            ["b2", "acct2", "2026-10-01 11:00:00", "delete", None, None],
            ["c1", "acct3", "2026-10-01 08:00:00", "insert", "open", 20],
            ["c2", "acct3", "2026-10-01 08:00:00", "update", "active", 25],
            ["d1", "acct4", "2026-10-01 08:00:00", "insert", "open", 10],
            ["d2", "acct4", "2026-10-01 09:00:00", "delete", None, None],
            ["d3", "acct4", "2026-10-01 10:00:00", "insert", "reopened", 15],
        ])],
        """WITH latest AS (
          SELECT *,row_number() OVER (PARTITION BY entity_id ORDER BY event_at DESC,event_id DESC) AS rn
          FROM cdc_events
        ) SELECT entity_id,status,balance,event_at AS last_event_at FROM latest
          WHERE rn=1 AND operation<>'delete' ORDER BY entity_id""",
        ("Order all events within each entity, including delete events.",
         "Use event ID to break identical timestamp ties deterministically.",
         "Filter deleted entities only after selecting the final event, so a later insert can re-create one."),
    ),
    _mission(
        "arena-h074", "Payment System Reconciliation",
        "Finance must close a synthetic payment ledger across orders, settlements, refunds, chargebacks, and processor fees without multiplying amounts through joins.",
        "For every completed order, return gross amount, captured amount, refund amount, chargeback amount, fee amount, net cash, and capture status. Net cash is captures minus refunds, chargebacks, and fees. Capture status compares captures with gross: unpaid, partial, matched, or overpaid. Sort by order ID.",
        [
            _table("orders", "order_id:VARCHAR,gross_amount:DECIMAL,status:VARCHAR", [
                ["o1", 100, "completed"], ["o2", 80, "completed"], ["o3", 50, "completed"],
                ["o4", 40, "completed"], ["o5", 20, "cancelled"],
            ]),
            _table("settlements", "settlement_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["s1", "o1", 60, "settled"], ["s2", "o1", 40, "settled"],
                ["s3", "o2", 50, "settled"], ["s4", "o3", 60, "settled"],
                ["s5", "o4", 40, "failed"],
            ]),
            _table("refunds", "refund_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["r1", "o1", 15, "paid"], ["r2", "o1", 5, "pending"],
                ["r3", "o3", 10, "paid"],
            ]),
            _table("chargebacks", "chargeback_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["c1", "o1", 10, "lost"], ["c2", "o2", 20, "won"],
            ]),
            _table("processor_fees", "fee_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL", [
                ["f1", "o1", 2], ["f2", "o1", 1], ["f3", "o2", 1], ["f4", "o3", 2],
            ]),
        ],
        """WITH s AS (SELECT order_id,sum(amount) AS amount FROM settlements WHERE state='settled' GROUP BY order_id),
          r AS (SELECT order_id,sum(amount) AS amount FROM refunds WHERE state='paid' GROUP BY order_id),
          c AS (SELECT order_id,sum(amount) AS amount FROM chargebacks WHERE state='lost' GROUP BY order_id),
          f AS (SELECT order_id,sum(amount) AS amount FROM processor_fees GROUP BY order_id)
          SELECT o.order_id,o.gross_amount,coalesce(s.amount,0) AS captured_amount,
            coalesce(r.amount,0) AS refund_amount,coalesce(c.amount,0) AS chargeback_amount,
            coalesce(f.amount,0) AS fee_amount,
            coalesce(s.amount,0)-coalesce(r.amount,0)-coalesce(c.amount,0)-coalesce(f.amount,0) AS net_cash,
            CASE WHEN s.amount IS NULL THEN 'unpaid' WHEN s.amount<o.gross_amount THEN 'partial'
              WHEN s.amount>o.gross_amount THEN 'overpaid' ELSE 'matched' END AS capture_status
          FROM orders o LEFT JOIN s USING(order_id) LEFT JOIN r USING(order_id)
            LEFT JOIN c USING(order_id) LEFT JOIN f USING(order_id)
          WHERE o.status='completed' ORDER BY o.order_id""",
        ("Aggregate each one-to-many ledger separately by order ID.",
         "Only settled captures, paid refunds, and lost chargebacks affect the result.",
         "Coalesce absent ledger totals to zero before computing net cash; compare captures to gross for status."),
        minutes=75,
    ),
    _mission(
        "arena-h085", "Temporal Join Engineering",
        "An order fact must retain the customer region that was valid when the order occurred, even after the customer later moves.",
        "Left join each order to its customer history using valid_from inclusive and valid_to exclusive; report unknown for an unmatched interval. Return fact ID, customer ID, region at event, and amount ordered by fact ID.",
        [
            _table("order_facts", "fact_id:VARCHAR,customer_id:VARCHAR,event_at:TIMESTAMP,amount:DECIMAL", [
                ["f1", "c1", "2026-01-31 23:59:59", 10],
                ["f2", "c1", "2026-02-01 00:00:00", 20],
                ["f3", "c2", "2026-03-01 00:00:00", 15],
                ["f4", "c3", "2026-03-01 00:00:00", 8],
                ["f5", "c1", "2025-12-01 00:00:00", 4],
            ]),
            _table("customer_region_history", "customer_id:VARCHAR,region:VARCHAR,valid_from:TIMESTAMP,valid_to:TIMESTAMP", [
                ["c1", "west", "2026-01-01 00:00:00", "2026-02-01 00:00:00"],
                ["c1", "north", "2026-02-01 00:00:00", None],
                ["c2", "south", "2026-02-01 00:00:00", "2026-03-01 00:00:00"],
                ["c2", "east", "2026-03-01 00:00:00", None],
            ]),
        ],
        """SELECT f.fact_id,f.customer_id,coalesce(h.region,'unknown') AS region_at_event,f.amount
          FROM order_facts f LEFT JOIN customer_region_history h
            ON f.customer_id=h.customer_id AND f.event_at>=h.valid_from
              AND (h.valid_to IS NULL OR f.event_at<h.valid_to)
          ORDER BY f.fact_id""",
        ("Join on both customer and the fact's event timestamp.",
         "An interval's start is inclusive; its end is exclusive.",
         "Retain unmatched facts with a left join and label their region unknown."),
    ),
    _mission(
        "arena-h086", "Point-in-Time ML Feature Store",
        "A fraud model training set needs account behavior known at prediction time. Late-arriving transactions must never leak into earlier samples.",
        "For every training sample, count and sum positive transactions in the preceding 24 hours: occurred_at strictly before as_of_at and at or after as_of_at minus 24 hours, with available_at no later than as_of_at. Return sample ID, transaction count, and total amount ordered by sample ID.",
        [
            _table("training_samples", "sample_id:VARCHAR,account_id:VARCHAR,as_of_at:TIMESTAMP", [
                ["s1", "a1", "2026-10-02 12:00:00"],
                ["s2", "a1", "2026-10-03 12:00:00"],
                ["s3", "a2", "2026-10-02 12:00:00"],
                ["s4", "a3", "2026-10-02 12:00:00"],
            ]),
            _table("account_transactions", "transaction_id:VARCHAR,account_id:VARCHAR,occurred_at:TIMESTAMP,available_at:TIMESTAMP,amount:DECIMAL", [
                ["t1", "a1", "2026-10-01 12:00:00", "2026-10-01 12:01:00", 10],
                ["t2", "a1", "2026-10-02 11:00:00", "2026-10-02 11:01:00", 20],
                ["t3", "a1", "2026-10-02 10:00:00", "2026-10-02 13:00:00", 30],
                ["t4", "a1", "2026-10-02 12:00:00", "2026-10-02 12:00:00", 40],
                ["t5", "a1", "2026-10-03 11:00:00", "2026-10-03 11:00:00", 5],
                ["t6", "a2", "2026-10-01 11:59:59", "2026-10-01 12:00:00", 99],
                ["t7", "a2", "2026-10-02 11:00:00", "2026-10-02 11:30:00", -7],
            ]),
        ],
        """SELECT s.sample_id,count(t.transaction_id) AS transaction_count,
            coalesce(sum(t.amount),0) AS total_amount
          FROM training_samples s LEFT JOIN account_transactions t
            ON s.account_id=t.account_id AND t.amount>0
              AND t.occurred_at>=s.as_of_at-INTERVAL 24 HOUR
              AND t.occurred_at<s.as_of_at AND t.available_at<=s.as_of_at
          GROUP BY s.sample_id ORDER BY s.sample_id""",
        ("Anchor every feature to its own sample's prediction timestamp.",
         "Check both occurrence and availability times to avoid delayed-data leakage.",
         "A left join preserves samples with no eligible transactions; count the transaction ID."),
        minutes=75,
    ),
    _mission(
        "arena-h090", "End-to-End Data Observability",
        "The on-call team receives daily source snapshots and an agreed contract for every dataset. A single run can violate volume, schema, freshness, or distribution expectations independently.",
        "Return one row per violated rule with dataset ID, snapshot date, and anomaly type (volume, schema, freshness, or distribution). Volume must stay within inclusive min/max; schema fingerprints must match; last arrival must be no earlier than the fixed 2026-10-03 12:00 clock minus allowed minutes; P95 must not exceed its limit. Sort by dataset ID and anomaly type.",
        [
            _table("source_snapshots", "dataset_id:VARCHAR,snapshot_date:DATE,row_count:INTEGER,schema_fingerprint:VARCHAR,last_arrival_at:TIMESTAMP,value_p95:DECIMAL", [
                ["orders", "2026-10-03", 130, "order-v1", "2026-10-03 11:50:00", 80],
                ["payments", "2026-10-03", 80, "payment-v2", "2026-10-03 10:00:00", 120],
                ["inventory", "2026-10-03", 20, "inventory-v1", "2026-10-03 11:55:00", 40],
                ["customers", "2026-10-03", 100, "customer-v1", "2026-10-03 11:59:00", 30],
            ]),
            _table("source_contracts", "dataset_id:VARCHAR,min_rows:INTEGER,max_rows:INTEGER,schema_fingerprint:VARCHAR,max_lag_minutes:INTEGER,max_p95:DECIMAL", [
                ["orders", 90, 110, "order-v1", 30, 100],
                ["payments", 70, 100, "payment-v1", 30, 100],
                ["inventory", 30, 60, "inventory-v1", 30, 100],
                ["customers", 90, 110, "customer-v1", 30, 100],
            ]),
        ],
        """WITH joined AS (
          SELECT s.*,c.min_rows,c.max_rows,c.schema_fingerprint AS expected_schema,
            c.max_lag_minutes,c.max_p95 FROM source_snapshots s JOIN source_contracts c USING(dataset_id)
        ), anomalies AS (
          SELECT dataset_id,snapshot_date,'volume' AS anomaly_type FROM joined
            WHERE row_count<min_rows OR row_count>max_rows
          UNION ALL SELECT dataset_id,snapshot_date,'schema' FROM joined
            WHERE schema_fingerprint<>expected_schema
          UNION ALL SELECT dataset_id,snapshot_date,'freshness' FROM joined
            WHERE last_arrival_at<TIMESTAMP '2026-10-03 12:00:00'-max_lag_minutes*INTERVAL 1 MINUTE
          UNION ALL SELECT dataset_id,snapshot_date,'distribution' FROM joined
            WHERE value_p95>max_p95
        ) SELECT dataset_id,snapshot_date,anomaly_type FROM anomalies ORDER BY dataset_id,anomaly_type""",
        ("Join snapshots to their own dataset contracts before evaluating rules.",
         "Generate independent anomaly rows so one dataset can report multiple breaches.",
         "Use inclusive volume bounds and the fixed evaluation clock for freshness."),
        minutes=70,
    ),
    _mission(
        "arena-h097", "AI Training Dataset Engineering",
        "An underwriting model requires a reproducible training extract. Sample revisions, late-arriving features, and customer overlap between train and test can invalidate model evaluation.",
        "Keep each sample's latest label revision by label_updated_at then revision ID. For every retained sample, choose the latest feature that occurred strictly before prediction time and was available by prediction time; break feature-time ties by availability then feature ID. Use zero for no feature. Assign all samples of a customer to the same reproducible split using hash(customer_id) modulo 5: bucket zero is test, others train. Return sample ID, customer ID, metric, label, split ordered by sample ID.",
        [
            _table("training_labels", "revision_id:VARCHAR,sample_id:VARCHAR,customer_id:VARCHAR,as_of_at:TIMESTAMP,label:INTEGER,label_updated_at:TIMESTAMP", [
                ["r1", "s1", "c1", "2026-10-02 12:00:00", 0, "2026-10-02 13:00:00"],
                ["r2", "s1", "c1", "2026-10-02 12:00:00", 1, "2026-10-02 14:00:00"],
                ["r3", "s2", "c1", "2026-10-03 12:00:00", 0, "2026-10-03 13:00:00"],
                ["r4", "s3", "c2", "2026-10-02 12:00:00", 1, "2026-10-02 13:00:00"],
                ["r5", "s4", "c3", "2026-10-02 12:00:00", 0, "2026-10-02 13:00:00"],
            ]),
            _table("feature_updates", "feature_id:VARCHAR,customer_id:VARCHAR,occurred_at:TIMESTAMP,available_at:TIMESTAMP,metric:DECIMAL", [
                ["f1", "c1", "2026-10-01 10:00:00", "2026-10-01 10:01:00", 10],
                ["f2", "c1", "2026-10-02 11:00:00", "2026-10-02 13:00:00", 20],
                ["f3", "c1", "2026-10-03 11:00:00", "2026-10-03 11:01:00", 30],
                ["f4", "c2", "2026-10-02 11:00:00", "2026-10-02 11:01:00", 15],
                ["f5", "c2", "2026-10-02 12:00:00", "2026-10-02 12:00:00", 99],
            ]),
        ],
        """WITH labels AS (
          SELECT *,row_number() OVER (PARTITION BY sample_id
            ORDER BY label_updated_at DESC,revision_id DESC) AS label_rank FROM training_labels
        ), candidates AS (
          SELECT l.sample_id,l.customer_id,l.label,f.metric,
            row_number() OVER (PARTITION BY l.sample_id
              ORDER BY f.occurred_at DESC NULLS LAST,f.available_at DESC NULLS LAST,f.feature_id DESC NULLS LAST) AS feature_rank
          FROM labels l LEFT JOIN feature_updates f ON l.customer_id=f.customer_id
            AND f.occurred_at<l.as_of_at AND f.available_at<=l.as_of_at
          WHERE l.label_rank=1
        ) SELECT sample_id,customer_id,coalesce(metric,0) AS metric,label,
          CASE WHEN hash(customer_id)%5=0 THEN 'test' ELSE 'train' END AS split
          FROM candidates WHERE feature_rank=1 ORDER BY sample_id""",
        ("Deduplicate label revisions before joining features.",
         "A feature must exist and be available before its sample's prediction time.",
         "Rank eligible features per sample; derive the split from customer ID so related samples cannot cross sets."),
        minutes=80,
    ),
    _mission(
        "arena-h094", "Metadata and Lineage Reconstruction",
        "A warehouse metadata service lost its dependency table. Successful job executions still retain immutable input and committed-output evidence.",
        "Reconstruct direct upstream-to-downstream dataset edges from successful runs with committed outputs. Count distinct supporting run IDs per edge, excluding self edges. Failed runs and staged outputs are not evidence. Return upstream dataset ID, downstream dataset ID, and evidence run count ordered by both dataset IDs.",
        [
            _table("job_runs", "run_id:VARCHAR,job_id:VARCHAR,status:VARCHAR", [
                ["r1", "clean_orders", "success"], ["r2", "clean_orders", "success"],
                ["r3", "build_sales", "success"], ["r4", "build_sales", "failed"],
                ["r5", "refresh_customer", "success"],
            ]),
            _table("run_inputs", "run_id:VARCHAR,dataset_id:VARCHAR", [
                ["r1", "bronze_orders"], ["r2", "bronze_orders"],
                ["r3", "silver_orders"], ["r3", "silver_customers"],
                ["r4", "corrupt_orders"], ["r5", "bronze_customers"],
            ]),
            _table("run_outputs", "run_id:VARCHAR,dataset_id:VARCHAR,state:VARCHAR", [
                ["r1", "silver_orders", "committed"], ["r2", "silver_orders", "committed"],
                ["r3", "gold_sales", "committed"], ["r3", "gold_preview", "staged"],
                ["r4", "gold_sales", "committed"], ["r5", "silver_customers", "committed"],
            ]),
        ],
        """SELECT i.dataset_id AS upstream_dataset_id,o.dataset_id AS downstream_dataset_id,
            count(DISTINCT r.run_id) AS evidence_runs
          FROM job_runs r JOIN run_inputs i USING(run_id) JOIN run_outputs o USING(run_id)
          WHERE r.status='success' AND o.state='committed' AND i.dataset_id<>o.dataset_id
          GROUP BY i.dataset_id,o.dataset_id
          ORDER BY upstream_dataset_id,downstream_dataset_id""",
        ("Use actual successful run IDs as the join key between reads and writes.",
         "Only committed outputs provide lineage evidence; staged or failed work does not.",
         "Deduplicate repeated run evidence before counting each direct edge."),
        minutes=70,
    ),
    _mission(
        "arena-h084", "Enterprise Data Migration",
        "An acquired retailer exports duplicate customer revisions and payment rows. The new customer model needs a stable target ID, normalized contact fields, and a reconciled cleared-payment total; records without a crosswalk must be quarantined.",
        "Keep the latest customer revision by updated_at then revision ID. Normalize customer name and email with trim, and lower-case email. Sum only cleared payments by legacy customer before joining. Return legacy customer ID, target customer ID (null if missing), normalized name, normalized email, cleared payment total, and migration status (migrated or quarantine) ordered by legacy ID.",
        [
            _table("legacy_customers", "revision_id:VARCHAR,legacy_customer_id:VARCHAR,raw_name:VARCHAR,raw_email:VARCHAR,updated_at:TIMESTAMP", [
                ["r1", "lc1", " Ada West ", " ADA@EXAMPLE.TEST ", "2026-01-01 09:00:00"],
                ["r2", "lc1", "Ada W.", " ada@example.test ", "2026-01-02 09:00:00"],
                ["r3", "lc2", " Ben North ", " BEN@EXAMPLE.TEST ", "2026-01-01 09:00:00"],
                ["r4", "lc3", " Cy East ", " cy@example.test ", "2026-01-01 09:00:00"],
            ]),
            _table("customer_crosswalk", "legacy_customer_id:VARCHAR,target_customer_id:VARCHAR", [
                ["lc1", "tc1"], ["lc3", "tc3"],
            ]),
            _table("legacy_payments", "payment_id:VARCHAR,legacy_customer_id:VARCHAR,amount:DECIMAL,state:VARCHAR", [
                ["p1", "lc1", 20, "cleared"], ["p2", "lc1", 30, "cleared"],
                ["p3", "lc1", 100, "pending"], ["p4", "lc2", 15, "cleared"],
            ]),
        ],
        """WITH ranked AS (
          SELECT *,row_number() OVER (PARTITION BY legacy_customer_id
            ORDER BY updated_at DESC,revision_id DESC) AS rn FROM legacy_customers
        ), paid AS (
          SELECT legacy_customer_id,sum(amount) AS cleared_amount FROM legacy_payments
          WHERE state='cleared' GROUP BY legacy_customer_id
        ) SELECT c.legacy_customer_id,x.target_customer_id,trim(c.raw_name) AS normalized_name,
          lower(trim(c.raw_email)) AS normalized_email,coalesce(p.cleared_amount,0) AS cleared_payment_total,
          CASE WHEN x.target_customer_id IS NULL THEN 'quarantine' ELSE 'migrated' END AS migration_status
          FROM ranked c LEFT JOIN customer_crosswalk x USING(legacy_customer_id)
            LEFT JOIN paid p USING(legacy_customer_id)
          WHERE c.rn=1 ORDER BY c.legacy_customer_id""",
        ("Deduplicate source revisions before reconciling payment totals.",
         "Aggregate only cleared payments at the legacy customer grain.",
         "Keep unmatched crosswalk rows in the output and label them quarantine."),
        minutes=75,
    ),
    _mission(
        "arena-h088", "Privacy-Safe Data Lake",
        "A sharing team creates a synthetic, de-identified customer extract. Release policy requires active consent and a mapped surrogate token; direct contact details must be masked before output.",
        "Release only consented records with a non-null surrogate token. Return public token, masked email, masked phone, and region ordered by token. A valid email becomes ***@lowercase-domain; an invalid email becomes null. A ten-digit phone becomes ***-***-last-four digits after removing punctuation; any other phone becomes null. Never return record ID or unmasked contact data.",
        [
            _table("customer_records", "record_id:VARCHAR,email:VARCHAR,phone:VARCHAR,region:VARCHAR,consent:BOOLEAN", [
                ["r1", " Alice@Example.Test ", "555-123-4567", "north", True],
                ["r2", "bob@example.test", "5551234568", "south", False],
                ["r3", "broken-address", "555-123-4569", "east", True],
                ["r4", "cy@example.test", "short", "west", True],
                ["r5", "di@example.test", "555-123-4570", "north", True],
            ]),
            _table("surrogate_tokens", "record_id:VARCHAR,public_token:VARCHAR", [
                ["r1", "tok-a"], ["r2", "tok-b"], ["r3", "tok-c"], ["r4", "tok-d"],
            ]),
        ],
        """WITH prepared AS (
          SELECT t.public_token,c.region,lower(trim(c.email)) AS email,
            regexp_replace(c.phone,'[^0-9]','','g') AS digits
          FROM customer_records c JOIN surrogate_tokens t USING(record_id)
          WHERE c.consent AND t.public_token IS NOT NULL
        ) SELECT public_token,
          CASE WHEN regexp_matches(email,'^[^@ ]+@[^@ ]+\\.[A-Za-z]{2,}$')
            THEN '***@'||split_part(email,'@',2) END AS masked_email,
          CASE WHEN length(digits)=10 THEN '***-***-'||right(digits,4) END AS masked_phone,
          region FROM prepared ORDER BY public_token""",
        ("Filter consent and token mapping before projecting the shared extract.",
         "Validate email and phone shape before creating masked values.",
         "Project only the surrogate token, masked contacts, and permitted region."),
        minutes=70,
    ),
    _mission(
        "arena-h089", "Data Retention and Deletion Compliance",
        "A governance team simulates a deletion run against synthetic records. The decision output is the audit plan; a separate production service would perform any real deletion.",
        "For every record, return record ID, disposition (retain or delete), reason (legal_hold, request, expired, or active), and audit request ID ordered by record ID. Legal hold always retains. Otherwise a deletion request made by the fixed 2026-10-03 12:00 clock deletes; choose the earliest request by time then request ID. Otherwise records created strictly before 2025-10-03 12:00 expire. Only request-driven deletions carry an audit request ID.",
        [
            _table("stored_records", "record_id:VARCHAR,subject_id:VARCHAR,created_at:TIMESTAMP,legal_hold:BOOLEAN", [
                ["r1", "s1", "2025-01-01 00:00:00", False],
                ["r2", "s2", "2026-01-01 00:00:00", False],
                ["r3", "s3", "2025-01-01 00:00:00", True],
                ["r4", "s4", "2025-10-03 12:00:00", False],
                ["r5", "s5", "2026-01-01 00:00:00", False],
            ]),
            _table("deletion_requests", "request_id:VARCHAR,subject_id:VARCHAR,requested_at:TIMESTAMP", [
                ["q1", "s2", "2026-10-01 09:00:00"],
                ["q2", "s2", "2026-10-02 09:00:00"],
                ["q3", "s3", "2026-10-01 09:00:00"],
                ["q4", "s5", "2026-10-04 09:00:00"],
            ]),
        ],
        """WITH ranked_requests AS (
          SELECT *,row_number() OVER (PARTITION BY subject_id
            ORDER BY requested_at,request_id) AS rn
          FROM deletion_requests WHERE requested_at<=TIMESTAMP '2026-10-03 12:00:00'
        ) SELECT r.record_id,
          CASE WHEN r.legal_hold THEN 'retain'
            WHEN q.request_id IS NOT NULL OR r.created_at<TIMESTAMP '2025-10-03 12:00:00'
              THEN 'delete' ELSE 'retain' END AS disposition,
          CASE WHEN r.legal_hold THEN 'legal_hold' WHEN q.request_id IS NOT NULL THEN 'request'
            WHEN r.created_at<TIMESTAMP '2025-10-03 12:00:00' THEN 'expired'
            ELSE 'active' END AS reason,
          CASE WHEN NOT r.legal_hold THEN q.request_id END AS audit_request_id
          FROM stored_records r LEFT JOIN ranked_requests q
            ON r.subject_id=q.subject_id AND q.rn=1
          ORDER BY r.record_id""",
        ("Apply the legal hold override before considering deletion reasons.",
         "Only requests received by the fixed clock count; rank eligible requests per subject.",
         "Expiration uses a strict cutoff, while request-driven deletion carries the selected request ID."),
        minutes=70,
    ),
]


def generate_hard_rows(slug: str, seed: str) -> dict[str, list[list]]:
    """Build private rows from a versioned seed without exposing reference data."""
    mission = next((item for item in HARD_SQL_MISSIONS if item["slug"] == slug), None)
    if mission is None:
        raise ValueError("Unknown Hard SQL mission")
    rng = Random(f"{GENERATOR_VERSION}:{slug}:{seed}")
    sources = deepcopy(mission["tables"])
    aliases: dict[tuple[str, str], str] = {}
    for source in sources:
        for row in source["rows"]:
            for index, column in enumerate(source["columns"]):
                value = row[index]
                name = column["name"]
                if value is None:
                    continue
                if name.endswith("_id") and isinstance(value, str):
                    key = (name, value)
                    if key not in aliases:
                        aliases[key] = f"{value}-x{rng.getrandbits(28):07x}"
                    row[index] = aliases[key]
                elif column["type"] == "DECIMAL" and isinstance(value, (int, float)) and value > 0:
                    row[index] = round(value * rng.choice((0.8, 1.2, 1.5)), 2)
        rng.shuffle(source["rows"])

    suffix = f"{rng.getrandbits(32):08x}"
    if slug == "arena-h072":
        sources[0]["rows"].extend([
            [f"z1-{suffix}", f"seed-{suffix}", "Jaipur", "2026-01-01 00:00:00", "2026-01-01 01:00:00"],
            [f"z2-{suffix}", f"seed-{suffix}", "Surat", "2026-04-01 00:00:00", "2026-04-01 01:00:00"],
            [f"z3-{suffix}", f"seed-{suffix}", "Bhopal", "2026-04-01 00:00:00", "2026-04-02 01:00:00"],
        ])
    elif slug == "arena-h073":
        sources[0]["rows"].extend([
            [f"z1-{suffix}", f"seed-{suffix}", "2026-10-01 08:00:00", "insert", "open", 25],
            [f"z2-{suffix}", f"seed-{suffix}", "2026-10-01 09:00:00", "delete", None, None],
            [f"z3-{suffix}", f"seed-{suffix}", "2026-10-01 10:00:00", "insert", "reopened", 35],
        ])
    elif slug == "arena-h074":
        order = f"seed-{suffix}"
        sources[0]["rows"].append([order, 100 + rng.randrange(1, 50), "completed"])
        sources[1]["rows"].extend([[f"s1-{suffix}", order, 60, "settled"],
                                     [f"s2-{suffix}", order, 25, "settled"]])
        sources[2]["rows"].append([f"r-{suffix}", order, 10, "paid"])
        sources[3]["rows"].append([f"c-{suffix}", order, 5, "lost"])
        sources[4]["rows"].append([f"f-{suffix}", order, 2,])
    elif slug == "arena-h085":
        customer = f"seed-{suffix}"
        sources[0]["rows"].extend([
            [f"f1-{suffix}", customer, "2026-02-01 00:00:00", 17],
            [f"f2-{suffix}", customer, "2026-01-31 23:59:59", 19],
        ])
        sources[1]["rows"].extend([
            [customer, "central", "2026-01-01 00:00:00", "2026-02-01 00:00:00"],
            [customer, "coastal", "2026-02-01 00:00:00", None],
        ])
    elif slug == "arena-h086":
        account = f"seed-{suffix}"
        sources[0]["rows"].append([f"sample-{suffix}", account, "2026-10-02 12:00:00"])
        sources[1]["rows"].extend([
            [f"t1-{suffix}", account, "2026-10-01 12:00:00", "2026-10-01 12:01:00", 13],
            [f"t2-{suffix}", account, "2026-10-02 11:59:59", "2026-10-02 13:00:00", 29],
        ])
    elif slug == "arena-h090":
        dataset = f"seed-{suffix}"
        sources[0]["rows"].append([
            dataset, "2026-10-03", 15 + rng.randrange(10), "schema-new",
            "2026-10-03 11:00:00", 150,
        ])
        sources[1]["rows"].append([dataset, 40, 100, "schema-old", 30, 100])
    elif slug == "arena-h097":
        customer = f"seed-{suffix}"
        sources[0]["rows"].extend([
            [f"r1-{suffix}", f"sample-{suffix}", customer, "2026-10-02 12:00:00", 0, "2026-10-02 13:00:00"],
            [f"r2-{suffix}", f"sample-{suffix}", customer, "2026-10-02 12:00:00", 1, "2026-10-02 14:00:00"],
        ])
        sources[1]["rows"].extend([
            [f"f1-{suffix}", customer, "2026-10-02 11:00:00", "2026-10-02 11:01:00", 15],
            [f"f2-{suffix}", customer, "2026-10-02 11:30:00", "2026-10-02 13:00:00", 30],
        ])
    elif slug == "arena-h094":
        run = f"run-{suffix}"
        source = f"upstream-{suffix}"
        target = f"downstream-{suffix}"
        sources[0]["rows"].append([run, f"job-{suffix}", "success"])
        sources[1]["rows"].append([run, source])
        sources[2]["rows"].extend([
            [run, target, "committed"], [run, f"staged-{suffix}", "staged"],
        ])
    elif slug == "arena-h084":
        legacy = f"legacy-{suffix}"
        target = f"target-{suffix}"
        sources[0]["rows"].extend([
            [f"r1-{suffix}", legacy, " Old Name ", " OLD@EXAMPLE.TEST ", "2026-01-01 09:00:00"],
            [f"r2-{suffix}", legacy, " New Name ", " NEW@EXAMPLE.TEST ", "2026-01-02 09:00:00"],
        ])
        sources[1]["rows"].append([legacy, target])
        sources[2]["rows"].extend([
            [f"p1-{suffix}", legacy, 17, "cleared"],
            [f"p2-{suffix}", legacy, 30, "pending"],
        ])
    elif slug == "arena-h088":
        record = f"record-{suffix}"
        sources[0]["rows"].extend([
            [record, f" Seed{suffix}@Example.Test ", "555-987-4321", "central", True],
            [f"blocked-{suffix}", "private@example.test", "555-987-4322", "central", False],
        ])
        sources[1]["rows"].extend([
            [record, f"tok-{suffix}"], [f"blocked-{suffix}", f"blocked-tok-{suffix}"],
        ])
    elif slug == "arena-h089":
        subject = f"subject-{suffix}"
        sources[0]["rows"].extend([
            [f"record1-{suffix}", subject, "2025-10-03 11:59:59", False],
            [f"record2-{suffix}", subject, "2026-01-01 00:00:00", True],
        ])
        sources[1]["rows"].extend([
            [f"request1-{suffix}", subject, "2026-10-03 12:00:00"],
            [f"request2-{suffix}", subject, "2026-10-04 12:00:00"],
        ])
    return {source["table"]: source["rows"] for source in sources}
