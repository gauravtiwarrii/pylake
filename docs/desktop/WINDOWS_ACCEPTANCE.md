# Windows desktop candidate acceptance

This report tracks the offline v0.1 candidate. A compiled executable or installer artifact alone does not prove an installed application works.

The [passing Windows candidate run](https://github.com/gauravtiwarrii/pylake/actions/runs/50292925580) produced the following artifacts. Local copies under `.test-tmp/desktop-artifact-50292925580` match the uploaded `SHA256SUMS.txt` manifest:

| Installer | SHA-256 |
| --- | --- |
| `PyLake Desktop_0.1.0_x64_en-US.msi` | `3F2CF25478928695E8A95ABD4DBFA8A298353AE9B265BAD02C74AA00E695B890` |
| `PyLake Desktop_0.1.0_x64-setup.exe` | `7B55C2DAD2DDA103A25CAFA2D841D6C2247B3CD7A0F72F7B82027966618B626B` |

| Check | Evidence | State |
| --- | --- | --- |
| Frontend type check and static build | Local `npm ci` + `npm run build` | Passed |
| Local API auth, import, SQL, export, persistence | `backend/tests/test_desktop_sidecar.py`; packaged sidecar smoke in [CI run 50292925580](https://github.com/gauravtiwarrii/pylake/actions/runs/50292925580) | API tests passed; packaged auth, import, SQL, restart/persistence passed. Packaged export not yet exercised. |
| Existing web backend/frontend regressions | [CI run 50292925625](https://github.com/gauravtiwarrii/pylake/actions/runs/50292925625) | Passed |
| Native Rust executable compilation | [CI run 50292925580](https://github.com/gauravtiwarrii/pylake/actions/runs/50292925580) | Passed |
| MSI / NSIS bundling | [CI run 50292925580](https://github.com/gauravtiwarrii/pylake/actions/runs/50292925580) uploaded both installer candidates | Passed build gate |
| Clean-machine install, launch, uninstall | Local unsigned NSIS launch denied by Windows Application Control; no clean Windows test host used | Unverified |
| CI install, launch, sidecar exit, uninstall | Installed NSIS smoke in [CI run 50292925580](https://github.com/gauravtiwarrii/pylake/actions/runs/50292925580) | Passed; included forced parent termination and sidecar exit |
| Offline launch without Python, Node, Docker | PyInstaller binary smoke is only a component check | Unverified end to end |
| Native dialog, dataset import, SQL, export | API and UI code exist; installed UI not exercised | Unverified end to end |
| Crash recovery, sidecar shutdown, data persistence after app restart | Installed sidecar termination passed; packaged API restart/persistence passed | Native recovery and app restart still unverified |

## Manual installed-app test still required

On a clean Windows 10/11 VM: disconnect network; install the unsigned candidate using NSIS or MSI; launch; create a workspace; import CSV and Parquet with the file picker; inspect schema and preview; run a DuckDB query; export CSV and Parquet; close and relaunch; verify workspace and history; force-close the sidecar and verify recovery; close the app and confirm sidecar exits; uninstall and verify user data remains. Repeat with no system Python, Node.js, or Docker installed. Capture installer version, OS build, logs, and hashes.

Signing credentials and release provenance are required before distributing a production release. The current candidate is for verification only.
