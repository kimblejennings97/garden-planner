// 3D view of the same garden data. Units in the scene are FEET; the lot centre sits at the origin.
// Lot x (east) -> world X, lot y (south) -> world Z, height -> world Y.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line, OrbitControls, Sky } from "@react-three/drei";
import { ItemMesh } from "./ItemMesh";
import { floorAt, isLoose, isShed, itemFrame, itemRect, onPatio, snapMove } from "../items";
import { tex, type TexName } from "../textures";
import * as THREE from "three";
import type { Area, Garden, Pt, Selection, Structure, Tree, Walkway } from "../types";
import { areaMetrics, areaPolygon, clusterSpacing, clusterSpots, groundAt, isActive, plantCount, plantMap, season, stones, groupOf } from "../model";
import { autoPhase, phaseOf } from "../calendar";
import { focusView } from "../focus3d";
import { CATALOG_BY_ID } from "../data/catalog";
import { buildCluster, buildPlant, buildTreeCrown, formOf, type ArchSupport, type PotRim } from "../plants3d";
import type { Phase, Placement, PlantType } from "../types";
import { bbox, dist, pointInPolygon, sample } from "../geometry";
import { heatColor, leafOn, type AreaSun, type SunPos } from "../sun";

const FT = 1 / 12;

interface Props {
  g: Garden;
  year: number;
  month: number;
  sel: Selection | null;
  setSel: (s: Selection | null, opts?: { zoom?: boolean }) => void;
  /** Move a piece of furniture (inches). */
  onMoveItem: (id: string, d: Pt) => void;
  /** Line pieces up with their neighbours while dragging. */
  snap: boolean;
  sunPos: SunPos | null; // null = sun overlay off (use a pleasant default light)
  sunDate: Date;
  areaSun: Map<string, AreaSun> | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  /** Goes up each time the app wants the camera to fly to the selection. */
  zoomTick?: number;
}

const SEL = "#1e88e5";

/** Where the last press started: a press that turned into a drag (moving the view) isn't a click. */
const press = { x: 0, y: 0 };
const dragged = (e: { clientX: number; clientY: number }) => Math.hypot(e.clientX - press.x, e.clientY - press.y) > 5;

const RAISE: Record<Area["kind"], number> = { raised: 10, stock_tank: 24, container: 18, pots: 14, in_ground: 2, pot: 14 };
/** Soil level in a bed, inches above the ground (a pot's soil sits a little below its rim). */
export const bedTop = (a: Area | undefined) => (a ? (a.raisedHeightIn ?? RAISE[a.kind]) - (a.kind === "pot" ? 1.5 : 0) : 0);

/** The rim of the pot a plant is in, in that plant's frame (feet). */
function potRim(a: Area | undefined, p: Placement): PotRim | undefined {
  if (!a || a.kind !== "pot") return undefined;
  const c = areaMetrics(a).center, size = a.pot?.sizeIn ?? 16;
  return { cx: (c.x - p.at.x) * FT, cz: (c.y - p.at.y) * FT, r: (size / 2) * FT * 1.02, drop: bedTop(a) * FT };
}

/** A planter pot: tapered, with a rolled rim, soil inside. Square pots are the same lathe with 4 sides. */
function PotMesh({ a, selected, onClick }: { a: Area; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const pot = a.pot ?? { shape: "round" as const, sizeIn: 16, color: "#b5653f" };
  const c = areaMetrics(a).center;
  const sq = pot.shape === "square";
  const h = (a.raisedHeightIn ?? 14) * FT, rt = (pot.sizeIn / 2) * FT * (sq ? Math.SQRT2 : 1);
  const geo = useMemo(() => {
    const rb = rt * 0.78, lip = Math.min(0.12, h * 0.12), wall = Math.max(0.03, rt * 0.07);
    const prof = [
      [0, 0], [rb, 0], [rb * 1.01, 0.02], [rt * 0.97, h - lip], [rt * 1.05, h - lip], [rt * 1.06, h - lip * 0.4],
      [rt * 1.03, h], [rt - wall, h], [rt - wall * 1.2, h - 0.15],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const g = new THREE.LatheGeometry(prof, sq ? 4 : 48);
    if (sq) g.rotateY(Math.PI / 4);
    g.computeVertexNormals();
    return g;
  }, [rt, h, sq]);
  useEffect(() => () => geo.dispose(), [geo]);
  const glazed = !/^#(b5653f|a0522d|c46a3c)$/i.test(pot.color); // terracotta is matte, glazed pots shine a little
  return (
    <group position={[c.x * FT, 0, c.y * FT]} onClick={onClick}>
      <mesh geometry={geo} castShadow receiveShadow>
        <meshStandardMaterial color={pot.color} roughness={glazed ? 0.38 : 0.92} metalness={0} flatShading={sq}
          emissive={selected ? SEL : "#000000"} emissiveIntensity={selected ? 0.35 : 0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, sq ? Math.PI / 4 : 0, 0]} position={[0, h - 1.5 * FT, 0]} receiveShadow>
        <circleGeometry args={[(rt - Math.max(0.03, rt * 0.07)) * 0.99, sq ? 4 : 40]} />
        <meshStandardMaterial map={tex("bare_soil", 1, 1)} color="#6b5444" roughness={1} />
      </mesh>
    </group>
  );
}

const EDGE: Record<string, Surf> = {
  wood: { map: "wood" }, concrete: { map: "concrete" }, brick: { map: "brick" }, stone: { map: "stone" }, metal: "#9aa7b0", none: { map: "dirt" },
};

/** THREE.Shape in the shape's XY plane; mesh is then rotated -90° about X so it extrudes upward. */
function toShape(pts: Pt[]) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => (i ? s.lineTo(p.x * FT, -p.y * FT) : s.moveTo(p.x * FT, -p.y * FT)));
  s.closePath();
  return s;
}

/** A surface: a plain colour, or a texture (optionally tinted). */
type Surf = string | { map: TexName; tint?: string };
const surf = (x: Surf) => (typeof x === "string" ? { color: x } : { color: x.tint ?? "#ffffff", map: tex(x.map) });

