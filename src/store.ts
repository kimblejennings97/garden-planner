import { useCallback, useEffect, useRef, useState } from "react";
import seed from "./data/garden-2026.json";
import type { Garden, Layout, Workspace } from "./types";
import { clone, uid } from "./model";
import { migrate } from "./migrations";

/** Before layouts: a single garden. Still read once to make the first layout (and left alone as a backup). */
const OLD_KEY = "garden-planner:v1";
const KEY = "garden-planner:layouts";
/** Which layout this device has open. Not synced: each device can look at a different one. */
const ACTIVE_KEY = "garden-planner:active-layout";
export const seedGarden = () => clone(seed as unknown as Garden);

export const FIRST_LAYOUT_ID = "current";
export const FIRST_LAYOUT_NAME = "Current Layout";

export const isGarden = (x: unknown): x is Garden => {
  const g = x as Garden;
  return !!g && typeof g === "object" && !!g.lot && Array.isArray(g.areas) && Array.isArray(g.seasons);
};
export const isWorkspace = (x: unknown): x is Workspace => {
  const w = x as Workspace;
  return !!w && w.format === "garden-planner-layouts" && Array.isArray(w.layouts) && w.layouts.length > 0 && w.layouts.every((l) => l.id && isGarden(l.garden));
};
export const workspaceOf = (layouts: Layout[]): Workspace => ({ format: "garden-planner-layouts", version: 1, layouts });

/**
 * Read a saved or synced file: the layouts file, or an older single-garden file (which becomes the
 * "Current Layout"). Every layout gets the app's data updates. `null` if it's neither.
 * `changed` is true when the result differs from the file (patched, or converted from one garden).
 */
export function readWorkspace(x: unknown): { ws: Workspace; notes: string[]; changed: boolean } | null {
  if (isGarden(x)) {
    const notes = migrate(x);
    return { ws: workspaceOf([{ id: FIRST_LAYOUT_ID, name: FIRST_LAYOUT_NAME, garden: x }]), notes, changed: true };
  }
  if (!isWorkspace(x)) return null;
  const notes: string[] = [];
  for (const l of x.layouts) for (const n of migrate(l.garden)) if (!notes.includes(n)) notes.push(n);
  return { ws: x, notes, changed: notes.length > 0 };
}

/** Notes of the data updates applied to the saved layouts when the app opened (shown once). */
export let patchedOnLoad: string[] = [];

function load(): Workspace {
  for (const key of [KEY, OLD_KEY]) {
    try {
      const raw = localStorage.getItem(key);
      const r = raw ? readWorkspace(JSON.parse(raw)) : null;
      if (r) { patchedOnLoad = r.notes; return r.ws; }
    } catch { /* try the next */ }
  }
  return workspaceOf([{ id: FIRST_LAYOUT_ID, name: FIRST_LAYOUT_NAME, garden: seedGarden() }]);
}

/** A copy of a garden with only the yard itself: house, fence, trees and the plant list, no beds or plantings. */
export function emptyYard(g: Garden): Garden {
  const e = clone(g);
  e.areas = [];
  e.paths = [];
  e.water = [];
  e.seasons = e.seasons.map((s) => ({ ...s, placements: [] }));
  return e;
}

interface History { past: Garden[]; future: Garden[] }

/**
 * All layouts, with the open one editable and undo/redo kept per layout.
 * - `commit(fn)`: one undoable change to the open layout. `fn` gets a fresh copy to mutate.
 * - `live(fn)`: change during a drag; call `checkpoint()` once when the drag starts moving.
 */
