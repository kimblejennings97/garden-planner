// Procedural 3D plants. Each plant is built from stems, leaves, flowers and fruit, then merged
// into ONE geometry with vertex colours (one draw call per plant, fine on a phone).
// Units: feet. Origin at the base of the plant, +Y up.
//
// Leaves and petals are small curved meshes (shaped outline, raised edges, drooping tip) with
// shading baked into the vertex colours: darker at the base, lighter along the midrib, and an
// optional second colour (coleus edges, crocus stripes, a hibiscus eye).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Phase, PlantType } from "./types";

import { formOf, type Form } from "./forms";
import { CATALOG, type CatalogLook, type FlowerHint } from "./data/catalog";
export { formOf, type Form };

type LeafShape = "lobed" | "ovate" | "lance" | "strap" | "heart" | "round" | "petal" | "ray" | "thread" | "tri" | "paddle" | "grass" | "recurve" | "eye" | "rose";

/** Leaf shape per plant (unknown plants get "ovate"). */
const LEAF_OF: Record<string, LeafShape> = {
  pumpkin: "lobed", spaghetti_squash: "lobed", patty_pan: "lobed", cucumber: "lobed", bottle_gourd: "round",
  sweet_potato_vine: "heart", moonflower: "heart", morning_glory: "heart", malabar_spinach: "heart",
  pole_bean: "heart", hyacinth_bean: "heart", redbud: "heart", rose_mallow: "lobed", hollyhock: "lobed", sunflower: "heart",
  canna: "paddle", canna_yellow: "paddle", lily: "lance", tulip: "strap", daffodil: "strap", crocus: "grass",
  spider_plant: "grass", dill: "thread", lettuce: "round", radish: "ovate", basil: "ovate", coleus: "ovate",
  black_eyed_susan: "lance", milkweed: "lance", snapdragon: "lance", balloon_flower: "ovate", bee_balm: "ovate",
  marigold: "lance", nandina: "lance", crape_myrtle: "ovate", dahlia: "ovate", wildflower_mix: "lance", mixed_flowers: "ovate",
};
/** Leaves made of several leaflets. */
const COMPOUND: Record<string, { n: number; shape: LeafShape }> = {
  tomato: { n: 7, shape: "ovate" }, strawberry: { n: 3, shape: "round" }, red_clover: { n: 3, shape: "ovate" },
  purple_shamrock: { n: 3, shape: "tri" }, pole_bean: { n: 3, shape: "heart" }, hyacinth_bean: { n: 3, shape: "heart" },
  dahlia: { n: 5, shape: "ovate" },
};
/** Leaf colour per plant when it isn't plain garden green. [main, second (edges / stripes)] */
const LEAF_COLORS: Record<string, [string, string?]> = {
  coleus: ["#7a1f4f", "#9ccc3c"], purple_shamrock: ["#4a1a5c", "#7b3f8c"], sweet_potato_vine: ["#94c22c"],
  basil: ["#4f9a2f"], lettuce: ["#8cc63f", "#c8e67a"], dill: ["#7fa34a"], spider_plant: ["#5f9a3a", "#eef3d6"],
  crocus: ["#3f6b2f", "#d9e4c8"], tulip: ["#6f8f62"], daffodil: ["#5f8a55"], canna: ["#4f7a3a"], canna_yellow: ["#5a8c3c"],
  nandina: ["#4d6e2f"], malabar_spinach: ["#2f6b2a"], redbud: ["#5a8a3a"], hollyhock: ["#4f7f35"],
};
/** Grown for leaves: no flowers drawn at "bloom" (= harvest). */
const NO_FLOWERS = new Set(["lettuce", "radish", "coleus", "sweet_potato_vine", "malabar_spinach", "basil", "spider_plant"]);
/** Fruit shapes for vegetables at harvest. */
const FRUIT: Record<string, { r: number; long?: number; n: number; color?: string; hang?: boolean; ribs?: number }> = {
  tomato: { r: 0.1, n: 12 }, jalapeno: { r: 0.05, long: 3, n: 12, hang: true }, serrano: { r: 0.035, long: 3.5, n: 16, hang: true },
  ghost_pepper: { r: 0.05, long: 2.2, n: 12, hang: true }, bell_purple: { r: 0.12, long: 1.15, n: 6, hang: true, ribs: 4 },
  cucumber: { r: 0.075, long: 3.8, n: 6, color: "#3f6b2a", hang: true }, bottle_gourd: { r: 0.2, long: 2.2, n: 3, color: "#a9bf6a", hang: true },
  pole_bean: { r: 0.022, long: 10, n: 22, color: "#5c8f35", hang: true }, hyacinth_bean: { r: 0.04, long: 4, n: 14, color: "#7b2f8f", hang: true },
  pumpkin: { r: 0.55, long: 0.78, n: 2, color: "#e07b1e", ribs: 10 }, spaghetti_squash: { r: 0.3, long: 1.6, n: 3, color: "#e8c95a" },
  patty_pan: { r: 0.22, long: 0.45, n: 4, color: "#efe7a0", ribs: 12 }, strawberry: { r: 0.045, long: 1.3, n: 10, color: "#d62828" },
};

// the zone 7a catalog's plants describe their own leaves, flowers and fruit
const CAT_LOOK = new Map<string, CatalogLook>();
for (const c of CATALOG) {
  const id = c.pt.id, l = c.look;
  if (LEAF_OF[id] || COMPOUND[id] || FRUIT[id]) continue; // a plant drawn by hand above wins
  CAT_LOOK.set(id, l);
  if (l.leaf) LEAF_OF[id] = l.leaf;
  if (l.compound) COMPOUND[id] = l.compound;
  if (l.leafColor) LEAF_COLORS[id] = l.leafColor;
  if (l.fruit) FRUIT[id] = l.fruit;
  if (l.flower === "none") NO_FLOWERS.add(id);
}

// ---------------------------------------------------------------- base geometry
interface LeafSpec { w: (t: number) => number; seg: number; fold: number; arch: number; ruffle?: number; z0?: number; tone?: (t: number, s: number) => number }
const PI = Math.PI;
const SPECS: Record<LeafShape, LeafSpec> = {
  lobed: { w: (t) => 0.5 * Math.pow(Math.sin(PI * Math.min(1, t)), 0.55) * (1 - 0.3 * t) * (0.8 + 0.2 * Math.cos(t * 17)), seg: 8, fold: 0.1, arch: 0.16, z0: -0.2, ruffle: 0.02 },
  ovate: { w: (t) => 0.34 * Math.pow(Math.sin(PI * t), 0.85) * (1 - 0.3 * t), seg: 6, fold: 0.22, arch: 0.12 },
  lance: { w: (t) => 0.15 * Math.pow(Math.sin(PI * t), 0.75), seg: 6, fold: 0.18, arch: 0.18 },
  strap: { w: (t) => 0.1 * Math.sqrt(Math.max(0, 1 - Math.pow(t, 7))), seg: 6, fold: 0.35, arch: 0.35 },
  grass: { w: (t) => 0.045 * (1 - t * 0.85), seg: 6, fold: 0.4, arch: 0.45, tone: (_t, s) => (s === 0 ? 1 : 0) },
  heart: { w: (t) => 0.5 * Math.pow(Math.sin(PI * Math.min(1, t)), 0.55) * (1 - 0.35 * t), seg: 6, fold: 0.12, arch: 0.1, z0: -0.18 },
  round: { w: (t) => 0.46 * Math.pow(Math.sin(PI * t), 0.5), seg: 6, fold: 0.18, arch: 0.08, ruffle: 0.06 },
  paddle: { w: (t) => 0.24 * Math.pow(Math.sin(PI * t), 0.7), seg: 7, fold: 0.15, arch: 0.22 },
  petal: { w: (t) => 0.3 * Math.pow(Math.sin(PI * Math.pow(t, 0.65)), 0.8), seg: 5, fold: 0.45, arch: -0.05 },
  eye: { w: (t) => 0.42 * Math.pow(Math.sin(PI * Math.pow(t, 0.6)), 0.7), seg: 5, fold: 0.25, arch: 0.02, tone: (t) => (t < 0.22 ? 1 : 0) },
  rose: { w: (t) => 0.5 * Math.pow(Math.sin(PI * Math.pow(t, 1.5) * 0.97), 0.5), seg: 5, fold: 0.22, arch: 0.14 }, // broad and round-tipped, edges cupped
  ray: { w: (t) => 0.1 * Math.pow(Math.sin(PI * Math.pow(t, 0.45)), 0.45), seg: 4, fold: 0.12, arch: 0.08 },
  recurve: { w: (t) => 0.17 * Math.pow(Math.sin(PI * t), 0.7), seg: 6, fold: 0.25, arch: 0.6 },
  thread: { w: () => 0.03, seg: 4, fold: 0, arch: 0.3 },
  tri: { w: (t) => 0.42 * Math.pow(Math.sin(PI * Math.pow(t, 0.42)), 0.6), seg: 4, fold: 0.15, arch: 0.05 },
};
const leafCache = new Map<string, THREE.BufferGeometry>();
/**
 * A leaf along +Z (length 1), width along X, raised edges, tip drooping. Carries `shade` and
 * `tone` vertex attributes that Kit turns into colours.
 */
