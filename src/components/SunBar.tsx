import { useEffect } from "react";
import type { Garden } from "../types";
import { fmtTime, heatColor, leafOn, sunTimes, type SunPos } from "../sun";

export interface SunState {
  on: boolean;
  day: string; // YYYY-MM-DD
  minutes: number; // minutes after local midnight
  heat: boolean;
  playing: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const dayString = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const sunDateOf = (s: SunState) => {
  const d = parseDay(s.day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, s.minutes);
};
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

export function initialSun(): SunState {
  const now = new Date();
  const m = minutesOf(now);
  return { on: false, day: dayString(now), minutes: m > 8 * 60 && m < 17 * 60 ? m : 12 * 60, heat: false, playing: false };
}

export function SunBar({ g, sun, setSun, pos }: { g: Garden; sun: SunState; setSun: (fn: (s: SunState) => SunState) => void; pos: SunPos }) {
  const day = parseDay(sun.day);
  const t = sunTimes(g, day);
  const rise = isNaN(t.rise.getTime()) ? 6 * 60 : minutesOf(t.rise);
  const set = isNaN(t.set.getTime()) ? 18 * 60 : minutesOf(t.set);

  // play: sweep through the day
  useEffect(() => {
    if (!sun.playing) return;
    const id = setInterval(() => setSun((s) => {
      const next = s.minutes + 10;
      return { ...s, minutes: next > set ? rise : next };
    }), 120);
    return () => clearInterval(id);
  }, [sun.playing, rise, set, setSun]);

  const preset = (m: number, d: number) => {
    const y = day.getFullYear();
    setSun((s) => ({ ...s, day: `${y}-${pad(m)}-${pad(d)}` }));
  };
  const time = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, sun.minutes);
  const deg = (r: number) => Math.round((r * 180) / Math.PI);
  const compass = (az: number) => {
    const b = (deg(az) + 180 + 360) % 360; // bearing from north, clockwise
    return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(b / 45) % 8];
  };

  return (
    <div className="sunbar">
      <div className="sunrow">
        <input type="date" value={sun.day} onChange={(e) => e.target.value && setSun((s) => ({ ...s, day: e.target.value }))} />
        <div className="presets">
          <button onClick={() => preset(3, 20)} title="Spring equinox">Mar 20</button>
          <button onClick={() => preset(6, 21)} title="Summer solstice">Jun 21</button>
          <button onClick={() => preset(9, 22)} title="Fall equinox">Sep 22</button>
          <button onClick={() => preset(12, 21)} title="Winter solstice">Dec 21</button>
          <button onClick={() => setSun((s) => ({ ...s, day: dayString(new Date()) }))}>Today</button>
        </div>
        <label className="check"><input type="checkbox" checked={sun.heat} onChange={(e) => setSun((s) => ({ ...s, heat: e.target.checked }))} /> Sun hours per bed</label>
        <button className="close" onClick={() => setSun((s) => ({ ...s, on: false, playing: false }))} title="Hide sun overlay">✕</button>
      </div>
      <div className="sunrow">
        <button onClick={() => setSun((s) => ({ ...s, playing: !s.playing }))} title="Play the day">{sun.playing ? "❚❚" : "▶"}</button>
        <span className="muted small">{fmtTime(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, rise))}</span>
        <input className="slider" type="range" min={rise} max={set} step={5} value={Math.min(set, Math.max(rise, sun.minutes))}
          onChange={(e) => setSun((s) => ({ ...s, minutes: Number(e.target.value), playing: false }))} />
        <span className="muted small">{fmtTime(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, set))}</span>
        <b className="time">{fmtTime(time)}</b>
      </div>
      <div className="sunrow small muted">
        {pos.up
          ? <>Sun {deg(pos.alt)}° up, in the {compass(pos.az)} · </>
          : <>Sun is down · </>}
        {((set - rise) / 60).toFixed(1)} h of daylight · {leafOn(day) ? "oaks in leaf" : "oaks bare (light shade)"}
        {sun.heat && (
          <span className="legend">
            {[0, 3, 6, 9].map((h) => <span key={h}><i style={{ background: heatColor(h) }} />{h === 9 ? "9+" : h} h</span>)}
          </span>
        )}
      </div>
    </div>
  );
}
