"use client";

import { useCallback, useEffect, useState } from "react";

/** Pane size in pixels, remembered per browser under `key`. */
export function usePaneSize(key: string, initial: number, min: number, max: number) {
  const clamp = useCallback((value: number) => Math.round(Math.min(max, Math.max(min, value))), [min, max]);
  const [size, setSize] = useState(initial);
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = Number(localStorage.getItem("pylake-pane:" + key));
      if (saved) setSize(clamp(saved));
    }, 0);
    return () => clearTimeout(timer);
  }, [key, clamp]);
  const update = useCallback((value: number) => {
    const next = clamp(value);
    setSize(next);
    localStorage.setItem("pylake-pane:" + key, String(next));
  }, [key, clamp]);
  return { size, update, min, max, initial };
}

/** Draggable divider. Arrow keys resize, Home/End jump to the limits, double-click resets. */
export function Splitter({ pane, label, orientation = "vertical", reverse = false }: {
  pane: ReturnType<typeof usePaneSize>; label: string; orientation?: "vertical" | "horizontal"; reverse?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const direction = reverse ? -1 : 1;
  const vertical = orientation === "vertical";
  return <div role="separator" tabIndex={0} className="splitter" aria-label={label} aria-orientation={orientation}
    aria-valuenow={pane.size} aria-valuemin={pane.min} aria-valuemax={pane.max} data-dragging={dragging}
    onDoubleClick={() => pane.update(pane.initial)}
    onKeyDown={(event) => {
      const back = vertical ? "ArrowLeft" : "ArrowUp";
      const forward = vertical ? "ArrowRight" : "ArrowDown";
      const step = event.shiftKey ? 64 : 16;
      if (event.key === back) pane.update(pane.size - step * direction);
      else if (event.key === forward) pane.update(pane.size + step * direction);
      else if (event.key === "Home") pane.update(pane.min);
      else if (event.key === "End") pane.update(pane.max);
      else return;
      event.preventDefault();
    }}
    onPointerDown={(event) => {
      event.preventDefault();
      const target = event.currentTarget;
      const start = vertical ? event.clientX : event.clientY;
      const from = pane.size;
      target.setPointerCapture(event.pointerId);
      setDragging(true);
      const move = (next: PointerEvent) => pane.update(from + ((vertical ? next.clientX : next.clientY) - start) * direction);
      const stop = () => {
        setDragging(false);
        target.removeEventListener("pointermove", move);
        target.removeEventListener("pointerup", stop);
        target.removeEventListener("pointercancel", stop);
      };
      target.addEventListener("pointermove", move);
      target.addEventListener("pointerup", stop);
      target.addEventListener("pointercancel", stop);
    }} />;
}
