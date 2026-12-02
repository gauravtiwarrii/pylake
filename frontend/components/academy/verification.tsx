"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { root } from "./types";
type RecordData = {
  curriculum_version: number;
  recipient: string;
  course: string;
  issued_at: string;
  status: string;
  id: string;
};
export function Verification({ id }: { id: string }) {
  const [record, setRecord] = useState<RecordData>();
  const [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    void api<RecordData>(root + "/verify/" + encodeURIComponent(id), {
      cache: "no-store",
    }).then((r) => {
      if (live) {
        setRecord(r.data);
        setError(r.error ?? "");
      }
    });
    return () => {
      live = false;
    };
  }, [id]);
  return (
    <section className="learn-panel">
      <span className="learn-kicker">Issuer record · PyLake Academy</span>
      <h1>Certificate verification</h1>
      {error ? (
        <p role="alert">{error}</p>
      ) : record ? (
        <>
          <h2>{record.status}</h2>
          <p>
            <strong>{record.recipient}</strong> completed {record.course}.
          </p>
          <p>
            Issued {new Date(record.issued_at).toLocaleDateString()} ·
            Curriculum v{record.curriculum_version}
            <br />
            Credential ID · {record.id}
          </p>
        </>
      ) : (
        <p role="status">Checking credential…</p>
      )}
    </section>
  );
}
