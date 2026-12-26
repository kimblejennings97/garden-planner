// Things you can stand in the yard to see how they'd look: porch furniture, sheds, doors.
// Sizes are typical ones for each kind; every placed piece can be set to the size of a real product.
//
// Each piece is built from simple parts in its own frame, in inches: x runs along its back edge,
// y is up from the floor, z runs from the back (-d/2) to the front (+d/2).

export type Part =
  | { k: "box" | "cyl"; p: [number, number, number]; s: [number, number, number]; c: string; r?: [number, number, number]; m?: "glass" | "metal" }
  /** An outline swept along x ("x": points are [z, y]) or along z ("z": points are [x, y]). */
  | { k: "sweep"; axis: "x" | "z"; pts: [number, number][]; from: number; to: number; c: string };

export type ItemGroup = "Seating" | "Tables" | "Porch extras" | "Sheds" | "Fixtures";
export interface Item {
  id: string; name: string; group: ItemGroup;
  w: number; d: number; h: number;
  color: string;
  /** Height of its bottom above the floor it stands on. */
  base?: number;
  /** Lies flat: other things can stand on it. */
  flat?: boolean;
  build: (w: number, d: number, h: number, c: string) => Part[];
}

const box = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string, r?: [number, number, number]): Part => ({ k: "box", p: [x, y, z], s: [sx, sy, sz], c, r });
/** Upright cylinder of diameter `dia` standing on height `y`. */
const post = (x: number, y: number, z: number, dia: number, h: number, c: string): Part => ({ k: "cyl", p: [x, y + h / 2, z], s: [dia, h, dia], c });
const CUSHION = "#e9e2d3", METAL = "#3b3d40";
/** Mix a hex colour toward black (k < 0) or white (k > 0). */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16), t = k < 0 ? 0 : 255, a = Math.abs(k);
  return "#" + [16, 8, 0].map((s) => Math.round(((n >> s) & 255) * (1 - a) + t * a).toString(16).padStart(2, "0")).join("");
}
const legs = (w: number, d: number, h: number, t: number, c: string): Part[] =>
  [-1, 1].flatMap((i) => [-1, 1].map((j) => box(i * (w / 2 - t / 2), h / 2, j * (d / 2 - t / 2), t, h, t, c)));

