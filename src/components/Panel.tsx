import { useState } from "react";
import type { Area, Fence, Garden, PathNode, Placement, WaterLine, PlantType, Result, Selection, Structure, Tree, Walkway } from "../types";
import type { GardenStore } from "../store";
import {
  areaAt, areaMetrics, putInPot, ensurePlant, deleteSel, duplicateSel, isActive, newPlantType, pathLength, plantMap, resizeSel, rotateSel, season,
  selNodes, selPoints, setSelNodes, stones, transformSel, type Warning, POT_COLORS, clusterSpacing, clusters, footprintIn, potShape,
} from "../model";
import { applyAuto, bbox, isSmooth, nodesToD, polylineLength, rectNodes, round1 } from "../geometry";
import { SHAPES, flipNodes, shapeLike, sideDefaults, sidesOf, styleSide, type ShapeId, type SideStyle } from "../shapes";
import { fmtLen, fmtSqFt } from "../format";
import { fitNotes, itemFrame, itemOf, resizeItem, swapItem } from "../items";
import { ITEMS, ITEM_GROUPS, ITEM_SETS } from "../data/items";
import { Check, LengthField, NumField, Row, Select, TextField } from "./Fields";
import { sunClass, sunHoursAt, type AreaSun, type dayShadows } from "../sun";
import type { Phase, PlantCalendar } from "../types";
import {
  DEFAULT_CALENDARS, MONTHS, MONTHS_LONG, PHASES, PHASE_LABEL, autoPhase, bloomMonths, calendarFor, fmtMonths, fmtPlantDate,
  indoorWeeksOf, plantMonthOf, seedable, sowOf, suggestedSow, weeksBetween,
} from "../calendar";
import { PhaseStrip } from "./PhaseStrip";
import { CATALOG, CATALOG_GROUPS, type CatalogGroup } from "../data/catalog";

interface Props {
  store: GardenStore;
  year: number;
  month: number;
  setMonth: (m: number) => void;
  sel: Selection | null;
  setSel: (s: Selection | null, opts?: { zoom?: boolean }) => void;
  warnings: Warning[];
  tab: Tab;
  setTab: (t: Tab) => void;
  areaSun: Map<string, AreaSun> | null;
  sunDay: ReturnType<typeof dayShadows> | null;
  sunDayLabel: string;
}
export type Tab = "details" | "plants" | "checks";

