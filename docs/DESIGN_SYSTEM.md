# PyLake Design System

Workspace pages use semantic CSS custom properties in frontend/app/globals.css. Dark surfaces progress from #09090b to #101014 and #18181d. Violet marks primary actions, cyan indicates focus, and named Bronze, Silver and Gold tokens identify lakehouse layers. Text labels accompany color on status and selection controls.

Light, dark and system preferences resolve through ThemeProvider. The saved preference lives under pylake-theme. System mode follows OS changes. Use the resolved theme for Monaco and brand artwork.

Interface text uses Inter with system fallbacks. Technical output prefers JetBrains Mono with Consolas and generic monospace fallbacks. The project does not download these fonts at runtime.

The command palette uses a native modal dialog. Pipeline nodes use buttons with pressed state, and the result distribution pairs each meter with its category and count. Dense technical panels scroll locally. The public landing page retains an independent dark marketing palette.

Shared interaction components live in frontend/components. Use Tailwind layout utilities with the shared surface, border, foreground and accent tokens. The workspace guide keys dismissal to both user and workspace.