/** Deep-seat sofa or armchair with `n` seats. */
function sofa(n: number) {
  return (w: number, d: number, h: number, c: string): Part[] => {
    const arm = Math.min(4, w * 0.09), seat = 11, inner = w - arm * 2, cw = inner / n, back = 4;
    return [
      ...legs(w, d, 5, 2.5, shade(c, -0.25)),
      box(0, 7.5, 0, w, 5, d, c), box(0, h / 2 + 3, -d / 2 + back / 2, w, h - 6, back, c),
      ...[-1, 1].map((i) => box(i * (w / 2 - arm / 2), 15, 0, arm, 18, d, c)),
      ...Array.from({ length: n }, (_, i) => -inner / 2 + cw * (i + 0.5)).flatMap((x) => [
        box(x, seat + 2.5, back / 2, cw - 0.8, 5.5, d - back - 1, CUSHION),
        box(x, (seat + 5 + h) / 2 + 1, -d / 2 + back + 3, cw - 1.5, h - seat - 4, 5, CUSHION, [-0.16, 0, 0]),
      ]),
    ];
  };
}
/** L-shaped: the long run is along the back, the return comes forward on the left. */
const sectional = (w: number, d: number, h: number, c: string): Part[] => {
  const t = Math.min(30, d * 0.45, w * 0.4), n = Math.max(2, Math.round(w / 28)), m = Math.max(1, Math.round((d - t) / 28));
  const cw = (w - 4) / n, cd = (d - t) / m;
  return [
    box(0, 7, -d / 2 + t / 2, w, 9, t, c), box(-w / 2 + t / 2, 7, t / 2, t, 9, d - t, c),
    box(0, h / 2 + 2, -d / 2 + 2, w, h - 4, 4, c), box(-w / 2 + 2, h / 2 + 2, 0, 4, h - 4, d, c),
    ...Array.from({ length: n }, (_, i) => -w / 2 + 4 + cw * (i + 0.5)).flatMap((x) => [
      box(x, 14, -d / 2 + t / 2 + 2, cw - 0.8, 5.5, t - 5, CUSHION), box(x, h / 2 + 8, -d / 2 + 7, cw - 1.5, h - 15, 5, CUSHION, [-0.16, 0, 0])]),
    ...Array.from({ length: m }, (_, i) => -d / 2 + t + cd * (i + 0.5)).flatMap((z) => [
      box(-w / 2 + t / 2 + 2, 14, z, t - 5, 5.5, cd - 0.8, CUSHION), box(-w / 2 + 7, h / 2 + 8, z, 5, h - 15, cd - 1.5, CUSHION, [0, 0, 0.16])]),
  ];
};
const diningChair = (w: number, d: number, h: number, c: string): Part[] => [
  ...legs(w, d, 17, 1.4, c), box(0, 17.5, 0, w, 1.6, d, c), box(0, 19.3, 0.5, w - 2, 2.4, d - 2, CUSHION),
  ...[-1, 1].map((i) => box(i * (w / 2 - 0.7), (17 + h) / 2, -d / 2 + 0.7, 1.4, h - 17, 1.4, c)),
  ...[0.55, 0.75, 0.96].map((t) => box(0, 17 + (h - 17) * t, -d / 2 + 0.7, w - 2, 2.2, 1, c)),
];
const rocker = (w: number, d: number, h: number, c: string): Part[] => [
  ...[-1, 1].flatMap((i) => [
    box(i * (w / 2 - 1.5), 1.6, 0, 1.6, 1.8, d, c), box(i * (w / 2 - 1.5), 13, d / 2 - 6, 1.8, 22, 1.8, c),
    box(i * (w / 2 - 1.5), h / 2 + 1, -d / 2 + 6, 1.8, h - 2, 1.8, c, [-0.12, 0, 0]), box(i * (w / 2 - 1.5), 24.5, -1, 3.4, 1.2, d - 8, c)]),
  box(0, 16, 0, w - 4, 1.4, d - 10, c),
  ...Array.from({ length: 6 }, (_, i) => box(-w / 2 + 4.5 + (i * (w - 9)) / 5, (17 + h) / 2, -d / 2 + 6, 1.6, h - 19, 0.8, c, [-0.12, 0, 0])),
  box(0, h - 3, -d / 2 + 3.8, w - 3, 4, 1, c, [-0.12, 0, 0]),
];
const adirondack = (w: number, d: number, h: number, c: string): Part[] => [
  ...[-1, 1].flatMap((i) => [box(i * (w / 2 - 4), 10.5, d / 2 - 5, 1.4, 21, 4, c), box(i * (w / 2 - 4), 10, -d / 2 + 8, 1.4, 20, 4, c), box(i * (w / 2 - 2.5), 21.5, 0, 5, 1, d - 4, c)]),
  ...Array.from({ length: 5 }, (_, i) => box(0, 14.5 - i * 0.9, d / 2 - 5 - i * 3.6, w - 9, 0.9, 3.2, c, [0.24, 0, 0])),
  ...Array.from({ length: 5 }, (_, i) => box((i - 2) * ((w - 10) / 5), (10 + h - Math.abs(i - 2) * 1.8) / 2, -d / 2 + 7, (w - 10) / 5 - 0.5, h - 10 - Math.abs(i - 2) * 1.8, 0.9, c, [-0.3, 0, 0])),
];
const tableRect = (w: number, d: number, h: number, c: string): Part[] => [
  ...legs(w - 3, d - 3, h - 1.4, 2.4, shade(c, -0.2)),
  ...Array.from({ length: Math.max(3, Math.round(d / 5)) }, (_, i, a = Math.max(3, Math.round(d / 5))) => box(0, h - 0.7, -d / 2 + (d / a) * (i + 0.5), w, 1.4, d / a - 0.3, c)),
];
const tableRound = (w: number, d: number, h: number, c: string): Part[] => [
  { k: "cyl", p: [0, h - 0.6, 0], s: [w, 1.2, d], c }, post(0, 1, 0, 3, h - 2, shade(c, -0.25)), { k: "cyl", p: [0, 0.6, 0], s: [w * 0.55, 1.2, d * 0.55], c: shade(c, -0.25) },
];
const rug = (w: number, d: number, h: number, c: string): Part[] => [
  box(0, h / 2, 0, w, h, d, shade(c, 0.6)), box(0, h / 2 + 0.06, 0, w - 5, h, d - 5, c), box(0, h / 2 + 0.12, 0, w - 9, h, d - 9, shade(c, 0.45)), box(0, h / 2 + 0.18, 0, w - 11, h, d - 11, c),
];
const deckBox = (w: number, d: number, h: number, c: string): Part[] => [
  box(0, (h - 2) / 2, 0, w - 2, h - 2, d - 2, c), box(0, h - 1, 0, w, 2, d, shade(c, -0.15)),
  ...[0.3, 0.6].map((t) => box(0, h * t, d / 2 - 0.95, w - 2, 0.4, 0.2, shade(c, -0.35))),
];
/** Open shelves on four uprights. */
const rack = (w: number, d: number, h: number, c: string): Part[] => [
  ...legs(w, d, h, 1.3, shade(c, -0.12)),
  ...[0.14, 0.55, 0.96].flatMap((t) => Array.from({ length: 4 }, (_, i) => box(0, h * t, -d / 2 + (d / 4) * (i + 0.5), w, 0.8, d / 4 - 0.6, c))),
];
const heater = (w: number, _d: number, h: number, c: string): Part[] => [
  post(0, 0, 0, w * 0.55, 2, c), post(0, 2, 0, w * 0.5, 26, c), post(0, 28, 0, 2.6, h - 42, c), post(0, h - 16, 0, 7, 12, "#c9c4ba"), { k: "cyl", p: [0, h - 1.2, 0], s: [w, 2, w], c: "#b9b6ae" },
];
const swing = (w: number, d: number, h: number, c: string): Part[] => [
  ...sofa(2)(w, d, 26, c).slice(4).map((p): Part => (p.k === "sweep" ? p : { ...p, p: [p.p[0], p.p[1] + 9, p.p[2]] })),
  ...[-1, 1].flatMap((i) => [-1, 1].map((j) => box(i * (w / 2 - 1.5), (h + 16) / 2, j * (d / 2 - 2), 0.5, h - 16, 0.5, METAL))),
];

