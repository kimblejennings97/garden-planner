// Placing furniture and sheds, and checking how they fit.
import type { Garden, Pt, Structure } from "./types";
import { bbox, pointInPolygon, rotatePt, round1 } from "./geometry";
import { areaPolygon, groundAt, isActive, uid } from "./model";
import { fmtLen } from "./format";
import { ITEM_BY_ID, ITEM_SETS, type Item } from "./data/items";

export const itemOf = (st: Structure): Item | undefined => (st.item ? ITEM_BY_ID.get(st.item) : undefined);
export const isShed = (st: Structure) => itemOf(st)?.group === "Sheds";
const mid = (pts: Pt[]): Pt => { const b = bbox(pts); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };

/** Four corners, back edge first, turned clockwise by `deg` (0 = front faces south, 90 = west, 270 = east). */
export const itemRect = (c: Pt, w: number, d: number, deg: number): Pt[] =>
  [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => round1(rotatePt({ x: c.x + x / 2, y: c.y + y / 2 }, c, deg)));

/** Its own width, depth, turn and centre, whichever way it faces. */
export function itemFrame(st: Structure) {
  const [a, b, , d] = st.outline;
  return { w: Math.hypot(b.x - a.x, b.y - a.y), d: Math.hypot(d.x - a.x, d.y - a.y), deg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, c: mid(st.outline) };
}
/** Resize without moving the middle of its back edge (so it stays against the wall). */
export function resizeItem(st: Structure, w: number, d: number) {
  const f = itemFrame(st), [a, b] = st.outline, back = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  st.outline = itemRect(rotatePt({ x: back.x, y: back.y + d / 2 }, back, f.deg), w, d, f.deg);
}

/** Do two outlines overlap (more than just touching)? */
export function overlaps(a: Pt[], b: Pt[]): boolean {
  const c = mid(a), s = a.map((p) => ({ x: c.x + (p.x - c.x) * 0.97, y: c.y + (p.y - c.y) * 0.97 }));
  if (pointInPolygon(c, b) || s.some((p) => pointInPolygon(p, b)) || b.some((p) => pointInPolygon(p, s))) return true;
  const o = (p: Pt, q: Pt, r: Pt) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  return s.some((p, i) => { const q = s[(i + 1) % s.length]; return b.some((r, j) => { const t = b[(j + 1) % b.length]; return o(p, q, r) * o(p, q, t) < 0 && o(r, t, p) * o(r, t, q) < 0; }); });
}

const patioOf = (g: Garden) => g.structures.find((s) => s.kind === "patio");
const padOf = (g: Garden) => g.structures.find((s) => s.id === "shed_pad") ?? g.structures.find((s) => s.kind === "slab");
export const onPatio = (g: Garden, st: Structure) => { const p = patioOf(g); return !!p && pointInPolygon(mid(st.outline), p.outline); };

/** Height (inches) of whatever it stands on: the porch floor, a slab, or the ground. */
export function floorAt(g: Garden, p: Pt): number {
  const on = g.structures.find((s) => (s.kind === "patio" || s.kind === "porch" || s.kind === "slab") && pointInPolygon(p, s.outline));
  return groundAt(g, p) + (!on ? 0 : on.kind === "patio" ? 4 : on.heightIn);
}

/** The strip in front of a door that should stay clear. */
function doorway(st: Structure): Pt[] {
  const [a, b, c, d] = st.outline, l = Math.hypot(d.x - a.x, d.y - a.y) || 1, k = 28 / l;
  return [d, c, { x: c.x + (c.x - b.x) * k, y: c.y + (c.y - b.y) * k }, { x: d.x + (d.x - a.x) * k, y: d.y + (d.y - a.y) * k }];
}

const make = (item: Item, c: Pt, deg: number): Structure => ({
  id: uid("i"), kind: "other", item: item.id, label: item.name, heightIn: item.h, color: item.color, ...(item.base ? { baseIn: item.base } : {}), outline: itemRect(c, item.w, item.d, deg),
});

/** Slide a shed onto the pad: centred if it fits, otherwise growing north and west, away from the beds and the ramp. */
function ontoPad(g: Garden, st: Structure) {
  const pad = padOf(g);
  if (!pad) return;
  const p = bbox(pad.outline), b = bbox(st.outline);
  const x = b.w <= p.w ? (p.minX + p.maxX - b.w) / 2 : p.maxX - b.w, y = b.h <= p.h ? (p.minY + p.maxY - b.h) / 2 : p.maxY - b.h;
  st.outline = st.outline.map((q) => round1({ x: q.x + x - b.minX, y: q.y + y - b.minY }));
}

