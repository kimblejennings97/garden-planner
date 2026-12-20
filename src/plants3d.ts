// Procedural 3D plants. Each plant is built from stems, leaves, flowers and fruit, then merged
// into ONE geometry with vertex colours (one draw call per plant, fine on a phone).
// Units: feet. Origin at the base of the plant, +Y up.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Phase, PlantType } from "./types";

export type Form = "bush" | "vine" | "sprawl" | "bulb" | "stalk" | "mound" | "shrub" | "tree";

/** Shape family per plant id. Anything not listed is guessed from its size / climber flag. */
const FORMS: Record<string, Form> = {
  tomato: "bush", jalapeno: "bush", serrano: "bush", ghost_pepper: "bush", bell_purple: "bush", basil: "bush",
  pole_bean: "vine", hyacinth_bean: "vine", cucumber: "vine", bottle_gourd: "vine", malabar_spinach: "vine", moonflower: "vine", morning_glory: "vine",
  pumpkin: "sprawl", spaghetti_squash: "sprawl", patty_pan: "sprawl", sweet_potato_vine: "sprawl", strawberry: "mound",
  lily: "bulb", tulip: "bulb", daffodil: "bulb", crocus: "bulb",
  sunflower: "stalk", hollyhock: "stalk", canna: "stalk", canna_yellow: "stalk", dahlia: "stalk",
  marigold: "mound", lettuce: "mound", radish: "mound", coleus: "mound", purple_shamrock: "mound", red_clover: "mound",
  mixed_flowers: "mound", wildflower_mix: "mound", black_eyed_susan: "mound", balloon_flower: "mound", milkweed: "mound",
  spider_plant: "mound", bee_balm: "mound", dill: "mound", snapdragon: "mound",
  nandina: "shrub", rose_mallow: "shrub", shrub_clump: "shrub",
  crape_myrtle: "tree", redbud: "tree",
};
export function formOf(pt: PlantType): Form {
  if (FORMS[pt.id]) return FORMS[pt.id];
  if (pt.climber) return "vine";
  if (pt.heightIn >= 120) return "tree";
  if (pt.perennial && pt.heightIn >= 48 && pt.spreadIn >= 36) return "shrub";
  if (pt.heightIn >= 48) return "stalk";
  if (pt.spreadIn > pt.heightIn * 2) return "sprawl";
  return "mound";
}

/** Plants whose leaves are the colour (coleus, shamrock, sweet potato vine...). */
const LEAF_IS_COLOR = new Set(["coleus", "purple_shamrock", "sweet_potato_vine"]);
/** Grown for leaves: no flowers drawn at "bloom" (= harvest). */
const NO_FLOWERS = new Set(["lettuce", "radish", "coleus", "sweet_potato_vine", "malabar_spinach", "basil"]);
/** Flowers held in tall spikes. */
const SPIKES = new Set(["snapdragon", "hollyhock", "bee_balm", "spider_plant"]);
/** Big daisy / sunflower heads. */
const HEADS = new Set(["sunflower", "black_eyed_susan", "dahlia", "marigold", "mixed_flowers", "wildflower_mix"]);
/** Fruit shapes for vegetables at harvest. */
const FRUIT: Record<string, { r: number; long?: number; n: number; color?: string }> = {
  tomato: { r: 0.11, n: 10 }, jalapeno: { r: 0.05, long: 3, n: 12 }, serrano: { r: 0.035, long: 3.5, n: 16 },
  ghost_pepper: { r: 0.05, long: 2, n: 12 }, bell_purple: { r: 0.12, long: 1.2, n: 6 },
  cucumber: { r: 0.08, long: 3.5, n: 6, color: "#3f6b2a" }, bottle_gourd: { r: 0.2, long: 2, n: 3, color: "#9ab55a" },
  pole_bean: { r: 0.025, long: 9, n: 20, color: "#5c8f35" }, hyacinth_bean: { r: 0.04, long: 4, n: 14 },
  pumpkin: { r: 0.55, long: 0.8, n: 2, color: "#e07b1e" }, spaghetti_squash: { r: 0.3, long: 1.6, n: 3, color: "#e8c95a" },
  patty_pan: { r: 0.22, long: 0.5, n: 4, color: "#efe7a0" }, strawberry: { r: 0.05, long: 1.2, n: 10, color: "#d62828" },
};

