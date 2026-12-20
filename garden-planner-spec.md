# Garden Planner — Project Spec for Claude Code

## Goal

A browser app for planning my home garden in Springdale, AR (USDA zone 7a, approx. 36.19 N, 94.13 W). I want to:

- See my lot from above (2D) and in 3D.
- Draw, reshape and move beds, especially **curved, flowing beds**, not just rectangles.
- Place plants at true spacing and track what grew where each year.
- Get warnings when a crop family goes back into soil it used last year (rotation).
- See sun and shade by date and time of day, from the house and two large oaks.

The first real design job is **redesigning the front bed** as a larger, curved corner bed with a stepping-stone path along its front edge.

## Tech stack (suggested; adjust if there's a better fit)

- React + TypeScript + Vite
- 2D editor: SVG or Konva (react-konva) with pan/zoom
- 3D view: three.js via react-three-fiber + drei
- Sun position: `suncalc`
- Storage: localStorage plus JSON export/import (one file = whole garden). Keep the data model clean so it can move to a backend later.
- Hosting: static build on Netlify (same as my other projects)
- Units: store everything in **inches**; display ft/in.

## Coordinate system

- Origin (0,0) = northwest corner of the lot. +x = east, +y = south. North is up in 2D.
- The house faces **east** (front door and street on the east). Backyard is **west**. Sun rises over the front and sets over the backyard.

## Data model (draft)

```ts
type Pt = { x: number; y: number };                 // inches
type PathNode = { p: Pt; in?: Pt; out?: Pt };       // bezier handles => curves

interface Garden { name: string; lot: Lot; structures: Structure[]; trees: Tree[];
  areas: Area[]; paths: Walkway[]; plants: PlantType[]; seasons: Season[]; }

interface Lot { width: number; depth: number; fences: Fence[]; }
interface Fence { id: string; kind: "wood" | "chainlink"; points: Pt[]; heightIn: number; gates?: Pt[]; }

interface Structure { id: string; kind: "house" | "garage" | "patio" | "porch" | "ac_unit" |
  "rain_barrel" | "trellis_arch" | "other"; outline: Pt[]; heightIn: number; label?: string; }

interface Tree { id: string; name: string; trunk: Pt; canopyRadius: number;
  canopyHeight: number; deciduous: boolean; }

interface Area {                                      // a bed / planting zone
  id: string; code: string; name: string;
  shape: PathNode[];                                  // closed curve; rectangles are just 4 nodes
  kind: "raised" | "in_ground" | "container" | "stock_tank" | "pots";
  edging?: "wood" | "concrete" | "brick" | "stone" | "metal" | "none";
  raisedHeightIn?: number; notes?: string;
}

interface Walkway { id: string; kind: "stepping_stones" | "mat" | "pavers" | "mulch";
  centerline: PathNode[]; widthIn: number; stoneSizeIn?: number; spacingIn?: number; }

interface PlantType { id: string; name: string; family: string; // e.g. "Solanaceae"
  spreadIn: number; heightIn: number; perennial: boolean; climber: boolean;
  sun: "full" | "part" | "shade"; color?: string; }

interface Season { year: number; placements: Placement[]; }
interface Placement { id: string; plantTypeId: string; areaId: string; at: Pt;
  count?: number; result?: "great" | "good" | "so-so" | "poor"; notes?: string; }
```

## MVP features (phase 1: 2D editor)

1. Top-down canvas with pan/zoom, grid (1 ft), scale bar, north arrow.
2. Draw/edit areas as **curves**: add/move nodes, drag bezier handles, convert a rectangle into a curve, show area (sq ft) and perimeter (for buying edging).
3. Select, move, rotate, duplicate and delete areas, structures and trees. Snap to grid (toggle).
4. Stepping-stone path tool: draw a curved centerline and auto-place stones at a set size and spacing. Show the stone count.
5. Plant library + drag plants into areas; circles sized by spread; overlap warning.
6. Year switcher (2026 → 2027). "Copy perennials forward" button.
7. **Rotation check:** flag any annual placed where the same family grew the previous year (especially Solanaceae and Cucurbitaceae).
8. Side panel with area details and a table view of all areas (like my spreadsheet).
9. Export/import JSON; export the 2D view as PNG.

## Phase 2: sun and 3D

- Sun/shade overlay: date + time slider using `suncalc`; cast shadows from the house, garage, fences and tree canopies (canopy only in leaf season, roughly Apr–Oct). Show a "sun hours" heat map per area for a chosen day.
- 3D view of the same data: extruded house/fences, raised beds at their real height, simple tree shapes, plants as colored blobs by height. Orbit camera.
- Optional: put a reference photo or satellite screenshot under the 2D canvas, scale it with two known points, and trace over it.

## Phase 3: nice-to-haves

- Before/after compare of two designs.
- Planting calendar per crop for zone 7a (last frost ~ mid-April, first frost ~ late Oct).
- Mobile-friendly layout so I can check it in the yard.

## Seed data: my yard (2026)

