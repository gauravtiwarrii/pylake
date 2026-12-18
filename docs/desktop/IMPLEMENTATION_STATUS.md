# Desktop implementation status

Updated 2026-12-19.

The public Desktop product page and GitHub release feed are implemented in the web application. They show a development-preview state while no public installer exists. See [PRODUCT_PAGE.md](PRODUCT_PAGE.md) for activation rules and website verification gaps.

| Milestone | State | Evidence / gap |
| --- | --- | --- |
| M0 repository audit | Complete | Architecture, plan, security model, and threat model recorded. Existing web changes preserved. |
| M1 Tauri shell | In progress | Desktop UI and TypeScript/Vite build pass locally. Windows CI compiled the native executable and bundled MSI/NSIS candidates. An installed NSIS candidate launched in CI; native UI interaction remains unverified. |
| M2 bundled sidecar | In progress | Rust bridge starts the sidecar, probes health, uses a fresh secret and dynamic loopback port, and supervises process exit. Windows CI smoke-tested the packaged Python executable, then installed and launched the app, forced a sidecar crash, observed process restart, verified sidecar termination on desktop exit, and uninstalled without deleting local data. Full UI recovery remains unverified. |
| M3 local workspaces/import | In progress | UI uses real local APIs for create/rename, CSV/Parquet import, schema/preview, read-only SQL, history, and bounded CSV/Parquet export. Packaged sidecar import, preview, SQL, both export formats, history, and persistence passed; full installed UI flow remains unverified. |
| M4–M12 | Not complete | See implementation plan. |

Verification on this host: `npm ci` and `npm run build` passed after using Rollup's maintained WASM distribution. The focused backend regression suite passed (19 tests), and the extended desktop suite passed (3 tests, including a 100,000-row import). Existing web frontend Vitest passed (28 files, 85 tests), and its TypeScript check passed. `winget` found no applicable user-scope Rustup installer; Rust/Cargo and MSVC Build Tools remain absent. Windows SDK and WebView2 are present. Windows CI run [50348957210](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957210) passed packaged-sidecar auth/import/preview/SQL/export/history/persistence, native Rust compilation, MSI/NSIS bundling, and an installed NSIS launch/sidecar process restart/shutdown/uninstall/data-retention check. The full backend/frontend CI run [50348957177](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957177) passed. A previous installed-app smoke exposed a sidecar orphan after forced desktop termination; Windows Job Object containment resolved it in the passing run. Local unsigned installer launch remains blocked by Windows Application Control. See [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md).

The automated installer lifecycle gate passed, but the complete offline UI journey on a clean Windows environment and PyLake Desktop v1.0 release remain unverified. The existing web product remains a separate application.