function leafGeo(shape: LeafShape, lowPoly = false): THREE.BufferGeometry {
  const key = shape + (lowPoly ? "_lo" : "");
  const hit = leafCache.get(key);
  if (hit) return hit;
  const sp = SPECS[shape];
  const seg = lowPoly ? 2 : sp.seg;
  const cols = lowPoly ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1];
  const pos: number[] = [], shade: number[] = [], tone: number[] = [], idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, w = sp.w(Math.max(t, 0.001));
    const z = (sp.z0 ?? 0) + t * (1 - (sp.z0 ?? 0));
    for (const s of cols) {
      const edge = Math.abs(s);
      const y = -sp.arch * t * t + sp.fold * edge * w + (sp.ruffle ?? 0) * Math.sin(t * 22 + s * 3) * edge;
      pos.push(s * w, y, z);
      shade.push((0.72 + 0.33 * Math.pow(t, 0.6)) * (s === 0 ? 1.12 : 1 - 0.06 * edge));
      tone.push(sp.tone ? sp.tone(t, s) : Math.pow(edge, 1.6) * 0.95); // default: a second colour toward the edges (coleus)
    }
  }
  const NC = cols.length;
  for (let i = 0; i < seg; i++) for (let j = 0; j < NC - 1; j++) {
    const a = i * NC + j, b = a + 1, c = a + NC, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  let g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("shade", new THREE.Float32BufferAttribute(shade, 1));
  g.setAttribute("tone", new THREE.Float32BufferAttribute(tone, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g = g.toNonIndexed();
  leafCache.set(key, g);
  return g;
}
function prep(g: THREE.BufferGeometry) {
  const n = g.index ? g.toNonIndexed() : g;
  n.deleteAttribute("uv");
  return n;
}
/** Tapered stem: radius 1 at the bottom, 0.7 at the top. */
const STEM = prep(new THREE.CylinderGeometry(0.7, 1, 1, 6, 1, true).translate(0, 0.5, 0));
const BALL = prep(new THREE.IcosahedronGeometry(1, 1));
const BALL0 = prep(new THREE.IcosahedronGeometry(1, 0)); // for tiny florets and berries
const SMOOTH = prep(new THREE.IcosahedronGeometry(1, 2));
const DOME = prep(new THREE.SphereGeometry(1, 12, 5, 0, PI * 2, 0, PI / 2));
const CONE = prep(new THREE.ConeGeometry(1, 1, 10, 1).translate(0, 0.5, 0));
const TUBE = prep(new THREE.CylinderGeometry(1, 0.45, 1, 10, 1, true).translate(0, 0.5, 0)); // flared trumpet, wide end up
const RING = prep(new THREE.TorusGeometry(1, 0.03, 4, 18).rotateX(PI / 2));
/** Ribbed fruit (pumpkin, pattypan): a sphere pushed in along `ribs` grooves. */
const ribCache = new Map<number, THREE.BufferGeometry>();
function ribbed(ribs: number) {
  const hit = ribCache.get(ribs);
  if (hit) return hit;
  const g = new THREE.SphereGeometry(1, 28, 14);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x), k = 1 - 0.09 * Math.pow(Math.abs(Math.cos((a * ribs) / 2)), 0.6) * (1 - y * y);
    p.setXYZ(i, x * k, y * (1 - 0.18 * (1 - Math.abs(y))), z * k);
  }
  g.computeVertexNormals();
  const out = prep(g);
  ribCache.set(ribs, out);
  return out;
}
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
/** Compass angle `a` (position cos a, sin a) → leaf yaw pointing that way. */
const out = (a: number) => PI / 2 - a;
/** Unit direction of a leaf with this yaw / pitch (see Kit.leaf). */
const dirOf = (yaw: number, pitch: number): V3 => [Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
const addV = (a: V3, b: V3, s = 1): V3 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];

class Kit {
  parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private e = new THREE.Euler();
  constructor(public r: () => number) {}
  /** random in [a, b) */
  u(a = 0, b = 1) { return a + (b - a) * this.r(); }
  pick<T>(xs: T[]) { return xs[Math.floor(this.r() * xs.length)]; }
  addQ(geo: THREE.BufferGeometry, color: THREE.Color, pos: V3, q: THREE.Quaternion, scale: V3, color2?: THREE.Color) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", geo.attributes.position.clone());
    g.setAttribute("normal", geo.attributes.normal.clone());
    g.applyMatrix4(this.m.compose(new THREE.Vector3(...pos), q, new THREE.Vector3(...scale)));
    const n = g.attributes.position.count, c = new Float32Array(n * 3);
    const sh = geo.attributes.shade as THREE.BufferAttribute | undefined, to = geo.attributes.tone as THREE.BufferAttribute | undefined;
    const c2 = color2 ?? color;
    for (let i = 0; i < n; i++) {
      const s = sh ? sh.getX(i) : 1, t = to ? to.getX(i) : 0;
      c[i * 3] = (color.r + (c2.r - color.r) * t) * s;
      c[i * 3 + 1] = (color.g + (c2.g - color.g) * t) * s;
      c[i * 3 + 2] = (color.b + (c2.b - color.b) * t) * s;
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    this.parts.push(g);
  }
  q(rot: V3) { return new THREE.Quaternion().setFromEuler(this.e.set(rot[0], rot[1], rot[2], "YXZ")); }
  add(geo: THREE.BufferGeometry, color: THREE.Color, pos: V3, rot: V3, scale: V3, color2?: THREE.Color) {
    this.addQ(geo, color, pos, this.q(rot), scale, color2);
  }
  /** Leaf from `at`, pointing along compass `yaw` (see `out`), tilted `pitch` (negative = tip up). */
  leaf(color: THREE.Color, at: V3, yaw: number, pitch: number, len: number, width = 1, shape: LeafShape = "ovate", color2?: THREE.Color, lowPoly = false) {
    this.add(leafGeo(shape, lowPoly), color, at, [pitch, yaw, this.u(-0.3, 0.3)], [len * width, len, len], color2);
  }
  /** Compound leaf: a stalk with leaflets in pairs and one at the tip. */
  compound(color: () => THREE.Color, stalkCol: THREE.Color, at: V3, yaw: number, pitch: number, len: number, n: number, shape: LeafShape, color2?: THREE.Color) {
    const d = dirOf(yaw, pitch);
    if (n === 3) { // trifoliate: three leaflets fanned from the stalk tip
      const tip = addV(at, d, len * 0.55);
      this.stem(stalkCol, at, tip, Math.max(0.006, len * 0.02));
      for (let i = -1; i <= 1; i++) this.leaf(color(), tip, yaw + i * 1.15, pitch + 0.25 + Math.abs(i) * 0.2, len * 0.5, 1, shape, color2);
      return;
    }
    const tip = addV(at, d, len);
    this.stem(stalkCol, at, tip, Math.max(0.006, len * 0.015));
    const pairs = Math.floor((n - 1) / 2);
    for (let i = 0; i < pairs; i++) {
      const t = 0.3 + (0.62 * i) / Math.max(1, pairs);
      const p = addV(at, d, len * t), ll = len * 0.42 * (1 - 0.25 * t);
      this.leaf(color(), p, yaw + 1.15, pitch + 0.3, ll, 0.9, shape, color2);
      this.leaf(color(), p, yaw - 1.15, pitch + 0.3, ll, 0.9, shape, color2);
    }
    this.leaf(color(), tip, yaw, pitch + 0.2, len * 0.38, 0.9, shape, color2);
  }
  stem(color: THREE.Color, a: V3, b: V3, radius: number) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const L = d.length();
    if (L < 1e-4) return;
    this.addQ(STEM, color, a, new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), [radius, L, radius]);
  }
  /** Bent stem through a bulge `bend` at the middle (smoother look than one straight segment). */
  curve(color: THREE.Color, a: V3, b: V3, bend: V3, radius: number, segs = 3) {
    let prev = a;
    for (let i = 1; i <= segs; i++) {
      const t = i / segs, k = 4 * t * (1 - t);
      const p: V3 = [a[0] + (b[0] - a[0]) * t + bend[0] * k, a[1] + (b[1] - a[1]) * t + bend[1] * k, a[2] + (b[2] - a[2]) * t + bend[2] * k];
      this.stem(color, prev, p, radius * (1 - 0.25 * (i - 1) / segs));
      prev = p;
    }
  }
  ball(color: THREE.Color, at: V3, r: number, sy = 1, geo = r < 0.07 ? BALL0 : BALL) {
    this.add(geo, color, at, [this.u(-0.3, 0.3), this.u(0, 6.28), 0], [r, r * sy, r]);
  }
  /** Place `geo` in a frame turned by `qBase` around `origin`. */
  local(geo: THREE.BufferGeometry, color: THREE.Color, origin: V3, qBase: THREE.Quaternion, offset: THREE.Vector3, qLocal: THREE.Quaternion, scale: V3, color2?: THREE.Color) {
    const o = offset.clone().applyQuaternion(qBase);
    this.addQ(geo, color, [origin[0] + o.x, origin[1] + o.y, origin[2] + o.z], qBase.clone().multiply(qLocal), scale, color2);
  }
  build() {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    return g;
  }
}

const C = (hex: string) => new THREE.Color(hex);
const GREEN = C("#4a7a2c"), STEMC = C("#71983f"), BARK = C("#6b5644"), STUB = C("#8a6f52"), TAN = C("#b49a6a"), SEPAL = C("#3f6b25");

// ---------------------------------------------------------------- flowers
/** Frame for a flower at `at` facing up, tilted `tilt` toward compass yaw `yaw`. */
const faceQ = (k: Kit, tilt: number, yaw: number) => k.q([tilt, yaw, 0]);
const qy = (a: number) => new THREE.Quaternion().setFromAxisAngle(UP, a);
const qx = (a: number) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const NOQ = new THREE.Quaternion();

