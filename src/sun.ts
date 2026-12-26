import * as SunCalc from "suncalc";
import type { Area, Garden, Pt } from "./types";
import { bbox, pointInPolygon } from "./geometry";
import { areaPolygon, isActive } from "./model";

export interface SunPos { alt: number; az: number; up: boolean } // radians; az from south, + toward west

const DEFAULT_SITE = { lat: 36.19, lon: -94.13 };
const site = (g: Garden) => g.site ?? DEFAULT_SITE;

export function sunAt(g: Garden, date: Date): SunPos {
  const { lat, lon } = site(g);
  // suncalc 2.x returns degrees, azimuth clockwise from north
  const p = SunCalc.getPosition(date, lat, lon);
  const alt = (p.altitude * Math.PI) / 180;
  const az = ((p.azimuth - 180) * Math.PI) / 180; // from south, + toward west
  return { alt, az, up: alt > 0.005 };
}

export function sunTimes(g: Garden, day: Date) {
  const { lat, lon } = site(g);
  const t = SunCalc.getTimes(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12), lat, lon);
  const ok = (d: Date | null) => d ?? new Date(NaN); // polar day/night: no sunrise
  return { rise: ok(t.sunrise), set: ok(t.sunset), noon: ok(t.solarNoon) };
}

/** Deciduous trees are in leaf roughly April–October (zone 7a). */
export const leafOn = (d: Date) => d.getMonth() >= 3 && d.getMonth() <= 9;

/** Unit vector (in lot coords, +x east, +y south) pointing from an object to its shadow. */
export const shadowDir = (s: SunPos): Pt => ({ x: Math.sin(s.az), y: -Math.cos(s.az) });
/** Unit vector pointing toward the sun (for the on-map sun marker). */
export const towardSun = (s: SunPos): Pt => ({ x: -Math.sin(s.az), y: Math.cos(s.az) });

/** A shadow polygon. `density` 1 = full shade, 0.35 = bare branches, etc. */
export interface Shade { pts: Pt[]; density: number; box: ReturnType<typeof bbox> }

const MAX_SHADOW = 2400; // inches; clamp near sunrise/sunset

function prism(outline: Pt[], h: number, s: SunPos, closed: boolean, density = 1): Shade[] {
  const len = Math.min(MAX_SHADOW, h / Math.tan(s.alt));
  const d = shadowDir(s);
  const off = (p: Pt) => ({ x: p.x + d.x * len, y: p.y + d.y * len });
  const moved = outline.map(off);
  const polys: Pt[][] = [];
  if (closed) { polys.push(outline, moved); }
  const n = outline.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = outline[i], b = outline[(i + 1) % n];
    polys.push([a, b, moved[(i + 1) % n], moved[i]]);
  }
  return polys.map((pts) => ({ pts, density, box: bbox(pts) }));
}

function ellipse(c: Pt, along: Pt, a: number, b: number, density: number): Shade {
  const pts: Pt[] = [];
  const perp = { x: -along.y, y: along.x };
  for (let i = 0; i < 28; i++) {
    const t = (i / 28) * Math.PI * 2;
    const u = Math.cos(t) * a, v = Math.sin(t) * b;
    pts.push({ x: c.x + along.x * u + perp.x * v, y: c.y + along.y * u + perp.y * v });
  }
  return { pts, density, box: bbox(pts) };
}

/** Every shadow on the ground at this moment. */
export function shadows(g: Garden, s: SunPos, date: Date): Shade[] {
  if (!s.up) return [];
  const out: Shade[] = [];
  for (const st of g.structures) {
    if (st.heightIn < 12 || st.kind === "trellis_arch" || st.kind === "driveway" || st.kind === "porch") continue;
    if (st.item && !st.item.startsWith("shed")) continue; // furniture
    out.push(...prism(st.outline, st.heightIn, s, true));
  }
  for (const f of g.lot.fences) {
    // chain-link lets most light through
    out.push(...prism(f.points, f.heightIn, s, false, f.kind === "chainlink" ? 0.15 : 1));
  }
  const d = shadowDir(s);
  const k = 1 / Math.tan(s.alt);
  const leaves = leafOn(date);
  for (const t of g.trees) {
    const base = t.canopyHeight * 0.3; // bottom of the crown
    const rv = (t.canopyHeight - base) / 2; // vertical radius of the crown
    const hc = base + rv; // crown centre height
    const dens = !t.deciduous || leaves ? 0.85 : 0.3;
    const shift = Math.min(MAX_SHADOW, hc * k);
    const a = Math.min(MAX_SHADOW, Math.sqrt(t.canopyRadius ** 2 + (rv * k) ** 2));
    out.push(ellipse({ x: t.trunk.x + d.x * shift, y: t.trunk.y + d.y * shift }, d, a, t.canopyRadius, dens));
    // trunk
    const tl = Math.min(MAX_SHADOW, base * k), w = Math.max(6, t.canopyRadius / 30);
    const pp = { x: -d.y * w, y: d.x * w };
    const tp = [
      { x: t.trunk.x + pp.x, y: t.trunk.y + pp.y }, { x: t.trunk.x - pp.x, y: t.trunk.y - pp.y },
      { x: t.trunk.x - pp.x + d.x * tl, y: t.trunk.y - pp.y + d.y * tl }, { x: t.trunk.x + pp.x + d.x * tl, y: t.trunk.y + pp.y + d.y * tl },
    ];
    out.push({ pts: tp, density: 1, box: bbox(tp) });
  }
  return out;
}

