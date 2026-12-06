# Arena V3 evaluation specification

Status: target contract; most items below are design requirements, not
implemented behavior. Current behavior is identified separately.

## Current evaluator

The catalog uses `sql-result-v2`, `pipeline-config-v1`, and
`query-performance-v1`. All resolve through an exact
`(type, version)` registry with strict, bounded input and validated
practice and submission results. Registration rejects duplicate keys. Only the
two frozen V1 missions may omit the type field; unknown pairs and fixture
generator versions fail closed. It validates read-only SQL, restricts reads to
the mission's supplied table or table set, executes in a disposable child
process, compares exact output columns/rows for public and seeded protected
cases, and records the evaluator version with evidence. The 62 new runnable
missions use versioned, deterministic generators and a private reference SQL
query to derive protected expected results. Six Medium missions instead parse
bounded JSON into strict mission-specific configuration schemas and simulate
public plus two seeded protected case sets without executing learner code.
Their expected behavior comes from server-held reference configurations. The
two V1 SQL paths retain their
original generators. Submission feedback identifies failed criterion groups and
uses safe mission-specific guidance; runtime is measured, and XP delta is
derived from the award ledger after grading. The authoring API can
publish reviewed SQL versions with explicit private protected fixtures and a
private reference SQL solution. The child process is a development containment
layer, not a production OS sandbox. Production execution and reference review
remain disabled. See [evaluator.py](../../backend/app/arena/evaluator.py),
[authoring.py](../../backend/app/arena/authoring.py), and
[sql_worker.py](../../backend/app/arena/sql_worker.py).

## Versioned evaluator contract

Each immutable mission version must declare its evaluator type and exact
evaluator version. A registry resolves only known `(type, version)` pairs.
Unknown, missing, or incompatible versions fail closed; they must never fall
back to the latest evaluator. Historical evidence retains its original mission
snapshot and evaluator version.

An evaluator implementation must:

1. Validate a typed, size-bounded input contract before execution.
2. Operate only on mission-owned synthetic fixtures or explicitly provisioned
   disposable lab resources.
3. Return a deterministic outcome for the same version, input, and fixture
   seed.
4. Keep reference outputs, private fixtures, and internal diagnostics out of
   learner-visible responses.
5. Enforce wall-clock, memory, output, concurrency, and resource limits at the
   correct isolation boundary.
6. Emit structured criteria and a safe learner-facing explanation without
   returning secrets, hidden data, stack traces, or raw engine errors.

## Outcome shape

The public response contract should retain the existing practice/submit
distinction and use a stable schema:

| Field | Meaning |
|---|---|
| `mode` | `run`, `tests`, or `submit`; only `submit` can create completion evidence or award XP. |
| `score` | `null` for practice; a bounded rubric score for a graded submission. |
| `passed` | `null` for a non-grading run; boolean for tests/submission. |
| `criteria` | Named, non-sensitive checks and their outcomes. |
| `feedback` | Safe learner-facing summary, never private fixture details. |
| `runtime_ms` | Measured evaluator duration, not a fabricated estimate. |
| `xp_awarded` | Actual ledger delta; zero for practice and idempotent repeats. |

No evaluator may award completion from a client-supplied score, pass flag, or
fixture.

## Supported and planned evaluator families

| Family | Input and comparison | State |
|---|---|---|
| SQL result | Restricted SQL over supplied synthetic relations; validate output schema and compare public plus protected cases. | Current `sql-result-v2`; 62 development missions use seed-versioned generators, legacy missions retain their historical generators, and author-published versions may use explicit protected fixtures. |
| Isolated Hard SQL | Read-only SQL over synthetic multi-table fixtures in digest-pinned disposable Linux containers; compare public and protected reference results. | Current development-only `isolated-sql-v1` for 11 Hard missions; real-container matrices passed. Production security review is open. |
| Measured SQL performance | Restricted SQL over synthetic clustered data; compare public/protected results and actual DuckDB rows scanned per workload against a baseline. | Current `query-performance-v1` for development mission m070; worker requires DuckDB 2.0.1, production remains disabled. |
| Parquet artifact | Strict typed JSON plan creates a bounded Parquet artifact in an isolated worker; validate rows, schema, statistics, and private randomized cases. | Current development-only `parquet-artifact-v1` for m060; real-container boundary tests passed. |
| Data quality | Bounded synthetic records plus typed quality rules; compare rule outcomes and aggregate counts. | Planned; no V3 implementation yet. |
| Pipeline contract | Strict JSON configuration with deterministic synthetic stage outputs and artifacts; reject unknown fields and compare public plus protected behavior without arbitrary user code. | Current `pipeline-config-v1` for six development missions (m045, m058, m059, m061, m065, m066). General DAG evaluation remains planned. |
| Bounded Hard incident | Strict typed JSON plan drives deterministic event, recovery, access, cost, and quality simulators; grade public plus two seeded protected fixtures. | Current development-only `hard-pipeline-v1` for 12 Hard missions. Production execution remains disabled. |
| Bounded Hard capstone | Strict typed JSON plan drives deterministic retail, fraud, finance, traffic, capacity, SRE, and platform simulations with protected fixtures. | Current development-only `hard-capstone-v1` for seven Hard missions. This is a plan simulator, not arbitrary learner pipeline execution. |
| Lineage/artifact | Versioned synthetic metadata and declared lineage/artifact assertions. | Planned; no V3 implementation yet. |
| Executable incident/recovery | Explicit incident state machine in a disposable lab; grade required detection, repair, and recovery evidence. | Planned; cannot run until production lab isolation is independently reviewed. |

These are contract categories, not permission to execute general Python, shell,
or arbitrary pipelines. A mission family should not be advertised as runnable
until its evaluator, fixtures, and acceptance tests exist.

## Required verification for every mission version

- Reference solution passes all public and protected cases.
- At least one representative invalid input fails safely with no evidence or XP.
- Adversarial inputs cannot bypass the declared task or read another fixture.
- Randomized cases exercise relevant edge conditions and remain reproducible from
  a protected seed plus generator version.
- Repeated evaluation of identical versioned inputs produces identical grading
  outcomes.
- Output, runtime, memory, and queue boundaries are enforced and tested.
- Stale or unavailable evaluator versions fail closed.
- Attempt, submission, and XP behavior is idempotent under retries and
  concurrent submissions.
- Public API responses contain no private expected values or fixture contents.

## Version and replay rules

Mission definition, evaluator type/version, generator version, and grading
rubric are immutable after publication. A changed definition creates a new
version. Attempts reference the version used when created; old evidence is never
rewritten to the newest evaluator. If a historical evaluator cannot be safely
run, replay is unavailable rather than silently substituted.

## Production gate

Do not enable evaluation in production until a reviewed broker/worker provides
OS-enforced isolation, network denial, non-root execution, resource limits,
ephemeral storage, bounded queues, lease/retry behavior, cleanup, and operational
monitoring. The API must not receive an unrestricted container-engine socket.
Migration 0025 and the Docker adapter provide a durable lease model and a
candidate isolated runtime, but Docker is unavailable in this environment and
container adversarial tests plus independent review have not occurred. The
existing production gate therefore remains closed.
