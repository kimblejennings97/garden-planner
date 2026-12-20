import { useCallback, useEffect, useRef, useState } from "react";
import seed from "./data/garden-2026.json";
import type { Garden } from "./types";
import { clone } from "./model";
import { migrate } from "./migrations";

const KEY = "garden-planner:v1";
export const seedGarden = () => clone(seed as unknown as Garden);

/** Notes of the data updates applied to the saved garden when the app opened (shown once). */
export let patchedOnLoad: string[] = [];

function load(): Garden {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const g = JSON.parse(raw) as Garden;
      patchedOnLoad = migrate(g); // shared data updates go on top of your own copy
      return g;
    }
  } catch { /* fall through to seed */ }
  return seedGarden();
}

/**
 * Garden state with undo/redo.
 * - `commit(fn)`: one undoable change. `fn` gets a fresh copy to mutate.
 * - `live(fn)`: change during a drag; call `checkpoint()` once when the drag starts moving.
 */
export function useGarden() {
  const [garden, setGarden] = useState<Garden>(load);
  const ref = useRef(garden);
  const past = useRef<Garden[]>([]);
  const future = useRef<Garden[]>([]);

  const set = useCallback((g: Garden) => { ref.current = g; setGarden(g); }, []);
  const push = useCallback(() => {
    past.current.push(ref.current);
    if (past.current.length > 200) past.current.shift();
    future.current = [];
  }, []);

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
    const p = past.current.pop();
    if (!p) return;
    future.current.push(ref.current);
    set(p);
  }, [set]);
  const redo = useCallback(() => {
    const f = future.current.pop();
    if (!f) return;
    past.current.push(ref.current);
    set(f);
  }, [set]);
  const replace = useCallback((g: Garden) => { push(); set(g); }, [push, set]);

  // persist (debounced)
  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(KEY, JSON.stringify(garden)), 300);
    return () => clearTimeout(t);
  }, [garden]);

  return { garden, ref, commit, live, setLive: set, checkpoint: push, undo, redo, replace };
}
export type GardenStore = ReturnType<typeof useGarden>;