/** Fraction of direct sun reaching a point (1 = full sun). */
export function lightAt(p: Pt, shades: Shade[]): number {
  let light = 1;
  for (const s of shades) {
    const b = s.box;
    if (p.x < b.minX || p.x > b.maxX || p.y < b.minY || p.y > b.maxY) continue;
    if (pointInPolygon(p, s.pts)) {
      light *= 1 - s.density;
      if (light < 0.01) return 0;
    }
  }
  return light;
}

const STEP_MIN = 15;

/** Moments through the day (every 15 min) with their shadows, for sun-hour sums. */
export function dayShadows(g: Garden, day: Date) {
  const { rise, set } = sunTimes(g, day);
  const frames: Shade[][] = [];
  if (isNaN(rise.getTime()) || isNaN(set.getTime())) return { frames, hoursPerFrame: STEP_MIN / 60 };
  for (let t = rise.getTime() + (STEP_MIN / 2) * 60000; t < set.getTime(); t += STEP_MIN * 60000) {
    const date = new Date(t);
    const s = sunAt(g, date);
    if (s.up) frames.push(shadows(g, s, date));
  }
  return { frames, hoursPerFrame: STEP_MIN / 60 };
}

export function sunHoursAt(p: Pt, day: ReturnType<typeof dayShadows>): number {
  let h = 0;
  for (const f of day.frames) h += lightAt(p, f) * day.hoursPerFrame;
  return h;
}

function samplePoints(a: Area): Pt[] {
  const poly = areaPolygon(a);
  const b = bbox(poly);
  const step = Math.max(6, Math.sqrt((b.w * b.h) / 40));
  const pts: Pt[] = [];
  for (let x = b.minX + step / 2; x < b.maxX; x += step)
    for (let y = b.minY + step / 2; y < b.maxY; y += step) if (pointInPolygon({ x, y }, poly)) pts.push({ x, y });
  if (!pts.length) pts.push({ x: b.minX + b.w / 2, y: b.minY + b.h / 2 });
  return pts;
}

export interface AreaSun { avg: number; min: number; max: number }

/** Average / min / max sun hours over each active bed for one day. */
export function areaSunHours(g: Garden, year: number, day: ReturnType<typeof dayShadows>): Map<string, AreaSun> {
  const res = new Map<string, AreaSun>();
  for (const a of g.areas) {
    if (!isActive(a, year)) continue;
    const hs = samplePoints(a).map((p) => sunHoursAt(p, day));
    res.set(a.id, { avg: hs.reduce((s, x) => s + x, 0) / hs.length, min: Math.min(...hs), max: Math.max(...hs) });
  }
  return res;
}

export const sunClass = (h: number) => (h >= 6 ? "full sun" : h >= 3 ? "part sun" : "shade");

/** Colour ramp for the heat map: shade (blue) → part (teal) → full (yellow/orange). */
export function heatColor(h: number): string {
  const stops: [number, [number, number, number]][] = [[0, [57, 73, 171]], [3, [38, 166, 154]], [6, [253, 216, 53]], [9, [251, 140, 0]]];
  const x = Math.max(0, Math.min(9, h));
  for (let i = 1; i < stops.length; i++) {
    const [h1, c1] = stops[i];
    const [h0, c0] = stops[i - 1];
    if (x <= h1) {
      const t = (x - h0) / (h1 - h0);
      const c = c0.map((v, k) => Math.round(v + (c1[k] - v) * t));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return "rgb(251,140,0)";
}

export const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
