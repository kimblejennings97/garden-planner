// 3D view of the same garden data. Units in the scene are FEET; the lot centre sits at the origin.
// Lot x (east) -> world X, lot y (south) -> world Z, height -> world Y.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { Line, OrbitControls, Sky } from "@react-three/drei";
import { tex, type TexName } from "../textures";
import * as THREE from "three";
import type { Area, Garden, Pt, Selection, Structure, Tree, Walkway } from "../types";
import { areaMetrics, areaPolygon, groundAt, isActive, plantMap, season, selPoints, stones } from "../model";
import { phaseOf } from "../calendar";
import { buildPlant, buildTreeCrown, formOf, type ArchSupport } from "../plants3d";
import type { Phase, Placement, PlantType } from "../types";
import { bbox, dist, pointInPolygon, sample } from "../geometry";
import { heatColor, leafOn, type AreaSun, type SunPos } from "../sun";

const FT = 1 / 12;

interface Props {
  g: Garden;
  year: number;
  month: number;
  sel: Selection | null;
  setSel: (s: Selection | null) => void;
  sunPos: SunPos | null; // null = sun overlay off (use a pleasant default light)
  sunDate: Date;
  areaSun: Map<string, AreaSun> | null;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
}

const SEL = "#1e88e5";

const RAISE: Record<Area["kind"], number> = { raised: 10, stock_tank: 24, container: 18, pots: 14, in_ground: 2 };
export const bedTop = (a: Area | undefined) => (a ? a.raisedHeightIn ?? RAISE[a.kind] : 0);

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
  other: { top: "#bdbdbd", side: "#9e9e9e" },
};

