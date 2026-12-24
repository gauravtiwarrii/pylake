"use client";

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from "react";

export type Theme = "dark" | "light";
export type ThemePreference = Theme | "system";

const KEY = "pylake-theme";
const CHANGE = "pylake:theme";

/**
 * Runs before first paint so a saved light theme never flashes dark.
 * Keep in step with `readTheme` below.
 */
export const themeScript = `try{var t=localStorage.getItem("${KEY}");document.documentElement.dataset.theme=t==="light"||(t==="system"&&matchMedia("(prefers-color-scheme: light)").matches)?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`;

function readPreference(): ThemePreference {
  const saved = window.localStorage.getItem(KEY);
  return saved === "light" || saved === "system" ? saved : "dark";
}
function readTheme(): Theme {
  const preference = readPreference();
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}
function subscribe(notify: () => void) {
  const sync = () => { document.documentElement.dataset.theme = readTheme(); notify(); };
  const media = window.matchMedia("(prefers-color-scheme: light)");
  media.addEventListener("change", sync);
  window.addEventListener("storage", sync);
  window.addEventListener(CHANGE, sync);
  return () => {
    media.removeEventListener("change", sync);
    window.removeEventListener("storage", sync);
    window.removeEventListener(CHANGE, sync);
  };
}

const ThemeContext = createContext({
  theme: "dark" as Theme,
  preference: "dark" as ThemePreference,
  setTheme: (_theme: ThemePreference) => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useSyncExternalStore<Theme>(subscribe, readTheme, () => "dark");
  const preference = useSyncExternalStore<ThemePreference>(subscribe, readPreference, () => "dark");
  const setTheme = useCallback((next: ThemePreference) => {
    window.localStorage.setItem(KEY, next);
    window.dispatchEvent(new Event(CHANGE));
  }, []);
  const value = useMemo(() => ({ theme, preference, setTheme }), [theme, preference, setTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