export function Panel(props: Props) {
  const { tab, setTab, warnings } = props;
  const n = warnings.filter((w) => w.kind !== "overlap").length;
  return (
    <aside className="panel">
      <nav className="tabs">
        <button className={tab === "details" ? "on" : ""} onClick={() => setTab("details")}>Details</button>
        <button className={tab === "plants" ? "on" : ""} onClick={() => setTab("plants")}>Plants</button>
        <button className={tab === "checks" ? "on" : ""} onClick={() => setTab("checks")}>
          Checks {n > 0 && <span className="badge">{n}</span>}
        </button>
      </nav>
      <div className="panel-body">
        {tab === "details" && <Details {...props} />}
        {tab === "plants" && <PlantLibrary {...props} />}
        {tab === "checks" && <Checks {...props} />}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------- details
function Details({ store, year, month, setMonth, sel, setSel, warnings, areaSun, sunDay, sunDayLabel }: Props) {
  const g = store.garden;
  if (!sel) return <Overview g={g} year={year} />;
  const find = <T extends { id: string }>(list: T[]) => list.find((x) => x.id === sel.id);
  const edit = <T,>(pick: (g: Garden) => T | undefined, fn: (x: T) => void) =>
    store.commit((gg) => { const x = pick(gg); if (x) fn(x); });

  let body: React.ReactNode = null;
  if (sel.kind === "area") {
    const a = find(g.areas);
    if (a) body = <AreaDetails a={a} g={g} year={year} setSel={setSel} sun={areaSun?.get(a.id)} sunDayLabel={sunDayLabel} edit={(fn) => edit((gg) => gg.areas.find((x) => x.id === a.id), fn)} />;
  } else if (sel.kind === "path") {
    const w = find(g.paths);
    if (w) body = <PathDetails w={w} edit={(fn) => edit((gg) => gg.paths.find((x) => x.id === w.id), fn)} />;
  } else if (sel.kind === "structure") {
    const st = find(g.structures);
    if (st?.item) body = <ItemDetails st={st} g={g} year={year} edit={(fn) => edit((gg) => gg.structures.find((x) => x.id === st.id), fn)}
      openDoors={(on) => { store.commit((gg) => { const x = gg.structures.find((q) => q.id === st.id); if (x) x.open = on || undefined; }); setSel(sel); }}
      swap={(id) => { store.commit((gg) => swapItem(gg, st.id, id)); }}
      together={(on) => store.commit((gg) => { for (const x of gg.structures) if (x.set === st.set) x.together = on || undefined; })}
      removeSet={() => { store.commit((gg) => { gg.structures = gg.structures.filter((x) => x.set !== st.set); }); setSel(null); }} />;
    else if (st) body = <StructureDetails st={st} edit={(fn) => edit((gg) => gg.structures.find((x) => x.id === st.id), fn)} />;
  } else if (sel.kind === "tree") {
    const t = find(g.trees);
    if (t) body = <TreeDetails t={t} edit={(fn) => edit((gg) => gg.trees.find((x) => x.id === t.id), fn)} />;
  } else if (sel.kind === "fence") {
    const f = find(g.lot.fences);
    if (f) body = <FenceDetails f={f} edit={(fn) => edit((gg) => gg.lot.fences.find((x) => x.id === f.id), fn)} />;
  } else if (sel.kind === "water") {
    const w = g.water?.find((x) => x.id === sel.id);
    if (w) body = <WaterDetails w={w} edit={(fn) => edit((gg) => gg.water?.find((x) => x.id === w.id), fn)} />;
  } else if (sel.kind === "placement") {
    const p = season(g, year)?.placements.find((x) => x.id === sel.id);
    if (p) body = <PlacementDetails p={p} g={g} month={month} setMonth={setMonth} sunHours={sunDay ? sunHoursAt(p.at, sunDay) : undefined} sunDayLabel={sunDayLabel} warnings={warnings.filter((w) => w.placementId === p.id || w.otherId === p.id)}
      year={year} setSel={setSel}
      putInPot={(potId) => {
        let id: string | undefined;
        store.commit((gg) => { id = putInPot(gg, year, p.id, potId); });
        if (id && !potId) setSel({ kind: "area", id }, { zoom: false }); // a new pot: ready to size, colour and drag
      }}
      edit={(fn) => store.commit((gg) => {
        const x = season(gg, year)?.placements.find((q) => q.id === p.id);
        if (!x) return;
        const was = { ...x.at };
        fn(x);
        if (x.at.x !== was.x || x.at.y !== was.y) x.areaId = areaAt(gg, year, x.at)?.id ?? ""; // moved by typing: in or out of a bed or pot
      })} />;
  } else if (sel.kind === "plant") {
    const pt = find(g.plants);
    if (pt) body = <PlantDetails pt={pt} g={g} edit={(fn) => edit((gg) => gg.plants.find((x) => x.id === pt.id), fn)} />;
  }
  if (!body) return <Overview g={g} year={year} />;

  const canShape = sel.kind !== "plant" && sel.kind !== "placement" && sel.kind !== "tree";
  const pts = canShape ? selPoints(g, sel, year) : [];
  const b = pts.length ? bbox(pts) : null;
  const isItem = sel.kind === "structure" && !!g.structures.find((x) => x.id === sel.id)?.item;

  return (
    <div className="details">
      {body}
      {canShape && b && (
        <section>
          <h4>{isItem ? "Position" : "Size & position"}</h4>
          {!isItem && <>
          <Row label="Width (E–W)"><LengthField value={b.w} min={1} onCommit={(w) => store.commit((gg) => resizeSel(gg, sel, year, w, b.h))} /></Row>
          <Row label="Depth (N–S)"><LengthField value={b.h} min={1} onCommit={(h) => store.commit((gg) => resizeSel(gg, sel, year, b.w, h))} /></Row>
          </>}
          <Row label="West edge at"><LengthField value={b.minX} min={-9999} onCommit={(x) => store.commit((gg) => moveBy(gg, sel, year, x - b.minX, 0))} /></Row>
          <Row label="North edge at"><LengthField value={b.minY} min={-9999} onCommit={(y) => store.commit((gg) => moveBy(gg, sel, year, 0, y - b.minY))} /></Row>
          <div className="btns">
            <button onClick={() => store.commit((gg) => rotateSel(gg, sel, year, -15))}>⟲ 15°</button>
            <button onClick={() => store.commit((gg) => rotateSel(gg, sel, year, 15))}>⟳ 15°</button>
            <button onClick={() => store.commit((gg) => rotateSel(gg, sel, year, 90))}>⟳ 90°</button>
            {(sel.kind === "area" || sel.kind === "path") && (["x", "y"] as const).map((axis) => (
              <button key={axis} title={axis === "x" ? "Mirror east–west" : "Mirror north–south"}
                onClick={() => store.commit((gg) => { const cur = selNodes(gg, sel); if (cur) setSelNodes(gg, sel, flipNodes(cur.nodes, cur.closed, axis)); })}>
                {axis === "x" ? "⇄ Flip" : "⇅ Flip"}
              </button>
            ))}
          </div>
        </section>
      )}
      <NodeTools key={sel.kind + sel.id} store={store} sel={sel} setSel={setSel} />
      <div className="btns">
        <button onClick={() => { let ns: Selection | null = null; store.commit((gg) => { ns = duplicateSel(gg, sel, year); }); if (ns) setSel(ns); }}>Duplicate</button>
        <button className="danger" onClick={() => {
          let ok = true;
          store.commit((gg) => { ok = deleteSel(gg, sel, year) !== false; });
          if (ok) setSel(null); else alert("This plant is used in a season. Remove its placements first.");
        }}>Delete</button>
      </div>
    </div>
  );
}

const moveBy = (g: Garden, sel: Selection, year: number, dx: number, dy: number) =>
  transformSel(g, sel, year, (p) => ({ x: p.x + dx, y: p.y + dy }));

function NodeTools({ store, sel, setSel }: { store: GardenStore; sel: Selection; setSel: (s: Selection | null, opts?: { zoom?: boolean }) => void }) {
  const info = selNodes(store.garden, sel);
  // trying one ready-made shape after another always starts from the outline you had before the first
  const [tried, setTried] = useState<{ base: PathNode[]; result: string } | null>(null);
  if (!info) return null;
  const i = sel.node;
  const node = i != null ? info.nodes[i] : undefined;
  const setNodes = (fn: (nodes: PathNode[]) => PathNode[]) =>
    store.commit((gg) => { const cur = selNodes(gg, sel); if (cur) setSelNodes(gg, sel, fn(cur.nodes.map((n) => ({ ...n })))); });
  const minNodes = info.closed ? 3 : 2;
  const area = sel.kind === "area" ? store.garden.areas.find((a) => a.id === sel.id) : undefined;
  if (sel.kind === "structure" && store.garden.structures.find((s) => s.id === sel.id)?.item) return null; // furniture too
  if (area?.kind === "pot") return null; // pots have their own shape and size fields
  return (
    <>
    {area && (
      <section>
        <h4>Start from a shape</h4>
        <div className="shapes">
          {SHAPES.map(([id, name]) => (
            <button key={id} title={name} aria-label={name} onClick={() => {
              const base = tried && tried.result === JSON.stringify(info.nodes) ? tried.base : info.nodes;
              const next = applyAuto(shapeLike(base, id, store.garden.lot), true);
              setTried({ base, result: JSON.stringify(next) });
              setNodes(() => next); setSel({ ...sel, node: undefined, side: undefined }, { zoom: false }); }}>
              <svg viewBox="-3 -3 66 42"><path d={SHAPE_ICONS[id]} /></svg>
            </button>
          ))}
        </div>
        <p className="hint">Keeps the bed's size and place. Reshape it from there, or use Undo to go back.</p>
      </section>
    )}
    {area && <SideTools nodes={info.nodes} sel={sel} setSel={setSel} setNodes={setNodes} />}
    <section>
      <h4>Shape ({info.nodes.length} points)</h4>
      <p className="hint">
        {info.curves
          ? "Drag a + on the outline to pull out a curve. Drag points to move them. Round points are curves, square ones are corners: double-click to switch. Click a curve point to fine-tune it with its handles (Alt bends one side only)."
          : "Drag points to reshape. Drag or click a + on the outline to add a point."}
      </p>
      {info.curves && (
        <div className="btns">
          <button onClick={() => setNodes((ns) => ns.map((n) => ({ p: n.p, auto: true })))}>Make it all curvy</button>
          <button onClick={() => setNodes((ns) => ns.map((n) => ({ p: n.p })))}>All corners</button>
        </div>
      )}
      {node && i != null && (
        <>
          <Row label={`Point ${i + 1} x`}><LengthField value={node.p.x} min={-9999} onCommit={(x) => setNodes((ns) => { ns[i] = shiftNode(ns[i], x - ns[i].p.x, 0); return ns; })} /></Row>
          <Row label={`Point ${i + 1} y`}><LengthField value={node.p.y} min={-9999} onCommit={(y) => setNodes((ns) => { ns[i] = shiftNode(ns[i], 0, y - ns[i].p.y); return ns; })} /></Row>
          <div className="btns">
            {info.curves && (
              <button onClick={() => setNodes((ns) => { ns[i] = isSmooth(ns[i]) ? { p: ns[i].p } : { p: ns[i].p, auto: true }; return ns; })}>
                {isSmooth(node) ? "Make corner" : "Make curve"}
              </button>
            )}
            <button disabled={info.nodes.length <= minNodes} onClick={() => { setNodes((ns) => ns.filter((_, k) => k !== i)); setSel({ ...sel, node: undefined }); }}>
              Delete point
            </button>
            {node.auto === undefined && isSmooth(node) && (
              <button title="Forget the hand-set handles and curve smoothly through the neighbouring points" onClick={() => setNodes((ns) => { ns[i] = { p: ns[i].p, auto: true }; return ns; })}>Smooth it</button>
            )}
          </div>
        </>
      )}
    </section>
    </>
  );
}

const SHAPE_ICONS = Object.fromEntries(SHAPES.map(([id]) => [id, nodesToD(shapeLike(rectNodes(0, 0, 60, 36), id, { width: 999, depth: 999 }), true)])) as Record<ShapeId, string>;

/** Make one side of a bed straight, wavy or curved, leaving the other sides alone. */
function SideTools({ nodes, sel, setSel, setNodes }: { nodes: PathNode[]; sel: Selection; setSel: (s: Selection | null, opts?: { zoom?: boolean }) => void; setNodes: (fn: (ns: PathNode[]) => PathNode[]) => void }) {
  const sides = sidesOf(nodes);
  const [style, setStyle] = useState<SideStyle | null>(null);
  const [custom, setCustom] = useState<{ waves?: number; depth?: number }>({});
  const side = sides.find((s) => s.from === sel.side);
  const dflt = side ? sideDefaults(side) : { waves: 2, depth: 12 };
  const waves = custom.waves ?? dflt.waves, depth = custom.depth ?? dflt.depth;
  const apply = (st: SideStyle, w = waves, d = depth) => {
    if (!side) return;
    const res = styleSide(nodes, side, st, w, d);
    setNodes(() => res.nodes);
    setStyle(st);
    setSel({ ...sel, node: undefined, side: res.from }, { zoom: false });
  };
  return (
    <section>
      <h4>Shape one side</h4>
      {sides.length === 0
        ? <p className="hint">This outline is one continuous curve. To shape a side on its own, make two or more of its points corners first.</p>
        : <>
          <div className="btns">
            {sides.map((s) => (
              <button key={s.from} className={s === side ? "primary" : ""} onClick={() => { setStyle(null); setCustom({}); setSel({ ...sel, node: undefined, side: s === side ? undefined : s.from }, { zoom: false }); }}>{s.name}</button>
            ))}
          </div>
          {side && <>
            <div className="btns">
              {([["straight", "Straight"], ["wavy", "Wavy"], ["out", "Curve out"], ["in", "Curve in"]] as [SideStyle, string][]).map(([id, name]) => (
                <button key={id} className={style === id ? "primary" : ""} onClick={() => apply(id)}>{name}</button>
              ))}
            </div>
            {style === "wavy" && <Row label="Waves"><NumField value={waves} onCommit={(v) => { const w = Math.max(1, Math.min(20, Math.round(v ?? dflt.waves))); setCustom({ ...custom, waves: w }); apply("wavy", w); }} /></Row>}
            {style && style !== "straight" && <Row label="Curve depth"><LengthField value={depth} min={1} onCommit={(v) => { setCustom({ ...custom, depth: v }); apply(style, waves, v); }} /></Row>}
          </>}
        </>}
    </section>
  );
}
const shiftNode = (n: PathNode, dx: number, dy: number): PathNode => {
  const f = (p: { x: number; y: number }) => round1({ x: p.x + dx, y: p.y + dy });
  return { p: f(n.p), ...(n.in ? { in: f(n.in) } : {}), ...(n.out ? { out: f(n.out) } : {}), ...(n.auto ? { auto: true } : {}) };
};

const AREA_KINDS = [["raised", "Raised bed"], ["in_ground", "In-ground bed"], ["container", "Container"], ["stock_tank", "Stock tank"], ["pots", "Group of pots"], ["pot", "Pot"]] as [Area["kind"], string][];
const EDGINGS = ["none", "wood", "concrete", "brick", "stone", "metal"] as const;

function ActiveYears({ x, edit }: { x: { activeFrom?: number; activeTo?: number }; edit: (fn: (x: { activeFrom?: number; activeTo?: number }) => void) => void }) {
  return (
    <>
      <Row label="Exists from year"><NumField value={x.activeFrom} onCommit={(v) => edit((o) => { o.activeFrom = v; })} /></Row>
      <Row label="…until year"><NumField value={x.activeTo} onCommit={(v) => edit((o) => { o.activeTo = v; })} /></Row>
    </>
  );
}

function PotFields({ a, edit }: { a: Area; edit: (fn: (a: Area) => void) => void }) {
  const pot = a.pot ?? { shape: "round" as const, sizeIn: 16, color: POT_COLORS[0][0] };
  const reshape = (x: Area, next: Partial<typeof pot>) => {
    const c = areaMetrics(x).center;
    x.pot = { ...pot, ...next };
    x.shape = potShape(c, x.pot.shape, x.pot.sizeIn);
  };
  return (
    <>
      <Row label="Shape"><Select value={pot.shape} options={[["round", "Round"], ["square", "Square"]] as ["round" | "square", string][]} onChange={(v) => edit((x) => reshape(x, { shape: v }))} /></Row>
      <Row label="Width (across the top)"><LengthField value={pot.sizeIn} min={4} onCommit={(v) => edit((x) => reshape(x, { sizeIn: Math.max(4, v) }))} /></Row>
      <Row label="Height"><LengthField value={a.raisedHeightIn ?? 14} min={2} onCommit={(v) => edit((x) => { x.raisedHeightIn = Math.max(2, v); })} /></Row>
      <Row label="Colour">
        <div className="swatches">
          {POT_COLORS.map(([c, name]) => (
            <button key={c} title={name} className={"swatch" + (pot.color.toLowerCase() === c ? " on" : "")} style={{ background: c }}
              onClick={() => edit((x) => { x.pot = { ...pot, color: c }; })} />
          ))}
          <input type="color" title="Any colour" value={pot.color} onChange={(e) => { const c = e.target.value; edit((x) => { x.pot = { ...pot, color: c }; }); }} />
        </div>
      </Row>
    </>
  );
}

function AreaDetails({ a, g, year, edit, setSel, sun, sunDayLabel }: { a: Area; g: Garden; year: number; edit: (fn: (a: Area) => void) => void; setSel: (s: Selection) => void; sun?: AreaSun; sunDayLabel: string }) {
  const m = areaMetrics(a);
  const plants = plantMap(g);
  const here = season(g, year)?.placements.filter((p) => p.areaId === a.id) ?? [];
  return (
    <section>
      <h3>{a.kind === "pot" ? a.name : `Bed ${a.code}`}{a.estimated && <span className="tag">estimated</span>}</h3>
      <div className="stats">
        <div><b>{fmtSqFt(m.sqIn)}</b><span>area</span></div>
        <div><b>{fmtLen(m.perimeter)}</b><span>edging (perimeter)</span></div>
        <div><b>{fmtLen(m.w)} × {fmtLen(m.h)}</b><span>bounding box</span></div>
        {sun && <div><b>{sun.avg.toFixed(1)} h</b><span>sun on {sunDayLabel.slice(5)} ({sunClass(sun.avg)}){sun.max - sun.min > 1 ? `, ${sun.min.toFixed(1)}–${sun.max.toFixed(1)} h across the bed` : ""}</span></div>}
      </div>
      <Row label="Code"><TextField value={a.code} onCommit={(v) => edit((x) => { x.code = v; })} /></Row>
      <Row label="Name"><TextField value={a.name} onCommit={(v) => edit((x) => { x.name = v; })} /></Row>
      <Row label="Kind"><Select value={a.kind} options={AREA_KINDS} onChange={(v) => edit((x) => {
        x.kind = v;
        if (v === "pot" && !x.pot) { // turn it into a round pot where it is
          const size = Math.max(10, Math.min(36, Math.round(Math.min(m.w, m.h))));
          x.pot = { shape: "round", sizeIn: size, color: POT_COLORS[0][0] };
          x.raisedHeightIn = Math.round(size * 0.8);
          x.shape = potShape(m.center, "round", size);
        }
      })} /></Row>
      {a.kind === "pot" && <PotFields a={a} edit={edit} />}
      {a.kind !== "pot" && <>
      <Row label="Edging"><Select value={a.edging ?? "none"} options={EDGINGS} onChange={(v) => edit((x) => { x.edging = v; })} /></Row>
      <Row label="Surface"><Select value={a.surface ?? "dirt"} options={[["dirt", "Bare dirt"], ["mulch", "Mulch"]] as const} onChange={(v) => edit((x) => { x.surface = v === "dirt" ? undefined : v; })} /></Row>
      {(a.kind === "raised" || a.kind === "stock_tank" || a.kind === "container") && (
        <Row label="Raised height"><LengthField value={a.raisedHeightIn ?? 0} onCommit={(v) => edit((x) => { x.raisedHeightIn = v; })} /></Row>
      )}
      </>}
      <Row label="Sun (est.)"><TextField value={a.sunEst ?? ""} onCommit={(v) => edit((x) => { x.sunEst = v || undefined; })} /></Row>
      <Row label="Location"><TextField value={a.location ?? ""} multiline onCommit={(v) => edit((x) => { x.location = v || undefined; })} /></Row>
      <Row label="Notes"><TextField value={a.notes ?? ""} multiline onCommit={(v) => edit((x) => { x.notes = v || undefined; })} /></Row>
      <Check label="Size is an estimate (still to measure)" value={!!a.estimated} onChange={(v) => edit((x) => { x.estimated = v || undefined; })} />
      <ActiveYears x={a} edit={edit as never} />
      <h4>{year} plantings ({here.length})</h4>
      <ul className="plist">
        {here.map((p) => {
          const pt = plants.get(p.plantTypeId);
          return (
            <li key={p.id} onClick={() => setSel({ kind: "placement", id: p.id })}>
              <i style={{ background: pt?.color }} />{pt?.name ?? "?"}{p.count && p.count > 1 ? ` ×${p.count}` : ""}
              {p.result && <span className={"res " + p.result}>{p.result}</span>}
            </li>
          );
        })}
        {!here.length && <li className="muted">Nothing yet. Drag plants in from the Plants tab.</li>}
      </ul>
    </section>
  );
}

const WALK_KINDS = ["stepping_stones", "mat", "pavers", "mulch", "concrete"] as const;
function PathDetails({ w, edit }: { w: Walkway; edit: (fn: (w: Walkway) => void) => void }) {
  const n = stones(w).length;
  return (
    <section>
      <h3>{w.name || "Path"}{w.estimated && <span className="tag">estimated</span>}</h3>
      <div className="stats">
        <div><b>{fmtLen(pathLength(w))}</b><span>length</span></div>
        {w.kind === "stepping_stones" && <div><b>{n}</b><span>stones</span></div>}
      </div>
      <Row label="Name"><TextField value={w.name ?? ""} onCommit={(v) => edit((x) => { x.name = v || undefined; })} /></Row>
      <Row label="Kind"><Select value={w.kind} options={WALK_KINDS} onChange={(v) => edit((x) => { x.kind = v; })} /></Row>
      <Row label="Width"><LengthField value={w.widthIn} min={1} onCommit={(v) => edit((x) => { x.widthIn = v; })} /></Row>
      {w.kind === "stepping_stones" && (
        <>
          <Row label="Stone size"><LengthField value={w.stoneSizeIn ?? 16} min={2} onCommit={(v) => edit((x) => { x.stoneSizeIn = v; })} /></Row>
          <Row label="Spacing (center to center)"><LengthField value={w.spacingIn ?? 24} min={4} onCommit={(v) => edit((x) => { x.spacingIn = v; })} /></Row>
        </>
      )}
      <Check label="Position is an estimate" value={!!w.estimated} onChange={(v) => edit((x) => { x.estimated = v || undefined; })} />
      <ActiveYears x={w} edit={edit as never} />
    </section>
  );
}

const STRUCT_KINDS = ["house", "garage", "patio", "porch", "driveway", "ac_unit", "rain_barrel", "trellis_arch", "birdbath", "step", "spigot", "slab", "ramp", "other"] as const;
/** A piece of furniture or a shed: try others in its place, set a real product's size, see whether it fits. */
function ItemDetails({ st, g, year, edit, swap, together, removeSet, openDoors }: { openDoors: (on: boolean) => void; together: (on: boolean) => void; removeSet: () => void; st: Structure; g: Garden; year: number; edit: (fn: (s: Structure) => void) => void; swap: (id: string) => void }) {
  const item = itemOf(st), f = itemFrame(st), fixture = item?.group === "Fixtures", shed = item?.group === "Sheds";
  const product = item?.partOf ? ITEM_SETS.find((s) => s.id === item.partOf) : undefined;
  const mates = st.set ? g.structures.filter((x) => x.set === st.set).length : 0;
  return (
    <section>
      <h3><i className="dot" style={{ background: st.color }} />{st.label ?? item?.name}</h3>
      {fitNotes(g, st, year).map((n) => <p key={n.text} className={n.ok ? "ok" : "warn"}>{n.text}</p>)}
      {product?.shop && (
        <p className="small">Part of the <b>{product.name}</b>. {product.shop.price} at {product.shop.store} on {product.shop.seen}{product.shop.was ? ` (regular ${product.shop.was})` : ""}. <a href={product.shop.url} target="_blank" rel="noreferrer">See the listing</a></p>
      )}
      {item?.shop && (
        <p className="small">{item.shop.price} at {item.shop.store} on {item.shop.seen}{item.shop.was ? ` (regular ${item.shop.was})` : ""}. {item.shop.note} <a href={item.shop.url} target="_blank" rel="noreferrer">See the listing</a></p>
      )}
      {shed && (
        <>
          <label className="check"><input type="checkbox" checked={!!st.open} onChange={(e) => openDoors(e.target.checked)} /> Doors open (shows in 3D)</label>
          <p className="small muted">{item?.inside ? `Inside: ${item.inside}. ` : "Inside is drawn with typical 3.5″ walls. "}The floor lines are 1 foot apart.</p>
        </>
      )}
      {mates > 1 && (
        <div className="btns">
          <label className="check"><input type="checkbox" checked={!!st.together} onChange={(e) => together(e.target.checked)} /> Move the whole set together</label>
          <button onClick={removeSet}>Remove the whole set</button>
        </div>
      )}
      {!fixture && !product && (
        <Row label="Try instead">
          <select value={st.item} onChange={(e) => swap(e.target.value)} aria-label="Try instead">
            {shed && <optgroup label="Sheds at Lowe's">{ITEMS.filter((i) => i.shop).sort((a, b) => parseFloat(a.shop!.price.slice(1)) - parseFloat(b.shop!.price.slice(1))).map((i) => <option key={i.id} value={i.id}>{i.name}, {i.shop!.price}</option>)}</optgroup>}
            {ITEM_GROUPS.filter((gr) => gr !== "Fixtures" && (gr === "Sheds") === shed).map((gr) => (
              <optgroup key={gr} label={gr === "Sheds" ? "Typical sizes" : gr}>{ITEMS.filter((i) => i.group === gr && !i.partOf && !i.shop).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>
            ))}
          </select>
        </Row>
      )}
      <Row label="Name"><TextField value={st.label ?? ""} onCommit={(v) => edit((x) => { x.label = v || undefined; })} /></Row>
      <Row label={shed ? "Width (door side)" : "Width"}><LengthField value={f.w} min={6} onCommit={(v) => edit((x) => resizeItem(x, Math.max(6, v), f.d))} /></Row>
      <Row label="Depth (front to back)"><LengthField value={f.d} min={3} onCommit={(v) => edit((x) => resizeItem(x, f.w, Math.max(3, v)))} /></Row>
      {!item?.flat && <Row label="Height"><LengthField value={st.heightIn} min={6} onCommit={(v) => edit((x) => { x.heightIn = Math.max(6, v); })} /></Row>}
      <Row label="Colour"><input type="color" value={st.color ?? "#888888"} onChange={(e) => { const c = e.target.value; edit((x) => { x.color = c; }); }} /></Row>
      {!fixture && !product && !item?.shop && <p className="hint">Looking at a real one? Type in its size from the listing.</p>}
    </section>
  );
}

function StructureDetails({ st, edit }: { st: Structure; edit: (fn: (s: Structure) => void) => void }) {
  return (
    <section>
      <h3>{st.label || st.kind}{st.estimated && <span className="tag">estimated</span>}</h3>
      <Row label="Label"><TextField value={st.label ?? ""} onCommit={(v) => edit((x) => { x.label = v || undefined; })} /></Row>
      <Row label="Kind"><Select value={st.kind} options={STRUCT_KINDS} onChange={(v) => edit((x) => { x.kind = v; })} /></Row>
      <Row label={st.kind === "ramp" ? "Height (top end)" : "Height"}><LengthField value={st.heightIn} onCommit={(v) => edit((x) => { x.heightIn = v; })} /></Row>
      <Check label="Size/position is an estimate" value={!!st.estimated} onChange={(v) => edit((x) => { x.estimated = v || undefined; })} />
    </section>
  );
}

function TreeDetails({ t, edit }: { t: Tree; edit: (fn: (t: Tree) => void) => void }) {
  return (
    <section>
      <h3>{t.name}{t.estimated && <span className="tag">estimated</span>}</h3>
      <Row label="Name"><TextField value={t.name} onCommit={(v) => edit((x) => { x.name = v; })} /></Row>
      <Row label="Trunk x (from west)"><LengthField value={t.trunk.x} onCommit={(v) => edit((x) => { x.trunk.x = v; })} /></Row>
      <Row label="Trunk y (from north)"><LengthField value={t.trunk.y} onCommit={(v) => edit((x) => { x.trunk.y = v; })} /></Row>
      <Row label="Canopy spread (diameter)"><LengthField value={t.canopyRadius * 2} min={1} onCommit={(v) => edit((x) => { x.canopyRadius = v / 2; })} /></Row>
      <Row label="Height"><LengthField value={t.canopyHeight} onCommit={(v) => edit((x) => { x.canopyHeight = v; })} /></Row>
      <Row label="Bare dirt around trunk (radius)"><LengthField value={t.bareRadiusIn ?? 0} onCommit={(v) => edit((x) => { x.bareRadiusIn = v > 0 ? v : undefined; })} /></Row>
      <Check label="Deciduous" value={t.deciduous} onChange={(v) => edit((x) => { x.deciduous = v; })} />
      <Check label="Position/size is an estimate" value={!!t.estimated} onChange={(v) => edit((x) => { x.estimated = v || undefined; })} />
    </section>
  );
}

function FenceDetails({ f, edit }: { f: Fence; edit: (fn: (f: Fence) => void) => void }) {
  return (
    <section>
      <h3>{f.label || "Fence"}</h3>
      <div className="stats"><div><b>{fmtLen(polylineLength(f.points))}</b><span>length</span></div></div>
      <Row label="Label"><TextField value={f.label ?? ""} onCommit={(v) => edit((x) => { x.label = v || undefined; })} /></Row>
      <Row label="Kind"><Select value={f.kind} options={["wood", "chainlink"] as const} onChange={(v) => edit((x) => { x.kind = v; })} /></Row>
      <Row label="Height"><LengthField value={f.heightIn} onCommit={(v) => edit((x) => { x.heightIn = v; })} /></Row>
    </section>
  );
}

const WATER_KINDS = [["hose", "Garden hose"], ["soaker", "Soaker hose"], ["drip", "Drip line"], ["pipe", "Buried pipe"]] as const;
function WaterDetails({ w, edit }: { w: WaterLine; edit: (fn: (w: WaterLine) => void) => void }) {
  const l = polylineLength(w.points);
  return (
    <section>
      <h3>{w.label || "Water line"}{w.estimated && <span className="tag">estimated</span>}</h3>
      <div className="stats">
        <div><b>{fmtLen(l)}</b><span>length</span></div>
        <div><b>{Math.ceil(l / 12 / 25) * 25} ft</b><span>hose to buy (25 ft steps)</span></div>
      </div>
      <Row label="Label"><TextField value={w.label ?? ""} onCommit={(v) => edit((x) => { x.label = v || undefined; })} /></Row>
      <Row label="Kind"><Select value={w.kind} options={WATER_KINDS as unknown as [WaterLine["kind"], string][]} onChange={(v) => edit((x) => { x.kind = v; })} /></Row>
      <Check label="Route is an estimate" value={!!w.estimated} onChange={(v) => edit((x) => { x.estimated = v || undefined; })} />
    </section>
  );
}

const RESULTS: Result[] = ["great", "good", "so-so", "poor"];
function PlacementDetails({ p, g, year, setSel, putInPot, month, setMonth, edit, warnings, sunHours, sunDayLabel }: { p: Placement; g: Garden; year: number; setSel: (s: Selection | null) => void; putInPot: (potId?: string) => void; month: number; setMonth: (m: number) => void; edit: (fn: (p: Placement) => void) => void; warnings: Warning[]; sunHours?: number; sunDayLabel: string }) {
  const pt = g.plants.find((x) => x.id === p.plantTypeId);
  const area = g.areas.find((a) => a.id === p.areaId);
  const otherPots = g.areas.filter((a) => a.kind === "pot" && isActive(a, year) && a.id !== p.areaId);
  const options = [...g.plants].sort((a, b) => a.name.localeCompare(b.name)).map((x) => [x.id, x.name] as [string, string]);
  return (
    <section>
      <h3><i className="dot" style={{ background: pt?.color }} />{pt?.name ?? "Plant"}</h3>
      <p className="muted">{pt?.family} · spread {fmtLen(pt?.spreadIn ?? 0)} · {area ? `in ${area.code} ${area.name}` : "outside any bed"}</p>
      <div className="btns">
        {area?.kind === "pot"
          ? <button onClick={() => setSel({ kind: "area", id: area.id })}>Select its pot</button>
          : <button className="primary" title="Puts a new pot around this plant, right where it is" onClick={() => putInPot()}>Add to pot</button>}
        {otherPots.length > 0 && (
          <select aria-label="Move into another pot" value="" onChange={(e) => { if (e.target.value) putInPot(e.target.value); }}>
            <option value="">{area?.kind === "pot" ? "Move to another pot…" : "Use a pot I have…"}</option>
            {otherPots.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
          </select>
        )}
      </div>
      {area?.kind === "pot" && <p className="hint">Drag the plant to take it out. To move them together, select the pot and drag that.</p>}
      {warnings.map((w, i) => <p key={i} className={"warn " + (w.kind === "overlap" ? "soft" : w.severe ? "hard" : "")}>{w.message}</p>)}
      {sunHours != null && pt && (() => {
        const need = pt.sun === "full" ? 6 : pt.sun === "part" ? 3 : 0;
        const short = sunHours < need;
        return <p className={short ? "warn" : "ok"}>Sun here on {sunDayLabel.slice(5)}: <b>{sunHours.toFixed(1)} h</b> ({sunClass(sunHours)}). {pt.name} wants {pt.sun === "full" ? "full sun (6+ h)" : pt.sun === "part" ? "part sun (3–6 h)" : "shade"}.</p>;
      })()}
      <Row label="Plant"><Select value={p.plantTypeId} options={options} onChange={(v) => edit((x) => { x.plantTypeId = v; })} /></Row>
      {pt && <PlantingTime p={p} pt={pt} month={month} setMonth={setMonth} edit={edit} />}
      {pt && clusters(pt) ? (
        <>
          <Row label="Plants in this cluster">
            <div className="countpick">
              {[1, 3, 5, 7, 9, 12, 15, 25].map((n) => (
                <button key={n} className={(p.count ?? 1) === n ? "on" : ""} onClick={() => edit((x) => { x.count = n > 1 ? n : undefined; })}>{n}</button>
              ))}
              <NumField value={p.count} onCommit={(v) => edit((x) => { x.count = v && v > 1 ? Math.min(200, Math.round(v)) : undefined; })} />
            </div>
          </Row>
          <p className="muted small">Planted as a drift about {fmtLen(footprintIn(p, pt) * 2)} across, {fmtLen(clusterSpacing(pt))} apart. Odd numbers (3, 5, 7) look most natural.</p>
        </>
      ) : (
        <Row label="Count"><NumField value={p.count} onCommit={(v) => edit((x) => { x.count = v && v > 1 ? v : undefined; })} /></Row>
      )}
      <Row label="Result"><Select value={p.result} options={RESULTS} onChange={(v) => edit((x) => { x.result = v; })} /></Row>
      <Row label="Notes"><TextField value={p.notes ?? ""} multiline onCommit={(v) => edit((x) => { x.notes = v || undefined; })} /></Row>
      <Row label="x (from west)"><LengthField value={p.at.x} onCommit={(v) => edit((x) => { x.at.x = v; })} /></Row>
      <Row label="y (from north)"><LengthField value={p.at.y} onCommit={(v) => edit((x) => { x.at.y = v; })} /></Row>
    </section>
  );
}

function PlantDetails({ pt, g, edit }: { pt: PlantType; g: Garden; edit: (fn: (p: PlantType) => void) => void }) {
  const uses = g.seasons.map((s) => [s.year, s.placements.filter((p) => p.plantTypeId === pt.id).length] as const).filter(([, n]) => n);
  return (
    <section>
      <h3><i className="dot" style={{ background: pt.color }} />{pt.name}</h3>
      <p className="muted">{uses.length ? uses.map(([y, n]) => `${y}: ${n} placed`).join(" · ") : "Not placed yet"}</p>
      <Row label="Name"><TextField value={pt.name} onCommit={(v) => edit((x) => { x.name = v; })} /></Row>
      <Row label="Family"><TextField value={pt.family} onCommit={(v) => edit((x) => { x.family = v; })} /></Row>
      <Row label="Spread"><LengthField value={pt.spreadIn} min={1} onCommit={(v) => edit((x) => { x.spreadIn = v; })} /></Row>
      <Row label="Height"><LengthField value={pt.heightIn} onCommit={(v) => edit((x) => { x.heightIn = v; })} /></Row>
      <Row label="Sun"><Select value={pt.sun} options={["full", "part", "shade"] as const} onChange={(v) => edit((x) => { x.sun = v; })} /></Row>
      <Row label="Color"><input type="color" value={pt.color ?? "#66bb6a"} onChange={(e) => edit((x) => { x.color = e.target.value; })} /></Row>
      <Check label="Perennial (comes back)" value={pt.perennial} onChange={(v) => edit((x) => { x.perennial = v; })} />
      <Check label="Climber" value={pt.climber} onChange={(v) => edit((x) => { x.climber = v; })} />
      <CalendarEditor pt={pt} edit={edit} />
    </section>
  );
}

const MONTH_OPTS = MONTHS_LONG.map((m, i) => [String(i + 1), m] as [string, string]);
const WEEK_OPTS = [["", "any week"], ["1", "week 1"], ["2", "week 2"], ["3", "week 3"], ["4", "week 4"]] as [string, string][];

/** Seed or bought, when it's sown / planted, what phase it's in, and the Official Planting Calendar switch. */
function PlantingTime({ p, pt, month, setMonth, edit }: { p: Placement; pt: PlantType; month: number; setMonth: (m: number) => void; edit: (fn: (p: Placement) => void) => void }) {
  const cal = calendarFor(pt);
  const seed = p.source === "seed";
  const planted = p.plantMonth;
  const pm = plantMonthOf(p, pt);
  const blooms = bloomMonths(p, pt);
  const offSeason = planted && !cal.plantMonths.includes(planted);
  const auto = autoPhase(p, pt, month);
  const wk = indoorWeeksOf(pt);
  const sow = sowOf(p, pt);
  const suggested = pm ? suggestedSow(pt, { m: pm, w: p.plantWeek }) : undefined;
  const weeksIn = sow && pm ? weeksBetween(sow, { m: pm, w: p.plantWeek }) : 0;
  const plantOpts: [string, string][] = [
    ["", pt.perennial ? "Established (already growing)" : `Recommended: ${MONTHS_LONG[cal.plantMonths[0] - 1]}`],
    ...MONTH_OPTS,
  ];
  const sowOpts: [string, string][] = [["", suggested ? `Suggested: ${fmtPlantDate(suggested.m, suggested.w)}` : "Set a plant-out date first"], ...MONTH_OPTS];
  return (
    <div className="plantingtime">
      <h4>Planting time</h4>
      <div className="seg">
        <button type="button" className={seed ? "" : "on"} onClick={() => edit((x) => { x.source = undefined; x.sowMonth = undefined; x.sowWeek = undefined; })}>🪴 Buy a start</button>
        <button type="button" className={seed ? "on" : ""} onClick={() => edit((x) => { x.source = "seed"; })}>🌱 Start from seed</button>
      </div>
      {seed && !seedable(pt) && <p className="warn soft">{pt.name} is usually grown from a bought plant, bulb or tuber rather than seed.</p>}
      {seed && (
        <>
          <Row label="Sow indoors"><Select value={p.sowMonth ? String(p.sowMonth) : ""} options={sowOpts}
            onChange={(v) => edit((x) => { x.sowMonth = v ? Number(v) : undefined; if (!v) x.sowWeek = undefined; })} /></Row>
          {p.sowMonth && <Row label="Week"><Select value={p.sowWeek ? String(p.sowWeek) : ""} options={WEEK_OPTS}
            onChange={(v) => edit((x) => { x.sowWeek = v ? Number(v) : undefined; })} /></Row>}
        </>
      )}
      <Row label={seed ? "Plant out" : "Buy & plant"}><Select value={planted ? String(planted) : ""} options={plantOpts}
        onChange={(v) => edit((x) => { x.plantMonth = v ? Number(v) : undefined; if (!v) x.plantWeek = undefined; })} /></Row>
      {planted && <Row label="Week"><Select value={p.plantWeek ? String(p.plantWeek) : ""} options={WEEK_OPTS}
        onChange={(v) => edit((x) => { x.plantWeek = v ? Number(v) : undefined; })} /></Row>}
      <p className="muted small">
        Zone 7a: plant out {fmtMonths(cal.plantMonths)}.
        {seed && (wk === 0 ? " Sow straight outside — no indoor time needed." : ` About ${wk} weeks in the greenhouse from sowing.`)}
        {" "}{blooms.length ? <>Blooms / harvest <b>{fmtMonths(blooms)}</b>.</> : "No bloom expected this year."}
      </p>
      {seed && sow && pm && wk > 0 && weeksIn < wk - 1 && <p className="warn soft">Only {Math.max(0, weeksIn)} weeks indoors; {pt.name} usually needs about {wk}.</p>}
      {offSeason && <p className="warn soft">{MONTHS_LONG[planted - 1]} is outside the usual planting window ({fmtMonths(cal.plantMonths)}).</p>}
      <PhaseStrip p={p} pt={pt} month={month} onMonth={setMonth} />
      <Row label={`In ${MONTHS[month - 1]}`}>
        <Select value={p.phase ?? ""} options={[["", `Auto: ${PHASE_LABEL[auto]}`], ...PHASES.map((ph) => [ph, PHASE_LABEL[ph]] as [Phase, string])] as [Phase | "", string][]}
          onChange={(v) => edit((x) => { x.phase = v || undefined; })} />
      </Row>
      {p.phase && <p className="muted small">Shown as “{PHASE_LABEL[p.phase]}” whatever month you pick. Set back to Auto to follow the calendar.</p>}
      {p.official ? (
        <div className="official on">
          <span>✓ On the Official Planting Calendar · {seed && sow ? `sow ${fmtPlantDate(sow.m, sow.w)}, plant out ` : ""}{fmtPlantDate(pm, p.plantWeek)}</span>
          <button onClick={() => edit((x) => { x.official = undefined; })}>Remove</button>
        </div>
      ) : (
        <button className="official" onClick={() => edit((x) => {
          x.official = true;
          // pin the recommended dates so the official calendar doesn't shift if defaults change
          if (!x.plantMonth && !pt.perennial) x.plantMonth = cal.plantMonths[0];
          if (x.source === "seed" && !x.sowMonth && x.plantMonth) {
            const sw = suggestedSow(pt, { m: x.plantMonth, w: x.plantWeek });
            x.sowMonth = sw.m; x.sowWeek = sw.w;
          }
        })}>＋ Add to Official Planting Calendar</button>
      )}
    </div>
  );
}

/** Edit a plant type's zone 7a timing. */
function CalendarEditor({ pt, edit }: { pt: PlantType; edit: (fn: (p: PlantType) => void) => void }) {
  const c = calendarFor(pt);
  const set = (patch: Partial<PlantCalendar>) => edit((x) => {
    const next = { ...calendarFor(x), ...patch };
    if (next.up && next.bloom) next.toBloom = Math.max(1, next.bloom - next.up);
    x.calendar = next;
  });
  const monthSel = (label: string, v: number | undefined, key: keyof PlantCalendar) => (
    <Row label={label}><Select value={v ? String(((v - 1) % 12) + 1) : ""} options={MONTH_OPTS} onChange={(s) => set({ [key]: Number(s) } as Partial<PlantCalendar>)} /></Row>
  );
  const custom = !!pt.calendar;
  return (
    <div className="plantingtime">
      <h4>Zone 7a calendar {custom && <span className="tag">edited</span>}</h4>
      <div className="monthchips" title="Months it's good to plant">
        {MONTHS.map((m, i) => {
          const on = c.plantMonths.includes(i + 1);
          return <button key={m} type="button" className={on ? "on" : ""} onClick={() => {
            const ms = on ? c.plantMonths.filter((x) => x !== i + 1) : [...c.plantMonths, i + 1].sort((a, b) => a - b);
            if (ms.length) set({ plantMonths: ms });
          }}>{m}</button>;
        })}
      </div>
      <p className="muted small">Highlighted: good months to plant.</p>
      {pt.perennial ? (
        <>
          {monthSel("Leafs out", c.up, "up")}
          {monthSel("Bloom starts", c.bloom, "bloom")}
          <Row label="Bloom lasts (mo)"><NumField value={c.bloomFor} onCommit={(v) => set({ bloomFor: Math.max(0, v ?? 0) })} /></Row>
          {!c.evergreen && monthSel("Dies back", c.down, "down")}
          <Check label="Evergreen" value={!!c.evergreen} onChange={(v) => set({ evergreen: v || undefined })} />
        </>
      ) : (
        <>
          <Row label="Months to bloom"><NumField value={c.toBloom} onCommit={(v) => set({ toBloom: Math.max(1, v ?? 1) })} /></Row>
          <Row label="Bloom lasts (mo)"><NumField value={c.bloomFor} onCommit={(v) => set({ bloomFor: Math.max(1, v ?? 1) })} /></Row>
          <Check label="Killed by frost" value={!!c.frostTender} onChange={(v) => set({ frostTender: v || undefined })} />
        </>
      )}
      <Row label="Weeks indoors from seed"><NumField value={c.indoorWeeks ?? undefined} onCommit={(v) => set({ indoorWeeks: v == null ? undefined : Math.max(0, v) })} /></Row>
      <p className="muted small">0 = sow straight outside. Blank = usually bought as a plant.</p>
      {custom && DEFAULT_CALENDARS[pt.id] && <button onClick={() => edit((x) => { x.calendar = undefined; })}>Reset to default</button>}
    </div>
  );
}

function Overview({ g, year }: { g: Garden; year: number }) {
  const areas = g.areas.filter((a) => isActive(a, year));
  const total = areas.reduce((s, a) => s + areaMetrics(a).sqIn, 0);
  const est = areas.filter((a) => a.estimated).length;
  const n = season(g, year)?.placements.length ?? 0;
  return (
    <div className="overview">
      <h3>{g.name} · {year}</h3>
      <div className="stats">
        <div><b>{areas.length}</b><span>beds</span></div>
        <div><b>{fmtSqFt(total)}</b><span>planted area</span></div>
        <div><b>{n}</b><span>plantings</span></div>
      </div>
      {est > 0 && <p className="muted">{est} beds are dashed: their size or position is still an estimate. Click one to fix its size.</p>}
      <h4>Getting around</h4>
      <ul className="help">
        <li>Drag anywhere to pan (or two-finger scroll, arrow keys, right-drag, or hold Space). Scroll or pinch to zoom, or use the + − buttons.</li>
        <li>Click a bed, structure, tree, fence or plant to select it and zoom to it. Drag a selected thing to move it. Plants can be dragged right away.</li>
        <li>Selected beds and paths show their points. Drag a + on the outline to pull out a curve; the bed panel has ready-made shapes and wavy sides.</li>
        <li>Drag plants from the <b>Plants</b> tab onto a bed.</li>
        <li>Keys: Delete, Ctrl+D duplicate, Ctrl+Z / Ctrl+Y, Esc.</li>
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- plants
const SUN_LABEL = { full: "full sun", part: "part sun", shade: "shade" } as const;
type Shelf = "mine" | "all" | CatalogGroup;

function PlantLibrary({ store, year, sel, setSel, setTab }: Props) {
  const g = store.garden;
  const [q, setQ] = useState("");
  const [shelf, setShelf] = useState<Shelf>("all");
  const [sun, setSun] = useState<"" | PlantType["sun"]>("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (p: PlantType, group = "") => (!sun || p.sun === sun) && words.every((w) => (p.name + " " + p.family + " " + group).toLowerCase().includes(w));
  const mine = new Set(g.plants.map((p) => p.id));
  const list = shelf === "mine" || shelf === "all" ? [...g.plants].filter((p) => match(p)).sort((a, b) => a.name.localeCompare(b.name)) : [];
  // catalog plants not yet in this layout, by group
  const more = shelf === "mine" ? [] : CATALOG_GROUPS.filter((gr) => shelf === "all" || shelf === gr).map((gr) => ({
    group: gr,
    items: CATALOG.filter((c) => c.group === gr && !mine.has(c.pt.id) && match(c.pt, gr)).sort((a, b) => a.pt.name.localeCompare(b.pt.name)),
  })).filter((x) => x.items.length);
  const selArea = sel?.kind === "area" ? g.areas.find((a) => a.id === sel.id) : undefined;
  const showPlant = (id: string) => {
    if (!mine.has(id)) store.commit((gg) => { ensurePlant(gg, id); });
    setSel({ kind: "plant", id }); setTab("details");
  };
  const addTo = (pt: PlantType) => {
    if (!selArea) return;
    const c = areaMetrics(selArea).center;
    const id = "p" + Math.random().toString(36).slice(2, 9);
    const n = season(g, year)?.placements.filter((p) => p.areaId === selArea.id).length ?? 0;
    store.commit((gg) => {
      ensurePlant(gg, pt.id);
      const sn = season(gg, year) ?? (gg.seasons.push({ year, placements: [] }), season(gg, year)!);
      sn.placements.push({ id, plantTypeId: pt.id, areaId: selArea.id, at: round1({ x: c.x + (n % 3) * 6, y: c.y + (n % 3) * 6 }) });
    });
  };
  return (
    <div>
      <input className="search" placeholder="Search plants or families…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="libfilters">
        <select value={shelf} onChange={(e) => setShelf(e.target.value as Shelf)} aria-label="Which plants">
          <option value="all">All plants</option>
          <option value="mine">In this layout ({g.plants.length})</option>
          {CATALOG_GROUPS.map((gr) => <option key={gr} value={gr}>{gr}</option>)}
        </select>
        <select value={sun} onChange={(e) => setSun(e.target.value as typeof sun)} aria-label="Sun">
          <option value="">Any light</option>
          <option value="full">Full sun</option>
          <option value="part">Part sun</option>
          <option value="shade">Shade</option>
        </select>
      </div>
      <p className="hint">{selArea ? <>Tap <b>+</b> to add to <b>{selArea.code} {selArea.name}</b>, or drag onto the map.</> : "Drag a plant onto the map. (Select a bed first to get + buttons, handy on a phone.)"}</p>
      {list.length > 0 && shelf === "all" && <h4 className="libhead">In this layout</h4>}
      <ul className="library">
        {list.map((p) => (
          <li key={p.id} draggable onDragStart={(e) => { e.dataTransfer.setData("text/plant", p.id); e.dataTransfer.effectAllowed = "copy"; }}>
            <i style={{ background: p.color, width: Math.min(28, 8 + p.spreadIn / 3), height: Math.min(28, 8 + p.spreadIn / 3) }} />
            <div className="lname" onClick={() => { setSel({ kind: "plant", id: p.id }); setTab("details"); }}>
              <b>{p.name}</b>
              <span>{p.family} · {fmtLen(p.spreadIn)}{p.perennial ? " · perennial" : ""}{p.climber ? " · climber" : ""}</span>
            </div>
            {selArea && <button onClick={() => addTo(p)} title={`Add to ${selArea.code}`}>+</button>}
          </li>
        ))}
      </ul>
      {more.map(({ group, items }) => (
        <div key={group}>
          <h4 className="libhead">{group} <span className="muted small">· grows in zone 7a</span></h4>
          <ul className="library">
            {items.map(({ pt: p }) => {
              const cal = calendarFor(p);
              return (
                <li key={p.id} draggable onDragStart={(e) => { e.dataTransfer.setData("text/plant", p.id); e.dataTransfer.effectAllowed = "copy"; }}>
                  <i style={{ background: p.color, width: Math.min(28, 8 + p.spreadIn / 3), height: Math.min(28, 8 + p.spreadIn / 3) }} />
                  <div className="lname" onClick={() => showPlant(p.id)} title="Add to this layout's plants and show its details">
                    <b>{p.name}</b>
                    <span>{SUN_LABEL[p.sun]} · {fmtLen(p.spreadIn)} wide, {fmtLen(p.heightIn)} tall · plant {fmtMonths(cal.plantMonths)}{p.perennial ? " · perennial" : ""}</span>
                  </div>
                  {selArea && <button onClick={() => addTo(p)} title={`Add to ${selArea.code}`}>+</button>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {!list.length && !more.length && <p className="muted">No plants match.</p>}
      <div className="btns">
        <button onClick={() => { const p = newPlantType(); store.commit((gg) => { gg.plants.push(p); }); setSel({ kind: "plant", id: p.id }); setTab("details"); }}>New plant type</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- checks
function Checks({ store, year, warnings, setSel }: Props) {
  const g = store.garden;
  const rot = warnings.filter((w) => w.kind !== "overlap").sort((a, b) => Number(b.severe) - Number(a.severe));
  const ov = warnings.filter((w) => w.kind === "overlap");
  const hasPrev = !!season(g, year - 1);
  const go = (w: Warning) => setSel({ kind: "placement", id: w.placementId });
  return (
    <div>
      <h4>Crop rotation vs {year - 1}</h4>
      {!hasPrev && <p className="muted">No {year - 1} season to compare against.</p>}
      {hasPrev && !rot.length && <p className="ok">No annual is back in soil its family used last year. 👍</p>}
      <ul className="warnlist">
        {rot.map((w, i) => (
          <li key={i} className={w.severe ? "hard" : ""} onClick={() => go(w)}>
            {w.kind === "rotation" ? "Same spot: " : "Same bed: "}{w.message}
          </li>
        ))}
      </ul>
      <p className="hint">Red = same family in the same spot, or a nightshade / squash-family crop back in last year's bed. Perennials are skipped.</p>
      <h4>Spacing ({ov.length})</h4>
      {!ov.length && <p className="ok">No crowded plants.</p>}
      <ul className="warnlist">
        {ov.map((w, i) => <li key={i} className="soft" onClick={() => go(w)}>{w.message}</li>)}
      </ul>
      <TomatoHistory g={g} year={year} />
    </div>
  );
}

function TomatoHistory({ g, year }: { g: Garden; year: number }) {
  const plants = plantMap(g);
  const fams = ["Solanaceae", "Cucurbitaceae"];
  const prev = season(g, year - 1);
  if (!prev) return null;
  return (
    <>
      <h4>Where these families grew in {year - 1}</h4>
      {fams.map((f) => {
        const codes = new Set(prev.placements.filter((p) => plants.get(p.plantTypeId)?.family === f).map((p) => g.areas.find((a) => a.id === p.areaId)?.code ?? "?"));
        return <p key={f} className="muted"><b>{f}:</b> {codes.size ? [...codes].join(", ") : "none"}</p>;
      })}
    </>
  );
}
