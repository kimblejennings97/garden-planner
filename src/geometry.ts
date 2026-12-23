import type { PathNode, Pt } from "./types";

export type Seg = [Pt, Pt, Pt, Pt]; // p0, c1, c2, p1

export const add = (a: Pt, b: Pt): Pt => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
export const mul = (a: Pt, k: number): Pt => ({ x: a.x * k, y: a.y * k });
export const len = (a: Pt) => Math.hypot(a.x, a.y);
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
export const lerp = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
export const norm = (a: Pt): Pt => {
  const l = len(a);
  return l ? { x: a.x / l, y: a.y / l } : { x: 0, y: 0 };
};
export const round1 = (p: Pt): Pt => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
export const snapPt = (p: Pt, step: number): Pt => ({ x: Math.round(p.x / step) * step, y: Math.round(p.y / step) * step });

export function segments(nodes: PathNode[], closed: boolean): Seg[] {
  const n = nodes.length;
  const segs: Seg[] = [];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const a = nodes[i];
    const b = nodes[(i + 1) % n];
    segs.push([a.p, a.out ?? a.p, b.in ?? b.p, b.p]);
  }
  return segs;
}

const isStraight = (s: Seg) => s[1] === s[0] && s[2] === s[3];

export function nodesToD(nodes: PathNode[], closed: boolean): string {
  if (!nodes.length) return "";
  const f = (p: Pt) => `${p.x},${p.y}`;
  let d = `M${f(nodes[0].p)}`;
  for (const s of segments(nodes, closed)) {
    d += isStraight(s) ? ` L${f(s[3])}` : ` C${f(s[1])} ${f(s[2])} ${f(s[3])}`;
  }
  return closed ? d + " Z" : d;
}

export function bez(s: Seg, t: number): Pt {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return { x: a * s[0].x + b * s[1].x + c * s[2].x + d * s[3].x, y: a * s[0].y + b * s[1].y + c * s[2].y + d * s[3].y };
}

/** Polyline approximation of a node path. */
export function sample(nodes: PathNode[], closed: boolean, steps = 32): Pt[] {
  const out: Pt[] = [];
  if (!nodes.length) return out;
  out.push(nodes[0].p);
  for (const s of segments(nodes, closed)) {
    if (isStraight(s)) out.push(s[3]);
    else for (let i = 1; i <= steps; i++) out.push(bez(s, i / steps));
  }
  if (closed) out.pop(); // last point == first
  return out;
}

export function polygonArea(pts: Pt[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a / 2);
}

export function polylineLength(pts: Pt[], closed = false): number {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  if (closed && pts.length > 2) l += dist(pts[pts.length - 1], pts[0]);
  return l;
}

