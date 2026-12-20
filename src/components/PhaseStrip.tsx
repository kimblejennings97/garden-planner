import type { Placement, PlantType } from "../types";
import { MONTHS, PHASE_COLOR, PHASE_LABEL, autoPhase, phaseOf, plantMonthOf } from "../calendar";

/** 12 cells, Jan–Dec, coloured by the plant's phase each month. Click a cell to jump to that month. */
export function PhaseStrip({ p, pt, month, onMonth, compact }: {
  p: Placement; pt: PlantType; month?: number; onMonth?: (m: number) => void; compact?: boolean;
}) {
  return (
    <div className={"phasestrip" + (compact ? " compact" : "")}>
      {(() => { const pm = plantMonthOf(p, pt); return MONTHS.map((name, i) => {
        const m = i + 1;
        // the manual override only applies to the month it's being looked at in
        const ph = m === month ? phaseOf(p, pt, m) : autoPhase(p, pt, m);
        const planted = pm === m;
        return (
          <button key={m} type="button" className={"cell" + (m === month ? " now" : "") + (planted ? " planted" : "")}
            style={{ background: PHASE_COLOR[ph] }} title={`${name}: ${PHASE_LABEL[ph]}`} onClick={() => onMonth?.(m)}>
            {!compact && <span>{name[0]}</span>}
          </button>
        );
      }); })()}
    </div>
  );
}

export function PhaseLegend() {
  return (
    <div className="phaselegend">
      {(["indoors", "planted", "young", "growing", "bloom", "fading", "dormant"] as const).map((ph) => (
        <span key={ph}><i style={{ background: PHASE_COLOR[ph] }} />{PHASE_LABEL[ph]}</span>
      ))}
    </div>
  );
}
