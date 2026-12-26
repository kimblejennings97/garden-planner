// All lengths are in INCHES. Origin (0,0) = northwest corner of the lot.
// +x = east, +y = south. North is up in the 2D view.

export type Pt = { x: number; y: number };
/** A node on a bezier path. `in`/`out` are absolute control-point positions. */
/** `auto`: a curve point whose handles follow its neighbours, until a handle is dragged by hand. */
export type PathNode = { p: Pt; in?: Pt; out?: Pt; auto?: boolean };

export interface Garden {
  version: number;
  /** Bumped whenever src/data/garden-2026.json changes, so saved copies can offer the update. */
  seedRevision?: number;
  name: string;
  site?: { place: string; lat: number; lon: number; zone: string };
  lot: Lot;
  structures: Structure[];
  trees: Tree[];
  areas: Area[];
  paths: Walkway[];
  plants: PlantType[];
  seasons: Season[];
  /** Hoses, drip lines and pipes (for planning automated watering). */
  water?: WaterLine[];
}

/** One named plan of the yard ("Current Layout", "Dream Layout", ...). */
export interface Layout { id: string; name: string; garden: Garden }
/** Every layout: what is saved in this browser and synced to GitHub. */
export interface Workspace { format: "garden-planner-layouts"; version: 1; layouts: Layout[] }

export type WaterKind = "hose" | "soaker" | "drip" | "pipe";
export interface WaterLine {
  id: string;
  kind: WaterKind;
  points: Pt[];
  label?: string;
  estimated?: boolean;
}

export interface Lot {
  width: number; // east–west (x)
  depth: number; // north–south (y)
  street?: "east" | "west" | "north" | "south";
  fences: Fence[];
  /** Parts of the yard that sit higher than the rest (e.g. the back yard behind the lip). */
  grades?: Grade[];
}

export interface Grade {
  id: string;
  label?: string;
  outline: Pt[];
  /** Height above the main (front) yard level, inches. */
  heightIn: number;
}

export interface Fence {
  id: string;
  kind: "wood" | "chainlink";
  points: Pt[];
  heightIn: number;
  gates?: Pt[];
  label?: string;
}

export type StructureKind =
  | "house" | "garage" | "patio" | "porch" | "driveway" | "ac_unit"
  | "rain_barrel" | "trellis_arch" | "birdbath" | "step" | "spigot" | "slab"
  /** Slopes from heightIn along the outline's first edge down to the ground at the far side. */
  | "ramp" | "other";

export interface Structure {
  id: string;
  kind: StructureKind;
  outline: Pt[];
  heightIn: number;
  /** Height of its bottom above the ground (windows, doors set into a wall). */
  baseIn?: number;
  /** Paint colour in 3D, overriding the kind's default. */
  color?: string;
  /** Furniture, a shed or a door: which piece in src/data/items.ts. Its outline starts with its back edge. */
  item?: string;
  /** Pieces added together as one set share this. */
  set?: string;
  /** A shed with its doors open in 3D. */
  open?: boolean;
  /** Move, turn and delete the whole set as one. */
  together?: boolean;
  label?: string;
  estimated?: boolean;
}

export interface Tree {
  id: string;
  name: string;
  trunk: Pt;
  canopyRadius: number;
  canopyHeight: number;
  deciduous: boolean;
  estimated?: boolean;
  /** Bare dirt around the trunk where grass won't grow (radius, inches). */
  bareRadiusIn?: number;
}

export type AreaKind = "raised" | "in_ground" | "container" | "stock_tank" | "pots" | "pot";
export type PotShape = "round" | "square";
/** A single pot: its outline is kept in step with these (see potShape in model.ts). Height = raisedHeightIn. */
export interface Pot { shape: PotShape; sizeIn: number; color: string }
export type BedSurface = "dirt" | "mulch";
export type Edging = "wood" | "concrete" | "brick" | "stone" | "metal" | "none";