/** Daisy-type head: rays around a centre (sunflower, black-eyed Susan, zinnia, coreopsis...). */
function daisy(k: Kit, at: V3, r: number, petal: THREE.Color, centre: THREE.Color, opts: { n?: number; tilt?: number; yaw?: number; droop?: number; cone?: number; rings?: number; disc?: number } = {}) {
  const qb = faceQ(k, opts.tilt ?? 0, opts.yaw ?? k.u(0, 6.28));
  const n = opts.n ?? 13, rings = opts.rings ?? 1, disc = opts.disc ?? 0.32;
  for (let ring = 0; ring < rings; ring++) for (let i = 0; i < n; i++) {
    const a = ((i + ring * 0.5) / n) * PI * 2 + k.u(-0.06, 0.06);
    const pc = petal.clone().offsetHSL(k.u(-0.01, 0.01), 0, k.u(-0.05, 0.04));
    k.local(leafGeo("ray"), pc, at, qb, V(Math.sin(a) * r * disc * 0.9, 0, Math.cos(a) * r * disc * 0.9),
      qy(a).multiply(qx((opts.droop ?? 0.08) - ring * 0.12 + k.u(-0.08, 0.08))), [r * 1.1, r, r * (1 - disc) * (1 - ring * 0.1)]);
  }
  if (opts.cone) k.local(CONE, centre, at, qb, V(0, -r * 0.05, 0), NOQ, [r * disc, r * opts.cone, r * disc]);
  else k.local(DOME, centre, at, qb, V(0, -r * 0.03, 0), NOQ, [r * disc, r * disc * 0.35, r * disc]);
}
/** Many layers of cupped petals (dahlia, marigold). */
function pompom(k: Kit, at: V3, r: number, col: THREE.Color, inner: THREE.Color, tilt = 0) {
  const qb = faceQ(k, tilt, k.u(0, 6.28));
  const layers = 5;
  for (let L = 0; L < layers; L++) {
    const f = L / (layers - 1), n = Math.round(14 - L * 1.5);
    const c = col.clone().lerp(inner, f * 0.6);
    for (let i = 0; i < n; i++) {
      const a = ((i + L * 0.37) / n) * PI * 2;
      k.local(leafGeo("petal"), c.clone().offsetHSL(0, 0, k.u(-0.04, 0.03)), at, qb, V(0, r * 0.12 * f, 0),
        qy(a).multiply(qx(0.15 - f * 1.25)), [r * 0.55, r, r * (1 - f * 0.5)]);
    }
  }
}
/** Double, rose-like flower facing `yaw`: broad open outer petals around a cupped, crowded centre. */
function rose(k: Kit, at: V3, r: number, col: THREE.Color, heart: THREE.Color, tilt: number, yaw: number) {
  const qb = faceQ(k, tilt, yaw);
  // [petals, how closed, length, width, colour toward the heart]
  for (const [n, close, len, w, t] of [[6, 0.15, 1, 1.1, 0], [6, 0.5, 0.82, 0.95, 0.12], [5, 0.85, 0.64, 0.8, 0.3], [4, 1.15, 0.5, 0.6, 0.6]]) {
    const c = col.clone().lerp(heart, t);
    for (let i = 0; i < n; i++) {
      const a = ((i + close) / n) * PI * 2 + k.u(-0.12, 0.12);
      k.local(leafGeo("rose"), c.clone().offsetHSL(0, 0, k.u(-0.03, 0.01)), at, qb, V(0, 0, 0),
        qy(a).multiply(qx(-close + k.u(-0.08, 0.08))), [r * w, r, r * len]);
    }
  }
}
/** Bowl or saucer of broad petals (tulip cup, crocus, hibiscus, hollyhock, petunia...). */
function bowl(k: Kit, at: V3, r: number, col: THREE.Color, opts: { n?: number; open?: number; tilt?: number; eye?: THREE.Color; shape?: LeafShape; width?: number; twoRings?: boolean } = {}) {
  const qb = faceQ(k, opts.tilt ?? 0, k.u(0, 6.28));
  const n = opts.n ?? 5, open = opts.open ?? 0.9; // 0 = closed cup, ~1.45 = flat
  const shape = opts.shape ?? (opts.eye ? "eye" : "petal");
  const rings = opts.twoRings ? 2 : 1;
  for (let ring = 0; ring < rings; ring++) for (let i = 0; i < n; i++) {
    const a = ((i + ring * 0.5) / n) * PI * 2 + k.u(-0.05, 0.05);
    k.local(leafGeo(shape), col.clone().offsetHSL(0, 0, k.u(-0.04, 0.03)), at, qb, V(0, 0, 0),
      qy(a).multiply(qx(-1.45 + open - ring * 0.15 + k.u(-0.06, 0.06))), [r * (opts.width ?? 1.6), r, r], opts.eye);
  }
}
/** Trumpet flower (daffodil corona, morning glory, moonflower, squash). */
function trumpet(k: Kit, at: V3, r: number, petal: THREE.Color, tube: THREE.Color, tilt: number, petals = 6) {
  const qb = faceQ(k, tilt, k.u(0, 6.28));
  for (let i = 0; i < petals; i++) {
    const a = (i / petals) * PI * 2;
    k.local(leafGeo("petal"), petal, at, qb, V(0, r * 0.5, 0), qy(a).multiply(qx(-0.25)), [r * 1.2, r, r]);
  }
  k.local(TUBE, tube, at, qb, V(0, -r * 0.1, 0), NOQ, [r * 0.42, r * 0.75, r * 0.42]);
}
/** Lily: six recurved petals and stamens, facing out and up. */
function lily(k: Kit, at: V3, r: number, col: THREE.Color) {
  const qb = faceQ(k, k.u(0.5, 0.9), k.u(0, 6.28));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + (i % 2) * 0.1;
    k.local(leafGeo("recurve"), col.clone().offsetHSL(0, 0, k.u(-0.04, 0.03)), at, qb, V(0, 0, 0), qy(a).multiply(qx(-0.75)), [r * 1.3, r, r]);
  }
  const anther = C("#6b2e12");
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + 0.3;
    const tip = V(Math.sin(a) * r * 0.25, r * 0.7, Math.cos(a) * r * 0.25).applyQuaternion(qb);
    const p: V3 = [at[0] + tip.x, at[1] + tip.y, at[2] + tip.z];
    k.stem(C("#c9c27a"), at, p, 0.004);
    k.ball(anther, p, r * 0.05, 1.8);
  }
}
/** A dense tapering spike of florets (snapdragon, hollyhock, hyacinth bean). */
function spike(k: Kit, col: () => THREE.Color, base: V3, h: number, r: number, floret: "puff" | "saucer" = "puff") {
  const n = Math.max(5, Math.round(h / (r * 1.3)));
  for (let i = 0; i < n; i++) {
    const t = i / n, a = i * 2.4, rr = r * (1 - t * 0.6);
    const p: V3 = [base[0] + Math.cos(a) * rr * 0.6, base[1] + h * t, base[2] + Math.sin(a) * rr * 0.6];
    if (t > 0.82) { k.ball(SEPAL.clone().lerp(col(), 0.3), p, rr * 0.55, 1.4); continue; } // buds at the top
    if (floret === "saucer") bowl(k, p, rr, col(), { n: 5, open: 1.25, tilt: 1.3 + k.u(-0.2, 0.2), eye: C("#f5e6a8"), shape: "eye", width: 1.9 });
    else {
      const c = col();
      k.ball(c, p, rr * 0.7, 1.15);
      k.leaf(c.clone().offsetHSL(0, 0, 0.06), [p[0], p[1] - rr * 0.2, p[2]], out(a), -0.2, rr * 1.2, 1.4, "petal");
    }
  }
}
/** Flat-topped cluster of tiny florets (milkweed, dill, nandina). */
function umbel(k: Kit, col: () => THREE.Color, at: V3, r: number, n = 18, size = 0.03) {
  for (let i = 0; i < n; i++) {
    const a = k.u(0, 6.28), d = Math.sqrt(k.u()) * r;
    const p: V3 = [at[0] + Math.cos(a) * d, at[1] + r * 0.25 * (1 - (d / r) ** 2), at[2] + Math.sin(a) * d];
    k.stem(STEMC, at, p, 0.004);
    k.ball(col(), p, size);
  }
}
/** Spiky ball (bee balm, clover head, cornflower): tubes radiating up and out. */
function burst(k: Kit, col: THREE.Color, at: V3, r: number, n = 22, core = C("#5a3d2e")) {
  k.ball(core, at, r * 0.35);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2 * 3.1, up = k.u(-1.2, -0.05);
    k.leaf(col.clone().offsetHSL(0, 0, k.u(-0.05, 0.05)), at, out(a), up, r, 0.9, "ray");
  }
}
/** Panicle: cone-shaped cluster of crinkly florets (crape myrtle). */
function panicle(k: Kit, col: () => THREE.Color, at: V3, h: number, r: number) {
  const n = Math.round(10 + h * 25);
  for (let i = 0; i < n; i++) {
    const t = k.u(), a = k.u(0, 6.28), rr = r * (1 - t) * Math.sqrt(k.u());
    k.ball(col(), [at[0] + Math.cos(a) * rr, at[1] + t * h, at[2] + Math.sin(a) * rr], Math.max(0.03, r * 0.22));
  }
}

// ---------------------------------------------------------------- builder
/**
 * A tunnel arch the plant can climb, in the plant's own frame (feet): the arch spans along
 * `axis`, its centre line is `c` from the plant, half-width `r`, top at `rise`.
 */
export interface ArchSupport { axis: "x" | "z"; c: number; r: number; rise: number }
/** A pot the plant grows in: its rim (centre offset from the plant, radius) and how far down its side a stem can hang (feet). */
export interface PotRim { cx: number; cz: number; r: number; drop: number }
export interface PlantLook { phase: Phase; seed: string; count?: number; month?: number; arch?: ArchSupport; single?: boolean; pot?: PotRim }

/**
 * A drift of `spots.length` plants (offsets in feet). Up to six are built for real; the rest are
 * those, turned and resized a little, so a big drift stays cheap but no two neighbours match.
 */
export function buildCluster(pt: PlantType, look: PlantLook, spots: { x: number; z: number }[]): THREE.BufferGeometry | null {
  const variants: THREE.BufferGeometry[] = [];
  for (let v = 0; v < Math.min(6, spots.length); v++) {
    const g = buildPlant(pt, { ...look, seed: look.seed + "#" + v, count: undefined, single: true });
    if (g) variants.push(g);
  }
  if (!variants.length) return null;
  const r = rng(look.seed + "drift");
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), pos = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const parts = spots.map((s, i) => {
    const g = variants[i % variants.length].clone();
    const k = 0.85 + r() * 0.3; // plants in a drift are never all the same size
    m.compose(pos.set(s.x, 0, s.z), q.setFromAxisAngle(up, r() * 6.283), sc.set(k, 0.88 + r() * 0.24, k));
    return g.applyMatrix4(m);
  });
  const out = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  variants.forEach((g) => g.dispose());
  return out;
}
type LeafFn = (at: V3, yaw: number, pitch: number, len: number, width?: number) => void;

