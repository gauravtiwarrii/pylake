"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/feedback";
import { useConfirm } from "@/components/ui/confirm";
import type { TrustRule, TrustSnapshot } from "./types";

export function validateRuleConfig(ruleType: string, text: string): string | null {
  let value: unknown;
  try { value = JSON.parse(text); } catch { return "Enter valid JSON."; }
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Configuration must be a JSON object.";
  const config = value as Record<string, unknown>;
  if (ruleType === "RANGE" && (typeof config.min !== "number" || typeof config.max !== "number" || config.min > config.max)) return "Range needs numeric min and max, with min no greater than max.";
  if (ruleType === "REGEX") {
    if (typeof config.pattern !== "string" || config.pattern.length > 500) return "Regex pattern is required and limited to 500 characters.";
    try { new RegExp(config.pattern); } catch { return "Regex pattern is invalid."; }
  }
  if (ruleType === "ALLOWED_VALUES" && (!Array.isArray(config.values) || config.values.length === 0 || config.values.length > 500)) return "Provide between 1 and 500 allowed values.";
  if (ruleType === "MIN_ROW_COUNT" && (!Number.isInteger(config.min) || Number(config.min) < 0)) return "Minimum row count must be a non-negative integer.";
  return null;
}

const RULE_TYPES: { value: TrustRule["rule_type"]; label: string; example: string; hint: string }[] = [
  { value: "NOT_NULL", label: "Never empty", example: "{}", hint: "No options needed." },
  { value: "UNIQUE", label: "Unique values", example: "{}", hint: "No options needed." },
  { value: "RANGE", label: "Within a range", example: '{\n  "min": 0,\n  "max": 100\n}', hint: "Set numeric min and max." },
  { value: "REGEX", label: "Matches a pattern", example: '{\n  "pattern": "^[A-Z]{2}$"\n}', hint: "Set a regular expression, up to 500 characters." },
  { value: "ALLOWED_VALUES", label: "One of a list", example: '{\n  "values": ["new", "paid"]\n}', hint: "List 1 to 500 allowed values." },
  { value: "MIN_ROW_COUNT", label: "Minimum rows", example: '{\n  "min": 1\n}', hint: "Set the smallest acceptable row count." },
];
const ruleLabel = (type: string) => RULE_TYPES.find((rule) => rule.value === type)?.label ?? type;
type Draft = { column_name: string | null; rule_type: string; config_json: Record<string, unknown>; severity: string; enabled: boolean };

