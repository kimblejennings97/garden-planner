// Planting calendar + growth phases. Month precision (1–12), with an optional week on plantings.
// Zone 7a (Springdale, AR): last frost ~mid-April, first frost ~late October.
import type { Phase, Placement, PlantCalendar, PlantType } from "./types";
import { CATALOG } from "./data/catalog";

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (m: number) => MONTHS[(((m - 1) % 12) + 12) % 12];

/** "March" / "March wk 2" */
export const fmtPlantDate = (m?: number, w?: number) => (m ? `${MONTHS_LONG[m - 1]}${w ? ` wk ${w}` : ""}` : "—");

/** "Apr–May", "Mar, Sep" */
export function fmtMonths(ms: number[]): string {
  const s = [...new Set(ms)].sort((a, b) => a - b);
  const runs: [number, number][] = [];
  for (const m of s) {
    const last = runs[runs.length - 1];
    if (last && m === last[1] + 1) last[1] = m;
    else runs.push([m, m]);
  }
  return runs.map(([a, b]) => (a === b ? monthName(a) : `${monthName(a)}–${monthName(b)}`)).join(", ") || "—";
}

// ---------------------------------------------------------------- defaults
type A = [plantMonths: number[], toBloom: number, bloomFor: number, frostTender?: boolean];
type P = [plantMonths: number[], up: number, bloom: number, bloomFor: number, down: number, evergreen?: boolean];

const annual = ([plantMonths, toBloom, bloomFor, frostTender = true]: A): PlantCalendar => ({ plantMonths, toBloom, bloomFor, frostTender });
const perennial = ([plantMonths, up, bloom, bloomFor, down, evergreen]: P): PlantCalendar =>
  ({ plantMonths, toBloom: Math.max(1, bloom - up), bloomFor, up, bloom, down, ...(evergreen ? { evergreen } : {}) });

/** Built-in zone 7a defaults, by plant id. "Bloom" also means harvest (vegetables) or peak colour (foliage plants). */
export const DEFAULT_CALENDARS: Record<string, PlantCalendar> = {
  // warm-season vegetables: transplant/sow after last frost
  tomato: annual([[4, 5], 2, 4]),
  jalapeno: annual([[5], 2, 3]),
  serrano: annual([[5], 2, 3]),
  ghost_pepper: annual([[5], 3, 2]),
  bell_purple: annual([[5], 2, 3]),
  pole_bean: annual([[5, 6, 7], 2, 2]),
  hyacinth_bean: annual([[5], 3, 3]),
  cucumber: annual([[5, 6], 2, 2]),
  spaghetti_squash: annual([[5, 6], 2, 3]),
  pumpkin: annual([[6], 2, 3]),
  patty_pan: annual([[5, 6], 2, 3]),
  bottle_gourd: annual([[5], 3, 2]),
  malabar_spinach: annual([[5], 2, 3]),
  basil: annual([[5], 2, 3]),
  dill: annual([[4, 5], 2, 2]),
  // cool-season: spring and fall, shrug off light frost
  radish: annual([[3, 4, 9], 1, 1, false]),
  lettuce: annual([[3, 9], 1, 2, false]),
  snapdragon: annual([[3, 4], 2, 3, false]),
  // annual flowers
  marigold: annual([[5], 1, 5]),
  sunflower: annual([[5, 6], 2, 2]),
  wildflower_mix: annual([[3, 4], 2, 4, false]),
  mixed_flowers: annual([[5], 1, 5]),
  coleus: annual([[5], 2, 3]),
  sweet_potato_vine: annual([[5], 2, 3]),
  moonflower: annual([[5], 3, 2]),
  morning_glory: annual([[5], 2, 3]),
  // perennials: [plant months], up, bloom, bloomFor, down
  dahlia: perennial([[4, 5], 5, 7, 4, 11]),
  canna: perennial([[4, 5], 5, 7, 3, 11]),
  canna_yellow: perennial([[4, 5], 5, 7, 3, 11]),
  hollyhock: perennial([[3, 4, 9], 3, 6, 2, 11]),
  rose_mallow: perennial([[4, 5], 5, 7, 2, 11]),
  lily: perennial([[3, 4, 10], 4, 6, 2, 10]),
  tulip: perennial([[10, 11], 2, 4, 1, 6]),
  daffodil: perennial([[10, 11], 2, 3, 1, 6]),
  crocus: perennial([[10], 2, 2, 1, 4]),
  strawberry: perennial([[3, 4], 3, 5, 1, 12]),
  milkweed: perennial([[4, 5], 5, 6, 2, 11]),
  bee_balm: perennial([[4, 5], 4, 6, 2, 11]),
  black_eyed_susan: perennial([[4, 5], 4, 6, 3, 11]),
  spider_plant: perennial([[5], 5, 7, 2, 10]),
  balloon_flower: perennial([[4, 5], 5, 6, 3, 11]),
  purple_shamrock: perennial([[4, 5], 4, 5, 4, 11]),
  red_clover: perennial([[3, 9], 3, 5, 3, 12]),
  nandina: perennial([[3, 4, 10], 1, 5, 1, 13, true]),
  crape_myrtle: perennial([[3, 4, 10], 4, 7, 3, 11]),
  redbud: perennial([[3, 10], 3, 3, 1, 11]),
  shrub_clump: perennial([[3, 4], 4, 13, 0, 11]),
};

