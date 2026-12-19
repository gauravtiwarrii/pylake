# Windows alpha release checklist

Version target: `v0.1.0-alpha.1` (Windows x64). The GitHub prerelease remains a draft. A checked build gate does not establish the full installed UI journey.

| Gate | State | Evidence or action |
| --- | --- | --- |
| Native compilation and MSI/NSIS packaging | Passed for the current draft candidate | [CI run 50390722648](https://github.com/gauravtiwarrii/pylake/actions/runs/50390722648) |
| Bundled sidecar startup, restart, shutdown, and uninstall data retention | Passed in CI smoke | [CI run 50390722648](https://github.com/gauravtiwarrii/pylake/actions/runs/50390722648) |
| Installed UI readiness capture | Passed | [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) |
| Installed UI import, SQL, export, restart, and offline journey | Passed on an earlier candidate; repeat on final build | [Run 50464627963](https://github.com/gauravtiwarrii/pylake/actions/runs/50464627963) includes screenshots, export files, and machine-readable results; outbound access blocked for app and sidecar |
| Clean Windows 10/11 compatibility without manually installed runtimes | Pending | Test on a clean VM, including WebView2 absent/present cases |
| Security tests and dependency scans | In progress | See [SECURITY_MODEL.md](SECURITY_MODEL.md); review results from a clean build environment |
| Exact artifact checksums, sizes, build SHA, and release manifest | Pending final candidate | Rebuild after final code changes, verify downloaded assets, and record provenance |
| Signature | Unsigned | Disclose clearly in release notes and `/desktop`; do not claim a verified publisher signature |
| Draft prerelease content | Prepared, pending final artifact | Title, notes, EXE/MSI, checksums, manifest, and known limitations |
| Public release | Not authorized | Require completed acceptance and explicit release authorization |
| Website merge and production deployment | Not authorized | Review a Desktop-only PR, run web regressions, then request deployment authorization |
| Public page and download verification | Pending publication/deployment | Check release API, EXE/MSI links, hashes, mobile layout, SEO, Academy, Arena, and auth |

After an accepted build, record the exact CI run and commit in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md). Do not replace its installers without repeating acceptance. Never disable Windows security controls to complete a gate.
