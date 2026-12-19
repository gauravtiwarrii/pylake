# PyLake Desktop v0.1.0-alpha.1 — Windows Developer Preview

This alpha introduces an installable local PyLake workspace for Windows x64. It is a development preview, not a stable or production-ready release.

## What works

- Create, reopen, and rename local workspaces.
- Import CSV and Parquet files with a native Windows file picker.
- Inspect dataset schemas and bounded previews.
- Run read-only DuckDB SQL against imported datasets, including joins and aggregations.
- Review query history and export bounded results as CSV or Parquet.
- Use the bundled Python sidecar without a separate Python, Node.js, Rust, or Docker installation. The native app starts, supervises, and stops the sidecar.
- Choose a dark or light theme and use the command palette with Ctrl+K.

## Installation

Download `PyLake-Desktop-Setup.exe` for guided setup or the alternative Windows x64 MSI. Compare the file's SHA-256 digest with `SHA256SUMS.txt` before opening it. Keep Windows security protections enabled. Launch PyLake Desktop from the Start menu, create a workspace, and import a local CSV or Parquet file.

## Requirements and offline use

The target is Windows 10 or 11 on x64. The installer includes the Microsoft Edge WebView2 offline installer for machines missing the runtime. Minimum memory and storage requirements have not been measured. Local workspaces, imports, SQL, and exports passed an installed UI journey with outbound network access blocked on a Windows Server 2022 CI runner. Cloud features are unavailable in this alpha. Clean Windows 10/11 compatibility without developer runtimes or an existing WebView2 installation remains unverified.

## Security and integrity

The sidecar listens only on loopback and requires a fresh session credential. SQL is restricted to read-only workspace datasets. The installer is **unsigned**; no publisher signature is claimed. Verify the exact installer size and SHA-256 digest in `release-manifest.json` or `SHA256SUMS.txt`. Do not disable SmartScreen, Defender, or application control to run it.

## Known limitations and roadmap

The bundled WebView2 prerequisite path on a clean machine remains unverified. Bronze/Silver/Gold workflows, pipelines, notebooks, data quality, AI, Academy, Arena, database connectors, and cloud synchronization are not included. They will be considered after the local alpha passes its acceptance gates.

Report reproducible issues at https://github.com/gauravtiwarrii/pylake/issues with the Windows build, installer hash, steps, and redacted `sidecar.log` where relevant. Do not include dataset contents or session credentials.
