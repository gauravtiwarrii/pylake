# Desktop implementation status

Updated 2026-12-18.

| Milestone | State | Evidence / gap |
| --- | --- | --- |
| M0 repository audit | Complete | Architecture, plan, security model, and threat model recorded. Existing web changes preserved. |
| M1 Tauri shell | In progress | Desktop UI and TypeScript/Vite build pass locally. Native Rust build still unverified. |
| M2 bundled sidecar | In progress | Rust bridge now starts the sidecar, probes health, uses a fresh secret and dynamic loopback port, and supervises process exit. Python parent watcher and bundled PyInstaller candidate added. Native build and installed-app checks pending. |
| M3 local workspaces/import | In progress | UI uses real local APIs for create/rename, CSV/Parquet import, schema/preview, read-only SQL, history, and bounded CSV/Parquet export. Delete/duplicate/versioning, installation and recovery checks pending. |
| M4–M12 | Not complete | See implementation plan. |

Verification on this host: `npm ci` and `npm run build` passed after using Rollup's maintained WASM distribution. `python -m pytest tests/test_desktop_sidecar.py tests/test_milestone3.py tests/test_milestone4.py tests/test_milestone6.py -q` passed (19 tests); the extended desktop suite now includes a 100,000-row import check. Existing web frontend Vitest passed (28 files, 85 tests), and its TypeScript check passed. `winget` found no applicable user-scope Rustup installer; Rust/Cargo and MSVC Build Tools remain absent. Windows SDK and WebView2 are present. Windows CI run 50286761223 compiled Rust and smoke-tested the PyInstaller sidecar but failed during MSI bundling because an icon was missing from the Tauri bundle config; that config was corrected. The full backend/frontend CI run 50286760985 passed. No installed-app acceptance was performed locally.

No installer or PyLake Desktop v1.0 release has been verified. The existing web product remains a separate application.
