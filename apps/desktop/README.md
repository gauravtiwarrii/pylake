# PyLake Desktop preview

This directory contains the Tauri/Vite desktop candidate. The UI includes local workspaces, CSV/Parquet import, dataset preview, read-only SQL, bounded CSV/Parquet export, and a saved light/dark theme. Rust launches and supervises the Python sidecar and proxies fixed IPC commands. These native flows and the installer still require a Windows CI build and installed-app validation. Cloud and later studios remain unavailable.

On a development machine with Node.js, Rust, and Tauri's OS prerequisites, run `npm ci`, build the Python sidecar as described by `.github/workflows/desktop-windows.yml`, run `npx tauri icon ../../frontend/app/icon.svg`, then run `npm run tauri:dev`. Run `npm run build` to verify the frontend independently. The installed app does not depend on Python or Node.js when the bundled sidecar is built successfully. See `docs/desktop/IMPLEMENTATION_STATUS.md` before using any release command.

The sidecar is intentionally not exposed to the renderer. For isolated API development, set `PYLAKE_DESKTOP_SESSION` to a fresh random value of at least 32 characters and `PYLAKE_DESKTOP_DATA_DIR` to a dedicated test directory, then run `python -m app.desktop.sidecar` from `backend` in its virtual environment. It binds a free loopback port and prints a readiness marker. This is a developer workflow, not a packaged desktop launch path.