function Prism({ pts, heightIn, baseIn = 0, top, side, opacity = 1, selected, onClick, cast = true }: {
  pts: Pt[]; heightIn: number; baseIn?: number; top: Surf; side: Surf; opacity?: number;
  selected?: boolean; onClick?: (e: ThreeEvent<MouseEvent>) => void; cast?: boolean;
}) {
  const geo = useMemo(() => new THREE.ExtrudeGeometry(toShape(pts), { depth: Math.max(0.02, heightIn * FT), bevelEnabled: false }), [pts, heightIn]);
  useEffect(() => () => geo.dispose(), [geo]);
  const emissive = selected ? SEL : "#000000";
  return (
    <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, baseIn * FT, 0]} castShadow={cast} receiveShadow onClick={onClick}>
      <meshStandardMaterial attach="material-0" {...surf(top)} transparent={opacity < 1} opacity={opacity} emissive={emissive} emissiveIntensity={selected ? 0.35 : 0} roughness={0.9} />
      <meshStandardMaterial attach="material-1" {...surf(side)} transparent={opacity < 1} opacity={opacity} emissive={emissive} emissiveIntensity={selected ? 0.35 : 0} roughness={0.9} />
    </mesh>
  );
}

const STRUCT: Record<Structure["kind"], { top: Surf; side: Surf }> = {
  house: { top: { map: "shingles" }, side: { map: "brick" } },
  garage: { top: { map: "shingles" }, side: { map: "brick" } },
  driveway: { top: { map: "concrete" }, side: { map: "concrete" } },
  porch: { top: { map: "brick" }, side: { map: "brick" } },
  patio: { top: { map: "shingles" }, side: "#efe9de" },
  ac_unit: { top: "#90a4ae", side: "#b0bec5" },
  rain_barrel: { top: "#3e5f7d", side: "#4f7392" },
  trellis_arch: { top: "#555", side: "#555" },
  birdbath: { top: "#a7c9e2", side: "#c8c4bb" },
  step: { top: { map: "concrete" }, side: { map: "concrete", tint: "#e6e2da" } },
  spigot: { top: "#0277bd", side: "#0277bd" },
  slab: { top: { map: "concrete", tint: "#e8e4dc" }, side: { map: "concrete" } },
  ramp: { top: { map: "concrete", tint: "#d8d3c8" }, side: { map: "concrete", tint: "#d8d3c8" } },
  other: { top: "#bdbdbd", side: "#9e9e9e" },
};

/** A concrete wedge: full height along the outline's first edge, down to the ground at the far side. */
function Ramp({ st, selected, onClick }: { st: Structure; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const geo = useMemo(() => {
    const [a, b] = st.outline, l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const away = (x: number, y: number) => Math.abs(((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / l);
    const run = Math.max(...st.outline.map((p) => away(p.x, p.y))) || 1;
    const gm = new THREE.ExtrudeGeometry(toShape(st.outline), { depth: 1, bevelEnabled: false });
    const pos = gm.attributes.position;
    // the shape is drawn with y flipped (see toShape), in feet
    for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > 0.5) pos.setZ(i, Math.max(0.05, st.heightIn * FT * (1 - away(pos.getX(i) / FT, -pos.getY(i) / FT) / run)));
    gm.computeVertexNormals();
    return gm;
  }, [st]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} castShadow receiveShadow onClick={onClick}>
      <meshStandardMaterial {...surf(STRUCT.ramp.top)} emissive={selected ? SEL : "#000000"} emissiveIntensity={selected ? 0.35 : 0} roughness={0.95} />
    </mesh>
  );
}

/** Cut a long thin edging strip into ~4 ft concrete blocks with narrow joints. */
function blocksOf(outline: Pt[]): Pt[][] {
  if (outline.length !== 4) return [outline];
  const [a, b, c, d] = outline, side = Math.hypot(b.x - a.x, b.y - a.y), other = Math.hypot(c.x - b.x, c.y - b.y);
  // p→q and s→r are the two long sides
  const [p, q, r, s] = side >= other ? [a, b, c, d] : [b, c, d, a];
  const long = Math.max(side, other), n = Math.round(long / 48);
  if (n < 2 || Math.min(side, other) > 16) return [outline];
  const at = (u: Pt, v: Pt, t: number) => ({ x: u.x + (v.x - u.x) * t, y: u.y + (v.y - u.y) * t }), gap = 0.35 / long;
  return Array.from({ length: n }, (_, i) => {
    const t0 = i / n + (i ? gap : 0), t1 = (i + 1) / n - (i < n - 1 ? gap : 0);
    return [at(p, q, t0), at(p, q, t1), at(s, r, t1), at(s, r, t0)];
  });
}

/** A patio's corners that aren't against the house: where its posts stand (pulled in to sit on the slab). */
function freeCorners(g: Garden, st: Structure): Pt[] {
  const b = bbox(st.outline), i = 4;
  const walls = g.structures.filter((s) => s.kind === "house" || s.kind === "garage").map((s) => bbox(s.outline));
  return st.outline.filter((p) => !walls.some((w) => p.x >= w.minX - 2 && p.x <= w.maxX + 2 && p.y >= w.minY - 2 && p.y <= w.maxY + 2))
    .map((p) => ({ x: Math.min(b.maxX - i, Math.max(b.minX + i, p.x)), y: Math.min(b.maxY - i, Math.max(b.minY + i, p.y)) }));
}

/** The slab a shed needs when it's bigger than the pad it stands on. */
function newConcrete(g: Garden, st: Structure): Pt[] | null {
  const pad = isShed(st) && g.structures.find((s) => s.kind === "slab" && pointInPolygon(mid0(st.outline), s.outline));
  return pad && st.outline.some((p) => !pointInPolygon(p, pad.outline)) ? itemRect(mid0(st.outline), itemFrame(st).w + 6, itemFrame(st).d + 6, itemFrame(st).deg) : null;
}
const mid0 = (pts: Pt[]): Pt => { const b = bbox(pts); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };

/** `ground`: how far the ground under it is above the lower yard (inches). */
function StructureMesh({ st, selected, onClick, ground, posts, roof }: { st: Structure; ground: number; posts: Pt[]; roof: boolean; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const blocks = useMemo(() => (st.kind === "step" ? blocksOf(st.outline) : [st.outline]), [st]);
  const c = STRUCT[st.kind];
  if (st.kind === "trellis_arch") return <TrellisArches st={st} />;
  if (st.kind === "patio") {
    // floor slab, corner posts, roof slab
    const roofT = 6, trim = st.color ?? "#85796c";
    return (
      <group>
        <Prism pts={st.outline} heightIn={4} top={{ map: "concrete", tint: "#d9cdbb" }} side={{ map: "concrete" }} selected={selected} onClick={onClick} />
        {posts.map((p, i) => (
          <mesh key={i} position={[p.x * FT, (st.heightIn - roofT) * FT / 2, p.y * FT]} castShadow>
            <boxGeometry args={[0.62, (st.heightIn - roofT) * FT, 0.62]} />
            <meshStandardMaterial color={trim} />
          </mesh>
        ))}
        {roof && <Prism pts={st.outline} baseIn={st.heightIn - roofT} heightIn={roofT} top={c.top} side={trim} selected={selected} onClick={onClick} />}
      </group>
    );
  }
  if (st.kind === "ramp") return <Ramp st={st} selected={selected} onClick={onClick} />;
  const h = st.kind === "driveway" ? 2 : st.kind === "porch" ? Math.max(2, st.heightIn) : st.heightIn;
  const top = st.color ?? c.top, side = st.color ?? c.side;
  // concrete at the edge of the raised yard goes all the way down to the lower ground
  const down = st.kind === "slab" || st.kind === "step" ? ground : 0;
  return <>{blocks.map((pts, i) => <Prism key={i} pts={pts} baseIn={(st.baseIn ?? 0) - down} heightIn={h + down} top={top} side={side} selected={selected} onClick={onClick} cast={h > 6} />)}</>;
}

/** One hip roof over the house and garage together, with overhanging eaves. */
function HipRoof({ g }: { g: Garden }) {
  const walls = g.structures.filter((s) => s.kind === "house" || s.kind === "garage");
  const geo = useMemo(() => {
    if (!walls.length) return null;
    const b = bbox(walls.flatMap((s) => s.outline));
    const eave = Math.max(...walls.map((s) => s.heightIn)) * FT;
    const o = 1.25; // overhang, ft
    const x0 = b.minX * FT - o, x1 = b.maxX * FT + o, z0 = b.minY * FT - o, z1 = b.maxY * FT + o;
    const along = z1 - z0 >= x1 - x0; // ridge runs along the long side
    const half = (along ? x1 - x0 : z1 - z0) / 2;
    const rise = half * (5 / 12); // 5-in-12 pitch
    const y0 = eave + 0.02, y1 = y0 + rise;
    const A = [x0, y0, z0], B = [x1, y0, z0], C = [x1, y0, z1], D = [x0, y0, z1];
    const r0 = along ? [(x0 + x1) / 2, y1, z0 + half] : [x0 + half, y1, (z0 + z1) / 2];
    const r1 = along ? [(x0 + x1) / 2, y1, z1 - half] : [x1 - half, y1, (z0 + z1) / 2];
    // faces wound to point outward/up
    const tris = along
      ? [A, r0, B, /* north */ B, r0, r1, B, r1, C, /* east */ C, r1, D, /* south */ D, r1, r0, D, r0, A /* west */]
      : [A, r0, D, A, r1, r0, A, B, r1, B, C, r1, C, r0, r1, C, D, r0];
    const pos = new Float32Array(tris.flat());
    const uv = new Float32Array(tris.flatMap((p) => [p[0] + p[1] * 0.4, p[2] + p[1] * 0.4]));
    const gm = new THREE.BufferGeometry();
    gm.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    gm.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    gm.computeVertexNormals();
    return gm;
  }, [walls.map((s) => JSON.stringify(s.outline) + s.heightIn).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geo?.dispose(), [geo]);
  if (!geo) return null;
  return (
    <mesh geometry={geo} castShadow receiveShadow>
      <meshStandardMaterial {...surf({ map: "shingles" })} side={THREE.DoubleSide} roughness={0.95} />
    </mesh>
  );
}

function TrellisArches({ st }: { st: Structure }) {
  const b = bbox(st.outline);
  const alongY = b.h >= b.w; // arches span the short side
  const span = (alongY ? b.w : b.h) * FT, len = (alongY ? b.h : b.w) * FT;
  const n = Math.max(2, Math.round(len / 2) + 1);
  const r = span / 2, sy = (st.heightIn * FT) / r;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => {
        const t = (i / (n - 1)) * len;
        const pos: [number, number, number] = alongY
          ? [(b.minX * FT) + r, 0, b.minY * FT + t]
          : [b.minX * FT + t, 0, (b.minY * FT) + r];
        return (
          <mesh key={i} position={pos} rotation={[0, alongY ? 0 : Math.PI / 2, 0]} scale={[1, sy, 1]} castShadow>
            <torusGeometry args={[r, 0.06, 6, 24, Math.PI]} />
            <meshStandardMaterial color="#3e4a3d" metalness={0.4} roughness={0.6} />
          </mesh>
        );
      })}
    </group>
  );
}

