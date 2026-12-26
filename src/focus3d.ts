// Where the 3D camera goes when something is selected: on the yard-centre side of it, looking
// outward (toward the fence or street), and inside the lot. All results in feet (x east, y up, z south).
import type { Garden, Pt, Selection } from "./types";
import { groundAt, plantMap, season, selPoints } from "./model";
import { bbox } from "./geometry";
import { onPatio } from "./items";

const FT = 1 / 12;
type V = [number, number, number];
const ROOF_PITCH = 5 / 12, EAVE = 1.25; // as drawn by HipRoof

/** The middle of the open yard around `p`: the back yard, the front yard, or whichever is closer for the side strips. */
function yardCentre(g: Garden, p: Pt): Pt {
  const mid = g.lot.depth / 2;
  const walls = g.structures.filter((s) => s.kind === "house" || s.kind === "garage").flatMap((s) => s.outline);
  if (!walls.length) return { x: g.lot.width / 2, y: mid };
  const b = bbox(walls);
  const back = { x: b.minX / 2, y: mid }, front = { x: (b.maxX + g.lot.width) / 2, y: mid };
  return p.x < (b.minX + b.maxX) / 2 ? back : front;
}

/** Is the straight line from the camera to the target cut by the house, the patio roof or a tree trunk? */
function blocked(g: Garden, cam: V, t: V, sel: Selection): boolean {
  const walls = g.structures.filter((s) => (s.kind === "house" || s.kind === "garage") && s.id !== sel.id);
  const b = walls.length ? bbox(walls.flatMap((s) => s.outline)) : null;
  const openRoof = sel.kind === "structure" && g.structures.some((s) => s.id === sel.id && s.item && onPatio(g, s)); // drawn without its roof then
  const eave = Math.max(0, ...walls.map((s) => s.heightIn)) * FT;
  for (let i = 0; i <= 60; i++) {
    const k = i / 60;
    const x = cam[0] + (t[0] - cam[0]) * k, y = cam[1] + (t[1] - cam[1]) * k, z = cam[2] + (t[2] - cam[2]) * k;
    if (b) {
      // how far in from the edge of the roof this point is
      const inside = Math.min(x - b.minX * FT, b.maxX * FT - x, z - b.minY * FT, b.maxY * FT - z);
      if (inside > 0 && y < eave) return true;
      if (inside > -EAVE && y >= eave - 0.5 && y < eave + (inside + EAVE) * ROOF_PITCH + 0.5) return true;
    }
    for (const s of g.structures) {
      if (s.kind !== "patio" || s.id === sel.id || openRoof) continue;
      const o = bbox(s.outline), h = s.heightIn * FT;
      if (x > o.minX * FT && x < o.maxX * FT && z > o.minY * FT && z < o.maxY * FT && Math.abs(y - h) < 1) return true;
    }
    for (const tr of g.trees) {
      if (sel.kind === "tree" && tr.id === sel.id) continue;
      const small = tr.canopyHeight < 240; // shrubby: the whole thing is in the way, not just a trunk
      const r = small ? tr.canopyRadius * FT * 0.8 : Math.max(0.35, (tr.canopyRadius * FT) / 18) + 0.4;
      if (y < tr.canopyHeight * FT * (small ? 1 : 0.4) && Math.hypot(x - tr.trunk.x * FT, z - tr.trunk.y * FT) < r) return true;
    }
  }
  return false;
}

/** `current`: the direction (x, z) from the target back to the camera now, used when there is no "outward". */
export function focusView(g: Garden, sel: Selection, year: number, current: [number, number]): { target: V; cam: V } | null {
  const pts = selPoints(g, sel, year);
  if (!pts.length) return null;
  const b = bbox(pts);
  const c: Pt = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  let tall = 0, wide = 0;
  if (sel.kind === "tree") {
    const t = g.trees.find((x) => x.id === sel.id);
    if (t) { tall = t.canopyHeight * FT; wide = t.canopyRadius * 2 * FT; }
  } else if (sel.kind === "placement") {
    const p = season(g, year)?.placements.find((x) => x.id === sel.id);
    const pt = p && plantMap(g).get(p.plantTypeId);
    if (pt) { tall = pt.heightIn * FT; wide = pt.spreadIn * FT; }
  } else if (sel.kind === "structure") tall = (g.structures.find((x) => x.id === sel.id)?.heightIn ?? 0) * FT;
  const target: V = [c.x * FT, groundAt(g, c) * FT + Math.max(1, tall * 0.4), c.y * FT];
  // porch furniture: stand back far enough to see the pieces around it
  const porchItem = sel.kind === "structure" && g.structures.some((s) => s.id === sel.id && s.item && onPatio(g, s));
  const size = Math.max(b.w * FT, b.h * FT, tall, wide, porchItem ? 11 : 4);
  const distance = Math.min(120, size * 1.25 + 5 + tall * 0.25);

  // stand toward the middle of the yard
  const yc = yardCentre(g, c);
  let dx = (yc.x - c.x) * FT, dz = (yc.y - c.y) * FT;
  if (Math.hypot(dx, dz) < 5 || (sel.kind === "structure" && size > 30)) [dx, dz] = current;
  // a shed with its doors open: stand in front of them, lower down, to see in
  const shed = sel.kind === "structure" ? g.structures.find((s) => s.id === sel.id && s.open) : undefined;
  if (shed) { const [p, , , q] = shed.outline; [dx, dz] = [q.x - p.x, q.y - p.y]; }
  const L = Math.hypot(dx, dz) || 1;
  const want = Math.atan2(dz / L, dx / L);
  const W = g.lot.width * FT, D = g.lot.depth * FT, PITCH = ((shed ? 17 : 32) * Math.PI) / 180;
  /** Camera at this compass angle, pulled in to stay on the lot (and raised to keep its distance). */
  const at = (a: number) => {
    const ux = Math.cos(a), uz = Math.sin(a);
    const rx = Math.abs(ux) < 1e-6 ? Infinity : ((ux > 0 ? W - 1.5 : 1.5) - target[0]) / ux;
    const rz = Math.abs(uz) < 1e-6 ? Infinity : ((uz > 0 ? D - 1.5 : 1.5) - target[2]) / uz;
    const full = distance * Math.cos(PITCH);
    const hor = Math.max(1, Math.min(full, rx, rz));
    const cam: V = [target[0] + ux * hor, target[1] + Math.sqrt(distance * distance - hor * hor), target[2] + uz * hor];
    return { cam, room: hor / full };
  };
  // the straight-out view if it's clear, else the nearest angle that is (and isn't nearly overhead)
  let best: V | null = null;
  for (const minRoom of [0.6, 0.3, 0]) {
    for (let i = 0; i <= 24 && !best; i++) {
      const o = at(want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12));
      if (o.room >= minRoom && !blocked(g, o.cam, target, sel)) best = o.cam;
    }
  }
  return { target, cam: best ?? at(want).cam };
}