export function TrustRuleEditor({ rules, canEdit, onSave, onToggle, onDelete, freshness, onFreshness, results = [] }: {
  rules: TrustRule[]; canEdit: boolean; onSave: (rule: Draft, id?: string) => Promise<void>;
  onToggle: (rule: TrustRule) => Promise<void>; onDelete: (rule: TrustRule) => Promise<void>; freshness: number | null; onFreshness: (hours: number) => Promise<void>;
  results?: TrustSnapshot["rule_results"];
}) {
  const [type, setType] = useState<string>(RULE_TYPES[0].value);
  const [column, setColumn] = useState("");
  const [json, setJson] = useState("{}");
  const [severity, setSeverity] = useState("MEDIUM");
  const [error, setError] = useState("");
  const [editingId, setEditingId] = useState<string | undefined>();
  const { confirm, dialog } = useConfirm();
  const chosen = RULE_TYPES.find((rule) => rule.value === type);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const problem = validateRuleConfig(type, json);
    if (problem) { setError(problem); return; }
    setError("");
    await onSave({ column_name: column.trim() || null, rule_type: type, config_json: JSON.parse(json), severity, enabled: true }, editingId);
    setEditingId(undefined);
  }
  function edit(rule: TrustRule) {
    setEditingId(rule.id); setType(rule.rule_type); setColumn(rule.column_name ?? "");
    setJson(JSON.stringify(rule.config_json, null, 2)); setSeverity(rule.severity); setError("");
  }
  async function remove(rule: TrustRule) {
    if (await confirm({ title: "Delete this rule?", body: `“${ruleLabel(rule.rule_type)}”${rule.column_name ? ` on ${rule.column_name}` : ""} will no longer be checked. Past results are kept.`, confirmLabel: "Delete rule", danger: true })) await onDelete(rule);
  }

  return <section className="card" aria-label="Quality rules">
    <div className="card-head"><h3>Quality rules</h3><span className="section-note">{rules.length ? `${rules.filter((rule) => rule.enabled).length} of ${rules.length} enabled` : ""}</span></div>
    {rules.length ? <ul className="list">{rules.map((rule) => {
      const result = results.find((item) => item.rule_id === rule.id);
      return <li key={rule.id} className="row" style={{ flexWrap: "wrap" }}>
        <span style={{ flex: "1 1 180px" }}>{ruleLabel(rule.rule_type)}{rule.column_name && <> on <code className="mono">{rule.column_name}</code></>}<span className="muted"> · {rule.severity.toLowerCase()} severity</span></span>
        {!rule.enabled ? <Badge>Disabled</Badge> : result ? <Badge tone={result.passed === result.checked ? "success" : "danger"}>{result.passed.toLocaleString()} of {result.checked.toLocaleString()} passed</Badge> : <Badge>Not measured</Badge>}
        {canEdit && <span className="toolbar" style={{ gap: 2 }}><button type="button" className="btn btn-ghost btn-sm" onClick={() => edit(rule)}>Edit</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void onToggle(rule)}>{rule.enabled ? "Disable" : "Enable"}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(rule)}>Delete</button></span>}
      </li>;
    })}</ul> : <p className="card-pad muted">No quality rules yet.</p>}
    {canEdit && <form onSubmit={submit} className="card-pad" style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", borderTop: "1px solid var(--border)" }}>
      <label className="field"><span>Check</span><select aria-label="Rule type" className="input" value={type} onChange={(event) => { setType(event.target.value); setJson(RULE_TYPES.find((rule) => rule.value === event.target.value)?.example ?? "{}"); setError(""); }}>{RULE_TYPES.map((rule) => <option key={rule.value} value={rule.value}>{rule.label}</option>)}</select></label>
      <label className="field"><span>Column <span className="field-hint">optional</span></span><input aria-label="Rule column" className="input mono" value={column} onChange={(event) => setColumn(event.target.value)} /></label>
      <label className="field"><span>Severity</span><select aria-label="Rule severity" className="input" value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="LOW">Low</option><option value="MEDIUM">Medium</option><option value="HIGH">High</option></select></label>
      <label className="field" style={{ gridColumn: "1 / -1" }}><span>Options (JSON)</span><textarea aria-label="Rule configuration JSON" className="input mono" value={json} aria-invalid={!!error} onChange={(event) => setJson(event.target.value)} rows={3} /><span className="field-hint">{chosen?.hint}</span></label>
      {error && <p role="alert" style={{ gridColumn: "1 / -1", color: "var(--danger)", fontSize: "0.8125rem" }}>{error}</p>}
      <div className="toolbar" style={{ gridColumn: "1 / -1" }}><button type="submit" className="btn btn-primary">{editingId ? "Save rule" : "Add rule"}</button>{editingId && <button type="button" className="btn" onClick={() => setEditingId(undefined)}>Cancel edit</button>}</div>
    </form>}
    {canEdit && <form className="card-pad toolbar" style={{ alignItems: "flex-end", borderTop: "1px solid var(--border)" }} onSubmit={(event) => { event.preventDefault(); const hours = Number(new FormData(event.currentTarget).get("freshness")); if (hours >= 1 && hours <= 8760) void onFreshness(hours); }}>
      <label className="field"><span>Freshness target (hours)</span><input name="freshness" type="number" min="1" max="8760" required defaultValue={freshness ?? ""} className="input" style={{ width: 170 }} /></label><button type="submit" className="btn">Save target</button></form>}
    {dialog}
  </section>;
}