/**
 * Weeks from sowing indoors to planting out, for a greenhouse with grow lights and heat mats
 * (a little quicker than seed-packet times). 0 = sow straight outside. Missing = can't really
 * be grown from seed (bulbs, tubers, slips, shrubs, trees): buy a start.
 */
export const INDOOR_WEEKS: Record<string, number> = {
  tomato: 6, jalapeno: 8, serrano: 8, bell_purple: 8, ghost_pepper: 10,
  pole_bean: 0, hyacinth_bean: 4, cucumber: 3, spaghetti_squash: 3, pumpkin: 3, patty_pan: 3, bottle_gourd: 4,
  malabar_spinach: 5, basil: 5, dill: 0, radish: 0, lettuce: 4,
  snapdragon: 8, marigold: 5, sunflower: 3, wildflower_mix: 0, mixed_flowers: 5, coleus: 8,
  moonflower: 4, morning_glory: 3,
  hollyhock: 8, milkweed: 8, bee_balm: 8, black_eyed_susan: 8, balloon_flower: 8, red_clover: 0,
};
export const GENERIC_INDOOR_WEEKS = 6;
// the zone 7a plant catalog brings its own calendars
for (const c of CATALOG) {
  DEFAULT_CALENDARS[c.pt.id] ??= c.cal;
  if (c.indoor != null) INDOOR_WEEKS[c.pt.id] ??= c.indoor;
}

/** The calendar a plant uses: its own edits, else the built-in default, else a generic guess. */
export function calendarFor(pt: PlantType): PlantCalendar {
  if (pt.calendar) return pt.calendar;
  const base = DEFAULT_CALENDARS[pt.id] ?? (pt.perennial ? perennial([[4, 5], 4, 6, 2, 11]) : annual([[5], 2, 3]));
  return pt.id in INDOOR_WEEKS ? { ...base, indoorWeeks: INDOOR_WEEKS[pt.id] } : base;
}

/** Can this plant reasonably be started from seed? */
export const seedable = (pt: PlantType) => calendarFor(pt).indoorWeeks != null || !(pt.id in DEFAULT_CALENDARS);
export const indoorWeeksOf = (pt: PlantType) => calendarFor(pt).indoorWeeks ?? GENERIC_INDOOR_WEEKS;

// ---------------------------------------------------------------- weeks (4 per month)
export interface MW { m: number; w?: number }
const wIdx = (d: MW) => (d.m - 1) * 4 + ((d.w ?? 2) - 1); // no week = mid-month
const fromIdx = (i: number): MW => { const j = Math.max(0, i); return { m: Math.floor(j / 4) + 1, w: (j % 4) + 1 }; };

