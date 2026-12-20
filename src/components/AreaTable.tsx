import type { Garden, Selection } from "../types";
import { areaMetrics, isActive, plantMap, season } from "../model";
import { fmtLen, fmtSqFt } from "../format";
import type { AreaSun } from "../sun";

const codeSort = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

export function AreaTable({ g, year, sel, setSel, onClose, areaSun, sunDay }: {
  g: Garden; year: number; sel: Selection | null; setSel: (s: Selection) => void; onClose: () => void;
  areaSun: Map<string, AreaSun> | null; sunDay: string;
}) {
  const plants = plantMap(g);
  const placements = season(g, year)?.placements ?? [];
  const rows = g.areas.filter((a) => isActive(a, year)).sort((a, b) => codeSort(a.code, b.code));
  const toCsv = () => {
    const head = ["Code", "Area", "Location", "Kind", "Width (in)", "Depth (in)", "Sq ft", "Perimeter (in)", "Sun (est.)", `${year} plantings`, "Results", "Estimated"];
    const lines = rows.map((a) => {
      const m = areaMetrics(a);
      const ps = placements.filter((p) => p.areaId === a.id);
      return [a.code, a.name, a.location ?? "", a.kind, m.w.toFixed(0), m.h.toFixed(0), (m.sqIn / 144).toFixed(1), m.perimeter.toFixed(0), a.sunEst ?? "",
        [...new Set(ps.map((p) => plants.get(p.plantTypeId)?.name))].join("; "),
        [...new Set(ps.map((p) => p.result).filter(Boolean))].join("; "), a.estimated ? "yes" : ""];
    });
    const csv = [head, ...lines].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: `garden-areas-${year}.csv` }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="table-wrap">
      <div className="table-head">
        <b>All beds · {year}</b>
        <span className="muted"> (dashed / * = size still an estimate)</span>
        <span style={{ flex: 1 }} />
        <button onClick={toCsv}>CSV</button>
        <button onClick={onClose}>Close</button>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr><th>Code</th><th>Area</th><th>Location</th><th>Size</th><th>Sq ft</th><th>Edging</th><th>Sun (est.)</th>{areaSun && <th>Sun hours {sunDay.slice(5)}</th>}<th>{year} plantings</th><th>Result</th></tr>
          </thead>
          <tbody>
            {rows.map((a) => {
              const m = areaMetrics(a);
              const ps = placements.filter((p) => p.areaId === a.id);
              const names = [...new Set(ps.map((p) => plants.get(p.plantTypeId)?.name ?? "?"))];
              const results = [...new Set(ps.map((p) => p.result).filter(Boolean))];
              return (
                <tr key={a.id} className={sel?.kind === "area" && sel.id === a.id ? "on" : ""} onClick={() => setSel({ kind: "area", id: a.id })}>
                  <td><b>{a.code}</b></td>
                  <td>{a.name}</td>
                  <td className="muted">{a.location}</td>
                  <td>{fmtLen(m.w)} × {fmtLen(m.h)}{a.estimated ? " *" : ""}</td>
                  <td>{fmtSqFt(m.sqIn).replace(" sq ft", "")}</td>
                  <td>{fmtLen(m.perimeter)}</td>
                  <td>{a.sunEst}</td>
                  {areaSun && <td>{areaSun.get(a.id) ? `${areaSun.get(a.id)!.avg.toFixed(1)} h` : ""}</td>}
                  <td>{names.join(", ") || <span className="muted">—</span>}</td>
                  <td>{results.join(", ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
