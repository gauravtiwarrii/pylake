# PyLake Desktop architecture

## Repository audit (M0)

The existing product is a Next.js 16 App Router client over a FastAPI modular monolith. Its web shell, routing, and API token bridge depend on Clerk and Next.js middleware, so a static export would still depend on cloud identity and would not provide offline local mode. The backend has SQLAlchemy/Alembic metadata, local or S3-compatible storage, Polars/PyArrow ingestion, DuckDB read-only SQL, a durable pipeline worker, AI provider adapters, Academy content, and a protected Arena evaluator. Existing frontend pieces that can be shared selectively include the PyLake SVG mark, SQL Monaco editor, graph model, and theme tokens; pages and auth shell should not be mounted in desktop unchanged.

The current production deployment is Vercel plus separately hosted worker and durable database/object storage. `frontend/proxy.ts` enables Clerk middleware; `frontend/lib/api.ts` fetches Clerk tokens. These server and internet dependencies prevent an offline static conversion. Local development can use SQLite and local storage, but the web API still requires a Clerk bearer token for workspace routes. The Academy has some bundled lesson JSON; official Arena grading and hidden cases must remain remote.

## Decision

Build a separate Vite/React desktop frontend in `apps/desktop`, hosted by a Tauri 2 native window. A bundled, isolated Python FastAPI sidecar will own local data processing and SQLite metadata. Rust owns sidecar lifecycle and a narrowly scoped IPC bridge. The web app and its authentication stay intact. Cloud and hybrid modes will use explicit opt-in connections to the existing authenticated service, with no automatic local data transfer.

Local storage uses an application-owned root, with one directory per workspace, immutable versioned Parquet objects, and a SQLite catalog. The first local vertical slice is workspace creation, bounded file import, schema/preview, and read-only SQL. Later milestones will adapt existing service logic behind local identity and storage adapters instead of copying HTTP routes or weakening membership checks. Native dialogs will select files; the sidecar must never accept arbitrary filesystem paths from web content.

## Boundaries and compatibility

| Boundary | Decision |
| --- | --- |
| Desktop UI → Rust | Allowlisted Tauri commands only; no shell or broad filesystem plugin exposed |
| Rust → sidecar | Random per-launch secret, loopback bind, bounded requests, lifecycle ownership |
| Sidecar → local files | Canonical workspace-owned paths, atomic writes, size/type checks |
| Desktop → cloud | Separate Clerk-authenticated connection, explicit upload/sync actions |
| Arena | Only public/local practice assets may be bundled; official grading stays remote |
| AI | Local provider first; external prompts with local content require consent |

The existing web migration history and storage layouts are not automatically a desktop data format. Desktop schema migrations and import/export compatibility need explicit tests. Existing uncommitted web changes were left untouched during M0.

## Installed acceptance harness

The Windows CI build packages the PyInstaller sidecar inside Tauri MSI and NSIS installers. Installed lifecycle checks launch the NSIS candidate, exercise sidecar startup/recovery, and confirm uninstall retains the local catalog. A separate UI acceptance job installs that exact candidate, applies outbound firewall blocks to the app and sidecar, and attaches Playwright to the installed WebView2 window through a test-only loopback CDP port. The harness operates the renderer controls and native file dialogs, then records screenshots and machine-readable results. Backend API smoke tests remain separate evidence and cannot substitute for the installed UI journey. The CDP port is set only in the CI test process environment; production configuration does not expose it.

## Milestone acceptance

See [IMPLEMENTATION_PLAN.md](IMPLEMENTATION_PLAN.md). Each milestone requires code plus reproducible verification before its status becomes complete. Installer, signing, cross-platform packaging, performance, and full offline acceptance are release gates, not assumed properties of the chosen stack.
