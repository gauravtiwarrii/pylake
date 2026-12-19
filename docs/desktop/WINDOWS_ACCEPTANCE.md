# Windows desktop candidate acceptance

This report tracks the offline v0.1 candidate. A compiled executable or installer artifact alone does not prove an installed application works.

The [passing Windows candidate run](https://github.com/gauravtiwarrii/pylake/actions/runs/50385754394) produced the corrected console-free installers below. Downloaded copies match its `SHA256SUMS.txt` and release manifest. These exact assets are attached to an unpublished draft prerelease; no public download is available yet. [Run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) also passed native packaging, installed lifecycle smoke, and a visual capture showing the local engine ready.

| Installer | SHA-256 |
| --- | --- |
| `PyLake.Desktop_0.1.0_x64_en-US.msi` | `77DFA9DCD5B608E331AC576BBF8E3AA5F801C0730647DD69CAEED9CA29952AE3` |
| `PyLake-Desktop-Setup.exe` | `D838E8B0DDBC7D3C44605EC5522CC5CA389B068153E4BFC8941A3DF238CC9CB1` |

| Check | Evidence | State |
| --- | --- | --- |
| Frontend type check and static build | Local `npm ci` + `npm run build` | Passed |
| Local API auth, import, SQL, export, persistence | `backend/tests/test_desktop_sidecar.py`; packaged sidecar smoke in [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) | API and packaged auth, import, preview, SQL, CSV/Parquet export, history, restart/persistence passed |
| Existing web backend/frontend regressions | [CI run 50348957177](https://github.com/gauravtiwarrii/pylake/actions/runs/50348957177) | Passed |
| Native Rust executable compilation | [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) | Passed |
| MSI / NSIS bundling | [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) uploaded both installer candidates | Passed build gate |
| Clean-machine install, launch, uninstall | Local unsigned NSIS launch denied by Windows Application Control; no clean Windows test host used | Unverified |
| CI install, launch, sidecar restart, exit, uninstall | Installed NSIS smoke in [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) | Passed; included forced sidecar termination, process restart, forced parent termination, sidecar exit, uninstall, and retention of the local catalog and test sentinel |
| Installed home UI and readiness | Installed-window capture in [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) | Passed; sidecar console hidden and home UI reports local engine ready |
| Offline launch without Python, Node, Docker | [CI run 50390722648](https://github.com/gauravtiwarrii/pylake/actions/runs/50390722648) installed the bundled app, blocked outbound traffic for the desktop and sidecar executables, then observed sidecar startup, local catalog creation, and recovery after a forced sidecar crash | Installed backend startup passed with outbound access blocked; a disconnected complete UI journey on a clean machine remains unverified |
| Native dialog, dataset import, SQL, export | Installed UI flow in [run 50464627963](https://github.com/gauravtiwarrii/pylake/actions/runs/50464627963) | Passed on candidate; repeat on final binary |
| Crash recovery, sidecar shutdown, data persistence after app restart | Installed smoke forced sidecar restart; installed UI acceptance verified graceful exit and data/query access after app relaunch | Passed on candidate; full UI interaction after a forced sidecar crash remains unverified |

## Installed UI acceptance on a CI candidate

[Run 50464627963](https://github.com/gauravtiwarrii/pylake/actions/runs/50464627963) installed the NSIS candidate from run 50393568475 on Windows Server 2022. Outbound firewall rules blocked the installed desktop and sidecar programs during the test. Its `pylake-desktop-ui-acceptance` artifact records all checks as passed: app and bundled engine readiness; workspace creation; native CSV and Parquet import; schema and preview; DuckDB join, filter, and aggregate with the expected two result rows; CSV content and Parquet row validation after export; graceful window close and sidecar exit; relaunch with datasets intact; and a fresh SQL query on persisted data. Screenshots `01-ready.png` through `04-restarted.png` show the actual installed application. The runner had build tools available, so this does not establish launch on a machine without Python, Node.js, or WebView2. The accepted binary predates the final version dialog and security audit additions; acceptance must be repeated on the exact proposed release installer.

## Manual installed-app test still required

On a clean Windows 10/11 VM: disconnect network; install the unsigned candidate using NSIS or MSI; launch; create a workspace; import CSV and Parquet with the file picker; inspect schema and preview; run a DuckDB query; export CSV and Parquet; close and relaunch; verify workspace and history; force-close the sidecar and verify recovery; close the app and confirm sidecar exits; uninstall and verify user data remains. Repeat with no system Python, Node.js, or Docker installed. Capture installer version, OS build, logs, and hashes.

Signing credentials and release provenance are required before distributing a production release. The current candidate is for verification only.