/** Build a merged plant geometry for one placement in one phase. Returns null when nothing shows. */
export function buildPlant(pt: PlantType, look: PlantLook): THREE.BufferGeometry | null {
  const { phase } = look;
  if (phase === "not_yet" || phase === "gone" || phase === "indoors") return null;
  const form = formOf(pt);
  const k = new Kit(rng(look.seed));
  const fullR = pt.spreadIn / 24, fullH = Math.max(pt.heightIn / 12, 0.3);
  const month = look.month ?? 7;
  const winter = month <= 2 || month >= 11;

  // an established woody plant keeps its size all season; only its leaves and flowers change
  const woody = (form === "tree" || form === "shrub") && (phase === "young" || phase === "growing" || phase === "fading");
  const size = woody ? 1 : { planted: 0.22, young: 0.45, growing: 0.8, bloom: 1, fading: 0.92, dormant: 1 }[phase as "bloom"] ?? 1;
  const R = fullR * size, H = fullH * size;
  const own = C(pt.color ?? "#e57373");
  const lc = LEAF_COLORS[pt.id];
  const leafBase = lc ? C(lc[0]) : GREEN.clone();
  const leaf2 = lc?.[1] ? C(lc[1]) : undefined;
  if (pt.id === "nandina" && winter) leafBase.lerp(C("#a8322a"), 0.75); // nandina turns red in winter
  const fading = phase === "fading";
  const leafCol = () => {
    const c = leafBase.clone().offsetHSL(k.u(-0.015, 0.015), k.u(-0.06, 0.04), k.u(-0.06, 0.05));
    return fading ? c.lerp(TAN, k.u(0.35, 0.75)) : c;
  };
  const leafShape: LeafShape = LEAF_OF[pt.id] ?? "ovate";
  const comp = COMPOUND[pt.id];
  /** One leaf of this plant (simple or compound). */
  const leaf: LeafFn = (at, yaw, pitch, len, width = 1) => {
    if (comp) k.compound(leafCol, STEMC, at, yaw, pitch, len, comp.n, comp.shape, leaf2);
    else k.leaf(leafCol(), at, yaw, pitch, len, width, leafShape, leaf2);
  };
  const droop = fading ? 0.5 : 0;
  const flowers = phase === "bloom" && !NO_FLOWERS.has(pt.id);
  const flowerCol = () => own.clone().offsetHSL(k.u(-0.015, 0.015), 0, k.u(-0.05, 0.05));

  if (phase === "dormant") {
    if (form === "bulb") return null; // nothing above ground
    if (pt.id === "nandina") { nandina(k, leafCol, fullR, fullH, winter); return k.build(); }
    if (form === "tree" || form === "shrub") bareWood(k, fullR, fullH, form, pt.id);
    else for (let i = 0; i < 7; i++) { // cut-back stubs
      const a = k.u(0, 6.28), d = k.u(0, fullR * 0.4);
      k.stem(STUB, [Math.cos(a) * d, 0, Math.sin(a) * d], [Math.cos(a) * d * 1.2, k.u(0.12, 0.35), Math.sin(a) * d * 1.2], 0.015);
    }
    return k.build();
  }

  switch (form) {
    case "bush": {
      const tomato = pt.id === "tomato", pepper = !tomato && pt.id !== "basil";
      const mainR = Math.max(0.015, R * 0.04);
      k.curve(STEMC, [0, 0, 0], [k.u(-0.1, 0.1) * R, H * 0.9, k.u(-0.1, 0.1) * R], [R * 0.08, 0, 0], mainR);
      const n = phase === "planted" ? 3 : phase === "young" ? 8 : tomato ? 38 : 34;
      for (let i = 0; i < n; i++) {
        const t = (i + k.u()) / n, a = i * 2.4 + k.u(-0.3, 0.3);
        const y = H * (0.1 + 0.82 * t);
        // tomatoes are tall and loose; peppers and basil fork low into a rounded bush, widest mid-height
        const d = tomato ? R * (0.4 + 0.5 * k.u()) * (1 - 0.35 * t) : R * (0.55 + 0.45 * k.u()) * Math.sin(PI * (0.2 + 0.7 * t));
        const p: V3 = [Math.cos(a) * d, y + k.u(-0.05, 0.1) * H, Math.sin(a) * d];
        k.curve(STEMC, [0, y * 0.9, 0], p, [0, H * 0.05, 0], Math.max(0.008, mainR * 0.5), 2);
        if (tomato) leaf(p, out(a) + k.u(-0.6, 0.6), k.u(-0.1, 0.6) + droop, R * k.u(0.6, 0.85));
        else for (let j = 0; j < 4; j++) {
          const q: V3 = [p[0] * (0.55 + j * 0.15), p[1] - (3 - j) * 0.03, p[2] * (0.55 + j * 0.15)];
          leaf(q, out(a) + k.u(-1.1, 1.1), k.u(-0.3, 0.5) + droop, R * k.u(0.3, 0.42), 0.85);
        }
      }
      if (tomato && phase !== "planted") cage(k, Math.max(0.55, fullR * 0.75), Math.min(fullH, 4.5));
      if (flowers && !FRUIT[pt.id] && CAT_LOOK.get(pt.id)?.flower) {
        const cl = CAT_LOOK.get(pt.id)!;
        for (let i = 0; i < 12; i++) { const a = k.u(0, 6.28), d = Math.sqrt(k.u()) * R * 0.7; styledFlower(k, cl.flower, [Math.cos(a) * d, H * k.u(0.85, 1.05), Math.sin(a) * d], 0.05, flowerCol, cl.eye); }
      } else if (flowers) fruit(k, pt, own, R * 0.8, H * 0.15, H * 0.8);
      else if (phase === "growing" && (tomato || pepper))
        for (let i = 0; i < 6; i++) bowl(k, [k.u(-R, R) * 0.6, H * k.u(0.4, 0.85), k.u(-R, R) * 0.6], 0.04, C(tomato ? "#f2d33a" : "#f3f1e6"), { n: 5, open: 1.1, tilt: 1.8, shape: "lance", width: 2 });
      break;
    }
    case "vine": {
      const stems = phase === "planted" ? 1 : phase === "young" ? 2 : 3;
      if (look.arch) { archVine(k, pt, look.arch, stems, H, R, size, leaf, droop, flowers, own); break; }
      for (let s = 0; s < stems; s++) {
        const a0 = (s / stems) * 6.28 + k.u(-0.4, 0.4);
        let prev: V3 = [0, 0, 0];
        const steps = Math.max(3, Math.round(H / 0.25));
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, a = a0 + t * 6;
          const p: V3 = [Math.cos(a) * R * 0.35, H * t, Math.sin(a) * R * 0.35];
          k.stem(pt.id === "malabar_spinach" ? C("#8c2f4a") : STEMC, prev, p, 0.012);
          const ll = Math.max(0.25, R * 0.45) * Math.min(1, size * 1.3);
          leaf(p, out(a) + k.u(-0.6, 0.6), k.u(-0.1, 0.5) + droop, ll * k.u(0.7, 1));
          if (i % 2 === 0) leaf(p, out(a) + PI + k.u(-0.6, 0.6), k.u(-0.1, 0.5) + droop, ll * k.u(0.6, 0.9));
          if (flowers && k.u() < 0.3) {
            const fp: V3 = [p[0] * 1.5, p[1], p[2] * 1.5];
            if (pt.id === "moonflower") trumpet(k, fp, 0.22, C("#f4f6f2"), C("#e9efe0"), 1.1, 0);
            else if (pt.id === "morning_glory") trumpet(k, fp, 0.13, own, C("#f3f0f7"), 1.1, 0);
            else if (pt.id === "cucumber" || pt.id === "bottle_gourd") bowl(k, fp, 0.07, C(pt.id === "cucumber" ? "#f4d63a" : "#f4f2ea"), { n: 5, open: 1.1, tilt: 1.3 });
            else if (pt.id === "hyacinth_bean") spike(k, () => own.clone().offsetHSL(0, 0, k.u(-0.03, 0.1)), fp, 0.35, 0.04);
            else if (CAT_LOOK.get(pt.id)?.flower) { const cl = CAT_LOOK.get(pt.id)!; styledFlower(k, cl.flower, fp, 0.09, () => own.clone().offsetHSL(0, 0, k.u(-0.04, 0.04)), cl.eye); }
            else bowl(k, fp, 0.04, C("#f2f0e8"), { n: 4, open: 0.7, tilt: 1.4 });
          }
          prev = p;
        }
      }
      if (flowers) fruit(k, pt, own, R * 0.55, H * 0.2, H * 0.9);
      break;
    }
    case "sprawl": {
      const runners = phase === "planted" ? 2 : phase === "young" ? 3 : 6;
      const big = Math.max(0.22, Math.min(1.1, R * 0.45)); // squash leaves get to a foot across
      for (let s = 0; s < runners; s++) {
        const a = (s / runners) * 6.28 + k.u(-0.3, 0.3);
        const len = R * k.u(0.7, 1);
        const steps = Math.max(2, Math.round(len / 0.45));
        let prev: V3 = [0, 0.04, 0];
        const pot = look.pot;
        for (let i = 1; i <= steps; i++) {
          const t = i / steps, aa = a + Math.sin(t * 3) * 0.3;
          const p: V3 = [Math.cos(aa) * len * t, 0.05, Math.sin(aa) * len * t];
          if (pot) { // past the rim the runner spills over and hangs down the side of the pot
            const over = Math.hypot(p[0] - pot.cx, p[2] - pot.cz) - pot.r;
            if (over > 0) {
              const dx = (p[0] - pot.cx) / (over + pot.r), dz = (p[2] - pot.cz) / (over + pot.r);
              const hang = Math.min(pot.drop * 0.8, over * 1.5);
              const out2 = Math.min(over, 0.15 + over * 0.15); // stays close to the pot's side
              p[0] = pot.cx + dx * (pot.r + out2); p[2] = pot.cz + dz * (pot.r + out2);
              p[1] = 0.08 - hang;
            } else p[1] = 0.08;
          }
          k.stem(STEMC, prev, p, 0.022);
          if (pt.id === "sweet_potato_vine" || pt.family !== "Cucurbitaceae") leaf(p, out(aa) + k.u(-1.2, 1.2), k.u(-0.4, 0.2) + droop, pt.family !== "Cucurbitaceae" && pt.id !== "sweet_potato_vine" ? Math.max(0.12, Math.min(big * 0.5, R * 0.3)) : big * 0.7);
          else { // squash: leaves held up on tall hollow petioles
            const top: V3 = [p[0] + k.u(-0.1, 0.1), Math.max(0.15, Math.min(H, big * 1.4) * k.u(0.6, 1)), p[2] + k.u(-0.1, 0.1)];
            k.stem(STEMC, p, top, 0.02);
            leaf(top, out(aa) + k.u(-1.4, 1.4), k.u(-0.25, 0.25) + droop * 1.5, big);
          }
          if (flowers && CAT_LOOK.get(pt.id)?.flower && pt.family !== "Cucurbitaceae") { const cl = CAT_LOOK.get(pt.id)!; for (let f = 0; f < 2; f++) styledFlower(k, cl.flower, [p[0] + k.u(-0.1, 0.1), 0.12 + k.u(0, 0.06), p[2] + k.u(-0.1, 0.1)], 0.06, flowerCol, cl.eye); }
          else if (flowers && pt.id !== "sweet_potato_vine" && k.u() < 0.22) trumpet(k, [p[0], 0.2, p[2]], 0.12, C("#f2b62a"), C("#e9a51f"), 0.6, 5);
          prev = p;
        }
      }
      if (flowers) fruit(k, pt, own, R * 0.55, 0, 0);
      break;
    }
    case "bulb": {
      // a bulb "spot" is drawn as a small group of stems
      // one bulb in a drift is one plant; a lone "spot" is drawn as a little clump
      const clumps = look.single ? 1 : Math.min(Math.max(look.count ?? 1, 3), 7);
      for (let c = 0; c < clumps; c++) {
        const ca = k.u(0, 6.28), cd = clumps > 1 ? k.u(0.2, 1) * Math.max(fullR, 0.3) * 0.8 : 0;
        const o: V3 = [Math.cos(ca) * cd, 0, Math.sin(ca) * cd];
        if (pt.id === "lily") { // leafy stem, leaves in whorls
          const h = H * k.u(0.85, 1);
          k.stem(STEMC, o, [o[0], h, o[2]], 0.018);
          const nl = Math.round(10 * Math.max(size, 0.4));
          for (let i = 0; i < nl; i++) k.leaf(leafCol(), [o[0], h * (0.1 + 0.75 * (i / nl)), o[2]], i * 2.4, -0.5 + droop, 0.33, 1, "lance");
          if (flowers) for (let f = 0; f < 2; f++) lily(k, [o[0] + k.u(-0.06, 0.06), h - f * 0.12, o[2] + k.u(-0.06, 0.06)], Math.max(0.17, fullR * 0.45), flowerCol());
          else if (phase === "growing") k.ball(C("#9cb06b"), [o[0], h, o[2]], 0.04, 2.2);
          continue;
        }
        const nl = phase === "planted" ? 2 : pt.id === "crocus" ? 5 : 3;
        for (let i = 0; i < nl; i++) k.leaf(leafCol(), o, k.u(0, 6.28), k.u(-1.4, -1.0) + droop * 1.4, H * k.u(0.6, 0.95), 1, leafShape, leaf2);
        if (flowers || phase === "growing") {
          const top: V3 = [o[0] + k.u(-0.05, 0.05), H, o[2] + k.u(-0.05, 0.05)];
          k.stem(STEMC, o, top, 0.012);
          if (!flowers) { k.ball(C("#9cb06b"), top, 0.035, 1.8); continue; }
          if (pt.id === "tulip") bowl(k, top, Math.max(0.16, fullR * 0.45), flowerCol(), { n: 3, open: 0.25, twoRings: true, width: 1.5 });
          else if (pt.id === "daffodil") trumpet(k, top, Math.max(0.13, fullR * 0.38), flowerCol(), C("#f2a81d"), 1.35);
          else if (pt.id === "crocus") bowl(k, [top[0], Math.max(0.2, top[1]), top[2]], 0.1, flowerCol(), { n: 3, open: 0.45, twoRings: true, eye: C("#f2c230"), width: 1.3 });
          else if (CAT_LOOK.get(pt.id)?.flower) { const cl = CAT_LOOK.get(pt.id)!; styledFlower(k, cl.flower, top, cl.flower === "spike" ? Math.max(0.05, fullR * 0.25) : Math.max(0.08, fullR * 0.35), flowerCol, cl.eye); }
          else bowl(k, top, 0.12, flowerCol(), { n: 6, open: 0.6 });
        }
      }
      break;
    }
    case "stalk": {
      const canna = pt.id.startsWith("canna"), sun = pt.id === "sunflower", holly = pt.id === "hollyhock", dahlia = pt.id === "dahlia";
      const cl = CAT_LOOK.get(pt.id);
      const stems = sun || phase === "planted" || pt.id === "corn" || pt.id === "okra" ? 1 : canna ? 5 : dahlia ? 4 : 3;
      // catalog stalks: corn's long arching blades, okra's and elephant ears' big leaves
      const catLeaf = !cl ? 0.5 : cl.leaf === "grass" ? 2.4 : pt.id === "elephant_ear" ? 2 : cl.leaf === "lobed" || cl.leaf === "heart" || cl.leaf === "round" ? 0.85 : 0.6;
      for (let s = 0; s < stems; s++) {
        const a = k.u(0, 6.28), d = stems > 1 ? R * k.u(0.1, 0.35) : 0;
        const base: V3 = [Math.cos(a) * d, 0, Math.sin(a) * d];
        const h = H * k.u(0.8, 1);
        const top: V3 = [base[0] * 1.3, h, base[2] * 1.3];
        k.curve(dahlia ? C("#5a6b2f") : STEMC, base, top, [k.u(-0.1, 0.1), 0, k.u(-0.1, 0.1)], Math.max(0.02, fullR * (sun ? 0.07 : 0.035)));
        if (holly) { // big round leaves low down, the stalk is mostly flowers
          for (let i = 0; i < 9; i++) {
            const la = i * 2.4 + k.u(-0.3, 0.3), y = 0.1 + i * 0.09;
            const at: V3 = [base[0] + Math.cos(la) * 0.15, y, base[2] + Math.sin(la) * 0.15];
            k.stem(STEMC, [base[0], y * 0.6, base[2]], at, 0.012);
            leaf(at, out(la), 0.1 + droop + k.u(0, 0.25), Math.max(0.25, 0.75 * size * (1 - i * 0.05)));
          }
        } else {
          const nl = Math.max(3, Math.round(h / (canna ? 0.5 : 0.4)));
          for (let i = 0; i < nl; i++) {
            const t = (i + 0.5) / nl;
            const p: V3 = [base[0] + (top[0] - base[0]) * t, h * t * 0.85, base[2] + (top[2] - base[2]) * t];
            const L = Math.max(0.15, (canna ? 1.6 : sun ? 1.15 : dahlia ? 0.8 : catLeaf) * Math.min(1, size * 1.2) * (1.1 - t * 0.6));
            const la = i * 2.6 + k.u(-0.4, 0.4);
            if (canna) k.leaf(leafCol(), p, la, -1.0 + t * 0.4 + droop, L, 1, "paddle");
            else if (sun) { // big leaves on long stalks, drooping
              const at: V3 = [p[0] + Math.cos(la) * L * 0.35, p[1] + L * 0.1, p[2] + Math.sin(la) * L * 0.35];
              k.stem(STEMC, p, at, 0.012);
              leaf(at, out(la), 0.35 + droop + k.u(-0.1, 0.2), L);
            } else leaf(p, out(la), -0.05 + droop + k.u(0, 0.3), L, pt.id === "corn" ? 2.6 : 1);
          }
        }
        if (flowers) {
          if (sun) daisy(k, top, Math.max(0.5, fullR * 0.45), flowerCol(), C("#3e2614"), { n: 21, rings: 2, tilt: 1.15, yaw: out(0), disc: 0.45, droop: 0.05 });
          else if (holly) spike(k, flowerCol, [top[0], h * 0.45, top[2]], h * 0.55, 0.16, "saucer");
          else if (dahlia) pompom(k, top, Math.max(0.16, fullR * 0.28), flowerCol(), own.clone().offsetHSL(0, 0, -0.12), k.u(0.2, 0.7));
          else if (canna) for (let i = 0; i < 6; i++) k.leaf(flowerCol(), [top[0], top[1] + k.u(0, 0.25), top[2]], k.u(0, 6.28), k.u(-1.2, -0.4), 0.28, 1.1, "paddle");
          else if (CAT_LOOK.get(pt.id)?.flower) { const cl = CAT_LOOK.get(pt.id)!; styledFlower(k, cl.flower, top, Math.max(0.1, Math.min(0.3, fullR * 0.2)), flowerCol, cl.eye); }
          else bowl(k, top, 0.1, flowerCol(), { n: 5 });
        } else if (fading && sun) daisy(k, top, Math.max(0.4, fullR * 0.35), C("#5a4630"), C("#3a2a1a"), { n: 21, tilt: 1.9, yaw: out(0), disc: 0.55, droop: 0.9 });
      }
      break;
    }
    case "mound": {
      mound(k, pt, leaf, leafCol, R, H, size, droop, leafShape, leaf2);
      if (pt.id === "radish" && phase === "bloom") for (let i = 0; i < 3; i++) k.ball(C("#d8304a"), [k.u(-0.03, 0.03), 0.02, k.u(-0.03, 0.03)], 0.05, 0.9);
      if (!flowers) break;
      if (pt.id === "strawberry") {
        fruit(k, pt, own, R * 0.8, 0.04, 0.12);
        for (let i = 0; i < 3; i++) moundFlower(k, pt, [k.u(-R, R) * 0.6, H * 0.9, k.u(-R, R) * 0.6], R, H, flowerCol);
        break;
      }
      const tallStems = ["snapdragon", "milkweed", "black_eyed_susan", "balloon_flower", "bee_balm", "wildflower_mix"].includes(pt.id) || !!CAT_LOOK.get(pt.id)?.tall;
      const n = Math.max(3, Math.round(R * R * (tallStems ? 26 : 34)));
      for (let i = 0; i < n; i++) {
        const a = k.u(0, 6.28), d = Math.sqrt(k.u()) * R * 0.85;
        // upright perennials hold flowers above the leaves; bedding plants (petunias, marigolds) sit in them
        const p: V3 = [Math.cos(a) * d, H * (tallStems ? k.u(0.85, 1.1) : k.u(0.5, 0.75)), Math.sin(a) * d];
        k.curve(STEMC, [p[0] * 0.5, H * 0.2, p[2] * 0.5], p, [0, 0.03, 0], 0.007, 2);
        moundFlower(k, pt, p, R, H, flowerCol);
      }
      break;
    }
    case "shrub": {
      if (pt.id === "nandina") {
        nandina(k, leafCol, R, H, winter);
        if (flowers) for (let i = 0; i < 5; i++) umbel(k, () => C("#f4efe0"), [k.u(-R, R) * 0.5, H * k.u(0.85, 1), k.u(-R, R) * 0.5], 0.15, 14, 0.02);
        break;
      }
      if (pt.id === "rose_of_sharon") { // upright, many stems, leafy almost to the ground
        bushy(k, C("#8a7a66"), leafCol, R, H, leafShape, 0.34);
        if (flowers) for (let i = 0, nf = Math.round(R * H * 2.6); i < nf; i++) {
          const a = i * 2.4 + k.u(-0.4, 0.4), t = k.u(0.2, 0.98);
          const d = R * bushWidth(t) * k.u(1.02, 1.12);
          rose(k, [Math.cos(a) * d, H * t, Math.sin(a) * d], k.u(0.2, 0.26), flowerCol(), C("#f3ecc4"), t > 0.85 ? k.u(0.2, 0.8) : k.u(0.9, 1.3), out(a));
        }
        break;
      }
      for (let i = 0; i < 6; i++) {
        const a = k.u(0, 6.28);
        k.curve(BARK, [Math.cos(a) * R * 0.1, 0, Math.sin(a) * R * 0.1], [Math.cos(a) * R * 0.5, H * 0.65, Math.sin(a) * R * 0.5], [0, 0, 0], Math.max(0.02, R * 0.03), 2);
      }
      leafyCrown(k, leafCol, R, H, H * 0.25, phase === "planted" ? 4 : 11, leafShape, pt.id === "rose_mallow" ? 0.35 : 0.22);
      if (flowers) {
        const nf = Math.round(10 + R * 5);
        for (let i = 0; i < nf; i++) {
          const a = k.u(0, 6.28), up = k.u(-0.2, 1), h = Math.sqrt(1 - up * up * 0.5);
          const p: V3 = [Math.cos(a) * R * 0.85 * h, (H * 0.25 + H) / 2 + up * H * 0.36, Math.sin(a) * R * 0.85 * h];
          if (pt.id === "rose_mallow") bowl(k, p, 0.3, flowerCol(), { n: 5, open: 1.15, tilt: 0.6 + up * 0.5, eye: C("#7a0f2a"), width: 1.9 });
          else if (CAT_LOOK.get(pt.id)?.flower) { const cl = CAT_LOOK.get(pt.id)!; styledFlower(k, cl.flower, p, cl.flower === "ball" || cl.flower === "plume" ? 0.14 : 0.08, flowerCol, cl.eye); }
          else k.ball(flowerCol(), p, 0.06);
        }
      }
      break;
    }
    case "tree": {
      if (pt.id === "crape_myrtle") { // grown as a big bush: many stems, leaves to the ground, flower heads all over
        bushy(k, C("#a8907a"), leafCol, R, H, leafShape, 0.32);
        if (flowers) for (let i = 0, nf = Math.round(R * H * 2.4); i < nf; i++) {
          const a = i * 2.4 + k.u(-0.4, 0.4), t = 1 - 0.65 * k.u() * k.u(0.3, 1);
          const d = R * bushWidth(t) * k.u(0.85, 1.05);
          panicle(k, flowerCol, [Math.cos(a) * d, H * t - 0.15, Math.sin(a) * d], 0.65, 0.3);
        }
        break;
      }
      const trunks = 1;
      const crownBase = H * 0.35;
      const barkCol = C("#4f4038");
      for (let i = 0; i < trunks; i++) {
        const a = (i / trunks) * 6.28 + k.u(-0.3, 0.3), lean = trunks > 1 ? R * 0.3 : 0;
        const b: V3 = [Math.cos(a) * 0.12 * (trunks > 1 ? 1 : 0), 0, Math.sin(a) * 0.12 * (trunks > 1 ? 1 : 0)];
        const t: V3 = [Math.cos(a) * lean, crownBase + H * 0.2, Math.sin(a) * lean];
        k.curve(barkCol, b, t, [Math.cos(a) * lean * 0.3, 0, Math.sin(a) * lean * 0.3], Math.max(0.04, H * (trunks > 1 ? 0.012 : 0.02)));
        for (let j = 0; j < 3; j++) { // main limbs into the crown
          const ba = a + k.u(-1, 1);
          k.stem(barkCol, t, [t[0] + Math.cos(ba) * R * 0.45, H * k.u(0.7, 0.9), t[2] + Math.sin(ba) * R * 0.45], Math.max(0.025, H * 0.006));
        }
      }
      const bareBloom = flowers && pt.id === "redbud"; // redbud flowers on bare wood in March, before the leaves
      if (bareBloom) { // branches thick with little magenta flowers
        const top: V3 = [0, crownBase + H * 0.2, 0];
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * 6.28 + k.u(-0.3, 0.3);
          const mid: V3 = [Math.cos(a) * R * 0.5, top[1] + (H - top[1]) * k.u(0.3, 0.6), Math.sin(a) * R * 0.5];
          k.stem(barkCol, top, mid, 0.03);
          for (let j = 0; j < 3; j++) {
            const b = a + k.u(-0.8, 0.8);
            const tip: V3 = [mid[0] + Math.cos(b) * R * 0.45, mid[1] + (H - mid[1]) * k.u(0.4, 1), mid[2] + Math.sin(b) * R * 0.45];
            k.stem(barkCol, mid, tip, 0.015);
            for (const [p0, p1] of [[top, mid], [mid, tip]] as [V3, V3][]) for (let t = 0.15; t < 1; t += 0.07) {
              const p: V3 = [p0[0] + (p1[0] - p0[0]) * t + k.u(-0.05, 0.05), p0[1] + (p1[1] - p0[1]) * t + k.u(-0.04, 0.04), p0[2] + (p1[2] - p0[2]) * t + k.u(-0.05, 0.05)];
              k.ball(flowerCol(), p, 0.045);
            }
          }
        }
      } else leafyCrown(k, leafCol, R, H, crownBase, phase === "planted" ? 5 : 16, leafShape, Math.max(0.16, R * 0.1), true);
      if (flowers && CAT_LOOK.has(pt.id)) for (let i = 0; i < 70; i++) { // blossoms over the outside of the crown
        const a = k.u(0, 6.28), up = k.u(-0.1, 1), rr = R * (0.7 + 0.3 * Math.sqrt(k.u())) * Math.sqrt(1 - up * up * 0.7);
        k.ball(flowerCol(), [Math.cos(a) * rr, crownBase + (H - crownBase) * (0.35 + up * 0.55), Math.sin(a) * rr], Math.max(0.06, R * 0.025));
      }
      break;
    }
  }
  return k.build();
}