/** Add one piece where it makes sense: sheds on the pad, the rest in a free spot on the porch. Returns its id. */
export function addItem(g: Garden, itemId: string, fallback: Pt): string {
  const item = ITEM_BY_ID.get(itemId)!;
  const shed = item.group === "Sheds", patio = patioOf(g), home = shed ? padOf(g) : patio;
  const c = home ? mid(home.outline) : fallback;
  const st = make(item, c, shed ? 270 : 90);
  if (shed) ontoPad(g, st);
  else if (patio && !item.flat) {
    const b = bbox(patio.outline), s = bbox(st.outline);
    const taken = g.structures.filter((x) => x.item && !itemOf(x)?.flat).flatMap((x) => (x.item === "sliding_door" ? [x.outline, doorway(x)] : [x.outline]));
    let best: { p: Pt; d: number } | undefined;
    for (let x = b.minX + s.w / 2; x <= b.maxX - s.w / 2; x += 4) for (let y = b.minY + s.h / 2; y <= b.maxY - s.h / 2; y += 4) {
      const d = Math.hypot(x - c.x, y - c.y);
      if (best && d >= best.d) continue;
      const o = st.outline.map((q) => ({ x: q.x + x - c.x, y: q.y + y - c.y }));
      if (!taken.some((t) => overlaps(o, t))) best = { p: { x, y }, d };
    }
    if (best) st.outline = itemRect(best.p, item.w, item.d, 90);
  }
  // rugs go under everything else
  const at = item.flat ? g.structures.findIndex((x) => x.item && !itemOf(x)?.flat) : -1;
  if (at >= 0) g.structures.splice(at, 0, st); else g.structures.push(st);
  return st.id;
}
/** Add a whole arrangement to the porch. Returns the ids. */
export function addItemSet(g: Garden, setId: string, fallback: Pt): string[] {
  const set = ITEM_SETS.find((s) => s.id === setId)!, patio = patioOf(g), b = patio ? bbox(patio.outline) : { minX: fallback.x - 60, minY: fallback.y - 74 };
  const made = set.pieces.map(([id, x, y, deg]) => make(ITEM_BY_ID.get(id)!, { x: b.minX + x, y: b.minY + y }, deg));
  g.structures.push(...made);
  return made.map((m) => m.id);
}
/** Turn a placed piece into a different one, facing the same way in the same spot. */
export function swapItem(g: Garden, id: string, itemId: string) {
  const st = g.structures.find((x) => x.id === id), item = ITEM_BY_ID.get(itemId);
  if (!st || !item) return;
  const pad = padOf(g), wasOnPad = !!pad && overlaps(st.outline, pad.outline);
  if (st.label === itemOf(st)?.name) st.label = item.name;
  st.item = item.id; st.heightIn = item.h; st.color = item.color; st.baseIn = item.base;
  resizeItem(st, item.w, item.d);
  if (item.group === "Sheds" && wasOnPad) ontoPad(g, st);
}

/** Chairs tuck under tables, and a table can sit in the open corner of a sectional. */
function tucks(a: Structure, b: Structure): boolean {
  const table = (s: Structure) => itemOf(s)?.group === "Tables", seat = (s: Structure) => s.item === "dining_chair" || s.item === "sectional";
  return (table(a) && seat(b)) || (table(b) && seat(a));
}

/** How a placed piece fits: `ok` lines and things to know. */
export function fitNotes(g: Garden, st: Structure, year: number): { ok: boolean; text: string }[] {
  const item = itemOf(st);
  if (!item || item.group === "Fixtures") return [];
  const out: { ok: boolean; text: string }[] = [], b = bbox(st.outline), shed = item.group === "Sheds";
  const home = shed ? padOf(g) : onPatio(g, st) ? patioOf(g) : undefined;
  if (home && overlaps(st.outline, home.outline)) {
    const h = bbox(home.outline), name = shed ? "pad" : "porch";
    const past = ([["north", h.minY - b.minY], ["south", b.maxY - h.maxY], ["west", h.minX - b.minX], ["east", b.maxX - h.maxX]] as [string, number][]).filter(([, v]) => v > 0.5);
    if (!past.length) out.push({ ok: true, text: `Fits on the ${name}${shed ? `, with ${fmtLen(h.w - b.w)} to spare east–west and ${fmtLen(h.h - b.h)} north–south` : ""}.` });
    else {
      const on = Math.max(0, Math.min(b.maxX, h.maxX) - Math.max(b.minX, h.minX)) * Math.max(0, Math.min(b.maxY, h.maxY) - Math.max(b.minY, h.minY));
      out.push({ ok: false, text: `Goes past the ${name}: ${past.map(([s, v]) => `${fmtLen(Math.round(v))} to the ${s}`).join(", ")}.${shed ? ` About ${Math.ceil((b.w * b.h - on) / 144)} sq ft of new concrete under it.` : ""}` });
    }
  }
  if (shed) {
    const north = Math.min(...g.lot.fences.flatMap((f) => f.points.every((p) => p.y < 24) ? f.points.map((p) => p.y) : []));
    if (Number.isFinite(north)) out.push({ ok: b.minY - north >= 24, text: `${fmtLen(Math.max(0, Math.round(b.minY - north)))} from the north fence.` });
  }
  if (item.flat) return out;
  const hits = [
    ...g.structures.filter((x) => x.id !== st.id && !tucks(st, x) && !itemOf(x)?.flat && x.item !== "sliding_door" && !["patio", "porch", "slab", "driveway", "step"].includes(x.kind) && overlaps(st.outline, x.outline)).map((x) => x.label ?? x.kind),
    ...g.areas.filter((a) => isActive(a, year) && overlaps(st.outline, areaPolygon(a))).map((a) => (a.kind === "pot" ? a.name : `bed ${a.code}`)),
    ...g.trees.filter((t) => t.canopyHeight >= 240 && overlaps(st.outline, itemRect(t.trunk, 40, 40, 0))).map((t) => `the ${t.name} trunk`),
  ];
  if (hits.length) out.push({ ok: false, text: `Overlaps ${[...new Set(hits)].join(", ")}.` });
  if (g.structures.some((x) => x.item === "sliding_door" && overlaps(st.outline, doorway(x)))) out.push({ ok: false, text: "In the way of the sliding door." });
  return out;
}
