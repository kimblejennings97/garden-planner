import { useState } from "react";
import type { SyncApi } from "../sync";

const DEFAULT_REPO = "kimblejennings97/garden-planner-data";

/** Sync settings: connect this device to the private GitHub data repository. */
export function SyncDialog({ sync, onClose }: { sync: SyncApi; onClose: () => void }) {
  const [repo, setRepo] = useState(sync.cfg?.repo ?? DEFAULT_REPO);
  const [path, setPath] = useState(sync.cfg?.path ?? "garden.json");
  const [token, setToken] = useState("");
  const s = sync.status;
  const connected = !!sync.cfg;
  const tokenUrl = "https://github.com/settings/personal-access-tokens/new";

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>☁ Sync between devices</h3>
        {connected ? (
          <>
            <p>
              This device syncs with <b>{sync.cfg!.repo}</b> / {sync.cfg!.path}.
              {sync.lastSync && <> Last synced {new Date(sync.lastSync).toLocaleString()}.</>}
            </p>
            {s.kind === "error" && <p className="warn">{s.message}</p>}
            {s.kind === "busy" && <p className="muted">Syncing…</p>}
            <p className="muted small">Changes upload a few seconds after you make them, and other devices' changes come in when you open the app or switch back to it.</p>
            <div className="modal-actions">
              <button onClick={() => void sync.sync()}>Sync now</button>
              <button onClick={() => { if (confirm("Stop syncing on this device? Your garden stays here; the copy on GitHub is not touched.")) sync.disconnect(); }}>Disconnect this device</button>
              <span style={{ flex: 1 }} />
              <button onClick={onClose}>Close</button>
            </div>
          </>
        ) : (
          <>
            <p className="small">Your garden is saved in a private GitHub repository so your computer and phone share one copy. Each device needs a GitHub token once:</p>
            <ol className="small steps">
              <li>Open <a href={tokenUrl} target="_blank" rel="noreferrer">GitHub → new fine-grained token</a>.</li>
              <li>Name it “Garden planner”, pick an expiration (up to a year).</li>
              <li><b>Repository access:</b> Only select repositories → <b>{repo.split("/")[1] || "garden-planner-data"}</b>.</li>
              <li><b>Permissions → Repository → Contents:</b> Read and write. Nothing else.</li>
              <li>Generate, copy the token and paste it below. You can use the same token on your phone.</li>
            </ol>
            <label className="row"><span>Repository</span><input value={repo} onChange={(e) => setRepo(e.target.value.trim())} placeholder="owner/name" /></label>
            <label className="row"><span>File</span><input value={path} onChange={(e) => setPath(e.target.value.trim())} /></label>
            <label className="row"><span>Token</span><input type="password" value={token} onChange={(e) => setToken(e.target.value.trim())} placeholder="github_pat_…" autoComplete="off" /></label>
            <p className="muted small">The token is stored only in this browser, never in your garden file or exports. If someone else uses this browser, don't connect it.</p>
            <div className="modal-actions">
              <span style={{ flex: 1 }} />
              <button onClick={onClose}>Cancel</button>
              <button className="primary" disabled={!/^[\w.-]+\/[\w.-]+$/.test(repo) || !path || token.length < 20}
                onClick={() => { sync.connect({ repo, path, branch: "main", token }); onClose(); }}>Connect</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Small toolbar button showing the sync state. */
export function SyncButton({ sync, onClick }: { sync: SyncApi; onClick: () => void }) {
  const s = sync.status;
  const [text, cls, title] =
    s.kind === "off" ? ["☁ Sync", "", "Sync this garden between your devices"]
    : s.kind === "busy" ? ["☁ Syncing…", "on", "Syncing with GitHub"]
    : s.kind === "error" ? ["⚠ Sync", "warnbtn", s.message]
    : s.kind === "conflict" ? ["⚠ Sync", "warnbtn", "Choose which copy to keep"]
    : ["☁ Synced", "", sync.lastSync ? `Last synced ${new Date(sync.lastSync).toLocaleTimeString()}` : "Synced"];
  return <button className={cls} title={title} onClick={onClick}>{text}</button>;
}
