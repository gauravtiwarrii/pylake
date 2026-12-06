# Arena V3 mission catalog

Baseline: 2026-12-05. The two existing published SQL missions are retained at their current slugs and versions. The 100 entries below remain the content source of truth. As of 2026-12-05, 30 Easy and 32 Medium missions passed their grading matrices and are available in the development catalog. Eight Medium and 30 Hard missions remain unavailable. Production execution is disabled.

| ID | Difficulty | Mission | Planned work | Evaluator | Implementation | Tests | Publication |
|---|---|---|---|---|---|---|---|
| `arena-e001` | Easy | Dirty Customer Records | Identify incomplete customer records and classify missing fields. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e002` | Easy | Revenue Dashboard Rescue | Calculate completed sales revenue by business date. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e003` | Easy | Inventory Shortage Alert | Identify products whose available stock falls below reorder thresholds. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e004` | Easy | Normalize Customer Emails | Standardize casing, whitespace and basic email formats. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e005` | Easy | Invalid Transaction Detection | Identify negative, zero and out-of-range transaction amounts according to business rules. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e006` | Easy | Date Format Cleanup | Convert inconsistent date strings into standardized dates and flag invalid dates. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e007` | Easy | Product Category Standardization | Normalize inconsistent product category labels using mapping rules. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e008` | Easy | Employee Salary Analysis | Calculate department-wise minimum, maximum and average salary from synthetic data. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e009` | Easy | Failed Payment Monitoring | Calculate payment failure rates by provider. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e010` | Easy | Missing Delivery Information | Detect shipped orders with missing delivery fields. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e011` | Easy | Daily Website Traffic | Aggregate website events into daily traffic metrics. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e012` | Easy | Top-Selling Products | Calculate product sales rankings with deterministic tie-breaking. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e013` | Easy | Refund Analytics | Compute refund percentages by product category. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e014` | Easy | Sensor Data Validation | Identify temperature and humidity readings outside specified boundaries. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e015` | Easy | Data Freshness Monitoring | Identify stale source records using a fixed evaluation clock. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e016` | Easy | Customer Phone Cleanup | Normalize synthetic phone number strings according to explicit formatting rules. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e017` | Easy | Shipping Cost Analytics | Calculate average shipping costs by delivery zone. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e018` | Easy | Currency Conversion Basics | Calculate standardized transaction values using supplied exchange rates. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e019` | Easy | Data Completeness Report | Calculate missing-value counts and completeness percentages for specified fields. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e020` | Easy | Customer Age Segmentation | Categorize synthetic customers into defined age groups. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e021` | Easy | Order Status Validation | Detect records containing unsupported order statuses. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e022` | Easy | Retail Discount Audit | Identify discounts that violate product pricing policies. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e023` | Easy | File Ingestion Manifest Audit | Identify unsupported, empty or oversized incoming dataset files using manifest metadata. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e024` | Easy | API Response Quality Check | Identify failed, malformed and incomplete records in synthetic API logs. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e025` | Easy | Log Severity Classification | Categorize application events by severity and summarize incident counts. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e026` | Easy | Warehouse Utilization Report | Calculate warehouse storage utilization and remaining capacity. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e027` | Easy | Subscription Expiry Detection | Identify subscriptions approaching expiration relative to a supplied reference date. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e028` | Easy | Data Type Conversion | Safely convert raw string fields into appropriate numeric and Boolean values. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e029` | Easy | Delivery SLA Monitoring | Calculate late deliveries against promised delivery timestamps. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-e030` | Easy | Dataset Profiling Challenge | Generate a basic statistical and data quality profile for a supplied dataset. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m031` | Medium | Customer 360 Integration | Join customers, transactions and support records without introducing aggregation fanout. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m032` | Medium | Monthly Recurring Revenue | Calculate active subscriptions and recurring revenue by reporting month. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m033` | Medium | Customer Cohort Analysis | Construct acquisition cohorts and calculate monthly retention percentages. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m034` | Medium | Rolling Sales Average | Calculate seven-day moving averages with missing-date handling. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m035` | Medium | Top N Products per Region | Apply window functions and deterministic ranking rules. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m036` | Medium | Customer Churn Detection | Identify previously active customers who become inactive during a defined observation period. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m037` | Medium | Event Sessionization | Convert raw website events into sessions using inactivity thresholds. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m038` | Medium | Order Funnel Analytics | Reconstruct cart, checkout, payment and purchase conversion stages. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m039` | Medium | Slowly Changing Dimension Type 1 | Apply latest-value updates using deterministic source precedence. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m040` | Medium | Incremental Data Extraction | Select new and modified records using timestamp and identifier watermarks. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m041` | Medium | Order-Payment Reconciliation | Identify unmatched, partially paid and overpaid orders. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m042` | Medium | Cross-Source Identity Matching | Match synthetic customer identities using documented normalization and matching rules. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m043` | Medium | Data Contract Validator | Validate required fields, types, uniqueness and allowed values. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m044` | Medium | Nested JSON Flattening | Transform nested e-commerce event payloads into structured tabular records. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m045` | Medium | Retail Star Schema | Construct fact and dimension datasets at explicitly defined grains. | `pipeline-config-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m046` | Medium | Many-to-Many Relationship Rescue | Correct inaccurate metrics caused by relationship fanout. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m047` | Medium | Product Price History | Calculate effective pricing intervals and historical transaction values. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m048` | Medium | Employee Hierarchy Analytics | Resolve multi-level management relationships with bounded recursion. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m049` | Medium | Anomaly Detection Using Z-Scores | Detect unusual transaction values with defined statistical thresholds. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m050` | Medium | Percentile-Based Latency Analysis | Calculate median, P95 and P99 application response latency. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m051` | Medium | Geographical Sales Aggregation | Consolidate sales across city, state and country hierarchies. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m052` | Medium | Warehouse Fact Reconciliation | Validate warehouse movements against inventory snapshots. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m053` | Medium | Schema Evolution Challenge | Normalize incoming records from compatible but different schema versions. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m054` | Medium | Multi-Currency Finance Pipeline | Apply date-specific exchange rates and handle unavailable rates. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m055` | Medium | Synthetic PII Detection | Identify potential sensitive fields using documented patterns without exposing actual personal data. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m056` | Medium | Referential Integrity Rescue | Detect orphaned foreign keys and route invalid records to quarantine. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m057` | Medium | Failed Batch Investigation | Analyze pipeline run metadata to identify the first failed dependency. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m058` | Medium | Pipeline Retry Configuration | Configure retryable and non-retryable failures using controlled task settings. | `pipeline-config-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m059` | Medium | Partition Strategy Design | Choose a partitioning configuration that satisfies workload and cardinality constraints. | `pipeline-config-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m060` | Medium | Parquet Storage Optimization | Transform a synthetic dataset into Parquet and verify schema, row integrity and file statistics. | `parquet-artifact-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m061` | Medium | Bronze Layer Ingestion | Ingest raw data while preserving source contents and metadata. | `pipeline-config-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m062` | Medium | Silver Layer Transformation | Produce typed, deduplicated and validated intermediate data. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m063` | Medium | Gold Layer Business Metrics | Generate business-ready aggregate datasets with verified metric definitions. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m064` | Medium | Automated Quality Report | Generate validation results for multiple data quality dimensions. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m065` | Medium | Idempotent Batch Processing | Run the same batch twice without duplicating records or outputs. | `pipeline-config-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m066` | Medium | Data Pipeline Scheduling | Configure a valid timezone-aware schedule and evaluate upcoming executions. | `pipeline-config-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-m067` | Medium | Missing Data Backfill | Recover missing historical date ranges without duplicating existing records. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m068` | Medium | Log Analytics Pipeline | Transform structured application logs into operational metrics. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m069` | Medium | Dataset Lineage Investigation | Trace the actual upstream dependencies of a derived dataset. | `sql-result-v2` | Implemented | Passed grading matrix | Development catalog |
| `arena-m070` | Medium | Query Performance Clinic | Optimize an inefficient analytical query while preserving equivalent results. | `query-performance-v1` | Implemented | Passed measured grading matrix | Development catalog |
| `arena-h071` | Hard | End-to-End Retail Lakehouse | Build and verify a complete Bronze, Silver and Gold pipeline from multiple raw sources. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h072` | Hard | Slowly Changing Dimension Type 2 | Preserve historical dimension changes with non-overlapping validity intervals. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h073` | Hard | Change Data Capture Engine | Apply insert, update and delete events using deterministic event ordering. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h074` | Hard | Payment System Reconciliation | Reconcile orders, payment settlements, fees, refunds and chargebacks. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h075` | Hard | Real-Time Fraud Feature Pipeline | Generate point-in-time behavioral features from synthetic transaction streams. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h076` | Hard | Exactly-Once Processing Simulation | Recover from replayed events and worker failures with idempotent writes and checkpointing. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h077` | Hard | Streaming Window Aggregation | Implement event-time tumbling and sliding windows in a controlled streaming simulator. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h078` | Hard | Out-of-Order Event Recovery | Process events using watermark policies and produce deterministic correction outputs. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h079` | Hard | Production Pipeline Disaster Recovery | Restore a failed pipeline from a checkpoint while preserving valid outputs. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h080` | Hard | Schema Breaking Change Incident | Identify incompatible source changes, quarantine affected data and implement a compatible recovery. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h081` | Hard | Data Corruption Investigation | Trace corrupted records across lineage, recover a valid dataset version and verify downstream consistency. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h082` | Hard | Warehouse Cost Optimization | Optimize measured execution and storage usage under a fixed simulated budget. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h083` | Hard | Data Skew Mitigation | Detect skewed keys and implement an evaluated partitioning strategy. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h084` | Hard | Enterprise Data Migration | Migrate a synthetic legacy dataset into a target model with reconciliation checks. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h085` | Hard | Temporal Join Engineering | Join fact records to dimension values valid at each event timestamp. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h086` | Hard | Point-in-Time ML Feature Store | Generate leakage-free training features using historical event availability. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h087` | Hard | Multi-Tenant Analytics Isolation | Configure and verify tenant-specific data access boundaries in isolated fixtures. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h088` | Hard | Privacy-Safe Data Lake | Apply masking and anonymization policies to synthetic sensitive records. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h089` | Hard | Data Retention and Deletion Compliance | Apply simulated retention and deletion requests while preserving required audit evidence. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h090` | Hard | End-to-End Data Observability | Detect volume, schema, freshness and distribution anomalies across multiple datasets. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h091` | Hard | Pipeline Dependency Deadlock | Identify cyclic dependencies, repair the graph and execute valid tasks. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h092` | Hard | Partition Recovery Incident | Restore missing or inconsistent partition outputs and validate row completeness. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h093` | Hard | Data Quality Incident Command Center | Diagnose an injected quality failure and verify root-cause remediation. | `hard-pipeline-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h094` | Hard | Metadata and Lineage Reconstruction | Recover missing dependency metadata from actual execution evidence. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h095` | Hard | Cloud Cost and Capacity Crisis | Restore a constrained simulated data workload while satisfying SLA and resource limits. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h096` | Hard | E-Commerce Peak Traffic Simulation | Process bursty synthetic event workloads while meeting correctness and capacity requirements. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h097` | Hard | AI Training Dataset Engineering | Construct validated training datasets with deduplication, leakage prevention and reproducible splits. | `isolated-sql-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h098` | Hard | Financial Data Warehouse Capstone | Build a reconciled financial warehouse with dimensional models and historical records. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h099` | Hard | Production Data Platform SRE Challenge | Diagnose an injected worker failure, restore execution and verify recovery without duplicate rewards or outputs. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |
| `arena-h100` | Hard | Ultimate Data Engineer Capstone | Build, monitor, optimize, secure and recover a complete multi-source data engineering system using PyLake. | `hard-capstone-v1` | Implemented | Passed grading matrix | Development catalog |

## Existing published missions

| Slug | Version | Title | Evaluator | Status |
|---|---:|---|---|---|
| `customer-retention-sql` | 1 | Find customers who came back | `sql-result-v2` | Published; existing evidence retained |
| `payment-duplicate-audit` | 1 | Audit repeated payment references | `sql-result-v2` | Published; existing evidence retained |

A planned evaluator type must be assigned only when its input contract and deterministic reference/adversarial tests exist. Update the JSON status fields after each verified vertical slice.