const slider = (w: number, d: number, h: number, c: string): Part[] => {
  const f = 2.6, half = w / 2, z = d / 2, gw = half - f;
  const pane = (x: number, zz: number): Part[] => [
    { k: "box", p: [x, h / 2, zz], s: [gw, h - f * 2, 0.4], c: "#31424c", m: "glass" },
    ...[-1, 1].map((i) => box(x + i * (gw / 2 + 0.2), h / 2, zz, 2, h - f, 1.2, c)),
    ...[-1, 1].map((i) => box(x, h / 2 + i * (h / 2 - f), zz, gw, 2.2, 1.2, c)),
    ...[1, 2].map((i) => box(x - gw / 2 + (gw * i) / 3, h / 2, zz + 0.3, 0.7, h - f * 2, 0.3, c)),
    ...[1, 2, 3, 4].map((i) => box(x, f + ((h - f * 2) * i) / 5, zz + 0.3, gw, 0.7, 0.3, c)),
  ];
  return [
    ...[-1, 1].map((i) => box(i * (half - f / 2), h / 2, 0, f, h, d, c)), box(0, h - f / 2, 0, w, f, d, c), box(0, f / 2, 0, w, f, d, c),
    ...pane(-half / 2, z - 1.2), ...pane(half / 2, z - 0.2), box(-half + f + 2.2, h * 0.47, z + 0.6, 0.8, 7, 1, "#8f8b83"),
  ];
};

