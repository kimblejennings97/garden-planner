// Sync the garden with a JSON file in a private GitHub repository, so every device shares one copy.
// The token stays in this browser's storage only (never in the garden data or exports).
import { useCallback, useEffect, useRef, useState } from "react";
import type { Workspace } from "./types";
import { readWorkspace, type GardenStore } from "./store";

export interface SyncConfig { repo: string; path: string; branch: string; token: string }
interface SyncState { sha?: string; dirty: boolean; lastSync?: number }

export type SyncStatus =
  | { kind: "off" }
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "error"; message: string }
  | { kind: "conflict"; remote: Workspace; remoteSha: string; firstTime: boolean };

const CFG_KEY = "garden-planner:sync";
const STATE_KEY = "garden-planner:sync-state";
const PUSH_DELAY = 4000;

const readJson = <T,>(k: string): T | null => { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) as T : null; } catch { return null; } };

// ---------------------------------------------------------------- GitHub contents API
function toB64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function fromB64(b: string) {
  const bin = atob(b.replace(/\s/g, ""));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

class SyncError extends Error { constructor(message: string, public status = 0) { super(message); } }

async function gh(cfg: SyncConfig, url: string, init: RequestInit = {}) {
  let res: Response;
  try {
    res = await fetch(`https://api.github.com${url}`, {
      ...init,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  } catch {
    throw new SyncError("Can't reach GitHub (offline?). Changes are kept on this device and will sync later.");
  }
  if (res.status === 401) throw new SyncError("GitHub rejected the token. It may have expired: make a new one in Sync settings.", 401);
  if (res.status === 403) throw new SyncError("The token isn't allowed to do that. Give it Contents: Read and write on the data repository.", 403);
  return res;
}

const fileUrl = (cfg: SyncConfig) => `/repos/${cfg.repo}/contents/${cfg.path.split("/").map(encodeURIComponent).join("/")}`;

async function pull(cfg: SyncConfig): Promise<{ ws: Workspace; sha: string; migrated: boolean } | null> {
  const res = await gh(cfg, `${fileUrl(cfg)}?ref=${encodeURIComponent(cfg.branch)}&t=${Date.now()}`);
  if (res.status === 404) {
    const repo = await gh(cfg, `/repos/${cfg.repo}`);
    if (repo.status === 404) throw new SyncError(`Repository ${cfg.repo} not found, or the token can't see it.`, 404);
    return null; // repo is there, file not yet
  }
  if (!res.ok) throw new SyncError(`GitHub error ${res.status} reading the garden file.`, res.status);
  const body = await res.json() as { content: string; sha: string };
  let data: unknown;
  try { data = JSON.parse(fromB64(body.content)); } catch { throw new SyncError("The garden file on GitHub isn't valid JSON."); }
  // an older copy (a single garden, or one missing this version's data updates) is brought up to
  // date here, and the updated copy is then uploaded
  const r = readWorkspace(data);
  if (!r) throw new SyncError("The file on GitHub doesn't look like a garden.");
  return { ws: r.ws, sha: body.sha, migrated: r.changed };
}

async function push(cfg: SyncConfig, g: Workspace, sha?: string): Promise<string> {
  const device = /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? "phone" : "computer";
  const res = await gh(cfg, fileUrl(cfg), {
    method: "PUT",
    body: JSON.stringify({
      message: `Update garden from ${device}`,
      content: toB64(JSON.stringify(g, null, 2) + "\n"),
      branch: cfg.branch,
      ...(sha ? { sha } : {}),
    }),
  });
  if (res.status === 409 || res.status === 422) throw new SyncError("changed-remotely", res.status);
  if (!res.ok) throw new SyncError(`GitHub error ${res.status} saving the garden file.`, res.status);
  return ((await res.json()) as { content: { sha: string } }).content.sha;
}

// ---------------------------------------------------------------- hook
export function useSync(storeArg: GardenStore) {
  // the store object is new on every render: read it through a ref so the callbacks below stay stable
  const storeRef = useRef(storeArg);
  storeRef.current = storeArg;
  const store = { get ref() { return storeRef.current.wsRef; }, replace: (w: Workspace) => storeRef.current.replaceWorkspace(w) };
  const [cfg, setCfg] = useState<SyncConfig | null>(() => readJson<SyncConfig>(CFG_KEY));
  const [status, setStatus] = useState<SyncStatus>(() => (readJson<SyncConfig>(CFG_KEY) ? { kind: "idle" } : { kind: "off" }));
  const [lastSync, setLastSync] = useState<number | undefined>(() => readJson<SyncState>(STATE_KEY)?.lastSync);
  const st = useRef<SyncState>(readJson<SyncState>(STATE_KEY) ?? { dirty: false });
  const save = () => localStorage.setItem(STATE_KEY, JSON.stringify(st.current));
  const busy = useRef(false);
  const again = useRef(false);
  const applied = useRef<Workspace | null>(null); // a garden that came from GitHub (not a local edit)
  const seen = useRef(storeArg.ws);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;

  const apply = useCallback((w: Workspace, sha: string) => {
    applied.current = w;
    store.replace(w);
    st.current = { sha, dirty: false, lastSync: Date.now() };
    save();
    setLastSync(st.current.lastSync);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Record a successful sync of `synced`; edits made while it was in flight stay unsynced. */
  const done = (sha: string, synced: Workspace) => {
    const dirty = store.ref.current !== synced;
    if (dirty) again.current = true;
    st.current = { sha, dirty, lastSync: Date.now() };
    save();
    setLastSync(st.current.lastSync);
    setStatus({ kind: "idle" });
  };

  /** Pull, then push if this device has unsynced changes. */
  const sync = useCallback(async () => {
    const c = cfgRef.current;
    if (!c) return;
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    setStatus({ kind: "busy" });
    try {
      const remote = await pull(c);
      const s = st.current;
      const mine = store.ref.current;
      if (!remote) done(await push(c, mine), mine);
      else if (remote.sha === s.sha) {
        // same file as last time; if it needed patching, this device was patched the same way on open
        if (s.dirty || remote.migrated) done(await push(c, mine, remote.sha), mine);
        else setStatus({ kind: "idle" });
      } else if (JSON.stringify(remote.ws) === JSON.stringify(mine)) {
        if (remote.migrated) done(await push(c, mine, remote.sha), mine);
        else done(remote.sha, mine);
      }
      else if (!s.sha) setStatus({ kind: "conflict", remote: remote.ws, remoteSha: remote.sha, firstTime: true });
      else if (!s.dirty) {
        apply(remote.ws, remote.sha);
        if (remote.migrated) { st.current.dirty = true; save(); again.current = true; } // upload the patched copy
        setStatus({ kind: "idle" });
      }
      else setStatus({ kind: "conflict", remote: remote.ws, remoteSha: remote.sha, firstTime: false });
    } catch (e) {
      const err = e as SyncError;
      if (err.message === "changed-remotely") { again.current = true; setStatus({ kind: "idle" }); }
      else setStatus({ kind: "error", message: err.message });
    } finally {
      busy.current = false;
      if (again.current) { again.current = false; setTimeout(() => void sync(), 500); }
    }
  }, [apply]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Answer a conflict: keep the cloud copy, or overwrite the cloud with this device's copy. */
  const resolve = useCallback(async (keep: "cloud" | "mine") => {
    const c = cfgRef.current;
    if (!c || status.kind !== "conflict") return;
    if (keep === "cloud") { apply(status.remote, status.remoteSha); setStatus({ kind: "idle" }); return; }
    setStatus({ kind: "busy" });
    const mine = store.ref.current;
    try { done(await push(c, mine, status.remoteSha), mine); }
    catch (e) { const err = e as SyncError; if (err.message === "changed-remotely") void sync(); else setStatus({ kind: "error", message: err.message }); }
  }, [status, apply, sync]); // eslint-disable-line react-hooks/exhaustive-deps

  const connect = useCallback((c: SyncConfig) => {
    localStorage.setItem(CFG_KEY, JSON.stringify(c));
    st.current = { dirty: false };
    save();
    setCfg(c);
    cfgRef.current = c;
    void sync();
  }, [sync]);

  const disconnect = useCallback(() => {
    localStorage.removeItem(CFG_KEY);
    localStorage.removeItem(STATE_KEY);
    st.current = { dirty: false };
    setCfg(null);
    setStatus({ kind: "off" });
    setLastSync(undefined);
  }, []);

  // local edits: mark unsynced and push a few seconds after the last change
  useEffect(() => {
    if (storeArg.ws === seen.current) return;
    seen.current = storeArg.ws;
    if (!cfg) return;
    if (storeArg.ws === applied.current) return;
    if (!st.current.dirty) { st.current.dirty = true; save(); }
    const t = setTimeout(() => void sync(), PUSH_DELAY);
    return () => clearTimeout(t);
  }, [storeArg.ws, cfg, sync]);

  // on open, when coming back to the tab, and every few minutes
  useEffect(() => {
    if (!cfg) return;
    void sync();
    const onVis = () => { if (document.visibilityState === "visible") void sync(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    const iv = setInterval(onVis, 3 * 60 * 1000);
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("focus", onVis); clearInterval(iv); };
  }, [cfg, sync]);

  return { cfg, status, lastSync, sync, resolve, connect, disconnect, unsynced: () => st.current.dirty };
}
export type SyncApi = ReturnType<typeof useSync>;
