// All lengths are in INCHES. Origin (0,0) = northwest corner of the lot.
// +x = east, +y = south. North is up in the 2D view.

export type Pt = { x: number; y: number };
/** A node on a bezier path. `in`/`out` are absolute control-point positions. */
export type PathNode = { p: Pt; in?: Pt; out?: Pt };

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
  | "rain_barrel" | "trellis_arch" | "birdbath" | "step" | "spigot" | "other";

export interface Structure {
  id: string;
  kind: StructureKind;
  outline: Pt[];
  heightIn: number;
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
}

export type AreaKind = "raised" | "in_ground" | "container" | "stock_tank" | "pots";
export type Edging = "wood" | "concrete" | "brick" | "stone" | "metal" | "none";

/** A bed / planting zone. */
export interface Area {
  id: string;
  code: string;
  name: string;
  shape: PathNode[]; // closed curve; a rectangle is just 4 nodes
  kind: AreaKind;
  edging?: Edging;
  raisedHeightIn?: number;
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
}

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
}

export type SelKind = "area" | "structure" | "tree" | "path" | "fence" | "water" | "placement" | "plant";
export interface Selection {
  kind: SelKind;
  id: string;
  node?: number; // selected node index (areas, paths, structures, fences)
}
