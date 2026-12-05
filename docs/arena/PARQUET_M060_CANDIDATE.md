# Arena m060 Parquet artifact evaluator candidate

`arena-m060` remains **unpublished**. The candidate accepts a versioned JSON
Parquet write plan, not arbitrary Python or SQL. The separate worker creates an
actual Parquet artifact from synthetic source rows, reopens it, and checks
schema, row integrity (including duplicates and nulls), ZSTD compression,
column statistics, size and row-group bounds. It returns only fixed booleans
and counts. Two seed-derived fixtures change the source rows reproducibly.

The host contract in `app/arena/parquet_artifact.py` calls the existing
`isolated_runtime.run_sql` transport with a **separate** artifact image. That
transport enforces a digest-pinned image, non-root identity, no network, a
read-only root, a private bounded tmpfs, CPU/memory/PID/file limits, a seccomp
profile, timeout, cancellation and force cleanup. Its generic `{columns,rows}`
wire format carries artifact checks; the SQL worker image cannot run this
candidate. The image recipe is `arena_sandbox/ParquetDockerfile` and pins
PyArrow 26.0.1. No API route, evaluator registration, catalog entry, XP grant,
or production gate change is included.

Local PyArrow tests verify real artifact metadata and integrity semantics,
incorrect plans, seeded reproducibility, bounded input/output and sanitized
worker errors. They do **not** prove container isolation. Before publication,
build and independently review the image and seccomp profile, set
`ARENA_PARQUET_SANDBOX_IMAGE` to its registry digest and
`ARENA_PARQUET_SECCOMP_PROFILE` to the reviewed absolute profile, then run the
real-container test and additional adversarial network, filesystem, credential,
resource, cancellation and cleanup tests on the dedicated worker host. Integrate
the evaluator registry and UI only after that evidence and a mission-specific
grading matrix are recorded. Production execution remains disabled.
