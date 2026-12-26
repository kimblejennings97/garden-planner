import type { Area, Garden, PotShape, PathNode, Placement, PlantType, Pt, Selection, Walkway, Structure } from "./types";
import { applyAuto,
  bbox, centroid, dist, mapNodes, pointInPolygon, pointsAlong, polygonArea, polylineLength,
  rotatePt, round1, sample,
} from "./geometry";

import { formOf } from "./forms";
import { CATALOG_BY_ID } from "./data/catalog";

/** Make sure a layout has plant `id` in its own list, copying it from the zone 7a catalog if needed. */
export function ensurePlant(g: Garden, id: string): boolean {
  if (g.plants.some((p) => p.id === id)) return true;
  const c = CATALOG_BY_ID.get(id);
  if (!c) return false;
  g.plants.push(structuredClone(c.pt));
  return true;
}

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
      // a pot is planted tight on purpose (a tall one, fillers, something to spill over)
      if (a.areaId && a.areaId === b.areaId && g.areas.find((x) => x.id === a.areaId)?.kind === "pot") continue;
      const need = footprintIn(a, ta) + footprintIn(b, tb);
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
    case "structure": return groupOf(g, sel.id).flatMap((s) => s.outline);
    case "fence": return g.lot.fences.find((x) => x.id === sel.id)?.points ?? [];
    case "water": return g.water?.find((x) => x.id === sel.id)?.points ?? [];
    case "tree": { const t = g.trees.find((x) => x.id === sel.id); return t ? [t.trunk] : []; }
    case "placement": { const p = season(g, year)?.placements.find((x) => x.id === sel.id); return p ? [p.at] : []; }
    default: return [];
  }
}

/** The structure itself, or its whole set when the set is kept together. */
export function groupOf(g: Garden, id: string): Structure[] {
  const s = g.structures.find((x) => x.id === id);
  return !s ? [] : s.set && s.together ? g.structures.filter((x) => x.set === s.set) : [s];
}

