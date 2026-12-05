# Arena V3 mission catalog

Baseline: 2026-12-05. The two existing published SQL missions are retained at their current slugs and versions. The 100 additions below are planned only; none is implemented, tested, or published yet. Do not count them as available missions.

| ID | Difficulty | Mission | Planned work | Evaluator | Implementation | Tests | Publication |
|---|---|---|---|---|---|---|---|
| `arena-e001` | Easy | Dirty Customer Records | Identify incomplete customer records and classify missing fields. | Unassigned | Not started | Not run | Not published |
| `arena-e002` | Easy | Revenue Dashboard Rescue | Calculate completed sales revenue by business date. | Unassigned | Not started | Not run | Not published |
| `arena-e003` | Easy | Inventory Shortage Alert | Identify products whose available stock falls below reorder thresholds. | Unassigned | Not started | Not run | Not published |
| `arena-e004` | Easy | Normalize Customer Emails | Standardize casing, whitespace and basic email formats. | Unassigned | Not started | Not run | Not published |
| `arena-e005` | Easy | Invalid Transaction Detection | Identify negative, zero and out-of-range transaction amounts according to business rules. | Unassigned | Not started | Not run | Not published |
| `arena-e006` | Easy | Date Format Cleanup | Convert inconsistent date strings into standardized dates and flag invalid dates. | Unassigned | Not started | Not run | Not published |
| `arena-e007` | Easy | Product Category Standardization | Normalize inconsistent product category labels using mapping rules. | Unassigned | Not started | Not run | Not published |
| `arena-e008` | Easy | Employee Salary Analysis | Calculate department-wise minimum, maximum and average salary from synthetic data. | Unassigned | Not started | Not run | Not published |
| `arena-e009` | Easy | Failed Payment Monitoring | Calculate payment failure rates by provider. | Unassigned | Not started | Not run | Not published |
| `arena-e010` | Easy | Missing Delivery Information | Detect shipped orders with missing delivery fields. | Unassigned | Not started | Not run | Not published |
| `arena-e011` | Easy | Daily Website Traffic | Aggregate website events into daily traffic metrics. | Unassigned | Not started | Not run | Not published |
| `arena-e012` | Easy | Top-Selling Products | Calculate product sales rankings with deterministic tie-breaking. | Unassigned | Not started | Not run | Not published |
| `arena-e013` | Easy | Refund Analytics | Compute refund percentages by product category. | Unassigned | Not started | Not run | Not published |
| `arena-e014` | Easy | Sensor Data Validation | Identify temperature and humidity readings outside specified boundaries. | Unassigned | Not started | Not run | Not published |
| `arena-e015` | Easy | Data Freshness Monitoring | Identify stale source records using a fixed evaluation clock. | Unassigned | Not started | Not run | Not published |
| `arena-e016` | Easy | Customer Phone Cleanup | Normalize synthetic phone number strings according to explicit formatting rules. | Unassigned | Not started | Not run | Not published |
| `arena-e017` | Easy | Shipping Cost Analytics | Calculate average shipping costs by delivery zone. | Unassigned | Not started | Not run | Not published |
| `arena-e018` | Easy | Currency Conversion Basics | Calculate standardized transaction values using supplied exchange rates. | Unassigned | Not started | Not run | Not published |
| `arena-e019` | Easy | Data Completeness Report | Calculate missing-value counts and completeness percentages for specified fields. | Unassigned | Not started | Not run | Not published |
| `arena-e020` | Easy | Customer Age Segmentation | Categorize synthetic customers into defined age groups. | Unassigned | Not started | Not run | Not published |
| `arena-e021` | Easy | Order Status Validation | Detect records containing unsupported order statuses. | Unassigned | Not started | Not run | Not published |
| `arena-e022` | Easy | Retail Discount Audit | Identify discounts that violate product pricing policies. | Unassigned | Not started | Not run | Not published |
| `arena-e023` | Easy | File Ingestion Manifest Audit | Identify unsupported, empty or oversized incoming dataset files using manifest metadata. | Unassigned | Not started | Not run | Not published |
| `arena-e024` | Easy | API Response Quality Check | Identify failed, malformed and incomplete records in synthetic API logs. | Unassigned | Not started | Not run | Not published |
| `arena-e025` | Easy | Log Severity Classification | Categorize application events by severity and summarize incident counts. | Unassigned | Not started | Not run | Not published |
| `arena-e026` | Easy | Warehouse Utilization Report | Calculate warehouse storage utilization and remaining capacity. | Unassigned | Not started | Not run | Not published |
| `arena-e027` | Easy | Subscription Expiry Detection | Identify subscriptions approaching expiration relative to a supplied reference date. | Unassigned | Not started | Not run | Not published |
| `arena-e028` | Easy | Data Type Conversion | Safely convert raw string fields into appropriate numeric and Boolean values. | Unassigned | Not started | Not run | Not published |
| `arena-e029` | Easy | Delivery SLA Monitoring | Calculate late deliveries against promised delivery timestamps. | Unassigned | Not started | Not run | Not published |
| `arena-e030` | Easy | Dataset Profiling Challenge | Generate a basic statistical and data quality profile for a supplied dataset. | Unassigned | Not started | Not run | Not published |
| `arena-m031` | Medium | Customer 360 Integration | Join customers, transactions and support records without introducing aggregation fanout. | Unassigned | Not started | Not run | Not published |
| `arena-m032` | Medium | Monthly Recurring Revenue | Calculate active subscriptions and recurring revenue by reporting month. | Unassigned | Not started | Not run | Not published |
| `arena-m033` | Medium | Customer Cohort Analysis | Construct acquisition cohorts and calculate monthly retention percentages. | Unassigned | Not started | Not run | Not published |
| `arena-m034` | Medium | Rolling Sales Average | Calculate seven-day moving averages with missing-date handling. | Unassigned | Not started | Not run | Not published |
| `arena-m035` | Medium | Top N Products per Region | Apply window functions and deterministic ranking rules. | Unassigned | Not started | Not run | Not published |
| `arena-m036` | Medium | Customer Churn Detection | Identify previously active customers who become inactive during a defined observation period. | Unassigned | Not started | Not run | Not published |
| `arena-m037` | Medium | Event Sessionization | Convert raw website events into sessions using inactivity thresholds. | Unassigned | Not started | Not run | Not published |
| `arena-m038` | Medium | Order Funnel Analytics | Reconstruct cart, checkout, payment and purchase conversion stages. | Unassigned | Not started | Not run | Not published |
| `arena-m039` | Medium | Slowly Changing Dimension Type 1 | Apply latest-value updates using deterministic source precedence. | Unassigned | Not started | Not run | Not published |
| `arena-m040` | Medium | Incremental Data Extraction | Select new and modified records using timestamp and identifier watermarks. | Unassigned | Not started | Not run | Not published |
| `arena-m041` | Medium | Order-Payment Reconciliation | Identify unmatched, partially paid and overpaid orders. | Unassigned | Not started | Not run | Not published |
| `arena-m042` | Medium | Cross-Source Identity Matching | Match synthetic customer identities using documented normalization and matching rules. | Unassigned | Not started | Not run | Not published |
| `arena-m043` | Medium | Data Contract Validator | Validate required fields, types, uniqueness and allowed values. | Unassigned | Not started | Not run | Not published |
| `arena-m044` | Medium | Nested JSON Flattening | Transform nested e-commerce event payloads into structured tabular records. | Unassigned | Not started | Not run | Not published |
| `arena-m045` | Medium | Retail Star Schema | Construct fact and dimension datasets at explicitly defined grains. | Unassigned | Not started | Not run | Not published |
| `arena-m046` | Medium | Many-to-Many Relationship Rescue | Correct inaccurate metrics caused by relationship fanout. | Unassigned | Not started | Not run | Not published |
| `arena-m047` | Medium | Product Price History | Calculate effective pricing intervals and historical transaction values. | Unassigned | Not started | Not run | Not published |
| `arena-m048` | Medium | Employee Hierarchy Analytics | Resolve multi-level management relationships with bounded recursion. | Unassigned | Not started | Not run | Not published |
| `arena-m049` | Medium | Anomaly Detection Using Z-Scores | Detect unusual transaction values with defined statistical thresholds. | Unassigned | Not started | Not run | Not published |
| `arena-m050` | Medium | Percentile-Based Latency Analysis | Calculate median, P95 and P99 application response latency. | Unassigned | Not started | Not run | Not published |
| `arena-m051` | Medium | Geographical Sales Aggregation | Consolidate sales across city, state and country hierarchies. | Unassigned | Not started | Not run | Not published |
| `arena-m052` | Medium | Warehouse Fact Reconciliation | Validate warehouse movements against inventory snapshots. | Unassigned | Not started | Not run | Not published |
| `arena-m053` | Medium | Schema Evolution Challenge | Normalize incoming records from compatible but different schema versions. | Unassigned | Not started | Not run | Not published |
| `arena-m054` | Medium | Multi-Currency Finance Pipeline | Apply date-specific exchange rates and handle unavailable rates. | Unassigned | Not started | Not run | Not published |
| `arena-m055` | Medium | Synthetic PII Detection | Identify potential sensitive fields using documented patterns without exposing actual personal data. | Unassigned | Not started | Not run | Not published |
| `arena-m056` | Medium | Referential Integrity Rescue | Detect orphaned foreign keys and route invalid records to quarantine. | Unassigned | Not started | Not run | Not published |
| `arena-m057` | Medium | Failed Batch Investigation | Analyze pipeline run metadata to identify the first failed dependency. | Unassigned | Not started | Not run | Not published |
| `arena-m058` | Medium | Pipeline Retry Configuration | Configure retryable and non-retryable failures using controlled task settings. | Unassigned | Not started | Not run | Not published |
| `arena-m059` | Medium | Partition Strategy Design | Choose a partitioning configuration that satisfies workload and cardinality constraints. | Unassigned | Not started | Not run | Not published |
| `arena-m060` | Medium | Parquet Storage Optimization | Transform a synthetic dataset into Parquet and verify schema, row integrity and file statistics. | Unassigned | Not started | Not run | Not published |
| `arena-m061` | Medium | Bronze Layer Ingestion | Ingest raw data while preserving source contents and metadata. | Unassigned | Not started | Not run | Not published |
| `arena-m062` | Medium | Silver Layer Transformation | Produce typed, deduplicated and validated intermediate data. | Unassigned | Not started | Not run | Not published |
| `arena-m063` | Medium | Gold Layer Business Metrics | Generate business-ready aggregate datasets with verified metric definitions. | Unassigned | Not started | Not run | Not published |
| `arena-m064` | Medium | Automated Quality Report | Generate validation results for multiple data quality dimensions. | Unassigned | Not started | Not run | Not published |
| `arena-m065` | Medium | Idempotent Batch Processing | Run the same batch twice without duplicating records or outputs. | Unassigned | Not started | Not run | Not published |
| `arena-m066` | Medium | Data Pipeline Scheduling | Configure a valid timezone-aware schedule and evaluate upcoming executions. | Unassigned | Not started | Not run | Not published |
| `arena-m067` | Medium | Missing Data Backfill | Recover missing historical date ranges without duplicating existing records. | Unassigned | Not started | Not run | Not published |
| `arena-m068` | Medium | Log Analytics Pipeline | Transform structured application logs into operational metrics. | Unassigned | Not started | Not run | Not published |
| `arena-m069` | Medium | Dataset Lineage Investigation | Trace the actual upstream dependencies of a derived dataset. | Unassigned | Not started | Not run | Not published |
| `arena-m070` | Medium | Query Performance Clinic | Optimize an inefficient analytical query while preserving equivalent results. | Unassigned | Not started | Not run | Not published |
| `arena-h071` | Hard | End-to-End Retail Lakehouse | Build and verify a complete Bronze, Silver and Gold pipeline from multiple raw sources. | Unassigned | Not started | Not run | Not published |
| `arena-h072` | Hard | Slowly Changing Dimension Type 2 | Preserve historical dimension changes with non-overlapping validity intervals. | Unassigned | Not started | Not run | Not published |
| `arena-h073` | Hard | Change Data Capture Engine | Apply insert, update and delete events using deterministic event ordering. | Unassigned | Not started | Not run | Not published |
| `arena-h074` | Hard | Payment System Reconciliation | Reconcile orders, payment settlements, fees, refunds and chargebacks. | Unassigned | Not started | Not run | Not published |
| `arena-h075` | Hard | Real-Time Fraud Feature Pipeline | Generate point-in-time behavioral features from synthetic transaction streams. | Unassigned | Not started | Not run | Not published |
| `arena-h076` | Hard | Exactly-Once Processing Simulation | Recover from replayed events and worker failures with idempotent writes and checkpointing. | Unassigned | Not started | Not run | Not published |
| `arena-h077` | Hard | Streaming Window Aggregation | Implement event-time tumbling and sliding windows in a controlled streaming simulator. | Unassigned | Not started | Not run | Not published |
| `arena-h078` | Hard | Out-of-Order Event Recovery | Process events using watermark policies and produce deterministic correction outputs. | Unassigned | Not started | Not run | Not published |
| `arena-h079` | Hard | Production Pipeline Disaster Recovery | Restore a failed pipeline from a checkpoint while preserving valid outputs. | Unassigned | Not started | Not run | Not published |
| `arena-h080` | Hard | Schema Breaking Change Incident | Identify incompatible source changes, quarantine affected data and implement a compatible recovery. | Unassigned | Not started | Not run | Not published |
| `arena-h081` | Hard | Data Corruption Investigation | Trace corrupted records across lineage, recover a valid dataset version and verify downstream consistency. | Unassigned | Not started | Not run | Not published |
| `arena-h082` | Hard | Warehouse Cost Optimization | Optimize measured execution and storage usage under a fixed simulated budget. | Unassigned | Not started | Not run | Not published |
| `arena-h083` | Hard | Data Skew Mitigation | Detect skewed keys and implement an evaluated partitioning strategy. | Unassigned | Not started | Not run | Not published |
| `arena-h084` | Hard | Enterprise Data Migration | Migrate a synthetic legacy dataset into a target model with reconciliation checks. | Unassigned | Not started | Not run | Not published |
| `arena-h085` | Hard | Temporal Join Engineering | Join fact records to dimension values valid at each event timestamp. | Unassigned | Not started | Not run | Not published |
| `arena-h086` | Hard | Point-in-Time ML Feature Store | Generate leakage-free training features using historical event availability. | Unassigned | Not started | Not run | Not published |
| `arena-h087` | Hard | Multi-Tenant Analytics Isolation | Configure and verify tenant-specific data access boundaries in isolated fixtures. | Unassigned | Not started | Not run | Not published |
| `arena-h088` | Hard | Privacy-Safe Data Lake | Apply masking and anonymization policies to synthetic sensitive records. | Unassigned | Not started | Not run | Not published |
| `arena-h089` | Hard | Data Retention and Deletion Compliance | Apply simulated retention and deletion requests while preserving required audit evidence. | Unassigned | Not started | Not run | Not published |
| `arena-h090` | Hard | End-to-End Data Observability | Detect volume, schema, freshness and distribution anomalies across multiple datasets. | Unassigned | Not started | Not run | Not published |
| `arena-h091` | Hard | Pipeline Dependency Deadlock | Identify cyclic dependencies, repair the graph and execute valid tasks. | Unassigned | Not started | Not run | Not published |
| `arena-h092` | Hard | Partition Recovery Incident | Restore missing or inconsistent partition outputs and validate row completeness. | Unassigned | Not started | Not run | Not published |
| `arena-h093` | Hard | Data Quality Incident Command Center | Diagnose an injected quality failure and verify root-cause remediation. | Unassigned | Not started | Not run | Not published |
| `arena-h094` | Hard | Metadata and Lineage Reconstruction | Recover missing dependency metadata from actual execution evidence. | Unassigned | Not started | Not run | Not published |
| `arena-h095` | Hard | Cloud Cost and Capacity Crisis | Restore a constrained simulated data workload while satisfying SLA and resource limits. | Unassigned | Not started | Not run | Not published |
| `arena-h096` | Hard | E-Commerce Peak Traffic Simulation | Process bursty synthetic event workloads while meeting correctness and capacity requirements. | Unassigned | Not started | Not run | Not published |
| `arena-h097` | Hard | AI Training Dataset Engineering | Construct validated training datasets with deduplication, leakage prevention and reproducible splits. | Unassigned | Not started | Not run | Not published |
| `arena-h098` | Hard | Financial Data Warehouse Capstone | Build a reconciled financial warehouse with dimensional models and historical records. | Unassigned | Not started | Not run | Not published |
| `arena-h099` | Hard | Production Data Platform SRE Challenge | Diagnose an injected worker failure, restore execution and verify recovery without duplicate rewards or outputs. | Unassigned | Not started | Not run | Not published |
| `arena-h100` | Hard | Ultimate Data Engineer Capstone | Build, monitor, optimize, secure and recover a complete multi-source data engineering system using PyLake. | Unassigned | Not started | Not run | Not published |

## Existing published missions

| Slug | Version | Title | Evaluator | Status |
|---|---:|---|---|---|
| `customer-retention-sql` | 1 | Find customers who came back | `sql-result-v2` | Published; existing evidence retained |
| `payment-duplicate-audit` | 1 | Audit repeated payment references | `sql-result-v2` | Published; existing evidence retained |

A planned evaluator type must be assigned only when its input contract and deterministic reference/adversarial tests exist. Update the JSON status fields after each verified vertical slice.