// ---------------------------------------------------------------- base geometry
function prep(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute("uv");
  return n;
}
/** A leaf along +Z, length 1, slightly folded along the midrib. */
const LEAF = (() => {
  const g = new THREE.BufferGeometry();
  const v = [0, 0, 0, -0.36, 0.08, 0.42, 0, 0.03, 1, 0, 0, 0, 0, 0.03, 1, 0.36, 0.08, 0.42,
    -0.36, 0.08, 0.42, -0.2, 0.06, 0.75, 0, 0.03, 1, 0.2, 0.06, 0.75, 0.36, 0.08, 0.42, 0, 0.03, 1];
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
})();
const STEM = prep(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0));
const BALL = prep(new THREE.IcosahedronGeometry(1, 1));
const LUMP = prep(new THREE.IcosahedronGeometry(1, 1));
const DISC = prep(new THREE.CylinderGeometry(1, 1, 0.12, 10));
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- helpers
function rng(seedStr: string) {
  let h = 1779033703;
  for (let i = 0; i < seedStr.length; i++) h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353), h = (h << 13) | (h >>> 19);
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}
type V3 = [number, number, number];

class Kit {
  parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  constructor(public r: () => number) {}
  /** random in [a, b) */
  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  addQ(geo: THREE.BufferGeometry, color: THREE.Color, pos: V3, q: THREE.Quaternion, scale: V3) {
    const g = geo.clone();
    g.applyMatrix4(this.m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...scale)));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = color.r; c[i * 3 + 1] = color.g; c[i * 3 + 2] = color.b; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    this.parts.push(g);
  }
  add(geo: THREE.BufferGeometry, color: THREE.Color, pos: V3, rot: V3, scale: V3) {
    this.addQ(geo, color, pos, this.q.clone().setFromEuler(this.e.set(rot[0], rot[1], rot[2], "YXZ")), scale);
  }
  /** Leaf from `at`, pointing out at compass angle `yaw`, tilted `pitch` (negative = tip up). */
  leaf(color: THREE.Color, at: V3, yaw: number, pitch: number, len: number, width = 1) {
    this.add(LEAF, color, at, [pitch, yaw, this.u(-0.3, 0.3)], [len * width, len, len]);
  }
  stem(color: THREE.Color, a: V3, b: V3, radius: number) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = d.length();
    if (L < 1e-4) return;
    this.addQ(STEM, color, a, new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), [radius, L, radius]);
  }
  ball(color: THREE.Color, at: V3, r: number, sy = 1) {
    this.add(BALL, color, at, [this.u(-0.3, 0.3), this.u(0, 6.28), 0], [r, r * sy, r]);
  }
  build() {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    return g;
  }
}

const C = (hex: string) => new THREE.Color(hex);
const GREEN = C("#4d7a2f"), STEMC = C("#5b7a33"), BARK = C("#6b5644"), STUB = C("#8a6f52"), TAN = C("#b49a6a");

// ---------------------------------------------------------------- builder
export interface PlantLook { phase: Phase; seed: string; count?: number }

