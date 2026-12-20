import type { Garden } from "../types";
import { season } from "../model";
import { MONTHS_LONG, MONTH_NOTES, whatToPlant, type NowHow } from "../calendar";

const GROUPS: { how: NowHow; title: string; hint: string }[] = [
  { how: "sow_indoors", title: "🌱 Sow indoors", hint: "in the greenhouse" },
  { how: "direct_sow", title: "🌾 Sow outside", hint: "straight in the ground" },
  { how: "plant_out", title: "⤴ Plant out", hint: "your seedlings or bought starts" },
  { how: "buy_plant", title: "🪴 Buy & plant", hint: "bulbs, perennials, shrubs" },
];

/** "What to plant now": what the zone 7a calendars say to sow and plant in the chosen month. */
export function PlantNow({ g, year, month, setMonth, onShowPlant }: {
  g: Garden; year: number; month: number; setMonth: (m: number) => void; onShowPlant: (id: string) => void;
}) {
  const items = whatToPlant(g.plants, month);
  const next = month % 12 + 1;
  const upcoming = whatToPlant(g.plants, next).filter((x) => x.how === "sow_indoors");
  const placements = season(g, year)?.placements ?? [];
  const planned = new Map<string, "official" | "draft">();
  for (const p of placements) if (planned.get(p.plantTypeId) !== "official") planned.set(p.plantTypeId, p.official ? "official" : "draft");

  return (
    <div className="plantnow">
      <div className="plantnow-head">
        <button onClick={() => setMonth(((month + 10) % 12) + 1)} aria-label="Previous month">‹</button>
        <h3>What to plant in {MONTHS_LONG[month - 1]}</h3>
        <button onClick={() => setMonth(next)} aria-label="Next month">›</button>
        <span className="muted small">Zone 7a · from the plant library calendars</span>
      </div>
      <p className="monthnote">{MONTH_NOTES[month]}</p>
      <div className="nowgroups">
        {GROUPS.map(({ how, title, hint }) => {
          const list = items.filter((x) => x.how === how);
          return (
            <div key={how} className={"nowgroup " + how + (list.length ? "" : " empty")}>
              <h5>{title} <span className="muted">· {hint}</span></h5>
              {!list.length && <p className="muted small">Nothing this month.</p>}
              {list.map(({ pt, note }) => {
                const pl = planned.get(pt.id);
                return (
                  <div key={pt.id} className="nowitem" onClick={() => onShowPlant(pt.id)} title="Show this plant's details and calendar">
                    <div>
                      <i className="dot" style={{ background: pt.color }} />
                      <b>{pt.name}</b>
                      {pl && <span className={"tag " + (pl === "official" ? "ok" : "")}>{pl === "official" ? `✓ in ${year} calendar` : `in ${year} drafts`}</span>}
                    </div>
                    <div className="muted small">{note}</div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {upcoming.length > 0 && (
        <p className="muted small upcoming">
          Coming up in {MONTHS_LONG[next - 1]}, sow indoors: {upcoming.map((x) => x.pt.name).join(", ")}.
        </p>
      )}
      <p className="muted small upcoming">Click a plant to see its calendar; drag it from the <b>Plants</b> tab onto a bed to plan it.</p>
    </div>
  );
}
