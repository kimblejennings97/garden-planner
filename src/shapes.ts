// Ready-made bed outlines, and per-side styling (straight, wavy, bulging) of any outline.
import { add, applyAuto, bbox, centroid, dist, isSmooth, mapNodes, mul, norm, rectNodes, rotatePt, round1, sample, sub } from "./geometry";
import type { PathNode, Pt } from "./types";

const corner = (x: number, y: number): PathNode => ({ p: round1({ x, y }) });
const curve = (x: number, y: number): PathNode => ({ p: round1({ x, y }), auto: true });

// ---------- sides ----------
/** A run of the outline between two corner points. */
export interface Side { from: number; to: number; name: string; a: Pt; b: Pt; out: Pt }
export type SideStyle = "straight" | "wavy" | "out" | "in";

const COMPASS = ["East", "Southeast", "South", "Southwest", "West", "Northwest", "North", "Northeast"];

export function sidesOf(nodes: PathNode[]): Side[] {
  const corners = nodes.map((n, i) => (isSmooth(n) ? -1 : i)).filter((i) => i >= 0);
  if (corners.length < 2) return [];
  const pts = sample(nodes, true, 8);
  let turn = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; turn += p.x * q.y - q.x * p.y; });
  const s = turn > 0 ? 1 : -1;
  const sides = corners.map((from, k) => {
    const to = corners[(k + 1) % corners.length];
    const a = nodes[from].p, b = nodes[to].p, d = norm(sub(b, a));
    const out = { x: d.y * s, y: -d.x * s };
    const name = COMPASS[(Math.round(Math.atan2(out.y, out.x) / (Math.PI / 4)) + 8) % 8];
    return { from, to, name, a, b, out };
  });
  // tell apart sides that face the same way (an L-shaped bed)
  return sides.map((x) => {
    const same = sides.filter((y) => y.name === x.name);
    return same.length > 1 ? { ...x, name: `${x.name} ${same.indexOf(x) + 1}` } : x;
  });
}

/** The outline points of one side, for highlighting it. */
export function sidePoints(nodes: PathNode[], side: Side): PathNode[] {
  const res = [nodes[side.from]];
  for (let i = side.from; i !== side.to;) { i = (i + 1) % nodes.length; res.push(nodes[i]); }
  return res;
}

/** Redraw one side between its two corners. Everything else stays put. Returns the side's new start index too. */
export function styleSide(nodes: PathNode[], side: Side, style: SideStyle, waves: number, depth: number): { nodes: PathNode[]; from: number } {
  const { a, b, out, from, to } = side;
  // never push a side out through the opposite one
  const room = Math.max(...sample(nodes, true, 8).map((p) => -((p.x - a.x) * out.x + (p.y - a.y) * out.y)));
  const at = (t: number, off: number) => {
    const p = add(add(a, mul(sub(b, a), t)), mul(out, off));
    return curve(p.x, p.y);
  };
  let mid: PathNode[] = [];
  if (style === "out") mid = [at(0.5, depth)];
  if (style === "in") mid = [at(0.5, -Math.min(depth, room * 0.85))];
  if (style === "wavy") {
    const n = Math.max(1, Math.round(waves)) * 2, d = Math.min(depth, room * 1.6) / 2;
    for (let k = 0; k < n; k++) mid.push(at((k + 0.5) / n, k % 2 ? -d : d));
  }
  const wraps = to <= from;
  const res = wraps
    ? [...nodes.slice(to, from + 1), ...mid]
    : [...nodes.slice(0, from + 1), ...mid, ...nodes.slice(to)];
  return { nodes: applyAuto(res, true), from: wraps ? from - to : from };
}

// ---------- ready-made shapes ----------
export type ShapeId = "rect" | "rounded" | "oval" | "kidney" | "scurve" | "wavy" | "halfround" | "quarter" | "ell" | "drop";
export const SHAPES: [ShapeId, string][] = [
  ["rect", "Rectangle"], ["rounded", "Rounded corners"], ["oval", "Oval"], ["kidney", "Kidney"], ["scurve", "S-curve"],
  ["wavy", "Flat back, wavy front"], ["halfround", "Half round"], ["quarter", "Corner fan"], ["ell", "L-shape"], ["drop", "Teardrop"],
];

