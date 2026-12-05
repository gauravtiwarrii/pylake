"""Arena V3 Medium SQL missions and reproducible synthetic fixtures.

Only missions whose complete learning objective can be graded as a read-only
result set belong in ``MEDIUM_MISSIONS``. File, stateful, and measured-performance
missions remain in the roadmap until their own evaluator contracts exist.
"""

from __future__ import annotations

from copy import deepcopy
from datetime import date, datetime, timedelta
from decimal import Decimal
from random import Random

import duckdb


def _table(name: str, schema: str, rows: list[list]) -> dict:
    columns = []
    for item in schema.split(","):
        field, kind = item.strip().split(":")
        columns.append({"name": field, "type": kind, "description": f"Synthetic {field.replace('_', ' ')}."})
    return {"table": name, "columns": columns, "rows": rows}


def reference_result(tables: list[dict], sql: str) -> tuple[list[str], list[list]]:
    """Evaluate a trusted, server-held reference query for fixture verification."""
    with duckdb.connect(":memory:") as connection:
        for source in tables:
            declarations = ", ".join(
                f'"{column["name"]}" {"DECIMAL(12,2)" if column["type"] == "DECIMAL" else column["type"]}'
                for column in source["columns"]
            )
            connection.execute(f'CREATE TABLE "{source["table"]}" ({declarations})')
            if source["rows"]:
                marks = ",".join("?" for _ in source["columns"])
                connection.executemany(
                    f'INSERT INTO "{source["table"]}" VALUES ({marks})', source["rows"]
                )
        cursor = connection.execute(sql)
        columns = [item[0] for item in cursor.description]
        rows = []
        for record in cursor.fetchall():
            rows.append([
                float(value) if isinstance(value, Decimal) else
                value.isoformat() if isinstance(value, (date, datetime)) else value
                for value in record
            ])
        return columns, rows


def _mission(slug: str, title: str, scenario: str, task: str,
             tables: list[dict], sql: str, hints: tuple[str, str, str],
             *, minutes: int = 30) -> dict:
    columns, rows = reference_result(tables, sql)
    first = tables[0]
    return {
        "slug": slug, "version": 1, "title": title,
        "category": "Data engineering", "difficulty": "Data Engineer",
        "difficulty_rank": 3, "estimated_minutes": minutes, "xp_reward": 180,
        "summary": task, "business_context": scenario, "problem_statement": task,
        "requirements": [task, f"Return {', '.join(columns)} in that order.",
                         "Follow the ordering and tie rules in the mission instructions."],
        "acceptance_criteria": ["Match the published example and seeded protected fixtures.",
                                "Return the exact output schema and ordered rows.",
                                "Use the supplied synthetic source tables."],
        "resource_constraints": "Read-only DuckDB SQL over synthetic tables; bounded local execution.",
        "table": first["table"], "columns": first["columns"], "rows": first["rows"],
        "tables": tables, "expected_columns": columns, "expected_rows": rows,
        "required_columns": [], "reference_sql": sql,
        "starter_code": f"-- {task}\nSELECT * FROM {first['table']} LIMIT 5;",
        "hint_levels": [hints[0], hints[1], hints[2],
                        f"Check the exact output columns: {', '.join(columns)}.",
                        "Compare your result with the public example, then submit for a seeded private fixture."],
        "generator_version": "medium-v1", "evaluator_type": "sql-result-v2",
    }