/** Build a merged plant geometry for one placement in one phase. Returns null when nothing shows. */
export function buildPlant(pt: PlantType, look: PlantLook): THREE.BufferGeometry | null {
  const { phase } = look;
  if (phase === "not_yet" || phase === "gone" || phase === "indoors") return null;
  const form = formOf(pt);
  const k = new Kit(rng(look.seed));
  const fullR = pt.spreadIn / 24, fullH = Math.max(pt.heightIn / 12, 0.3);

  const size = { planted: 0.22, young: 0.45, growing: 0.8, bloom: 1, fading: 0.92, dormant: 1 }[phase as "bloom"] ?? 1;
  const R = fullR * size, H = fullH * size;
  const own = C(pt.color ?? "#e57373");
  const leafBase = LEAF_IS_COLOR.has(pt.id) ? own.clone() : GREEN.clone();
  const fading = phase === "fading";
  const leafCol = () => {
    const c = leafBase.clone().offsetHSL(k.u(-0.02, 0.02), k.u(-0.05, 0.05), k.u(-0.06, 0.06));
    return fading ? c.lerp(TAN, k.u(0.35, 0.7)) : c;
  };
  const droop = fading ? 0.5 : 0;
  const flowers = phase === "bloom" && !NO_FLOWERS.has(pt.id);
  const flowerCol = () => own.clone().offsetHSL(k.u(-0.015, 0.015), 0, k.u(-0.05, 0.05));

  if (phase === "dormant") {
    if (form === "bulb") return null; // nothing above ground
    if (form === "tree" || form === "shrub") bareWood(k, fullR, fullH, form);
    else for (let i = 0; i < 6; i++) { // cut-back stubs
      const a = k.u(0, 6.28), d = k.u(0, fullR * 0.4);
      k.stem(STUB, [Math.cos(a) * d, 0, Math.sin(a) * d], [Math.cos(a) * d * 1.2, k.u(0.15, 0.4), Math.sin(a) * d * 1.2], 0.02);
    }
    return k.build();
  }

  switch (form) {
    case "bush": {
      k.stem(STEMC, [0, 0, 0], [0, H * 0.85, 0], Math.max(0.02, R * 0.05));
      const n = phase === "planted" ? 3 : phase === "young" ? 7 : 22;
      for (let i = 0; i < n; i++) {
        const t = (i + k.u()) / n, a = i * 2.4 + k.u(-0.3, 0.3);
        const y = H * (0.12 + 0.8 * t), d = R * (0.35 + 0.55 * k.u()) * (1 - 0.35 * t);
        const p: V3 = [Math.cos(a) * d, y, Math.sin(a) * d];
        k.stem(STEMC, [0, y * 0.85, 0], p, Math.max(0.012, R * 0.025));
        for (let j = 0; j < 3; j++) k.leaf(leafCol(), p, a + k.u(-1, 1), k.u(-0.4, 0.4) + droop, R * k.u(0.35, 0.5), 0.8);
      }
      if (flowers) fruit(k, pt, own, R * 0.85, H * 0.15, H * 0.8);
      break;
    }
    case "vine": {
      const stems = phase === "planted" ? 1 : phase === "young" ? 2 : 3;
      for (let s = 0; s < stems; s++) {
        const a0 = (s / stems) * 6.28 + k.u(-0.4, 0.4);
        let prev: V3 = [0, 0, 0];
        const steps = Math.max(3, Math.round(H / 0.22));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, a = a0 + t * 6;
          const p: V3 = [Math.cos(a) * R * 0.35, H * t, Math.sin(a) * R * 0.35];
          k.stem(STEMC, prev, p, 0.015);
          const ll = Math.max(0.28, R * 0.5) * Math.min(1, size * 1.3);
          k.leaf(leafCol(), p, a + k.u(-0.6, 0.6), k.u(-0.2, 0.5) + droop, ll * k.u(0.7, 1), 0.95);
          k.leaf(leafCol(), p, a + 3.14 + k.u(-0.6, 0.6), k.u(-0.2, 0.5) + droop, ll * k.u(0.6, 0.9), 0.95);
          if (flowers && k.u() < 0.35) k.ball(flowerCol(), [p[0] * 1.3, p[1], p[2] * 1.3], 0.06);
          prev = p;
        }
      }
      if (flowers) fruit(k, pt, own, R * 0.5, H * 0.2, H * 0.9);
      break;
    }
    case "sprawl": {
      const runners = phase === "planted" ? 2 : phase === "young" ? 3 : 6;
      for (let s = 0; s < runners; s++) {
        const a = (s / runners) * 6.28 + k.u(-0.3, 0.3);
        const len = R * k.u(0.7, 1);
        const steps = Math.max(2, Math.round(len / 0.4));
        let prev: V3 = [0, 0.05, 0];
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, aa = a + Math.sin(t * 3) * 0.3;
          const p: V3 = [Math.cos(aa) * len * t, 0.06, Math.sin(aa) * len * t];
          k.stem(STEMC, prev, p, 0.02);
          const big = Math.max(0.2, Math.min(H * 1.1, R * 0.45));
          k.leaf(leafCol(), p, aa + k.u(-1.2, 1.2), k.u(-1.1, -0.6) + droop * 1.5, big, 1.1);
          if (flowers && pt.id !== "sweet_potato_vine" && k.u() < 0.25) k.ball(C("#f2c12e"), [p[0], 0.15, p[2]], 0.07);
          prev = p;
        }
      }
      if (flowers) fruit(k, pt, own, R * 0.6, 0, 0);
      break;
    }
    case "bulb": {
      // a bulb "spot" is drawn as a small group of stems
      const clumps = Math.min(Math.max(look.count ?? 1, 3), 7);
      for (let c = 0; c < clumps; c++) {
        const ca = k.u(0, 6.28), cd = clumps > 1 ? k.u(0.2, 1) * Math.max(fullR, 0.3) * 0.8 : 0;
        const o: V3 = [Math.cos(ca) * cd, 0, Math.sin(ca) * cd];
        const nl = phase === "planted" ? 2 : 6;
        for (let i = 0; i < nl; i++) k.leaf(leafCol(), o, k.u(0, 6.28), k.u(-1.35, -0.95) + droop * 1.4, H * k.u(0.45, 0.7), 0.22);
        if (flowers || phase === "growing") {
          const top: V3 = [o[0] + k.u(-0.05, 0.05), H, o[2] + k.u(-0.05, 0.05)];
          k.stem(STEMC, o, top, 0.015);
          if (flowers) cup(k, flowerCol(), top, Math.max(0.14, fullR * 0.3), pt.id === "lily" || pt.id === "daffodil" ? 0.3 : -0.55);
          else k.ball(GREEN, top, 0.04, 1.6); // bud
        }
      }
      break;
    }
    case "stalk": {
      const canna = pt.id.startsWith("canna");
      const stems = pt.id === "sunflower" || phase === "planted" ? 1 : canna ? 4 : 3;
      for (let s = 0; s < stems; s++) {
        const a = k.u(0, 6.28), d = stems > 1 ? R * k.u(0.1, 0.35) : 0;
        const base: V3 = [Math.cos(a) * d, 0, Math.sin(a) * d];
        const h = H * k.u(0.8, 1);
        const top: V3 = [base[0] * 1.3, h, base[2] * 1.3];
        k.stem(STEMC, base, top, Math.max(0.025, fullR * (pt.id === "sunflower" ? 0.08 : 0.04)));
        const nl = Math.max(3, Math.round(h / (canna ? 0.6 : 0.45)));
        for (let i = 0; i < nl; i++) {
          const t = (i + 0.5) / nl;
          const p: V3 = [base[0] + (top[0] - base[0]) * t, h * t * 0.85, base[2] + (top[2] - base[2]) * t];
          const L = Math.max(0.15, fullR * size * (canna ? 0.9 : 0.6) * (1.1 - t * 0.6));
          k.leaf(leafCol(), p, i * 2.6 + k.u(-0.4, 0.4), (canna ? -0.9 : -0.1) + droop, L, canna ? 0.55 : 0.85);
        }
        if (flowers) {
          if (pt.id === "sunflower") head(k, flowerCol(), C("#4a2f1b"), top, Math.max(0.45, fullR * 0.4), true);
          else if (SPIKES.has(pt.id)) spike(k, flowerCol, top, h * 0.4, 0.07);
          else if (HEADS.has(pt.id)) head(k, flowerCol(), C("#6b3d1f"), top, Math.max(0.12, fullR * 0.18), false);
          else for (let i = 0; i < 4; i++) k.ball(flowerCol(), [top[0] + k.u(-0.1, 0.1), top[1] + k.u(0, 0.2), top[2] + k.u(-0.1, 0.1)], 0.08);
        } else if (fading && pt.id === "sunflower") head(k, C("#5a4630"), C("#3a2a1a"), top, Math.max(0.4, fullR * 0.35), true, 0.9);
      }
      break;
    }
    case "mound": {
      const rings = phase === "planted" ? 1 : phase === "young" ? 2 : 3;
      for (let r = 0; r < rings; r++) {
        const n = 6 + r * 4;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * 6.28 + r * 0.5 + k.u(-0.2, 0.2);
          const d = R * 0.2 * r;
          k.leaf(leafCol(), [Math.cos(a) * d, H * 0.15 * r, Math.sin(a) * d], a, k.u(-0.9, -0.35) + droop,
            Math.max(0.08, Math.hypot(R, H) * k.u(0.5, 0.7)), pt.id === "dill" ? 0.25 : 0.75);
        }
      }
      if (flowers) {
        if (pt.id === "strawberry") { fruit(k, pt, own, R * 0.8, 0.05, 0.15); break; }
        const n = Math.max(3, Math.round(R * R * 30));
        for (let i = 0; i < n; i++) {
          const a = k.u(0, 6.28), d = Math.sqrt(k.u()) * R * 0.8;
          const p: V3 = [Math.cos(a) * d, H * k.u(0.85, 1.05), Math.sin(a) * d];
          k.stem(STEMC, [p[0] * 0.6, H * 0.4, p[2] * 0.6], p, 0.008);
          if (SPIKES.has(pt.id)) spike(k, flowerCol, p, H * 0.35, 0.03);
          else if (HEADS.has(pt.id)) head(k, flowerCol(), C("#5a3a1a"), p, Math.max(0.04, R * 0.12), false);
          else k.ball(flowerCol(), p, Math.max(0.025, R * 0.06));
        }
      }
      break;
    }
    case "shrub": {
      const stems = 5;
      for (let i = 0; i < stems; i++) {
        const a = k.u(0, 6.28);
        k.stem(BARK, [Math.cos(a) * R * 0.1, 0, Math.sin(a) * R * 0.1], [Math.cos(a) * R * 0.5, H * 0.6, Math.sin(a) * R * 0.5], Math.max(0.02, R * 0.03));
      }
      foliage(k, leafCol, R, H, H * 0.35, phase === "planted" ? 3 : 9);
      if (flowers) dots(k, flowerCol, R, H, H * 0.35, Math.round(12 + R * 6), pt.id === "rose_mallow" ? 0.18 : 0.06);
      break;
    }
    case "tree": {
      const trunks = pt.id === "crape_myrtle" ? 4 : 1;
      const crownBase = H * 0.45;
      for (let i = 0; i < trunks; i++) {
        const a = (i / trunks) * 6.28 + k.u(-0.3, 0.3), lean = trunks > 1 ? R * 0.25 : 0;
        k.stem(BARK, [Math.cos(a) * 0.1 * (trunks > 1 ? 1 : 0), 0, Math.sin(a) * 0.1 * (trunks > 1 ? 1 : 0)],
          [Math.cos(a) * lean, crownBase + H * 0.15, Math.sin(a) * lean], Math.max(0.04, H * (trunks > 1 ? 0.012 : 0.02)));
      }
      // redbud blooms on bare wood in March, before the leaves
      const bareBloom = flowers && pt.id === "redbud";
      const col = bareBloom ? flowerCol : flowers ? () => (k.u() < 0.55 ? flowerCol() : leafCol()) : leafCol;
      foliage(k, col, R, H, crownBase, phase === "planted" ? 4 : 14, bareBloom ? 0.55 : 1);
      break;
    }
  }
  return k.build();
}

