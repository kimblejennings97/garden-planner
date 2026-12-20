// Surface textures drawn in code on a canvas (no image files to download).
// Every texture tiles; TILE_FT is how many feet one tile covers in the world.
import * as THREE from "three";

export type TexName = "grass" | "lawn_far" | "dirt" | "bare_soil" | "mulch" | "concrete" | "asphalt" | "brick" | "wood" | "shingles" | "siding" | "stone" | "chainlink";

export const TILE_FT: Record<TexName, number> = {
  grass: 5, lawn_far: 8, dirt: 3, bare_soil: 4, mulch: 2.5, concrete: 6, asphalt: 6, brick: 2, wood: 4, shingles: 4, siding: 4, stone: 2, chainlink: 1,
};

type Ctx = CanvasRenderingContext2D;
let seed = 1;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const rr = (a: number, b: number) => a + (b - a) * rnd();
const hsl = (h: number, s: number, l: number, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

/** Draw something at (x,y) and also wrapped across the edges so the tile is seamless. */
function wrap(size: number, x: number, y: number, r: number, draw: (x: number, y: number) => void) {
  for (const dx of [0, -size, size]) for (const dy of [0, -size, size]) {
    const X = x + dx, Y = y + dy;
    if (X + r < 0 || X - r > size || Y + r < 0 || Y - r > size) continue;
    draw(X, Y);
  }
}
function speckle(c: Ctx, size: number, n: number, color: () => string, rMin: number, rMax: number) {
  for (let i = 0; i < n; i++) {
    const x = rr(0, size), y = rr(0, size), r = rr(rMin, rMax);
    c.fillStyle = color();
    wrap(size, x, y, r, (X, Y) => { c.beginPath(); c.arc(X, Y, r, 0, 6.283); c.fill(); });
  }
}

const DRAW: Record<TexName, (c: Ctx, S: number) => void> = {
  grass(c, S) {
    c.fillStyle = "#5f8a3c"; c.fillRect(0, 0, S, S);
    speckle(c, S, 60, () => hsl(rr(80, 100), 40, rr(26, 36), 0.35), 20, 50); // patchy tone
    for (let i = 0; i < 14000; i++) {
      const x = rr(0, S), y = rr(0, S), L = rr(4, 11), a = rr(-0.5, 0.5) - Math.PI / 2;
      c.strokeStyle = hsl(rr(78, 102), rr(35, 55), rr(26, 48), 0.85);
      c.lineWidth = rr(0.8, 1.6);
      wrap(S, x, y, L, (X, Y) => { c.beginPath(); c.moveTo(X, Y); c.lineTo(X + Math.cos(a) * L, Y + Math.sin(a) * L); c.stroke(); });
    }
  },
  lawn_far(c, S) {
    c.fillStyle = "#86a063"; c.fillRect(0, 0, S, S);
    speckle(c, S, 3000, () => hsl(rr(75, 95), 30, rr(38, 52), 0.5), 0.8, 2.5);
  },
  dirt(c, S) {
    c.fillStyle = "#5b4130"; c.fillRect(0, 0, S, S);
    speckle(c, S, 80, () => hsl(25, rr(20, 35), rr(18, 30), 0.35), 12, 40);
    speckle(c, S, 5000, () => hsl(rr(18, 32), rr(15, 35), rr(15, 45), 0.8), 0.6, 1.8);
    speckle(c, S, 120, () => hsl(30, 10, rr(45, 65), 0.9), 1.2, 3); // pebbles
  },
  bare_soil(c, S) { // dry, packed dirt under a tree, with a few leaves and roots
    c.fillStyle = "#8b6f52"; c.fillRect(0, 0, S, S);
    speckle(c, S, 70, () => hsl(28, rr(15, 30), rr(35, 50), 0.35), 15, 45);
    speckle(c, S, 4000, () => hsl(rr(22, 35), rr(15, 30), rr(28, 60), 0.7), 0.6, 1.8);
    speckle(c, S, 90, () => hsl(rr(25, 45), rr(40, 60), rr(25, 40), 0.85), 2, 4); // dry leaves
  },
  mulch(c, S) {
    c.fillStyle = "#4a2c1c"; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const x = rr(0, S), y = rr(0, S), L = rr(6, 18), W = rr(2, 4.5), a = rr(0, 3.14);
      c.fillStyle = hsl(rr(14, 30), rr(35, 60), rr(18, 42));
      wrap(S, x, y, L, (X, Y) => {
        c.save(); c.translate(X, Y); c.rotate(a); c.fillRect(-L / 2, -W / 2, L, W);
        c.fillStyle = "rgba(0,0,0,0.25)"; c.fillRect(-L / 2, W / 2 - 1, L, 1); c.restore();
      });
    }
  },
  concrete(c, S) {
    c.fillStyle = "#c9c5bc"; c.fillRect(0, 0, S, S);
    speckle(c, S, 40, () => hsl(40, 6, rr(68, 82), 0.25), 30, 80);
    speckle(c, S, 6000, () => hsl(40, 5, rr(55, 90), 0.5), 0.5, 1.3);
  },
  asphalt(c, S) {
    c.fillStyle = "#56585b"; c.fillRect(0, 0, S, S);
    speckle(c, S, 9000, () => hsl(220, 3, rr(25, 60), 0.6), 0.5, 1.6);
  },
  brick(c, S) {
    c.fillStyle = "#b9b2a5"; c.fillRect(0, 0, S, S); // mortar
    const rows = 9, cols = 3, h = S / rows, w = S / cols;
    for (let r = 0; r < rows; r++) for (let k = -1; k <= cols; k++) {
      const x = k * w + (r % 2 ? w / 2 : 0);
      c.fillStyle = hsl(rr(5, 16), rr(40, 55), rr(30, 42));
      c.fillRect(x + 2, r * h + 2, w - 4, h - 4);
      c.fillStyle = "rgba(255,255,255,0.06)"; c.fillRect(x + 2, r * h + 2, w - 4, (h - 4) / 3);
    }
    speckle(c, S, 2000, () => `rgba(0,0,0,${rr(0.05, 0.15)})`, 0.5, 1.2);
  },
  wood(c, S) {
    const n = 8, w = S / n;
    for (let i = 0; i < n; i++) {
      c.fillStyle = hsl(rr(24, 32), rr(30, 42), rr(34, 44)); c.fillRect(i * w, 0, w, S);
      for (let g = 0; g < 7; g++) {
        c.strokeStyle = `rgba(40,25,10,${rr(0.1, 0.25)})`; c.lineWidth = rr(0.5, 1.5);
        const x = i * w + rr(3, w - 3);
        c.beginPath(); c.moveTo(x, 0); c.bezierCurveTo(x + rr(-3, 3), S / 3, x + rr(-3, 3), (2 * S) / 3, x, S); c.stroke();
      }
      c.fillStyle = "rgba(20,10,0,0.55)"; c.fillRect(i * w, 0, 2, S); // gap between boards
    }
  },
  shingles(c, S) {
    c.fillStyle = "#3f4347"; c.fillRect(0, 0, S, S);
    const rows = 10, h = S / rows, tabs = 4, w = S / tabs;
    for (let r = 0; r < rows; r++) for (let k = -1; k <= tabs; k++) {
      const x = k * w + (r % 2 ? w / 2 : 0);
      const l = rr(28, 42);
      c.fillStyle = hsl(210, 5, l); c.fillRect(x + 1, r * h, w - 2, h - 1);
      c.fillStyle = "rgba(0,0,0,0.35)"; c.fillRect(x + 1, r * h + h - 3, w - 2, 2);
    }
    speckle(c, S, 5000, () => hsl(30, 8, rr(20, 60), 0.35), 0.4, 1);
  },
  siding(c, S) {
    c.fillStyle = "#ece3d0"; c.fillRect(0, 0, S, S);
    const rows = 8, h = S / rows; // ~6" lap siding
    for (let r = 0; r < rows; r++) {
      const g = c.createLinearGradient(0, r * h, 0, (r + 1) * h);
      g.addColorStop(0, "rgba(0,0,0,0.12)"); g.addColorStop(0.15, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(255,255,255,0.05)");
      c.fillStyle = g; c.fillRect(0, r * h, S, h);
      c.fillStyle = "rgba(0,0,0,0.18)"; c.fillRect(0, r * h, S, 1.5);
    }
  },
  chainlink(c, S) { // transparent background, diamond wire mesh
    c.clearRect(0, 0, S, S);
    c.strokeStyle = "#c3c9cc"; c.lineWidth = 3;
    const n = 6, d = S / n; // ~2" diamonds on a 1 ft tile
    for (let i = -n; i <= 2 * n; i++) {
      c.beginPath(); c.moveTo(i * d, 0); c.lineTo(i * d + S, S); c.stroke();
      c.beginPath(); c.moveTo(i * d, 0); c.lineTo(i * d - S, S); c.stroke();
    }
  },
  stone(c, S) {
    c.fillStyle = "#a3a097"; c.fillRect(0, 0, S, S);
    speckle(c, S, 50, () => hsl(40, 6, rr(50, 72), 0.4), 15, 45);
    speckle(c, S, 4000, () => hsl(40, 5, rr(40, 80), 0.6), 0.5, 1.5);
  },
};

const base = new Map<TexName, THREE.CanvasTexture>();
const tiled = new Map<string, THREE.Texture>();

function make(name: TexName) {
  let t = base.get(name);
  if (t) return t;
  seed = [...name].reduce((s, ch) => s * 31 + ch.charCodeAt(0), 7) % 2147483646 || 1;
  const S = 512;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  DRAW[name](cv.getContext("2d")!, S);
  t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  base.set(name, t);
  return t;
}

/**
 * A texture for geometry whose UVs are in feet (extruded beds and buildings): one tile per TILE_FT.
 * Pass (w, h) in feet instead for geometry with 0–1 UVs (planes, boxes) to tile it across that size.
 */
export function tex(name: TexName, w?: number, h?: number): THREE.Texture {
  const t0 = make(name);
  const tile = TILE_FT[name];
  const rx = w == null ? 1 / tile : w / tile, ry = h == null ? (w == null ? 1 / tile : rx) : h / tile;
  const key = `${name}|${rx.toFixed(3)}|${ry.toFixed(3)}`;
  let t = tiled.get(key);
  if (!t) {
    t = t0.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    tiled.set(key, t);
  }
  return t;
}
