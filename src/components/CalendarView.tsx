import { useState } from "react";
import type { Placement, PlantType, Selection } from "../types";
import type { GardenStore } from "../store";
import { plantMap, season } from "../model";
import { MONTHS, MONTHS_LONG, bloomMonths, calendarFor, fmtMonths, fmtPlantDate, plantMonthOf, sowOf, suggestedSow, type MW } from "../calendar";
import { PhaseLegend, PhaseStrip } from "./PhaseStrip";
import { PlantNow } from "./PlantNow";

type Row = { p: Placement; pt: PlantType; bed: string; when?: number; sow?: MW };
type Task = "sow" | "plant_out" | "buy";
const TASK_LABEL: Record<Task, string> = { sow: "🌱 Sow indoors", plant_out: "⤴ Plant out", buy: "🪴 Buy & plant" };

/** The Official Planting Calendar: what to plant each month, and how each official planting runs through the year. */
export function CalendarView({ store, year, month, setMonth, sel, setSel, onClose, onShowPlant }: {
  store: GardenStore; year: number; month: number; setMonth: (m: number) => void;
  sel: Selection | null; setSel: (s: Selection) => void; onClose: () => void; onShowPlant: (id: string) => void;
}) {
  const g = store.garden;
  const [drafts, setDrafts] = useState(false);
  const [view, setView] = useState<"now" | "official">("now");
  const plants = plantMap(g);
  const areas = new Map(g.areas.map((a) => [a.id, a]));
  const all = season(g, year)?.placements ?? [];
  const official = all.filter((p) => p.official);
  const shown = drafts ? all : official;

  const rows: Row[] = shown.flatMap((p) => {
    const pt = plants.get(p.plantTypeId);
    if (!pt) return [];
    return [{ p, pt, bed: areas.get(p.areaId)?.code ?? "—", when: plantMonthOf(p, pt), sow: sowOf(p, pt) }];
  }).sort((a, b) => (a.when ?? 0) - (b.when ?? 0) || (a.p.plantWeek ?? 0) - (b.p.plantWeek ?? 0) || a.pt.name.localeCompare(b.pt.name) || a.bed.localeCompare(b.bed, undefined, { numeric: true }));

  // "to do" list: plantings grouped by month, same plant + bed + week merged
  const byMonth = new Map<number, { key: string; r: Row; n: number; task: Task; week?: number }[]>();
  const addTask = (m: number, task: Task, week: number | undefined, r: Row) => {
    const list = byMonth.get(m) ?? [];
    const key = `${task}|${r.pt.id}|${task === "sow" ? "" : r.bed}|${week ?? ""}|${r.p.official ? 1 : 0}`;
    const hit = list.find((x) => x.key === key);
    if (hit) hit.n += r.p.count ?? 1;
    else list.push({ key, r, n: r.p.count ?? 1, task, week });
    byMonth.set(m, list);
  };
  for (const r of rows) {
    if (!r.when) continue;
    const seed = r.p.source === "seed";
    if (seed && r.sow && (r.sow.m !== r.when || r.sow.w !== r.p.plantWeek)) addTask(r.sow.m, "sow", r.sow.w, r);
    addTask(r.when, seed ? "plant_out" : "buy", r.p.plantWeek, r);
  }
  const ORDER: Task[] = ["sow", "buy", "plant_out"];
  for (const list of byMonth.values()) list.sort((a, b) => ORDER.indexOf(a.task) - ORDER.indexOf(b.task) || (a.week ?? 0) - (b.week ?? 0));
  const established = rows.filter((r) => !r.when);
  const isSel = (id: string) => sel?.kind === "placement" && sel.id === id;
  const pick = (p: Placement) => setSel({ kind: "placement", id: p.id });

  const addAll = () => {
    const n = all.length - official.length;
    if (!n || !confirm(`Add all ${n} remaining ${year} plantings to the Official Planting Calendar?`)) return;
    store.commit((gg) => {
      for (const p of season(gg, year)?.placements ?? []) {
        if (p.official) continue;
        const pt = gg.plants.find((x) => x.id === p.plantTypeId);
        p.official = true;
        if (pt && !p.plantMonth && !pt.perennial) p.plantMonth = calendarFor(pt).plantMonths[0];
        if (pt && p.source === "seed" && !p.sowMonth && p.plantMonth) {
          const sw = suggestedSow(pt, { m: p.plantMonth, w: p.plantWeek });
          p.sowMonth = sw.m; p.sowWeek = sw.w;
        }
      }
    });
  };

  return (
    <div className="table-wrap calendar">
      <div className="table-head">
        <div className="seg calseg">
          <button type="button" className={view === "now" ? "on" : ""} onClick={() => setView("now")}>What to plant now</button>
          <button type="button" className={view === "official" ? "on" : ""} onClick={() => setView("official")}>📅 Official calendar · {year}</button>
        </div>
        {view === "official" && <span className="muted">{official.length} of {all.length} plantings</span>}
        <span style={{ flex: 1 }} />
        {view === "official" && <label className="check"><input type="checkbox" checked={drafts} onChange={(e) => setDrafts(e.target.checked)} /> Show drafts too</label>}
        {view === "official" && official.length < all.length && <button onClick={addAll}>Add all {year}</button>}
        <button onClick={onClose}>Close</button>
      </div>
      {view === "now" ? (
        <div className="table-scroll"><PlantNow g={g} year={year} month={month} setMonth={setMonth} onShowPlant={onShowPlant} /></div>
      ) : (
      <div className="table-scroll">
        {!rows.length ? (
          <p className="empty">
            Nothing on the official calendar for {year} yet. Click a plant on the map, set when it goes in, then press
            <b> ＋ Add to Official Planting Calendar</b>. Tick “Show drafts too” to see every planting.
          </p>
        ) : (
          <>
            <div className="todo">
              {MONTHS.map((_, i) => {
                const m = i + 1;
                const list = byMonth.get(m) ?? [];
                return (
                  <div key={m} className={"todo-month" + (m === month ? " now" : "") + (list.length ? "" : " empty")} onClick={() => setMonth(m)}>
                    <h5>{MONTHS_LONG[i]}</h5>
                    {ORDER.map((task) => {
                      const items = list.filter((x) => x.task === task);
                      if (!items.length) return null;
                      return (
                        <div key={task} className={"todo-group " + task}>
                          <div className="todo-task">{TASK_LABEL[task]}</div>
                          {items.map(({ key, r, n, week }) => (
                            <div key={key} className={"todo-item" + (r.p.official ? "" : " draft") + (isSel(r.p.id) ? " on" : "")}
                              onClick={(e) => { e.stopPropagation(); pick(r.p); setMonth(m); }}>
                              <i className="dot" style={{ background: r.pt.color }} />
                              {r.pt.name}{n > 1 ? ` ×${n}` : ""} <span className="muted">{task === "sow" ? "" : `· ${r.bed}`}{week ? ` · wk ${week}` : ""}</span>
                            </div>
                          ))}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
            {established.length > 0 && (
              <p className="muted small" style={{ padding: "0 12px" }}>
                Already established (perennials, no planting needed): {[...new Set(established.map((r) => r.pt.name))].join(", ")}
              </p>
            )}
            <table className="timeline">
              <thead>
                <tr>
                  <th>Plant</th><th>Bed</th><th>Sow → plant</th>
                  <th className="months">{MONTHS.map((m, i) => (
                    <span key={m} className={i + 1 === month ? "now" : ""} onClick={() => setMonth(i + 1)}>{m[0]}</span>
                  ))}</th>
                  <th>Blooms / harvest</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.p.id} className={(isSel(r.p.id) ? "on" : "") + (r.p.official ? "" : " draft")} onClick={() => pick(r.p)}>
                    <td><i className="dot" style={{ background: r.pt.color }} />{r.pt.name}{r.p.count && r.p.count > 1 ? ` ×${r.p.count}` : ""}{!r.p.official && <span className="tag">draft</span>}</td>
                    <td>{r.bed}</td>
                    <td>{r.when
                      ? <>{r.p.source === "seed" && r.sow ? <span className="sowdate">🌱 {fmtPlantDate(r.sow.m, r.sow.w).replace(/^(\w{3})\w*/, "$1")} → </span> : "🪴 "}{fmtPlantDate(r.when, r.p.plantWeek).replace(/^(\w{3})\w*/, "$1")}</>
                      : <span className="muted">established</span>}</td>
                    <td><PhaseStrip p={r.p} pt={r.pt} month={month} onMonth={setMonth} compact /></td>
                    <td>{fmtMonths(bloomMonths(r.p, r.pt))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <PhaseLegend />
          </>
        )}
      </div>
      )}
    </div>
  );
}
