# Desktop threat model

| Asset / entry point | Threat | Control and verification needed |
| --- | --- | --- |
| Loopback sidecar | Other local processes invoke data APIs | Per-launch secret, loopback-only bind, fail-closed authentication, process lifetime test |
| Tauri IPC | Renderer compromise gains system access | Minimal commands/capabilities, CSP, no generic shell/path API |
| Imported datasets | Parser bombs, traversal, malformed Parquet/XLSX | Type/size limits, bounded inspection, isolation, fuzz and negative tests |
| SQL | File/network access, resource exhaustion | Existing SQL validator, catalog-scoped views, DuckDB external access off, time/memory caps |
| Notebook execution | Arbitrary Python reads local secrets or persists | Separate constrained worker and explicit trust/permission controls |
| Connectors and AI | Credential disclosure or silent exfiltration | OS vault, log redaction, explicit outbound consent, provider display |
| Sync | Overwrite, duplicate upload, leaked local data | Opt-in, idempotency, checksums, conflict resolution, cancel/resume tests |
| Arena | Hidden cases or evaluator credentials leak | Never bundle official grading material; remote authorized grading only |
| Updates | Malicious package | Signed artifacts and verified update manifests before enabling updater |

Residual risk: a process running as the same OS user can inspect local data and potentially child-process environment. OS account isolation and encrypted disk remain outside the app boundary. This does not justify exposing the sidecar token to renderer code.
