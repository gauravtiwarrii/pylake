# PyLake Desktop product page

The public Next.js route `/desktop` presents the Windows Desktop product, installation guidance, provisional system requirements, feature status, and release history. It is linked from the homepage, public navigation, footer, and documentation index. Its metadata and sitemap entry use `https://pylake.hellogaurav.me/desktop`.

## Download activation

`/api/desktop/releases` reads the public `gauravtiwarrii/pylake` GitHub Releases API. The response is cached for 15 minutes. The page displays an installer only when a published `desktop-v<version>` release has a Windows EXE or MSI asset with a positive size, a GitHub release download URL, and a GitHub SHA-256 asset digest. The structured record includes version, platform, architecture, format, URL, size, SHA-256, publication time, channel, signature status, and release notes. Drafts and assets without a digest are ignored. Signature status remains `unverified` until a separate signing verification process exists.

As of 2026-12-19, the repository has no public GitHub release. A verified `desktop-v0.1.0-alpha.1` candidate exists as a **draft** prerelease, which remains invisible to the public releases API. The page therefore shows a development-preview state and no installer download link. If the GitHub API cannot be reached, it shows a release-service fallback and a link to GitHub Releases. CI artifacts and draft assets are not treated as public downloads. Real installed-application or installer screenshots were unavailable, so the page uses an explicitly labelled abstract illustration.

## Verification and remaining gates

Frontend TypeScript, ESLint, all Vitest tests, and the production build passed on 2026-12-19. The local production route, release API, sitemap, and homepage returned HTTP 200; `/desktop` rendered its SEO title and development-preview copy without an installer artifact URL. The first local headless Edge request hit a Clerk development handshake error because the configured development secret key is invalid. The public `/desktop` route was then excluded from Clerk middleware, and public pages no longer mount protected auth hooks. A fresh real Edge session rendered the page without signing in at desktop and 390px widths. The 390px document had no horizontal overflow; the light theme toggle and mobile navigation worked. Live installer selection and checksum comparison require a real published release. No production deployment or installer publication was performed.

The homepage also loads publicly with the local Clerk development key and links to `/desktop`. The standalone Vite renderer can be captured in a browser, but it displays "Local engine starting" without the native Tauri bridge. That image is not a verified installed-app screenshot, so the download page retains its clearly labelled conceptual illustration until the installed application UI can be captured.

Before publishing a release, complete the clean Windows offline UI and WebView2 prerequisite checks listed in [WINDOWS_ACCEPTANCE.md](WINDOWS_ACCEPTANCE.md), verify the installer’s digest and signing status, and capture real installed-app screenshots. Keep the feature and requirement labels aligned with [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md).
