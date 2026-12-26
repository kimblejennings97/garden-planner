import { Suspense, lazy, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type View } from "./components/Canvas";
import { Panel, type Tab } from "./components/Panel";
import { AreaTable } from "./components/AreaTable";
import { seedGarden, patchedOnLoad, useGarden } from "./store";
import { migrate, PATCH_BASE } from "./migrations";
import type { Garden, Selection } from "./types";
import { AddItems } from "./components/AddItems";
import { addItem, addItemSet, setsOnPorch } from "./items";
import { transformSel, selPoints, checks, copyPerennialsForward, deleteSel, duplicateSel, ensureSeason, selNodes, setSelNodes, uid, addPotAt } from "./model";
import { bbox, rectNodes, round1, snapPt } from "./geometry";
import { exportPng } from "./exportPng";
import { SunBar, initialSun, parseDay, sunDateOf, type SunState } from "./components/SunBar";
import { areaSunHours, dayShadows, shadows, sunAt } from "./sun";
import { MONTHS_LONG } from "./calendar";
import { CalendarView } from "./components/CalendarView";
import { useSync } from "./sync";
import { SyncButton, SyncDialog } from "./components/SyncDialog";
import { ManageLayoutsDialog, NewLayoutDialog } from "./components/Layouts";

// three.js is big: load the 3D view only when it's opened
const View3D = lazy(() => import("./components/View3D"));