/** A bed / planting zone. */
export interface Area {
  id: string;
  code: string;
  name: string;
  shape: PathNode[]; // closed curve; a rectangle is just 4 nodes
  kind: AreaKind;
  edging?: Edging;
  /** What's on top of the soil. Missing = bare dirt. */
  surface?: BedSurface;
  raisedHeightIn?: number;
  /** kind "pot": its shape, width and colour. */
  pot?: Pot;
  location?: string;
  sunEst?: string;
  notes?: string;
  /** True while the size/position is a guess that still needs measuring. */
  estimated?: boolean;
  /** Lets a redesigned bed replace an old one from a given year. */
  activeFrom?: number;
  activeTo?: number;
}

export type WalkwayKind = "stepping_stones" | "mat" | "pavers" | "mulch" | "concrete";

export interface Walkway {
  id: string;
  name?: string;
  kind: WalkwayKind;
  centerline: PathNode[];
  widthIn: number;
  stoneSizeIn?: number;
  /** Center-to-center distance between stones. */
  spacingIn?: number;
  estimated?: boolean;
  activeFrom?: number;
  activeTo?: number;
}

export interface PlantType {
  id: string;
  name: string;
  family: string; // botanical family, e.g. "Solanaceae"
  spreadIn: number;
  heightIn: number;
  perennial: boolean;
  climber: boolean;
  sun: "full" | "part" | "shade";
  color?: string;
  /** Zone 7a timing. Missing = use the built-in default for this plant (see calendar.ts). */
  calendar?: PlantCalendar;
}

/** Month numbers are 1–12. Month-level precision only. */
export interface PlantCalendar {
  /** Good months to plant / transplant / sow. */
  plantMonths: number[];
  /** Annuals: months from planting until bloom / harvest starts. */
  toBloom: number;
  /** How many months the bloom / harvest / peak lasts. */
  bloomFor: number;
  /** Annuals: killed by the first frost (late Oct in zone 7a). */
  frostTender?: boolean;
  /** Weeks from sowing in the indoor greenhouse (grow lights + heat mats) until ready to plant out. 0 = sow straight outside. */
  indoorWeeks?: number;
  /** Perennials: yearly cycle once established. */
  up?: number; // month it leafs out / emerges
  bloom?: number; // month bloom starts
  down?: number; // month it goes dormant
  evergreen?: boolean;
}

export type PlantSource = "seed" | "start";

export type Phase = "not_yet" | "indoors" | "planted" | "young" | "growing" | "bloom" | "fading" | "dormant" | "gone";

export interface Season {
  year: number;
  placements: Placement[];
}

export type Result = "great" | "good" | "so-so" | "poor";

export interface Placement {
  id: string;
  plantTypeId: string;
  areaId: string; // "" when placed outside any area
  at: Pt;
  count?: number;
  result?: Result;
  notes?: string;
  /** "seed" = started from seed in the indoor greenhouse; "start" = bought as a plant. Missing = bought. */
  source?: PlantSource;
  /** Seed only: month (and optional week 1–4) it's sown indoors. Missing = worked out from the plant date. */
  sowMonth?: number;
  sowWeek?: number;
  /** Month it goes in the ground this season (seed: planted out; start: bought + planted). Missing on an established perennial. */
  plantMonth?: number;
  /** Optional week of that month (1–4) when month-level isn't precise enough. */
  plantWeek?: number;
  /** Manual phase override; missing = work it out from the month. */
  phase?: Phase;
  /** Marked "Add to Official Planting Calendar" (otherwise it's a draft idea). */
  official?: boolean;
}

export type SelKind = "area" | "structure" | "tree" | "path" | "fence" | "water" | "placement" | "plant";
export interface Selection {
  kind: SelKind;
  id: string;
  node?: number; // selected node index (areas, paths, structures, fences)
  side?: number; // side of a bed picked in the panel: index of the corner it starts at
}
