# Incident simulator status

Not implemented. There is no incident-room route, disposable lakehouse workspace,
SLA clock, recovery action, incident timeline or verified resolution score.
No scripted success button or simulated credential is provided.

The planned first incident is duplicate payment ingestion causing incorrect
e-commerce revenue. Its acceptance gate requires real isolated Bronze/Silver/Gold
transformations, reproducible duplicate inputs, reconciliation checks, reprocessing
and a recorded root-cause analysis. A SQL duplicate-audit mission exists today;
it is not the full incident simulator.

Reuse the existing pipeline engine, lakehouse storage/quality services and
Academy's provisioning pattern only after implementing a separate Arena ownership
namespace, resource budgets, expiry/reset/cleanup and user/tenant access controls.
Never accept ordinary workspace IDs as incident targets. Expiration and reset must
preserve graded submission evidence while removing only disposable simulation
resources. Deployment isolation and these lifecycle checks remain prerequisites.
