"""Thirty authored Easy SQL missions and deterministic synthetic fixtures.

Only the public example is included in the catalog response. The reference
query and seed-derived rows stay on the server and are versioned with the
mission snapshot. These are development missions; production execution is
still governed by the separate isolated-worker gate.
"""

from __future__ import annotations

from copy import deepcopy
from random import Random

import duckdb


# Column entries are (name, DuckDB type, business meaning). Every query orders
# its output explicitly so rows can be compared without an ordering shortcut.
_SPECS = [
    (
        "Dirty Customer Records", "The CRM migration team must quarantine customer profiles before a campaign sync.",
        "Classify each incomplete profile as missing_email, missing_name, or missing_both; treat blank strings as missing.",
        "customers", [("customer_id", "VARCHAR", "CRM key"), ("full_name", "VARCHAR", "Customer display name"), ("email", "VARCHAR", "Contact address")],
        [["c1", "Asha Rao", "asha@example.test"], ["c2", "", "c2@example.test"], ["c3", "Mira Das", None], ["c4", " ", " "], ["c5", None, "c5@example.test"]],
        "SELECT customer_id, CASE WHEN NULLIF(TRIM(full_name), '') IS NULL AND NULLIF(TRIM(email), '') IS NULL THEN 'missing_both' WHEN NULLIF(TRIM(full_name), '') IS NULL THEN 'missing_name' ELSE 'missing_email' END AS issue FROM customers WHERE NULLIF(TRIM(full_name), '') IS NULL OR NULLIF(TRIM(email), '') IS NULL ORDER BY customer_id",
        "Filter only incomplete records; a whitespace-only value is missing.",
    ),
    (
        "Revenue Dashboard Rescue", "Finance needs a daily sales figure after cancelled and pending orders inflated the dashboard.",
        "Return business_date and completed_revenue for completed orders only, rounded to two decimals and sorted by date.",
        "sales", [("sale_id", "VARCHAR", "Source sale key"), ("business_date", "DATE", "Local accounting date"), ("amount", "DECIMAL", "Sale amount in USD"), ("status", "VARCHAR", "Order state")],
        [["s1", "2026-10-01", 49.95, "completed"], ["s2", "2026-10-01", 100, "cancelled"], ["s3", "2026-10-01", 20.05, "completed"], ["s4", "2026-10-02", 19.99, "completed"], ["s5", "2026-10-03", 4, "pending"]],
        "SELECT business_date, ROUND(SUM(amount), 2) AS completed_revenue FROM sales WHERE status = 'completed' GROUP BY business_date ORDER BY business_date",
        "Filter cancelled and pending sales before grouping by business date.",
    ),
    (
        "Inventory Shortage Alert", "A retail replenishment team needs an actionable list before the next supplier order.",
        "Return product_id and shortage_units for products whose on_hand minus reserved is below reorder_level; sort by largest shortage, then product ID.",
        "inventory", [("product_id", "VARCHAR", "SKU"), ("on_hand", "INTEGER", "Physical units"), ("reserved", "INTEGER", "Allocated units"), ("reorder_level", "INTEGER", "Minimum available units")],
        [["p1", 10, 7, 5], ["p2", 20, 4, 10], ["p3", 6, 6, 2], ["p4", 10, 2, 8]],
        "SELECT product_id, reorder_level - (on_hand - reserved) AS shortage_units FROM inventory WHERE on_hand - reserved < reorder_level ORDER BY shortage_units DESC, product_id",
        "Available units are physical units less reserved units; equality is not a shortage.",
    ),
    (
        "Normalize Customer Emails", "Support agents cannot match duplicate contacts because email input varies in case and spacing.",
        "Return customer_id and normalized_email for syntactically basic addresses; trim and lowercase, and reject blank, malformed, or multi-@ input.",
        "contacts", [("customer_id", "VARCHAR", "Contact key"), ("raw_email", "VARCHAR", "Unvalidated source address")],
        [["c1", " Asha@Example.Test "], ["c2", "BAD-EMAIL"], ["c3", "mira@shop.test"], ["c4", None], ["c5", "x@@test.com"], ["c6", "  " ]],
        "SELECT customer_id, LOWER(TRIM(raw_email)) AS normalized_email FROM contacts WHERE REGEXP_FULL_MATCH(TRIM(raw_email), '[^ @]+@[^ @]+\\.[^ @]+') ORDER BY customer_id",
        "Normalize before validating; require one @ and a dot in the domain.",
    ),
    (
        "Invalid Transaction Detection", "A payments controller needs invalid ledger amounts held out of settlement.",
        "Return transaction_id and issue: non_positive for amounts at or below zero, over_limit above 10000, sorted by ID.",
        "transactions", [("transaction_id", "VARCHAR", "Ledger key"), ("amount", "DECIMAL", "USD amount")],
        [["t1", 12.5], ["t2", 0], ["t3", -5], ["t4", 10000], ["t5", 10000.01]],
        "SELECT transaction_id, CASE WHEN amount <= 0 THEN 'non_positive' ELSE 'over_limit' END AS issue FROM transactions WHERE amount <= 0 OR amount > 10000 ORDER BY transaction_id",
        "The upper limit is inclusive; zero is invalid.",
    ),
    (
        "Date Format Cleanup", "A legacy order feed mixes ISO and day/month/year dates before warehouse loading.",
        "Return record_id, cleaned_date and issue; parse ISO or DD/MM/YYYY, leave invalid dates null and label them invalid_date.",
        "raw_dates", [("record_id", "VARCHAR", "Feed record key"), ("date_text", "VARCHAR", "Raw source date")],
        [["r1", "2026-10-03"], ["r2", "04/10/2026"], ["r3", "31/02/2026"], ["r4", "not-a-date"], ["r5", None]],
        "SELECT record_id, COALESCE(TRY_STRPTIME(date_text, '%Y-%m-%d'), TRY_STRPTIME(date_text, '%d/%m/%Y'))::DATE AS cleaned_date, CASE WHEN COALESCE(TRY_STRPTIME(date_text, '%Y-%m-%d'), TRY_STRPTIME(date_text, '%d/%m/%Y')) IS NULL THEN 'invalid_date' ELSE 'valid' END AS issue FROM raw_dates ORDER BY record_id",
        "TRY_STRPTIME returns null for impossible calendar dates without failing the query.",
    ),
    (
        "Product Category Standardization", "A merchandising export uses inconsistent category labels that split dashboard totals.",
        "Return product_id and canonical_category; map trimmed case-insensitive electronics/electronic to Electronics and apparel/clothing to Apparel, otherwise Other.",
        "products", [("product_id", "VARCHAR", "SKU"), ("category_text", "VARCHAR", "Supplier category")],
        [["p1", " Electronics "], ["p2", "electronic"], ["p3", "CLOTHING"], ["p4", "Apparel"], ["p5", "Home"], ["p6", None]],
        "SELECT product_id, CASE WHEN LOWER(TRIM(category_text)) IN ('electronics','electronic') THEN 'Electronics' WHEN LOWER(TRIM(category_text)) IN ('apparel','clothing') THEN 'Apparel' ELSE 'Other' END AS canonical_category FROM products ORDER BY product_id",
        "Normalize text before mapping synonyms to canonical labels.",
    ),
    (
        "Employee Salary Analysis", "People operations is checking salary ranges across synthetic departments.",
        "Return department, employee_count, min_salary, max_salary, and avg_salary rounded to two decimals; omit rows with null salary from the calculation.",
        "employees", [("employee_id", "VARCHAR", "Synthetic employee key"), ("department", "VARCHAR", "Cost center"), ("salary", "DECIMAL", "Annual USD salary")],
        [["e1", "Data", 80000], ["e2", "Data", 100000], ["e3", "Finance", 70000], ["e4", "Finance", 90000], ["e5", "Finance", None]],
        "SELECT department, COUNT(*) AS employee_count, MIN(salary) AS min_salary, MAX(salary) AS max_salary, ROUND(AVG(salary), 2) AS avg_salary FROM employees WHERE salary IS NOT NULL GROUP BY department ORDER BY department",
        "Filter null salaries before counting employees in each group.",
    ),
    (
        "Failed Payment Monitoring", "Payments reliability needs provider failure rates for incident triage.",
        "Return provider, total_count, failed_count, and failure_pct rounded to two decimals; failed means status = 'failed'.",
        "payments", [("payment_id", "VARCHAR", "Attempt key"), ("provider", "VARCHAR", "Payment processor"), ("status", "VARCHAR", "Attempt state")],
        [["p1", "NorthPay", "failed"], ["p2", "NorthPay", "succeeded"], ["p3", "NorthPay", "pending"], ["p4", "EastPay", "failed"], ["p5", "EastPay", "failed"]],
        "SELECT provider, COUNT(*) AS total_count, COUNT(*) FILTER (WHERE status = 'failed') AS failed_count, ROUND(100.0 * COUNT(*) FILTER (WHERE status = 'failed') / COUNT(*), 2) AS failure_pct FROM payments GROUP BY provider ORDER BY provider",
        "Count all attempts in the denominator, including pending ones.",
    ),
    (
        "Missing Delivery Information", "A fulfillment team must find shipped parcels whose carrier handoff metadata is incomplete.",
        "Return order_id and issue for shipped orders missing tracking_code, delivery_address, or both; blank counts as missing.",
        "shipments", [("order_id", "VARCHAR", "Order key"), ("status", "VARCHAR", "Fulfillment state"), ("tracking_code", "VARCHAR", "Carrier reference"), ("delivery_address", "VARCHAR", "Destination address")],
        [["o1", "shipped", "T001", "1 Main St"], ["o2", "shipped", None, "2 Main St"], ["o3", "shipped", "T003", ""], ["o4", "shipped", " ", None], ["o5", "pending", None, None]],
        "SELECT order_id, CASE WHEN NULLIF(TRIM(tracking_code),'') IS NULL AND NULLIF(TRIM(delivery_address),'') IS NULL THEN 'missing_both' WHEN NULLIF(TRIM(tracking_code),'') IS NULL THEN 'missing_tracking' ELSE 'missing_address' END AS issue FROM shipments WHERE status = 'shipped' AND (NULLIF(TRIM(tracking_code),'') IS NULL OR NULLIF(TRIM(delivery_address),'') IS NULL) ORDER BY order_id",
        "Apply the shipped-state filter before classifying missing values.",
    ),
    (
        "Daily Website Traffic", "A product analyst needs daily traffic from raw page-view events, excluding bot activity.",
        "Return event_date, page_views, and unique_visitors for non-bot page_view events, sorted by date.",
        "web_events", [("event_id", "VARCHAR", "Event key"), ("event_date", "DATE", "Site-local event date"), ("visitor_id", "VARCHAR", "Anonymous visitor key"), ("event_type", "VARCHAR", "Event name"), ("is_bot", "BOOLEAN", "Bot flag")],
        [["v1", "2026-10-01", "u1", "page_view", False], ["v2", "2026-10-01", "u1", "page_view", False], ["v3", "2026-10-01", "u2", "page_view", False], ["v4", "2026-10-01", "bot", "page_view", True], ["v5", "2026-10-02", "u3", "click", False], ["v6", "2026-10-02", "u3", "page_view", False]],
        "SELECT event_date, COUNT(*) AS page_views, COUNT(DISTINCT visitor_id) AS unique_visitors FROM web_events WHERE event_type = 'page_view' AND NOT is_bot GROUP BY event_date ORDER BY event_date",
        "Count page-view rows, but distinct visitors; exclude bots and clicks first.",
    ),
    (
        "Top-Selling Products", "A buyer is ranking products for next week's reorder meeting.",
        "Return product_id and units_sold for completed sales, sorted by units descending and product ID ascending to resolve ties.",
        "sale_lines", [("line_id", "VARCHAR", "Order-line key"), ("product_id", "VARCHAR", "SKU"), ("quantity", "INTEGER", "Units on line"), ("status", "VARCHAR", "Order state")],
        [["l1", "p1", 3, "completed"], ["l2", "p1", 2, "completed"], ["l3", "p2", 5, "completed"], ["l4", "p3", 10, "cancelled"], ["l5", "p3", 1, "completed"]],
        "SELECT product_id, SUM(quantity) AS units_sold FROM sale_lines WHERE status = 'completed' GROUP BY product_id ORDER BY units_sold DESC, product_id",
        "Sum quantities by product; cancelled lines must not influence rank.",
    ),
    (
        "Refund Analytics", "Merchandising needs to compare refund exposure by product category.",
        "Return category, sold_amount, refunded_amount, and refund_pct (refund/sold*100) rounded to two decimals; include categories with no refund.",
        "category_sales", [("sale_id", "VARCHAR", "Sale key"), ("category", "VARCHAR", "Product category"), ("sold_amount", "DECIMAL", "Gross sale USD"), ("refunded_amount", "DECIMAL", "Refund USD")],
        [["s1", "Apparel", 100, 20], ["s2", "Apparel", 50, 0], ["s3", "Home", 40, 0], ["s4", "Home", 60, 10]],
        "SELECT category, ROUND(SUM(sold_amount),2) AS sold_amount, ROUND(SUM(refunded_amount),2) AS refunded_amount, ROUND(100.0 * SUM(refunded_amount) / NULLIF(SUM(sold_amount),0),2) AS refund_pct FROM category_sales GROUP BY category ORDER BY category",
        "Compute each percentage from summed amounts, with a zero-denominator guard.",
    ),
    (
        "Sensor Data Validation", "Cold-chain operations needs bad readings flagged before warehouse temperature alerts are sent.",
        "Return reading_id and issue: temperature_out_of_range if below -20 or above 50, else humidity_out_of_range if below 0 or above 100.",
        "readings", [("reading_id", "VARCHAR", "Sensor event key"), ("temperature_c", "DECIMAL", "Celsius"), ("humidity_pct", "DECIMAL", "Relative humidity")],
        [["r1", 20, 50], ["r2", -21, 40], ["r3", 51, 60], ["r4", 5, -1], ["r5", 10, 101], ["r6", -20, 100]],
        "SELECT reading_id, CASE WHEN temperature_c < -20 OR temperature_c > 50 THEN 'temperature_out_of_range' ELSE 'humidity_out_of_range' END AS issue FROM readings WHERE temperature_c < -20 OR temperature_c > 50 OR humidity_pct < 0 OR humidity_pct > 100 ORDER BY reading_id",
        "Boundary values are valid; check temperature first when both fields are bad.",
    ),
    (
        "Data Freshness Monitoring", "A daily feed monitor checks whether partner extracts arrived by a fixed audit clock.",
        "Using 2026-10-05 12:00:00 as the clock, return source_id and hours_late for records older than 24 hours, rounded to two decimals.",
        "source_updates", [("source_id", "VARCHAR", "Partner source"), ("last_updated_at", "TIMESTAMP", "Last successful load")],
        [["src1", "2026-10-05 11:00:00"], ["src2", "2026-10-04 10:00:00"], ["src3", "2026-10-03 12:00:00"], ["src4", "2026-10-04 12:00:00"]],
        "SELECT source_id, ROUND((DATE_DIFF('second', last_updated_at, TIMESTAMP '2026-10-05 12:00:00') - 86400) / 3600.0, 2) AS hours_late FROM source_updates WHERE last_updated_at < TIMESTAMP '2026-10-04 12:00:00' ORDER BY source_id",
        "Use the supplied fixed clock and a strict 24-hour threshold.",
    ),
    (
        "Customer Phone Cleanup", "A contact center needs consistent phone numbers for callback routing.",
        "Return customer_id and normalized_phone for ten-digit US numbers after removing spaces, dashes, parentheses and dots; discard other lengths.",
        "phone_contacts", [("customer_id", "VARCHAR", "Contact key"), ("raw_phone", "VARCHAR", "Source phone string")],
        [["c1", "(415) 555-0123"], ["c2", "415.555.4567"], ["c3", "415-555-99"], ["c4", " 212 555 0000 "], ["c5", None]],
        "SELECT customer_id, REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g') AS normalized_phone FROM phone_contacts WHERE LENGTH(REGEXP_REPLACE(raw_phone, '[^0-9]', '', 'g')) = 10 ORDER BY customer_id",
        "Strip formatting characters first, then validate digit count.",
    ),
    (
        "Shipping Cost Analytics", "Logistics is comparing carrier spend across delivery zones.",
        "Return zone, shipment_count and avg_cost rounded to two decimals for delivered shipments only; sort by zone.",
        "shipping_costs", [("shipment_id", "VARCHAR", "Parcel key"), ("zone", "VARCHAR", "Delivery zone"), ("cost", "DECIMAL", "Carrier charge USD"), ("status", "VARCHAR", "Shipment state")],
        [["s1", "East", 8, "delivered"], ["s2", "East", 12, "delivered"], ["s3", "West", 15, "delivered"], ["s4", "West", 30, "returned"], ["s5", "West", 5, "delivered"]],
        "SELECT zone, COUNT(*) AS shipment_count, ROUND(AVG(cost),2) AS avg_cost FROM shipping_costs WHERE status = 'delivered' GROUP BY zone ORDER BY zone",
        "Exclude returned parcels from the numerator and denominator.",
    ),
    (
        "Currency Conversion Basics", "Treasury needs a USD-equivalent transaction list from a mixed-currency settlement file.",
        "Return transaction_id and usd_amount, multiplying local amount by the supplied USD-per-unit rate and rounding to two decimals.",
        "fx_transactions", [("transaction_id", "VARCHAR", "Settlement key"), ("local_amount", "DECIMAL", "Amount in source currency"), ("currency", "VARCHAR", "ISO currency"), ("usd_per_unit", "DECIMAL", "USD for one source unit")],
        [["t1", 100, "USD", 1], ["t2", 80, "EUR", 1.1], ["t3", 1000, "JPY", 0.01], ["t4", 4.25, "EUR", 1.1]],
        "SELECT transaction_id, ROUND(local_amount * usd_per_unit, 2) AS usd_amount FROM fx_transactions ORDER BY transaction_id",
        "The supplied rate is USD per source unit, so multiply.",
    ),
    (
        "Data Completeness Report", "The CRM data steward needs a weekly completeness summary before export.",
        "Return total_rows, missing_email, missing_phone, and email_complete_pct rounded to two decimals; blank or null is missing.",
        "profiles", [("profile_id", "VARCHAR", "Profile key"), ("email", "VARCHAR", "Email address"), ("phone", "VARCHAR", "Phone number")],
        [["p1", "a@example.test", "4155550000"], ["p2", None, "4155550001"], ["p3", "", None], ["p4", "b@example.test", " " ]],
        "SELECT COUNT(*) AS total_rows, COUNT(*) FILTER (WHERE NULLIF(TRIM(email),'') IS NULL) AS missing_email, COUNT(*) FILTER (WHERE NULLIF(TRIM(phone),'') IS NULL) AS missing_phone, ROUND(100.0 * COUNT(*) FILTER (WHERE NULLIF(TRIM(email),'') IS NOT NULL) / NULLIF(COUNT(*),0),2) AS email_complete_pct FROM profiles",
        "Use conditional counts; null and whitespace-only strings both count as missing.",
    ),
    (
        "Customer Age Segmentation", "Growth needs non-identifying age bands for a synthetic customer cohort.",
        "Return customer_id and age_group: under_18, 18_to_34, 35_to_64, or 65_plus; exclude null and negative ages.",
        "customer_ages", [("customer_id", "VARCHAR", "Synthetic customer key"), ("age", "INTEGER", "Age in years")],
        [["c1", 17], ["c2", 18], ["c3", 34], ["c4", 35], ["c5", 64], ["c6", 65], ["c7", -1], ["c8", None]],
        "SELECT customer_id, CASE WHEN age < 18 THEN 'under_18' WHEN age < 35 THEN '18_to_34' WHEN age < 65 THEN '35_to_64' ELSE '65_plus' END AS age_group FROM customer_ages WHERE age >= 0 ORDER BY customer_id",
        "Apply bands in ascending order; invalid ages must not be classified.",
    ),
    (
        "Order Status Validation", "The order ingestion team is rejecting unsupported state values before publishing downstream facts.",
        "Return order_id and raw_status for records whose trimmed lowercase status is not pending, paid, shipped, cancelled, or refunded; null is invalid.",
        "order_states", [("order_id", "VARCHAR", "Source order key"), ("raw_status", "VARCHAR", "Unvalidated state")],
        [["o1", "paid"], ["o2", " SHIPPED "], ["o3", "unknown"], ["o4", None], ["o5", "cancelled"], ["o6", "settled"]],
        "SELECT order_id, raw_status FROM order_states WHERE raw_status IS NULL OR LOWER(TRIM(raw_status)) NOT IN ('pending','paid','shipped','cancelled','refunded') ORDER BY order_id",
        "Normalize supported spellings before testing membership; null needs an explicit check.",
    ),
    (
        "Retail Discount Audit", "Merchandising must review discounts that breach the approved promotion policy.",
        "Return sale_id and issue for discounts below zero or above 30 percent of list_price; zero list price is invalid_price.",
        "discounts", [("sale_id", "VARCHAR", "Sale key"), ("list_price", "DECIMAL", "Catalog price USD"), ("discount_amount", "DECIMAL", "Applied discount USD")],
        [["s1", 100, 20], ["s2", 100, 31], ["s3", 50, -1], ["s4", 0, 0], ["s5", 100, 30]],
        "SELECT sale_id, CASE WHEN list_price <= 0 THEN 'invalid_price' WHEN discount_amount < 0 THEN 'negative_discount' ELSE 'over_policy' END AS issue FROM discounts WHERE list_price <= 0 OR discount_amount < 0 OR discount_amount > 0.30 * list_price ORDER BY sale_id",
        "Check invalid prices before the percentage policy; 30 percent is permitted.",
    ),
    (
        "File Ingestion Manifest Audit", "A lake ingestion queue needs file manifests triaged before parsing.",
        "Return file_id and issue for unsupported extensions (only csv, parquet, json), empty files, or sizes above 100 MB; apply issue priority unsupported, empty, oversized.",
        "file_manifest", [("file_id", "VARCHAR", "Upload key"), ("extension", "VARCHAR", "Declared suffix"), ("size_mb", "DECIMAL", "File size in MiB")],
        [["f1", "csv", 12], ["f2", "exe", 2], ["f3", "parquet", 0], ["f4", "json", 101], ["f5", "CSV", 100]],
        "SELECT file_id, CASE WHEN LOWER(extension) NOT IN ('csv','parquet','json') OR extension IS NULL THEN 'unsupported' WHEN size_mb <= 0 THEN 'empty' ELSE 'oversized' END AS issue FROM file_manifest WHERE extension IS NULL OR LOWER(extension) NOT IN ('csv','parquet','json') OR size_mb <= 0 OR size_mb > 100 ORDER BY file_id",
        "Normalize the extension and enforce the stated issue priority.",
    ),
    (
        "API Response Quality Check", "An API ingestion service must quarantine bad response records before analytics loading.",
        "Return request_id and issue: http_failure for status >= 400, malformed_payload if JSON validity is false, or missing_entity if entity_id is blank; use that priority.",
        "api_responses", [("request_id", "VARCHAR", "Request key"), ("http_status", "INTEGER", "Response code"), ("valid_json", "BOOLEAN", "Parser validity flag"), ("entity_id", "VARCHAR", "Payload entity key")],
        [["r1", 200, True, "e1"], ["r2", 500, False, None], ["r3", 200, False, "e3"], ["r4", 201, True, " "], ["r5", 404, True, "e5"]],
        "SELECT request_id, CASE WHEN http_status >= 400 THEN 'http_failure' WHEN NOT valid_json THEN 'malformed_payload' ELSE 'missing_entity' END AS issue FROM api_responses WHERE http_status >= 400 OR NOT valid_json OR NULLIF(TRIM(entity_id),'') IS NULL ORDER BY request_id",
        "Apply error priority in the CASE expression and treat blank entity IDs as missing.",
    ),
    (
        "Log Severity Classification", "Platform operations needs a daily count by incident severity from normalized log events.",
        "Classify level ERROR/FATAL as critical, WARN as warning, everything else as info; return severity and event_count ordered critical, warning, info.",
        "app_logs", [("log_id", "VARCHAR", "Event key"), ("level", "VARCHAR", "Source log level")],
        [["l1", "ERROR"], ["l2", "warn"], ["l3", "INFO"], ["l4", "FATAL"], ["l5", "debug"], ["l6", " Warn "]],
        "SELECT CASE WHEN UPPER(TRIM(level)) IN ('ERROR','FATAL') THEN 'critical' WHEN UPPER(TRIM(level)) = 'WARN' THEN 'warning' ELSE 'info' END AS severity, COUNT(*) AS event_count FROM app_logs GROUP BY severity ORDER BY CASE severity WHEN 'critical' THEN 1 WHEN 'warning' THEN 2 ELSE 3 END",
        "Normalize level values before grouping into three severity bands.",
    ),
    (
        "Warehouse Utilization Report", "A warehouse operator needs capacity before scheduling new inventory receipts.",
        "Return warehouse_id, utilization_pct and remaining_units; percent is used_capacity/capacity*100 rounded to two decimals; omit zero-capacity warehouses.",
        "warehouse_capacity", [("warehouse_id", "VARCHAR", "Facility key"), ("capacity_units", "INTEGER", "Rated unit capacity"), ("used_units", "INTEGER", "Occupied units")],
        [["w1", 100, 75], ["w2", 200, 40], ["w3", 0, 0], ["w4", 80, 80]],
        "SELECT warehouse_id, ROUND(100.0 * used_units / capacity_units,2) AS utilization_pct, capacity_units - used_units AS remaining_units FROM warehouse_capacity WHERE capacity_units > 0 ORDER BY warehouse_id",
        "Guard division against zero capacity and calculate remaining units directly.",
    ),
    (
        "Subscription Expiry Detection", "A retention team needs subscriptions expiring within a 30-day outreach window.",
        "At reference date 2026-10-01, return subscription_id and days_remaining for active subscriptions expiring from today through day 30 inclusive.",
        "subscriptions", [("subscription_id", "VARCHAR", "Subscription key"), ("status", "VARCHAR", "Lifecycle state"), ("expires_on", "DATE", "Expiration date")],
        [["s1", "active", "2026-10-01"], ["s2", "active", "2026-10-31"], ["s3", "active", "2026-11-01"], ["s4", "cancelled", "2026-10-10"], ["s5", "active", "2026-09-30"]],
        "SELECT subscription_id, DATE_DIFF('day', DATE '2026-10-01', expires_on) AS days_remaining FROM subscriptions WHERE status = 'active' AND expires_on BETWEEN DATE '2026-10-01' AND DATE '2026-10-31' ORDER BY subscription_id",
        "Use the fixed reference date; both window endpoints are included.",
    ),
    (
        "Data Type Conversion", "A supplier file stores quantities and enabled flags as strings before loading typed tables.",
        "Return row_id, quantity as INTEGER, and enabled as BOOLEAN for rows with a nonnegative integer quantity and flag true/false (case-insensitive); discard malformed rows.",
        "raw_values", [("row_id", "VARCHAR", "Supplier row key"), ("quantity_text", "VARCHAR", "Raw quantity"), ("enabled_text", "VARCHAR", "Raw boolean")],
        [["r1", "12", "TRUE"], ["r2", "0", "false"], ["r3", "2.5", "true"], ["r4", "-1", "false"], ["r5", "abc", "true"], ["r6", "5", "maybe"]],
        "SELECT row_id, TRY_CAST(quantity_text AS INTEGER) AS quantity, CASE WHEN LOWER(TRIM(enabled_text)) = 'true' THEN TRUE ELSE FALSE END AS enabled FROM raw_values WHERE REGEXP_FULL_MATCH(TRIM(quantity_text), '[0-9]+') AND LOWER(TRIM(enabled_text)) IN ('true','false') ORDER BY row_id",
        "Validate integer syntax before casting; a decimal string is not an integer.",
    ),
    (
        "Delivery SLA Monitoring", "Customer success needs a list of parcels that missed promised delivery time.",
        "Return delivery_id and minutes_late for delivered parcels whose delivered_at is after promised_at; sort by minutes late descending, then ID.",
        "deliveries", [("delivery_id", "VARCHAR", "Parcel key"), ("promised_at", "TIMESTAMP", "SLA timestamp"), ("delivered_at", "TIMESTAMP", "Actual timestamp"), ("status", "VARCHAR", "Delivery state")],
        [["d1", "2026-10-01 12:00:00", "2026-10-01 12:15:00", "delivered"], ["d2", "2026-10-01 12:00:00", "2026-10-01 12:00:00", "delivered"], ["d3", "2026-10-01 12:00:00", "2026-10-01 14:00:00", "in_transit"], ["d4", "2026-10-01 12:00:00", "2026-10-01 12:30:00", "delivered"]],
        "SELECT delivery_id, DATE_DIFF('minute', promised_at, delivered_at) AS minutes_late FROM deliveries WHERE status = 'delivered' AND delivered_at > promised_at ORDER BY minutes_late DESC, delivery_id",
        "Exclude undelivered parcels and those exactly on time.",
    ),
    (
        "Dataset Profiling Challenge", "An analyst needs a reproducible quality profile before accepting a supplier dataset.",
        "Return row_count, distinct_customer_count, null_amount_count, min_amount, max_amount, and avg_amount rounded to two decimals.",
        "sample_orders", [("row_id", "VARCHAR", "Source row key"), ("customer_id", "VARCHAR", "Synthetic buyer key"), ("amount", "DECIMAL", "USD amount")],
        [["r1", "c1", 10], ["r2", "c1", 20], ["r3", "c2", None], ["r4", "c3", 30], ["r5", "c3", 0]],
        "SELECT COUNT(*) AS row_count, COUNT(DISTINCT customer_id) AS distinct_customer_count, COUNT(*) FILTER (WHERE amount IS NULL) AS null_amount_count, MIN(amount) AS min_amount, MAX(amount) AS max_amount, ROUND(AVG(amount),2) AS avg_amount FROM sample_orders",
        "COUNT(*) includes all rows; AVG ignores null amounts.",
    ),
]


