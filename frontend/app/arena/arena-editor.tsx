"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { OnMount } from "@monaco-editor/react";
import type { editor as MonacoEditor, Position } from "monaco-editor";
import { ListTree, Maximize2, Minimize2, MoreHorizontal, Play, Redo2, RotateCcw, Search, Undo2 } from "lucide-react";
import { useTheme } from "@/components/theme-provider";
import { Menu, type MenuEntry } from "@/components/ui/menu";
import type { MissionTable } from "./types";
import s from "./workspace.module.css";

const MonacoSql = dynamic(() => import("@/components/sql/monaco-sql"), { ssr: false, loading: () => <p role="status" className={s.editorLoading}>Loading the editor</p> });

type Props = {
  value: string;
  /** Changes when the text is replaced from outside, such as a restored draft. Typing never changes it. */
  version: number;
  readOnly: boolean;
  tables: MissionTable[];
  language?: "sql" | "json";
  status?: ReactNode;
  onChange: (value: string) => void;
  onRun: () => void;
  onReset?: () => void;
};

export default function ArenaEditor(props: Props) {
  const { language = "sql", version, readOnly } = props;
  const { theme } = useTheme();
  const current = useRef(props);
  useEffect(() => { current.current = props; });
  const editor = useRef<Parameters<OnMount>[0] | null>(null);
  const disposables = useRef<{ dispose(): void }[]>([]);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => () => disposables.current.forEach((item) => item.dispose()), []);
  // The model owns the text while someone types. Feeding every keystroke back in would drop fast ones.
  useEffect(() => { const instance = editor.current; if (instance && instance.getValue() !== current.current.value) instance.setValue(current.current.value); }, [version]);
  useEffect(() => {
    if (!expanded) return;
    const key = (event: KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented) setExpanded(false); };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [expanded]);

  const mount: OnMount = (instance, monaco) => {
    disposables.current.forEach((item) => item.dispose());
    editor.current = instance;
    void document.fonts?.ready.then(() => monaco.editor.remeasureFonts());
    if (instance.getValue() !== current.current.value) instance.setValue(current.current.value);
    disposables.current = [
      instance.addAction({ id: "arena-run", label: "Arena: Run public examples", keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter], run: () => current.current.onRun() }),
      monaco.languages.registerCompletionItemProvider("sql", {
        provideCompletionItems(model: MonacoEditor.ITextModel, position: Position) {
          if (model !== instance.getModel()) return { suggestions: [] };
          const word = model.getWordUntilPosition(position);
          const range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: word.startColumn, endColumn: word.endColumn };
          return { suggestions: current.current.tables.flatMap((source) => [
            { label: source.table, insertText: source.table, kind: monaco.languages.CompletionItemKind.Struct, range, sortText: "0" + source.table },
            ...source.columns.map((column) => ({ label: { label: column.name, description: source.table }, insertText: column.name, kind: monaco.languages.CompletionItemKind.Field, detail: column.type, documentation: column.description, range, sortText: "1" + column.name })),
          ]) };
        },
      }),
    ];
  };
  const trigger = (command: string) => { editor.current?.focus(); editor.current?.trigger("arena", command, null); };
  const items: MenuEntry[] = [
    { label: "Run public examples", icon: Play, disabled: readOnly, onSelect: () => props.onRun() },
    { label: "Find in solution", icon: Search, onSelect: () => { editor.current?.focus(); void editor.current?.getAction("actions.find")?.run(); } },
    ...(language === "sql" ? [{ label: "Suggest tables and columns", icon: ListTree, disabled: readOnly, onSelect: () => trigger("editor.action.triggerSuggest") }] : []),
    ...(props.onReset ? [{ kind: "separator" as const }, { label: "Reset to starter", icon: RotateCcw, danger: true, disabled: readOnly, onSelect: props.onReset }] : []),
  ];

  return <div className={s.editor} data-expanded={expanded || undefined}>
    <div className={s.editorBar}>
      <span className="mono">{language === "json" ? "solution.json" : "solution.sql"}</span>
      <span className={s.saveState} role="status">{props.status}</span>
      <span className="toolbar">
        <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="Undo" title="Undo" disabled={readOnly} onClick={() => trigger("undo")}><Undo2 size={14} aria-hidden /></button>
        <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label="Redo" title="Redo" disabled={readOnly} onClick={() => trigger("redo")}><Redo2 size={14} aria-hidden /></button>
        <Menu label="Editor commands" className="btn btn-icon btn-sm btn-ghost" trigger={<MoreHorizontal size={15} aria-hidden />} items={items} />
        <button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={expanded ? "Exit full screen" : "Full screen"} title={expanded ? "Exit full screen" : "Full screen"} aria-pressed={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={14} aria-hidden /> : <Maximize2 size={14} aria-hidden />}</button>
      </span>
    </div>
    <div className={s.monaco}><MonacoSql height="100%" language={language === "json" ? "javascript" : "sql"} defaultValue={props.value} theme={theme === "dark" ? "pylake-dark" : "pylake-light"} onMount={mount} loading={null}
      onChange={(value) => { if ((value ?? "") !== current.current.value) props.onChange(value ?? ""); }}
      options={{ readOnly, ariaLabel: language === "json" ? "JSON solution" : "SQL solution", automaticLayout: true, minimap: { enabled: false }, fontSize: 14, fontFamily: "var(--font-code)", tabSize: 2, scrollBeyondLastLine: false, wordWrap: "on", padding: { top: 14, bottom: 14 }, lineNumbersMinChars: 3, fixedOverflowWidgets: true, acceptSuggestionOnEnter: "smart", renderLineHighlightOnlyWhenFocus: true, overviewRulerLanes: 0 }} /></div>
  </div>;
}
