import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { ThreeEvent } from "@react-three/fiber";
import type { Structure } from "../types";
import { itemFrame, itemOf } from "../items";
import type { Part } from "../data/items";

const FT = 1 / 12;

/** Basket weave, light on dark, tinted by the material's colour. */
let weaveTex: THREE.CanvasTexture | null = null;
function weave() {
  if (weaveTex) return weaveTex;
  const c = document.createElement("canvas"), n = 128, q = n / 4;
  c.width = c.height = n;
  const x = c.getContext("2d")!;
  x.fillStyle = "#3a3a3a"; x.fillRect(0, 0, n, n);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const over = (i + j) % 2 === 0; // the flat strand runs across, then ducks under an upright
    for (let k = 0; k < 4; k++) {
      x.fillStyle = ["#d8d8d8", "#ffffff", "#ececec", "#b4b4b4"][k];
      if (over) x.fillRect(i * q - 3, j * q + 3 + k * 6.5, q + 6, 5.5); else x.fillRect(i * q + 5 + k * 5.5, j * q, 4.5, q);
    }
  }
  weaveTex = new THREE.CanvasTexture(c);
  weaveTex.wrapS = weaveTex.wrapT = THREE.RepeatWrapping;
  weaveTex.colorSpace = THREE.SRGBColorSpace;
  weaveTex.anisotropy = 8;
  return weaveTex;
}
/** Repeat the weave every few inches, whatever the size of the face. */
function wovenBox(s: [number, number, number]) {
  const g = new THREE.BoxGeometry(...s), uv = g.attributes.uv, EVERY = 5;
  const face = [[s[2], s[1]], [s[2], s[1]], [s[0], s[2]], [s[0], s[2]], [s[0], s[1]], [s[0], s[1]]];
  for (let i = 0; i < uv.count; i++) { const [a, b] = face[Math.floor(i / 4)]; uv.setXY(i, (uv.getX(i) * a) / EVERY, (uv.getY(i) * b) / EVERY); }
  return g;
}

function geometryOf(p: Part): THREE.BufferGeometry {
  if (p.k === "box" && p.m === "soft") return new RoundedBoxGeometry(...p.s, 3, Math.min(1.4, Math.min(...p.s) * 0.35));
  if (p.k === "box" && p.m === "wicker") return wovenBox(p.s);
  if (p.k !== "sweep") return p.k === "box" ? new THREE.BoxGeometry(...p.s) : new THREE.CylinderGeometry(0.5, 0.5, 1, 28).scale(...p.s);
  const s = new THREE.Shape(p.pts.map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(s, { depth: p.to - p.from, bevelEnabled: false }).translate(0, 0, p.from);
  // the outline is drawn in (z, y) for a sweep along x
  return p.axis === "z" ? g : g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
}

const plainBox = (w: number, d: number, h: number, c: string): Part => ({ k: "box", p: [0, h / 2, 0], s: [w, h, d], c });

/** A piece of furniture, a shed or a door, built from its parts. */
export function ItemMesh({ st, floor, selected, selColor, onClick, onDown }: { onDown?: (e: ThreeEvent<PointerEvent>) => void; st: Structure; floor: number; selected: boolean; selColor: string; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const item = itemOf(st), f = itemFrame(st), color = st.color ?? item?.color ?? "#8a8a88";
  const parts = useMemo(() => (item?.build(f.w, f.d, st.heightIn, color, st.open) ?? [plainBox(f.w, f.d, st.heightIn, color)]).map((p) => ({ p, geo: geometryOf(p) })), [item, f.w, f.d, st.heightIn, color, st.open]);
  useEffect(() => () => parts.forEach((x) => x.geo.dispose()), [parts]);
  const r = Math.hypot(f.w, f.d) / 2 + 3;
  return (
    <group position={[f.c.x * FT, (floor + (st.baseIn ?? 0)) * FT, f.c.y * FT]} rotation={[0, (-f.deg * Math.PI) / 180, 0]} scale={FT} onClick={onClick} onPointerDown={onDown}
      onPointerOver={onDown && ((e) => { e.stopPropagation(); document.body.style.cursor = "grab"; })} onPointerOut={onDown && (() => { document.body.style.cursor = ""; })}>
      {parts.map(({ p, geo }, i) => (
        <mesh key={i} geometry={geo} position={p.k === "sweep" ? [0, 0, 0] : p.p} rotation={p.k === "sweep" ? [0, 0, 0] : (p.r ?? [0, 0, 0])} castShadow={!item?.flat} receiveShadow>
          {p.k !== "sweep" && p.m === "glass"
            ? <meshStandardMaterial color={p.c} roughness={0.08} metalness={0.35} />
            : p.k !== "sweep" && p.m === "wicker"
            ? <meshStandardMaterial color={p.c} map={weave()} emissive={p.c} emissiveMap={weave()} emissiveIntensity={0.16} roughness={0.75} />
            : <meshStandardMaterial color={p.c} emissive={p.c} emissiveIntensity={0.16} roughness={0.82} side={p.k === "sweep" ? THREE.DoubleSide : THREE.FrontSide} />}
        </mesh>
      ))}
      {selected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 1 - (st.baseIn ?? 0), 0]}>
          <ringGeometry args={[r, r + 2.5, 48]} />
          <meshBasicMaterial color={selColor} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