def _reference_result(columns: list[dict], table: str, rows: list[list], sql: str) -> tuple[list[str], list[list]]:
    """Run only authored reference SQL against synthetic rows to materialize examples."""
    with duckdb.connect(":memory:", config={"enable_external_access": "false"}) as db:
        definition = ", ".join(f'"{column["name"]}" {"DECIMAL(12,2)" if column["type"] == "DECIMAL" else column["type"]}' for column in columns)
        db.execute(f'CREATE TABLE "{table}" ({definition})')
        if rows:
            db.executemany(f'INSERT INTO "{table}" VALUES ({",".join("?" for _ in columns)})', rows)
        result = db.execute(sql)
        names = [column[0] for column in result.description]
        values = [[value.isoformat() if hasattr(value, "isoformat") else float(value) if hasattr(value, "as_tuple") else value for value in row] for row in result.fetchall()]
        return names, values


def _build_mission(index: int, spec: tuple) -> dict:
    title, context, task, table, raw_columns, rows, reference_sql, hint = spec
    columns = [{"name": name, "type": type_name, "description": meaning} for name, type_name, meaning in raw_columns]
    expected_columns, expected_rows = _reference_result(columns, table, rows, reference_sql)
    return {
        "slug": f"arena-e{index:03}", "version": 1, "title": title,
        "category": "Data engineering", "difficulty": "Junior Engineer", "difficulty_rank": 1,
        "estimated_minutes": 15, "xp_reward": 80, "evaluator_type": "sql-result-v2",
        "xp_policy": "Award 80 XP on the first passing submission; practice and repeat submissions award 0 XP.",
        "generator_version": "easy-v1", "summary": task,
        "business_context": context, "problem_statement": task,
        "requirements": [task, "Use the supplied synthetic table and source fields.", "Return exactly the named output columns in order."],
        "acceptance_criteria": ["Match the public example and seeded protected fixtures.", "Match the output column names, row order, and business boundaries.", "Read the supplied source table using read-only SQL."],
        "resource_constraints": "Read-only SQL on synthetic data; three-second query limit; 200-row output limit.",
        "table": table, "columns": columns, "rows": deepcopy(rows),
        "expected_columns": expected_columns, "expected_rows": expected_rows,
        "required_columns": [column["name"] for column in columns],
        "starter_code": f"-- Return {', '.join(expected_columns)}\nSELECT * FROM {table} LIMIT 10;",
        "hint_levels": [
            f"Read the {table} schema and decide which rows the business rule includes.",
            hint,
            "Use explicit aliases to match the requested output column names and order.",
            "Check nulls, boundary values, and deterministic ordering on the public example.",
            "After completion, compare your approach with the mission's reference implementation.",
        ],
        "feedback_guidance": {
            "public_example": f"Recheck the public example: {task}",
            "protected_cases": f"Your query did not generalize to new source records. {hint}",
            "output_contract": f"Return exactly these columns in order: {', '.join(expected_columns)}.",
        },
        "reference_sql": reference_sql,
    }


