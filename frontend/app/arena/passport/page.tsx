"use client";

import { useEffect, useState } from "react";
import { Copy, ExternalLink, Link2 } from "lucide-react";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useConfirm } from "@/components/ui/confirm";
import { Badge, ErrorState, Notice, SkeletonRows, Spinner } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/page-header";
import { copyText } from "@/components/ui/toast";
import { PassportRecord, type PassportData } from "./record";
import s from "../arena.module.css";

type Share = { id: string; display_name: string; created_at: string; expires_at: string; revoked_at: string | null; active: boolean };

export default function EngineeringPassportPage() {
  const { confirm, dialog } = useConfirm();
  const [passport, setPassport] = useState<PassportData | null>(null);
  const [shares, setShares] = useState<Share[]>([]);
  const [name, setName] = useState("");
  const [days, setDays] = useState(30);
  const [consent, setConsent] = useState(false);
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState("");
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      const [profile, existing] = await Promise.all([api<PassportData>("/api/v1/arena/passport"), api<{ shares: Share[] }>("/api/v1/arena/passport/shares")]);
      if (!active) return;
      setPassport(profile.data ?? null);
      setShares(existing.data?.shares ?? []);
      setLoadError(profile.error ?? "");
      setError(profile.error ? "" : existing.error ?? "");
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [retry]);

  async function createShare(event: React.FormEvent) {
    event.preventDefault();
    if (!consent || !name.trim() || busy) return;
    setBusy("create"); setError(""); setLink("");
    const result = await api<Share & { token: string }>("/api/v1/arena/passport/shares", { method: "POST", body: JSON.stringify({ consent: true, display_name: name.trim(), expires_in_days: days }) });
    if (result.data) {
      setLink(`${window.location.origin}/arena/passport/public/${result.data.token}`);
      setConsent(false);
      const listing = await api<{ shares: Share[] }>("/api/v1/arena/passport/shares");
      if (listing.data) setShares(listing.data.shares); else setError(listing.error ?? "The link was created, but the list did not refresh.");
    } else setError(result.error ?? "The link was not created.");
    setBusy("");
  }
  async function revokeShare(share: Share) {
    if (!await confirm({ title: "Revoke this link?", body: `The Passport shared as ${share.display_name} stops working for everyone who has the link. This cannot be undone.`, confirmLabel: "Revoke", danger: true })) return;
    setBusy(share.id); setError("");
    const result = await api<Share>(`/api/v1/arena/passport/shares/${share.id}/revoke`, { method: "POST" });
    if (result.data) { const revoked = result.data; setShares((all) => all.map((item) => item.id === share.id ? revoked : item)); setLink(""); }
    else setError(result.error ?? "The link was not revoked.");
    setBusy("");
  }

  return <main className="page">
    <PageHeader title="Engineering Passport" description="A record of the missions you have passed, which you can share for a limited time." />
    {loadError ? <ErrorState title="Your Passport did not load" message={loadError} onRetry={() => { setLoadError(""); setRetry(retry + 1); }} /> : !passport ? <SkeletonRows rows={6} label="Loading your Passport" /> : <div className={s.sideBySide}>
      <PassportRecord passport={passport} />
      <div className={s.stack}>
        {error && <Notice tone="danger">{error}</Notice>}
        <section className="card" aria-labelledby="share-title"><div className="card-head"><h2 id="share-title">Share it</h2></div>
          <form className={s.form} onSubmit={createShare}>
            <p className="muted">Anyone with the link sees the name below and your verified work. Your code, email and account stay private.</p>
            <label className="field"><span>Public display name</span><input className="input" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label className="field"><span>Link duration</span><select className="input" value={days} onChange={(event) => setDays(Number(event.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option><option value={90}>90 days</option></select></label>
            <label className="check"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />I agree to make this Passport public through a time-limited link.</label>
            <button type="submit" className="btn btn-primary" disabled={!consent || !name.trim() || !!busy}>{busy === "create" ? <Spinner /> : <Link2 size={15} aria-hidden />}Create public link</button>
            {link && <div role="status" className={s.created}><strong>Link created</strong><p>Copy it now. For your safety it is not shown again.</p><a className="link" href={link} target="_blank" rel="noreferrer">{link}<ExternalLink size={12} aria-hidden /></a><button type="button" className="btn btn-sm" onClick={() => void copyText(link, "Link copied")}><Copy size={13} aria-hidden />Copy link</button></div>}
          </form></section>
        {shares.length > 0 && <section className="card" aria-labelledby="links-title"><div className="card-head"><h2 id="links-title">Your links</h2></div>
          <ul className="list">{shares.map((item) => <li key={item.id} className="row"><span className={s.grow}><strong>{item.display_name}</strong><small>{item.active ? "Expires" : item.revoked_at ? "Revoked" : "Expired"} {formatDate(item.active || !item.revoked_at ? item.expires_at : item.revoked_at)}</small></span>
            {item.active ? <button type="button" className="btn btn-sm btn-danger" disabled={!!busy} onClick={() => void revokeShare(item)}>{busy === item.id && <Spinner size={12} />}Revoke link</button> : <Badge>{item.revoked_at ? "Off" : "Ended"}</Badge>}</li>)}</ul></section>}
      </div>
    </div>}
    {dialog}
  </main>;
}