export function useGarden() {
  const [ws, setWs] = useState<Workspace>(load);
  const [activeId, setActiveId] = useState<string>(() => {
    const id = localStorage.getItem(ACTIVE_KEY);
    return id && ws.layouts.some((l) => l.id === id) ? id : ws.layouts[0].id;
  });
  const active = ws.layouts.find((l) => l.id === activeId) ?? ws.layouts[0];
  const garden = active.garden;
  const wsRef = useRef(ws);
  const activeRef = useRef(active.id);
  const ref = useRef(garden);
  const hist = useRef(new Map<string, History>());
  const h = () => {
    let x = hist.current.get(activeRef.current);
    if (!x) hist.current.set(activeRef.current, (x = { past: [], future: [] }));
    return x;
  };

  const setAll = useCallback((next: Workspace, id: string) => {
    if (!next.layouts.some((l) => l.id === id)) id = next.layouts[0].id;
    wsRef.current = next;
    activeRef.current = id;
    ref.current = next.layouts.find((l) => l.id === id)!.garden;
    setWs(next);
    setActiveId(id);
  }, []);
  /** Put `g` in as the open layout's garden. */
  const set = useCallback((g: Garden) => {
    const id = activeRef.current;
    setAll(workspaceOf(wsRef.current.layouts.map((l) => (l.id === id ? { ...l, garden: g } : l))), id);
  }, [setAll]);
  const push = useCallback(() => {
    const x = h();
    x.past.push(ref.current);
    if (x.past.length > 200) x.past.shift();
    x.future = [];
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const commit = useCallback((fn: (g: Garden) => void) => {
    const next = clone(ref.current);
    fn(next);
    push();
    set(next);
  }, [push, set]);

  const live = useCallback((fn: (g: Garden) => void) => {
    const next = clone(ref.current);
    fn(next);
    set(next);
  }, [set]);

  const undo = useCallback(() => {
    const x = h();
    const p = x.past.pop();
    if (!p) return;
    x.future.push(ref.current);
    set(p);
  }, [set]); // eslint-disable-line react-hooks/exhaustive-deps
  const redo = useCallback(() => {
    const x = h();
    const f = x.future.pop();
    if (!f) return;
    x.past.push(ref.current);
    set(f);
  }, [set]); // eslint-disable-line react-hooks/exhaustive-deps
  const replace = useCallback((g: Garden) => { push(); set(g); }, [push, set]);

  /** Take in every layout from another device. The open layout's old state stays undoable. */
  const replaceWorkspace = useCallback((next: Workspace) => {
    const mine = ref.current;
    setAll(next, activeRef.current);
    if (ref.current !== mine && JSON.stringify(ref.current) !== JSON.stringify(mine)) {
      const x = h();
      x.past.push(mine);
      x.future = [];
    }
  }, [setAll]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- layouts ----
  const switchLayout = useCallback((id: string) => setAll(wsRef.current, id), [setAll]);
  /** Add a layout holding `garden`, and open it. */
  const addLayout = useCallback((name: string, garden: Garden) => {
    const id = uid("lay");
    setAll(workspaceOf([...wsRef.current.layouts, { id, name, garden }]), id);
    return id;
  }, [setAll]);
  const renameLayout = useCallback((id: string, name: string) => {
    setAll(workspaceOf(wsRef.current.layouts.map((l) => (l.id === id ? { ...l, name } : l))), activeRef.current);
  }, [setAll]);
  const deleteLayout = useCallback((id: string) => {
    const left = wsRef.current.layouts.filter((l) => l.id !== id);
    if (!left.length) return;
    hist.current.delete(id);
    setAll(workspaceOf(left), activeRef.current === id ? left[0].id : activeRef.current);
  }, [setAll]);
  const moveLayout = useCallback((id: string, d: -1 | 1) => {
    const ls = [...wsRef.current.layouts];
    const i = ls.findIndex((l) => l.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= ls.length) return;
    [ls[i], ls[j]] = [ls[j], ls[i]];
    setAll(workspaceOf(ls), activeRef.current);
  }, [setAll]);

  // persist (debounced)
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(ws)), 300);
    return () => clearTimeout(t);
  }, [ws]);
  useEffect(() => { localStorage.setItem(ACTIVE_KEY, activeId); }, [activeId]);

  return {
    garden, ref, commit, live, setLive: set, checkpoint: push, undo, redo, replace,
    ws, wsRef, activeId: active.id, layout: active, replaceWorkspace,
    switchLayout, addLayout, renameLayout, deleteLayout, moveLayout,
  };
}
export type GardenStore = ReturnType<typeof useGarden>;
