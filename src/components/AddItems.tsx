import { useState } from "react";
import { ITEMS, ITEM_GROUPS, ITEM_SETS } from "../data/items";
import { fmtLen } from "../format";

/** Add the ordered shed or set, or a single piece of furniture. */
export function AddItems({ onItem, onSet, onClose, hasSet }: { onItem: (id: string) => void; onSet: (id: string, replace: boolean) => void; onClose: () => void; hasSet: boolean }) {
  const [replace, setReplace] = useState(true);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h3>Furniture &amp; sheds</h3>
        <p className="small muted">The two you ordered are at their listed sizes. The single pieces are typical sizes, and you can type in your own once they're placed.</p>
        {hasSet && <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> A new set takes the place of the one on the porch</label>}
        <h4>Ordered</h4>
        <div className="itemgrid">
          {ITEMS.filter((i) => i.shop).map((i) => (
            <button key={i.id} onClick={() => onItem(i.id)}><b><i style={{ background: i.color }} />{i.name}</b><span>{fmtLen(i.w)} × {fmtLen(i.d)}, {fmtLen(i.h)} tall</span></button>
          ))}
          {ITEM_SETS.map((s) => (
            <button key={s.id} onClick={() => onSet(s.id, hasSet && replace)}><b>{s.name}</b><span>{s.pieces.length} pieces you can move around</span></button>
          ))}
        </div>
        {ITEM_GROUPS.filter((g) => g !== "Fixtures" && g !== "Sheds").map((g) => (
          <div key={g}>
            <h4>{g}</h4>
            <div className="itemgrid">
              {ITEMS.filter((i) => i.group === g && !i.partOf).map((i) => (
                <button key={i.id} onClick={() => onItem(i.id)}><b><i style={{ background: i.color }} />{i.name}</b><span>{fmtLen(i.w)} × {fmtLen(i.d)}{i.flat ? "" : `, ${fmtLen(i.h)} tall`}</span></button>
              ))}
            </div>
          </div>
        ))}
        <div className="modal-actions"><span style={{ flex: 1 }} /><button onClick={onClose}>Close</button></div>
      </div>
    </div>
  );
}