EASY_MISSIONS = [_build_mission(index, spec) for index, spec in enumerate(_SPECS, 1)]
_BY_SLUG = {mission["slug"]: mission for mission in EASY_MISSIONS}


def generate_easy_rows(slug: str, seed: str) -> list[list]:
    """Reproducibly vary identifiers and measures while preserving SQL types.

    Repeated identifiers map consistently, so grouping and distinct-count
    behavior remains meaningful. Numerical values vary across seeds, which
    makes public-example or constant-result submissions fail protected checks.
    """
    mission = _BY_SLUG.get(slug)
    if mission is None:
        raise ValueError("Unknown Easy mission")
    rng = Random(f"easy-v1:{slug}:{seed}")
    ids: dict[tuple[str, str], str] = {}
    output = deepcopy(mission["rows"])
    for row in output:
        for position, column in enumerate(mission["columns"]):
            value = row[position]
            if value is None:
                continue
            name, kind = column["name"], column["type"]
            if name.endswith("_id") or name in {"provider", "zone", "department", "category"}:
                key = (name, str(value))
                if key not in ids:
                    ids[key] = f"v{rng.getrandbits(48):012x}"
                row[position] = ids[key]
            elif kind == "DECIMAL" and value != 0:
                row[position] = round(float(value) * rng.choice((0.8, 0.9, 1.1, 1.2)), 2)
            elif kind == "INTEGER" and name in {"quantity", "on_hand", "reserved", "reorder_level", "capacity_units", "used_units"}:
                row[position] = max(0, value + rng.randint(-2, 2))
    # An additional source event changes aggregate cardinalities, including
    # count-only missions where identifier and amount variation is invisible.
    extra = deepcopy(output[0])
    extra[0] = f"v{rng.getrandbits(48):012x}"
    output.append(extra)
    rng.shuffle(output)
    return output
