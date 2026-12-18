# Desktop implementation status

Updated 2026-12-18.

| Milestone | State | Evidence / gap |
| --- | --- | --- |
| M0 repository audit | Complete | Architecture, plan, security model, and threat model recorded. Existing web changes preserved. |
| M1 Tauri shell | In progress | Desktop UI and TypeScript/Vite build pass locally. Windows CI compiled the native executable and bundled MSI/NSIS candidates; native UI interaction remains unverified. |
| M2 bundled sidecar | In progress | Rust bridge starts the sidecar, probes health, uses a fresh secret and dynamic loopback port, and supervises process exit. Windows CI built and smoke-tested the PyInstaller executable. Installed-app bridge checks pending. |
| M3 local workspaces/import | In progress | UI uses real local APIs for create/rename, CSV/Parquet import, schema/preview, read-only SQL, history, and bounded CSV/Parquet export. Delete/duplicate/versioning, installation and recovery checks pending. |
| M4–M12 | Not complete | See implementation plan. |

Verification on this host: `npm ci` and `npm run build` passed after using Rollup's maintained WASM distribution. The focused backend regression suite passed (19 tests), and the extended desktop suite passed (3 tests, including a 100,000-row import). Existing web frontend Vitest passed (28 files, 85 tests), and its TypeScript check passed. `winget` found no applicable user-scope Rustup installer; Rust/Cargo and MSVC Build Tools remain absent. Windows SDK and WebView2 are present. Windows CI run 50287952326 compiled Rust, smoke-tested sidecar health, and produced MSI/NSIS installer artifacts. Expanded packaged-sidecar acceptance in run 50290601225 failed after import because PyInstaller omitted SQLGlot's dynamically loaded dialect modules (`Invalid SQL syntax`); the packaging command now collects SQLGlot and awaits rerun. The full backend/frontend CI runs 50286760985 and 50287952409 passed. No installed-app acceptance was performed locally. See [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md).

No installer or PyLake Desktop v1.0 release has been verified. The existing web product remains a separate application.
