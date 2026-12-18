# Windows desktop candidate acceptance

This report tracks the offline v0.1 candidate. A compiled executable or installer artifact alone does not prove an installed application works.

The [passing Windows candidate run](https://github.com/gauravtiwarrii/pylake/actions/runs/50295079469) produced the following artifacts. Local copies under `.test-tmp/desktop-artifact-50295079469` match the uploaded `SHA256SUMS.txt` manifest. The [latest passing run](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957210) also uploaded installers and added installed crash-recovery and uninstall data-retention checks. Its artifact is available from the run page; the local hashes below apply only to run 50295079469.

| Installer | SHA-256 |
| --- | --- |
| `PyLake Desktop_0.1.0_x64_en-US.msi` | `059C3CD0E9129DD50852936B0C9B2178BCD2177405D604A8198FEBE0F5A029E1` |
| `PyLake Desktop_0.1.0_x64-setup.exe` | `9ADEF6E5B5825CFA714A13B074BFB81C8CD8D7F7B40EE70D765BC589A2CF276B` |

| Check | Evidence | State |
| --- | --- | --- |
| Frontend type check and static build | Local `npm ci` + `npm run build` | Passed |
| Local API auth, import, SQL, export, persistence | `backend/tests/test_desktop_sidecar.py`; packaged sidecar smoke in [CI run 50348957210](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957210) | API and packaged auth, import, preview, SQL, CSV/Parquet export, history, restart/persistence passed |
| Existing web backend/frontend regressions | [CI run 50348957177](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957177) | Passed |
| Native Rust executable compilation | [CI run 50348957210](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957210) | Passed |
| MSI / NSIS bundling | [CI run 50348957210](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957210) uploaded both installer candidates | Passed build gate |
| Clean-machine install, launch, uninstall | Local unsigned NSIS launch denied by Windows Application Control; no clean Windows test host used | Unverified |
| CI install, launch, sidecar restart, exit, uninstall | Installed NSIS smoke in [CI run 50348957210](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957210) | Passed; included forced sidecar termination, process restart, forced parent termination, sidecar exit, uninstall, and retention of the local catalog and test sentinel |
| Offline launch without Python, Node, Docker | PyInstaller binary smoke is only a component check | Unverified end to end |
| Native dialog, dataset import, SQL, export | API and UI code exist; installed UI not exercised | Unverified end to end |
| Crash recovery, sidecar shutdown, data persistence after app restart | Installed sidecar process restart and termination passed; packaged API restart/persistence passed | Full UI recovery and app restart still unverified |

## Manual installed-app test still required

On a clean Windows 10/11 VM: disconnect network; install the unsigned candidate using NSIS or MSI; launch; create a workspace; import CSV and Parquet with the file picker; inspect schema and preview; run a DuckDB query; export CSV and Parquet; close and relaunch; verify workspace and history; force-close the sidecar and verify recovery; close the app and confirm sidecar exits; uninstall and verify user data remains. Repeat with no system Python, Node.js, or Docker installed. Capture installer version, OS build, logs, and hashes.

Signing credentials and release provenance are required before distributing a production release. The current candidate is for verification only.
