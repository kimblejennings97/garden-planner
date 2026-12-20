import type { Area, Garden, PathNode, Placement, PlantType, Pt, Selection, Walkway } from "./types";
import {
  bbox, centroid, dist, mapNodes, pointInPolygon, pointsAlong, polygonArea, polylineLength,
  rotatePt, round1, sample,
} from "./geometry";

export const uid = (prefix: string) => prefix + Math.random().toString(36).slice(2, 9);
export const clone = <T,>(x: T): T => structuredClone(x);

export const isActive = (x: { activeFrom?: number; activeTo?: number }, year: number) =>
  (x.activeFrom == null || year >= x.activeFrom) && (x.activeTo == null || year <= x.activeTo);

// ---------- measurement ----------
export const areaPolygon = (a: Area) => sample(a.shape, true, 32);
export function areaMetrics(a: Area) {
  const pts = areaPolygon(a);
  const b = bbox(pts);
  return { sqIn: polygonArea(pts), perimeter: polylineLength(pts, true), w: b.w, h: b.h, center: centroid(pts) };
}
export const pathLength = (w: Walkway) => polylineLength(sample(w.centerline, false, 48));
export const stones = (w: Walkway) =>
  w.kind === "stepping_stones" ? pointsAlong(w.centerline, w.spacingIn || 24) : [];

export function areaAt(g: Garden, year: number, p: Pt): Area | undefined {
  // smallest area containing the point wins (pots inside a porch etc.)
  let best: { a: Area; s: number } | undefined;
  for (const a of g.areas) {
    if (!isActive(a, year)) continue;
    const poly = areaPolygon(a);
    if (pointInPolygon(p, poly)) {
      const s = polygonArea(poly);
      if (!best || s < best.s) best = { a, s };
    }
  }
  return best?.a;
}

export const season = (g: Garden, year: number) => g.seasons.find((s) => s.year === year);
export const plantMap = (g: Garden) => new Map(g.plants.map((p) => [p.id, p]));

// ---------- checks ----------
export interface Warning {
  kind: "rotation" | "rotation-bed" | "overlap";
  placementId: string;
  otherId?: string;
  message: string;
  severe: boolean;
}

const HIGH_RISK = new Set(["Solanaceae", "Cucurbitaceae"]);

export function checks(g: Garden, year: number): Warning[] {
  const out: Warning[] = [];
  const plants = plantMap(g);
  const cur = season(g, year)?.placements ?? [];
  const prev = season(g, year - 1)?.placements ?? [];
  const areaName = (id: string) => {
    const a = g.areas.find((x) => x.id === id);
    return a ? `${a.code} ${a.name}` : "outside any bed";
  };

  for (const p of cur) {
    const pt = plants.get(p.plantTypeId);
    if (!pt || pt.perennial || pt.family === "Mixed") continue;
    let spot: Placement | undefined, bed: Placement | undefined;
    for (const q of prev) {
      const qt = plants.get(q.plantTypeId);
      if (!qt || qt.family !== pt.family) continue;
      const near = dist(p.at, q.at) < (pt.spreadIn + qt.spreadIn) / 2 + 12;
      if (near) { spot = q; break; }
      if (!bed && p.areaId && q.areaId === p.areaId) bed = q;
    }
    const q = spot ?? bed;
    if (!q) continue;
    const qt = plants.get(q.plantTypeId)!;
    out.push({
      kind: spot ? "rotation" : "rotation-bed",
      placementId: p.id,
      otherId: q.id,
      severe: HIGH_RISK.has(pt.family) || !!spot,
      message: spot
        ? `${pt.name} (${pt.family}) is where ${qt.name} grew in ${year - 1}`
        : `${pt.name} (${pt.family}) is in ${areaName(p.areaId)}, which had ${qt.name} in ${year - 1}`,
    });
  }

  for (let i = 0; i < cur.length; i++) {
    for (let j = i + 1; j < cur.length; j++) {
      const a = cur[i], b = cur[j];
      const ta = plants.get(a.plantTypeId), tb = plants.get(b.plantTypeId);
      if (!ta || !tb) continue;
      const need = (ta.spreadIn + tb.spreadIn) / 2;
      const d = dist(a.at, b.at);
      if (d < need * 0.75) {
        out.push({
          kind: "overlap", placementId: a.id, otherId: b.id, severe: false,
          message: `${ta.name} and ${tb.name} are ${Math.round(d)}″ apart (want ~${Math.round(need)}″)`,
        });
      }
    }
  }
  return out;
}

