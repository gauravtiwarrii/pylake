"use client";

import Editor, { loader, type EditorProps } from "@monaco-editor/react";
import * as monaco from "monaco-editor/editor/editor.api";
import "monaco-editor/languages/definitions/sql/register";
import "monaco-editor/editor/contrib/find/browser/findController";
import "monaco-editor/editor/contrib/bracketMatching/browser/bracketMatching";
import "monaco-editor/editor/contrib/suggest/browser/suggestController";

loader.config({ monaco: monaco as typeof import("monaco-editor") });

export default function MonacoSql(props: EditorProps) {
  return <Editor {...props} />;
}
