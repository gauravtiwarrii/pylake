# Desktop implementation status

Updated 2026-12-18.

| Milestone | State | Evidence / gap |
| --- | --- | --- |
| M0 repository audit | Complete | Architecture, plan, security model, and threat model recorded. Existing web changes preserved. |
| M1 Tauri shell | In progress | Dedicated desktop source scaffold; TypeScript check passed. Native build requires Rust toolchain and a host that permits Node native build modules. |
| M2 bundled sidecar | In progress | Isolated FastAPI local API and per-session header authentication implemented. Bundled executable, Rust lifecycle/IPC bridge, and installed-app verification pending. |
| M3 local workspaces/import | In progress | Workspace create/list, CSV/Parquet import, schema/preview, and read-only SQL API passed 2 focused tests. Full workspace lifecycle, versions, UI integration, and recovery pending. |
| M4–M12 | Not complete | See implementation plan. |

Verification on this host: `npx tsc --noEmit` passed; `python -m pytest tests/test_desktop_sidecar.py -q` passed (2 tests). `npm run build` is blocked by Windows Application Control rejecting the native Rollup module. `cargo` and `rustc` are unavailable, so no Tauri build or installer was attempted. Existing web regression suites were not run; the web source was not changed for this desktop slice.

No installer or PyLake Desktop v1.0 release has been verified. The existing web product remains a separate application.