/** Seed plantings: when it's sown indoors (its own date, else worked back from the plant-out date). */
export function sowOf(p: Placement, pt: PlantType): MW | undefined {
  if (p.source !== "seed") return undefined;
  if (p.sowMonth) return { m: p.sowMonth, w: p.sowWeek };
  const pm = plantMonthOf(p, pt);
  if (!pm) return undefined;
  return suggestedSow(pt, { m: pm, w: p.plantWeek });
}
export function suggestedSow(pt: PlantType, plant: MW): MW {
  const wk = indoorWeeksOf(pt);
  return wk === 0 ? plant : fromIdx(wIdx(plant) - wk);
}
/** Weeks between sowing and planting out (for the panel's "x weeks indoors"). */
export const weeksBetween = (a: MW, b: MW) => wIdx(b) - wIdx(a);

/** Month this planting goes in: its own, else the plant's first recommended month (annuals only). */
export function plantMonthOf(p: Placement, pt: PlantType): number | undefined {
  if (p.plantMonth) return p.plantMonth;
  return pt.perennial ? undefined : calendarFor(pt).plantMonths[0];
}

/** Months the bloom / harvest is expected for this planting. */
export function bloomMonths(p: Placement, pt: PlantType): number[] {
  const out: number[] = [];
  for (let m = 1; m <= 12; m++) if (autoPhase(p, pt, m) === "bloom") out.push(m);
  return out;
}

// ---------------------------------------------------------------- phases
function establishedPhase(c: PlantCalendar, m: number): Phase {
  const up = c.up ?? 4, bloom = c.bloom ?? 6, down = c.down ?? 11;
  if (c.bloomFor > 0 && m >= bloom && m < bloom + c.bloomFor) return "bloom";
  if (c.evergreen) return "growing";
  if (m < up || m >= down) return "dormant";
  if (m === up) return "young";
  if (m < bloom) return "growing";
  return m >= down - 1 ? "fading" : "growing";
}

/** Phase worked out from the month (ignores any manual override). */
export function autoPhase(p: Placement, pt: PlantType, m: number): Phase {
  const c = calendarFor(pt);
  const pm = plantMonthOf(p, pt);
  const sow = sowOf(p, pt);
  if (sow && pm && m >= sow.m && m < pm) return "indoors";
  if (pt.perennial) {
    if (!pm) return establishedPhase(c, m); // already established
    if (m < pm) return "not_yet";
    if (m === pm) return "planted";
    const ph = establishedPhase(c, m);
    // first year: no bloom that would have started before it was planted
    if (ph === "bloom" && (c.bloom ?? 6) <= pm) return "growing";
    if (ph === "dormant" && m > pm && m < (c.down ?? 11)) return "young";
    return ph;
  }
  if (!pm) return "growing";
  if (m < pm) return "not_yet";
  const d = m - pm;
  if (d === 0) return "planted";
  if (c.frostTender && m >= 11) return "gone";
  if (d < c.toBloom) return d === 1 ? "young" : "growing";
  if (d < c.toBloom + c.bloomFor) return "bloom";
  if (d < c.toBloom + c.bloomFor + 1) return "fading";
  return "gone";
}

export function phaseOf(p: Placement, pt: PlantType, m: number): Phase {
  return p.phase ?? autoPhase(p, pt, m);
}

export const PHASES: Phase[] = ["not_yet", "indoors", "planted", "young", "growing", "bloom", "fading", "dormant", "gone"];
export const PHASE_LABEL: Record<Phase, string> = {
  not_yet: "Not planted yet",
  indoors: "Seedling (indoor greenhouse)",
  planted: "Just planted",
  young: "Young",
  growing: "Growing",
  bloom: "Blooming / harvest",
  fading: "Fading",
  dormant: "Dormant",
  gone: "Gone for the year",
};
/** Colours used for phase bars in the calendar. */
export const PHASE_COLOR: Record<Phase, string> = {
  not_yet: "transparent",
  indoors: "#b39ddb",
  planted: "#a5d6a7",
  young: "#81c784",
  growing: "#43a047",
  bloom: "#ec407a",
  fading: "#bcaaa4",
  dormant: "#d7ccc8",
  gone: "transparent",
};

