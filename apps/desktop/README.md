# PyLake Desktop preview

This directory contains the first Tauri/Vite shell. It currently provides navigation, a persisted light/dark theme, and explicit unavailable states. A separate Python local API slice exists in `backend/app/desktop/sidecar.py`, but the native bridge is not yet wired. The desktop UI does **not** yet process data, launch a Python sidecar, connect to cloud, or produce a verified installer.

On a development machine with Node.js, Rust, and Tauri's OS prerequisites, run `npm install`, then `npm run tauri:dev`. Run `npm run build` to verify the frontend independently. See `docs/desktop/IMPLEMENTATION_STATUS.md` before using any release command.

The sidecar is intentionally not exposed to the renderer. For isolated API development, set `PYLAKE_DESKTOP_SESSION` to a fresh random value of at least 32 characters, `PYLAKE_DESKTOP_DATA_DIR` to a dedicated test directory, and `PYLAKE_DESKTOP_PORT` to an available loopback port, then run `python -m app.desktop.sidecar` from `backend` in its virtual environment. This is a developer workflow, not a packaged desktop launch path.
