// Things you can stand in the yard to see how they'd look: porch furniture, sheds, doors.
// Sizes are typical ones for each kind; every placed piece can be set to the size of a real product.
//
// Each piece is built from simple parts in its own frame, in inches: x runs along its back edge,
// y is up from the floor, z runs from the back (-d/2) to the front (+d/2).

export type Part =
  | { k: "box" | "cyl"; p: [number, number, number]; s: [number, number, number]; c: string; r?: [number, number, number]; m?: "glass" | "metal" | "soft" | "wicker" }
  /** An outline swept along x ("x": points are [z, y]) or along z ("z": points are [x, y]). */
  | { k: "sweep"; axis: "x" | "z"; pts: [number, number][]; from: number; to: number; c: string };

export type ItemGroup = "Seating" | "Tables" | "Porch extras" | "Sheds" | "Fixtures";
/** A real product: what the listing said on the day it was added. */
export interface Shop { store: string; url: string; price: string; was?: string; seen: string; size?: string; note?: string }
export interface Item {
  id: string; name: string; group: ItemGroup;
  w: number; d: number; h: number;
  color: string;
  /** Height of its bottom above the floor it stands on. */
  base?: number;
  /** Lies flat: other things can stand on it. */
  flat?: boolean;
  /** Comes only as part of this set (an id in ITEM_SETS). */
  partOf?: string;
  shop?: Shop;
  /** Room inside, as the listing gives it. */
  inside?: string;
  /** `open`: a shed with its doors open. */
  build: (w: number, d: number, h: number, c: string, open?: boolean) => Part[];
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
type Line = [number, number][];
interface ShedLook {
  /** Roof line across the front, left to right, for walls `w` wide and `h` tall at the top; or a flat roof falling from front to back. */
  roof: ((w: number, h: number) => Line) | { drop: (d: number) => number };
  /** Wall thickness: side walls, then front and back. Real ones come from the listing's inside size. */
  wall: [number, number];
  door: (w: number, eave: number) => [number, number]; doorX?: number;
  /** How the doors open: a pair that swings (the default), one that swings, or a pair that slides behind the wall. */
  opens?: "single" | "slide";
  /** Door frame, windows and corners; `post` when the corners are a different colour. */
  trim: string; post?: string; frontC?: string; doorC?: string; roofC: string; baseC: string;
  /** Roof overhang at the sides, then front and back. */
  over: [number, number];
  /** Windows: small ones at the top of the doors, or one on the left-hand wall. */
  panes?: "doors" | "side";
  vents?: { c: string; x: number[]; up: number };
  /** Lapped boards instead of upright panels. */
  lap?: boolean;
}
const peak = (rise: number) => (w: number, h: number): Line => [[-w / 2, h - rise], [0, h], [w / 2, h - rise]];
/** Turn a door leaf's part about its hinge. */
const swing2 = (p: Part, hx: number, hz: number, a: number): Part => {
  if (p.k === "sweep") return p;
  const [x, y, z] = p.p, u = x - hx, v = z - hz;
  return { ...p, p: [hx + u * Math.cos(a) + v * Math.sin(a), y, hz - u * Math.sin(a) + v * Math.cos(a)], r: [0, a, 0] };
};
/** A hollow shed. The sizes are its walls; the roof hangs over a little. */
const shed = (o: ShedLook) => (w: number, d: number, h: number, c: string, open = false): Part[] => {
  const half = w / 2, f = d / 2, t = 2, B = 2, [tw, td] = o.wall, [ox, oz] = o.over, top = h - t;
  const front = o.frontC ?? c, door = o.doorC ?? front, out: Part[] = [box(0, B / 2, 0, w, B, d, o.baseC)];
  const gabled = typeof o.roof === "function", drop = typeof o.roof === "function" ? 0 : o.roof.drop(d);
  const line: Line = typeof o.roof === "function" ? o.roof(w, top) : [[-half, top], [half, top]];
  const eaves = [line[0][1], line[line.length - 1][1]], eave = Math.min(...eaves), low = eave - drop;
  const [dw, dhMax] = o.door(w, eave), dx = o.doorX ?? 0, dh = Math.min(dhMax, eave - B - 1), dTop = B + dh, L = dx - dw / 2, R = dx + dw / 2;

  // walls, with a hole for the doors
  out.push({ k: "sweep", axis: "z", from: f - td, to: f, c: front, pts: [[-half, B], [L, B], [L, dTop], [R, dTop], [R, B], [half, B], ...[...line].reverse()] });
  if (gabled) {
    out.push({ k: "sweep", axis: "z", from: -f, to: -f + td, c, pts: [[-half, B], [half, B], ...[...line].reverse()] });
    [-1, 1].forEach((i, n) => out.push(box(i * (half - tw / 2), (B + eaves[n]) / 2, 0, tw, eaves[n] - B, d - td * 2, c)));
  } else {
    out.push(box(0, (B + low) / 2, -f + td / 2, w, low - B, td, c));
    for (const i of [-1, 1]) out.push({ k: "sweep", axis: "x", from: i < 0 ? -half : half - tw, to: i < 0 ? -half + tw : half, c, pts: [[-f, B], [f, B], [f, top], [-f, low]] });
  }
  // roof
  if (!gabled) out.push({ k: "box", p: [0, top - drop / 2 + t / 2, 0], s: [w + ox * 2, t, Math.hypot(d, drop) + oz * 2], c: o.roofC, r: [-Math.atan2(drop, d), 0, 0] });
  else line.slice(1).forEach((b, i) => {
    const a = line[i], g = Math.atan2(b[1] - a[1], b[0] - a[0]), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const s0 = i === 0 ? ox : 0.4, s1 = i === line.length - 2 ? ox : 0.4, m = l / 2 + (s1 - s0) / 2; // overhang only at the eaves
    out.push({ k: "box", p: [a[0] + Math.cos(g) * m - Math.sin(g) * (t / 2), a[1] + Math.sin(g) * m + Math.cos(g) * (t / 2), 0], s: [l + s0 + s1, t, d + oz * 2], c: o.roofC, r: [0, 0, g] });
  });
  // panel lines on each wall
  const dark = shade(c, -0.22), fdark = shade(front, -0.22);
  if (o.lap) for (let y = 9; y < low - 2; y += 7) {
    for (const i of [-1, 1]) out.push(box(i * (half + 0.1), y, 0, 0.3, 0.35, d, dark));
    out.push(box(0, y, -f - 0.1, w, 0.35, 0.3, dark), box((-half + L) / 2, y, f + 0.1, L + half, 0.35, 0.3, fdark), box((R + half) / 2, y, f + 0.1, half - R, 0.35, 0.3, fdark));
  } else {
    const nx = Math.max(2, Math.round(w / 6)), nz = Math.max(2, Math.round(d / 6)), y = (B + low) / 2;
    for (let i = 1; i < nx; i++) {
      const x = -half + (w * i) / nx;
      out.push(box(x, y, -f - 0.15, 0.5, low - B, 0.4, dark));
      if (x < L - 1 || x > R + 1) out.push(box(x, y, f + 0.15, 0.5, low - B, 0.4, fdark));
    }
    for (let i = 1; i < nz; i++) for (const j of [-1, 1]) out.push(box(j * (half + 0.15), y, -f + (d * i) / nz, 0.4, low - B, 0.5, dark));
  }
  for (const i of [-1, 1]) for (const j of [-1, 1]) {
    const tall = !gabled ? (j > 0 ? top : low) : eaves[i < 0 ? 0 : 1];
    out.push(box(i * (half - 0.9), (B + tall) / 2, j * (f - 0.9), 2.4, tall - B, 2.4, o.post ?? o.trim));
  }
  // inside: pale linings, and a floor marked off in feet
  if (open) {
    const pale = shade(c, 0.45), iw = w - tw * 2, id = d - td * 2;
    out.push(box(0, B + 0.2, 0, iw, 0.4, id, "#8c8a85"), box(0, (B + low) / 2, -f + td + 0.15, iw, low - B, 0.3, pale));
    for (const i of [-1, 1]) out.push(box(i * (half - tw - 0.15), (B + low) / 2, 0, 0.3, low - B, id, pale));
    for (let x = 12; x < iw; x += 12) out.push(box(-iw / 2 + x, B + 0.45, 0, 0.5, 0.2, id, "#f4f1e8"));
    for (let z = 12; z < id; z += 12) out.push(box(0, B + 0.45, -id / 2 + z, iw, 0.2, 0.5, "#f4f1e8"));
  }
  // door frame, then the doors
  for (const x of [L - 0.8, R + 0.8]) out.push(box(x, B + dh / 2, f + 0.4, 1.8, dh, 1.2, o.trim));
  out.push(box(dx, dTop + 0.8, f + 0.4, dw + 3.4, 1.8, 1.2, o.trim));
  const single = o.opens === "single", leaf = single ? dw : dw / 2, z = f + 0.6, y = B + 0.4 + (dh - 0.6) / 2, hgt = dh - 0.6;
  for (const i of single ? [1] : [-1, 1]) {
    const x = single ? dx : dx + (i * leaf) / 2, n = Math.max(2, Math.round(leaf / 6)), g: Part[] = [box(x, y, z, leaf - 0.5, hgt, 1, door)];
    if (o.lap) for (let q = 9; q < dh; q += 7) g.push(box(x, q, z + 0.45, leaf - 0.5, 0.35, 0.3, shade(door, -0.22)));
    else for (let q = 1; q < n; q++) g.push(box(x - leaf / 2 + (leaf * q) / n, y, z + 0.45, 0.4, hgt, 0.3, shade(door, -0.25)));
    if (o.panes === "doors") {
      const py = dTop - 14.5;
      g.push(box(x, py, z + 0.2, 15, 17, 1.6, shade(door, -0.3)));
      for (const a of [-1, 1]) for (const b of [-1, 1]) g.push(box(x + a * 3.4, py + b * 4, z + 0.2, 5.8, 6.8, 2, "#a9bcc6"));
    }
    if (i > 0) g.push(box(single ? L + 3.5 : dx + 2.6, B + dh * 0.52, z + 1, 1.6, 6, 1.2, "#1f2022"));
    if (!open) out.push(...g);
    else if (o.opens === "slide") out.push(...g.map((q): Part => (q.k === "sweep" ? q : { ...q, p: [q.p[0] + i * (leaf - 2), q.p[1], q.p[2] - td - 2.2] })));
    else out.push(...g.map((q) => swing2(q, i > 0 ? R : L, f + 1, (i * 110 * Math.PI) / 180)));
  }
  if (o.panes === "side") for (const [sx, sy, sz, k] of [[0.9, 24, 15, 0], [0.9, 21, 12, 1], [0.6, 21, 1, 2], [0.6, 1, 12, 2]]) out.push(box(-half - 0.1 - k * 0.3, low * 0.66, 0, sx, sy, sz, k === 1 ? "#a9bcc6" : o.trim));
  if (o.vents) for (const x of o.vents.x) out.push(box(x < 900 ? x : half - 10, dTop + o.vents.up, f + 0.3, 8, 3.4, 0.7, o.vents.c));
  return out;
};
// ---------- real products (sizes from the listings' own size charts) ----------
const lowes = "https://www.lowes.com/pd/", SEEN = "Dec 26, 2026";
const soft = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: string, r?: [number, number, number]): Part => ({ k: "box", p: [x, y, z], s: [sx, sy, sz], c, r, m: "soft" });
const woven = (x: number, y: number, z: number, sx: number, sy: number, sz: number): Part => ({ k: "box", p: [x, y, z], s: [sx, sy, sz], c: RATTAN, m: "wicker" });
const RATTAN = "#7a5a48", FEET = "#26262a", CORAL = "#d2505a";
const feet = (w: number, d: number): Part[] => [-1, 1].flatMap((i) => [-1, 1].map((j) => box(i * (w / 2 - 2), 0.8, j * (d / 2 - 2), 2.6, 1.6, 2.6, FEET)));
/** One section of a wicker sectional. `side`: which end is closed (1 = its left when you sit in it, -1 = right, 0 = armless). */
const section = (side: -1 | 0 | 1, opt: { sideCushion?: boolean; pillow?: boolean } = {}) => (w: number, d: number, h: number, c: string): Part[] => {
  const t = 3.8, seatW = w - (side ? t : 0), cx = (-side * t) / 2, y = 11.5, ch = h - y - 3;
  return [
    ...feet(w, d), woven(0, 6.55, 0, w, 9.9, d), woven(0, h / 2 + 0.8, -d / 2 + t / 2, w, h - 1.6, t),
    ...(side ? [woven(side * (w / 2 - t / 2), h / 2 + 0.8, 0, t, h - 1.6, d)] : []),
    soft(cx, y + 2, t / 2, seatW - 0.4, 4, d - t - 0.2, c),
    soft(cx, y + 4 + ch / 2, -d / 2 + t + 2.6, seatW - 0.8, ch, 5, c, [-0.12, 0, 0]),
    ...(opt.sideCushion ? [soft(side * (w / 2 - t - 2.6), y + 4 + ch / 2, 3, 5, ch, d - t - 6.5, c, [0, 0, -side * 0.12])] : []),
    ...(opt.pillow ? [soft(side * (seatW / 2 - 8.5), y + 9.8, -d / 2 + t + 7.6, 14, 14, 4, CORAL, [-0.3, 0, 0])] : []),
  ];
};
const ottoman = (w: number, d: number, _h: number, c: string): Part[] => [...feet(w, d), woven(0, 6.55, 0, w, 9.9, d), soft(0, 13.5, 0, w - 0.2, 4, d - 0.2, c)];
const glassTable = (w: number, d: number, h: number): Part[] => [
  ...feet(w, d), woven(0, h / 2 + 0.5, 0, w, h - 2, d), { k: "box", p: [0, h - 0.25, 0], s: [w - 1, 0.5, d - 1], c: "#20262c", m: "glass" },
];
const WOOD = "#b98a5a", DARK = "#4b4138", GRAY = "#7b7d7f";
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
  { id: "shed_nuu_10x8", name: "Nuu Garden 10×8 steel", group: "Sheds", w: 113.7, d: 92.5, h: 76.3, color: "#55575b",
    shop: { store: "Lowe's", price: "$329.98", was: "$424.99", seen: SEEN, note: "3.2 stars from 32 reviews. Ordered. Sliding doors. No floor.", url: lowes + "Nuu-Garden-7-31-ft-x-9-18-ft-Galvanized-Sheet-Tool-Room-Galvanized-steel-Storage-Shed/6932817" },
    inside: "110.2″ wide and 87.7″ deep, by the listing",
    build: shed({ roof: peak(11), wall: [1.7, 2.4], door: () => [40.9, 62.2], opens: "slide", trim: "#eceded", post: "#45474a", roofC: "#3f4144", baseC: "#6a6c6e", over: [3, 2.9], vents: { c: "#3f4144", x: [-8, 8], up: 5 } }) },
  { id: "lofka5_left", name: "End section", partOf: "lofka5", group: "Seating", w: 27.8, d: 27.8, h: 25.2, color: GRAY, build: section(1, { pillow: true }) },
  { id: "lofka5_right", name: "End section", partOf: "lofka5", group: "Seating", w: 27.8, d: 27.8, h: 25.2, color: GRAY, build: section(-1, { pillow: true }) },
  { id: "lofka5_mid", name: "Armless section", partOf: "lofka5", group: "Seating", w: 24, d: 27.8, h: 25.2, color: GRAY, build: section(0) },
  { id: "lofka5_ottoman", name: "Ottoman", partOf: "lofka5", group: "Seating", w: 24, d: 24.2, h: 15.5, color: GRAY, build: ottoman },
  { id: "lofka5_table", name: "Glass table", partOf: "lofka5", group: "Tables", w: 23.6, d: 23.6, h: 14.7, color: RATTAN, build: glassTable },
  { id: "sliding_door", name: "Sliding glass door", group: "Fixtures", w: 72, d: 5, h: 81, base: 4, color: "#efece4", build: slider },
];
export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
export const ITEM_GROUPS: ItemGroup[] = ["Seating", "Tables", "Porch extras", "Sheds", "Fixtures"];

/** Ready-arranged sets: [item, inches from the porch's west edge, inches from its north edge, turn]. */
export interface ItemSet {
  id: string; name: string; pieces: [string, number, number, number][];
  shop?: Shop;
}
export const ITEM_SETS: ItemSet[] = [
  { id: "lofka5", name: "Lofka 5-piece wicker sectional", pieces: [["lofka5_left", 14, 134, 180], ["lofka5_mid", 39.9, 134, 180], ["lofka5_right", 65.8, 134, 180], ["lofka5_ottoman", 14, 108, 180], ["lofka5_table", 52, 92, 0]],
    shop: { store: "Lowe's", price: "$289.99", was: "$399.99", seen: "Dec 26, 2026", size: "Ordered. 80″ sofa, 52″ deep with ottoman", url: lowes + "Lofka-5-Piece-Patio-Furniture-Set-All-Weather-Wicker-Outdoor-Conversation-Set-with-Removable-Cushions-Tempered-Glass-Table-2-Pillows-Gray/9144163" } },
];
