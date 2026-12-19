# Windows alpha release checklist

Version target: `v0.1.0-alpha.1` (Windows x64). The GitHub prerelease remains a draft. A checked build gate does not establish the full installed UI journey.

| Gate | State | Evidence or action |
| --- | --- | --- |
| Native compilation and MSI/NSIS packaging | Passed for the final draft candidate | [CI run 50464995113](https://github.com/gauravtiwarrii/pylake/actions/runs/50464995113) |
| Bundled sidecar startup, restart, shutdown, and uninstall data retention | Passed in CI smoke | [CI run 50464995113](https://github.com/gauravtiwarrii/pylake/actions/runs/50464995113) |
| Installed UI readiness capture | Passed | [CI run 50388057379](https://github.com/gauravtiwarrii/pylake/actions/runs/50388057379) |
| Installed UI import, SQL, export, restart, and offline journey | Passed on final candidate | [Run 50464995113](https://github.com/gauravtiwarrii/pylake/actions/runs/50464995113) includes screenshots, export files, and machine-readable results; outbound access blocked for app and sidecar |
| Clean Windows 10/11 compatibility without manually installed runtimes | Pending | Test on a clean VM, including WebView2 absent/present cases |
| Security tests and dependency scans | Passed for the Desktop candidate | See [SECURITY_MODEL.md](SECURITY_MODEL.md); clean CI backend/frontend audits and sidecar tests passed in run 50464995113 |
| Exact artifact checksums, sizes, build SHA, and release manifest | Passed | Built at `231ea4e2cdfccafa3da34d935264de063faced63`; downloaded files and GitHub draft asset digests match the manifest; see [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md) |
| Signature | Unsigned | Disclose clearly in release notes and `/desktop`; do not claim a verified publisher signature |
| Draft prerelease content | Prepared with final accepted artifact | Title, expanded notes, EXE/MSI, checksums, manifest, and known limitations; remains unpublished |
| Public release | Not authorized | Require completed acceptance and explicit release authorization |
| Website merge and production deployment | Not authorized | [Draft PR #5](https://github.com/gauravtiwarrii/pylake/pull/5) awaits review; request deployment authorization after review |
| Public page and download verification | Pending publication/deployment | Check release API, EXE/MSI links, hashes, mobile layout, SEO, Academy, Arena, and auth |

After an accepted build, record the exact CI run and commit in [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) and [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md). Do not replace its installers without repeating acceptance. Never disable Windows security controls to complete a gate.
