import { useEffect, useState, type ReactNode } from "react";
import { fmtLen, parseLen } from "../format";

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="row">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** Text input that commits on blur / Enter (so one edit = one undo step). */
export function TextField({ value, onCommit, multiline, placeholder }: {
  value: string; onCommit: (v: string) => void; multiline?: boolean; placeholder?: string;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const done = () => { if (v !== value) onCommit(v); };
  return multiline ? (
    <textarea value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done} rows={2} />
  ) : (
    <input value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
}

/** Length input showing ft/in. Accepts 12' 4", 12.5ft, 150 (inches). */
export function LengthField({ value, onCommit, min = 0 }: { value: number; onCommit: (v: number) => void; min?: number }) {
  const [v, setV] = useState(fmtLen(value));
  const [bad, setBad] = useState(false);
  useEffect(() => { setV(fmtLen(value)); setBad(false); }, [value]);
  const done = () => {
    const n = parseLen(v);
    if (n == null || n < min) { setBad(true); return; }
    setBad(false);
    if (Math.abs(n - value) > 0.05) onCommit(Math.round(n * 10) / 10);
    else setV(fmtLen(value));
  };
  return (
    <input className={bad ? "bad" : ""} value={v} title={`e.g. 12' 4"  or  150 (inches)`} onChange={(e) => setV(e.target.value)} onBlur={done}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
  );
}

export function NumField({ value, onCommit, step = 1 }: { value: number | undefined; onCommit: (v: number | undefined) => void; step?: number }) {
  const [v, setV] = useState(value == null ? "" : String(value));
  useEffect(() => setV(value == null ? "" : String(value)), [value]);
  const done = () => {
    const n = v.trim() === "" ? undefined : Number(v);
    if (n !== undefined && Number.isNaN(n)) { setV(value == null ? "" : String(value)); return; }
    if (n !== value) onCommit(n);
  };
  return <input type="number" step={step} value={v} onChange={(e) => setV(e.target.value)} onBlur={done}
    onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />;
}

export function Select<T extends string>({ value, options, onChange }: {
  value: T | undefined; options: readonly (T | [T, string])[]; onChange: (v: T) => void;
}) {
  return (
    <select value={value ?? ""} onChange={(e) => onChange(e.target.value as T)}>
      {value == null && <option value="">—</option>}
      {options.map((o) => {
        const [val, lab] = Array.isArray(o) ? o : [o, o.replace(/_/g, " ")];
        return <option key={val} value={val}>{lab}</option>;
      })}
    </select>
  );
}

export function Check({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="check">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /> {label}
    </label>
  );
}
