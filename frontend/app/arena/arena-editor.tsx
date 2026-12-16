"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import type { OnMount } from "@monaco-editor/react";
import type { editor as MonacoEditor, Position } from "monaco-editor";
import { useTheme } from "@/components/theme-provider";
import styles from "./editor.module.css";

const MonacoSql = dynamic(() => import("@/components/sql/monaco-sql"), {
  ssr: false,
  loading: () => <p role="status">Loading SQL editor…</p>,
});

type Props = {
  value: string;
  readOnly: boolean;
  table: string;
  columns: { name: string; type: string; description: string }[];
  tables?: { table: string; columns: { name: string; type: string; description: string }[] }[];
  language?: "sql" | "json";
  onChange: (value: string) => void;
  onRun: () => void;
};

export default function ArenaEditor(props: Props) {
  const language = props.language ?? "sql";
  const { theme } = useTheme();
  const current = useRef(props);
  useEffect(() => { current.current = props; }, [props]);
  const editor = useRef<Parameters<OnMount>[0] | null>(null);
  const disposables = useRef<{ dispose(): void }[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [commands, setCommands] = useState(false);
  const [height, setHeight] = useState(360);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = Number(localStorage.getItem("arena-editor-height"));
        if (saved >= 240 && saved <= 800) setHeight(saved);
      } catch { /* Browser storage is optional. */ }
    }, 0);
    return () => { clearTimeout(timer); disposables.current.forEach(item => item.dispose()); };
  }, []);
  const mount: OnMount = (instance, monaco) => {
    disposables.current.forEach(item => item.dispose());
    editor.current = instance;
    disposables.current = [
      instance.addAction({ id: "arena-run", label: "Arena: Run public examples",
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter],
        run: () => current.current.onRun() }),
      instance.addAction({ id: "arena-commands", label: "Arena: Open commands",
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyP],
        run: () => setCommands(true) }),
      monaco.languages.registerCompletionItemProvider("sql", {
        provideCompletionItems(model: MonacoEditor.ITextModel, position: Position) {
          if (model !== instance.getModel()) return { suggestions: [] };
          const word = model.getWordUntilPosition(position);
          const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber,
            startColumn: word.startColumn, endColumn: word.endColumn };
          const { table, columns, tables } = current.current;
          return { suggestions: (tables ?? [{ table, columns }]).flatMap(source => [
            { label: source.table, insertText: source.table, kind: monaco.languages.CompletionItemKind.Struct, range },
            ...source.columns.map(column => ({ label: `${source.table}.${column.name}`, insertText: column.name,
              kind: monaco.languages.CompletionItemKind.Field, detail: `${source.table} · ${column.type}`,
              documentation: column.description, range })),
          ]) };
        },
      }),
    ];
  };
  const resize = (value: number) => {
    setHeight(value);
    try { localStorage.setItem("arena-editor-height", String(value)); } catch { /* Optional. */ }
  };
  return <div className={`${styles.editor} ${expanded ? styles.expanded : ""}`}>
    <div className={styles.toolbar}>
      <span>{language === "json" ? "solution.json" : "solution.sql"}</span>
      <button type="button" onClick={() => setCommands(!commands)} aria-expanded={commands}>Commands</button>
      <button type="button" disabled={props.readOnly} onClick={() => { editor.current?.trigger("arena", "undo", null); editor.current?.focus(); }}>Undo</button>
      <button type="button" disabled={props.readOnly} onClick={() => { editor.current?.trigger("arena", "redo", null); editor.current?.focus(); }}>Redo</button>
      <button type="button" onClick={() => setExpanded(!expanded)}>{expanded ? "Exit full screen" : "Full screen"}</button>
    </div>
    {commands && <div className={styles.commands} aria-label="Editor commands" onKeyDown={event => { if (event.key === "Escape") setCommands(false); }}>
      <button autoFocus onClick={() => { props.onRun(); setCommands(false); }}>Run public examples · Ctrl+Enter</button>
      <button onClick={() => { editor.current?.getAction("actions.find")?.run(); setCommands(false); }}>Find in solution · Ctrl+F</button>
      {language === "sql" && <button onClick={() => { editor.current?.trigger("arena", "editor.action.triggerSuggest", {}); editor.current?.focus(); setCommands(false); }}>Suggest schema fields · Ctrl+Space</button>}
      <button onClick={() => { setExpanded(!expanded); setCommands(false); }}>Toggle full screen</button>
      <button onClick={() => setCommands(false)}>Close commands</button>
    </div>}
    <MonacoSql height={expanded ? "calc(100dvh - 110px)" : height} language={language} value={props.value}
      theme={theme === "dark" ? "vs-dark" : "light"} onMount={mount}
      onChange={value => props.onChange(value ?? "")}
      options={{ readOnly: props.readOnly, ariaLabel: language === "json" ? "JSON solution" : "SQL solution", automaticLayout: true,
        minimap: { enabled: false }, fontSize: 14, tabSize: 2, scrollBeyondLastLine: false,
        wordWrap: "on", padding: { top: 16 }, fixedOverflowWidgets: true }} />
    {!expanded && <label className={styles.resize}>Editor height
      <input type="range" aria-label="Editor height" min={240} max={800} step={20} value={height}
        onChange={event => resize(Number(event.target.value))} />
      <span>{height}px</span>
    </label>}
  </div>;
}