export default function App() {
  const store = useGarden();
  const g = store.garden;
  const sync = useSync(store);
  const [showSync, setShowSync] = useState(false);
  const [layoutDlg, setLayoutDlg] = useState<"" | "new" | "manage">("");
  const years = g.seasons.map((s) => s.year);
  // open on the latest year that has plantings
  const [year, setYear] = useState(() => Math.max(2026, ...g.seasons.filter((s) => s.placements.length).map((s) => s.year)));
  const [sel, setSelRaw] = useState<Selection | null>(null);
  const [tab, setTab] = useState<Tab>("details");
  const [snapOn, setSnapOn] = useState(true);
  const [showTable, setShowTable] = useState(false);
  const [view, setView] = useState<View>({ tx: 20, ty: 20, s: 0.5 });
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [toast, setToast] = useState("");
  const [mode3d, setMode3d] = useState(false);
  const [showCal, setShowCal] = useState(false);
  const [showItems, setShowItems] = useState(false);
  // plants are shown in their phase for this month
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const stepMonth = (d: number) => setMonth((m) => ((m - 1 + d + 12) % 12) + 1);
  const glRef = useRef<HTMLCanvasElement | null>(null);

  // selecting something flies the view to it (2D and 3D), unless turned off
  const [autoZoom, setAutoZoom] = useState(() => localStorage.getItem("garden-planner:auto-zoom") !== "off");
  useEffect(() => { localStorage.setItem("garden-planner:auto-zoom", autoZoom ? "on" : "off"); }, [autoZoom]);
  const autoZoomRef = useRef(autoZoom);
  autoZoomRef.current = autoZoom;
  const [zoomTick, setZoomTick] = useState(0);
  const setSel = useCallback((s: Selection | null, opts?: { zoom?: boolean }) => {
    setSelRaw(s);
    if (s && s.kind !== "plant" && opts?.zoom !== false && autoZoomRef.current) setZoomTick((t) => t + 1);
    if (s && s.kind !== "plant") setTab((t) => (t === "plants" && s.kind !== "area" ? "details" : t === "checks" ? "checks" : t));
  }, []);
  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(""), 2500); };

  /** Open another layout: same year and month if it has them, nothing selected. */
  const openLayout = (id: string) => {
    store.switchLayout(id);
    setSel(null);
  };
  // the year picker follows the open layout's seasons
  useEffect(() => {
    if (!g.seasons.some((s) => s.year === year) && g.seasons.length) setYear(Math.max(...g.seasons.map((s) => s.year)));
  }, [store.activeId]); // eslint-disable-line react-hooks/exhaustive-deps

  const warnings = useMemo(() => checks(g, year), [g, year]);
  // ---- sun & shade ----
  const [sun, setSunRaw] = useState<SunState>(initialSun);
  const setSun = useCallback((fn: (s: SunState) => SunState) => setSunRaw(fn), []);
  const sunDate = useMemo(() => sunDateOf(sun), [sun]);
  // picking a date on the sun bar moves the plant month with it
  useEffect(() => { if (sun.on) setMonth(sunDate.getMonth() + 1); }, [sun.on, sun.day]); // eslint-disable-line react-hooks/exhaustive-deps
  const sunPos = useMemo(() => sunAt(g, sunDate), [g.site, sunDate]); // eslint-disable-line react-hooks/exhaustive-deps
  const shades = useMemo(() => (sun.on ? shadows(g, sunPos, sunDate) : []), [sun.on, g, sunPos, sunDate]);
  // the all-day sums are heavier: compute them from a deferred copy so dragging stays smooth
  const gLazy = useDeferredValue(g);
  const sunDay = useMemo(() => (sun.on && sun.heat ? dayShadows(gLazy, parseDay(sun.day)) : null), [sun.on, sun.heat, sun.day, gLazy]);
  const areaSun = useMemo(() => (sunDay ? areaSunHours(gLazy, year, sunDay) : null), [sunDay, gLazy, year]);

  const seedRev = seedGarden().seedRevision ?? 0;
  // only gardens from before data updates were patches need the old replace-everything banner
  const seedOutdated = (g.seedRevision ?? 0) < Math.min(seedRev, PATCH_BASE);
  useEffect(() => { if (patchedOnLoad.length) { flash("Updated: " + patchedOnLoad.join("; ")); patchedOnLoad.length = 0; } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const fit = useCallback(() => {
    const el = svgRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const W = g.lot.width + 160, H = g.lot.depth + 40;
    const s = Math.min(r.width / W, r.height / H) * 0.96;
    setView({ s, tx: (r.width - g.lot.width * s) / 2 - 60 * s, ty: (r.height - g.lot.depth * s) / 2 });
  }, [g.lot.width, g.lot.depth]);
  useEffect(() => { fit(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- smooth 2D view moves ----
  const anim = useRef(0);
  const viewNow = useRef(view);
  viewNow.current = view;
  const flyTo = useCallback((to: View) => {
    cancelAnimationFrame(anim.current);
    const from = viewNow.current, t0 = performance.now(), dur = 380;
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - t, 3);
      // zoom in log space so the scale change feels even
      const s = Math.exp(Math.log(from.s) + (Math.log(to.s) - Math.log(from.s)) * e);
      // keep the point under the screen centre on a straight line
      const el = svgRef.current, r = el ? el.getBoundingClientRect() : { width: 0, height: 0 };
      const cx = r.width / 2, cy = r.height / 2;
      const w0 = { x: (cx - from.tx) / from.s, y: (cy - from.ty) / from.s }, w1 = { x: (cx - to.tx) / to.s, y: (cy - to.ty) / to.s };
      const wx = w0.x + (w1.x - w0.x) * e, wy = w0.y + (w1.y - w0.y) * e;
      setView({ s, tx: cx - wx * s, ty: cy - wy * s });
      if (t < 1) anim.current = requestAnimationFrame(step);
    };
    anim.current = requestAnimationFrame(step);
  }, []);
  /** Centre the plan on the selection, zoomed so it fills about half the screen (at least ~10 ft shown). */
  const zoomToSel = useCallback(() => {
    const el = svgRef.current;
    if (!el || !sel) return;
    const pts = selPoints(store.ref.current, sel, year);
    if (!pts.length) return;
    const b = bbox(pts), r = el.getBoundingClientRect();
    const size = Math.max(b.w, b.h, 120);
    const s = Math.min(8, Math.max(0.15, (Math.min(r.width, r.height) * 0.55) / size));
    const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    flyTo({ s, tx: r.width / 2 - c.x * s, ty: r.height / 2 - c.y * s });
  }, [sel, year, store.ref, flyTo]);
  useEffect(() => { if (zoomTick && !mode3d) zoomToSel(); }, [zoomTick]); // eslint-disable-line react-hooks/exhaustive-deps
  /** The user moving the view stops any fly-to in progress. */
  const userView = useCallback((v: View) => { cancelAnimationFrame(anim.current); setView(v); }, []);
  const zoomBy = (k: number) => {
    const el = svgRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect(), v = viewNow.current, cx = r.width / 2, cy = r.height / 2;
    const s = Math.min(20, Math.max(0.05, v.s * k));
    flyTo({ s, tx: cx - ((cx - v.tx) / v.s) * s, ty: cy - ((cy - v.ty) / v.s) * s });
  };

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
      else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); store.redo(); }
      else if (mod && e.key.toLowerCase() === "d" && sel) {
        e.preventDefault();
        let ns: Selection | null = null;
        store.commit((gg) => { ns = duplicateSel(gg, sel, year); });
        if (ns) setSel(ns);
      } else if ((e.key === "Delete" || e.key === "Backspace") && sel) {
        e.preventDefault();
        const info = sel.node != null ? selNodes(store.ref.current, sel) : null;
        if (info && sel.node != null) {
          const i = sel.node;
          if (info.nodes.length > (info.closed ? 3 : 2)) store.commit((gg) => setSelNodes(gg, sel, info.nodes.filter((_, k) => k !== i)));
          setSelRaw({ ...sel, node: undefined });
        } else {
          store.commit((gg) => { deleteSel(gg, sel, year); });
          setSel(null);
        }
      } else if (e.key === "Escape") setSel(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sel, year, store, setSel]);

  const viewCenter = () => {
    const r = svgRef.current!.getBoundingClientRect();
    return snapPt({ x: (r.width / 2 - view.tx) / view.s, y: (r.height / 2 - view.ty) / view.s }, 12);
  };

  const addBed = () => {
    const c = viewCenter();
    const id = uid("a");
    store.commit((gg) => {
      gg.areas.push({ id, code: "new", name: "New bed", kind: "in_ground", shape: rectNodes(c.x - 24, c.y - 48, 48, 96), activeFrom: year });
    });
    setSel({ kind: "area", id }); setTab("details");
  };
  const addPot = () => {
    const c = viewCenter();
    let id = "";
    store.commit((gg) => { id = addPotAt(gg, year, c).id; });
    setSel({ kind: "area", id }); setTab("details");
  };
  const addPath = () => {
    const c = viewCenter();
    const id = uid("w");
    store.commit((gg) => {
      gg.paths.push({
        id, name: "Stepping stones", kind: "stepping_stones", widthIn: 24, stoneSizeIn: 16, spacingIn: 24, activeFrom: year,
        centerline: [
          { p: round1({ x: c.x - 72, y: c.y }), out: round1({ x: c.x - 24, y: c.y - 48 }) },
          { p: round1({ x: c.x + 72, y: c.y }), in: round1({ x: c.x + 24, y: c.y + 48 }) },
        ],
      });
    });
    setSel({ kind: "path", id }); setTab("details");
  };
  const addTree = () => {
    const c = viewCenter();
    const id = uid("t");
    store.commit((gg) => { gg.trees.push({ id, name: "New tree", trunk: c, canopyRadius: 96, canopyHeight: 240, deciduous: true, estimated: true }); });
    setSel({ kind: "tree", id }); setTab("details");
  };

  const addWater = () => {
    const c = viewCenter();
    const id = uid("h");
    store.commit((gg) => { (gg.water ??= []).push({ id, kind: "drip", label: "New water line", points: [{ x: c.x - 60, y: c.y }, { x: c.x + 60, y: c.y }] }); });
    setSel({ kind: "water", id }); setTab("details");
  };

  const addYear = () => {
    const ny = Math.max(...years) + 1;
    store.commit((gg) => { ensureSeason(gg, ny); });
    setYear(ny);
  };
  const copyForward = () => {
    let n = 0;
    store.commit((gg) => { n = copyPerennialsForward(gg, year); });
    flash(n ? `Copied ${n} perennial plantings into ${year + 1}` : `Nothing new to copy into ${year + 1}`);
    setYear(year + 1);
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(g, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const slug = store.layout.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "garden";
    Object.assign(document.createElement("a"), { href: url, download: `${slug}-${new Date().toISOString().slice(0, 10)}.json` }).click();
    URL.revokeObjectURL(url);
  };
  const importJson = async (f: File) => {
    try {
      const data = JSON.parse(await f.text()) as Garden;
      if (!data.lot || !Array.isArray(data.areas) || !Array.isArray(data.seasons)) throw new Error("Not a garden file");
      migrate(data);
      // a file comes in as a layout of its own, so nothing you have is overwritten
      const base = f.name.replace(/\.json$/i, "");
      let name = base;
      for (let i = 2; store.ws.layouts.some((l) => l.name === name); i++) name = `${base} (${i})`;
      store.addLayout(name, data);
      setSel(null);
      if (data.seasons.length) setYear(Math.max(...data.seasons.map((s) => s.year)));
      flash(`Imported ${f.name} as the layout “${name}”`);
    } catch (err) {
      alert("Couldn't import: " + (err as Error).message);
    }
  };

  return (
    <div className="app">
      <header className="toolbar">
        <h1>🌱 Garden Planner</h1>
        <div className="group layoutgroup">
          <select value={store.activeId} onChange={(e) => openLayout(e.target.value)} title="Which layout you're looking at and editing" aria-label="Layout">
            {store.ws.layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
          <button onClick={() => setLayoutDlg("new")} title="Start a new layout from a copy of one of your layouts">+ Layout</button>
          <button onClick={() => setLayoutDlg("manage")} title="Rename, copy, reorder or delete layouts">✎</button>
        </div>
        <div className="group">
          <select value={year} onChange={(e) => { setYear(Number(e.target.value)); setSel(null); }}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button onClick={addYear} title="Add next year">+ Year</button>
          <span className="monthpick" title="Plants are shown as they look in this month">
            <button onClick={() => stepMonth(-1)} aria-label="Previous month">‹</button>
            <select value={month} onChange={(e) => setMonth(Number(e.target.value))} aria-label="Month">
              {MONTHS_LONG.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
            <button onClick={() => stepMonth(1)} aria-label="Next month">›</button>
          </span>
          <button onClick={copyForward} title={`Copy perennials from ${year} into ${year + 1}`}>Perennials → {year + 1}</button>
        </div>
        <div className="group">
          <button onClick={addBed}>+ Bed</button>
          <button onClick={addPot} title="A pot you can plant in: set its size and colour">+ Pot</button>
          <button onClick={addPath}>+ Stone path</button>
          <button onClick={addTree}>+ Tree</button>
          <button onClick={addWater}>+ Water line</button>
          <button onClick={() => setShowItems(true)} title="Try porch furniture and sheds in the yard">+ Furniture &amp; sheds</button>
        </div>
        <div className="group">
          <button onClick={store.undo} title="Undo (Ctrl+Z)">↶</button>
          <button onClick={store.redo} title="Redo (Ctrl+Y)">↷</button>
          <label className="check"><input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} /> Snap 6″</label>
          <label className="check" title="Selecting something zooms in and centres on it"><input type="checkbox" checked={autoZoom} onChange={(e) => setAutoZoom(e.target.checked)} /> Zoom to selection</label>
          <button className={mode3d ? "on" : ""} onClick={() => setMode3d((v) => !v)} title="Switch between the 2D plan and the 3D view">{mode3d ? "2D" : "3D"}</button>
          {!mode3d && <button onClick={fit}>Fit</button>}
          <button onClick={() => setShowTable((v) => !v)}>Table</button>
          <button className={showCal ? "on" : ""} onClick={() => setShowCal((v) => !v)} title="What to plant now, and the Official Planting Calendar">📅 Calendar</button>
          <button className={sun.on ? "on" : ""} onClick={() => setSun((s) => ({ ...s, on: !s.on, playing: false }))}>☀ Sun</button>
        </div>
        <div className="group">
          <SyncButton sync={sync} onClick={() => setShowSync(true)} />
          <button onClick={exportJson}>Export</button>
          <button onClick={() => fileRef.current?.click()}>Import</button>
          <button onClick={() => {
            if (mode3d && glRef.current) {
              Object.assign(document.createElement("a"), { href: glRef.current.toDataURL("image/png"), download: `garden-3d-${year}.png` }).click();
            } else if (svgRef.current) exportPng(svgRef.current, `garden-${year}.png`);
          }}>PNG</button>
          <button onClick={() => { if (confirm(`Replace the layout “${store.layout.name}” with the original seed data? Your other layouts aren't touched. (You can undo this.)`)) { store.replace(seedGarden()); setSel(null); } }}>Reset</button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importJson(f); e.target.value = ""; }} />
        </div>
      </header>
      <main className="main">
        <div className="stage">
          {mode3d && (
            <Suspense fallback={<div className="loading3d">Loading 3D…</div>}>
              <View3D g={g} year={year} month={month} sel={sel} setSel={setSel} sunPos={sun.on ? sunPos : null} sunDate={sun.on ? sunDate : new Date(year, month - 1, 15, 10)} areaSun={areaSun} canvasRef={glRef} zoomTick={zoomTick}
                snap={snapOn} onMoveItem={(id, d) => store.commit((gg) => transformSel(gg, { kind: "structure", id }, year, (p) => ({ x: p.x + d.x, y: p.y + d.y })))} />
            </Suspense>
          )}
          <div className={mode3d ? "hidden2d" : "stage2d"}>
          <Canvas store={store} year={year} sel={sel} setSel={setSel} snap={snapOn ? 6 : 0} warnings={warnings} view={view} setView={userView} svgRef={svgRef}
            shades={shades} sunPos={sun.on ? sunPos : null} areaSun={areaSun} month={month} />
          </div>
          {!mode3d && (
            <div className="zoombtns">
              <button onClick={() => zoomBy(1.5)} title="Zoom in (or scroll / pinch)" aria-label="Zoom in">+</button>
              <button onClick={() => zoomBy(1 / 1.5)} title="Zoom out" aria-label="Zoom out">−</button>
              <button onClick={() => { if (sel) zoomToSel(); }} disabled={!sel} title="Zoom to the selected thing" aria-label="Zoom to selection">◎</button>
              <button onClick={fit} title="Show the whole yard" aria-label="Fit the yard">⤢</button>
            </div>
          )}
          {sun.on && <SunBar g={g} sun={sun} setSun={setSun} pos={sunPos} />}
          {showTable && <AreaTable g={g} year={year} sel={sel} setSel={setSel} onClose={() => setShowTable(false)} areaSun={areaSun} sunDay={sun.day} />}
          {showCal && <CalendarView store={store} year={year} month={month} setMonth={setMonth} sel={sel} setSel={setSel} onClose={() => setShowCal(false)}
            onShowPlant={(id) => { setSelRaw({ kind: "plant", id }); setTab("details"); }} />}
          {toast && <div className="toast">{toast}</div>}
          {sync.status.kind === "conflict" && (
            <div className="banner">
              {sync.status.firstTime
                ? "GitHub already has saved layouts, and this device has its own. Which set should both devices use?"
                : "Your layouts were changed on another device while this one had unsynced changes. Which copy should win?"}
              <button onClick={() => void sync.resolve("cloud")}>Use the GitHub copy</button>
              <button onClick={() => { if (confirm("Replace the copy on GitHub with this device's layouts? (GitHub keeps the old version in its history.)")) void sync.resolve("mine"); }}>Use this device's copy</button>
            </div>
          )}
          {showSync && <SyncDialog sync={sync} onClose={() => setShowSync(false)} />}
          {showItems && <AddItems hasSet={setsOnPorch(g)} onClose={() => setShowItems(false)}
            onItem={(item) => {
              let id = "";
              store.commit((gg) => { id = addItem(gg, item, viewCenter()); });
              setShowItems(false); setSel({ kind: "structure", id }); setTab("details");
            }}
            onSet={(set, replace) => {
              let ids: string[] = [];
              store.commit((gg) => { ids = addItemSet(gg, set, viewCenter(), replace); });
              setShowItems(false); setSel({ kind: "structure", id: ids[0] }); setTab("details");
            }} />}
          {layoutDlg === "new" && <NewLayoutDialog store={store} onClose={() => setLayoutDlg("")} onDone={(n) => { setLayoutDlg(""); setSel(null); flash(`Created “${n}”. Your other layouts are unchanged.`); }} />}
          {layoutDlg === "manage" && <ManageLayoutsDialog store={store} onClose={() => setLayoutDlg("")} onNew={() => setLayoutDlg("new")} />}
          {seedOutdated && (
            <div className="banner">
              Your saved garden is from before updates could be merged in. Load the current version (replaces your copy), or keep yours as it is.
              <button onClick={() => { store.replace(seedGarden()); setSel(null); flash("Loaded the updated seed data"); }}>Load update</button>
              <button onClick={() => store.commit((gg) => { gg.seedRevision = seedRev; })}>Keep mine</button>
            </div>
          )}
        </div>
        <Panel store={store} year={year} month={month} setMonth={setMonth} sel={sel} setSel={setSel} warnings={warnings} tab={tab} setTab={setTab} areaSun={areaSun} sunDay={sunDay} sunDayLabel={sun.day} />
      </main>
    </div>
  );
}
