// Every plant side by side in one phase: a quick way to check how plants look in 3D.
// Open with ?gallery in the address.
import { useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Sky } from "@react-three/drei";
import * as THREE from "three";
import seed from "../data/garden-2026.json";
import { CATALOG } from "../data/catalog";
import type { Garden, Phase, PlantType } from "../types";
import { buildPlant } from "../plants3d";
import { PHASE_LABEL } from "../calendar";
import { windShader, WindClock } from "./View3D";

const PHASES: Phase[] = ["planted", "young", "growing", "bloom", "fading", "dormant"];

function Specimen({ pt, phase, winter, x, z }: { pt: PlantType; phase: Phase; winter: boolean; x: number; z: number }) {
  const geo = useMemo(() => buildPlant(pt, { phase, seed: pt.id, count: 3, month: winter ? 12 : 7 }), [pt, phase, winter]);
  const wind = useMemo(() => windShader(pt.heightIn / 12), [pt]);
  return (
    <group position={[x, 0, z]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]} receiveShadow>
        <circleGeometry args={[Math.max(1, pt.spreadIn / 20), 24]} />
        <meshStandardMaterial color="#4a3826" roughness={1} />
      </mesh>
      {geo && (
        <mesh geometry={geo} castShadow receiveShadow>
          <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.72} {...wind} />
        </mesh>
      )}
    </group>
  );
}

export default function PlantGallery() {
  const only = (new URLSearchParams(location.search).get("gallery") ?? "").split(",").filter(Boolean);
  // ?gallery=catalog:Shrubs shows one group of the zone 7a catalog
  const all = [...(seed as unknown as Garden).plants, ...CATALOG.map((c) => c.pt)];
  const group = only[0]?.startsWith("catalog:") ? decodeURIComponent(only[0].slice(8)) : "";
  const plants = group ? CATALOG.filter((c) => c.group === group).map((c) => c.pt)
    : only.length ? all.filter((p) => only.includes(p.id)) : (seed as unknown as Garden).plants;
  const [phase, setPhase] = useState<Phase>("bloom");
  const [winter, setWinter] = useState(false);
  const cols = Math.min(8, plants.length);
  const GAP = only.length ? Math.max(2, (Math.max(...plants.map((p) => p.spreadIn)) / 12) * 1.4) : 6; // ft between plants
  const tall = Math.max(...plants.map((p) => p.heightIn)) / 12;
  const rows = Math.ceil(plants.length / cols);
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      <Canvas shadows camera={{ position: only.length ? [cols * GAP * 0.5, tall * 0.8 + 1, -Math.max(2.5, cols * GAP * 1.05, tall * 1.3)] : [cols * GAP * 0.5, 14, -14], fov: 45 }}>
        <WindClock />
        <Sky sunPosition={[60, 40, 30]} />
        <hemisphereLight args={["#dfefff", "#5a6b3a", 0.8]} />
        <directionalLight position={[40, 60, 30]} intensity={2.4} castShadow shadow-mapSize={[2048, 2048]}
          shadow-camera-left={-60} shadow-camera-right={60} shadow-camera-top={60} shadow-camera-bottom={-60} />
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cols * GAP / 2, 0, rows * GAP / 2]} receiveShadow>
          <planeGeometry args={[cols * GAP + 20, rows * GAP + 20]} />
          <meshStandardMaterial color="#6f9a45" roughness={1} />
        </mesh>
        {plants.map((pt, i) => (
          <Specimen key={pt.id} pt={pt} phase={phase} winter={winter} x={(cols - 1 - (i % cols)) * GAP + GAP / 2} z={Math.floor(i / cols) * GAP + GAP / 2} />
        ))}
        <OrbitControls target={[cols * GAP / 2, only.length ? tall * 0.45 : 1, only.length ? GAP / 2 : rows * GAP / 2]} makeDefault zoomToCursor />
      </Canvas>
      <div style={{ position: "absolute", top: 8, left: 8, background: "#fffd", padding: 8, borderRadius: 8, font: "13px system-ui" }}>
        <b>Plant gallery</b>{" "}
        <select value={phase} onChange={(e) => setPhase(e.target.value as Phase)}>
          {PHASES.map((p) => <option key={p} value={p}>{PHASE_LABEL[p]}</option>)}
        </select>{" "}
        <label><input type="checkbox" checked={winter} onChange={(e) => setWinter(e.target.checked)} /> winter</label>
        <div style={{ maxWidth: 520, marginTop: 4, color: "#555" }}>
          Left to right, front row first: {plants.map((p) => p.name).join(" · ")}
        </div>
      </div>
    </div>
  );
}
