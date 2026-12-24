"use client";

import { useEffect, useRef } from "react";
import MonacoSql, { setSqlTables } from "@/components/sql/monaco-sql";
import { useTheme } from "@/components/theme-provider";

/** SQL editor for the lab. It suggests the practice table and runs with Ctrl or Command and Enter. */
export default function LabEditor({ value, onChange, onRun, columns }: { value: string; onChange: (next: string) => void; onRun: () => void; columns: string[] }) {
  const { theme } = useTheme();
  const run = useRef(onRun);
  useEffect(() => { run.current = onRun; });
  useEffect(() => { setSqlTables([{ name: "orders", display_name: "orders", layer: "BRONZE", version: 1, columns: columns.map((name) => ({ name })) }]); return () => setSqlTables([]); }, [columns]);
  return <MonacoSql height="100%" language="sql" defaultValue={value} theme={theme === "dark" ? "pylake-dark" : "pylake-light"} loading={null} onChange={(next) => onChange(next ?? "")}
    onMount={(instance, monaco) => { void document.fonts?.ready.then(() => monaco.editor.remeasureFonts()); instance.addAction({ id: "lab-run", label: "Run SQL", keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter], run: () => run.current() }); }}
    options={{ ariaLabel: "SQL editor", automaticLayout: true, minimap: { enabled: false }, fontSize: 14, fontFamily: "var(--font-code)", tabSize: 2, scrollBeyondLastLine: false, wordWrap: "on", padding: { top: 12, bottom: 12 }, lineNumbersMinChars: 3, fixedOverflowWidgets: true, acceptSuggestionOnEnter: "smart", renderLineHighlightOnlyWhenFocus: true, overviewRulerLanes: 0 }} />;
}