// ---------- sheds ----------
const siding = (half: number, y0: number, y1: number, z: number, c: string): Part[] => {
  const n = Math.max(2, Math.round((half * 2) / 8));
  return Array.from({ length: n + 1 }, (_, i) => box(-half + (half * 2 * i) / n, (y0 + y1) / 2, z, 0.5, y1 - y0, 0.4, shade(c, -0.25)));
};
/** Double doors (single on a narrow shed) with white trim, on the front wall. */
function shedDoors(w: number, wall: number, z: number, c: string): Part[] {
  const dw = Math.min(60, w * 0.62), dh = Math.min(74, wall - 6), y = 3 + dh / 2, t = "#f1eee6", two = dw > 38;
  return [
    box(0, y, z + 0.4, dw, dh, 1, shade(c, -0.12)),
    ...[-1, 1].map((i) => box((i * dw) / 2, y, z + 0.8, 2.6, dh + 2.6, 1.2, t)), box(0, 3 + dh, z + 0.8, dw + 2.6, 2.6, 1.2, t),
    ...(two ? [box(0, y, z + 0.8, 1.6, dh, 1.2, t)] : []),
    ...(two ? [-1, 1] : [0]).map((i) => box((i * dw) / 4, y, z + 0.8, two ? dw / 2 : dw, 2, 1, t)),
    box(two ? 3 : dw / 2 - 5, y, z + 1.6, 1, 5, 1, METAL),
  ];
}
function shed(profile: (w: number, h: number) => { wall: number; roof: [number, number][] }) {
  return (w: number, d: number, h: number, c: string): Part[] => {
    // sizes on a listing are the walls; the roof hangs over a little
    const { wall, roof } = profile(w, h), o = 3, half = w / 2, t = 2.5, dark = "#4a4a4c";
    const slopes = roof.slice(1).map((b, i): Part => {
      const a = roof[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return { k: "box", p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + t / 2, 0], s: [l + 1.5, t, d + o * 2], c: dark, r: [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])] };
    });
    return [
      box(0, 1.5, 0, w, 3, d, "#6f6a62"),
      { k: "sweep", axis: "z", from: -d / 2, to: d / 2, c, pts: [[-half, 3], [half, 3], ...[...roof].reverse()] },
      ...slopes, ...siding(half, 3, wall, d / 2, c), ...siding(half, 3, wall, -d / 2, c),
      ...[-1, 1].flatMap((i) => [-1, 1].map((j) => box(i * half, (3 + wall) / 2, (j * d) / 2, 3, wall - 3, 3, "#f1eee6"))),
      ...shedDoors(w, wall, d / 2, c),
    ];
  };
}
const gable = shed((w, h) => { const r = Math.min(w * 0.25, h * 0.3), wall = h - r - 2.5; return { wall, roof: [[-w / 2, wall], [0, wall + r], [w / 2, wall]] }; });
const barn = shed((w, h) => { const r = Math.min(w * 0.36, h * 0.38), wall = h - r - 2.5; return { wall, roof: [[-w / 2, wall], [-w * 0.32, wall + r * 0.68], [0, wall + r], [w * 0.32, wall + r * 0.68], [w / 2, wall]] }; });
/** Roof falls to the back, so it can stand against a fence. */
const leanTo = (w: number, d: number, h: number, c: string): Part[] => {
  const drop = Math.min(10, d * 0.2), hi = h - 2.5, lo = hi - drop;
  return [
    box(0, 1.5, 0, w, 3, d, "#6f6a62"),
    { k: "sweep", axis: "x", from: -w / 2, to: w / 2, c, pts: [[-d / 2, 3], [d / 2, 3], [d / 2, hi], [-d / 2, lo]] },
    { k: "box", p: [0, (hi + lo) / 2 + 1.5, 0], s: [w + 5, 2.5, Math.hypot(d, drop) + 6], c: "#4a4a4c", r: [-Math.atan2(drop, d), 0, 0] },
    ...siding(w / 2, 3, hi, d / 2, c), ...shedDoors(w, hi, d / 2, c),
    ...[-1, 1].map((i) => box((i * w) / 2, (3 + hi) / 2, d / 2, 3, hi - 3, 3, "#f1eee6")),
  ];
};

