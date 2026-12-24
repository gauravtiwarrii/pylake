type Point = { x: number; y: number };
type Particle = { column: number; lane: number; seed: number; spin: number; repeat: boolean };
export type FlowState = { paused: boolean; focus: number };

/** Space above the waterline where files enter and answers leave. */
export const SKY = 72;
const TRIP_SECONDS = 19, LANES = 5;
// x is a share of the flow zone, y a share of the water's depth. Down to the bed, along it, then up.
const COURSE: Point[] = [[0.09, -0.12], [0.09, 0.16], [0.115, 0.54], [0.2, 0.8], [0.34, 0.835], [0.45, 0.72], [0.515, 0.53], [0.6, 0.46], [0.665, 0.33], [0.7, 0.17], [0.735, 0.04], [0.745, -0.1]].map(([x, y]) => ({ x, y }));
/** Depth at which each layer ends, from the bed up. */
export const BED = 0.62, MIDDLE = 0.3;

const spline = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
const smooth = (from: number, to: number, value: number) => { const t = Math.min(1, Math.max(0, (value - from) / (to - from))); return t * t * (3 - 2 * t); };
const noise = (seed: number) => { const value = Math.sin(seed * 127.1) * 43758.5453; return value - Math.floor(value); };

function survey(zone: { left: number; width: number }, depth: number): Point[] {
  const dense: Point[] = [];
  // Narrow screens keep room for the layer names on the right.
  const reach = zone.width < 520 ? 0.84 : 1;
  const px = COURSE.map(({ x, y }) => ({ x: zone.left + x * reach * zone.width, y: SKY + y * depth }));
  for (let index = 0; index < px.length - 1; index++) {
    const [a, b, c, d] = [px[Math.max(0, index - 1)], px[index], px[index + 1], px[Math.min(px.length - 1, index + 2)]];
    for (let step = 0; step < 24; step++) dense.push({ x: spline(a.x, b.x, c.x, d.x, step / 24), y: spline(a.y, b.y, c.y, d.y, step / 24) });
  }
  // Resample to even spacing so the current runs at one speed.
  const lengths = [0];
  for (let index = 1; index < dense.length; index++) lengths.push(lengths[index - 1] + Math.hypot(dense[index].x - dense[index - 1].x, dense[index].y - dense[index - 1].y));
  const even: Point[] = [];
  let cursor = 0;
  for (let index = 0; index <= 240; index++) {
    const target = lengths[lengths.length - 1] * index / 240;
    while (cursor < lengths.length - 2 && lengths[cursor + 1] < target) cursor++;
    const share = (target - lengths[cursor]) / Math.max(0.001, lengths[cursor + 1] - lengths[cursor]);
    even.push({ x: dense[cursor].x + (dense[cursor + 1].x - dense[cursor].x) * share, y: dense[cursor].y + (dense[cursor + 1].y - dense[cursor].y) * share });
  }
  return even;
}