// ---------- seasons ----------
export function ensureSeason(g: Garden, year: number) {
  if (!season(g, year)) {
    g.seasons.push({ year, placements: [] });
    g.seasons.sort((a, b) => a.year - b.year);
  }
  return season(g, year)!;
}

/** Copies perennial placements from `year` into `year + 1`. Returns how many were added. */
export function copyPerennialsForward(g: Garden, year: number): number {
  const plants = plantMap(g);
  const from = season(g, year);
  if (!from) return 0;
  const to = ensureSeason(g, year + 1);
  let n = 0;
  for (const p of from.placements) {
    if (!plants.get(p.plantTypeId)?.perennial) continue;
    const dup = to.placements.some((q) => q.plantTypeId === p.plantTypeId && dist(q.at, p.at) < 6);
    if (dup) continue;
    const area = areaAt(g, year + 1, p.at);
    to.placements.push({
      id: uid("p"), plantTypeId: p.plantTypeId, areaId: area?.id ?? "", at: { ...p.at },
      ...(p.count ? { count: p.count } : {}), ...(p.notes ? { notes: p.notes } : {}),
    });
    n++;
  }
  return n;
}

// ---------- selection geometry ----------
/** Every point of the selected thing (anchor + handles) for bbox/rotate/scale. */
export function selPoints(g: Garden, sel: Selection, year: number): Pt[] {
  switch (sel.kind) {
    case "area": { const a = g.areas.find((x) => x.id === sel.id); return a ? sample(a.shape, true) : []; }
    case "path": { const w = g.paths.find((x) => x.id === sel.id); return w ? sample(w.centerline, false) : []; }
    case "structure": return g.structures.find((x) => x.id === sel.id)?.outline ?? [];
    case "fence": return g.lot.fences.find((x) => x.id === sel.id)?.points ?? [];
    case "water": return g.water?.find((x) => x.id === sel.id)?.points ?? [];
    case "tree": { const t = g.trees.find((x) => x.id === sel.id); return t ? [t.trunk] : []; }
    case "placement": { const p = season(g, year)?.placements.find((x) => x.id === sel.id); return p ? [p.at] : []; }
    default: return [];
  }
}

/** Apply a point transform to whatever is selected (mutates g). */
export function transformSel(g: Garden, sel: Selection, year: number, f: (p: Pt) => Pt) {
  const fp = (p: Pt) => round1(f(p));
  switch (sel.kind) {
    case "area": { const a = g.areas.find((x) => x.id === sel.id); if (a) a.shape = mapNodes(a.shape, f); break; }
    case "path": { const w = g.paths.find((x) => x.id === sel.id); if (w) w.centerline = mapNodes(w.centerline, f); break; }
    case "structure": { const s = g.structures.find((x) => x.id === sel.id); if (s) s.outline = s.outline.map(fp); break; }
    case "fence": {
      const fe = g.lot.fences.find((x) => x.id === sel.id);
      if (fe) { fe.points = fe.points.map(fp); fe.gates = fe.gates?.map(fp); }
      break;
    }
    case "water": { const w = g.water?.find((x) => x.id === sel.id); if (w) w.points = w.points.map(fp); break; }
    case "tree": { const t = g.trees.find((x) => x.id === sel.id); if (t) t.trunk = fp(t.trunk); break; }
    case "placement": {
      const p = season(g, year)?.placements.find((x) => x.id === sel.id);
      if (p) { p.at = fp(p.at); p.areaId = areaAt(g, year, p.at)?.id ?? ""; }
      break;
    }
  }
}

export function rotateSel(g: Garden, sel: Selection, year: number, deg: number) {
  const pts = selPoints(g, sel, year);
  if (pts.length < 2) return;
  const c = centroid(pts);
  transformSel(g, sel, year, (p) => rotatePt(p, c, deg));
}

export function resizeSel(g: Garden, sel: Selection, year: number, w: number, h: number) {
  const b = bbox(selPoints(g, sel, year));
  const sx = b.w > 0.01 ? w / b.w : 1, sy = b.h > 0.01 ? h / b.h : 1;
  transformSel(g, sel, year, (p) => ({ x: b.minX + (p.x - b.minX) * sx, y: b.minY + (p.y - b.minY) * sy }));
}