// ---------------------------------------------------------------- forms
/** A vine trained up the nearest leg of a tunnel arch and over the top, as far as its length allows. */
function archVine(k: Kit, pt: PlantType, a: ArchSupport, stems: number, H: number, R: number, size: number, leaf: LeafFn, droop: number, flowers: boolean, own: THREE.Color) {
  const side = a.c > 0 ? -1 : 1; // the leg on the plant's side of the arch
  const P = (cross: number, along: number, y: number): V3 => (a.axis === "x" ? [cross, y, along] : [along, y, cross]);
  const legCross = a.c + side * a.r;
  // arc length of the half-ellipse ~ PI * sqrt((r² + rise²) / 2)
  const arcLen = PI * Math.sqrt((a.r * a.r + a.rise * a.rise) / 2);
  const reach = Math.min(1, (H * 1.15) / arcLen); // fraction of the arch it covers (0..1, 1 = over to the far leg)
  const fruitAt: V3[] = [];
  for (let s = 0; s < stems; s++) {
    const off = (s - (stems - 1) / 2) * 0.35 + k.u(-0.1, 0.1); // spread along the tunnel
    let prev: V3 = [0, 0, 0];
    const steps = Math.max(4, Math.round((reach * arcLen) / 0.22));
    const first = P(legCross, off, 0.05);
    k.stem(STEMC, prev, first, 0.012);
    prev = first;
    for (let i = 1; i <= steps; i++) {
      const th = (i / steps) * reach * PI, wob = Math.sin(i * 1.7) * 0.06;
      const p = P(a.c + side * a.r * Math.cos(th) + wob, off + Math.cos(i * 1.7) * 0.06, a.rise * Math.sin(th) + 0.04);
      k.stem(STEMC, prev, p, 0.011);
      const ll = Math.max(0.22, R * 0.4 + 0.15) * Math.min(1, size * 1.3);
      for (let j = 0; j < 2; j++) leaf(p, k.u(0, 6.28), k.u(-0.4, 0.6) + droop, ll * k.u(0.7, 1));
      if (flowers && k.u() < 0.25) {
        if (pt.id === "hyacinth_bean") spike(k, () => own.clone().offsetHSL(0, 0, k.u(-0.03, 0.1)), p, 0.3, 0.035);
        else if (pt.id === "morning_glory" || pt.id === "moonflower") trumpet(k, p, pt.id === "moonflower" ? 0.22 : 0.13, pt.id === "moonflower" ? C("#f4f6f2") : own, C("#f3f0f7"), 1.2, 0);
        else if (CAT_LOOK.get(pt.id)?.flower) { const cl = CAT_LOOK.get(pt.id)!; styledFlower(k, cl.flower, p, 0.09, () => own.clone().offsetHSL(0, 0, k.u(-0.04, 0.04)), cl.eye); }
        else bowl(k, p, pt.id === "cucumber" ? 0.07 : 0.04, C(pt.id === "cucumber" ? "#f4d63a" : "#f2f0e8"), { n: 5, open: 1.1, tilt: 2.2 });
      }
      if (i % 3 === 0) fruitAt.push(p);
      prev = p;
    }
  }
  if (flowers) { // hang the crop from the arch
    const f = FRUIT[pt.id];
    if (!f) return;
    const col = f.color ? C(f.color) : own;
    for (let i = 0; i < f.n && fruitAt.length; i++) {
      const at = fruitAt[Math.floor(k.u() * fruitAt.length)];
      const p: V3 = [at[0] + k.u(-0.1, 0.1), at[1] - k.u(0.05, 0.2), at[2] + k.u(-0.1, 0.1)];
      const L = f.r * (f.long ?? 1) * 2;
      k.add(CONE, col.clone().offsetHSL(0, 0, k.u(-0.05, 0.04)), p, [PI + k.u(-0.25, 0.25), k.u(0, 6), k.u(-0.25, 0.25)], [f.r, L, f.r]);
    }
  }
}