MEDIUM_MISSIONS = [
    _mission("arena-m031", "Customer 360 Integration",
        "A service manager needs a single account view from CRM, orders, and support without multiplying order totals by ticket count.",
        "Return each active customer's ID, completed order count, completed spend, and ticket count; include customers with no orders or tickets, sorted by customer ID.",
        [_table("customers", "customer_id:VARCHAR,active:BOOLEAN", [["c1", True], ["c2", True], ["c3", False], ["c4", True]]),
         _table("orders", "order_id:VARCHAR,customer_id:VARCHAR,amount:DECIMAL,status:VARCHAR", [["o1", "c1", 40, "completed"], ["o2", "c1", 20, "completed"], ["o3", "c1", 90, "cancelled"], ["o4", "c2", 15, "completed"]]),
         _table("tickets", "ticket_id:VARCHAR,customer_id:VARCHAR", [["t1", "c1"], ["t2", "c1"], ["t3", "c2"], ["t4", "c2"]])],
        "WITH o AS (SELECT customer_id, count(*) AS order_count, sum(amount) AS completed_spend FROM orders WHERE status='completed' GROUP BY customer_id), t AS (SELECT customer_id, count(*) AS ticket_count FROM tickets GROUP BY customer_id) SELECT c.customer_id, coalesce(o.order_count,0) AS order_count, coalesce(o.completed_spend,0) AS completed_spend, coalesce(t.ticket_count,0) AS ticket_count FROM customers c LEFT JOIN o ON c.customer_id=o.customer_id LEFT JOIN t ON c.customer_id=t.customer_id WHERE c.active ORDER BY c.customer_id",
        ("List the grain of each source before joining.", "Aggregate orders and tickets separately by customer.", "Left join both summaries to active customers; coalesce missing metrics to zero.")),
    _mission("arena-m032", "Monthly Recurring Revenue",
        "Finance is closing two monthly subscription ledgers and excludes cancelled subscriptions after their cancellation month.",
        "For each reporting month, return the active subscription count and monthly recurring revenue, ordered by month.",
        [_table("reporting_months", "report_month:DATE", [["2026-09-01"], ["2026-10-01"], ["2026-11-01"]]),
         _table("subscriptions", "subscription_id:VARCHAR,start_month:DATE,cancel_month:DATE,monthly_fee:DECIMAL", [["s1", "2026-09-01", None, 25], ["s2", "2026-09-01", "2026-10-01", 40], ["s3", "2026-10-01", None, 15]])],
        "SELECT m.report_month, count(s.subscription_id) AS active_subscriptions, coalesce(sum(s.monthly_fee),0) AS mrr FROM reporting_months m LEFT JOIN subscriptions s ON s.start_month<=m.report_month AND (s.cancel_month IS NULL OR s.cancel_month>m.report_month) GROUP BY m.report_month ORDER BY m.report_month",
        ("Use the reporting calendar as the output grain.", "An active subscription starts by the report month and has no earlier or same-month cancellation.", "Left join the active set and use COUNT(subscription_id), not COUNT(*).")),
    _mission("arena-m033", "Customer Cohort Analysis",
        "Growth wants to compare the first two months of activity for customer acquisition cohorts.",
        "Return cohort month, activity month, active customers, cohort size, and retention percentage rounded to two decimals; only completed orders count.",
        [_table("orders", "order_id:VARCHAR,customer_id:VARCHAR,order_month:DATE,status:VARCHAR", [["o1", "c1", "2026-08-01", "completed"], ["o2", "c1", "2026-09-01", "completed"], ["o3", "c2", "2026-08-01", "completed"], ["o4", "c2", "2026-08-01", "completed"], ["o5", "c3", "2026-09-01", "completed"], ["o6", "c3", "2026-10-01", "cancelled"]])],
        "WITH valid AS (SELECT DISTINCT customer_id, order_month FROM orders WHERE status='completed'), cohort AS (SELECT customer_id, min(order_month) AS cohort_month FROM valid GROUP BY customer_id), sizes AS (SELECT cohort_month, count(*) AS cohort_size FROM cohort GROUP BY cohort_month) SELECT c.cohort_month,v.order_month AS activity_month,count(DISTINCT v.customer_id) AS active_customers,s.cohort_size,round(100.0*count(DISTINCT v.customer_id)/s.cohort_size,2) AS retention_pct FROM valid v JOIN cohort c USING(customer_id) JOIN sizes s USING(cohort_month) GROUP BY c.cohort_month,v.order_month,s.cohort_size ORDER BY c.cohort_month,v.order_month",
        ("Find each customer's first completed order month.", "Deduplicate customer-month activity before counting retention.", "Join cohort sizes to distinct activity and divide by original cohort size.")),
    _mission("arena-m034", "Rolling Sales Average",
        "A retail analyst needs a seven-calendar-day trend even when some dates have no orders.",
        "Return every calendar date, daily completed revenue, and trailing seven-day average rounded to two decimals, sorted by date.",
        [_table("calendar_days", "business_date:DATE", [[f"2026-10-{day:02d}" ] for day in range(1,10)]),
         _table("orders", "order_id:VARCHAR,business_date:DATE,amount:DECIMAL,status:VARCHAR", [["o1", "2026-10-01", 10, "completed"], ["o2", "2026-10-01", 20, "completed"], ["o3", "2026-10-03", 14, "completed"], ["o4", "2026-10-03", 90, "cancelled"], ["o5", "2026-10-08", 7, "completed"]])],
        "WITH daily AS (SELECT c.business_date,coalesce(sum(o.amount),0) AS daily_revenue FROM calendar_days c LEFT JOIN orders o ON o.business_date=c.business_date AND o.status='completed' GROUP BY c.business_date) SELECT business_date,daily_revenue,round(avg(daily_revenue) OVER (ORDER BY business_date ROWS BETWEEN 6 PRECEDING AND CURRENT ROW),2) AS trailing_7_day_avg FROM daily ORDER BY business_date",
        ("Start with the complete calendar, not the sparse orders.", "Aggregate completed revenue at calendar-day grain.", "Apply a seven-row trailing window after filling zero-revenue dates.")),
    _mission("arena-m035", "Top N Products per Region",
        "Regional merchandisers need the top two products in each region, with stable ties.",
        "Return region, product ID, revenue, and rank for the top two products per region; break revenue ties by product ID.",
        [_table("sales", "sale_id:VARCHAR,region:VARCHAR,product_id:VARCHAR,amount:DECIMAL", [["s1", "east", "p1", 20], ["s2", "east", "p1", 10], ["s3", "east", "p2", 30], ["s4", "east", "p3", 5], ["s5", "west", "p4", 40], ["s6", "west", "p5", 25], ["s7", "west", "p6", 10]])],
        "WITH totals AS (SELECT region,product_id,sum(amount) AS revenue FROM sales GROUP BY region,product_id), ranked AS (SELECT *,row_number() OVER (PARTITION BY region ORDER BY revenue DESC,product_id) AS product_rank FROM totals) SELECT region,product_id,revenue,product_rank FROM ranked WHERE product_rank<=2 ORDER BY region,product_rank",
        ("Aggregate sales before ranking products.", "Use ROW_NUMBER partitioned by region.", "Sort the window by revenue descending and product ID ascending.")),
    _mission("arena-m036", "Customer Churn Detection",
        "Success operations defines churn as completed activity in September with none in October.",
        "Return each churned customer ID and their September spend, ordered by customer ID.",
        [_table("orders", "order_id:VARCHAR,customer_id:VARCHAR,order_month:DATE,amount:DECIMAL,status:VARCHAR", [["o1", "c1", "2026-09-01", 20, "completed"], ["o2", "c1", "2026-09-01", 5, "completed"], ["o3", "c2", "2026-09-01", 15, "completed"], ["o4", "c2", "2026-10-01", 10, "completed"], ["o5", "c3", "2026-09-01", 8, "cancelled"], ["o6", "c4", "2026-10-01", 9, "completed"]])],
        "SELECT customer_id,sum(amount) AS september_spend FROM orders WHERE status='completed' AND order_month=DATE '2026-09-01' AND customer_id NOT IN (SELECT customer_id FROM orders WHERE status='completed' AND order_month=DATE '2026-10-01') GROUP BY customer_id ORDER BY customer_id",
        ("Define the two observation periods explicitly.", "Only completed orders create activity.", "Exclude September customers with completed October orders before grouping spend.")),
    _mission("arena-m037", "Event Sessionization",
        "The web team treats a gap longer than 30 minutes as the start of a new session.",
        "Return user ID, session number, first event time, last event time, and event count; sort by user and session.",
        [_table("web_events", "event_id:VARCHAR,user_id:VARCHAR,event_at:TIMESTAMP", [["e1", "u1", "2026-10-01 09:00:00"], ["e2", "u1", "2026-10-01 09:20:00"], ["e3", "u1", "2026-10-01 10:00:00"], ["e4", "u2", "2026-10-01 09:05:00"], ["e5", "u2", "2026-10-01 09:35:00"]])],
        "WITH gaps AS (SELECT *,lag(event_at) OVER (PARTITION BY user_id ORDER BY event_at,event_id) AS previous_at FROM web_events), flags AS (SELECT *,CASE WHEN previous_at IS NULL OR event_at>previous_at+INTERVAL 30 MINUTE THEN 1 ELSE 0 END AS new_session FROM gaps), numbered AS (SELECT *,sum(new_session) OVER (PARTITION BY user_id ORDER BY event_at,event_id ROWS UNBOUNDED PRECEDING) AS session_number FROM flags) SELECT user_id,session_number,min(event_at) AS first_event_at,max(event_at) AS last_event_at,count(*) AS event_count FROM numbered GROUP BY user_id,session_number ORDER BY user_id,session_number",
        ("Order events within each user before comparing gaps.", "A gap of exactly 30 minutes stays in the same session.", "Cumulatively sum session-start flags, then aggregate at user-session grain.")),
    _mission("arena-m038", "Order Funnel Analytics",
        "Product analytics counts unique shoppers reaching each commerce stage during a launch.",
        "Return stage and unique user count in cart, checkout, payment, purchase order; repeated events count once.",
        [_table("funnel_events", "event_id:VARCHAR,user_id:VARCHAR,stage:VARCHAR", [["e1", "u1", "cart"], ["e2", "u1", "cart"], ["e3", "u1", "checkout"], ["e4", "u1", "payment"], ["e5", "u1", "purchase"], ["e6", "u2", "cart"], ["e7", "u2", "checkout"], ["e8", "u3", "cart"]])],
        "SELECT stage,count(DISTINCT user_id) AS users FROM funnel_events WHERE stage IN ('cart','checkout','payment','purchase') GROUP BY stage ORDER BY CASE stage WHEN 'cart' THEN 1 WHEN 'checkout' THEN 2 WHEN 'payment' THEN 3 ELSE 4 END",
        ("The metric is shoppers, not events.", "Deduplicate by user within each stage.", "Use the specified business stage order, not alphabetical order.")),
    _mission("arena-m039", "Slowly Changing Dimension Type 1",
        "A customer dimension receives late duplicate updates and keeps only the latest current value.",
        "Return each customer ID, latest city, and source timestamp; use event ID to break timestamp ties.",
        [_table("customer_updates", "event_id:VARCHAR,customer_id:VARCHAR,city:VARCHAR,updated_at:TIMESTAMP", [["e1", "c1", "Pune", "2026-10-01 10:00:00"], ["e2", "c1", "Delhi", "2026-10-02 10:00:00"], ["e3", "c2", "Goa", "2026-10-01 10:00:00"], ["e4", "c2", "Mumbai", "2026-10-01 10:00:00"]])],
        "WITH ranked AS (SELECT *,row_number() OVER (PARTITION BY customer_id ORDER BY updated_at DESC,event_id DESC) AS rn FROM customer_updates) SELECT customer_id,city,updated_at FROM ranked WHERE rn=1 ORDER BY customer_id",
        ("Choose one source update per business key.", "Order timestamp descending, then event ID descending.", "Filter ROW_NUMBER to one before projecting the dimension fields.")),
    _mission("arena-m040", "Incremental Data Extraction",
        "A batch extractor resumes after timestamp 10:00 and ID r2, using a compound watermark to avoid gaps.",
        "Return record ID, updated time, and payload for rows strictly after the watermark, ordered by timestamp and ID.",
        [_table("source_records", "record_id:VARCHAR,updated_at:TIMESTAMP,payload:VARCHAR", [["r1", "2026-10-01 09:59:00", "old"], ["r2", "2026-10-01 10:00:00", "old"], ["r3", "2026-10-01 10:00:00", "new"], ["r4", "2026-10-01 10:01:00", "new"]])],
        "SELECT record_id,updated_at,payload FROM source_records WHERE updated_at>TIMESTAMP '2026-10-01 10:00:00' OR (updated_at=TIMESTAMP '2026-10-01 10:00:00' AND record_id>'r2') ORDER BY updated_at,record_id",
        ("A timestamp alone loses rows on a tied boundary.", "Compare both updated_at and record_id against the watermark.", "Use strict tuple ordering and return rows in extraction order.")),
    _mission("arena-m041", "Order-Payment Reconciliation",
        "Finance compares completed order totals with settled payments and needs to see missing, partial, and overpaid balances.",
        "Return order ID, order amount, settled amount, and reconciliation status for every completed order, ordered by ID.",
        [_table("orders", "order_id:VARCHAR,amount:DECIMAL,status:VARCHAR", [["o1", 100, "completed"], ["o2", 50, "completed"], ["o3", 30, "completed"], ["o4", 20, "cancelled"], ["o5", 12, "completed"]]),
         _table("payments", "payment_id:VARCHAR,order_id:VARCHAR,amount:DECIMAL,status:VARCHAR", [["p1", "o1", 40, "settled"], ["p2", "o1", 60, "settled"], ["p3", "o2", 25, "settled"], ["p4", "o3", 40, "settled"], ["p5", "o2", 99, "failed"]])],
        "WITH settled AS (SELECT order_id,sum(amount) AS paid FROM payments WHERE status='settled' GROUP BY order_id) SELECT o.order_id,o.amount AS order_amount,coalesce(s.paid,0) AS settled_amount,CASE WHEN s.paid IS NULL THEN 'unmatched' WHEN s.paid<o.amount THEN 'partial' WHEN s.paid>o.amount THEN 'overpaid' ELSE 'matched' END AS reconciliation_status FROM orders o LEFT JOIN settled s USING(order_id) WHERE o.status='completed' ORDER BY o.order_id",
        ("Filter source orders and payments by their business statuses.", "Aggregate settled payments before joining to orders.", "Compare the settled total with the order amount, including missing settlements.")),
    _mission("arena-m042", "Cross-Source Identity Matching",
        "CRM and support use different casing and whitespace for customer emails; operations needs exact normalized matches.",
        "Return CRM customer ID and support profile ID for unique normalized email matches, ordered by CRM ID.",
        [_table("crm_customers", "customer_id:VARCHAR,email:VARCHAR", [["c1", " A@Example.com "] , ["c2", "b@example.com"], ["c3", "shared@example.com"]]),
         _table("support_profiles", "profile_id:VARCHAR,email:VARCHAR", [["p1", "a@example.com"], ["p2", " B@EXAMPLE.COM "], ["p3", "shared@example.com"], ["p4", " shared@example.com "]])],
        "WITH c AS (SELECT customer_id,lower(trim(email)) AS email_key FROM crm_customers), s AS (SELECT profile_id,lower(trim(email)) AS email_key FROM support_profiles), unique_s AS (SELECT email_key,min(profile_id) AS profile_id FROM s GROUP BY email_key HAVING count(*)=1) SELECT c.customer_id,u.profile_id FROM c JOIN unique_s u USING(email_key) WHERE c.email_key<>'' ORDER BY c.customer_id",
        ("Normalize both sides with the same rules.", "A support email mapping to multiple profiles is ambiguous.", "Join only uniquely mapped normalized support emails.")),
    _mission("arena-m043", "Data Contract Validator",
        "An order feed must have unique IDs, parseable positive amounts, and supported statuses before finance accepts it.",
        "Return each invalid row ID and an error reason; use missing_id, duplicate_id, invalid_amount, invalid_status precedence, sorted by row ID.",
        [_table("raw_orders", "row_id:VARCHAR,order_id:VARCHAR,raw_amount:VARCHAR,status:VARCHAR", [["r1", "o1", "20.00", "completed"], ["r2", None, "10.00", "completed"], ["r3", "o2", "15.00", "completed"], ["r4", "o2", "15.00", "completed"], ["r5", "o3", "-5.00", "completed"], ["r6", "o4", "10.00", "unknown"], ["r7", "o5", "not-a-number", "completed"]])],
        "WITH checked AS (SELECT *,count(*) OVER (PARTITION BY order_id) AS id_count,try_cast(raw_amount AS DECIMAL(12,2)) AS amount FROM raw_orders) SELECT row_id,CASE WHEN order_id IS NULL OR trim(order_id)='' THEN 'missing_id' WHEN id_count>1 THEN 'duplicate_id' WHEN amount IS NULL OR amount<=0 THEN 'invalid_amount' WHEN status NOT IN ('completed','cancelled','pending') OR status IS NULL THEN 'invalid_status' END AS error_reason FROM checked WHERE error_reason IS NOT NULL ORDER BY row_id",
        ("Validation order is part of the contract.", "Use a window count to detect duplicate business IDs.", "Build a CASE expression in the specified precedence and filter valid rows.")),
    _mission("arena-m044", "Nested JSON Flattening",
        "Commerce event payloads arrive as JSON strings with nested customer and order fields.",
        "Return event ID, customer ID, order ID, and amount from valid order events, sorted by event ID.",
        [_table("raw_events", "event_id:VARCHAR,payload:VARCHAR", [["e1", '{"type":"order","customer":{"id":"c1"},"order":{"id":"o1","amount":12.5}}'], ["e2", '{"type":"view","customer":{"id":"c2"}}'], ["e3", '{"type":"order","customer":{"id":"c3"},"order":{"id":"o3","amount":0}}']])],
        "SELECT event_id,json_extract_string(payload,'$.customer.id') AS customer_id,json_extract_string(payload,'$.order.id') AS order_id,try_cast(json_extract_string(payload,'$.order.amount') AS DECIMAL(12,2)) AS amount FROM raw_events WHERE json_extract_string(payload,'$.type')='order' ORDER BY event_id",
        ("Check the event type before projecting order fields.", "Use JSON paths for nested IDs and amount.", "Cast the extracted amount to a numeric type and sort deterministically.")),
    _mission("arena-m046", "Many-to-Many Relationship Rescue",
        "Marketing attributes each order to several campaigns, but revenue must count once per order in the company total.",
        "Return campaign ID, attributed order count, and attributed revenue; divide each order evenly across its distinct campaigns and sort by campaign ID.",
        [_table("orders", "order_id:VARCHAR,amount:DECIMAL,status:VARCHAR", [["o1", 100, "completed"], ["o2", 30, "completed"], ["o3", 50, "cancelled"]]),
         _table("attributions", "order_id:VARCHAR,campaign_id:VARCHAR", [["o1", "a"], ["o1", "b"], ["o1", "b"], ["o2", "b"], ["o3", "a"]])],
        "WITH unique_links AS (SELECT DISTINCT order_id,campaign_id FROM attributions), weighted AS (SELECT a.campaign_id,o.order_id,o.amount/count(*) OVER (PARTITION BY o.order_id) AS credit FROM orders o JOIN unique_links a USING(order_id) WHERE o.status='completed') SELECT campaign_id,count(DISTINCT order_id) AS attributed_orders,sum(credit) AS attributed_revenue FROM weighted GROUP BY campaign_id ORDER BY campaign_id",
        ("Duplicate attribution links must not duplicate money.", "Deduplicate order-campaign pairs before calculating weights.", "Allocate each completed order's amount across its distinct campaign links.")),
    _mission("arena-m047", "Product Price History",
        "Finance needs the product price that was in force when each order was booked, not today's price.",
        "Return order ID, price valid-from and exclusive valid-until dates, effective unit price, and historical line revenue; use the price interval containing the order date.",
        [_table("orders", "order_id:VARCHAR,product_id:VARCHAR,order_date:DATE,quantity:INTEGER", [["o1", "p1", "2026-09-10", 2], ["o2", "p1", "2026-10-10", 3], ["o3", "p2", "2026-10-10", 1]]),
         _table("prices", "product_id:VARCHAR,effective_date:DATE,unit_price:DECIMAL", [["p1", "2026-09-01", 10], ["p1", "2026-10-01", 12], ["p2", "2026-08-01", 25]])],
        "WITH intervals AS (SELECT product_id,effective_date AS valid_from,lead(effective_date) OVER (PARTITION BY product_id ORDER BY effective_date) AS valid_until,unit_price FROM prices) SELECT o.order_id,p.valid_from,p.valid_until,p.unit_price,p.unit_price*o.quantity AS line_revenue FROM orders o JOIN intervals p ON p.product_id=o.product_id AND o.order_date>=p.valid_from AND (p.valid_until IS NULL OR o.order_date<p.valid_until) ORDER BY o.order_id",
        ("Derive each price's end date from the next effective date.", "Treat valid-until as exclusive and open-ended intervals as current.", "Join each order to the interval containing its date, then multiply by quantity.")),
    _mission("arena-m048", "Employee Hierarchy Analytics",
        "People operations needs the number of reporting levels beneath the CEO for an access review.",
        "Return employee ID, manager ID, and depth from the root manager; cap recursion at ten levels and sort by depth then employee ID.",
        [_table("employees", "employee_id:VARCHAR,manager_id:VARCHAR", [["e1", None], ["e2", "e1"], ["e3", "e1"], ["e4", "e2"], ["e5", "e4"]])],
        "WITH RECURSIVE hierarchy AS (SELECT employee_id,manager_id,0 AS depth FROM employees WHERE manager_id IS NULL UNION ALL SELECT e.employee_id,e.manager_id,h.depth+1 FROM employees e JOIN hierarchy h ON e.manager_id=h.employee_id WHERE h.depth<10) SELECT employee_id,manager_id,depth FROM hierarchy ORDER BY depth,employee_id",
        ("The root has no manager and depth zero.", "Join each child to its parent's hierarchy row.", "Stop after depth ten and order the resolved levels deterministically.")),
    _mission("arena-m049", "Anomaly Detection Using Z-Scores",
        "Risk analysts flag transactions more than two population standard deviations from the portfolio mean.",
        "Return transaction ID, amount, and z-score rounded to two decimals for absolute z-score above two, sorted by transaction ID.",
        [_table("transactions", "transaction_id:VARCHAR,amount:DECIMAL", [["t1", 10], ["t2", 11], ["t3", 12], ["t4", 10], ["t5", 11], ["t6", 100]])],
        "WITH stats AS (SELECT avg(amount) AS mean_amount,stddev_pop(amount) AS sd FROM transactions), scored AS (SELECT t.transaction_id,t.amount,round((t.amount-s.mean_amount)/nullif(s.sd,0),2) AS z_score FROM transactions t CROSS JOIN stats s) SELECT transaction_id,amount,z_score FROM scored WHERE abs(z_score)>2 ORDER BY transaction_id",
        ("Calculate portfolio-wide mean and population deviation.", "Protect against zero standard deviation with NULLIF.", "Filter absolute z-scores after computing them, then round for output.")),
    _mission("arena-m050", "Percentile-Based Latency Analysis",
        "Platform operations wants a stable latency summary per service from sampled request durations.",
        "Return service, median, P95, and P99 latency using continuous percentiles, rounded to two decimals, sorted by service.",
        [_table("requests", "request_id:VARCHAR,service:VARCHAR,latency_ms:DECIMAL", [["r1", "api", 10], ["r2", "api", 20], ["r3", "api", 30], ["r4", "api", 100], ["r5", "worker", 5], ["r6", "worker", 15], ["r7", "worker", 25]])],
        "SELECT service,round(quantile_cont(latency_ms,0.5),2) AS median_ms,round(quantile_cont(latency_ms,0.95),2) AS p95_ms,round(quantile_cont(latency_ms,0.99),2) AS p99_ms FROM requests GROUP BY service ORDER BY service",
        ("Partition the distribution by service.", "Use continuous, rather than discrete, quantile interpolation.", "Compute three quantiles and round only the final metrics.")),
    _mission("arena-m051", "Geographical Sales Aggregation",
        "Sales leaders compare completed revenue by state after mapping stores through their city hierarchy.",
        "Return country, state, completed order count, and revenue, sorted by country and state.",
        [_table("orders", "order_id:VARCHAR,store_id:VARCHAR,amount:DECIMAL,status:VARCHAR", [["o1", "s1", 20, "completed"], ["o2", "s1", 10, "cancelled"], ["o3", "s2", 15, "completed"], ["o4", "s3", 5, "completed"]]),
         _table("stores", "store_id:VARCHAR,city_id:VARCHAR", [["s1", "city1"], ["s2", "city2"], ["s3", "city3"]]),
         _table("cities", "city_id:VARCHAR,state:VARCHAR,country:VARCHAR", [["city1", "Maharashtra", "India"], ["city2", "Maharashtra", "India"], ["city3", "Goa", "India"]])],
        "SELECT c.country,c.state,count(*) AS order_count,sum(o.amount) AS revenue FROM orders o JOIN stores s USING(store_id) JOIN cities c USING(city_id) WHERE o.status='completed' GROUP BY c.country,c.state ORDER BY c.country,c.state",
        ("Trace each order through its store and city.", "Filter cancelled orders before aggregation.", "Group at country-state grain, not city or store grain.")),
    _mission("arena-m052", "Warehouse Fact Reconciliation",
        "Inventory control compares yesterday's stock plus movements against today's physical count.",
        "Return product ID, expected closing units, observed closing units, and variance for every product, sorted by product ID.",
        [_table("opening_stock", "product_id:VARCHAR,units:INTEGER", [["p1", 10], ["p2", 8], ["p3", 0]]),
         _table("movements", "movement_id:VARCHAR,product_id:VARCHAR,unit_delta:INTEGER", [["m1", "p1", 5], ["m2", "p1", -2], ["m3", "p2", -3]]),
         _table("closing_stock", "product_id:VARCHAR,units:INTEGER", [["p1", 13], ["p2", 4], ["p3", 0]])],
        "WITH moved AS (SELECT product_id,sum(unit_delta) AS delta FROM movements GROUP BY product_id) SELECT o.product_id,o.units+coalesce(m.delta,0) AS expected_units,c.units AS observed_units,c.units-(o.units+coalesce(m.delta,0)) AS variance FROM opening_stock o JOIN closing_stock c USING(product_id) LEFT JOIN moved m USING(product_id) ORDER BY o.product_id",
        ("Opening stock is the base grain.", "Aggregate all signed movements before joining.", "Variance is observed minus expected stock.")),
    _mission("arena-m053", "Schema Evolution Challenge",
        "A customer feed renamed full_name to display_name in version 2 while old records remain valid.",
        "Return record ID, customer ID, normalized display name, and schema version for all valid versions, sorted by record ID.",
        [_table("raw_customers", "record_id:VARCHAR,schema_version:INTEGER,customer_id:VARCHAR,full_name:VARCHAR,display_name:VARCHAR", [["r1", 1, "c1", "Ada West", None], ["r2", 2, "c2", None, "Bo North"], ["r3", 2, "c3", "stale", "Cy East"], ["r4", 3, "c4", None, "unsupported"]])],
        "SELECT record_id,customer_id,CASE WHEN schema_version=1 THEN full_name ELSE display_name END AS normalized_name,schema_version FROM raw_customers WHERE schema_version IN (1,2) AND customer_id IS NOT NULL ORDER BY record_id",
        ("Use schema_version to interpret each record.", "Version 2 display_name takes precedence over legacy full_name.", "Exclude unsupported versions and null customer IDs.")),
    _mission("arena-m054", "Multi-Currency Finance Pipeline",
        "The treasury team converts transactions using the exchange rate effective on their business date and flags missing rates.",
        "Return transaction ID, original currency, USD amount rounded to two decimals, and conversion status, sorted by ID.",
        [_table("transactions", "transaction_id:VARCHAR,business_date:DATE,currency:VARCHAR,amount:DECIMAL", [["t1", "2026-10-01", "EUR", 10], ["t2", "2026-10-02", "EUR", 10], ["t3", "2026-10-01", "USD", 12], ["t4", "2026-10-01", "JPY", 100]]),
         _table("exchange_rates", "business_date:DATE,currency:VARCHAR,usd_rate:DECIMAL", [["2026-10-01", "EUR", 1.10], ["2026-10-02", "EUR", 1.20]])],
        "SELECT t.transaction_id,t.currency,CASE WHEN t.currency='USD' THEN t.amount WHEN r.usd_rate IS NOT NULL THEN round(t.amount*r.usd_rate,2) END AS usd_amount,CASE WHEN t.currency='USD' OR r.usd_rate IS NOT NULL THEN 'converted' ELSE 'missing_rate' END AS conversion_status FROM transactions t LEFT JOIN exchange_rates r ON t.business_date=r.business_date AND t.currency=r.currency ORDER BY t.transaction_id",
        ("Join rates on both currency and business date.", "USD transactions need no exchange-rate row.", "Preserve unmatched currencies and label them missing_rate.")),
    _mission("arena-m055", "Synthetic PII Detection",
        "A governance review scans field samples for synthetic email and phone patterns before sharing a dataset.",
        "Return field ID and detected kind, email or phone, for pattern-matching samples; email takes precedence.",
        [_table("field_samples", "field_id:VARCHAR,sample_value:VARCHAR", [["f1", "alex@example.test"], ["f2", "555-123-4567"], ["f3", "order-123"], ["f4", "bad@domain"], ["f5", "foo@bar.test"]])],
        "SELECT field_id,CASE WHEN regexp_matches(sample_value,'^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$') THEN 'email' WHEN regexp_matches(sample_value,'^[0-9]{3}-[0-9]{3}-[0-9]{4}$') THEN 'phone' END AS detected_kind FROM field_samples WHERE detected_kind IS NOT NULL ORDER BY field_id",
        ("The sample values are synthetic; use explicit documented patterns.", "Match a complete email or phone string, not a substring.", "Evaluate email before phone and omit unmatched fields.")),
    _mission("arena-m056", "Referential Integrity Rescue",
        "A shipment feed references orders that may have been dropped upstream, so orphan rows need quarantine.",
        "Return shipment ID, order ID, and quarantine reason for shipments without a matching order, sorted by shipment ID.",
        [_table("orders", "order_id:VARCHAR", [["o1"], ["o2"]]),
         _table("shipments", "shipment_id:VARCHAR,order_id:VARCHAR", [["s1", "o1"], ["s2", "missing"], ["s3", None], ["s4", "o2"]])],
        "SELECT s.shipment_id,s.order_id,CASE WHEN s.order_id IS NULL THEN 'missing_key' ELSE 'orphan_key' END AS quarantine_reason FROM shipments s LEFT JOIN orders o ON s.order_id=o.order_id WHERE o.order_id IS NULL ORDER BY s.shipment_id",
        ("Preserve every shipment while checking its parent.", "A left join exposes unmatched order keys.", "Distinguish missing shipment keys from non-existent order IDs.")),
    _mission("arena-m057", "Failed Batch Investigation",
        "A pipeline run produced a failed gold task; operations needs the earliest failed upstream task, not every downstream symptom.",
        "Return failed task ID and failure time for tasks with no failed parent, sorted by failure time and task ID.",
        [_table("task_runs", "task_id:VARCHAR,parent_task_id:VARCHAR,status:VARCHAR,finished_at:TIMESTAMP", [["extract", None, "success", "2026-10-01 09:00:00"], ["transform", "extract", "failed", "2026-10-01 09:10:00"], ["gold", "transform", "failed", "2026-10-01 09:12:00"], ["audit", "extract", "failed", "2026-10-01 09:11:00"]])],
        "SELECT t.task_id AS failed_task_id,t.finished_at AS failure_time FROM task_runs t LEFT JOIN task_runs p ON t.parent_task_id=p.task_id WHERE t.status='failed' AND (p.task_id IS NULL OR p.status<>'failed') ORDER BY t.finished_at,t.task_id",
        ("A downstream failed task can be a symptom.", "Join each task to its parent status.", "Keep failed tasks whose immediate parent did not fail and sort by failure time.")),
    _mission("arena-m062", "Silver Layer Transformation",
        "The lakehouse silver step must type amounts, reject invalid records, and keep the latest event per order.",
        "Return order ID, customer ID, typed amount, and event time for the latest valid event per order, sorted by order ID.",
        [_table("bronze_orders", "event_id:VARCHAR,order_id:VARCHAR,customer_id:VARCHAR,raw_amount:VARCHAR,event_at:TIMESTAMP", [["e1", "o1", "c1", "10.50", "2026-10-01 09:00:00"], ["e2", "o1", "c1", "12.00", "2026-10-01 10:00:00"], ["e3", "o2", "c2", "bad", "2026-10-01 09:00:00"], ["e4", "o3", "c3", "4.00", "2026-10-01 09:00:00"]])],
        "WITH typed AS (SELECT *,try_cast(raw_amount AS DECIMAL(12,2)) AS amount FROM bronze_orders), ranked AS (SELECT *,row_number() OVER (PARTITION BY order_id ORDER BY event_at DESC,event_id DESC) AS rn FROM typed WHERE order_id IS NOT NULL AND customer_id IS NOT NULL AND amount>0) SELECT order_id,customer_id,amount,event_at FROM ranked WHERE rn=1 ORDER BY order_id",
        ("Convert raw_amount with a tolerant cast.", "Reject missing keys and non-positive or invalid amounts.", "Choose the latest valid event for each order using timestamp and event ID.")),
    _mission("arena-m063", "Gold Layer Business Metrics",
        "The executive dashboard needs completed order revenue at business-date and region grain.",
        "Return business date, region, order count, and revenue for completed orders, sorted by date and region.",
        [_table("silver_orders", "order_id:VARCHAR,business_date:DATE,region:VARCHAR,amount:DECIMAL,status:VARCHAR", [["o1", "2026-10-01", "east", 20, "completed"], ["o2", "2026-10-01", "east", 10, "completed"], ["o3", "2026-10-01", "west", 5, "cancelled"], ["o4", "2026-10-02", "west", 15, "completed"]])],
        "SELECT business_date,region,count(*) AS order_count,sum(amount) AS revenue FROM silver_orders WHERE status='completed' GROUP BY business_date,region ORDER BY business_date,region",
        ("Gold metrics require a declared reporting grain.", "Use completed orders only.", "Group by business date and region before sorting.")),
    _mission("arena-m064", "Automated Quality Report",
        "A data steward needs a repeatable report of missing customer keys, invalid amounts, and duplicate orders.",
        "Return rule name and failing row count for all three quality rules, sorted by rule name.",
        [_table("orders", "row_id:VARCHAR,order_id:VARCHAR,customer_id:VARCHAR,amount:DECIMAL", [["r1", "o1", "c1", 10], ["r2", "o1", "c1", 10], ["r3", "o2", None, 5], ["r4", "o3", "c2", -1]])],
        "WITH marked AS (SELECT *,count(*) OVER (PARTITION BY order_id) AS copies FROM orders) SELECT 'duplicate_order' AS rule_name,count(*) FILTER (WHERE copies>1) AS failing_rows FROM marked UNION ALL SELECT 'invalid_amount',count(*) FILTER (WHERE amount IS NULL OR amount<=0) FROM marked UNION ALL SELECT 'missing_customer',count(*) FILTER (WHERE customer_id IS NULL OR trim(customer_id)='') FROM marked ORDER BY rule_name",
        ("Report every rule even when its count is zero.", "A window count marks all rows sharing a duplicate order ID.", "Use conditional counts for each rule and combine the three one-row results.")),
    _mission("arena-m067", "Missing Data Backfill",
        "A daily fact table missed source records during a historical load; the backfill output must contain only absent fact IDs.",
        "Return fact ID, business date, and amount for source records in the requested range that are absent from the current fact table, sorted by date and ID.",
        [_table("source_facts", "fact_id:VARCHAR,business_date:DATE,amount:DECIMAL", [["f1", "2026-10-01", 10], ["f2", "2026-10-02", 20], ["f3", "2026-10-03", 30], ["f4", "2026-10-04", 40], ["f5", "2026-10-05", 50]]),
         _table("daily_facts", "fact_id:VARCHAR,business_date:DATE,amount:DECIMAL", [["f1", "2026-10-01", 10], ["f2", "2026-10-02", 20], ["f5", "2026-10-05", 50]])],
        "SELECT s.fact_id,s.business_date,s.amount FROM source_facts s WHERE s.business_date BETWEEN DATE '2026-10-01' AND DATE '2026-10-05' AND NOT EXISTS (SELECT 1 FROM daily_facts f WHERE f.fact_id=s.fact_id) ORDER BY s.business_date,s.fact_id",
        ("The source records contain the rows to recover.", "Compare stable fact IDs to existing outputs to prevent duplicates.", "Restrict the requested date range and return only absent source facts.")),
    _mission("arena-m068", "Log Analytics Pipeline",
        "On-call engineers need hourly error rates from structured application logs.",
        "Return service, hour, total events, error events, and error percentage rounded to two decimals, sorted by service and hour.",
        [_table("app_logs", "log_id:VARCHAR,service:VARCHAR,logged_at:TIMESTAMP,level:VARCHAR", [["l1", "api", "2026-10-01 09:01:00", "INFO"], ["l2", "api", "2026-10-01 09:02:00", "ERROR"], ["l3", "api", "2026-10-01 10:00:00", "ERROR"], ["l4", "worker", "2026-10-01 09:30:00", "WARN"]])],
        "SELECT service,date_trunc('hour',logged_at) AS hour,count(*) AS total_events,count(*) FILTER (WHERE level='ERROR') AS error_events,round(100.0*count(*) FILTER (WHERE level='ERROR')/count(*),2) AS error_pct FROM app_logs GROUP BY service,hour ORDER BY service,hour",
        ("Bucket timestamps at hour grain.", "Count ERROR rows separately from all log rows.", "Divide error count by total count in each service-hour bucket.")),
    _mission("arena-m069", "Dataset Lineage Investigation",
        "A reporting dataset has several indirect upstream dependencies that must be traced for an incident review.",
        "Return each distinct upstream dataset ID and its minimum distance to gold_sales; exclude gold_sales itself and sort by distance then ID.",
        [_table("lineage_edges", "upstream_id:VARCHAR,downstream_id:VARCHAR", [["bronze_orders", "silver_orders"], ["bronze_customers", "silver_customers"], ["silver_orders", "gold_sales"], ["silver_customers", "gold_sales"], ["bronze_orders", "audit_orders"]])],
        "WITH RECURSIVE upstream AS (SELECT upstream_id,1 AS distance FROM lineage_edges WHERE downstream_id='gold_sales' UNION ALL SELECT e.upstream_id,u.distance+1 FROM lineage_edges e JOIN upstream u ON e.downstream_id=u.upstream_id WHERE u.distance<10) SELECT upstream_id AS dataset_id,min(distance) AS distance FROM upstream WHERE upstream_id<>'gold_sales' GROUP BY upstream_id ORDER BY distance,dataset_id",
        ("Begin with direct parents of gold_sales.", "Walk edge upstream_id from each discovered downstream_id.", "Bound recursion and report the minimum path distance for each distinct dependency.")),
]


