"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import screens from "./ingestion-screens.json";
import s from "./academy.module.css";

type Shot = (typeof screens)[number];

function AnnotatedImage({ shot }: { shot: Shot }) {
  return <div className={s.shot}>
    {(["dark", "light"] as const).map((theme) => <Image key={theme} data-shot={theme} src={shot.src.replace("{theme}", theme)} alt={shot.alt} width={shot.width} height={shot.height} unoptimized />)}
    <svg viewBox={`0 0 ${shot.width} ${shot.height}`} aria-hidden="true">
      {shot.marks.map((mark, index) => <g key={mark.label}>
        <rect x={mark.x - 5} y={mark.y - 5} width={mark.width + 10} height={mark.height + 10} rx="9" />
        <circle cx={mark.x - 5} cy={mark.y - 5} r="17" /><text x={mark.x - 5} y={mark.y + 2} textAnchor="middle">{index + 1}</text>
      </g>)}
    </svg>
  </div>;
}

export function FieldGuide({ course, lesson }: { course: string; lesson: string }) {
  const list = screens.filter((item) => item.course === course && item.lesson === lesson);
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const shot = list[index];
  if (!shot) return null;
  const caption = <ol>{shot.marks.map((mark) => <li key={mark.label}>{mark.label}</li>)}</ol>;
  return <section className={s.guide} aria-label="PyLake screenshot walkthrough">
    <header><h2>{shot.title}</h2>{list.length > 1 && <span className="toolbar"><span className="muted">{index + 1} of {list.length}</span>
      <button type="button" className="btn btn-icon btn-sm" aria-label="Previous image" disabled={index === 0} onClick={() => setIndex(index - 1)}><ChevronLeft size={14} aria-hidden /></button>
      <button type="button" className="btn btn-icon btn-sm" aria-label="Next image" disabled={index + 1 === list.length} onClick={() => setIndex(index + 1)}><ChevronRight size={14} aria-hidden /></button></span>}</header>
    <figure>
      <button type="button" ref={opener} className={s.preview} aria-label={"Enlarge " + shot.title} onClick={() => { setZoom(false); dialog.current?.showModal(); }}><AnnotatedImage shot={shot} /></button>
      <figcaption>{caption}</figcaption>
    </figure>
    <dialog ref={dialog} className={s.viewer} aria-label={shot.title} onClose={() => opener.current?.focus()}>
      <header><strong>{shot.title}</strong><span className="toolbar">
        <button type="button" className="btn btn-sm" aria-pressed={zoom} onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOut size={14} aria-hidden /> : <ZoomIn size={14} aria-hidden />}{zoom ? "Fit image" : "Zoom in"}</button>
        <button type="button" className="btn btn-icon btn-sm" aria-label="Close viewer" onClick={() => dialog.current?.close()}><X size={15} aria-hidden /></button></span></header>
      <div tabIndex={0} role="group" aria-label="Screenshot detail"><div style={zoom ? { width: shot.width } : undefined}><AnnotatedImage shot={shot} /></div></div>
      {caption}
    </dialog>
  </section>;
}

export function CompletenessDiagram() {
  const [retry, setRetry] = useState(false);
  const [zero, setZero] = useState(false);
  const west = ["1", "NULL", ...(retry ? ["NULL"] : []), ...(zero ? ["0"] : [])];
  return <figure className={s.diagram} aria-labelledby="completeness">
    <h2 id="completeness">What changes the missing count?</h2>
    <p>Change the West delivery and trace which rows each count includes.</p>
    <div className={s.switches}>
      <label className="check"><input type="checkbox" checked={retry} onChange={(event) => setRetry(event.target.checked)} />Replay the incomplete order</label>
      <label className="check"><input type="checkbox" checked={zero} onChange={(event) => setZero(event.target.checked)} />Receive a measured zero</label>
    </div>
    <dl aria-live="polite">
      <div><dt>West quantities</dt><dd>{west.map((value, index) => <code key={index} data-null={value === "NULL" || undefined}>{value}</code>)}</dd></div>
      <div><dt>Delivered minus measured</dt><dd>{west.length} − {west.length - 1 - Number(retry)}</dd></div>
      <div><dt>Missing quantities</dt><dd>{1 + Number(retry)}</dd></div>
    </dl>
    <figcaption>East keeps all three measured deliveries in every case.</figcaption>
  </figure>;
}
