import { useState } from "react";
import type { Garden } from "../types";
import { clone } from "../model";
import { emptyYard, type GardenStore } from "../store";

const EMPTY = "__empty__";

/** "5 beds · 3 pots · 42 plantings" for a layout. */
export function layoutSummary(g: Garden) {
  const beds = g.areas.filter((a) => a.kind !== "pot").length;
  const pots = g.areas.length - beds;
  const plantings = g.seasons.reduce((n, s) => n + s.placements.length, 0);
  return [`${beds} bed${beds === 1 ? "" : "s"}`, pots ? `${pots} pot${pots === 1 ? "" : "s"}` : "", `${plantings} planting${plantings === 1 ? "" : "s"}`]
    .filter(Boolean).join(" · ");
}

/** Make a new layout as a copy of another one (the first layout by default), or of the empty yard. */
export function NewLayoutDialog({ store, onClose, onDone }: { store: GardenStore; onClose: () => void; onDone: (name: string) => void }) {
  const layouts = store.ws.layouts;
  const [from, setFrom] = useState(layouts[0].id);
  const [name, setName] = useState("");
  const fromName = from === EMPTY ? "the empty yard" : layouts.find((l) => l.id === from)?.name ?? "";
  const taken = layouts.some((l) => l.name.toLowerCase() === name.trim().toLowerCase());
  const create = () => {
    const n = name.trim();
    if (!n || taken) return;
    const src = layouts.find((l) => l.id === (from === EMPTY ? layouts[0].id : from))!.garden;
    store.addLayout(n, from === EMPTY ? emptyYard(src) : clone(src));
    onDone(n);
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>New layout</h3>
        <p className="small muted">A layout is a separate plan of the yard. Changing it doesn't touch your other layouts, so you can try ideas side by side and switch between them at the top.</p>
        <label className="row"><span>Name</span>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Dream Layout"
            onKeyDown={(e) => { if (e.key === "Enter") create(); }} />
        </label>
        {taken && <p className="warn small">There's already a layout with that name.</p>}
        <div className="small" style={{ margin: "10px 0 4px", fontWeight: 600 }}>Start from</div>
        <div className="layoutpick">
          {layouts.map((l) => (
            <label key={l.id} className={from === l.id ? "on" : ""}>
              <input type="radio" name="from" checked={from === l.id} onChange={() => setFrom(l.id)} />
              <span><b>A copy of {l.name}</b><span className="muted small">{layoutSummary(l.garden)}</span></span>
            </label>
          ))}
          <label className={from === EMPTY ? "on" : ""}>
            <input type="radio" name="from" checked={from === EMPTY} onChange={() => setFrom(EMPTY)} />
            <span><b>The empty yard</b><span className="muted small">House, fences, trees and your plant list. No beds, paths or plantings.</span></span>
          </label>
        </div>
        <div className="modal-actions">
          <span style={{ flex: 1 }} />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!name.trim() || taken} onClick={create}>Create from {fromName}</button>
        </div>
      </div>
    </div>
  );
}

/** Rename, reorder, copy and delete layouts. */
export function ManageLayoutsDialog({ store, onClose, onNew }: { store: GardenStore; onClose: () => void; onNew: () => void }) {
  const layouts = store.ws.layouts;
  const [names, setNames] = useState<Record<string, string>>({});
  const rename = (id: string) => {
    const n = names[id]?.trim();
    if (n && n !== layouts.find((l) => l.id === id)?.name) store.renameLayout(id, n);
    setNames((m) => { const r = { ...m }; delete r[id]; return r; });
  };
  const copyName = (base: string) => {
    for (let i = 1; ; i++) {
      const n = i === 1 ? `${base} (copy)` : `${base} (copy ${i})`;
      if (!layouts.some((l) => l.name === n)) return n;
    }
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>Layouts</h3>
        <div className="layoutlist">
          {layouts.map((l, i) => (
            <div key={l.id} className={"layoutrow" + (l.id === store.activeId ? " on" : "")}>
              <div className="lname">
                <input value={names[l.id] ?? l.name} aria-label="Layout name"
                  onChange={(e) => setNames((m) => ({ ...m, [l.id]: e.target.value }))}
                  onBlur={() => rename(l.id)} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
                <span className="muted small">{l.id === store.activeId ? "Open now · " : ""}{layoutSummary(l.garden)}</span>
              </div>
              <div className="lbtns">
                {l.id !== store.activeId && <button onClick={() => { store.switchLayout(l.id); onClose(); }}>Open</button>}
                <button title="Make a copy of this layout" onClick={() => store.addLayout(copyName(l.name), clone(l.garden))}>Copy</button>
                <button title="Move up" disabled={i === 0} onClick={() => store.moveLayout(l.id, -1)}>↑</button>
                <button title="Move down" disabled={i === layouts.length - 1} onClick={() => store.moveLayout(l.id, 1)}>↓</button>
                <button title="Delete this layout" disabled={layouts.length === 1}
                  onClick={() => { if (confirm(`Delete the layout “${l.name}”? Your other layouts aren't affected. (If you sync, GitHub keeps it in the file's history.)`)) store.deleteLayout(l.id); }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
        <div className="modal-actions">
          <button onClick={onNew}>+ New layout</button>
          <span style={{ flex: 1 }} />
          <button onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
