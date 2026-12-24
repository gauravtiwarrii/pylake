# Windows alpha release checklist

Version target: `v0.1.0-alpha.1` (Windows x64). The GitHub prerelease remains a draft. A checked build gate does not establish the full installed UI journey.

| Gate | State | Evidence or action |
| --- | --- | --- |
| Native compilation and MSI/NSIS packaging | Passed for the offline WebView2 draft candidate | [CI run 50467218266](https://github.com/gauravtiwarrii/pylake/actions/runs/50467218266) |
| Bundled sidecar startup, restart, shutdown, and uninstall data retention | Passed in CI smoke | [CI run 50467218266](https://github.com/gauravtiwarrii/pylake/actions/runs/50467218266) |
| Installed UI readiness capture | Passed | [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) |
| Installed UI import, SQL, export, restart, crash recovery, and offline journey | Passed on offline WebView2 candidate | [Run 50467218266](https://github.com/gauravtiwarrii/pylake/actions/runs/50467218266) includes screenshots, export files, and machine-readable results; outbound access blocked for app and sidecar |
| Clean Windows 10/11 compatibility without manually installed runtimes | Pending | [Run 50469921796](https://github.com/gauravtiwarrii/pylake/actions/runs/50469921796) passed with developer runtime paths removed from the app environment; test a clean VM, including installation of bundled WebView2 when runtime is initially absent |
| Security tests and dependency scans | Passed for the Desktop candidate | See [SECURITY_MODEL.md](SECURITY_MODEL.md); clean CI backend/frontend audits and sidecar tests passed in run 50467218266 |
| Exact artifact checksums, sizes, build SHA, and release manifest | Passed | Built at `736501796f39a30dacc861494bd201ec622dc899`; downloaded files and GitHub draft asset digests match the manifest; see [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md) |
| Signature | Unsigned | Disclose clearly in release notes and `/desktop`; do not claim a verified publisher signature |
| Draft prerelease content | Prepared with final accepted artifact | Title, expanded notes, EXE/MSI, checksums, manifest, and known limitations; remains unpublished |
| Public release | Not authorized | Require completed acceptance and explicit release authorization |
| Website merge and production deployment | Not authorized | [Draft PR #5](https://github.com/gauravtiwarrii/pylake/pull/5) awaits review; request deployment authorization after review |
| Public page and download verification | Pending publication/deployment | Check release API, EXE/MSI links, hashes, mobile layout, SEO, Academy, Arena, and auth |

After an accepted build, record the exact CI run and commit in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md). Do not replace its installers without repeating acceptance. Never disable Windows security controls to complete a gate.
