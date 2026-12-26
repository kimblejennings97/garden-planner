import { useEffect, useRef, useState, type PointerEvent as RPE, type RefObject } from "react";
import type { Area, Garden, PathNode, Pt, Selection, Structure, Walkway, WaterLine } from "../types";
import type { GardenStore } from "../store";
import {
  add, bez, centroid, dist, insertCurvePoint, insertNode, isSmooth, len, lerp, mul, nearestOnPath, nodesToD, norm, round1,
  segments, snapPt, sub,
} from "../geometry";
import {
  areaAt, areaMetrics, clone, ensurePlant, isActive, plantMap, season, selNodes, setSelNodes, stones, transformSel, uid,
  type Warning, clusterSpacing, clusterSpots, footprintIn, plantCount, groupOf } from "../model";
import { fmtLen } from "../format";
import { sidePoints, sidesOf } from "../shapes";
import { isLoose, isShed, itemFrame, itemOf, snapMove } from "../items";
import { heatColor, towardSun, type AreaSun, type Shade, type SunPos } from "../sun";
import { PHASE_SCALE, isGhost, phaseColor, phaseOf } from "../calendar";

export interface View { tx: number; ty: number; s: number } // screen = world * s + t

type Drag =
  /** `pick`: what to select if the pointer comes up without moving (a click on something not yet selected). */
  | { type: "pan"; sx: number; sy: number; tx: number; ty: number; moved: boolean; pick?: Selection }
  /** `tap`: what a click (no drag) selects instead: a plant sitting in the selected pot. */
  | { type: "move"; tap?: Selection; sel: Selection; start: Pt; base: Garden; moved: boolean; sx: number; sy: number }
  | { type: "node"; sel: Selection; index: number; part: "p" | "in" | "out"; insert?: boolean; start: Pt; base: Garden; moved: boolean; sx: number; sy: number }
  | { type: "pinch"; d0: number; mid0: Pt; view: View };

interface Props {
  store: GardenStore;
  year: number;
  sel: Selection | null;
  /** `zoom: false`: select without flying the view to it. */
  setSel: (s: Selection | null, opts?: { zoom?: boolean }) => void;
  snap: number; // 0 = off
  warnings: Warning[];
  view: View;
  setView: (v: View) => void;
  svgRef: RefObject<SVGSVGElement | null>;
  shades: Shade[];
  sunPos: SunPos | null; // null = sun overlay off
  areaSun: Map<string, AreaSun> | null;
  month: number; // 1–12: plants are drawn in their phase for this month
}

const AREA_FILL: Record<Area["kind"], string> = {
  raised: "#b88a5a", in_ground: "#a47851", container: "#a07a55", stock_tank: "#9aa7b0", pots: "#c9825a", pot: "#5a3e2b",
};
const EDGE_STROKE: Record<string, string> = {
  wood: "#7a5230", concrete: "#9e9e9e", brick: "#a5452f", stone: "#7d7d73", metal: "#607d8b", none: "#6b4a2f",
};
const STRUCT_FILL: Record<Structure["kind"], string> = {
  house: "#efe5d2", garage: "#e4d9c4", driveway: "#d6d4cf", patio: "#d3c6b3", porch: "#c4876a", ac_unit: "#b0bec5",
  rain_barrel: "#4f7392", trellis_arch: "none", birdbath: "#b3d4ea", step: "#c9c6bd", spigot: "#0277bd", slab: "#cfccc3", ramp: "#bfbbb0", other: "#bdbdbd",
};
const WALK_FILL: Record<Walkway["kind"], string> = {
  concrete: "#dcd9d2", mat: "#4e4e4e", pavers: "#c49a7a", mulch: "#8d6e63", stepping_stones: "rgba(255,255,255,0.18)",
};
const SEL = "#1e88e5";
const WATER_STYLE: Record<WaterLine["kind"], { color: string; w: number; dash?: number[] }> = {
  hose: { color: "#00838f", w: 3 },
  soaker: { color: "#26a69a", w: 3, dash: [6, 3] },
  drip: { color: "#4dd0e1", w: 2, dash: [2, 3] },
  pipe: { color: "#37474f", w: 3.5 },
};