/** Node list for node-editable selections. */
export function selNodes(g: Garden, sel: Selection): { nodes: PathNode[]; closed: boolean; curves: boolean } | null {
  if (sel.kind === "area") { const a = g.areas.find((x) => x.id === sel.id); return a ? { nodes: a.shape, closed: true, curves: true } : null; }
  if (sel.kind === "path") { const w = g.paths.find((x) => x.id === sel.id); return w ? { nodes: w.centerline, closed: false, curves: true } : null; }
  if (sel.kind === "structure") { const s = g.structures.find((x) => x.id === sel.id); return s ? { nodes: s.outline.map((p) => ({ p })), closed: true, curves: false } : null; }
  if (sel.kind === "fence") { const f = g.lot.fences.find((x) => x.id === sel.id); return f ? { nodes: f.points.map((p) => ({ p })), closed: false, curves: false } : null; }
  if (sel.kind === "water") { const w = g.water?.find((x) => x.id === sel.id); return w ? { nodes: w.points.map((p) => ({ p })), closed: false, curves: false } : null; }
  return null;
}

export function setSelNodes(g: Garden, sel: Selection, nodes: PathNode[]) {
  if (sel.kind === "area") { const a = g.areas.find((x) => x.id === sel.id); if (a) a.shape = nodes; }
  if (sel.kind === "path") { const w = g.paths.find((x) => x.id === sel.id); if (w) w.centerline = nodes; }
  if (sel.kind === "structure") { const s = g.structures.find((x) => x.id === sel.id); if (s) s.outline = nodes.map((n) => n.p); }
  if (sel.kind === "fence") { const f = g.lot.fences.find((x) => x.id === sel.id); if (f) f.points = nodes.map((n) => n.p); }
  if (sel.kind === "water") { const w = g.water?.find((x) => x.id === sel.id); if (w) w.points = nodes.map((n) => n.p); }
}

export function deleteSel(g: Garden, sel: Selection, year: number) {
  switch (sel.kind) {
    case "area": g.areas = g.areas.filter((x) => x.id !== sel.id); break;
    case "path": g.paths = g.paths.filter((x) => x.id !== sel.id); break;
    case "structure": g.structures = g.structures.filter((x) => x.id !== sel.id); break;
    case "fence": g.lot.fences = g.lot.fences.filter((x) => x.id !== sel.id); break;
    case "water": g.water = g.water?.filter((x) => x.id !== sel.id); break;
    case "tree": g.trees = g.trees.filter((x) => x.id !== sel.id); break;
    case "placement": { const s = season(g, year); if (s) s.placements = s.placements.filter((x) => x.id !== sel.id); break; }
    case "plant": {
      if (g.seasons.some((s) => s.placements.some((p) => p.plantTypeId === sel.id))) return false;
      g.plants = g.plants.filter((x) => x.id !== sel.id);
      break;
    }
  }
  return true;
}

/** Duplicates the selection (mutates g) and returns the new selection. */
export function duplicateSel(g: Garden, sel: Selection, year: number): Selection | null {
  const off = (p: Pt) => ({ x: p.x + 24, y: p.y + 24 });
  const id = uid(sel.kind[0]);
  const copy = <T extends { id: string }>(list: T[]) => {
    const src = list.find((x) => x.id === sel.id);
    if (!src) return null;
    const c = clone(src); c.id = id; list.push(c); return c;
  };
  let made: unknown = null;
  switch (sel.kind) {
    case "area": { const c = copy(g.areas); if (c) c.code += "′"; made = c; break; }
    case "path": made = copy(g.paths); break;
    case "structure": made = copy(g.structures); break;
    case "fence": made = copy(g.lot.fences); break;
    case "water": made = copy((g.water ??= [])); break;
    case "tree": made = copy(g.trees); break;
    case "placement": { const s = season(g, year); if (s) made = copy(s.placements); break; }
    case "plant": { const c = copy(g.plants); if (c) c.name += " (copy)"; return c ? { kind: "plant", id } : null; }
  }
  if (!made) return null;
  const ns = { kind: sel.kind, id };
  transformSel(g, ns, year, off);
  return ns;
}

export function newPlantType(): PlantType {
  return { id: uid("pl"), name: "New plant", family: "Unknown", spreadIn: 12, heightIn: 24, perennial: false, climber: false, sun: "full", color: "#66bb6a" };
}

/** Ground height (inches above the front-yard level) at a point: the highest grade that contains it. */
export function groundAt(g: Garden, p: Pt): number {
  let h = 0;
  for (const gr of g.lot.grades ?? []) if (gr.heightIn > h && pointInPolygon(p, gr.outline)) h = gr.heightIn;
  return h;
}
