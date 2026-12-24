"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { EmptyState, SkeletonRows } from "@/components/ui/feedback";
import { Link2Off } from "lucide-react";
import { PassportRecord, type PassportData } from "../../record";
import s from "../../../arena.module.css";

export default function PublicPassportPage() {
  const { token } = useParams<{ token: string }>();
  const [passport, setPassport] = useState<PassportData & { expires_at: string } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      const result = await api<PassportData & { expires_at: string }>(`/api/v1/arena/passport/public/${encodeURIComponent(token)}`);
      if (!active) return;
      setPassport(result.data ?? null);
      setError(result.error ?? "");
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [token]);
  return <main className={`page ${s.narrow}`}>
    <h1 className="page-title">Engineering Passport</h1>
    <p className="page-desc">Data engineering missions this person has passed on PyLake. Each one is checked automatically against protected test cases.</p>
    <div className={s.shared}>
      {error ? <div role="alert"><EmptyState icon={Link2Off} title="This Passport is not available" action={<Link href="/" className="btn">About PyLake</Link>}>{error} The link may have expired, or its owner may have revoked it.</EmptyState></div>
        : !passport ? <SkeletonRows rows={5} label="Loading the shared Passport" /> : <PassportRecord passport={passport} aside={<span className="muted">Shared until {formatDate(passport.expires_at)}</span>} />}
    </div>
  </main>;
}