export function Canvas({ store, year, sel, setSel, snap, warnings, view, setView, svgRef, shades, sunPos, areaSun, month }: Props) {
  const g = store.garden;
  const drag = useRef<Drag | null>(null);
  const pointers = useRef(new Map<number, Pt>());
  const viewRef = useRef(view);
  viewRef.current = view;
  const s = view.s;
  const px = 1 / s; // world units per screen pixel

  const toWorld = (cx: number, cy: number): Pt => {
    const r = svgRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (cx - r.left - v.tx) / v.s, y: (cy - r.top - v.ty) / v.s };
  };

  // wheel zoom (non-passive so we can preventDefault)
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const v = viewRef.current;
      // two-finger scroll on a touchpad pans (small, fractional or sideways deltas); a mouse wheel
      // (whole notches) and touchpad pinch (ctrlKey) zoom. Shift + wheel pans sideways.
      const touchpad = !e.ctrlKey && e.deltaMode === 0 && (e.deltaX !== 0 || !Number.isInteger(e.deltaY) || Math.abs(e.deltaY) < 40);
      if (touchpad || e.shiftKey) {
        const dx = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX, dy = e.shiftKey && !e.deltaX ? 0 : e.deltaY;
        setView({ s: v.s, tx: v.tx - dx, ty: v.ty - dy });
        return;
      }
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      const ns = Math.min(20, Math.max(0.05, v.s * k));
      const wx = (mx - v.tx) / v.s, wy = (my - v.ty) / v.s;
      setView({ s: ns, tx: mx - wx * ns, ty: my - wy * ns });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [svgRef, setView]);

  // hold Space to pan by dragging anywhere (like most drawing apps)
  const space = useRef(false);
  const [grab, setGrab] = useState(false);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT"; };
    const visible = () => (svgRef.current?.getBoundingClientRect().width ?? 0) > 0 && getComputedStyle(svgRef.current!.parentElement!).visibility !== "hidden";
    const down = (e: KeyboardEvent) => {
      if (typing(e) || !visible()) return;
      if (e.code === "Space") { e.preventDefault(); if (!space.current) { space.current = true; setGrab(true); } return; }
      const step = e.shiftKey ? 240 : 80;
      const d = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }[e.key];
      if (d && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        const v = viewRef.current;
        setView({ s: v.s, tx: v.tx + d[0], ty: v.ty + d[1] });
      }
    };
    const up = (e: KeyboardEvent) => { if (e.code === "Space") { space.current = false; setGrab(false); } };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [svgRef, setView]);

  // ---------- pointer handling ----------
  const startPan = (e: RPE, pick?: Selection) => {
    const v = viewRef.current;
    drag.current = { type: "pan", sx: e.clientX, sy: e.clientY, tx: v.tx, ty: v.ty, moved: false, pick };
  };
  const onDownCapture = (e: RPE) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    svgRef.current?.setPointerCapture(e.pointerId);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { type: "pinch", d0: dist(a, b), mid0: mul(add(a, b), 0.5), view: viewRef.current };
      return;
    }
    // middle or right button, or Space held: pan from anywhere, even on top of a bed
    if (e.button === 1 || e.button === 2 || space.current) {
      e.stopPropagation();
      e.preventDefault();
      startPan(e);
    }
  };
  const multi = () => pointers.current.size > 1;

  const isSelected = (t: Selection) => !!sel && sel.kind === t.kind && sel.id === t.id;
  const startMove = (e: RPE, target: Selection, tap?: Selection) => {
    e.stopPropagation();
    if (multi()) return;
    // big things (beds, the house, fences, trees...) only move once they're selected: dragging one
    // that isn't selected pans the view, and a click selects it. Plants can be dragged straight away.
    if (!isSelected(target) && target.kind !== "placement" && !(target.kind === "structure" && isLoose(g.structures.find((x) => x.id === target.id)))) { startPan(e, target); return; }
    if (!isSelected(target)) setSel(target, { zoom: false });
    drag.current = { type: "move", tap, sel: target, start: toWorld(e.clientX, e.clientY), base: store.ref.current, moved: false, sx: e.clientX, sy: e.clientY };
  };
  const startNode = (e: RPE, index: number, part: "p" | "in" | "out") => {
    e.stopPropagation();
    if (multi() || !sel) return;
    setSel({ ...sel, node: index, side: undefined }, { zoom: false });
    drag.current = { type: "node", sel: { ...sel, node: index }, index, part, start: toWorld(e.clientX, e.clientY), base: store.ref.current, moved: false, sx: e.clientX, sy: e.clientY };
  };
  /** Press a "+" on an edge: drag to pull out a curve there, or just click to add the point. */
  const added = useRef({ t: -1e9, x: 0, y: 0 });
  const startInsert = (e: RPE, seg: number) => {
    e.stopPropagation();
    if (multi() || !sel) return;
    const base = clone(store.ref.current);
    const info = selNodes(base, sel);
    if (!info) return;
    setSelNodes(base, sel, (info.curves ? insertCurvePoint : insertNode)(info.nodes, info.closed, seg, 0.5));
    drag.current = { type: "node", sel: { ...sel, node: seg + 1, side: undefined }, index: seg + 1, part: "p", insert: true, start: toWorld(e.clientX, e.clientY), base, moved: false, sx: e.clientX, sy: e.clientY };
  };
  const onBgDown = (e: RPE) => {
    if (multi()) return;
    startPan(e);
  };

  const onMove = (e: RPE) => {
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (!d) return;
    if (d.type === "pinch") {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const r = svgRef.current!.getBoundingClientRect();
      const mid = mul(add(pts[0], pts[1]), 0.5);
      const ns = Math.min(20, Math.max(0.05, d.view.s * (dist(pts[0], pts[1]) / d.d0)));
      const w0 = { x: (d.mid0.x - r.left - d.view.tx) / d.view.s, y: (d.mid0.y - r.top - d.view.ty) / d.view.s };
      setView({ s: ns, tx: mid.x - r.left - w0.x * ns, ty: mid.y - r.top - w0.y * ns });
      return;
    }
    if (d.type === "pan") {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 3) d.moved = true;
      setView({ s: viewRef.current.s, tx: d.tx + e.clientX - d.sx, ty: d.ty + e.clientY - d.sy });
      return;
    }
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;
      d.moved = true;
      store.checkpoint();
      if (d.type === "node" && d.insert) setSel(d.sel, { zoom: false });
    }
    const w = toWorld(e.clientX, e.clientY);
    const next = clone(d.base);
    if (d.type === "move") {
      let delta = sub(w, d.start);
      const loose = d.sel.kind === "structure" && isLoose(d.base.structures.find((x) => x.id === d.sel.id));
      if (snap) delta = loose ? snapMove(d.base, d.sel.id, delta) : snapPt(delta, snap); // furniture lines up with its neighbours
      transformSel(next, d.sel, year, (p) => add(p, delta));
    } else {
      const info = selNodes(next, d.sel);
      if (!info) return;
      const nodes = info.nodes.map((n) => ({ ...n }));
      const n = nodes[d.index];
      if (d.part === "p") {
        let np = add(n.p, sub(w, d.start));
        if (snap) np = snapPt(np, snap);
        const delta = sub(np, n.p);
        nodes[d.index] = n.auto ? { p: round1(np), auto: true } : { p: round1(np), ...(n.in ? { in: round1(add(n.in, delta)) } : {}), ...(n.out ? { out: round1(add(n.out, delta)) } : {}) };
      } else {
        const h = round1(w);
        const other = d.part === "in" ? "out" : "in";
        const upd: PathNode = { ...n, auto: undefined, [d.part]: h }; // shaped by hand from now on
        const o = n[other];
        if (o && !e.altKey) {
          const dir = norm(sub(n.p, h));
          if (len(dir) > 0) upd[other] = round1(add(n.p, mul(dir, dist(n.p, o))));
        }
        nodes[d.index] = upd;
      }
      setSelNodes(next, d.sel, nodes);
    }
    store.setLive(next);
  };

  const onUp = (e: RPE) => {
    pointers.current.delete(e.pointerId);
    const d = drag.current;
    if (d?.type === "pan" && !d.moved && e.button === 0) setSel(d.pick ?? null);
    // a plant that was clicked (not dragged): now fly to it
    if (d?.type === "move" && !d.moved && (d.tap || d.sel.kind === "placement" || (d.sel.kind === "structure" && isLoose(store.ref.current.structures.find((x) => x.id === d.sel.id))))) setSel(d.tap ?? d.sel);
    if (d?.type === "node" && d.insert) {
      added.current = { t: performance.now(), x: e.clientX, y: e.clientY };
      if (!d.moved) {
        const ins = selNodes(d.base, d.sel);
        if (ins) store.commit((gg) => setSelNodes(gg, d.sel, ins.nodes));
        setSel(d.sel, { zoom: false });
      }
    }
    if (d?.type === "pinch") { drag.current = null; return; }
    if (pointers.current.size === 0) drag.current = null;
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const plantTypeId = e.dataTransfer.getData("text/plant");
    if (!plantTypeId) return;
    const at = round1(toWorld(e.clientX, e.clientY));
    const id = uid("p");
    store.commit((gg) => {
      if (!ensurePlant(gg, plantTypeId)) return;
      const sn = season(gg, year) ?? (gg.seasons.push({ year, placements: [] }), season(gg, year)!);
      sn.placements.push({ id, plantTypeId, at, areaId: areaAt(gg, year, at)?.id ?? "" });
    });
    setSel({ kind: "placement", id }, { zoom: false });
  };

  // Double-click a point: corner <-> curve. Double-click the selected outline: add a point there.
  // Handled here by position, because the svg captures the pointer and so receives every click itself.
  const onDbl = (e: React.MouseEvent) => {
    const a = added.current;
    if (!sel || isPot || (performance.now() - a.t < 700 && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 12)) return; // a fast double-click on a "+"
    const info = selNodes(g, sel);
    if (!info) return;
    const w = toWorld(e.clientX, e.clientY);
    const i = info.nodes.findIndex((n) => dist(n.p, w) < 11 * px);
    if (i >= 0) {
      if (!info.curves) return;
      store.commit((gg) => setSelNodes(gg, sel, info.nodes.map((n, k) => (k !== i ? n : isSmooth(n) ? { p: n.p } : { p: n.p, auto: true }))));
      return;
    }
    const near = nearestOnPath(info.nodes, info.closed, w);
    if (near.d > 12 * px) return;
    store.commit((gg) => setSelNodes(gg, sel, (info.curves ? insertCurvePoint : insertNode)(info.nodes, info.closed, near.seg, near.t)));
    setSel({ ...sel, node: near.seg + 1, side: undefined }, { zoom: false });
  };

  // ---------- render helpers ----------
  const isSel = (kind: Selection["kind"], id: string) => sel?.kind === kind && sel.id === id;
  const plants = plantMap(g);
  const placements = season(g, year)?.placements ?? [];
  const warnBy = new Map<string, Warning>();
  for (const w of warnings) {
    for (const id of [w.placementId, w.kind === "overlap" ? w.otherId : undefined]) {
      if (!id) continue;
      const prev = warnBy.get(id);
      if (!prev || (w.severe && !prev.severe) || (w.kind !== "overlap" && prev.kind === "overlap")) warnBy.set(id, w);
    }
  }
  const font = (pxSize: number) => pxSize * px;
  const label = (p: Pt, text: string, size = 12, color = "#3b3b3b", weight = 500) => (
    <text x={p.x} y={p.y} fontSize={font(size)} fill={color} fontWeight={weight} textAnchor="middle" dominantBaseline="middle"
      style={{ pointerEvents: "none", userSelect: "none" }} paintOrder="stroke" stroke="rgba(255,255,255,0.7)" strokeWidth={font(3)}>
      {text}
    </text>
  );

  const W = g.lot.width, H = g.lot.depth;
  const gridMinor = 12 * s >= 6;
  const gridLines: string[] = [];
  for (let x = 0; x <= W; x += 12) if (gridMinor || x % 120 === 0) gridLines.push(`M${x},0V${H}`);
  for (let y = 0; y <= H; y += 12) if (gridMinor || y % 120 === 0) gridLines.push(`M0,${y}H${W}`);
  const major: string[] = [];
  for (let x = 0; x <= W; x += 120) major.push(`M${x},0V${H}`);
  for (let y = 0; y <= H; y += 120) major.push(`M0,${y}H${W}`);

  const structures = g.structures.filter((x) => x.kind !== "trellis_arch" && !x.item);
  const items = g.structures.filter((x) => x.item);
  const trellises = g.structures.filter((x) => x.kind === "trellis_arch");
  const polyD = (pts: Pt[]) => "M" + pts.map((p) => `${p.x},${p.y}`).join("L") + "Z";

  const renderStructure = (st: Structure) => {
    const c = centroid(st.outline);
    const big = st.kind === "house" || st.kind === "garage" || st.kind === "driveway" || st.kind === "patio" || st.kind === "porch";
    const selected = isSel("structure", st.id);
    return (
      <g key={st.id} onPointerDown={(e) => startMove(e, { kind: "structure", id: st.id })} style={{ cursor: "move" }}>
        <path d={polyD(st.outline)} fill={STRUCT_FILL[st.kind]} stroke={selected ? SEL : st.kind === "trellis_arch" ? "#6d4c41" : "#8a7d6a"}
          strokeWidth={(selected ? 2.5 : st.kind === "trellis_arch" ? 2 : 1.2) * px}
          strokeDasharray={st.kind === "trellis_arch" || st.estimated ? `${6 * px} ${4 * px}` : undefined}
          style={st.kind === "trellis_arch" ? { pointerEvents: "stroke" } : undefined} />
        {st.kind === "ramp" && (() => { // arrow pointing downhill
          const a = lerp(st.outline[0], st.outline[1], 0.5), d = mul(norm(sub(c, a)), dist(a, c)), n = { x: -d.y * 0.3, y: d.x * 0.3 };
          const from = add(a, mul(d, 0.35)), tip = add(a, mul(d, 1.6)), b = add(a, mul(d, 1.2));
          return <path d={`M${from.x},${from.y}L${tip.x},${tip.y}M${b.x + n.x},${b.y + n.y}L${tip.x},${tip.y}L${b.x - n.x},${b.y - n.y}`} fill="none" stroke="#6b6558" strokeWidth={1.4 * px} style={{ pointerEvents: "none" }} />;
        })()}
        {st.label && (big || s > 0.9) && label(st.kind === "trellis_arch" ? { x: c.x, y: st.outline[0].y - 8 * px } : c, st.label, big ? 13 : 10, "#5d5346")}
      </g>
    );
  };

  const renderItem = (st: Structure) => {
    const { c } = itemFrame(st), item = itemOf(st), selected = sel?.kind === "structure" && groupOf(g, sel.id).some((x) => x.id === st.id), [, , r, l] = st.outline;
    const door = item?.id === "sliding_door", k = isShed(st) ? 0.25 : 0; // the front: a bold line, just the doors on a shed
    const f1 = lerp(l, r, k), f2 = lerp(l, r, 1 - k), wide = dist(l, r) * s;
    return (
      <g key={st.id} onPointerDown={(e) => startMove(e, { kind: "structure", id: st.id })} style={{ cursor: "move" }}>
        <path d={polyD(st.outline)} fill={st.color ?? "#bdbdbd"} fillOpacity={item?.flat ? 0.45 : 0.85} stroke={selected ? SEL : "#4a4238"} strokeWidth={(selected ? 2.5 : 1) * px} strokeLinejoin="round" />
        {!item?.flat && !door && <line x1={f1.x} y1={f1.y} x2={f2.x} y2={f2.y} stroke={selected ? SEL : "#4a4238"} strokeWidth={3 * px} />}
        {st.label && !door && wide > 34 && label(c, st.label, 10, "#3a332b")}
      </g>
    );
  };

  const renderWalk = (w: Walkway) => {
    const d = nodesToD(w.centerline, false);
    const selected = isSel("path", w.id);
    return (
      <g key={w.id} onPointerDown={(e) => startMove(e, { kind: "path", id: w.id })} style={{ cursor: "move" }}>
        <path d={d} fill="none" stroke={WALK_FILL[w.kind]} strokeWidth={w.widthIn} strokeLinecap="butt" />
        {stones(w).map((st, i) => {
          const z = w.stoneSizeIn || 16;
          return <rect key={i} x={-z / 2} y={-z / 2} width={z} height={z} rx={z * 0.3} fill="#a8a69e" stroke="#76746c" strokeWidth={px}
            transform={`translate(${st.p.x},${st.p.y}) rotate(${st.angle})`} />;
        })}
        <path d={d} fill="none" stroke="transparent" strokeWidth={Math.max(w.widthIn, 12 * px)} />
        {selected && <path d={d} fill="none" stroke={SEL} strokeWidth={1.5 * px} strokeDasharray={`${5 * px} ${4 * px}`} style={{ pointerEvents: "none" }} />}
      </g>
    );
  };

  const renderArea = (a: Area) => {
    const selected = isSel("area", a.id);
    if (a.kind === "pot") { // rim in the pot's colour around the soil
      const d = nodesToD(a.shape, true);
      return (
        <g key={a.id} onPointerDown={(e) => startMove(e, { kind: "area", id: a.id })} style={{ cursor: "move" }}>
          <path d={d} fill="#4a3424" stroke={a.pot?.color ?? "#b5653f"} strokeWidth={Math.max(2, (a.pot?.sizeIn ?? 16) * 0.12)} />
          <path d={d} fill="none" stroke={selected ? SEL : "rgba(0,0,0,0.45)"} strokeWidth={(selected ? 2.5 : 1) * px}
            strokeDasharray={a.estimated && !selected ? `${4 * px} ${3 * px}` : undefined} transform="" />
        </g>
      );
    }
    return (
      <g key={a.id} onPointerDown={(e) => startMove(e, { kind: "area", id: a.id })} style={{ cursor: "move" }}>
        <path d={nodesToD(a.shape, true)} fill={areaSun?.get(a.id) ? heatColor(areaSun.get(a.id)!.avg) : a.surface === "mulch" ? "#8a5a3c" : AREA_FILL[a.kind]} fillOpacity={areaSun ? 0.8 : 0.55}
          stroke={selected ? SEL : EDGE_STROKE[a.edging ?? "none"]} strokeWidth={(selected ? 2.5 : a.edging && a.edging !== "none" ? 2.5 : 1.3) * px}
          strokeDasharray={a.estimated && !selected ? `${6 * px} ${4 * px}` : undefined} />
      </g>
    );
  };
  const renderAreaLabel = (a: Area) => {
    const m = areaMetrics(a);
    const big = Math.max(m.w, m.h) * s;
    if (big < 18) return null;
    const c = m.center;
    return (
      <g key={"l" + a.id}>
        {label(c, a.code, 13, "#3e2a14", 700)}
        {big > 140 && s > 0.6 && !areaSun && label({ x: c.x, y: c.y + 14 * px }, a.name, 10, "#4e3b26")}
        {areaSun?.get(a.id) && label({ x: c.x, y: c.y + 14 * px }, `${areaSun.get(a.id)!.avg.toFixed(1)} h`, 11, "#1a1a1a", 700)}
      </g>
    );
  };

  // ---------- scale bar ----------
  const rect = svgRef.current?.getBoundingClientRect();
  const vh = rect?.height ?? 600, vw = rect?.width ?? 800;
  const barFt = [1, 2, 5, 10, 20, 50, 100].find((f) => f * 12 * s >= 70) ?? 100;
  const barPx = barFt * 12 * s;

  const selInfo = sel ? selNodes(g, sel) : null;
  const selSide = selInfo && sel?.kind === "area" && sel.side != null ? sidesOf(selInfo.nodes).find((x) => x.from === sel.side) : undefined;
  const isPot = sel?.kind === "area" && g.areas.find((a) => a.id === sel.id)?.kind === "pot" || (sel?.kind === "structure" && !!g.structures.find((x) => x.id === sel.id)?.item); // pots and furniture are shaped by their own fields

  return (
    <svg
      ref={svgRef}
      className={"canvas" + (grab ? " grab" : "")}
      onContextMenu={(e) => e.preventDefault()}
      xmlns="http://www.w3.org/2000/svg"
      onPointerDownCapture={onDownCapture}
      onPointerDown={onBgDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onDoubleClick={onDbl}
      onPointerCancel={onUp}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
    >
      <rect x={0} y={0} width="100%" height="100%" fill="#eef2e6" />
      <g transform={`translate(${view.tx},${view.ty}) scale(${s})`}>
        {/* street */}
        <rect x={W} y={-72} width={150} height={H + 144} fill="#9e9e9e" />
        <line x1={W} y1={-72} x2={W} y2={H + 72} stroke="#e0e0e0" strokeWidth={4} />
        {s > 0.2 && <text x={W + 75} y={H / 2} fontSize={font(14)} fill="#f5f5f5" textAnchor="middle" transform={`rotate(90 ${W + 75} ${H / 2})`} style={{ pointerEvents: "none" }}>STREET</text>}
        {/* lot */}
        <rect x={0} y={0} width={W} height={H} fill="#cfe2b2" stroke="#7f9b62" strokeWidth={1.5 * px} />
        <path d={gridLines.join("")} stroke="#9fb886" strokeOpacity={0.35} strokeWidth={0.7 * px} style={{ pointerEvents: "none" }} />
        <path d={major.join("")} stroke="#86a46a" strokeOpacity={0.5} strokeWidth={1 * px} style={{ pointerEvents: "none" }} />

        {/* raised parts of the yard */}
        {(g.lot.grades ?? []).map((gr) => {
          const xs = gr.outline.map((p) => p.x), ys = gr.outline.map((p) => p.y);
          return (
            <g key={gr.id} style={{ pointerEvents: "none" }}>
              <polygon points={gr.outline.map((p) => `${p.x},${p.y}`).join(" ")} fill="#b9d394" fillOpacity={0.45} stroke="#7f9b62" strokeWidth={px} strokeDasharray={`${6 * px} ${4 * px}`} />
              {s > 0.25 && label({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: Math.max(...ys) - 14 * px }, `↑ ${fmtLen(gr.heightIn)} higher`, 10, "#4e6b34", 600)}
            </g>
          );
        })}
        {/* bare dirt under trees */}
        {g.trees.filter((t) => t.bareRadiusIn).map((t) => (
          <circle key={"bare" + t.id} cx={t.trunk.x} cy={t.trunk.y} r={t.bareRadiusIn} fill="#a98c6a" fillOpacity={0.55} style={{ pointerEvents: "none" }} />
        ))}
        {structures.map(renderStructure)}
        {g.paths.filter((w) => isActive(w, year)).map(renderWalk)}
        {g.areas.filter((a) => isActive(a, year)).map(renderArea)}
        {trellises.map(renderStructure)}
        {items.map(renderItem)}

        {/* plants */}
        {placements.map((p) => {
          const pt = plants.get(p.plantTypeId);
          if (!pt) return null;
          const full = pt.spreadIn / 2;
          const n = plantCount(p, pt);
          const spots = n > 1 ? clusterSpots(Math.min(n, 60), clusterSpacing(pt), p.id) : null;
          const foot = footprintIn(p, pt);
          const ph = phaseOf(p, pt, month);
          const ghost = isGhost(ph);
          // keep the full spread visible as a faint ring so spacing still reads; the plant itself is drawn at its size this month
          const r = ghost ? full : Math.max(full * PHASE_SCALE[ph], 3);
          const w = warnBy.get(p.id);
          const selected = isSel("placement", p.id);
          return (
            <g key={p.id} onPointerDown={(e) => {
              const plant: Selection = { kind: "placement", id: p.id };
              // with its pot selected, dragging the plant drags the pot (the plant often hides it completely)
              if (isPot && p.areaId === sel?.id) startMove(e, { kind: "area", id: p.areaId }, plant);
              else startMove(e, plant);
            }} style={{ cursor: "grab" }} opacity={ghost ? 0.55 : 1}>
              {spots && <circle cx={p.at.x} cy={p.at.y} r={foot} fill="rgba(255,255,255,0.1)" stroke="rgba(0,0,0,0.3)" strokeWidth={px} strokeDasharray={`${3 * px} ${2 * px}`} />}
              {spots && spots.map((o, i) => (
                <circle key={i} cx={p.at.x + o.x} cy={p.at.y + o.y} r={r} fill={ph === "indoors" ? "#b39ddb" : ghost ? "transparent" : phaseColor(pt.color, ph)} fillOpacity={0.8}
                  stroke="rgba(0,0,0,0.4)" strokeWidth={px} strokeDasharray={ghost ? `${2 * px} ${2 * px}` : undefined} />
              ))}
              {!spots && !ghost && r < full && <circle cx={p.at.x} cy={p.at.y} r={full} fill="rgba(255,255,255,0.08)" stroke="rgba(0,0,0,0.25)" strokeWidth={px} strokeDasharray={`${2 * px} ${2 * px}`} />}
              {!spots && <circle cx={p.at.x} cy={p.at.y} r={r} fill={ph === "indoors" ? "#b39ddb" : ghost ? "transparent" : phaseColor(pt.color, ph)} fillOpacity={0.75}
                stroke={p.official ? "rgba(0,0,0,0.6)" : "rgba(0,0,0,0.45)"} strokeWidth={(p.official ? 1.6 : 1) * px}
                strokeDasharray={ghost ? `${3 * px} ${2 * px}` : undefined} />}
              {!spots && ph === "bloom" && r * s > 7 && [0, 1, 2, 3, 4].map((i) => {
                const a = (i / 5) * Math.PI * 2 + 0.6;
                return <circle key={i} cx={p.at.x + Math.cos(a) * r * 0.6} cy={p.at.y + Math.sin(a) * r * 0.6} r={Math.max(r * 0.16, 1.5 * px)} fill="#fff" fillOpacity={0.55} />;
              })}
              {p.official && <circle cx={p.at.x + full * 0.72} cy={p.at.y + full * 0.72} r={Math.max(3.5 * px, full * 0.14)} fill="#2e7d32" stroke="#fff" strokeWidth={px} />}
              {w && <circle cx={p.at.x} cy={p.at.y} r={(spots ? foot : r) + 3 * px} fill="none" stroke={w.kind === "overlap" ? "#fb8c00" : w.severe ? "#e53935" : "#fdd835"}
                strokeWidth={2.5 * px} strokeDasharray={w.kind === "overlap" ? `${3 * px} ${2 * px}` : undefined} />}
              {selected && <circle cx={p.at.x} cy={p.at.y} r={(spots ? foot : r) + 6 * px} fill="none" stroke={SEL} strokeWidth={2 * px} />}
              {!spots && r * s > 9 && label(p.at, pt.name.slice(0, 2), Math.min(11, r * s * 0.8), "#1b1b1b", 600)}
              {p.count && p.count > 1 && (spots ? foot : r) * s > 6 && label(spots ? { x: p.at.x + foot * 0.75, y: p.at.y - foot * 0.75 } : { x: p.at.x + r * 0.8, y: p.at.y - r * 0.8 }, `×${p.count}`, 10, "#000", 700)}
            </g>
          );
        })}

        {/* shadows (drawn as unions: each group is one flat tone) */}
        {sunPos && (
          <g style={{ pointerEvents: "none" }} data-shadows="1">
            {!sunPos.up && <rect x={-200} y={-200} width={W + 600} height={H + 400} fill="#0d1b3d" opacity={0.45} />}
            {([[0.6, 1.01, 0.34], [0.25, 0.6, 0.15], [0, 0.25, 0.06]] as const).map(([lo, hi, op]) => (
              <g key={lo} opacity={op}>
                {shades.filter((sh) => sh.density >= lo && sh.density < hi).map((sh, i) => (
                  <path key={i} d={polyD(sh.pts)} fill="#101830" />
                ))}
              </g>
            ))}
            {/* roofs are in the sun: redraw tall structures above the shading */}
            {sunPos.up && structures.filter((st) => st.heightIn >= 60).map(renderStructure)}
            {sunPos.up && items.map(renderItem)}
          </g>
        )}

        {/* fences */}
        {g.lot.fences.map((f) => {
          const d = "M" + f.points.map((p) => `${p.x},${p.y}`).join("L");
          const selected = isSel("fence", f.id);
          return (
            <g key={f.id} onPointerDown={(e) => startMove(e, { kind: "fence", id: f.id })} style={{ cursor: "move" }}>
              <path d={d} fill="none" stroke={selected ? SEL : f.kind === "wood" ? "#795548" : "#78909c"} strokeWidth={(f.kind === "wood" ? 4 : 2.5) * px}
                strokeDasharray={f.kind === "chainlink" ? `${4 * px} ${2 * px}` : undefined} />
              {f.gates?.map((gp, i) => <circle key={i} cx={gp.x} cy={gp.y} r={5 * px} fill="#ffb74d" stroke="#795548" strokeWidth={px} />)}
              <path d={d} fill="none" stroke="transparent" strokeWidth={14 * px} />
            </g>
          );
        })}

        {/* water lines */}
        {(g.water ?? []).map((w) => {
          const d = "M" + w.points.map((p) => `${p.x},${p.y}`).join("L");
          const selected = isSel("water", w.id);
          const style = WATER_STYLE[w.kind];
          return (
            <g key={w.id} onPointerDown={(e) => startMove(e, { kind: "water", id: w.id })} style={{ cursor: "move" }}>
              <path d={d} fill="none" stroke={selected ? SEL : style.color} strokeWidth={(selected ? style.w + 1.5 : style.w) * px} strokeLinejoin="round"
                strokeDasharray={style.dash ? style.dash.map((x) => x * px).join(" ") : undefined} />
              <path d={d} fill="none" stroke="transparent" strokeWidth={14 * px} />
            </g>
          );
        })}

        {/* trees: canopy edge + trunk are clickable, canopy fill is not */}
        {g.trees.map((t) => {
          const selected = isSel("tree", t.id);
          return (
            <g key={t.id} onPointerDown={(e) => startMove(e, { kind: "tree", id: t.id })} style={{ cursor: "move" }}>
              <circle cx={t.trunk.x} cy={t.trunk.y} r={t.canopyRadius} fill="#2e7d32" fillOpacity={0.12} stroke={selected ? SEL : "#2e7d32"}
                strokeOpacity={selected ? 1 : 0.55} strokeWidth={(selected ? 2.5 : 1.5) * px}
                strokeDasharray={t.estimated ? `${8 * px} ${5 * px}` : undefined} style={{ pointerEvents: "stroke" }} />
              <circle cx={t.trunk.x} cy={t.trunk.y} r={Math.max(10, 5 * px)} fill="#6d4c41" stroke={selected ? SEL : "#3e2723"} strokeWidth={px} />
              {label({ x: t.trunk.x, y: t.trunk.y + Math.max(10, 5 * px) + 9 * px }, t.name, 11, "#1b5e20", 600)}
            </g>
          );
        })}

        {g.areas.filter((a) => isActive(a, year)).map(renderAreaLabel)}

        {/* node editing overlay */}
        {sel && selInfo && (
          <g data-noexport="1">
            {selSide && <path d={nodesToD(sidePoints(selInfo.nodes, selSide), false)} fill="none" stroke="#f9a825" strokeWidth={5 * px} strokeLinecap="round" style={{ pointerEvents: "none" }} />}
            {!isPot && segments(selInfo.nodes, selInfo.closed).map((s, i) => {
              if (dist(s[0], s[3]) < 40 * px) return null; // no room at this zoom
              const m = bez(s, 0.5), a = 3.2 * px;
              return (
                <g key={"add" + i} style={{ cursor: "copy" }} onPointerDown={(e) => startInsert(e, i)}>
                  <title>{selInfo.curves ? "Drag to bend this edge (adds a curve point)" : "Drag or click to add a point"}</title>
                  <circle cx={m.x} cy={m.y} r={12 * px} fill="transparent" />
                  <circle cx={m.x} cy={m.y} r={6.5 * px} fill="#fff" fillOpacity={0.9} stroke={SEL} strokeWidth={px} strokeDasharray={`${2.5 * px} ${1.5 * px}`} />
                  <path d={`M${m.x - a},${m.y}h${2 * a}M${m.x},${m.y - a}v${2 * a}`} stroke={SEL} strokeWidth={1.5 * px} />
                </g>
              );
            })}
            {!isPot && selInfo.curves && selInfo.nodes.map((n, i) => sel.node === i && (
              <g key={"h" + i}>
                {(["in", "out"] as const).map((part) => {
                  const h = n[part];
                  if (!h) return null;
                  return (
                    <g key={part}>
                      <line x1={n.p.x} y1={n.p.y} x2={h.x} y2={h.y} stroke={SEL} strokeWidth={px} />
                      <circle cx={h.x} cy={h.y} r={5 * px} fill="#fff" stroke={SEL} strokeWidth={1.5 * px} style={{ cursor: "pointer" }}
                        onPointerDown={(e) => startNode(e, i, part)} />
                    </g>
                  );
                })}
              </g>
            ))}
            {!isPot && selInfo.nodes.map((n, i) => {
              const on = sel.node === i;
              const r = 6 * px;
              const common = {
                fill: on ? SEL : "#fff", stroke: SEL, strokeWidth: 1.8 * px, style: { cursor: "pointer" },
                onPointerDown: (e: RPE) => startNode(e, i, "p"),
              };
              return isSmooth(n)
                ? <circle key={"n" + i} cx={n.p.x} cy={n.p.y} r={r} {...common} />
                : <rect key={"n" + i} x={n.p.x - r} y={n.p.y - r} width={2 * r} height={2 * r} {...common} />;
            })}
          </g>
        )}
        {sel?.kind === "tree" && (() => {
          const t = g.trees.find((x) => x.id === sel.id);
          return t ? label({ x: t.trunk.x, y: t.trunk.y - t.canopyRadius - 10 * px }, `canopy ⌀ ${fmtLen(t.canopyRadius * 2)}`, 11, SEL, 600) : null;
        })()}
      </g>

      {/* north arrow */}
      <g transform={`translate(${vw - 36},40)`} style={{ pointerEvents: "none" }}>
        <circle r={20} fill="rgba(255,255,255,0.85)" stroke="#555" />
        <path d="M0,-15 L7,8 L0,3 L-7,8 Z" fill="#c62828" />
        <text y={-24} textAnchor="middle" fontSize={11} fontWeight={700} fill="#333">N</text>
      </g>
      {sunPos && (() => {
        const t = towardSun(sunPos);
        const r = 20 * Math.cos(Math.max(0, sunPos.alt)); // higher sun = closer to the centre
        return (
          <g transform={`translate(${vw - 36},96)`} style={{ pointerEvents: "none" }}>
            <circle r={20} fill="rgba(255,255,255,0.85)" stroke="#555" />
            {sunPos.up
              ? <><line x1={0} y1={0} x2={t.x * r} y2={t.y * r} stroke="#f9a825" strokeWidth={2} />
                  <circle cx={t.x * r} cy={t.y * r} r={6} fill="#fdd835" stroke="#f57f17" /></>
              : <text textAnchor="middle" dominantBaseline="middle" fontSize={14}>☾</text>}
            <text y={32} textAnchor="middle" fontSize={10} fill="#333">sun</text>
          </g>
        );
      })()}
      {/* scale bar */}
      <g transform={`translate(16,${vh - 22})`} style={{ pointerEvents: "none" }}>
        <rect x={-6} y={-18} width={barPx + 60} height={28} rx={4} fill="rgba(255,255,255,0.85)" />
        <rect x={0} y={-4} width={barPx / 2} height={6} fill="#333" />
        <rect x={barPx / 2} y={-4} width={barPx / 2} height={6} fill="#fff" stroke="#333" strokeWidth={1} />
        <text x={barPx + 6} y={2} fontSize={11} fill="#333">{barFt} ft</text>
        <text x={0} y={-8} fontSize={9} fill="#666">grid 1 ft</text>
      </g>
    </svg>
  );
}