/** Apply a point transform to whatever is selected (mutates g). */
export function transformSel(g: Garden, sel: Selection, year: number, f: (p: Pt) => Pt) {
  const fp = (p: Pt) => round1(f(p));
  switch (sel.kind) {
    case "area": { const a = g.areas.find((x) => x.id === sel.id); 
      if (!a) break;
      a.shape = mapNodes(a.shape, f);
      // a pot carries its plants. It has one position for every year, so every year's plants go along.
      if (a.kind === "pot") for (const s of g.seasons) for (const p of s.placements) if (p.areaId === a.id) p.at = fp(p.at);
      break;
    }
    case "path": { const w = g.paths.find((x) => x.id === sel.id); if (w) w.centerline = mapNodes(w.centerline, f); break; }
    case "structure": for (const s of groupOf(g, sel.id)) s.outline = s.outline.map(fp); break;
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
  const b = bbox(pts);
  const c = sel.kind === "structure" && groupOf(g, sel.id).length > 1 ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : centroid(pts);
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
  if (sel.kind === "area") { const a = g.areas.find((x) => x.id === sel.id); if (a) a.shape = applyAuto(nodes, true); }
  if (sel.kind === "path") { const w = g.paths.find((x) => x.id === sel.id); if (w) w.centerline = applyAuto(nodes, false); }
  if (sel.kind === "structure") { const s = g.structures.find((x) => x.id === sel.id); if (s) s.outline = nodes.map((n) => n.p); }
  if (sel.kind === "fence") { const f = g.lot.fences.find((x) => x.id === sel.id); if (f) f.points = nodes.map((n) => n.p); }
  if (sel.kind === "water") { const w = g.water?.find((x) => x.id === sel.id); if (w) w.points = nodes.map((n) => n.p); }
}

export function deleteSel(g: Garden, sel: Selection, year: number) {
  switch (sel.kind) {
    case "area": g.areas = g.areas.filter((x) => x.id !== sel.id); break;
    case "path": g.paths = g.paths.filter((x) => x.id !== sel.id); break;
    case "structure": { const gone = new Set(groupOf(g, sel.id)); g.structures = g.structures.filter((x) => !gone.has(x)); break; }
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
    case "area": {
      const c = copy(g.areas);
      if (c) c.code += "′";
      // a pot is copied with its plants, in every year (the move below shifts them along with it)
      if (c?.kind === "pot") for (const s of g.seasons)
        s.placements.push(...s.placements.filter((p) => p.areaId === sel.id).map((p) => ({ ...clone(p), id: uid("p"), areaId: id })));
      made = c;
      break;
    }
    case "path": made = copy(g.paths); break;
    case "structure": { const c = copy(g.structures); if (c) { delete c.set; delete c.together; } made = c; break; }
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

// ---------- pots ----------
/** Outline of a pot centred on `c`: a circle (4 bezier nodes) or a square. */
export function potShape(c: Pt, shape: PotShape, sizeIn: number): PathNode[] {
  const r = sizeIn / 2;
  if (shape === "square") {
    return [[-r, -r], [r, -r], [r, r], [-r, r]].map(([x, y]) => ({ p: round1({ x: c.x + x, y: c.y + y }) }));
  }
  const k = r * 0.5523; // bezier circle
  return [
    { p: { x: c.x, y: c.y - r }, in: { x: c.x - k, y: c.y - r }, out: { x: c.x + k, y: c.y - r } },
    { p: { x: c.x + r, y: c.y }, in: { x: c.x + r, y: c.y - k }, out: { x: c.x + r, y: c.y + k } },
    { p: { x: c.x, y: c.y + r }, in: { x: c.x + k, y: c.y + r }, out: { x: c.x - k, y: c.y + r } },
    { p: { x: c.x - r, y: c.y }, in: { x: c.x - r, y: c.y + k }, out: { x: c.x - r, y: c.y - k } },
  ].map((n) => ({ p: round1(n.p), in: round1(n.in), out: round1(n.out) }));
}
/** Add an empty round pot centred on `c` (mutates g). */
export function addPotAt(g: Garden, year: number, c: Pt, sizeIn = 16): Area {
  const names = new Set(g.areas.map((a) => a.name));
  let n = g.areas.filter((a) => a.kind === "pot").length + 1;
  while (names.has("Pot " + n)) n++;
  const pot: Area = {
    id: uid("pot"), code: "P" + n, name: "Pot " + n, kind: "pot", shape: potShape(c, "round", sizeIn), raisedHeightIn: Math.round(sizeIn * 0.875),
    pot: { shape: "round", sizeIn, color: POT_COLORS[0][0] }, activeFrom: year,
  };
  g.areas.push(pot);
  return pot;
}

/** Put a placed plant in a pot: `potId`, or a new pot around it, sized to the plant. Returns the pot's id. */
export function putInPot(g: Garden, year: number, placementId: string, potId?: string): string | undefined {
  const s = season(g, year), p = s?.placements.find((x) => x.id === placementId);
  const pt = p && plantMap(g).get(p.plantTypeId);
  if (!s || !p || !pt) return undefined;
  if (!potId) {
    const size = Math.max(10, Math.min(30, Math.round(footprintIn(p, pt) * 0.7) * 2)); // ~70% of its spread, whole 2"
    p.areaId = addPotAt(g, year, p.at, size).id;
    return p.areaId;
  }
  const pot = g.areas.find((a) => a.id === potId);
  if (!pot) return undefined;
  // beside whatever is already in there
  const m = areaMetrics(pot), n = s.placements.filter((x) => x.areaId === potId && x.id !== p.id).length;
  const r = n ? Math.min(m.w, m.h) * 0.28 : 0, a = n * 2.4;
  p.at = round1({ x: m.center.x + Math.cos(a) * r, y: m.center.y + Math.sin(a) * r });
  p.areaId = potId;
  return potId;
}
export const POT_COLORS: [string, string][] = [
  ["#b5653f", "Terracotta"], ["#d8cfc0", "Cream"], ["#4f6d7a", "Slate blue"], ["#2f3a36", "Charcoal"],
  ["#6f8f5e", "Sage"], ["#1f4e79", "Cobalt"], ["#a8463b", "Red glaze"], ["#f1efe9", "White"],
];

// ---------- clusters ----------
/** Plants that grow as drifts: a count of them is drawn as that many plants, not one bigger one. */
export const clusters = (pt: PlantType) => !["tree", "shrub", "vine"].includes(formOf(pt));
/** Centre-to-centre spacing inside a drift (bulbs go in closer than their leaves spread). */
export const clusterSpacing = (pt: PlantType) => Math.max(3, pt.spreadIn * 0.8);

/** Where each plant of a drift sits, relative to the placement point (inches). A loose sunflower-seed spiral. */
export function clusterSpots(n: number, spacingIn: number, seed: string): Pt[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  const rnd = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const r = spacingIn * 0.56 * Math.sqrt(i + (n > 1 ? 0.5 : 0)), a = i * 2.39996 + rnd() * 0.5;
    const j = spacingIn * 0.18;
    out.push({ x: Math.cos(a) * r + (rnd() - 0.5) * j, y: Math.sin(a) * r + (rnd() - 0.5) * j });
  }
  return out;
}
/** How many plants a placement stands for (and is drawn as). */
export const plantCount = (p: Placement, pt: PlantType) => (clusters(pt) ? Math.max(1, p.count ?? 1) : 1);
/** Radius the whole placement covers, inches. */
export function footprintIn(p: Placement, pt: PlantType) {
  const n = plantCount(p, pt);
  if (n <= 1) return pt.spreadIn / 2;
  return clusterSpacing(pt) * 0.56 * Math.sqrt(n - 0.5) + pt.spreadIn / 2;
}