/** Draws records as they settle from scattered to ordered. Returns a function that stops everything it started. */
export function runFlow(canvas: HTMLCanvasElement, zone: HTMLElement, state: { current: FlowState }) {
  const context = canvas.getContext("2d");
  if (!context) return () => {};
  const root = document.documentElement;
  const link = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches || !!link?.saveData;
  let palette: string[] = [], route: Point[] = [], marks = [0.3, 0.55, 0.75], width = 0, height = 0, scale = 1;
  let frame = 0, last = 0, clock = 0, seen = true;
  let particles: Particle[] = [], columns = 1;
  const weights = [1, 1, 1, 1];
  const pointer = { x: -999, y: -999 };

  function paint() {
    const style = getComputedStyle(root);
    palette = ["--quiet", "--layer-bronze", "--layer-silver", "--layer-gold", "--cyan"].map((name) => style.getPropertyValue(name).trim());
  }
  function measure() {
    const box = canvas.getBoundingClientRect(), area = zone.getBoundingClientRect();
    width = box.width; height = box.height; scale = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const depth = height - SKY;
    route = survey({ left: area.left - box.left, width: area.width }, depth);
    const upFrom = route.reduce((deepest, point, index) => point.y > route[deepest].y ? index : deepest, 0);
    const rises = (level: number) => { const at = route.findIndex((point, index) => index > upFrom && point.y < SKY + level * depth); return (at < 0 ? route.length : at) / route.length; };
    marks = [route.findIndex((point) => point.y > SKY + BED * depth) / route.length, rises(BED), rises(MIDDLE)];
    columns = Math.max(22, Math.round(area.width / 14));
    particles = Array.from({ length: columns * LANES + columns }, (_, index) => ({ column: index < columns * LANES ? Math.floor(index / LANES) : (index - columns * LANES) + 0.5, lane: index % LANES, seed: noise(index + 1), spin: noise(index + 77) - 0.5, repeat: index >= columns * LANES }));
  }
  function draw() {
    if (!context || !route.length) return;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.clearRect(0, 0, width, height);
    const [bed, clean, ready] = marks;
    const end = route.length - 1;
    for (const { column, lane, seed, spin, repeat } of particles) {
      const t = (column / columns + clock / TRIP_SECONDS) % 1;
      const settled = smooth(clean - 0.07, clean + 0.05, t), merged = smooth(ready - 0.03, ready + 0.05, t);
      const along = Math.min(end - 1, Math.max(0, t * end + (1 - settled) * (seed - 0.5) * 11));
      const index = Math.floor(along), share = along - index;
      const here = route[index], next = route[index + 1];
      const dx = next.x - here.x, dy = next.y - here.y, length = Math.hypot(dx, dy) || 1;
      const row = lane - (LANES - 1) / 2;
      const ordered = row * 9 * (1 - merged) + Math.sign(row) * 8 * merged;
      const loose = (noise(seed * 91 + lane) - 0.5) * 62 + Math.sin(clock * 0.9 + seed * 40) * 5;
      const side = ordered * settled + loose * (1 - settled);
      let x = here.x + dx * share - dy / length * side, y = here.y + dy * share + dx / length * side;
      const away = Math.hypot(x - pointer.x, y - pointer.y);
      if (away < 74 && away > 0) { const push = (1 - away / 74) ** 2 * 26; x += (x - pointer.x) / away * push; y += (y - pointer.y) / away * push; }
      const stage = t < bed ? 0 : t < clean ? 1 : t < ready ? 2 : 3;
      let alpha = Math.min(smooth(0, 0.05, t), 1 - smooth(0.93, 0.99, t)) * weights[stage] * (0.55 + 0.45 * settled + seed * 0.2);
      // Repeated records never make it into Silver.
      if (repeat) alpha *= 1 - smooth(clean - 0.08, clean - 0.01, t);
      if (alpha < 0.02) continue;
      context.globalAlpha = Math.min(1, alpha);
      context.fillStyle = palette[t > 0.92 ? 4 : stage];
      const size = 4.6 + merged * 1.6 + (1 - settled) * (seed * 2.2 - 0.6);
      const turn = (1 - settled) * (spin * 5 + clock * spin * 1.6);
      context.translate(x, y); context.rotate(turn);
      context.fillRect(-size / 2, -size / 2, size, size);
      context.rotate(-turn); context.translate(-x, -y);
    }
    // The answer breaks the surface.
    const out = route[end];
    context.strokeStyle = palette[4]; context.lineWidth = 1.25;
    for (let ring = 0; ring < 3; ring++) {
      const age = still ? (ring + 1) / 4 : (clock / 3.6 + ring / 3) % 1;
      context.globalAlpha = (1 - age) * 0.6;
      context.beginPath(); context.ellipse(out.x, SKY + 3, 40 + age * 230, 3 + age * 13, 0, 0, Math.PI * 2); context.stroke();
    }
    context.globalAlpha = 1;
  }
  function settle(step: number) {
    let moving = false;
    for (let stage = 0; stage < 4; stage++) {
      const goal = state.current.focus < 0 || state.current.focus === stage ? 1 : 0.3;
      weights[stage] += (goal - weights[stage]) * step;
      if (Math.abs(goal - weights[stage]) > 0.01) moving = true;
    }
    return moving;
  }
  function tick(now: number) {
    const passed = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    const stopped = still || state.current.paused;
    if (!stopped) clock += passed;
    const moving = settle(still ? 1 : 0.12);
    draw();
    frame = seen && (!stopped || moving) ? requestAnimationFrame(tick) : 0;
  }
  function wake() { if (!frame && seen) { last = performance.now(); frame = requestAnimationFrame(tick); } }
  const resize = new ResizeObserver(() => { measure(); wake(); });
  const sight = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; wake(); });
  const theme = new MutationObserver(() => { paint(); wake(); });
  const move = (event: PointerEvent) => { if (event.pointerType === "touch") return; const box = canvas.getBoundingClientRect(); pointer.x = event.clientX - box.left; pointer.y = event.clientY - box.top; if (!still) wake(); };
  const leave = () => { pointer.x = pointer.y = -999; };
  paint(); measure();
  clock = TRIP_SECONDS * 0.4;
  resize.observe(canvas); sight.observe(canvas); theme.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  const water = canvas.parentElement ?? canvas;
  water.addEventListener("pointermove", move); water.addEventListener("pointerleave", leave);
  canvas.addEventListener("flow", wake);
  wake();
  return () => {
    cancelAnimationFrame(frame); resize.disconnect(); sight.disconnect(); theme.disconnect();
    water.removeEventListener("pointermove", move); water.removeEventListener("pointerleave", leave); canvas.removeEventListener("flow", wake);
  };
}