function FenceMesh({ pts, heightIn, kind, selected, onClick }: { pts: Pt[]; heightIn: number; kind: "wood" | "chainlink"; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  return (
    <group onClick={onClick}>
      {pts.slice(1).map((b, i) => {
        const a = pts[i];
        const L = dist(a, b) * FT;
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        return (
          <mesh key={i} position={[((a.x + b.x) / 2) * FT, (heightIn * FT) / 2, ((a.y + b.y) / 2) * FT]} rotation={[0, -ang, 0]} castShadow={kind === "wood"} receiveShadow>
            <boxGeometry args={[L, heightIn * FT, kind === "wood" ? 0.12 : 0.04]} />
            {kind === "wood"
              ? <meshStandardMaterial color={selected ? SEL : "#ffffff"} map={tex("wood", L, heightIn * FT)} roughness={0.95} />
              : <meshStandardMaterial color={selected ? SEL : "#ffffff"} map={tex("chainlink", L, heightIn * FT)} alphaTest={0.4} side={THREE.DoubleSide} metalness={0.6} roughness={0.5} />}
          </mesh>
        );
      })}
    </group>
  );
}

const WALK_TEX: Partial<Record<Walkway["kind"], TexName>> = { concrete: "concrete", pavers: "brick", mulch: "mulch" };

function WalkMesh({ w, selected, onClick }: { w: Walkway; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  if (w.kind === "stepping_stones") {
    const z = (w.stoneSizeIn || 16) * FT;
    return (
      <group onClick={onClick}>
        {stones(w).map((s, i) => (
          <mesh key={i} position={[s.p.x * FT, 0.06, s.p.y * FT]} rotation={[0, (-s.angle * Math.PI) / 180, 0]} receiveShadow>
            <boxGeometry args={[z, 0.12, z]} />
            <meshStandardMaterial color={selected ? SEL : "#ffffff"} map={tex("stone", z, z)} roughness={1} />
          </mesh>
        ))}
      </group>
    );
  }
  const pts = sample(w.centerline, false, 16);
  const color = { concrete: "#d9d6cf", mat: "#3d3d3d", pavers: "#b98b6c", mulch: "#7a5b45", stepping_stones: "#aaa" }[w.kind];
  const th = w.kind === "concrete" || w.kind === "pavers" ? 0.25 : 0.06;
  return (
    <group onClick={onClick}>
      {pts.slice(1).map((b, i) => {
        const a = pts[i];
        const L = dist(a, b) * FT + 0.05;
        return (
          <mesh key={i} position={[((a.x + b.x) / 2) * FT, th / 2, ((a.y + b.y) / 2) * FT]} rotation={[0, -Math.atan2(b.y - a.y, b.x - a.x), 0]} receiveShadow>
            <boxGeometry args={[L, th, w.widthIn * FT]} />
            <meshStandardMaterial color={selected ? SEL : WALK_TEX[w.kind] ? "#ffffff" : color} map={WALK_TEX[w.kind] ? tex(WALK_TEX[w.kind]!, L, w.widthIn * FT) : null} roughness={1} />
          </mesh>
        );
      })}
    </group>
  );
}

function TreeMesh({ t, leaves, selected, onClick }: { t: Tree; leaves: boolean; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const y0 = t.canopyHeight * 0.3 * FT, y1 = t.canopyHeight * FT;
  const R = t.canopyRadius * FT;
  const trunkR = Math.max(0.35, R / 18);
  const inLeaf = !t.deciduous || leaves;
  const crown = useMemo(() => buildTreeCrown(R, y0, y1, inLeaf, t.id), [R, y0, y1, inLeaf, t.id]);
  useEffect(() => () => crown?.dispose(), [crown]);
  const mat = useRef<THREE.MeshStandardMaterial>(null);
  // a big crown moves slowly and stiffly; bare twigs barely flutter
  const crownWind = useMemo(() => windShader(y1, 0.3, inLeaf ? 0.7 : 0.15), [y1, inLeaf]);
  // fade the crown when you're looking at something underneath it
  useFrame(({ camera, controls }) => {
    const c = controls as unknown as { target: THREE.Vector3 } | null;
    if (!mat.current || !c) return;
    // ...or through it: does the line of sight pass through the crown on the way there?
    const tx = t.trunk.x * FT, tz = t.trunk.y * FT;
    const under = Math.hypot(c.target.x - tx, c.target.z - tz) < R * 0.95;
    let through = false;
    for (let i = 0; i < 10 && !through; i++) {
      const k = i / 10, y = camera.position.y + (c.target.y - camera.position.y) * k;
      through = y > y0 && y < y1 && Math.hypot(camera.position.x + (c.target.x - camera.position.x) * k - tx, camera.position.z + (c.target.z - camera.position.z) * k - tz) < R * 0.95;
    }
    // layers of see-through leaves still add up to murk, so a crown in the way clears completely (its shadow stays)
    const want = selected ? 1 : through ? 0 : under ? 0.22 : 1;
    const m = mat.current;
    m.opacity += (want - m.opacity) * 0.15;
    const see = m.opacity < 0.98;
    if (m.transparent !== see) { m.transparent = see; m.depthWrite = !see; m.needsUpdate = true; }
  });
  const trunkH = y0 + (y1 - y0) * 0.3;
  return (
    <group position={[t.trunk.x * FT, 0, t.trunk.y * FT]} onClick={onClick}>
      <mesh position={[0, trunkH / 2, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[trunkR * 0.6, trunkR, trunkH, 10]} />
        <meshStandardMaterial color={selected ? SEL : "#5d4537"} roughness={1} />
      </mesh>
      {crown && (
        <mesh geometry={crown} castShadow receiveShadow>
          <meshStandardMaterial ref={mat} vertexColors side={THREE.DoubleSide} roughness={0.9} {...crownWind} emissive={selected ? SEL : "#000000"} emissiveIntensity={selected ? 0.08 : 0} />
        </mesh>
      )}
    </group>
  );
}

/** Yard shrubs kept in the trees list are recognised by name and drawn as the real plant. */
const isRoseOfSharon = (t: Tree) => /rose of sharon|althea|hibiscus syriacus/i.test(t.name);
/** Rose of Sharon: a leafy, many-stemmed shrub with white double flowers from July to September. */
function RoseOfSharon({ t, month, selected, onClick }: { t: Tree; month: number; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const p = useMemo<Placement>(() => ({ id: t.id, plantTypeId: "rose_of_sharon", areaId: "", at: t.trunk }), [t.id, t.trunk]);
  const pt = useMemo<PlantType>(() => ({ ...CATALOG_BY_ID.get("rose_of_sharon")!.pt, color: "#fcfbf6", spreadIn: t.canopyRadius * 2, heightIn: t.canopyHeight }), [t.canopyRadius, t.canopyHeight]);
  return <PlantMesh p={p} pt={pt} phase={autoPhase(p, pt, month)} base={0} winter={month <= 2 || month >= 11} selected={selected} onClick={onClick} />;
}

/** A text label drawn to a canvas texture; stays the same size on screen and is hidden behind buildings. */
function TextSprite({ text, position }: { text: string; position: [number, number, number] }) {
  const tex = useMemo(() => {
    const scale = 2;
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d")!;
    const font = `600 ${11 * scale}px system-ui, sans-serif`;
    ctx.font = font;
    const w = Math.ceil(ctx.measureText(text).width) + 10 * scale, h = 17 * scale;
    c.width = w; c.height = h;
    ctx.font = font;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath(); ctx.roundRect(0, 0, w, h, 4 * scale); ctx.fill();
    ctx.fillStyle = "#2b2116"; ctx.textBaseline = "middle"; ctx.textAlign = "center";
    ctx.fillText(text, w / 2, h / 2 + scale);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { t, w: w / scale, h: h / scale };
  }, [text]);
  useEffect(() => () => tex.t.dispose(), [tex]);
  // sizeAttenuation off: scale is a fraction of the viewport height
  const k = 0.0016;
  return (
    <sprite position={position} scale={[tex.w * k, tex.h * k, 1]} renderOrder={2}>
      <spriteMaterial map={tex.t} sizeAttenuation={false} transparent depthWrite={false} fog={false} />
    </sprite>
  );
}

/** One plant: a procedural model for its phase, or a faint marker when it isn't in the ground. */
// ---------------------------------------------------------------- wind
/** Seconds of animation time, shared by every swaying material. */
const WIND = { value: 0 };
/**
 * Make a material sway in the wind: the whole plant bends (more the higher up, by bend·y²) and
 * leaves flutter (by flutter·y, faster and out of step). Each object gets its own phase from its
 * position, so a bed doesn't move in lockstep.
 */
/**
 * Wind, done the way it behaves outside:
 * - It blows mostly from the south-southwest (the summer prevailing wind in NW Arkansas), so
 *   everything leans the same way, more in a gust.
 * - Gusts are fronts that roll across the yard at about 10 ft/s, so neighbouring plants move
 *   one after another rather than all at once.
 * - Each plant springs back at its own natural rate: tall thin stems sway slowly (a sunflower
 *   about once every 3 s), short ones quicker. Bending is like a cantilever: the base barely
 *   moves, the top most, and the top dips a little as it bends so stems don't stretch.
 * - Leaves flutter fast, and flutter much harder in a gust.
 * `heightFt` and `stiff` are per plant (uniforms), so all plants share one compiled shader.
 */
export function windShader(heightFt: number, stiff = 1, flutter = 1) {
  const uH = { value: Math.max(0.4, heightFt) }, uS = { value: stiff }, uF = { value: flutter };
  return {
    onBeforeCompile: (sh: THREE.WebGLProgramParametersWithUniforms) => {
      sh.uniforms.uWind = WIND; sh.uniforms.uH = uH; sh.uniforms.uS = uS; sh.uniforms.uF = uF;
      sh.vertexShader = "uniform float uWind; uniform float uH; uniform float uS; uniform float uF;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        {
          vec3 wo = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 wp = wo + position;                      // roughly where this vertex is in the yard
          vec2 dir = normalize(vec2(0.35, -1.0));       // blowing from SSW toward NNE (+z is south)
          float along = dot(wp.xz, dir);
          // gust envelope: a few slow waves travelling downwind, squared so calm spells are calm
          float tt = uWind - along / 10.0;
          float g = 0.5 + 0.3 * sin(tt * 0.45) + 0.2 * sin(tt * 1.13 + 1.7) * sin(tt * 0.23 + 0.4);
          g = clamp(g, 0.0, 1.0); g = g * g;
          float hn = clamp(position.y / uH, 0.0, 1.3);
          float omega = 6.2832 * 0.9 / sqrt(uH);        // natural sway frequency (rad/s)
          float ph = wo.x * 0.53 + wo.z * 0.31;          // each plant a little out of step
          float osc = sin(uWind * omega + ph) + 0.35 * sin(uWind * omega * 2.3 + ph * 1.7);
          float amp = uH * hn * hn * (0.012 + 0.05 * g) * uS;  // lean + sway, scaled to plant height
          float lean = uH * hn * hn * 0.045 * g * uS;
          float d = lean + amp * osc;
          // flutter: fast, small, strongest in gusts and at the outer parts of the plant
          float fq = 7.0 + 3.0 * sin(position.x * 5.0 + position.z * 4.0);
          float fl = uF * (0.004 + 0.022 * g) * min(position.y, 3.0) * sin(uWind * fq + position.x * 11.0 + position.z * 9.0 + ph);
          transformed.x += dir.x * d + fl * 0.6;
          transformed.z += dir.y * d - fl * 0.5;
          transformed.y += fl * 0.5 - d * d / max(uH * 2.0, 0.5);
        }`);
    },
    customProgramCacheKey: () => "wind3",
  };
}
/** How much each kind of plant gives to the wind (caged tomatoes and big leaves on the ground hardly lean). */
const STIFF: Record<ReturnType<typeof formOf>, number> = { bush: 0.55, vine: 0.6, sprawl: 0.35, bulb: 1.2, stalk: 1, mound: 0.9, shrub: 0.5, tree: 0.35 };

/** Advances the wind clock. */
export function WindClock() {
  useFrame(({ clock }) => { WIND.value = clock.elapsedTime; });
  return null;
}

/** The tunnel arch over this spot, in the plant's own frame, if it's a climber under one. */
function archFor(g: Garden, p: Placement, pt: PlantType, base: number): ArchSupport | undefined {
  if (formOf(pt) !== "vine") return undefined;
  const st = g.structures.find((s) => s.kind === "trellis_arch" && pointInPolygon(p.at, s.outline));
  if (!st) return undefined;
  const b = bbox(st.outline);
  const alongY = b.h >= b.w; // arches span the short side
  const r = ((alongY ? b.w : b.h) / 2) * FT;
  const c = ((alongY ? b.minX + b.w / 2 - p.at.x : b.minY + b.h / 2 - p.at.y)) * FT;
  return { axis: alongY ? "x" : "z", c, r, rise: Math.max(1, st.heightIn * FT - base) };
}

function PlantMesh({ p, pt, phase, base, winter, arch, pot, selected, onClick }: {
  p: Placement; pt: PlantType; phase: Phase; base: number; winter: boolean; arch?: ArchSupport; pot?: PotRim; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const archKey = arch ? `${arch.axis}${arch.c.toFixed(2)}${arch.r.toFixed(2)}${arch.rise.toFixed(2)}` : "";
  const n = plantCount(p, pt);
  const potKey = pot ? `${pot.cx.toFixed(2)},${pot.cz.toFixed(2)},${pot.r.toFixed(2)}` : "";
  const wind = useMemo(() => windShader(pt.heightIn * FT, STIFF[formOf(pt)] * (arch ? 0.4 : 1), formOf(pt) === "sprawl" ? 1.4 : 1), [pt, arch ? 1 : 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const geo = useMemo(() => {
    const look = { phase, seed: p.id, count: p.count, month: winter ? 12 : 7, arch, pot };
    if (n <= 1) return buildPlant(pt, look);
    // a drift: one plant per spot (capped so a 200-bulb planting stays quick)
    const spots = clusterSpots(Math.min(n, 48), clusterSpacing(pt), p.id).map((o) => ({ x: o.x * FT, z: o.y * FT }));
    return buildCluster(pt, look, spots);
  }, [pt.id, pt.spreadIn, pt.heightIn, pt.color, phase, p.id, p.count, n, winter, archKey, potKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => geo?.dispose(), [geo]);
  const pos: [number, number, number] = [p.at.x * FT, base, p.at.y * FT];
  const r = Math.max(0.15, pt.spreadIn / 24);
  if (!geo) {
    return (
      <mesh position={[pos[0], base + 0.05, pos[2]]} scale={[r, 0.05, r]} onClick={onClick}>
        <sphereGeometry args={[1, 16, 8]} />
        <meshStandardMaterial color={selected ? SEL : phase === "indoors" ? "#9575cd" : "#ffffff"} transparent opacity={selected ? 0.6 : 0.25} depthWrite={false} />
      </mesh>
    );
  }
  return (
    <group position={pos}>
      <mesh geometry={geo} castShadow receiveShadow onClick={onClick}>
        <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.72} metalness={0}
          emissive={selected ? SEL : "#000000"} emissiveIntensity={selected ? 0.015 : 0} {...wind} />
      </mesh>
      {selected && ( // a ring on the ground marks it, so the plant keeps its own colours
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.12, 0]}>
          <ringGeometry args={[r * 1.05, r * 1.05 + Math.max(0.08, r * 0.07), 48]} />
          <meshBasicMaterial color={SEL} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

function Labels({ g, year, areaSun }: { g: Garden; year: number; areaSun: Map<string, AreaSun> | null }) {
  const plants = plantMap(g);
  const tallest = new Map<string, number>();
  for (const p of season(g, year)?.placements ?? []) {
    const h = plants.get(p.plantTypeId)?.heightIn ?? 0;
    tallest.set(p.areaId, Math.max(tallest.get(p.areaId) ?? 0, h));
  }
  return (
    <>
      {g.areas.filter((a) => isActive(a, year)).map((a) => {
        const c = areaMetrics(a).center;
        const s = areaSun?.get(a.id);
        return (
          <TextSprite key={a.id} text={`${a.code}${s ? ` · ${s.avg.toFixed(1)} h` : ""}`} position={[c.x * FT, (groundAt(g, c) + bedTop(a) + (tallest.get(a.id) ?? 0)) * FT + 1.5, c.y * FT]} />
        );
      })}
    </>
  );
}

/** Arrow keys / WASD slide the view across the yard (Shift = faster); the view can't wander far off the lot. */
function KeyPan({ W, H }: { W: number; H: number }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  const keys = useRef(new Set<string>());
  useEffect(() => {
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"; };
    const MOVE = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"];
    const down = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (MOVE.includes(e.code)) { keys.current.add(e.code); e.preventDefault(); }
      if (e.key === "Shift") keys.current.add("Shift");
    };
    const up = (e: KeyboardEvent) => { keys.current.delete(e.code); if (e.key === "Shift") keys.current.delete("Shift"); };
    const clear = () => keys.current.clear();
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); window.removeEventListener("blur", clear); };
  }, []);
  useFrame((_, dt) => {
    if (!controls) return;
    const k = keys.current;
    // keep the point you look at within reach of the yard
    const t = controls.target;
    const cx = Math.min(W + 40, Math.max(-40, t.x)), cz = Math.min(H + 40, Math.max(-40, t.z));
    if (cx !== t.x || cz !== t.z) { camera.position.x += cx - t.x; camera.position.z += cz - t.z; t.x = cx; t.z = cz; }
    let f = 0, r = 0;
    if (k.has("ArrowUp") || k.has("KeyW")) f += 1;
    if (k.has("ArrowDown") || k.has("KeyS")) f -= 1;
    if (k.has("ArrowRight") || k.has("KeyD")) r += 1;
    if (k.has("ArrowLeft") || k.has("KeyA")) r -= 1;
    if (!f && !r) return;
    const fwd = t.clone().sub(camera.position).setY(0).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    // speed grows with distance, so it feels the same close up and far away
    const speed = Math.max(4, camera.position.distanceTo(t) * 0.9) * (k.has("Shift") ? 2.5 : 1) * Math.min(dt, 0.05);
    const move = fwd.multiplyScalar(f * speed).add(right.multiplyScalar(r * speed));
    t.add(move);
    camera.position.add(move);
    controls.update();
  });
  return null;
}

/** Flies the camera to the selection when `focus` changes, looking outward from the middle of the yard. */
function FocusRig({ g, year, sel, focus }: { g: Garden; year: number; sel: Selection | null; focus: number }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: (THREE.EventDispatcher<{ start: object }> & { target: THREE.Vector3; update: () => void }) | null };
  const goal = useRef<{ t: THREE.Vector3; c: THREE.Vector3 } | null>(null);
  useEffect(() => {
    if (!focus || !sel || !controls) return;
    const now = camera.position.clone().sub(controls.target);
    const view = focusView(g, sel, year, [now.x, now.z]);
    if (view) goal.current = { t: new THREE.Vector3(...view.target), c: new THREE.Vector3(...view.cam) };
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  // taking hold of the view stops the flight
  useEffect(() => {
    if (!controls) return;
    const stop = () => { goal.current = null; };
    controls.addEventListener("start", stop);
    return () => controls.removeEventListener("start", stop);
  }, [controls]);
  useFrame(() => {
    const gl = goal.current;
    if (!gl || !controls) return;
    controls.target.lerp(gl.t, 0.15);
    camera.position.lerp(gl.c, 0.15);
    controls.update();
    if (camera.position.distanceTo(gl.c) < 0.05) goal.current = null;
  });
  return null;
}

/** Furniture, sheds and doors. Furniture can be dragged across the floor; a shed once it's selected. */
function Items({ g, sel, setSel, onMoveItem, snap, onPick }: Pick<Props, "g" | "sel" | "setSel" | "onMoveItem" | "snap"> & { onPick: (s: Selection) => (e: ThreeEvent<MouseEvent>) => void }) {
  const { camera, gl, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; gl: THREE.WebGLRenderer; controls: (THREE.EventDispatcher<{ start: object }> & { enabled: boolean }) | null };
  // the garden itself only changes on release, so the rest of the yard isn't redrawn at every step
  const [drag, setDrag] = useState<{ g: Garden; ids: Set<string>; d: Pt } | null>(null);
  const stopDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => stopDrag.current?.(), []);
  const picked = new Set(sel?.kind === "structure" ? groupOf(g, sel.id).map((s) => s.id) : []);

  const down = (st: Structure) => (e: ThreeEvent<PointerEvent>) => {
    const ev = e.nativeEvent;
    if (ev.button !== 0 || ev.shiftKey || ev.ctrlKey || ev.metaKey || stopDrag.current) return;
    e.stopPropagation();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -e.point.y), from = e.point.clone(), hit = new THREE.Vector3(), ray = new THREE.Raycaster();
    const ids = new Set(groupOf(g, st.id).map((s) => s.id));
    let d: Pt | null = null;
    if (controls) { controls.dispatchEvent({ type: "start" }); controls.enabled = false; } // hold the view still
    const move = (m: PointerEvent) => {
      if (m.pointerId !== ev.pointerId || (!d && Math.hypot(m.clientX - ev.clientX, m.clientY - ev.clientY) <= 5)) return;
      const r = gl.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((m.clientX - r.left) / r.width) * 2 - 1, 1 - ((m.clientY - r.top) / r.height) * 2), camera);
      if (!ray.ray.intersectPlane(plane, hit) || hit.distanceTo(from) > 150) return; // pointing at the sky
      if (!d) { document.body.style.cursor = "grabbing"; setSel({ kind: "structure", id: st.id }, { zoom: false }); }
      d = { x: (hit.x - from.x) / FT, y: (hit.z - from.z) / FT };
      if (snap) d = snapMove(g, st.id, d);
      setDrag({ g, ids, d });
    };
    const end = (keep: boolean) => {
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel); window.removeEventListener("pointerdown", second, true);
      stopDrag.current = null;
      document.body.style.cursor = "";
      if (controls) controls.enabled = true;
      if (d && keep) onMoveItem(st.id, d); else setDrag(null);
    };
    const up = (m: PointerEvent) => { if (m.pointerId === ev.pointerId) end(true); };
    const cancel = () => end(false);
    const second = (m: PointerEvent) => { if (m.pointerId !== ev.pointerId) end(false); }; // a second finger: they want to turn or zoom
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel); window.addEventListener("pointerdown", second, true);
    stopDrag.current = cancel;
  };

  return (
    <>
      {g.structures.filter((s) => s.item).map((s) => {
        const d = drag && drag.g === g && drag.ids.has(s.id) ? drag.d : null;
        const st = d ? { ...s, outline: s.outline.map((p) => ({ x: p.x + d.x, y: p.y + d.y })) } : s;
        const floor = floorAt(g, mid0(st.outline)), pad = newConcrete(g, st);
        const fixture = s.item === "sliding_door";
        return (
          <group key={s.id}>
            {pad && <Prism pts={pad} heightIn={floor - 0.3} top={{ map: "concrete", tint: "#f4f2ee" }} side={{ map: "concrete" }} />}
            <ItemMesh st={st} floor={floor} selected={picked.has(s.id)} selColor={SEL} onClick={onPick({ kind: "structure", id: s.id })}
              onDown={isLoose(s) || (!fixture && picked.has(s.id)) ? down(s) : undefined} />
          </group>
        );
      })}
    </>
  );
}

function Scene({ g, year, month, sel, setSel, sunPos, sunDate, areaSun, labels, focus, porchRoof, onMoveItem, snap }: Omit<Props, "zoomTick"> & { labels: boolean; focus: number; porchRoof: boolean }) {
  // furniture picked under the porch roof: lift the roof and posts off to see it
  const underRoof = sel?.kind === "structure" && g.structures.some((s) => s.id === sel.id && s.item && onPatio(g, s));
  const W = g.lot.width * FT, H = g.lot.depth * FT;
  const plants = plantMap(g);
  const placements = season(g, year)?.placements ?? [];
  const leaves = leafOn(sunDate);
  const pick = (s: Selection) => (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); if (!dragged(e.nativeEvent)) setSel(s); };
  /** ground level (feet) under a point: the back yard behind the lip sits higher */
  const gnd = (p: Pt) => groundAt(g, p) * FT;
  const mid = (pts: Pt[]) => { const b = bbox(pts); return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }; };
  const isSel = (kind: Selection["kind"], id: string) => sel?.kind === kind && sel.id === id;
  const areasById = new Map(g.areas.map((a) => [a.id, a]));

  // light direction: real sun when the overlay is on, otherwise a mid-morning summer sun from the southeast
  const sun = sunPos ?? { alt: (50 * Math.PI) / 180, az: (-50 * Math.PI) / 180, up: true };
  const dir = new THREE.Vector3(-Math.sin(sun.az) * Math.cos(sun.alt), Math.sin(sun.alt), Math.cos(sun.az) * Math.cos(sun.alt));
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    target.position.set(W / 2, 0, H / 2);
    target.updateMatrixWorld();
    if (lightRef.current) lightRef.current.target = target;
  }, [target, W, H]);
  const day = sun.up ? Math.min(1, Math.sin(sun.alt) * 2.2) : 0;
  const lp = dir.clone().multiplyScalar(220).add(new THREE.Vector3(W / 2, 0, H / 2));

  return (
    <>
      <color attach="background" args={[sun.up ? "#cfe6fb" : "#1c2640"]} />
      {sun.up && <Sky distance={1500} sunPosition={[dir.x, dir.y, dir.z]} turbidity={5} rayleigh={1.2} mieCoefficient={0.004} mieDirectionalG={0.85} />}
      <fog attach="fog" args={[sun.up ? "#dfe9ef" : "#1c2640", 260, 1100]} />
      <hemisphereLight args={["#dcecff", "#6f7f4c", sun.up ? 0.75 : 0.15]} />
      <ambientLight intensity={sun.up ? 0.12 : 0.08} />
      <directionalLight ref={lightRef} position={[lp.x, lp.y, lp.z]} intensity={2.4 * day} color={sun.alt < 0.2 ? "#ffd9a8" : "#fff6e8"} castShadow
        shadow-mapSize={[4096, 4096]} shadow-bias={-0.0004} shadow-normalBias={0.03}
        shadow-camera-left={-110} shadow-camera-right={110} shadow-camera-top={110} shadow-camera-bottom={-110}
        shadow-camera-near={10} shadow-camera-far={600} />

      {/* ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.05, H / 2]} receiveShadow onClick={(e) => { e.stopPropagation(); if (!dragged(e.nativeEvent)) setSel(null); }}>
        <planeGeometry args={[W + 400, H + 400]} />
        <meshStandardMaterial map={tex("lawn_far", W + 400, H + 400)} roughness={1} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, 0, H / 2]} receiveShadow>
        <planeGeometry args={[W, H]} />
        <meshStandardMaterial map={tex("grass", W, H)} roughness={1} />
      </mesh>
      {/* bare dirt where grass won't grow (base of the south oak) */}
      {g.trees.filter((t) => t.bareRadiusIn).map((t) => {
        const r = t.bareRadiusIn! * FT;
        return (
          <mesh key={"bare" + t.id} rotation={[-Math.PI / 2, 0, 0]} position={[t.trunk.x * FT, gnd(t.trunk) + 0.02, t.trunk.y * FT]} receiveShadow>
            <circleGeometry args={[r, 40]} />
            <meshStandardMaterial map={tex("bare_soil", r * 2, r * 2)} roughness={1} />
          </mesh>
        );
      })}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W + 6.25, 0.01, H / 2]} receiveShadow>
        <planeGeometry args={[12.5, H + 12]} />
        <meshStandardMaterial map={tex("asphalt", 12.5, H + 12)} roughness={1} />
      </mesh>

      {/* raised parts of the yard (lawn on top, soil showing on the sides) */}
      {(g.lot.grades ?? []).map((gr) => (
        <Prism key={gr.id} pts={gr.outline} heightIn={gr.heightIn} top={{ map: "grass" }} side={{ map: "dirt" }} cast={false} />
      ))}
      <Items g={g} sel={sel} setSel={setSel} onMoveItem={onMoveItem} snap={snap} onPick={pick} />
      {g.structures.filter((st) => !st.item).map((st) => (
        <group key={st.id} position={[0, gnd(mid(st.outline)), 0]}>
          <StructureMesh st={st} roof={porchRoof && !underRoof} posts={st.kind === "patio" && !underRoof ? freeCorners(g, st) : []} ground={groundAt(g, mid(st.outline))} selected={isSel("structure", st.id)} onClick={pick({ kind: "structure", id: st.id })} />
        </group>
      ))}
      <WindClock />
      <HipRoof g={g} />
      {g.lot.fences.map((f) => (
        <FenceMesh key={f.id} pts={f.points} heightIn={f.heightIn} kind={f.kind} selected={isSel("fence", f.id)} onClick={pick({ kind: "fence", id: f.id })} />
      ))}
      {g.paths.filter((w) => isActive(w, year)).map((w) => (
        <group key={w.id} position={[0, gnd(mid(w.centerline.map((n) => n.p))), 0]}>
          <WalkMesh w={w} selected={isSel("path", w.id)} onClick={pick({ kind: "path", id: w.id })} />
        </group>
      ))}
      {g.areas.filter((a) => isActive(a, year) && a.kind === "pot").map((a) => (
        <group key={a.id} position={[0, gnd(areaMetrics(a).center), 0]}>
          <PotMesh a={a} selected={isSel("area", a.id)} onClick={pick({ kind: "area", id: a.id })} />
        </group>
      ))}
      {g.areas.filter((a) => isActive(a, year) && a.kind !== "pot").map((a) => {
        const s = areaSun?.get(a.id);
        return (
          <Prism key={a.id} pts={areaPolygon(a)} heightIn={bedTop(a)} baseIn={groundAt(g, areaMetrics(a).center)} cast={bedTop(a) > 6}
            top={s ? heatColor(s.avg) : { map: a.surface === "mulch" ? "mulch" : "dirt" }}
            side={a.kind === "stock_tank" ? "#a9b4bd" : a.kind === "pots" ? "#b5694a" : EDGE[a.edging ?? "none"]}
            selected={isSel("area", a.id)} onClick={pick({ kind: "area", id: a.id })} />
        );
      })}
      {placements.map((p) => {
        const pt = plants.get(p.plantTypeId);
        if (!pt) return null;
        const base = bedTop(areasById.get(p.areaId)) * FT + gnd(p.at);
        return <PlantMesh key={p.id} p={p} pt={pt} phase={phaseOf(p, pt, month)} base={base} winter={month <= 2 || month >= 11}
          arch={archFor(g, p, pt, bedTop(areasById.get(p.areaId)) * FT)} pot={potRim(areasById.get(p.areaId), p)}
          selected={isSel("placement", p.id)} onClick={pick({ kind: "placement", id: p.id })} />;
      })}
      {g.trees.map((t) => (
        <group key={t.id} position={[0, gnd(t.trunk), 0]}>
          {isRoseOfSharon(t)
            ? <RoseOfSharon t={t} month={month} selected={isSel("tree", t.id)} onClick={pick({ kind: "tree", id: t.id })} />
            : <TreeMesh t={t} leaves={leaves} selected={isSel("tree", t.id)} onClick={pick({ kind: "tree", id: t.id })} />}
        </group>
      ))}
      {(g.water ?? []).map((w) => (
        <Line key={w.id} points={w.points.map((p) => [p.x * FT, gnd(p) + 0.15, p.y * FT] as [number, number, number])} color={isSel("water", w.id) ? SEL : "#00838f"} lineWidth={3} />
      ))}
      {labels && <Labels g={g} year={year} areaSun={areaSun} />}

      {/* map-style: drag slides across the yard, right-drag (or Ctrl/Shift-drag) turns the view, scroll zooms
          toward the pointer; one finger pans, two fingers pinch and turn */}
      <OrbitControls makeDefault target={[W / 2, 0, H / 2]} maxPolarAngle={Math.PI / 2 - 0.03} minDistance={3} maxDistance={400}
        enableDamping dampingFactor={0.12} screenSpacePanning={false} zoomToCursor panSpeed={1.2} zoomSpeed={1.1}
        mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }}
        touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE }} />
      <KeyPan W={W} H={H} />
      <FocusRig g={g} year={year} sel={sel} focus={focus} />
    </>
  );
}

export default function View3D(props: Props) {
  const { g, canvasRef, setSel } = props;
  const [labels, setLabels] = useState(true);
  const [porchRoof, setPorchRoof] = useState(true);
  const [focus, setFocus] = useState(0);
  // the app asks to fly to a new selection
  useEffect(() => { if (props.zoomTick) setFocus((n) => n + 1); }, [props.zoomTick]);
  const W = g.lot.width * FT, H = g.lot.depth * FT;
  return (
    <div className="view3d">
      <Canvas shadows camera={{ position: [W * 0.85, 70, H + 75], fov: 45, near: 0.5, far: 3000 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        onCreated={({ gl }) => { canvasRef.current = gl.domElement; }}
        onPointerDown={(e) => { press.x = e.clientX; press.y = e.clientY; }}
        onPointerMissed={(e) => { if (!dragged(e)) setSel(null); }}>
        <Scene {...props} labels={labels} focus={focus} porchRoof={porchRoof} />
      </Canvas>
      <div className="view3d-hud">
        <label className="check"><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Labels</label>
        {g.structures.some((s) => s.kind === "patio") && <label className="check" title="Take the porch roof off to see the furniture"><input type="checkbox" checked={porchRoof} onChange={(e) => setPorchRoof(e.target.checked)} /> Porch roof</label>}
        <button disabled={!props.sel} onClick={() => setFocus((n) => n + 1)} title="Fly the camera to the selected bed, plant or tree">🔍 Zoom to selected</button>
        <span className="muted small">Drag to move around · drag furniture to rearrange it · right-drag (or Shift-drag) to turn · scroll to zoom · arrows / WASD to slide · click to select</span>
      </div>
    </div>
  );
}