function StructureMesh({ st, selected, onClick }: { st: Structure; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const c = STRUCT[st.kind];
  if (st.kind === "trellis_arch") return <TrellisArches st={st} />;
  if (st.kind === "patio") {
    // floor slab, corner posts, roof slab
    const roofT = 6;
    return (
      <group>
        <Prism pts={st.outline} heightIn={4} top={{ map: "brick" }} side={{ map: "brick" }} selected={selected} onClick={onClick} />
        {st.outline.map((p, i) => (
          <mesh key={i} position={[p.x * FT, (st.heightIn - roofT) * FT / 2, p.y * FT]} castShadow>
            <boxGeometry args={[0.35, (st.heightIn - roofT) * FT, 0.35]} />
            <meshStandardMaterial color="#efe9de" />
          </mesh>
        ))}
        <Prism pts={st.outline} baseIn={st.heightIn - roofT} heightIn={roofT} top={c.top} side="#efe9de" selected={selected} onClick={onClick} />
      </group>
    );
  }
  const h = st.kind === "driveway" ? 2 : st.kind === "porch" ? Math.max(2, st.heightIn) : st.heightIn;
  const top = st.color ?? c.top, side = st.color ?? c.side;
  return <Prism pts={st.outline} baseIn={st.baseIn ?? 0} heightIn={h} top={top} side={side} selected={selected} onClick={onClick} cast={h > 6} />;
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
  // fade the crown when you're looking at something underneath it
  useFrame(({ controls }) => {
    const c = controls as unknown as { target: THREE.Vector3 } | null;
    if (!mat.current || !c) return;
    const dx = c.target.x - t.trunk.x * FT, dz = c.target.z - t.trunk.y * FT;
    const under = Math.hypot(dx, dz) < R * 0.95;
    const want = under ? 0.22 : 1;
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
          <meshStandardMaterial ref={mat} vertexColors side={THREE.DoubleSide} roughness={0.9} {...CROWN_WIND} emissive={selected ? SEL : "#000000"} emissiveIntensity={selected ? 0.4 : 0} />
        </mesh>
      )}
    </group>
  );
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
function windShader(bend: number, flutter: number) {
  return {
    onBeforeCompile: (sh: THREE.WebGLProgramParametersWithUniforms) => {
      sh.uniforms.uWind = WIND;
      sh.vertexShader = "uniform float uWind;\n" + sh.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        {
          vec3 wo = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float h = max(position.y, 0.0);
          float ph = wo.x * 0.37 + wo.z * 0.23;
          float gust = 0.65 + 0.35 * sin(uWind * 0.31 + ph * 0.2);
          float sway = ${bend.toFixed(5)} * h * h * gust * (sin(uWind * 1.3 + ph) + 0.3 * sin(uWind * 2.9 + ph * 1.7));
          float fl = ${flutter.toFixed(5)} * h * sin(uWind * 6.0 + position.x * 9.0 + position.z * 7.0 + ph);
          transformed.x += sway + fl;
          transformed.z += sway * 0.55 - fl * 0.6;
          transformed.y += fl * 0.4;
        }`);
    },
    customProgramCacheKey: () => `wind-${bend}-${flutter}`,
  };
}
export const PLANT_WIND = windShader(0.0045, 0.006);
const CROWN_WIND = windShader(0.00012, 0.004);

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

function PlantMesh({ p, pt, phase, base, winter, arch, selected, onClick }: {
  p: Placement; pt: PlantType; phase: Phase; base: number; winter: boolean; arch?: ArchSupport; selected: boolean; onClick: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const archKey = arch ? `${arch.axis}${arch.c.toFixed(2)}${arch.r.toFixed(2)}${arch.rise.toFixed(2)}` : "";
  const geo = useMemo(() => buildPlant(pt, { phase, seed: p.id, count: p.count, month: winter ? 12 : 7, arch }),
    [pt.id, pt.spreadIn, pt.heightIn, pt.color, phase, p.id, p.count, winter, archKey]); // eslint-disable-line react-hooks/exhaustive-deps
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
          emissive={selected ? SEL : "#000000"} emissiveIntensity={selected ? 0.45 : 0} {...PLANT_WIND} />
      </mesh>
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

/** Flies the camera to the selection when `focus` changes (keeps the current viewing direction). */
function FocusRig({ g, year, sel, focus }: { g: Garden; year: number; sel: Selection | null; focus: number }) {
  const { camera, controls } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null };
  const goal = useRef<{ t: THREE.Vector3; c: THREE.Vector3 } | null>(null);
  useEffect(() => {
    if (!focus || !sel || !controls) return;
    const pts = selPoints(g, sel, year);
    if (!pts.length) return;
    const b = bbox(pts);
    const t = new THREE.Vector3(((b.minX + b.maxX) / 2) * FT, 1, ((b.minY + b.maxY) / 2) * FT);
    const tree = sel.kind === "tree" ? g.trees.find((x) => x.id === sel.id) : undefined;
    const size = Math.max(b.w * FT, b.h * FT, 4, tree ? tree.canopyRadius * FT : 0);
    // look from the yard side, back toward the house, so the house doesn't block the view
    const house = g.structures.find((x) => x.kind === "house");
    let dir = camera.position.clone().sub(controls.target).setY(0).normalize();
    if (house) {
      const hb = bbox(house.outline);
      const away = new THREE.Vector3(t.x - ((hb.minX + hb.maxX) / 2) * FT, 0, t.z - ((hb.minY + hb.maxY) / 2) * FT);
      if (away.lengthSq() > 1) dir = away.normalize();
    }
    dir.setY(0.85).normalize();
    goal.current = { t, c: t.clone().add(dir.multiplyScalar(Math.min(120, size * 1.6 + 6))) };
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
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

function Scene({ g, year, month, sel, setSel, sunPos, sunDate, areaSun, labels, focus }: Props & { labels: boolean; focus: number }) {
  const W = g.lot.width * FT, H = g.lot.depth * FT;
  const plants = plantMap(g);
  const placements = season(g, year)?.placements ?? [];
  const leaves = leafOn(sunDate);
  const pick = (s: Selection) => (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); setSel(s); };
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
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[W / 2, -0.05, H / 2]} receiveShadow onClick={(e) => { e.stopPropagation(); setSel(null); }}>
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
      {g.structures.map((st) => (
        <group key={st.id} position={[0, gnd(mid(st.outline)), 0]}>
          <StructureMesh st={st} selected={isSel("structure", st.id)} onClick={pick({ kind: "structure", id: st.id })} />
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
      {g.areas.filter((a) => isActive(a, year)).map((a) => {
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
          arch={archFor(g, p, pt, bedTop(areasById.get(p.areaId)) * FT)}
          selected={isSel("placement", p.id)} onClick={pick({ kind: "placement", id: p.id })} />;
      })}
      {g.trees.map((t) => (
        <group key={t.id} position={[0, gnd(t.trunk), 0]}>
          <TreeMesh t={t} leaves={leaves} selected={isSel("tree", t.id)} onClick={pick({ kind: "tree", id: t.id })} />
        </group>
      ))}
      {(g.water ?? []).map((w) => (
        <Line key={w.id} points={w.points.map((p) => [p.x * FT, gnd(p) + 0.15, p.y * FT] as [number, number, number])} color={isSel("water", w.id) ? SEL : "#00838f"} lineWidth={3} />
      ))}
      {labels && <Labels g={g} year={year} areaSun={areaSun} />}

      <OrbitControls makeDefault target={[W / 2, 0, H / 2]} maxPolarAngle={Math.PI / 2 - 0.03} minDistance={3} maxDistance={400} enableDamping />
      <FocusRig g={g} year={year} sel={sel} focus={focus} />
    </>
  );
}

export default function View3D(props: Props) {
  const { g, canvasRef, setSel } = props;
  const [labels, setLabels] = useState(true);
  const [focus, setFocus] = useState(0);
  const W = g.lot.width * FT, H = g.lot.depth * FT;
  return (
    <div className="view3d">
      <Canvas shadows camera={{ position: [W * 0.85, 70, H + 75], fov: 45, near: 0.5, far: 3000 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
        onCreated={({ gl }) => { canvasRef.current = gl.domElement; }}
        onPointerMissed={() => setSel(null)}>
        <Scene {...props} labels={labels} focus={focus} />
      </Canvas>
      <div className="view3d-hud">
        <label className="check"><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> Labels</label>
        <button disabled={!props.sel} onClick={() => setFocus((n) => n + 1)} title="Fly the camera to the selected bed, plant or tree">🔍 Zoom to selected</button>
        <span className="muted small">Drag to orbit · right-drag to pan · scroll to zoom · click to select</span>
      </div>
    </div>
  );
}
