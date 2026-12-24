"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { StudioDialog } from "@/components/studio-dialog";
import { Notice } from "@/components/ui/feedback";
import { toast } from "@/components/ui/toast";
import { useConfirm } from "@/components/ui/confirm";
import { describeCron, toCron, wallClock, weekdays, type Frequency, type ScheduleDraft } from "./cron";

type Schedule = { id: string; cron_expression: string; timezone: string; enabled: boolean; next_run_at: string | null; last_run_at: string | null };

export function SchedulePanel({ workspaceId, pipelineId, canEdit }: { workspaceId: string; pipelineId: string; canEdit: boolean }) {
  const [schedules, setSchedules] = useState<Schedule[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const { confirm, dialog } = useConfirm();
  const base = `/api/v1/workspaces/${workspaceId}/pipelines`;
  const load = useCallback(async () => {
    const result = await api<Schedule[]>(`${base}/${pipelineId}/schedules`);
    setError(result.error ?? "");
    setSchedules(Array.isArray(result.data) ? result.data : []);
  }, [base, pipelineId]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  async function change(schedule: Schedule, enabled: boolean) {
    const result = await api(`${base}/schedules/${schedule.id}`, { method: "PATCH", body: JSON.stringify({ enabled }) });
    if (result.error) toast(result.error, "danger"); else await load();
  }
  async function remove(schedule: Schedule) {
    if (!await confirm({ title: "Delete this schedule?", body: `${describeCron(schedule.cron_expression)}. The pipeline stays, and you can still run it yourself.`, confirmLabel: "Delete schedule", danger: true })) return;
    const result = await api(`${base}/schedules/${schedule.id}`, { method: "DELETE" });
    if (result.error) toast(result.error, "danger"); else await load();
  }
  return <section aria-label="Schedules" className="card-pad" style={{ display: "grid", gap: 10 }}>
    <div className="toolbar" style={{ justifyContent: "space-between" }}><h3 className="section-title">Schedule</h3>{canEdit && <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}><Plus size={13} aria-hidden />Add</button>}</div>
    {error && <Notice tone="danger">{error}</Notice>}
    {schedules?.length === 0 && !error && <p className="muted" style={{ fontSize: "0.8125rem" }}>Runs only when you start it.</p>}
    {schedules?.map((schedule) => <div key={schedule.id} className="toolbar" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
      <CalendarClock size={15} aria-hidden style={{ flex: "none", marginTop: 3, color: "var(--muted)" }} />
      <span style={{ flex: 1, minWidth: 0, fontSize: "0.8125rem" }}><strong style={{ fontWeight: 500 }}>{describeCron(schedule.cron_expression)}</strong><small className="muted" style={{ display: "block" }}>{schedule.enabled ? `Next: ${wallClock(schedule.next_run_at)}` : "Paused"} ({schedule.timezone})</small></span>
      {canEdit && <><button type="button" className="btn btn-sm btn-ghost" onClick={() => void change(schedule, !schedule.enabled)}>{schedule.enabled ? "Pause" : "Resume"}</button><button type="button" className="btn btn-icon btn-sm btn-ghost" aria-label={`Delete schedule: ${describeCron(schedule.cron_expression)}`} onClick={() => void remove(schedule)}><Trash2 size={13} aria-hidden /></button></>}
    </div>)}
    {adding && <ScheduleDialog path={`${base}/${pipelineId}/schedules`} close={() => setAdding(false)} saved={() => { setAdding(false); toast("Schedule added"); void load(); }} />}
    {dialog}
  </section>;
}

function ScheduleDialog({ path, close, saved }: { path: string; close: () => void; saved: () => void }) {
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const zones = useMemo(() => [...new Set(["UTC", local, ...(Intl.supportedValuesOf?.("timeZone") ?? [])])], [local]);
  const [draft, setDraft] = useState<ScheduleDraft>({ frequency: "daily", time: "06:00", day: 1, cron: "0 6 * * *" });
  const [zone, setZone] = useState(local);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (change: Partial<ScheduleDraft>) => { setError(""); setDraft((old) => ({ ...old, ...change })); };
  async function save() {
    setBusy(true);
    const result = await api(path, { method: "POST", body: JSON.stringify({ cron_expression: toCron(draft), timezone: zone, enabled: true }) });
    setBusy(false);
    if (result.error) setError(result.error); else saved();
  }
  return <StudioDialog titleId="schedule-title" onClose={close} busy={busy} width={440}><form onSubmit={(event) => { event.preventDefault(); void save(); }}>
    <div className="dialog-head"><h2 id="schedule-title">Add a schedule</h2></div>
    <div className="dialog-body">
      <label className="field"><span>Repeat</span><select className="input" value={draft.frequency} onChange={(event) => set({ frequency: event.target.value as Frequency, day: 1 })}><option value="hourly">Every hour</option><option value="daily">Every day</option><option value="weekdays">Every weekday</option><option value="weekly">Every week</option><option value="monthly">Every month</option><option value="custom">Custom cron expression</option></select></label>
      {draft.frequency === "weekly" && <label className="field"><span>On</span><select className="input" value={draft.day} onChange={(event) => set({ day: Number(event.target.value) })}>{weekdays.map((day, index) => <option key={day} value={index}>{day}</option>)}</select></label>}
      {draft.frequency === "monthly" && <label className="field"><span>Day of the month</span><input className="input" type="number" min={1} max={28} required value={draft.day} onChange={(event) => set({ day: Number(event.target.value) })} /></label>}
      {draft.frequency === "custom" ? <label className="field"><span>Cron expression</span><input className="input mono" required minLength={9} value={draft.cron} onChange={(event) => set({ cron: event.target.value })} /><span className="field-hint">Minute, hour, day, month, weekday.</span></label>
        : draft.frequency === "hourly" ? <label className="field"><span>Minutes past the hour</span><input className="input" type="number" min={0} max={59} required value={Number(draft.time.split(":")[1])} onChange={(event) => set({ time: `06:${String(Math.min(59, Math.max(0, Number(event.target.value)))).padStart(2, "0")}` })} /></label>
        : <label className="field"><span>Time</span><input className="input" type="time" required value={draft.time} onChange={(event) => { if (event.target.value) set({ time: event.target.value }); }} /></label>}
      <label className="field"><span>Time zone</span><select className="input" value={zone} onChange={(event) => setZone(event.target.value)}>{zones.map((name) => <option key={name}>{name}</option>)}</select></label>
      <p className="muted" style={{ fontSize: "0.8125rem" }}>{describeCron(toCron(draft))}, {zone}</p>
      {error && <Notice tone="danger">{error}</Notice>}
    </div>
    <div className="dialog-foot"><button type="button" className="btn" disabled={busy} onClick={close}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? "Adding…" : "Add schedule"}</button></div>
  </form></StudioDialog>;
}