// ---------------------------------------------------------------- parts
function fruit(k: Kit, pt: PlantType, own: THREE.Color, R: number, y0: number, y1: number) {
  const f = FRUIT[pt.id];
  if (!f) return;
  const col = f.color ? C(f.color) : own;
  for (let i = 0; i < f.n; i++) {
    const a = k.u(0, 6.28), d = Math.sqrt(k.u(0.1, 1)) * R;
    const y = y1 > y0 ? k.u(y0, y1) : f.r * (f.long && f.long < 1 ? f.long : 1);
    k.ball(col.clone().offsetHSL(0, 0, k.u(-0.06, 0.04)), [Math.cos(a) * d, y, Math.sin(a) * d], f.r, f.long ?? 1);
  }
}
/** Daisy / sunflower head: petal ring + centre disc. `face` tilts it to face outwards. */
function head(k: Kit, petal: THREE.Color, centre: THREE.Color, at: V3, r: number, face: boolean, petalScale = 1) {
  const tilt = face ? -1.1 : 0;
  const yaw = k.u(0, 6.28);
  if (petalScale > 0.95) for (let i = 0; i < 12; i++) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, yaw, 0, "YXZ"));
    const a = (i / 12) * 6.28;
    const local = new THREE.Vector3(Math.cos(a) * r * 0.5, 0, Math.sin(a) * r * 0.5).applyQuaternion(q);
    k.leaf(petal, [at[0] + local.x, at[1] + local.y, at[2] + local.z], a + yaw, -0.15 + tilt * Math.sin(a), r * 0.6, 0.45);
  }
  k.add(DISC, centre, at, [tilt, yaw, 0], [r * 0.5, r * 0.6, r * 0.5]);
}
/** Tulip / lily cup: petals around a point. `open` < 0 = closed cup, > 0 = flared. */
function cup(k: Kit, col: THREE.Color, at: V3, r: number, open: number) {
  for (let i = 0; i < 6; i++) k.leaf(col, at, (i / 6) * 6.28, -1.2 + open + k.u(-0.1, 0.1), r, 0.6);
}
function spike(k: Kit, col: () => THREE.Color, base: V3, h: number, r: number) {
  const n = Math.max(4, Math.round(h / (r * 1.6)));
  for (let i = 0; i < n; i++) {
    const t = i / n;
    k.ball(col(), [base[0], base[1] + h * t, base[2]], r * (1 - t * 0.55));
  }
}
/** A crown of leafy lumps between y0 and H. */
function foliage(k: Kit, col: () => THREE.Color, R: number, H: number, y0: number, n: number, density = 1) {
  const cy = (y0 + H) / 2, ry = (H - y0) / 2;
  for (let i = 0; i < n; i++) {
    const a = k.u(0, 6.28), d = Math.sqrt(k.u()) * R * 0.6;
    const y = cy + k.u(-0.6, 0.6) * ry;
    const s = Math.max(0.1, Math.min(R, ry) * k.u(0.45, 0.7)) * density;
    k.add(LUMP, col(), [Math.cos(a) * d, y, Math.sin(a) * d], [k.u(0, 3), k.u(0, 6), 0], [s * k.u(0.9, 1.2), s * k.u(0.7, 0.9), s * k.u(0.9, 1.2)]);
  }
}
function dots(k: Kit, col: () => THREE.Color, R: number, H: number, y0: number, n: number, r: number) {
  const cy = (y0 + H) / 2, ry = (H - y0) / 2;
  for (let i = 0; i < n; i++) {
    const a = k.u(0, 6.28), up = k.u(-0.3, 1);
    k.ball(col(), [Math.cos(a) * R * 0.75 * Math.sqrt(1 - up * up * 0.5), cy + up * ry * 0.9, Math.sin(a) * R * 0.75 * Math.sqrt(1 - up * up * 0.5)], r);
  }
}
/** Winter: bare branches. */
function bareWood(k: Kit, R: number, H: number, form: Form) {
  const trunks = form === "shrub" ? 6 : 3;
  for (let i = 0; i < trunks; i++) {
    const a = (i / trunks) * 6.28 + k.u(-0.4, 0.4);
    const top: V3 = [Math.cos(a) * R * 0.6, H * k.u(0.7, 1), Math.sin(a) * R * 0.6];
    k.stem(BARK, [0, 0, 0], top, form === "tree" ? Math.max(0.04, H * 0.012) : 0.025);
    for (let j = 0; j < 3; j++) {
      const b = a + k.u(-0.9, 0.9);
      const from: V3 = [top[0] * 0.7, top[1] * 0.75, top[2] * 0.7];
      k.stem(BARK, from, [from[0] + Math.cos(b) * R * 0.35, from[1] + H * k.u(0.1, 0.25), from[2] + Math.sin(b) * R * 0.35], 0.015);
    }
  }
}