**Measured (by me, from satellite and tape):**
- Lot: ~150 ft east–west × ~62 ft north–south.
- Front yard: house front (front door and garage door) to curb ≈ 36 ft.
- House depth: ≈ 39 ft (150 − 36 − 75). The north–south length incl. garage is ≈ 50 ft (estimated from satellite).
- Backyard: back of house to west fence ≈ 75 ft × 62 ft.
- Driveway: ≈ 116 in (9.7 ft) wide, runs from the garage door to the curb (~36 ft). We park nose-in, one car behind the other.
- Front door to garage (the front bed's length): ≈ 180 in (15 ft).
- Covered back patio: ≈ 14 × 11 ft (estimated from satellite).

Everything else is an **estimate**, so the app needs to make sizes easy to fix. Measurements still to take: overall lot, house footprint, fence lines, tree positions and canopy spread, and every area marked "?" below.

**Layout (north up):** street on the east. House in the middle with the garage at the north end, a covered patio on the west (back) side, and a brick-paver porch at the south end of the front. Back fence on the west: wood privacy fence along the north, chain-link along the west, and mixed along the south. Side gates at both house corners.

**Trees:** large north oak in the **northwest corner** of the backyard, just past the north end of the tunnel. Large south oak in the **middle of the south half** of the backyard. Both drop heavy leaf litter in fall.

| Code | Area | Location | Size | Sun (est.) | 2026 plantings | Result |
|---|---|---|---|---|---|---|
| 1E | Tunnel East | Under arch trellis, east of mat path, runs N–S along back fence | 194 × 32 in | Full sun | Pole beans, cucumbers, spaghetti squash, radishes, hyacinth beans, tomatoes | Great |
| 1W | Tunnel West | Under arch trellis, along back fence | 194 × 32 in | Full sun | Pumpkins, patty pan squash, Indian bottle gourd, tomatoes | Great |
| 2 | Meter Strip | Back fence, south of tunnel, by gas meter | ? | Full–part | Canna, hollyhock, wildflower mix | Good |
| 3 | Birdbath Bed | Small raised bed by birdbath | ? | Part shade | Sunflowers, dahlias, snapdragons | Good |
| 4 | Lily Border | Curved concrete-edged bed | ? | Part shade | Lilies, tulips, daffodils | Good |
| 5a | AC Bed North | Back wall of house, north of AC unit | 3 × 5 ft | Afternoon sun | Lettuce, jalapeño, serrano, ghost chili, purple bell pepper | Great |
| 5b | AC Bed South | Back wall, south of AC unit | 3 × 5 ft | Afternoon sun | Basil, tomatoes, marigolds, snapdragons, dill | Good |
| 6 | North Fence Border | Along north wood fence (south-facing) | ? | Full sun | Tomatoes, strawberries, marigolds, rose mallow (pot), milkweed, sweet potato vine, pots of mixed flowers | Great |
| 7 | Stock Tanks | Two galvanized tanks at the south side gate | ? | Part sun | Bee balm, black-eyed Susans, spider plant, wildflower mix | Great |
| 8 | Front Nandina Bed | Front wall, between front door and garage | ? | Morning sun | Nandinas, dahlias, marigolds, balloon flower, red clover, purple shamrock | Good |
| 9 | Porch Pots | Brick-paver porch, south of front door | pots | Morning sun | 4 kinds of coleus; mixed flowers + sweet potato vine | Great |
| 10 | North Canna Strip | North side wall by trash cans | ? | Mostly shade | Yellow cannas, dahlia at garage corner | Great |
| 11 | Driveway Shrub Line | North edge of driveway | ? | Part sun | Crape myrtles (front clump of 2 shrubs + a tree needs cleanup) | Great |
| 12 | South Wall Strip | South side wall, crape myrtle back to stock tanks | ? | Full sun | Bulbs: daffodils, lilies, crocus, tulips | Good |

Other fixed items: AC unit on the back wall between 5a and 5b; rain barrel at the southwest house corner; birdbath near area 3; rubber-mat path down the middle of the tunnel; utility pole near the back fence.

Dogs have the run of the backyard but leave plants alone, so no fencing logic is needed.

## 2027 design goals (from me)

1. **Tunnel = climbers only.** No radishes or low crops. Candidates: pole beans, hyacinth beans, cucumbers, malabar spinach, moonflower/morning glory.
2. **Move squash and pumpkins out of the tunnel** (vine borers and powdery mildew in 2026). The app should make it easy to try them in other spots.
3. **Rotate tomatoes** away from all four 2026 spots (1E, 1W, 5b, 6).
4. **Redesign beds to be curved and flowing**, starting with the **front bed (8)**: make it bigger with a curved corner instead of a square front bed, and add a **stepping-stone path** along its front edge for walking. Keep the nandinas, or note which ones move.
5. Keep the same vegetable/flower mix as 2026.

### Front bed redesign details

- Viewed from the street: the **left end** (by the front door) stays about where it is, or comes out a little.
- The **right end** extends a few feet **down the driveway toward the street**, along the driveway's edge.
- The outer edge becomes one smooth sweeping curve from the porch to the driveway.
- **Stepping-stone path** along that outer curve, from the back parking spot on the driveway to the front door. It replaces the worn path the back driver already walks across the grass. (We park one behind the other. The front driver walks up the driveway and along the front walk.)
- The concrete walk along the house front stays.
- The app should let me drag the curve and the path, and show the bed area and the stone count.

## How I'd like to work with you (Claude Code)

- Start by scaffolding the project and the data model, then the 2D editor with the seed data above.
- Keep the seed data in `src/data/garden-2026.json` so I can edit it by hand.
- I'll add reference photos to `reference/`. Use them to sanity-check positions; ask me for measurements when something matters.
- Build in small steps I can run locally (`npm run dev`) and check from my phone.
