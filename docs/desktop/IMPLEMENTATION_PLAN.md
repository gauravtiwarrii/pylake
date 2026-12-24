# Desktop implementation plan

1. **M0 audit:** map reusable modules and incompatible web dependencies; record architecture, risks, and threat model.
2. **M1 shell:** Tauri 2 project, Vite UI, brand/theme, navigation, window integration, and truthful availability states. Verify native build on each supported host.
3. **M2 sidecar:** package Python dependencies per platform, launch from Rust, bind loopback, authenticate each request, shut down with window, and test unauthorized access.
4. **M3 workspaces and import:** atomic SQLite catalog, workspace lifecycle, native file selection, bounded import, preview, versioning, recovery.
5. **M4 lakehouse and SQL:** layer promotion, atomic Parquet materialization, validated read-only DuckDB queries, history and export.
6. **M5–M6 studios:** worker-backed pipelines, quality rules, isolated notebooks, visualizations, and desktop interaction tests.
7. **M7–M9 integrations:** credential vault, AI providers, connectors, local Academy and Arena practice, then opt-in cloud/hybrid sync with conflict handling.
8. **M10–M12 release:** security/performance hardening, Windows installer and offline journey, macOS/Linux packaging, signed release automation.

## Gates

Each milestone needs unit/integration tests, a manual workflow, and a status entry with evidence. M11 additionally needs an installed application to complete the 14-step offline journey in the request. No release may claim support for an untested platform, connector, or synchronization mode. Signing and official cloud integration require appropriate credentials. Existing web regression tests and migrations remain independent gates.
