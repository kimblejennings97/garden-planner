import { useState } from "react";
import { ITEMS, ITEM_GROUPS, ITEM_SETS } from "../data/items";
import { fmtLen } from "../format";

/** Pick a piece of furniture, a whole set or a shed to try in the yard. */
export function AddItems({ onItem, onSet, onClose, hasSet }: { onItem: (id: string) => void; onSet: (id: string, replace: boolean) => void; onClose: () => void; hasSet: boolean }) {
  const [replace, setReplace] = useState(true);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal wide" onClick={(e) => e.stopPropagation()}>
        <h3>Furniture &amp; sheds</h3>
        <p className="small muted">Things with a price are real ones at their listed size. The rest are typical sizes, and you can type in your own once it's placed. To compare whole ideas, make a copy with “+ Layout” first.</p>
        {hasSet && <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> A new set takes the place of the one on the porch</label>}
        <h4>Sets from your links</h4>
        <div className="itemgrid">
          {ITEM_SETS.filter((s) => s.shop).map((s) => (
            <button key={s.id} onClick={() => onSet(s.id, hasSet && replace)}><b>{s.name}</b><span>{s.shop!.size}</span><span>{s.shop!.price} at {s.shop!.store}, {s.shop!.seen}</span></button>
          ))}
        </div>
        <h4>Sheds at Lowe's</h4>
        <div className="itemgrid">
          {ITEMS.filter((i) => i.shop).sort((a, b) => parseFloat(a.shop!.price.slice(1)) - parseFloat(b.shop!.price.slice(1))).map((i) => (
            <button key={i.id} onClick={() => onItem(i.id)}><b><i style={{ background: i.color }} />{i.name}</b><span>{fmtLen(i.w)} × {fmtLen(i.d)}, {fmtLen(i.h)} tall</span><span>{i.shop!.price} at {i.shop!.store}, {i.shop!.seen}</span></button>
          ))}
        </div>
        <h4>Porch sets</h4>
        <div className="itemgrid">
          {ITEM_SETS.filter((s) => !s.shop).map((s) => <button key={s.id} onClick={() => onSet(s.id, hasSet && replace)}><b>{s.name}</b><span>{s.pieces.length} pieces, arranged</span></button>)}
        </div>
        {ITEM_GROUPS.filter((g) => g !== "Fixtures").map((g) => (
          <div key={g}>
            <h4>{g === "Sheds" ? "Sheds, typical sizes" : g}</h4>
            <div className="itemgrid">
              {ITEMS.filter((i) => i.group === g && !i.partOf && !i.shop).map((i) => (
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
