// Data updates shipped with the app, applied ON TOP of the garden you've saved or synced.
//
// Before revision 14 a change to src/data/garden-2026.json could only be taken by replacing your
// whole garden with the seed file ("Load update"), which threw away your own edits. Now each change
// to the shared data is written here as a small, targeted patch. Opening the app (or pulling from
// GitHub) runs every patch newer than the garden's `seedRevision`, once, and keeps everything else.
//
// Rules for a patch: touch only the things it is about, and do nothing if they're already gone or
// already changed (so it is safe on any copy). Bump the seed file's seedRevision to the last rev.
import type { Area, Garden } from "./types";
import { potShape } from "./model";

/** Gardens older than this predate patches: they still get the old "Load update / Keep mine" banner. */
export const PATCH_BASE = 13;

interface Patch { rev: number; note: string; apply: (g: Garden) => void }

export const PATCHES: Patch[] = [
  {
    rev: 14,
    note: "Removed the utility pole (it's outside the fence); put the potted rose mallow and mixed flowers in real pots",
    apply(g) {
      g.structures = g.structures.filter((s) => s.id !== "pole");
      for (const p of g.plants) if (p.id === "rose_mallow" || p.id === "mixed_flowers") p.name = p.name.replace(/\s*\(pot\)$/, "");
      const pots: [string, string, string, number, number, string][] = [
        // placement id prefix (plant), pot id, name, size, height, colour
        ["rose_mallow", "pot_mallow", "Rose mallow pot", 20, 16, "#b5653f"],
        ["mixed_flowers", "pot_mixed", "Mixed flower pot", 16, 13, "#4f6d7a"],
      ];
      for (const s of g.seasons) {
        for (const [plant, potId, name, size, h, color] of pots) {
          const pl = s.placements.find((p) => p.plantTypeId === plant && p.areaId === "a6");
          if (!pl) continue;
          if (!g.areas.some((a) => a.id === potId)) {
            const at = { x: pl.at.x, y: Math.max(pl.at.y, size / 2 + 2) };
            const pot: Area = {
              id: potId, code: "P", name, kind: "pot", shape: potShape(at, "round", size),
              raisedHeightIn: h, pot: { shape: "round", sizeIn: size, color }, location: "Along the north fence",
            };
            g.areas.push(pot);
          }
          const a = g.areas.find((x) => x.id === potId)!;
          pl.areaId = a.id;
          pl.at = { ...a.shape.length ? centerOf(a) : pl.at };
        }
      }
    },
  },
  {
    rev: 15,
    note: "Crape myrtles are 8 ft bushes, not 12 ft trees",
    apply(g) {
      const c = g.plants.find((p) => p.id === "crape_myrtle");
      if (c && c.heightIn === 144) c.heightIn = 96; // leave it if you've set your own height
    },
  },
  {
    rev: 16,
    note: "Shed pad moved 4 ft off the north fence, with its ramp and block edging (from your photos)",
    apply(g) {
      const box = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
      const pad = g.structures.find((s) => s.id === "shed_pad");
      if (!pad) return; // you removed it
      pad.outline = box(120, 48, 196, 104);
      pad.heightIn = 4;
      const lip = g.structures.find((s) => s.id === "lip");
      if (lip && lip.outline[0].y === 0 && lip.heightIn === 6) { // runs south from the pad's corner, and stands a little proud of the upper yard
        lip.outline = box(188, 112, 196, 744);
        lip.heightIn = 10;
        lip.label = "Concrete block lip (step up)";
      }
      const add: Garden["structures"] = [
        { id: "pad_edge", kind: "step", label: "Block edge", heightIn: 4, estimated: true, outline: box(76, 104, 196, 112) },
        // first edge = the high end, against the pad; rounded at the bottom
        { id: "pad_ramp", kind: "ramp", label: "Ramp", heightIn: 10, estimated: true, outline: [[196, 82], [196, 50], [208, 50], [215, 53], [219, 59], [220, 66], [219, 73], [215, 79], [208, 82]].map(([x, y]) => ({ x, y })) },
      ];
      const i = g.structures.indexOf(pad);
      g.structures.splice(i + 1, 0, ...add.filter((s) => !g.structures.some((o) => o.id === s.id)));
    },
  },
];

const centerOf = (a: Area) => {
  const xs = a.shape.map((n) => n.p.x), ys = a.shape.map((n) => n.p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
};

export const LATEST_REV = PATCHES.length ? PATCHES[PATCHES.length - 1].rev : PATCH_BASE;

/**
 * Bring a saved garden up to date in place. Returns the notes of the patches it ran (empty when
 * nothing changed). Gardens older than PATCH_BASE are left for the banner.
 */
export function migrate(g: Garden): string[] {
  const rev = g.seedRevision ?? 0;
  if (rev < PATCH_BASE) return [];
  const ran: string[] = [];
  for (const p of PATCHES) {
    if (p.rev <= rev) continue;
    p.apply(g);
    ran.push(p.note);
    g.seedRevision = p.rev;
  }
  return ran;
}
