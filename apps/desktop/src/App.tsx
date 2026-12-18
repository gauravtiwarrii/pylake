import { useEffect, useState } from "react";

type Theme = "dark" | "light";
type Section = "Home" | "Workspaces" | "Data Explorer" | "Lakehouse" | "SQL Studio" | "Notebook Studio" | "Pipeline Studio" | "Data Quality" | "Visual Analytics" | "AI Copilot" | "Connections" | "Academy" | "Arena" | "Activity" | "System Monitor" | "Settings";

const sections: Section[] = ["Home", "Workspaces", "Data Explorer", "Lakehouse", "SQL Studio", "Notebook Studio", "Pipeline Studio", "Data Quality", "Visual Analytics", "AI Copilot", "Connections", "Academy", "Arena", "Activity", "System Monitor", "Settings"];
const localReady = new Set<Section>(["Home", "Settings"]);

function readTheme(): Theme {
  try { return localStorage.getItem("pylake.desktop.theme") === "light" ? "light" : "dark"; }
  catch { return "dark"; }
}

export function App() {
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [collapsed, setCollapsed] = useState(false);
  const [section, setSection] = useState<Section>("Home");
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("pylake.desktop.theme", theme); } catch { /* optional preference */ } }, [theme]);
  return <div className="desktop">
    <a className="skip" href="#main">Skip to content</a>
    <aside className={collapsed ? "sidebar collapsed" : "sidebar"} aria-label="Main navigation">
      <div className="brand"><svg viewBox="0 0 40 40" width="32" height="32" aria-hidden="true"><path d="M20 2 37 13 20 38 3 13Z" fill="#5F548B"/><path d="m20 2 5 11H3Z" fill="#D4CFFC"/><path d="m20 2 17 11H25Z" fill="#9082C3"/><path d="m3 13 12 2 5 23Z" fill="#8276BB"/><path d="m15 15 10-2-5 25Z" fill="#B5A7F3"/><path d="m25 13 12 0-17 25Z" fill="#51456F"/></svg>{!collapsed && <strong>PyLake <span>Desktop</span></strong>}</div>
      <nav>{sections.map(item => <button key={item} type="button" className={section === item ? "active" : ""} onClick={() => setSection(item)} title={collapsed ? item : undefined} aria-current={section === item ? "page" : undefined}><span className="nav-dot" aria-hidden="true"/>{!collapsed && item}</button>)}</nav>
      <button className="collapse" type="button" onClick={() => setCollapsed(value => !value)} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>{collapsed ? "»" : "« Collapse"}</button>
    </aside>
    <div className="frame"><header className="titlebar"><span>LOCAL MODE</span><span className="title">{section}</span><span className="version">Preview 0.1</span></header>
      <main id="main" tabIndex={-1}>
        {section === "Home" ? <><p className="eyebrow">YOUR DATA WORKSPACE</p><h1>Build close to your data.</h1><p className="lead">PyLake Desktop is being built as a local-first application. This preview contains the native shell and preferences. Data processing features will appear as their local backend is completed and verified.</p><div className="mode-card"><div><span className="status-dot"/> Local mode</div><p>Selected for this preview. No account is required to open the shell.</p></div><div className="cards"><article><h2>Workspace engine</h2><p>Local workspaces, imports, and SQL are under development.</p><span className="tag">Unavailable in this preview</span></article><article><h2>Cloud connection</h2><p>Cloud authentication and synchronization will require explicit setup.</p><span className="tag">Unavailable in this preview</span></article></div></>
          : section === "Settings" ? <><p className="eyebrow">PREFERENCES</p><h1>Appearance</h1><p className="lead">Theme preference is saved on this device.</p><div className="setting"><div><strong>Theme</strong><p>Choose the desktop interface color scheme.</p></div><select aria-label="Theme" value={theme} onChange={event => setTheme(event.target.value as Theme)}><option value="dark">Dark</option><option value="light">Light</option></select></div></>
          : <><p className="eyebrow">{section.toUpperCase()}</p><h1>{section}</h1><div className="unavailable" role="status"><strong>Unavailable in this preview</strong><p>{localReady.has(section) ? "" : `${section} will be enabled after its local implementation and tests are complete.`}</p></div></>}
      </main>
    </div>
  </div>;
}