export function pointInPolygon(pt: Pt, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > pt.y !== b.y > pt.y && pt.x < ((b.x - a.x) * (pt.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function bbox(pts: Pt[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

export function centroid(pts: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const f = p.x * q.y - q.x * p.y;
    a += f; cx += (p.x + q.x) * f; cy += (p.y + q.y) * f;
  }
  if (Math.abs(a) < 1e-6) {
    const b = bbox(pts);
    return { x: b.minX + b.w / 2, y: b.minY + b.h / 2 };
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

// ---------- node-path transforms ----------
const mapNode = (n: PathNode, f: (p: Pt) => Pt): PathNode => ({
  p: f(n.p), ...(n.in ? { in: f(n.in) } : {}), ...(n.out ? { out: f(n.out) } : {}), ...(n.auto ? { auto: true } : {}),
});
export const mapNodes = (nodes: PathNode[], f: (p: Pt) => Pt) => nodes.map((n) => mapNode(n, (p) => round1(f(p))));
export const translatePts = (pts: Pt[], d: Pt) => pts.map((p) => round1(add(p, d)));
export const rotatePt = (p: Pt, c: Pt, deg: number): Pt => {
  const a = (deg * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
  const dx = p.x - c.x, dy = p.y - c.y;
  return { x: c.x + dx * cs - dy * sn, y: c.y + dx * sn + dy * cs };
};

export function rectNodes(x: number, y: number, w: number, h: number): PathNode[] {
  return [{ p: { x, y } }, { p: { x: x + w, y } }, { p: { x: x + w, y: y + h } }, { p: { x, y: y + h } }];
}

/** de Casteljau split at t. */
export function splitSeg(s: Seg, t: number): [Seg, Seg] {
  const [p0, p1, p2, p3] = s;
  const a = lerp(p0, p1, t), b = lerp(p1, p2, t), c = lerp(p2, p3, t);
  const d = lerp(a, b, t), e = lerp(b, c, t), f = lerp(d, e, t);
  return [[p0, a, d, f], [f, e, c, p3]];
}

/** Closest point on the path: segment index, parameter t and distance. */
export function nearestOnPath(nodes: PathNode[], closed: boolean, pt: Pt) {
  let best = { seg: 0, t: 0, d: Infinity, p: nodes[0]?.p ?? pt };
  segments(nodes, closed).forEach((s, i) => {
    for (let k = 0; k <= 60; k++) {
      const t = k / 60, p = bez(s, t), d = dist(p, pt);
      if (d < best.d) best = { seg: i, t, d, p };
    }
  });
  return best;
}

/** Insert a node on segment `seg` at `t` without changing the curve's shape. */
export function insertNode(nodes: PathNode[], closed: boolean, seg: number, t: number): PathNode[] {
  const n = nodes.length;
  const i = seg, j = (seg + 1) % n;
  const s = segments(nodes, closed)[seg];
  const out = nodes.map((x) => ({ ...x }));
  if (isStraight(s)) {
    out.splice(i + 1, 0, { p: round1(lerp(s[0], s[3], t)) });
    return out;
  }
  const [l, r] = splitSeg(s, t);
  out[i] = { ...out[i], out: round1(l[1]) };
  out[j] = { ...out[j], in: round1(r[2]) };
  out.splice(i + 1, 0, { p: round1(l[3]), in: round1(l[2]), out: round1(r[1]) });
  return out;
}

/** Give node i smooth handles based on its neighbours (Catmull-Rom style). */
export function smoothNode(nodes: PathNode[], i: number, closed: boolean): PathNode {
  const n = nodes.length;
  const node = nodes[i];
  const prev = i > 0 ? nodes[i - 1] : closed ? nodes[n - 1] : undefined;
  const next = i < n - 1 ? nodes[i + 1] : closed ? nodes[0] : undefined;
  const tangent = norm(sub(next?.p ?? node.p, prev?.p ?? node.p));
  const res: PathNode = { p: node.p };
  if (prev) res.in = round1(sub(node.p, mul(tangent, dist(node.p, prev.p) / 3)));
  if (next) res.out = round1(add(node.p, mul(tangent, dist(node.p, next.p) / 3)));
  return res;
}

export const isSmooth = (n: PathNode) => !!(n.auto || n.in || n.out);

/** Refresh the handles of automatic curve points after any point has moved. */
export const applyAuto = (nodes: PathNode[], closed: boolean): PathNode[] =>
  nodes.map((n, i) => (n.auto ? { ...smoothNode(nodes, i, closed), auto: true } : n));

/** Add an automatic curve point on segment `seg` at `t`. */
export function insertCurvePoint(nodes: PathNode[], closed: boolean, seg: number, t: number): PathNode[] {
  const res = insertNode(nodes, closed, seg, t);
  // splitting a curve gives its ends handles; a corner stays a corner
  const next = (seg + 1) % nodes.length;
  if (!isSmooth(nodes[seg])) res[seg] = nodes[seg];
  if (!isSmooth(nodes[next])) res[next > seg ? next + 1 : next] = nodes[next];
  res[seg + 1] = { p: res[seg + 1].p, auto: true };
  return applyAuto(res, closed);
}

/** Points along an open path every `spacing` inches (centered on the run), with tangent angle in degrees. */
export function pointsAlong(nodes: PathNode[], spacing: number): { p: Pt; angle: number }[] {
  const pts = sample(nodes, false, 64);
  if (pts.length < 2 || spacing <= 0) return [];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  const total = cum[cum.length - 1];
  const count = Math.max(1, Math.floor(total / spacing) + 1);
  const start = (total - (count - 1) * spacing) / 2;
  const res: { p: Pt; angle: number }[] = [];
  let j = 1;
  for (let k = 0; k < count; k++) {
    const s = start + k * spacing;
    while (j < cum.length - 1 && cum[j] < s) j++;
    const seg = cum[j] - cum[j - 1] || 1;
    const t = (s - cum[j - 1]) / seg;
    const p = lerp(pts[j - 1], pts[j], Math.min(1, Math.max(0, t)));
    const d = sub(pts[j], pts[j - 1]);
    res.push({ p, angle: (Math.atan2(d.y, d.x) * 180) / Math.PI });
  }
  return res;
}