/** Low rosette / mound of leaves, or leafy upright stems for the taller perennials. */
function mound(k: Kit, pt: PlantType, leaf: LeafFn, leafCol: () => THREE.Color, R: number, H: number, size: number, droop: number, shape: LeafShape, leaf2?: THREE.Color) {
  const id = pt.id;
  if (id === "lettuce") { // loose head: outer leaves splay, inner ones cup up and are paler
    for (let r = 0; r < 4; r++) {
      const n = 7 - r;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.28 + r * 0.7;
        k.leaf(leafCol().lerp(C("#cfe68a"), r * 0.18), [0, r * 0.02, 0], out(a), -0.35 - r * 0.32 + droop, Math.max(0.1, R * 1.05 * (1 - r * 0.15)), 1, "round");
      }
    }
    return;
  }
  if (id === "spider_plant") { // arching striped straps and a few runners with babies
    for (let i = 0; i < 26; i++) k.leaf(leafCol(), [0, 0.05, 0], k.u(0, 6.28), k.u(-1.3, -0.5) + droop, Math.hypot(R, H) * k.u(0.7, 1.05), 2.2, "grass", leaf2);
    for (let i = 0; i < 3; i++) {
      const a = k.u(0, 6.28), tip: V3 = [Math.cos(a) * R * 1.2, H * 0.3, Math.sin(a) * R * 1.2];
      k.curve(C("#d8d9a8"), [0, H * 0.4, 0], tip, [0, H * 0.4, 0], 0.006);
      for (let j = 0; j < 7; j++) k.leaf(leafCol(), tip, k.u(0, 6.28), k.u(-1, -0.3), R * 0.3, 2, "grass", leaf2);
    }
    return;
  }
  if (id === "dill") { // airy, feathery fronds on a few tall stems
    for (let s = 0; s < 3; s++) {
      const a = k.u(0, 6.28), top: V3 = [Math.cos(a) * R * 0.2, H, Math.sin(a) * R * 0.2];
      k.curve(C("#7a9a4a"), [0, 0, 0], top, [0, 0, 0], 0.012);
      for (let i = 0; i < 10; i++) {
        const p: V3 = [top[0] * (i / 10), H * (0.1 + 0.7 * (i / 10)), top[2] * (i / 10)];
        for (let j = 0; j < 4; j++) k.leaf(leafCol(), p, k.u(0, 6.28), k.u(-0.6, 0.4), R * 0.7 * (1 - i / 14), 1, "thread");
      }
    }
    return;
  }
  const upright = ["snapdragon", "milkweed", "black_eyed_susan", "balloon_flower", "bee_balm", "wildflower_mix"].includes(id);
  if (upright) { // leafy stems rather than a flat rosette, over a clump of basal leaves
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.28 + k.u(-0.3, 0.3);
      leaf([Math.cos(a) * R * 0.1, 0.03, Math.sin(a) * R * 0.1], out(a), k.u(-0.7, -0.2) + droop, Math.max(0.1, R * k.u(0.6, 0.8)));
    }
    const stems = Math.max(3, Math.round(4 + R * 4));
    for (let s = 0; s < stems; s++) {
      const a = k.u(0, 6.28), d = R * k.u(0.05, 0.6);
      const base: V3 = [Math.cos(a) * d * 0.4, 0, Math.sin(a) * d * 0.4], top: V3 = [Math.cos(a) * d, H * k.u(0.65, 0.9), Math.sin(a) * d];
      k.curve(STEMC, base, top, [0, 0, 0], 0.01, 2);
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        const p: V3 = [base[0] + (top[0] - base[0]) * t, top[1] * t, base[2] + (top[2] - base[2]) * t];
        leaf(p, i * 2.4 + a, k.u(-0.2, 0.35) + droop, Math.max(0.08, R * 0.45 * (1.15 - t * 0.6)));
      }
    }
    return;
  }
  const rings = size < 0.3 ? 1 : size < 0.6 ? 2 : 3;
  for (let r = 0; r < rings; r++) {
    const n = 6 + r * 4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 6.28 + r * 0.5 + k.u(-0.2, 0.2);
      const d = R * 0.18 * (rings - 1 - r);
      const at: V3 = [Math.cos(a) * d, H * 0.18 * r, Math.sin(a) * d];
      const len = Math.max(0.08, Math.hypot(R, H) * k.u(0.45, 0.6) * (1 - r * 0.12));
      if (id === "purple_shamrock" || id === "red_clover" || id === "strawberry") { // leaves held up on thin stalks
        const top: V3 = [at[0] + Math.cos(a) * len * 0.3, H * k.u(0.6, 1), at[2] + Math.sin(a) * len * 0.3];
        k.stem(id === "purple_shamrock" ? C("#5a2a5f") : STEMC, at, top, 0.006);
        leaf(top, out(a) + k.u(-0.5, 0.5), k.u(0.15, 0.45) + droop, len * 0.8);
      } else leaf(at, out(a), k.u(-0.85, -0.3) + droop, len, shape === "lance" ? 1 : 0.85);
    }
  }
}
/** One flower (or flower head) in the shape a catalog plant asks for. `r` is about its radius in feet. */
function styledFlower(k: Kit, kind: FlowerHint | undefined, p: V3, r: number, col: () => THREE.Color, eye?: string) {
  const c = col(), e = eye ? C(eye) : undefined;
  switch (kind) {
    case "daisy": daisy(k, p, r, c, e ?? C("#f2c230"), { n: 13, tilt: k.u(0, 0.6), droop: 0.1 }); return;
    case "cup": bowl(k, p, r, c, { n: 3, open: 0.3, twoRings: true, width: 1.5, eye: e }); return;
    case "trumpet": trumpet(k, p, r, c, e ?? c.clone().offsetHSL(0, 0, 0.15), k.u(0.6, 1.3), 5); return;
    case "spike": spike(k, col, p, r * 4, r * 0.55); return;
    case "plume": spike(k, col, p, r * 3, r * 0.9); return;
    case "umbel": umbel(k, col, p, r, 16, Math.max(0.015, r * 0.22)); return;
    case "pompom": pompom(k, p, r, c, c.clone().offsetHSL(0, 0, -0.12), k.u(0, 0.6)); return;
    case "burst": burst(k, c, p, r, 20, e ?? c.clone().offsetHSL(0, 0, -0.2)); return;
    case "ball": k.ball(c, p, r); return;
    default: bowl(k, p, r, c, { n: 5, open: 1, tilt: k.u(0, 0.6), eye: e });
  }
}

