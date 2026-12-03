"use client";

import { useState } from "react";

type Node = { step_key: string; name: string; step_type: string; dependencies_json: string[]; configuration_json: Record<string, unknown> };

export function PipelineGraph({ steps }: { steps: Node[] }) {
  const [selected, setSelected] = useState("");
  const [zoom, setZoom] = useState(1);
  if (!steps.length) return null;
  const positions = new Map<string, { x: number; y: number }>();
  let pending = [...steps];
  let x = 16;
  let height = 90;
  while (pending.length) {
    const ready = pending.filter(step => step.dependencies_json.every(key => positions.has(key)));
    if (!ready.length) return <p role="alert">The graph contains a cycle or a missing dependency. Review the dependency keys below.</p>;
    ready.forEach((step, i) => positions.set(step.step_key, { x, y: 12 + i * 74 }));
    height = Math.max(height, ready.length * 74 + 18);
    pending = pending.filter(step => !positions.has(step.step_key));
    x += 202;
  }
  const active = steps.find(step => step.step_key === selected);
  return <details className="my-4 rounded-lg border border-[var(--border)] p-3" open>
    <summary className="cursor-pointer text-sm font-medium">Dependency graph</summary>
    <label className="my-3 flex items-center gap-2 text-xs">Zoom <input type="range" min=".6" max="1.5" step=".1" value={zoom} onChange={e => setZoom(Number(e.target.value))} /></label>
    <div className="overflow-auto rounded-md bg-[var(--background)]" tabIndex={0} aria-label="Scrollable pipeline graph">
      <div style={{ width: x * zoom, height: height * zoom }}>
        <div className="relative origin-top-left" style={{ width: x, height, transform: `scale(${zoom})` }}>
          <svg aria-hidden="true" className="absolute inset-0" width={x} height={height}>
            {steps.flatMap(step => step.dependencies_json.map(key => {
              const from = positions.get(key)!;
              const to = positions.get(step.step_key)!;
              return <path key={JSON.stringify([key, step.step_key])} d={`M${from.x+152} ${from.y+24} C${from.x+182} ${from.y+24},${to.x-30} ${to.y+24},${to.x} ${to.y+24}`} stroke="var(--accent)" fill="none" />;
            }))}
          </svg>
          {steps.map(step => {
            const pos = positions.get(step.step_key)!;
            return <button key={step.step_key} aria-pressed={selected === step.step_key} title={step.name} onClick={() => setSelected(step.step_key)} style={{ left: pos.x, top: pos.y }} className="absolute h-12 w-[152px] truncate rounded-md border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-left text-xs aria-pressed:border-[var(--accent)]">
              <strong className="block truncate">{step.name}</strong>{step.step_type}
            </button>;
          })}
        </div>
      </div>
    </div>
    {active && <div className="mt-3 text-xs"><strong>{active.name}</strong><p>Depends on {active.dependencies_json.join(", ") || "no other steps"}</p><pre className="mt-2 overflow-auto">{JSON.stringify(active.configuration_json, null, 2)}</pre></div>}
  </details>;
}
