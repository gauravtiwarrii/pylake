"use client";

import Editor, { loader, type EditorProps } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/sql/register";
import "monaco-editor/languages/definitions/javascript/register";
import "monaco-editor/editor/contrib/find/browser/findController";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching";
import "monaco-editor/editor/contrib/suggest/browser/suggestController";
import { quoteIdentifier, type SqlTable } from "./types";

loader.config({ monaco: monaco as typeof import("monaco-editor") });

// Monaco paints to its own layer, so the syntax colors are the token values rather than CSS variables.
monaco.editor.defineTheme("pylake-dark", {
  base: "vs-dark", inherit: true,
  rules: [
    { token: "", foreground: "d5deea" }, { token: "keyword", foreground: "7ab0ff" }, { token: "operator", foreground: "94a3b8" }, { token: "operator.sql", foreground: "94a3b8" }, { token: "delimiter", foreground: "94a3b8" },
    { token: "string", foreground: "7fdcb4" }, { token: "string.sql", foreground: "7fdcb4" }, { token: "number", foreground: "f0c674" }, { token: "number.sql", foreground: "f0c674" }, { token: "comment", foreground: "74849c", fontStyle: "italic" }, { token: "comment.sql", foreground: "74849c", fontStyle: "italic" }, { token: "predefined", foreground: "c4a7ff" }, { token: "predefined.sql", foreground: "c4a7ff" },
  ],
  colors: {
    "editor.background": "#0b1019", "editor.foreground": "#d5deea", "editorLineNumber.foreground": "#4b5a72", "editorLineNumber.activeForeground": "#a9b7ca",
    "editor.lineHighlightBackground": "#111a27", "editor.lineHighlightBorder": "#00000000", "editor.selectionBackground": "#264a80", "editorCursor.foreground": "#22d3ee",
    "editorWidget.background": "#101722", "editorWidget.border": "#27344a", "editorSuggestWidget.background": "#101722", "editorSuggestWidget.border": "#27344a", "editorSuggestWidget.selectedBackground": "#1b2a42",
    "editorGutter.background": "#0b1019", "scrollbarSlider.background": "#27344a99",
  },
});
monaco.editor.defineTheme("pylake-light", {
  base: "vs", inherit: true,
  rules: [
    { token: "", foreground: "0f172a" }, { token: "keyword", foreground: "1d4ed8" }, { token: "operator", foreground: "475569" }, { token: "operator.sql", foreground: "475569" }, { token: "delimiter", foreground: "475569" },
    { token: "string", foreground: "046c4e" }, { token: "string.sql", foreground: "046c4e" }, { token: "number", foreground: "8a4b08" }, { token: "number.sql", foreground: "8a4b08" }, { token: "comment", foreground: "64748b", fontStyle: "italic" }, { token: "comment.sql", foreground: "64748b", fontStyle: "italic" }, { token: "predefined", foreground: "6d28d9" }, { token: "predefined.sql", foreground: "6d28d9" },
  ],
  colors: {
    "editor.background": "#ffffff", "editorLineNumber.foreground": "#94a3b8", "editorLineNumber.activeForeground": "#334155", "editor.lineHighlightBackground": "#f3f7fc", "editor.lineHighlightBorder": "#00000000",
    "editorCursor.foreground": "#2563eb", "editor.selectionBackground": "#bfd7ff",
    "editorSuggestWidget.background": "#ffffff", "editorSuggestWidget.border": "#cbd5e1", "editorSuggestWidget.selectedBackground": "#dbe8fe", "editorSuggestWidget.selectedForeground": "#0f172a", "editorSuggestWidget.highlightForeground": "#1d4ed8", "editorSuggestWidget.focusHighlightForeground": "#1d4ed8",
  },
});

const keywords = "SELECT FROM WHERE GROUP BY ORDER BY HAVING LIMIT OFFSET JOIN LEFT JOIN INNER JOIN FULL JOIN CROSS JOIN ON USING UNION ALL DISTINCT CASE WHEN THEN ELSE END AS AND OR NOT IN IS NULL BETWEEN LIKE ILIKE WITH OVER PARTITION BY QUALIFY ASC DESC EXCEPT INTERSECT".match(/(?:GROUP|ORDER|PARTITION) BY|(?:LEFT|INNER|FULL|CROSS) JOIN|\S+/g)!;
const functions = ["COUNT", "SUM", "AVG", "MIN", "MAX", "ROUND", "COALESCE", "NULLIF", "CAST", "DATE_TRUNC", "DATE_DIFF", "EXTRACT", "ROW_NUMBER", "RANK", "DENSE_RANK", "LAG", "LEAD", "LOWER", "UPPER", "TRIM", "LENGTH", "SUBSTRING", "STRING_AGG", "LIST", "MEDIAN", "STDDEV", "ABS"];
const plain = (name: string) => /^[a-z_][a-z0-9_]*$/i.test(name) ? name : quoteIdentifier(name);

let tables: SqlTable[] = [];
/** The workspace tables that the editor offers while typing. */
export const setSqlTables = (next: SqlTable[]) => { tables = next; };

monaco.languages.registerCompletionItemProvider("sql", {
  triggerCharacters: ["."],
  provideCompletionItems(model, position) {
    const word = model.getWordUntilPosition(position);
    const range = new monaco.Range(position.lineNumber, word.startColumn, position.lineNumber, word.endColumn);
    const text = model.getValue();
    const kinds = monaco.languages.CompletionItemKind;
    const columnsOf = (table: SqlTable, rank: string) => table.columns.map((column) => ({ label: { label: column.name, description: table.name }, detail: column.type ?? column.data_type, kind: kinds.Field, insertText: plain(column.name), range, sortText: rank + column.name }));
    const owner = model.getLineContent(position.lineNumber).slice(0, word.startColumn - 1).match(/"?([\w$]+)"?\.$/)?.[1];
    if (owner) {
      // `orders o` or `orders AS o`: resolve the alias back to its table.
      const source = text.match(new RegExp(`"?([\\w$]+)"?\\s+(?:as\\s+)?${owner.replaceAll("$", "\\$")}\\b`, "i"))?.[1];
      const table = tables.find((item) => item.name === owner) ?? tables.find((item) => item.name === source);
      return { suggestions: table ? columnsOf(table, "0") : [] };
    }
    const used = tables.filter((table) => new RegExp(`\\b${table.name.replaceAll(/[^\w]/g, "\\$&")}\\b`, "i").test(text));
    return { suggestions: [
      ...used.flatMap((table) => columnsOf(table, "1")),
      ...tables.map((table) => ({ label: table.name, detail: `${table.layer[0]}${table.layer.slice(1).toLowerCase()} table`, kind: kinds.Struct, insertText: plain(table.name), range, sortText: "2" + table.name })),
      ...keywords.map((label) => ({ label, kind: kinds.Keyword, insertText: label, range, sortText: "3" + label })),
      ...functions.map((label) => ({ label, detail: "Function", kind: kinds.Function, insertText: `${label}($0)`, insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, range, sortText: "4" + label })),
    ] };
  },
});

export default function MonacoSql(props: EditorProps) {
  return <Editor {...props} />;
}