/** Shape `id` for a bed `w` wide (long way) by `h` deep, flat side at y = 0. */
function build(id: ShapeId, w: number, h: number): PathNode[] {
  const K = 0.5523;
  switch (id) {
    case "rect": return rectNodes(0, 0, w, h);
    case "rounded": {
      const r = Math.min(w, h) * 0.3, k = r * (1 - K);
      return [
        { p: { x: r, y: 0 }, in: { x: k, y: 0 }, out: { x: r, y: 0 } }, { p: { x: w - r, y: 0 }, in: { x: w - r, y: 0 }, out: { x: w - k, y: 0 } },
        { p: { x: w, y: r }, in: { x: w, y: k }, out: { x: w, y: r } }, { p: { x: w, y: h - r }, in: { x: w, y: h - r }, out: { x: w, y: h - k } },
        { p: { x: w - r, y: h }, in: { x: w - k, y: h }, out: { x: w - r, y: h } }, { p: { x: r, y: h }, in: { x: r, y: h }, out: { x: k, y: h } },
        { p: { x: 0, y: h - r }, in: { x: 0, y: h - k }, out: { x: 0, y: h - r } }, { p: { x: 0, y: r }, in: { x: 0, y: r }, out: { x: 0, y: k } },
      ];
    }
    case "oval": {
      const a = w / 2, b = h / 2, ka = a * K, kb = b * K;
      return [
        { p: { x: a, y: 0 }, in: { x: a - ka, y: 0 }, out: { x: a + ka, y: 0 } }, { p: { x: w, y: b }, in: { x: w, y: b - kb }, out: { x: w, y: b + kb } },
        { p: { x: a, y: h }, in: { x: a + ka, y: h }, out: { x: a - ka, y: h } }, { p: { x: 0, y: b }, in: { x: 0, y: b + kb }, out: { x: 0, y: b - kb } },
      ];
    }
    case "kidney": return [[0.5, 0.22], [0.78, 0], [1, 0.42], [0.8, 0.9], [0.5, 1], [0.2, 0.9], [0, 0.42], [0.22, 0]].map(([x, y]) => curve(x * w, y * h));
    case "scurve": { // a ribbon of even width that snakes along the long way
      const waves = Math.max(1, Math.round(w / (h * 5))), n = waves * 4, band = h * 0.55, amp = (h - band) / 2;
      const y = (i: number) => amp - amp * Math.sin((i / n) * waves * Math.PI * 2);
      const line = Array.from({ length: n + 1 }, (_, i) => i);
      const point = (i: number, dy: number) => (i === 0 || i === n ? corner : curve)((i / n) * w, y(i) + dy);
      return [...line.map((i) => point(i, 0)), ...line.reverse().map((i) => point(i, band))];
    }
    case "wavy": {
      const r = rectNodes(0, 0, w, h * 0.85);
      return styleSide(r, sidesOf(r)[2], "wavy", Math.max(1, Math.round(w / (h * 1.8))), h * 0.3).nodes;
    }
    case "halfround": return [
      { p: { x: 0, y: 0 }, in: { x: 0, y: h * K } }, { p: { x: w, y: 0 }, out: { x: w, y: h * K } },
      { p: { x: w / 2, y: h }, in: { x: w / 2 + (w / 2) * K, y: h }, out: { x: w / 2 - (w / 2) * K, y: h } },
    ];
    case "quarter": return [{ p: { x: 0, y: 0 } }, { p: { x: w, y: 0 }, out: { x: w, y: h * K } }, { p: { x: 0, y: h }, in: { x: w * K, y: h } }];
    case "ell": { const t = Math.min(w, h) * 0.45; return [corner(0, 0), corner(w, 0), corner(w, t), corner(t, t), corner(t, h), corner(0, h)]; }
    case "drop": return [corner(0, h / 2), curve(w * 0.45, h * 0.12), curve(w * 0.8, 0), curve(w, h / 2), curve(w * 0.8, h), curve(w * 0.45, h * 0.88)];
  }
}

/** The angle (degrees) a tilted bed sits at: the snuggest box around it, if that beats an unrotated box clearly. */
function tiltOf(pts: Pt[]): number {
  const o = { x: 0, y: 0 }, area = (deg: number) => { const b = bbox(pts.map((p) => rotatePt(p, o, -deg))); return b.w * b.h; };
  let best = 0, min = area(0) * 0.93;
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    if (dist(p, q) < 0.5) return;
    let deg = (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
    deg -= Math.round(deg / 90) * 90;
    const a = area(deg);
    if (a < min - 1e-6) { min = a; best = deg; }
  });
  return best;
}

/** Replace an outline with a ready-made shape of the same size in the same place. The flat side goes toward the nearer lot edge. */
export function shapeLike(nodes: PathNode[], id: ShapeId, lot: { width: number; depth: number }): PathNode[] {
  const pts = sample(nodes, true), tilt = tiltOf(pts), mid = centroid(pts);
  const box = bbox(pts.map((p) => rotatePt(p, mid, -tilt))), tall = box.h > box.w;
  let res = applyAuto(build(id, tall ? box.h : box.w, tall ? box.w : box.h), true);
  if (tall) res = mapNodes(res, (p) => ({ x: p.y, y: p.x }));
  const c = centroid(rectNodes(box.minX, box.minY, box.w, box.h).map((n) => n.p));
  const flipX = c.x > lot.width / 2 && (tall || id === "quarter" || id === "ell"), flipY = c.y > lot.depth / 2 && (!tall || id === "quarter" || id === "ell");
  // curves overshoot their points a little: fit the drawn outline, not the points, to the old box
  const b = bbox(sample(res, true));
  return mapNodes(res, (p) => {
    const u = (p.x - b.minX) / b.w, v = (p.y - b.minY) / b.h;
    return rotatePt({ x: box.minX + (flipX ? 1 - u : u) * box.w, y: box.minY + (flipY ? 1 - v : v) * box.h }, mid, tilt);
  });
}

/** Mirror an outline in place: left-right ("x") or top-bottom ("y"). */
export function flipNodes(nodes: PathNode[], closed: boolean, axis: "x" | "y"): PathNode[] {
  const b = bbox(sample(nodes, closed));
  return mapNodes(nodes, (p) => (axis === "x" ? { x: 2 * b.minX + b.w - p.x, y: p.y } : { x: p.x, y: 2 * b.minY + b.h - p.y }));
}

/** Sensible starting depth and number of waves for a side. */
export const sideDefaults = (side: Side) => {
  const l = dist(side.a, side.b);
  return { waves: Math.max(1, Math.min(12, Math.round(l / 84))), depth: Math.max(4, Math.min(18, Math.round(l / 8))) };
};