/** How big the plant is drawn (fraction of full spread / height). */
export const PHASE_SCALE: Record<Phase, number> = {
  not_yet: 1, indoors: 1, planted: 0.25, young: 0.45, growing: 0.8, bloom: 1, fading: 0.9, dormant: 0.35, gone: 1,
};

/** True when nothing is in the ground: drawn as a faint outline so it stays editable. */
export const isGhost = (ph: Phase) => ph === "not_yet" || ph === "gone" || ph === "indoors";

const LEAF = [91, 143, 58], TAN = [161, 136, 127], BROWN = [141, 110, 99];
function hex(c: string): number[] {
  const h = c.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(",")})`;

/** Colour for a plant in a given phase: green while growing, its own colour in bloom, tan/brown fading. */
export function phaseColor(base: string | undefined, ph: Phase): string {
  const c = hex(base ?? "#66bb6a");
  switch (ph) {
    case "planted": case "young": return mix(c, LEAF, 0.85);
    case "growing": return mix(c, LEAF, 0.6);
    case "bloom": return mix(c, c, 0);
    case "fading": return mix(c, TAN, 0.65);
    case "dormant": return mix(c, BROWN, 0.85);
    default: return mix(c, c, 0);
  }
}

// ---------------------------------------------------------------- what to plant now
export type NowHow = "sow_indoors" | "direct_sow" | "plant_out" | "buy_plant";
export interface NowItem { pt: PlantType; how: NowHow; note: string }

/** Plants you clear rather than plant. */
const NOT_PLANTED = new Set(["shrub_clump"]);

/** What the plant library says to sow / plant in month `m` (zone 7a). */
export function whatToPlant(plants: PlantType[], m: number): NowItem[] {
  const out: NowItem[] = [];
  for (const pt of plants) {
    if (NOT_PLANTED.has(pt.id)) continue;
    const cal = calendarFor(pt);
    const wk = cal.indoorWeeks;
    const inWindow = cal.plantMonths.includes(m);
    if (wk != null && wk > 0) {
      const pm = cal.plantMonths.find((p) => suggestedSow(pt, { m: p }).m === m);
      if (pm) out.push({ pt, how: "sow_indoors", note: `plant out ${MONTHS_LONG[pm - 1]} · about ${wk} wks indoors` });
    }
    if (!inWindow) continue;
    if (wk === 0) out.push({ pt, how: "direct_sow", note: "sow straight in the ground" });
    else if (wk != null) out.push({ pt, how: "plant_out", note: `seedlings you started, or bought starts · window ${fmtMonths(cal.plantMonths)}` });
    else out.push({ pt, how: "buy_plant", note: `${pt.perennial ? "comes back every year" : "annual"} · window ${fmtMonths(cal.plantMonths)}` });
  }
  return out.sort((a, b) => a.pt.name.localeCompare(b.pt.name));
}

/** A line of zone 7a advice for each month. */
export const MONTH_NOTES: Record<number, string> = {
  1: "Planning month: order seeds and check the grow lights and heat mats.",
  2: "Start peppers and other slow seeds indoors. Last frost is still about 8 weeks away.",
  3: "Cool-season crops can go out. Start tomatoes indoors. Frost is still likely.",
  4: "Average last frost is around mid-April. Hold tender plants until nights stay above 50°F.",
  5: "Main warm-season planting month: tomatoes, peppers, squash, beans and summer flowers.",
  6: "Sow more beans and cucumbers for a second crop. Mulch and water deeply as the heat builds.",
  7: "Hot and dry: water early in the day and watch for squash bugs.",
  8: "Start fall lettuce indoors. Keep harvesting so plants keep producing.",
  9: "Fall planting: lettuce, radish, clover. Divide crowded perennials.",
  10: "First frost is around late October. Plant spring bulbs, shrubs and trees.",
  11: "Finish planting bulbs. Clean up spent plants and mulch the beds.",
  12: "Rest month: look back at this year's results and plan next year.",
};
