import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { ThreeEvent } from "@react-three/fiber";
import type { Structure } from "../types";
import { itemFrame, itemOf } from "../items";
import type { Part } from "../data/items";

const FT = 1 / 12;

function geometryOf(p: Part): THREE.BufferGeometry {
  if (p.k !== "sweep") return p.k === "box" ? new THREE.BoxGeometry(...p.s) : new THREE.CylinderGeometry(0.5, 0.5, 1, 28).scale(...p.s);
  const s = new THREE.Shape(p.pts.map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(s, { depth: p.to - p.from, bevelEnabled: false }).translate(0, 0, p.from);
  // the outline is drawn in (z, y) for a sweep along x
  return p.axis === "z" ? g : g.applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
}

/** A piece of furniture, a shed or a door, built from its parts. */
export function ItemMesh({ st, floor, selected, selColor, onClick }: { st: Structure; floor: number; selected: boolean; selColor: string; onClick: (e: ThreeEvent<MouseEvent>) => void }) {
  const item = itemOf(st)!, f = itemFrame(st), color = st.color ?? item.color;
  const parts = useMemo(() => item.build(f.w, f.d, st.heightIn, color).map((p) => ({ p, geo: geometryOf(p) })), [item, f.w, f.d, st.heightIn, color]);
  useEffect(() => () => parts.forEach((x) => x.geo.dispose()), [parts]);
  const r = Math.hypot(f.w, f.d) / 2 + 3;
  return (
    <group position={[f.c.x * FT, (floor + (st.baseIn ?? 0)) * FT, f.c.y * FT]} rotation={[0, (-f.deg * Math.PI) / 180, 0]} scale={FT} onClick={onClick}>
      {parts.map(({ p, geo }, i) => (
        <mesh key={i} geometry={geo} position={p.k === "sweep" ? [0, 0, 0] : p.p} rotation={p.k === "sweep" ? [0, 0, 0] : (p.r ?? [0, 0, 0])} castShadow={!item.flat} receiveShadow>
          {p.k !== "sweep" && p.m === "glass"
            ? <meshStandardMaterial color={p.c} roughness={0.08} metalness={0.35} />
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
