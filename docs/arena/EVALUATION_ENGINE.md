# Evaluation engine

The implemented contract is `sql-result-v2`, with tested runtime versions in
`backend/arena-runtime.lock`. The authoritative checks compare actual output
column names/order and ordered rows. CTEs, windows, derived aliases and other
logically equivalent SQL are accepted when they produce the required contract.
The shared SQL parser enforces read-only queries; binding/type checking is left
to DuckDB. Nulls remain null and decimal results are normalized for JSON output.

Current rubric: public correctness 40, private correctness 30, column contract 20,
safe successful execution 10. This is the actual rubric, not the proposed future
production-engineering rubric. Invalid SQL receives zero. Full completion
requires both public and private correctness; partial scores award no XP.
Practice checks return no assessment score and no XP.

Each submitted revision stores its exact SQL, mission version foreign key,
evaluator version, seed, result, assistance snapshot and content fingerprint.
Submission replay returns stored evidence. Reproduction must use the stored
definition/seed and the same versioned evaluator/runtime, never the current
catalog. Historical evaluator identifiers that are unavailable fail closed.
Legacy attempts without evidence retain their existing progress but cannot be
promoted into reproducible evidence retroactively.

Private failures provide only generic feedback. Public results remain available
for debugging. A capacity failure or unavailable production runtime returns 503
and rolls back; it does not become a failed graded submission.

Not implemented: generalized plugin registry, data-quality/pipeline/lakehouse,
configuration, incident or architecture graders; performance baselines;
idempotency evaluation of pipelines; model-generated grading; advanced competency
ratings. These must have executable deterministic acceptance tests before release.
