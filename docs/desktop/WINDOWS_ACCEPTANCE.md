# Windows desktop candidate acceptance

This report tracks the offline v0.1 candidate. A compiled executable or installer artifact alone does not prove an installed application works.

| Check | Evidence | State |
| --- | --- | --- |
| Frontend type check and static build | Local `npm ci` + `npm run build` | Passed |
| Local API auth, import, SQL, export, persistence | `backend/tests/test_desktop_sidecar.py`; packaged sidecar smoke workflow | API tests passed; packaged SQL failed because SQLGlot dialect modules were omitted in CI run 50290601225; bundling fix pending rerun |
| Existing web backend/frontend regressions | [CI run 50286760985](https://github.com/gauravtiwarrii/pylake/actions/runs/50286760985) | Passed |
| Native Rust executable compilation | [CI run 50286761223](https://github.com/gauravtiwarrii/pylake/actions/runs/50286761223) | Passed |
| MSI / NSIS bundling | [CI run 50287952326](https://github.com/gauravtiwarrii/pylake/actions/runs/50287952326) uploaded both installer candidates | Passed build gate |
| Clean-machine install, launch, uninstall | Local unsigned NSIS launch denied by Windows Application Control; no clean Windows test host used | Unverified |
| CI install, launch, sidecar exit, uninstall | Added Windows runner smoke job | Pending CI |
| Offline launch without Python, Node, Docker | PyInstaller binary smoke is only a component check | Unverified end to end |
| Native dialog, dataset import, SQL, export | API and UI code exist; installed UI not exercised | Unverified end to end |
| Crash recovery, sidecar shutdown, data persistence after app restart | Component tests only | Unverified end to end |

## Manual installed-app test still required

On a clean Windows 10/11 VM: disconnect network; install the unsigned candidate using NSIS or MSI; launch; create a workspace; import CSV and Parquet with the file picker; inspect schema and preview; run a DuckDB query; export CSV and Parquet; close and relaunch; verify workspace and history; force-close the sidecar and verify recovery; close the app and confirm sidecar exits; uninstall and verify user data remains. Repeat with no system Python, Node.js, or Docker installed. Capture installer version, OS build, logs, and hashes.

Signing credentials and release provenance are required before distributing a production release. The current candidate is for verification only.