# These catalog briefs require effects or measurements that result comparison
# cannot prove. They are not exported as runnable missions or awarded XP.
UNSUPPORTED_MEDIUM = {
    "arena-m045": "A star schema produces multiple fact and dimension artifacts.",
    "arena-m058": "Retry policy needs a task failure and retry simulator.",
    "arena-m059": "Partition choice needs measured workload and cardinality limits.",
    "arena-m060": "Parquet optimization needs file schema, rows, and statistics checks.",
    "arena-m061": "Bronze ingestion must persist and inspect raw source metadata.",
    "arena-m065": "Idempotence must compare outputs across two executions.",
    "arena-m066": "Timezone-aware scheduling needs an execution clock and schedule parser.",
    "arena-m070": "Performance optimization needs measured equivalent query executions.",
}


def generate_medium_rows(slug: str, seed: str) -> dict[str, list[list]]:
    """Return reproducible private input tables without exposing reference outputs."""
    mission = next((item for item in MEDIUM_MISSIONS if item["slug"] == slug), None)
    if mission is None:
        raise ValueError("Unknown medium mission")
    rng = Random(f"medium-v1:{slug}:{seed}")
    inputs = deepcopy(mission["tables"])
    # Keep every source's join relationships intact by mapping each identifier
    # token globally. Numeric values vary to defeat public-output memorization.
    aliases: dict[tuple[str, str], str] = {}
    for source in inputs:
        for row in source["rows"]:
            for index, column in enumerate(source["columns"]):
                value = row[index]
                name = column["name"]
                if value is None:
                    continue
                if name.endswith("_id") and isinstance(value, str):
                    canonical = {"manager_id": "employee_id", "parent_task_id": "task_id",
                                 "upstream_id": "dataset_id", "downstream_id": "dataset_id"}.get(name, name)
                    # The extractor's source IDs are compared with a fixed,
                    # documented compound watermark.
                    if slug == "arena-m040" and name == "record_id":
                        continue
                    key = (canonical, value)
                    if key not in aliases:
                        aliases[key] = f"{value}-x{rng.getrandbits(24):06x}"
                    row[index] = aliases[key]
                elif column["type"] == "DECIMAL" and isinstance(value, (int, float)) and value > 0:
                    row[index] = round(value * rng.choice((0.8, 1.2, 1.5)), 2)
        rng.shuffle(source["rows"])
    if slug == "arena-m033":
        sample = list(next(row for row in inputs[0]["rows"] if row[3] == "completed"))
        sample[0] = f"order-{rng.getrandbits(32):08x}"
        sample[1] = f"new-customer-{rng.getrandbits(32):08x}"
        inputs[0]["rows"].append(sample)
    elif slug == "arena-m040":
        inputs[0]["rows"].append([
            f"r-extra-{rng.getrandbits(32):08x}", "2026-10-01 10:02:00", "new"
        ])
    elif slug == "arena-m038":
        sample = list(inputs[0]["rows"][0])
        sample[0] = f"event-{rng.getrandbits(32):08x}"
        sample[1] = f"new-user-{rng.getrandbits(32):08x}"
        sample[2] = "cart"
        inputs[0]["rows"].append(sample)
    elif slug == "arena-m064":
        inputs[0]["rows"].append(list(inputs[0]["rows"][0]))
    elif slug == "arena-m068":
        sample = list(inputs[0]["rows"][0])
        sample[0] = f"log-{rng.getrandbits(32):08x}"
        inputs[0]["rows"].append(sample)
    return {source["table"]: source["rows"] for source in inputs}