/**
 * Crown for a big yard tree (the oaks): many leafy clumps when in leaf, bare limbs when not.
 * R = canopy radius, y0..y1 = crown bottom..top (feet). Origin at the trunk base.
 */
export function buildTreeCrown(R: number, y0: number, y1: number, inLeaf: boolean, seed: string) {
  const k = new Kit(rng(seed));
  const cy = (y0 + y1) / 2, ry = (y1 - y0) / 2;
  const trunkTop = y0 + ry * 0.4;
  if (inLeaf) {
    const n = 40;
    for (let i = 0; i < n; i++) {
      // random point inside the crown ellipsoid, biased to the outside
      const a = k.u(0, 6.28), up = k.u(-0.8, 1), rr = Math.sqrt(k.u(0.35, 1)) * 0.78;
      const h = Math.sqrt(1 - up * up);
      const p: V3 = [Math.cos(a) * h * rr * R, cy + up * rr * ry, Math.sin(a) * h * rr * R];
      const s = Math.max(R, ry) * k.u(0.26, 0.38);
      const shade = 0.75 + 0.25 * (up + 1) / 2; // lighter on top
      const col = C("#4a7a32").offsetHSL(k.u(-0.02, 0.02), k.u(-0.05, 0.05), k.u(-0.05, 0.05)).multiplyScalar(shade);
      k.add(LUMP, col, p, [k.u(0, 3), k.u(0, 6), 0], [s * k.u(0.9, 1.25), s * k.u(0.65, 0.85), s * k.u(0.9, 1.25)]);
      if (i % 4 === 0) k.stem(BARK, [0, trunkTop, 0], [p[0] * 0.7, p[1] * 0.92, p[2] * 0.7], Math.max(0.08, R * 0.018));
    }
  } else {
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.28 + k.u(-0.3, 0.3);
      const mid: V3 = [Math.cos(a) * R * 0.45, cy + k.u(-0.2, 0.3) * ry, Math.sin(a) * R * 0.45];
      k.stem(BARK, [0, trunkTop, 0], mid, Math.max(0.1, R * 0.022));
      for (let j = 0; j < 4; j++) {
        const b = a + k.u(-0.8, 0.8);
        const tip: V3 = [mid[0] + Math.cos(b) * R * k.u(0.3, 0.5), mid[1] + ry * k.u(0.1, 0.7), mid[2] + Math.sin(b) * R * k.u(0.3, 0.5)];
        k.stem(BARK, mid, tip, Math.max(0.04, R * 0.008));
      }
    }
  }
  return k.build();
}
