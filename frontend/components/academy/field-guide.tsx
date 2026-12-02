"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import screens from "./ingestion-screens.json";

type Shot = (typeof screens)[number];

function AnnotatedImage({ shot }: { shot: Shot }) {
  return <div className="field-image">
    <Image src={shot.src} alt={shot.alt} width={shot.width} height={shot.height} unoptimized />
    <svg viewBox={`0 0 ${shot.width} ${shot.height}`} aria-hidden="true">
      {shot.marks.map((m, i) => <g key={m.label}>
        <rect x={m.x - 4} y={m.y - 4} width={m.width + 8} height={m.height + 8} rx="6" fill="none" stroke="#a93416" strokeWidth="4" />
        <path d={`M ${m.x - 30} ${m.y - 25} l 20 18 -10 -1 8 -9`} fill="#a93416" stroke="#a93416" strokeWidth="4" />
        <circle cx={m.x - 33} cy={m.y - 28} r="21" fill="#872c15" stroke="white" strokeWidth="3" />
        <text x={m.x - 33} y={m.y - 20} textAnchor="middle" fill="white" fontSize="23" fontWeight="700">{i + 1}</text>
      </g>)}
    </svg>
  </div>;
}

export function FieldGuide({ course, lesson }: { course: string; lesson: string }) {
  const list = screens.filter(s => s.course === course && s.lesson === lesson);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const shot = list[index];
  if (!shot) return null;
  const caption = <ol className="field-key">{shot.marks.map(m => <li key={m.label}>{m.label}</li>)}</ol>;
  return <section className="field-guide" aria-label="PyLake screenshot walkthrough">
    <div className="field-toolbar"><span className="learn-kicker">Workspace walkthrough</span>
      <span>{index + 1} / {list.length}</span></div>
    <h3>{shot.title}</h3>
    <figure>
      <button ref={opener} className="field-preview" aria-label={"Enlarge " + shot.title}
        onClick={() => { setZoom(false); dialog.current?.showModal(); }}>
        <AnnotatedImage shot={shot} />
      </button>
      <figcaption>{caption}</figcaption>
    </figure>
    <div className="learn-actions">
      <button className="secondary" disabled={index === 0} onClick={() => setIndex(index - 1)}>Previous image</button>
      <button className="secondary" disabled={index + 1 === list.length} onClick={() => setIndex(index + 1)}>Next image</button>
    </div>
    <dialog ref={dialog} className="field-dialog" aria-label={shot.title} onClose={() => opener.current?.focus()}>
      <div className="field-toolbar"><strong>{shot.title}</strong><div className="learn-actions">
        <button className="secondary" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? "Fit image" : "Zoom in"}</button>
        <button onClick={() => dialog.current?.close()}>Close viewer</button>
      </div></div>
      <div className="field-scroll" tabIndex={0} aria-label="Screenshot detail">
        <div style={zoom ? { width: shot.width } : undefined}><AnnotatedImage shot={shot} /></div>
      </div>
      {caption}
    </dialog>
  </section>;
}

export function CompletenessDiagram() {
  const [retry, setRetry] = useState(false);
  const [zero, setZero] = useState(false);
  const west = ["1", "NULL", ...(retry ? ["NULL"] : []), ...(zero ? ["0"] : [])];
  return <figure className="field-guide">
    <span className="learn-kicker">Delivery grain</span><h3>What changes the missing count?</h3>
    <p>Change the West delivery and trace which rows each count includes.</p>
    <label className="choice"><input type="checkbox" checked={retry} onChange={e => setRetry(e.target.checked)} />Replay the incomplete order</label>
    <label className="choice"><input type="checkbox" checked={zero} onChange={e => setZero(e.target.checked)} />Receive a measured zero</label>
    <div className="receipt-flow" aria-live="polite">
      <div><small>West quantities</small><strong>{west.join(" · ")}</strong></div>
      <div><small>Delivered − measured</small><strong>{west.length} − {west.length - 1 - Number(retry)}</strong></div>
      <div><small>Missing quantities</small><strong>{1 + Number(retry)}</strong></div>
    </div>
    <figcaption>East retains all three measured deliveries in every scenario.</figcaption>
  </figure>;
}