const WOOD = "#b98a5a", DARK = "#4b4138";
export const ITEMS: Item[] = [
  { id: "loveseat", name: "Loveseat", group: "Seating", w: 52, d: 30, h: 33, color: DARK, build: sofa(2) },
  { id: "sofa", name: "Sofa (3 seats)", group: "Seating", w: 76, d: 31, h: 33, color: DARK, build: sofa(3) },
  { id: "sectional", name: "Sectional (L-shape)", group: "Seating", w: 84, d: 72, h: 32, color: DARK, build: sectional },
  { id: "armchair", name: "Lounge chair", group: "Seating", w: 29, d: 30, h: 33, color: DARK, build: sofa(1) },
  { id: "rocker", name: "Rocking chair", group: "Seating", w: 27, d: 33, h: 45, color: "#f0ede6", build: rocker },
  { id: "adirondack", name: "Adirondack chair", group: "Seating", w: 30, d: 34, h: 38, color: "#4f7f8c", build: adirondack },
  { id: "dining_chair", name: "Dining chair", group: "Seating", w: 22, d: 24, h: 35, color: METAL, build: diningChair },
  { id: "swing", name: "Hanging porch swing", group: "Seating", w: 54, d: 28, h: 86, color: WOOD, build: swing },
  { id: "coffee_table", name: "Coffee table", group: "Tables", w: 40, d: 22, h: 17, color: WOOD, build: tableRect },
  { id: "side_table", name: "Side table", group: "Tables", w: 18, d: 18, h: 20, color: WOOD, build: tableRound },
  { id: "bistro_table", name: "Bistro table", group: "Tables", w: 28, d: 28, h: 29, color: METAL, build: tableRound },
  { id: "round_table", name: "Round dining table (4)", group: "Tables", w: 42, d: 42, h: 29, color: WOOD, build: tableRound },
  { id: "dining_table", name: "Dining table (6)", group: "Tables", w: 60, d: 36, h: 29, color: WOOD, build: tableRect },
  { id: "rug", name: "Outdoor rug 5×8", group: "Porch extras", w: 96, d: 60, h: 0.4, color: "#5b7a86", flat: true, build: rug },
  { id: "deck_box", name: "Storage bench", group: "Porch extras", w: 48, d: 22, h: 23, color: "#8b7d6b", build: deckBox },
  { id: "rack", name: "Shelf rack", group: "Porch extras", w: 28, d: 12, h: 36, color: "#a8703c", build: rack },
  { id: "heater", name: "Patio heater", group: "Porch extras", w: 32, d: 32, h: 87, color: "#5a5048", build: heater },
  { id: "shed_lean_6x4", name: "Lean-to 6×4", group: "Sheds", w: 72, d: 48, h: 84, color: "#8a9a86", build: leanTo },
  { id: "shed_6x6", name: "Gable 6×6", group: "Sheds", w: 72, d: 72, h: 90, color: "#b8a88c", build: gable },
  { id: "shed_7x7", name: "Resin 7×7", group: "Sheds", w: 84, d: 84, h: 90, color: "#c8bda8", build: gable },
  { id: "shed_8x6", name: "Gable 8×6", group: "Sheds", w: 96, d: 72, h: 96, color: "#7f8f9c", build: gable },
  { id: "shed_8x8", name: "Gable 8×8", group: "Sheds", w: 96, d: 96, h: 100, color: "#7f8f9c", build: gable },
  { id: "shed_barn_8x8", name: "Barn 8×8", group: "Sheds", w: 96, d: 96, h: 112, color: "#9c4a3a", build: barn },
  { id: "shed_8x10", name: "Gable 8×10", group: "Sheds", w: 96, d: 120, h: 102, color: "#b8a88c", build: gable },
  { id: "shed_barn_10x12", name: "Barn 10×12", group: "Sheds", w: 120, d: 144, h: 128, color: "#9c4a3a", build: barn },
  { id: "sliding_door", name: "Sliding glass door", group: "Fixtures", w: 72, d: 5, h: 81, base: 4, color: "#efece4", build: slider },
];
export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
export const ITEM_GROUPS: ItemGroup[] = ["Seating", "Tables", "Porch extras", "Sheds", "Fixtures"];

/** Ready-arranged sets: [item, inches from the porch's west edge, inches from its north edge, turn]. */
export const ITEM_SETS: { id: string; name: string; pieces: [string, number, number, number][] }[] = [
  { id: "talk", name: "Conversation set", pieces: [["loveseat", 52, 131, 180], ["armchair", 28, 18, 0], ["armchair", 66, 18, 0], ["coffee_table", 48, 76, 0]] },
  { id: "lounge", name: "Sectional + table", pieces: [["sectional", 45, 111, 180], ["coffee_table", 26, 98, 0]] },
  { id: "dine4", name: "Dining for 4", pieces: [["round_table", 46, 76, 0], ["dining_chair", 46, 45, 0], ["dining_chair", 46, 107, 180], ["dining_chair", 15, 76, 270], ["dining_chair", 77, 76, 90]] },
  { id: "dine6", name: "Dining for 6", pieces: [["dining_table", 47, 76, 90], ["dining_chair", 19, 61, 270], ["dining_chair", 19, 91, 270], ["dining_chair", 75, 61, 90], ["dining_chair", 75, 91, 90], ["dining_chair", 47, 34, 0], ["dining_chair", 47, 118, 180]] },
  { id: "bistro", name: "Bistro for 2", pieces: [["bistro_table", 46, 122, 0], ["dining_chair", 21, 122, 270], ["dining_chair", 71, 122, 90]] },
  { id: "rockers", name: "Two rockers", pieces: [["rocker", 65, 20, 0], ["rocker", 17, 20, 0], ["side_table", 41, 20, 0]] },
];