function moundFlower(k: Kit, pt: PlantType, p: V3, R: number, H: number, col: () => THREE.Color) {
  switch (pt.id) {
    case "marigold": pompom(k, p, Math.max(0.07, R * 0.16), col(), C("#d9531e")); return;
    case "black_eyed_susan": daisy(k, p, Math.max(0.1, R * 0.18), col(), C("#2c1a0e"), { n: 13, droop: 0.35, cone: 0.35, tilt: k.u(0, 0.5) }); return;
    case "snapdragon": spike(k, col, p, H * 0.4, 0.075); return;
    case "bee_balm": burst(k, col(), p, Math.max(0.08, R * 0.12)); return;
    case "red_clover": burst(k, col(), [p[0], p[1] * 0.9, p[2]], 0.05, 26, col()); return;
    case "milkweed": umbel(k, () => col().offsetHSL(0, 0, k.u(-0.05, 0.05)), p, Math.max(0.1, R * 0.15), 22, 0.025); return;
    case "balloon_flower":
      if (k.u() < 0.4) k.ball(col().offsetHSL(0, -0.1, 0.12), p, 0.06, 1.1, SMOOTH); // the "balloon" buds
      else bowl(k, p, 0.1, col(), { n: 5, open: 1.1, tilt: k.u(0.2, 0.9), shape: "ovate", width: 1.4 });
      return;
    case "purple_shamrock": bowl(k, p, 0.04, C("#f2d6ea"), { n: 5, open: 0.6, tilt: 0.6 }); return;
    case "strawberry": bowl(k, p, 0.05, C("#fbfaf3"), { n: 5, open: 1.3, eye: C("#f2d23a"), shape: "eye" }); return;
    case "wildflower_mix": {
      const kind = k.u();
      if (kind < 0.3) daisy(k, p, 0.08, C("#f5f3ea"), C("#f2c42b"), { n: 14 }); // oxeye daisy
      else if (kind < 0.5) burst(k, C("#4f6fd6"), p, 0.06, 16, C("#3c4fa8")); // cornflower
      else if (kind < 0.7) bowl(k, p, 0.08, C("#e2332a"), { n: 4, open: 1.0, eye: C("#1a1a1a"), width: 1.9 }); // poppy
      else daisy(k, p, 0.07, C("#f4c21f"), C("#7a3d12"), { n: 8 }); // coreopsis
      return;
    }
    case "mixed_flowers": {
      const c = k.pick(["#f8a5c2", "#d81b60", "#7b1fa2", "#fafafa", "#ff7043", "#fdd835"]);
      if (k.u() < 0.5) bowl(k, p, 0.08, C(c), { n: 5, open: 0.9, tilt: k.u(0, 0.6), eye: C(c).offsetHSL(0, 0, -0.25), shape: "eye", width: 1.9 }); // petunia
      else daisy(k, p, 0.08, C(c), C("#5a3a1a"), { n: 12, rings: 2 }); // zinnia
      return;
    }
    default: {
      const cl = CAT_LOOK.get(pt.id);
      if (cl?.flower) styledFlower(k, cl.flower, p, Math.min(0.22, Math.max(0.08, R * 0.25)) * (cl.flower === "umbel" || cl.flower === "ball" ? 1.1 : 1), col, cl.eye);
      else bowl(k, p, Math.max(0.04, R * 0.08), col(), { n: 5 });
    }
  }
}
/** Nandina: upright canes topped with tiers of fine, lacy leaflets; red berries in winter. */
function nandina(k: Kit, leafCol: () => THREE.Color, R: number, H: number, winter: boolean) {
  for (let i = 0; i < 9; i++) {
    const a = k.u(0, 6.28), d = R * k.u(0.05, 0.45);
    const top: V3 = [Math.cos(a) * d * 1.4, H * k.u(0.7, 1), Math.sin(a) * d * 1.4];
    k.curve(C("#8a6a48"), [Math.cos(a) * d * 0.3, 0, Math.sin(a) * d * 0.3], top, [0, 0, 0], 0.016, 2);
    for (let tier = 0; tier < 3; tier++) {
      const at: V3 = [top[0] * (0.6 + tier * 0.2), top[1] * (0.55 + tier * 0.2), top[2] * (0.6 + tier * 0.2)];
      for (let j = 0; j < 3; j++) k.compound(leafCol, C("#7a5a3a"), at, k.u(0, 6.28), k.u(-0.2, 0.35), R * 0.55, 9, "lance");
    }
    if (winter && i % 2 === 0) for (let b = 0; b < 12; b++) k.ball(C("#c0201e"), [top[0] + k.u(-0.1, 0.1), top[1] + k.u(-0.05, 0.12), top[2] + k.u(-0.1, 0.1)], 0.025);
  }
}
/** Tomato cage: three wire rings on four legs. */
function cage(k: Kit, r: number, h: number) {
  const wire = C("#8d9095");
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + 0.4;
    k.stem(wire, [Math.cos(a) * r * 0.75, -0.3, Math.sin(a) * r * 0.75], [Math.cos(a) * r, h, Math.sin(a) * r], 0.008);
  }
  for (let j = 0; j < 3; j++) {
    const t = (j + 1) / 3, rr = r * (0.8 + 0.2 * t);
    k.add(RING, wire, [0, h * t * 0.95, 0], [0, 0, 0], [rr, 1, rr]);
  }
}

