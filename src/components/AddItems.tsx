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
        <p className="small muted">Sizes are typical. Once it's placed, you can type in the size of a real one you're looking at. To compare whole ideas, make a copy with “+ Layout” first.</p>
        {hasSet && <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} /> A new set takes the place of the one on the porch</label>}
        <h4>Sets from your links</h4>
        <div className="itemgrid">
          {ITEM_SETS.filter((s) => s.shop).map((s) => (
            <button key={s.id} onClick={() => onSet(s.id, hasSet && replace)}><b>{s.name}</b><span>{s.shop!.size}</span><span>{s.shop!.price} at {s.shop!.store}, {s.shop!.seen}</span></button>
          ))}
        </div>
        <h4>Porch sets</h4>
        <div className="itemgrid">
          {ITEM_SETS.filter((s) => !s.shop).map((s) => <button key={s.id} onClick={() => onSet(s.id, hasSet && replace)}><b>{s.name}</b><span>{s.pieces.length} pieces, arranged</span></button>)}
        </div>
        {ITEM_GROUPS.filter((g) => g !== "Fixtures").map((g) => (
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