// ---------------------------------------------------------------- parts
function fruit(k: Kit, pt: PlantType, own: THREE.Color, R: number, y0: number, y1: number) {
  const f = FRUIT[pt.id];
  if (!f) return;
  const col = f.color ? C(f.color) : own;
  for (let i = 0; i < f.n; i++) {
    const a = k.u(0, 6.28), d = Math.sqrt(k.u(0.1, 1)) * R;
    const y = y1 > y0 ? k.u(y0, y1) : f.r * (f.long && f.long < 1 ? f.long : 1);
    const c = col.clone().offsetHSL(0, 0, k.u(-0.06, 0.04));
    const at: V3 = [Math.cos(a) * d, y, Math.sin(a) * d];
    if (f.ribs) k.add(ribbed(f.ribs), c, at, [0, k.u(0, 6), 0], [f.r, f.r * (f.long ?? 1), f.r]);
    else if (f.hang && (f.long ?? 1) > 1.5) { // hanging pod / pepper: tapered, pointing down
      const L = f.r * (f.long ?? 1) * 2;
      k.add(CONE, c, at, [PI + k.u(-0.3, 0.3), k.u(0, 6), k.u(-0.3, 0.3)], [f.r, L, f.r]);
      k.ball(SEPAL, at, f.r * 0.7, 0.5);
    } else {
      k.ball(c, at, f.r, f.long ?? 1, SMOOTH);
      if (pt.id === "tomato" || pt.id === "strawberry") for (let s = 0; s < 5; s++) k.leaf(SEPAL, [at[0], at[1] + f.r * (f.long ?? 1) * 0.9, at[2]], (s / 5) * 6.28, -0.1, f.r * 0.8, 1, "lance");
    }
  }
}
/** A crown made of leafy clumps: a darker inner mass, covered in real leaf shapes. */
function leafyCrown(k: Kit, col: () => THREE.Color, R: number, H: number, y0: number, n: number, shape: LeafShape, leafLen: number, vase = false) {
  const cy = (y0 + H) / 2, ry = (H - y0) / 2;
  for (let i = 0; i < n; i++) {
    const up = k.u(-0.6, 0.6);
    // a vase-shaped tree (crape myrtle) is widest at the top
    const reach = vase ? 0.45 + 0.4 * (up + 0.6) / 1.2 : 0.55;
    const a = k.u(0, 6.28), d = Math.sqrt(k.u(0.15, 1)) * R * reach;
    const c: V3 = [Math.cos(a) * d, cy + up * ry, Math.sin(a) * d];
    const s = Math.max(0.12, Math.min(R, ry) * k.u(0.38, 0.55));
    k.add(BALL, col().multiplyScalar(0.55), c, [k.u(0, 3), k.u(0, 6), 0], [s * 0.4, s * 0.32, s * 0.4]);
    const leaves = Math.round(18 + (s * s) / (leafLen * leafLen) * 1.6);
    for (let j = 0; j < Math.min(leaves, 90); j++) {
      const la = k.u(0, 6.28), up = k.u(-0.6, 1), h = Math.sqrt(1 - up * up), rr = Math.sqrt(k.u(0.3, 1));
      const p: V3 = [c[0] + Math.cos(la) * h * s * 0.85 * rr, c[1] + up * s * 0.65 * rr, c[2] + Math.sin(la) * h * s * 0.85 * rr];
      k.leaf(col().multiplyScalar(0.85 + 0.25 * (up + 1) / 2), p, out(la), k.u(-0.4, 0.5), leafLen * k.u(0.8, 1.2), 1, shape);
    }
  }
}
/** Outline of a big bush: how wide it is (0..1) at height t (0 = ground, 1 = top). Fullest above the middle. */
const bushWidth = (t: number) => Math.sqrt(Math.max(0.02, 1 - Math.pow(Math.abs(t - 0.58) / (t > 0.58 ? 0.47 : 0.72), 2.4)));
/** A dense bush of many stems from the ground, clothed in leaves nearly to the base. */
function bushy(k: Kit, bark: THREE.Color, col: () => THREE.Color, R: number, H: number, shape: LeafShape, leafLen: number) {
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.28 + k.u(-0.3, 0.3), d = R * k.u(0.25, 0.65);
    k.curve(bark, [Math.cos(a) * R * 0.12, 0, Math.sin(a) * R * 0.12], [Math.cos(a) * d, H * k.u(0.6, 0.85), Math.sin(a) * d], [Math.cos(a) * R * 0.1, 0, Math.sin(a) * R * 0.1], Math.max(0.02, H * 0.005), 3);
  }
  // dark inside, so you can't see straight through it
  for (let i = 0; i < 40; i++) {
    const t = 0.14 + (i / 39) * 0.72, a = i * 2.4, w = R * bushWidth(t), s = Math.max(0.1, w * 0.3);
    k.add(BALL, col().multiplyScalar(0.62), [Math.cos(a) * w * 0.4, H * t, Math.sin(a) * w * 0.4], [k.u(0, 3), k.u(0, 6), 0], [s, s * 0.8, s]);
  }
  const n = Math.min(3400, Math.round((R * H * 12) / (leafLen * leafLen)));
  for (let i = 0; i < n; i++) {
    const t = k.u(0.05, 1), a = k.u(0, 6.28), rr = 0.62 + 0.38 * Math.sqrt(k.u());
    const lump = 1 + 0.1 * Math.sin(a * 5 + t * 9) + 0.06 * Math.sin(a * 3 - t * 14); // branches poke out unevenly
    const d = R * bushWidth(t) * rr * lump;
    k.leaf(col().multiplyScalar(0.55 + 0.5 * rr * (0.75 + 0.25 * t)), [Math.cos(a) * d, H * t, Math.sin(a) * d], out(a) + k.u(-1.1, 1.1), k.u(-0.3, 1.1) - (t > 0.85 ? 0.4 : 0), leafLen * k.u(0.8, 1.25), 1.2, shape, undefined, true);
  }
}
/** Winter: bare branches. */
function bareWood(k: Kit, R: number, H: number, form: Form, id: string) {
  const cm = id === "crape_myrtle";
  const trunks = cm || id === "rose_of_sharon" ? 10 : form === "shrub" ? 6 : 3;
  const col = cm ? C("#a8907a") : BARK;
  for (let i = 0; i < trunks; i++) {
    const a = (i / trunks) * 6.28 + k.u(-0.4, 0.4);
    const top: V3 = [Math.cos(a) * R * 0.6, H * k.u(0.7, 1), Math.sin(a) * R * 0.6];
    k.curve(col, [0, 0, 0], top, [Math.cos(a) * R * 0.1, 0, Math.sin(a) * R * 0.1], form === "tree" && !cm ? Math.max(0.04, H * 0.012) : Math.max(0.025, H * 0.004));
    for (let j = 0; j < 4; j++) {
      const b = a + k.u(-0.9, 0.9);
      const from: V3 = [top[0] * k.u(0.6, 0.85), top[1] * k.u(0.65, 0.85), top[2] * k.u(0.6, 0.85)];
      const tip: V3 = [from[0] + Math.cos(b) * R * 0.35, from[1] + H * k.u(0.1, 0.25), from[2] + Math.sin(b) * R * 0.35];
      k.stem(col, from, tip, 0.014);
      if (cm) k.ball(C("#6e5a44"), tip, 0.08, 1.4); // dry seed heads stay on all winter
    }
  }
}

/**
 * Crown for a big yard tree (the oaks): clumps of leaves (dark inner mass + leaf cards) when in
 * leaf, bare forked limbs with twigs when not. R = canopy radius, y0..y1 = crown bottom..top (feet).
 */
export function buildTreeCrown(R: number, y0: number, y1: number, inLeaf: boolean, seed: string) {
  const k = new Kit(rng(seed));
  const cy = (y0 + y1) / 2, ry = (y1 - y0) / 2;
  const trunkTop = y0 + ry * 0.4;
  for (let i = 0; i < 7; i++) { // limbs either way, so the leafy crown has structure underneath
    const a = (i / 7) * 6.28 + k.u(-0.3, 0.3);
    const mid: V3 = [Math.cos(a) * R * 0.45, cy + k.u(-0.2, 0.3) * ry, Math.sin(a) * R * 0.45];
    k.curve(BARK, [0, trunkTop, 0], mid, [0, ry * 0.1, 0], Math.max(0.1, R * 0.022), 2);
    for (let j = 0; j < 4; j++) {
      const b = a + k.u(-0.8, 0.8);
      const tip: V3 = [mid[0] + Math.cos(b) * R * k.u(0.3, 0.5), mid[1] + ry * k.u(0.1, 0.7), mid[2] + Math.sin(b) * R * k.u(0.3, 0.5)];
      k.stem(BARK, mid, tip, Math.max(0.04, R * 0.008));
      if (!inLeaf) for (let t = 0; t < 3; t++) { // fine twigs
        const tw: V3 = [tip[0] + k.u(-1, 1) * R * 0.12, tip[1] + k.u(0.2, 1) * ry * 0.15, tip[2] + k.u(-1, 1) * R * 0.12];
        k.stem(BARK, tip, tw, Math.max(0.02, R * 0.003));
      }
    }
  }
  if (inLeaf) {
    for (let i = 0; i < 34; i++) {
      const a = k.u(0, 6.28), up = k.u(-0.8, 1), rr = Math.sqrt(k.u(0.35, 1)) * 0.76;
      const h = Math.sqrt(1 - up * up);
      const p: V3 = [Math.cos(a) * h * rr * R, cy + up * rr * ry, Math.sin(a) * h * rr * R];
      const s = Math.max(R, ry) * k.u(0.24, 0.34);
      const shade = 0.72 + 0.28 * (up + 1) / 2; // lighter on top
      const base = C("#46752f").offsetHSL(k.u(-0.02, 0.02), k.u(-0.05, 0.05), k.u(-0.05, 0.05)).multiplyScalar(shade);
      k.add(BALL, base.clone().multiplyScalar(0.5), p, [k.u(0, 3), k.u(0, 6), 0], [s * 0.62, s * 0.5, s * 0.62]);
      for (let j = 0; j < 52; j++) {
        const la = k.u(0, 6.28), lu = k.u(-0.5, 1), lh = Math.sqrt(1 - lu * lu), rr = Math.sqrt(k.u(0.45, 1));
        const q: V3 = [p[0] + Math.cos(la) * lh * s * 0.9 * rr, p[1] + lu * s * 0.7 * rr, p[2] + Math.sin(la) * lh * s * 0.9 * rr];
        k.leaf(base.clone().offsetHSL(0, 0, k.u(-0.05, 0.06)).multiplyScalar(0.85 + 0.3 * (lu + 1) / 2), q, out(la), k.u(-0.5, 0.6), s * k.u(0.24, 0.34), 1, "ovate", undefined, true);
      }
    }
  }
  return k.build();
}
