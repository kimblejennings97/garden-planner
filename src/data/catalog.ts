// Plants that grow well around Springdale, AR (USDA zone 7a, last frost ~mid-April, first frost ~late October).
// These are offered in the Plants tab; one is copied into a layout's own plant list the first time
// it's used there, so it can then be edited like any other plant.
//
// Each plant carries its zone 7a calendar (when to plant, when it blooms or is harvested), how many
// weeks it needs indoors from seed (missing = buy a start, bulb, slip or crown), and a few hints for
// how the 3D view draws it.
//
// No runtime imports from the rest of the app here: forms.ts, calendar.ts and plants3d.ts read this file.
import type { PlantCalendar, PlantType } from "../types";
import type { Form } from "../forms";

export type CatalogGroup =
  | "Vegetables" | "Herbs" | "Fruit & berries" | "Annual flowers" | "Perennial flowers"
  | "Bulbs" | "Vines & climbers" | "Shrubs" | "Small trees" | "Grasses & groundcovers";
export const CATALOG_GROUPS: CatalogGroup[] = [
  "Vegetables", "Herbs", "Fruit & berries", "Annual flowers", "Perennial flowers",
  "Bulbs", "Vines & climbers", "Shrubs", "Small trees", "Grasses & groundcovers",
];

export type LeafHint = "lobed" | "ovate" | "lance" | "strap" | "heart" | "round" | "thread" | "grass" | "paddle";
export type FlowerHint = "daisy" | "bowl" | "cup" | "trumpet" | "spike" | "plume" | "umbel" | "pompom" | "burst" | "ball" | "none";
export interface FruitHint { r: number; long?: number; n: number; color?: string; hang?: boolean; ribs?: number }

/** How the 3D view draws a catalog plant. */
export interface CatalogLook {
  leaf?: LeafHint;
  compound?: { n: number; shape: LeafHint };
  leafColor?: [string, string?];
  /** Flower shape; "none" = grown for leaves or roots, nothing drawn at "bloom" (= harvest). */
  flower?: FlowerHint;
  /** Centre / eye colour of the flower. */
  eye?: string;
  /** Flowers held up on stems above the leaves. */
  tall?: boolean;
  fruit?: FruitHint;
}

export interface CatalogPlant {
  group: CatalogGroup;
  pt: PlantType;
  form: Form;
  cal: PlantCalendar;
  /** Weeks indoors from seed to planting out; 0 = sow straight outside; missing = buy a start. */
  indoor?: number;
  look: CatalogLook;
}

// ---- calendar shorthands (same meaning as calendar.ts) ----
/** Annual: plant months, months to bloom/harvest, months it lasts, killed by frost? */
const A = (plantMonths: number[], toBloom: number, bloomFor: number, frostTender = true): PlantCalendar => ({ plantMonths, toBloom, bloomFor, frostTender });
/** Perennial: plant months, month up, month bloom starts, months it lasts, month dormant, evergreen? */
const P = (plantMonths: number[], up: number, bloom: number, bloomFor: number, down: number, evergreen?: boolean): PlantCalendar =>
  ({ plantMonths, toBloom: Math.max(1, bloom - up), bloomFor, up, bloom, down, ...(evergreen ? { evergreen } : {}) });

type Sun = PlantType["sun"];
export const CATALOG: CatalogPlant[] = [];
let group: CatalogGroup = "Vegetables";
/** id, name, family, spread″, height″, sun, colour (flower, fruit or leaf), form, calendar, weeks indoors, look */
function add(id: string, name: string, family: string, spreadIn: number, heightIn: number, sun: Sun, color: string, form: Form,
  cal: PlantCalendar, indoor: number | undefined, look: CatalogLook = {}) {
  CATALOG.push({
    group, form, cal, indoor, look,
    pt: { id, name, family, spreadIn, heightIn, perennial: cal.up != null, climber: form === "vine", sun, color },
  });
}
const SOL = "Solanaceae", CUC = "Cucurbitaceae", BRA = "Brassicaceae", FAB = "Fabaceae", AMA = "Amaranthaceae", API = "Apiaceae",
  AST = "Asteraceae", ALL = "Amaryllidaceae", LAM = "Lamiaceae", ROS = "Rosaceae";

// ================================================================ vegetables
group = "Vegetables";
// warm season: after the last frost
add("cherry_tomato", "Cherry tomato", SOL, 24, 72, "full", "#e0342c", "bush", A([4, 5], 2, 4), 6, { compound: { n: 7, shape: "ovate" }, fruit: { r: 0.05, n: 30 } });
add("roma_tomato", "Roma (paste) tomato", SOL, 24, 48, "full", "#c9302c", "bush", A([4, 5], 2, 3), 6, { compound: { n: 7, shape: "ovate" }, fruit: { r: 0.08, long: 1.4, n: 14 } });
add("bell_pepper", "Bell pepper", SOL, 18, 28, "full", "#3f9b35", "bush", A([5], 2, 3), 8, { fruit: { r: 0.12, long: 1.15, n: 6, hang: true, ribs: 4 } });
add("banana_pepper", "Banana pepper", SOL, 18, 24, "full", "#e9d84a", "bush", A([5], 2, 3), 8, { fruit: { r: 0.05, long: 3, n: 12, hang: true } });
add("poblano", "Poblano pepper", SOL, 20, 30, "full", "#1f5a2a", "bush", A([5], 2, 3), 8, { fruit: { r: 0.08, long: 2.2, n: 8, hang: true } });
add("habanero", "Habanero", SOL, 20, 30, "full", "#f07a1a", "bush", A([5], 3, 2), 10, { fruit: { r: 0.06, long: 1.3, n: 16, hang: true } });
add("cayenne", "Cayenne pepper", SOL, 18, 24, "full", "#c62828", "bush", A([5], 2, 3), 8, { fruit: { r: 0.03, long: 5, n: 20, hang: true } });
add("eggplant", "Eggplant", SOL, 24, 30, "full", "#3d1f4a", "bush", A([5], 3, 3), 8, { fruit: { r: 0.12, long: 2, n: 5, hang: true } });
add("tomatillo", "Tomatillo", SOL, 36, 40, "full", "#a8c94a", "bush", A([5], 3, 2), 6, { fruit: { r: 0.07, n: 18 } });
add("ground_cherry", "Ground cherry", SOL, 30, 20, "full", "#e3c04a", "bush", A([5], 3, 2), 6, { fruit: { r: 0.04, n: 20 } });
add("potato", "Potato", SOL, 18, 24, "full", "#f1ead8", "bush", A([3], 3, 1, false), undefined, { flower: "bowl", eye: "#f2c230" });
add("zucchini", "Zucchini", CUC, 36, 24, "full", "#2e5d2a", "sprawl", A([5, 6, 7], 2, 2), 3, { leaf: "lobed", fruit: { r: 0.1, long: 4, n: 4, color: "#2e5d2a" } });
add("yellow_squash", "Yellow summer squash", CUC, 36, 24, "full", "#f2c93a", "sprawl", A([5, 6, 7], 2, 2), 3, { leaf: "lobed", fruit: { r: 0.09, long: 3, n: 5, color: "#f2c93a" } });
add("butternut", "Butternut squash", CUC, 72, 18, "full", "#d9a45a", "sprawl", A([5, 6], 3, 2), 3, { leaf: "lobed", fruit: { r: 0.2, long: 2, n: 3, color: "#d9a45a" } });
add("acorn_squash", "Acorn squash", CUC, 60, 18, "full", "#2f4a28", "sprawl", A([5, 6], 3, 2), 3, { leaf: "lobed", fruit: { r: 0.22, long: 1, n: 3, color: "#2f4a28", ribs: 8 } });
add("watermelon", "Watermelon", CUC, 96, 16, "full", "#3a7a35", "sprawl", A([5, 6], 3, 1), 3, { leaf: "lobed", fruit: { r: 0.4, long: 1.5, n: 2, color: "#3a7a35" } });
add("cantaloupe", "Cantaloupe", CUC, 72, 14, "full", "#c9b37a", "sprawl", A([5, 6], 3, 1), 3, { leaf: "round", fruit: { r: 0.25, n: 3, color: "#c9b37a" } });
add("luffa", "Luffa gourd", CUC, 36, 144, "full", "#f2d23a", "vine", A([5], 4, 2), 4, { leaf: "lobed", flower: "bowl", fruit: { r: 0.1, long: 5, n: 4, color: "#4f7a3a", hang: true } });
add("corn", "Sweet corn", "Poaceae", 12, 84, "full", "#e9d36a", "stalk", A([4, 5, 6], 3, 1), 0, { leaf: "grass", flower: "plume" });
add("okra", "Okra", "Malvaceae", 24, 60, "full", "#f3ecb0", "stalk", A([5, 6], 2, 3), 4, { leaf: "lobed", flower: "bowl", eye: "#7a1f3a" });
add("sweet_potato", "Sweet potato", "Convolvulaceae", 48, 14, "full", "#7a3f2a", "sprawl", A([5], 4, 1), undefined, { leaf: "heart", flower: "none" });
add("bush_bean", "Bush bean", FAB, 12, 20, "full", "#4f8f35", "bush", A([4, 5, 6, 7, 8], 2, 1), 0, { compound: { n: 3, shape: "heart" }, fruit: { r: 0.02, long: 9, n: 16, color: "#4f8f35", hang: true } });
add("lima_bean", "Lima bean", FAB, 18, 24, "full", "#8fb55a", "bush", A([5, 6], 3, 2), 0, { compound: { n: 3, shape: "heart" }, fruit: { r: 0.04, long: 3, n: 12, color: "#8fb55a", hang: true } });
add("southern_pea", "Southern pea (black-eyed)", FAB, 18, 24, "full", "#c9c08a", "bush", A([5, 6, 7], 2, 2), 0, { compound: { n: 3, shape: "ovate" }, fruit: { r: 0.02, long: 10, n: 14, color: "#c9c08a", hang: true } });
add("edamame", "Edamame (soybean)", FAB, 18, 24, "full", "#6a9a3a", "bush", A([5, 6], 3, 1), 0, { compound: { n: 3, shape: "ovate" }, fruit: { r: 0.025, long: 3, n: 20, color: "#6a9a3a", hang: true } });
add("peanut", "Peanut", FAB, 24, 16, "full", "#f2c230", "mound", A([5], 4, 1), 0, { compound: { n: 4, shape: "ovate" } });
// cool season: early spring and again late summer for fall
add("snap_pea", "Sugar snap pea", FAB, 6, 60, "full", "#6aa84f", "vine", A([2, 3], 2, 1, false), 0, { compound: { n: 2, shape: "ovate" }, flower: "bowl", fruit: { r: 0.03, long: 4, n: 18, color: "#6aa84f", hang: true } });
add("snow_pea", "Snow pea", FAB, 6, 48, "full", "#7ab55a", "vine", A([2, 3], 2, 1, false), 0, { compound: { n: 2, shape: "ovate" }, flower: "bowl", fruit: { r: 0.03, long: 4, n: 18, color: "#7ab55a", hang: true } });
add("carrot", "Carrot", API, 3, 12, "full", "#ef7d1a", "mound", A([3, 4, 8, 9], 2, 2, false), 0, { leaf: "thread", flower: "none" });
add("beet", "Beet", AMA, 4, 12, "full", "#8a1d3a", "mound", A([3, 4, 8, 9], 2, 1, false), 0, { leaf: "ovate", leafColor: ["#4f7a35", "#8a1d3a"], flower: "none" });
add("parsnip", "Parsnip", API, 4, 18, "full", "#efe3b8", "mound", A([3, 4], 4, 2, false), 0, { leaf: "lobed", flower: "none" });
add("turnip", "Turnip", BRA, 6, 12, "full", "#c9a3d8", "mound", A([3, 8, 9], 2, 1, false), 0, { leaf: "lobed", flower: "none" });
add("spinach", "Spinach", AMA, 6, 8, "part", "#2f6b2a", "mound", A([2, 3, 9, 10], 1, 2, false), 0, { leaf: "round", leafColor: ["#2f6b2a"], flower: "none" });
add("swiss_chard", "Swiss chard", AMA, 12, 18, "part", "#d8343a", "mound", A([3, 4, 8], 2, 5, false), 4, { leaf: "ovate", leafColor: ["#3f6b2a", "#d8343a"], flower: "none" });
add("kale", "Kale", BRA, 18, 24, "full", "#3a5a3a", "mound", A([3, 8, 9], 2, 4, false), 4, { leaf: "lobed", leafColor: ["#3a5a45"], flower: "none" });
add("collards", "Collard greens", BRA, 24, 30, "full", "#3f6a45", "mound", A([3, 8], 2, 4, false), 5, { leaf: "round", leafColor: ["#4a7055"], flower: "none" });
add("broccoli", "Broccoli", BRA, 18, 24, "full", "#3a6b3a", "mound", A([3, 8], 2, 1, false), 6, { leaf: "lobed", leafColor: ["#4f7560"], flower: "ball" });
add("cauliflower", "Cauliflower", BRA, 18, 24, "full", "#f2eedc", "mound", A([3, 8], 3, 1, false), 6, { leaf: "ovate", leafColor: ["#4f7560"], flower: "ball" });
add("cabbage", "Cabbage", BRA, 18, 15, "full", "#9cc48a", "mound", A([3, 8], 3, 1, false), 6, { leaf: "round", leafColor: ["#7aa585", "#b9d3a8"], flower: "ball" });
add("brussels_sprouts", "Brussels sprouts", BRA, 18, 30, "full", "#5a8a45", "stalk", A([7, 8], 4, 2, false), 6, { leaf: "round", leafColor: ["#4f7560"], flower: "none" });
add("kohlrabi", "Kohlrabi", BRA, 9, 12, "full", "#9ac46a", "mound", A([3, 8], 2, 1, false), 4, { leaf: "ovate", flower: "ball" });
add("bok_choy", "Bok choy", BRA, 10, 12, "part", "#e9f0d8", "mound", A([3, 9], 1, 1, false), 4, { leaf: "paddle", leafColor: ["#3f7a35", "#e9f0d8"], flower: "none" });
add("arugula", "Arugula", BRA, 6, 8, "part", "#4f8a35", "mound", A([3, 9], 1, 1, false), 0, { leaf: "lobed", flower: "none" });
add("mustard_greens", "Mustard greens", BRA, 10, 14, "part", "#5a8a35", "mound", A([3, 9], 1, 2, false), 0, { leaf: "round", flower: "none" });
add("onion", "Onion", ALL, 4, 18, "full", "#e9d8a8", "bulb", A([2, 3], 4, 1, false), 10, { leaf: "grass", flower: "none" });
add("garlic", "Garlic", ALL, 6, 24, "full", "#f2eee2", "bulb", A([10, 11], 8, 1, false), undefined, { leaf: "strap", flower: "none" });
add("shallot", "Shallot", ALL, 6, 15, "full", "#b56a4a", "bulb", A([10, 11], 8, 1, false), undefined, { leaf: "grass", flower: "none" });
add("leek", "Leek", ALL, 6, 24, "full", "#dce6c4", "bulb", A([3, 4], 4, 3, false), 10, { leaf: "strap", leafColor: ["#5a7a5a"], flower: "none" });
add("celery", "Celery", API, 10, 18, "part", "#a8c97a", "mound", A([3, 8], 4, 2, false), 10, { leaf: "lobed", flower: "none" });
// perennial vegetables
add("asparagus", "Asparagus", "Asparagaceae", 18, 60, "full", "#6a9a45", "mound", P([3], 3, 4, 2, 11), undefined, { leaf: "thread", flower: "none" });
add("rhubarb", "Rhubarb", "Polygonaceae", 36, 30, "part", "#c43a4a", "mound", P([3, 4], 3, 5, 2, 10), undefined, { leaf: "round", leafColor: ["#4f7a35", "#c43a4a"], flower: "none" });
add("horseradish", "Horseradish", BRA, 24, 30, "full", "#f2efe2", "mound", P([3, 4], 4, 10, 1, 11), undefined, { leaf: "paddle", flower: "none" });

// ================================================================ herbs
group = "Herbs";
add("thai_basil", "Thai basil", LAM, 12, 18, "full", "#7a4fa8", "bush", A([5], 2, 3), 5, { leaf: "ovate", leafColor: ["#3f7a2f"], flower: "spike", tall: true });
add("parsley", "Parsley", API, 10, 12, "part", "#3f8a2f", "mound", A([3, 4, 9], 2, 6, false), 8, { leaf: "lobed", flower: "none" });
add("cilantro", "Cilantro", API, 6, 18, "part", "#f4f2e8", "mound", A([3, 9], 1, 1, false), 0, { leaf: "lobed", flower: "umbel", tall: true });
add("fennel", "Fennel", API, 18, 48, "full", "#e8d43a", "mound", A([4, 8], 2, 3, false), 0, { leaf: "thread", flower: "umbel", tall: true });
add("chives", "Chives", ALL, 8, 12, "full", "#b07ac8", "bulb", P([3, 4], 3, 5, 2, 11), 8, { leaf: "grass", flower: "ball" });
add("thyme", "Thyme", LAM, 12, 8, "full", "#d8b8e0", "mound", P([4, 5], 3, 5, 2, 12, true), 8, { leaf: "round", leafColor: ["#5a7a4a"] });
add("oregano", "Oregano", LAM, 18, 18, "full", "#e2c8e8", "mound", P([4, 5], 3, 6, 3, 11), 8, { leaf: "round", flower: "umbel", tall: true });
add("sage", "Sage", LAM, 24, 24, "full", "#8a7ac8", "mound", P([4, 5], 3, 5, 2, 12, true), 6, { leaf: "ovate", leafColor: ["#8a9a7a"], flower: "spike", tall: true });
add("rosemary", "Rosemary ('Arp', hardy)", LAM, 30, 36, "full", "#7a9ad8", "shrub", P([4, 5], 1, 3, 2, 13, true), undefined, { leaf: "thread", leafColor: ["#4f6a4a"] });
add("lavender", "Lavender", LAM, 24, 24, "full", "#8a6ac8", "mound", P([4, 5], 3, 6, 2, 12, true), 10, { leaf: "grass", leafColor: ["#8a9a80"], flower: "spike", tall: true });
add("mint", "Mint (keep in a pot)", LAM, 24, 18, "part", "#d8c8e8", "mound", P([4, 5], 3, 7, 2, 11), undefined, { leaf: "ovate", leafColor: ["#4f9a3a"], flower: "spike", tall: true });
add("lemon_balm", "Lemon balm", LAM, 24, 24, "part", "#f2f0e2", "mound", P([4], 3, 6, 2, 11), 6, { leaf: "ovate", leafColor: ["#6aa84a"] });
add("catnip", "Catnip", LAM, 24, 30, "full", "#e2d8f0", "mound", P([4], 3, 6, 3, 11), 6, { leaf: "heart", leafColor: ["#7a9a6a"], flower: "spike", tall: true });
add("tarragon", "French tarragon", AST, 18, 24, "full", "#c8d08a", "mound", P([4], 4, 7, 2, 11), undefined, { leaf: "grass", flower: "none" });
add("chamomile", "German chamomile", AST, 8, 18, "full", "#f6f4ea", "mound", A([3, 4], 2, 2, false), 6, { leaf: "thread", flower: "daisy", eye: "#f2c230", tall: true });
add("borage", "Borage", "Boraginaceae", 18, 24, "full", "#4f7ad8", "mound", A([4, 5], 2, 3, false), 0, { leaf: "ovate", leafColor: ["#6a8a5a"], flower: "bowl", tall: true });
add("lemongrass", "Lemongrass", "Poaceae", 36, 48, "full", "#9ac46a", "mound", A([5], 2, 3), undefined, { leaf: "grass", leafColor: ["#8ab45a"], flower: "none" });
add("stevia", "Stevia", AST, 18, 24, "full", "#f4f2ea", "mound", A([5], 2, 3), undefined, { leaf: "ovate", flower: "umbel" });

// ================================================================ fruit
group = "Fruit & berries";
add("blueberry", "Blueberry (rabbiteye)", "Ericaceae", 60, 72, "full", "#3a4f9a", "shrub", P([3, 11], 3, 6, 1, 11), undefined, { leaf: "ovate", flower: "ball" });
add("blackberry", "Thornless blackberry", ROS, 48, 60, "full", "#2a1a2a", "shrub", P([3, 4], 3, 6, 1, 11), undefined, { compound: { n: 3, shape: "ovate" }, flower: "ball" });
add("raspberry", "Raspberry", ROS, 36, 60, "full", "#c42a4a", "shrub", P([3, 4], 3, 6, 1, 11), undefined, { compound: { n: 3, shape: "ovate" }, flower: "ball" });
add("grape", "Grape (bunch)", "Vitaceae", 72, 96, "full", "#5a2a5a", "vine", P([3], 4, 8, 2, 11), undefined, { leaf: "lobed", flower: "none", fruit: { r: 0.12, long: 1.6, n: 8, color: "#5a2a5a", hang: true } });
add("muscadine", "Muscadine grape", "Vitaceae", 120, 96, "full", "#4a2a3a", "vine", P([3], 4, 9, 1, 11), undefined, { leaf: "round", flower: "none", fruit: { r: 0.05, n: 20, color: "#4a2a3a", hang: true } });
add("fig", "Fig ('Chicago Hardy')", "Moraceae", 96, 96, "full", "#5a3a4a", "shrub", P([4], 4, 8, 2, 10), undefined, { leaf: "lobed", flower: "ball" });
add("elderberry", "Elderberry", "Adoxaceae", 72, 96, "full", "#f4f0dc", "shrub", P([3, 4], 4, 6, 2, 11), undefined, { compound: { n: 5, shape: "lance" }, flower: "umbel" });
add("peach", "Peach tree", ROS, 180, 180, "full", "#f2a0a8", "tree", P([2, 3], 3, 3, 1, 11), undefined, { leaf: "lance" });
add("apple", "Apple tree (dwarf)", ROS, 120, 144, "full", "#f6e6ea", "tree", P([2, 3], 4, 4, 1, 11), undefined, { leaf: "ovate" });
add("pear", "Asian pear tree", ROS, 144, 180, "full", "#f6f4ee", "tree", P([2, 3], 3, 3, 1, 11), undefined, { leaf: "ovate" });
add("persimmon", "American persimmon", "Ebenaceae", 180, 300, "full", "#ef8a2a", "tree", P([3], 4, 10, 2, 11), undefined, { leaf: "ovate" });
add("pawpaw", "Pawpaw", "Annonaceae", 144, 240, "part", "#6a2a3a", "tree", P([3, 4], 4, 4, 1, 11), undefined, { leaf: "paddle" });
add("sour_cherry", "Sour cherry tree", ROS, 144, 180, "full", "#f6f2f0", "tree", P([3], 4, 4, 1, 11), undefined, { leaf: "ovate" });

// ================================================================ annual flowers
group = "Annual flowers";
add("zinnia", "Zinnia", AST, 12, 30, "full", "#e8406a", "mound", A([5, 6], 2, 4), 4, { leaf: "lance", flower: "daisy", eye: "#f2c230", tall: true });
add("cosmos", "Cosmos", AST, 18, 48, "full", "#e86ab0", "mound", A([4, 5], 2, 4), 0, { leaf: "thread", flower: "daisy", eye: "#f2c230", tall: true });
add("petunia", "Petunia", SOL, 18, 12, "full", "#b03aa8", "mound", A([4, 5], 1, 5), 10, { leaf: "ovate", flower: "trumpet" });
add("calibrachoa", "Calibrachoa (million bells)", SOL, 18, 8, "full", "#f2a23a", "sprawl", A([4, 5], 1, 5), undefined, { leaf: "ovate", flower: "trumpet" });
add("impatiens", "Impatiens", "Balsaminaceae", 12, 12, "shade", "#f25a8a", "mound", A([5], 1, 5), 10, { leaf: "ovate", flower: "bowl" });
add("wax_begonia", "Wax begonia", "Begoniaceae", 10, 10, "part", "#e83a5a", "mound", A([5], 1, 5), 12, { leaf: "round", leafColor: ["#4a6a3a"], flower: "bowl", eye: "#f2d23a" });
add("vinca", "Annual vinca (periwinkle)", "Apocynaceae", 12, 14, "full", "#f28ab0", "mound", A([5], 1, 5), 12, { leaf: "ovate", leafColor: ["#2f6a2a"], flower: "bowl", eye: "#c42a5a" });
add("celosia", "Celosia (plume)", AMA, 12, 18, "full", "#e83a2a", "mound", A([5], 2, 4), 6, { leaf: "lance", flower: "plume", tall: true });
add("red_salvia", "Red salvia", LAM, 12, 18, "full", "#d8202a", "mound", A([5], 1, 5), 8, { leaf: "heart", flower: "spike", tall: true });
add("lantana", "Lantana", "Verbenaceae", 30, 30, "full", "#f2a020", "mound", A([5], 1, 5), undefined, { leaf: "ovate", flower: "umbel" });
add("pentas", "Pentas", "Rubiaceae", 15, 18, "full", "#d83a6a", "mound", A([5], 1, 5), undefined, { leaf: "lance", flower: "umbel" });
add("geranium", "Geranium (zonal)", "Geraniaceae", 12, 15, "full", "#e2283a", "mound", A([4, 5], 1, 5), undefined, { leaf: "round", flower: "ball", tall: true });
add("nasturtium", "Nasturtium", "Tropaeolaceae", 18, 12, "full", "#f2701a", "mound", A([4, 5], 2, 3), 0, { leaf: "round", flower: "trumpet" });
add("pansy", "Pansy", "Violaceae", 8, 8, "part", "#6a3ac8", "mound", A([3, 10], 1, 4, false), 10, { leaf: "ovate", flower: "bowl", eye: "#f2c230" });
add("viola", "Viola (Johnny jump-up)", "Violaceae", 6, 6, "part", "#8a4ad8", "mound", A([3, 10], 1, 4, false), 10, { leaf: "ovate", flower: "bowl", eye: "#f2c230" });
add("cleome", "Cleome (spider flower)", "Cleomaceae", 18, 48, "full", "#e8a0d0", "stalk", A([5], 2, 3), 6, { compound: { n: 5, shape: "lance" }, flower: "burst" });
add("gomphrena", "Gomphrena (globe amaranth)", AMA, 12, 18, "full", "#b0208a", "mound", A([5], 2, 4), 6, { leaf: "ovate", flower: "ball", tall: true });
add("portulaca", "Portulaca (moss rose)", "Portulacaceae", 12, 6, "full", "#f23a7a", "sprawl", A([5], 1, 4), 0, { leaf: "grass", flower: "bowl" });
add("alyssum", "Sweet alyssum", BRA, 10, 6, "full", "#f8f6f0", "mound", A([3, 4, 9], 1, 4, false), 6, { leaf: "lance", flower: "umbel" });
add("dusty_miller", "Dusty miller", AST, 10, 12, "full", "#c8cfc8", "mound", A([4, 5], 1, 5, false), 8, { leaf: "lobed", leafColor: ["#c3cbc4"], flower: "none" });
add("nicotiana", "Flowering tobacco", SOL, 12, 36, "part", "#f6f2e8", "mound", A([5], 2, 3), 8, { leaf: "paddle", flower: "trumpet", tall: true });
add("calendula", "Calendula", AST, 12, 18, "full", "#f28a1a", "mound", A([3, 9], 2, 3, false), 6, { leaf: "lance", flower: "daisy", eye: "#c86a1a", tall: true });
add("cornflower", "Bachelor's button", AST, 10, 30, "full", "#3a5ad8", "mound", A([3, 4], 2, 2, false), 0, { leaf: "grass", flower: "burst", tall: true });
add("larkspur", "Larkspur", "Ranunculaceae", 10, 36, "full", "#6a5ad8", "mound", A([10, 11], 6, 2, false), 0, { leaf: "thread", flower: "spike", tall: true });
add("poppy", "Corn poppy", "Papaveraceae", 8, 24, "full", "#e2283a", "mound", A([11, 2], 3, 1, false), 0, { leaf: "lobed", flower: "bowl", eye: "#1a1a1a", tall: true });
add("tithonia", "Mexican sunflower", AST, 30, 60, "full", "#f2601a", "stalk", A([5], 3, 3), 4, { leaf: "heart", flower: "daisy", eye: "#d8a020" });
add("strawflower", "Strawflower", AST, 12, 30, "full", "#e8a02a", "mound", A([5], 2, 3), 6, { leaf: "lance", flower: "pompom", tall: true });
add("annual_verbena", "Verbena", "Verbenaceae", 18, 10, "full", "#c8285a", "sprawl", A([5], 1, 5), 8, { leaf: "lobed", flower: "umbel" });
add("ageratum", "Ageratum (floss flower)", AST, 9, 10, "full", "#8a8ae8", "mound", A([5], 1, 5), 8, { leaf: "heart", flower: "burst" });
add("nigella", "Love-in-a-mist", "Ranunculaceae", 8, 18, "full", "#6a9ae8", "mound", A([3, 10], 2, 2, false), 0, { leaf: "thread", flower: "bowl", tall: true });
add("four_oclock", "Four o'clock", "Nyctaginaceae", 24, 30, "full", "#e2287a", "mound", A([5], 2, 4), 0, { leaf: "ovate", flower: "trumpet" });
add("caladium", "Caladium", "Araceae", 18, 18, "shade", "#e8a0b0", "mound", A([5], 2, 4), undefined, { leaf: "heart", leafColor: ["#e8b8c0", "#3f7a35"], flower: "none" });
add("elephant_ear", "Elephant ear", "Araceae", 48, 60, "part", "#3f6a2a", "stalk", A([5], 2, 4), undefined, { leaf: "heart", leafColor: ["#3f6a2a"], flower: "none" });

// ================================================================ perennial flowers
group = "Perennial flowers";
add("coneflower", "Purple coneflower", AST, 24, 36, "full", "#c860a0", "mound", P([4, 5, 9], 4, 6, 3, 11), 10, { leaf: "lance", flower: "daisy", eye: "#8a4a1a", tall: true });
add("shasta_daisy", "Shasta daisy", AST, 24, 30, "full", "#f8f6ee", "mound", P([4, 5], 4, 6, 2, 11), 8, { leaf: "lance", flower: "daisy", eye: "#f2c230", tall: true });
add("coreopsis", "Coreopsis (tickseed)", AST, 18, 24, "full", "#f2c21f", "mound", P([4, 5], 4, 6, 3, 11), 6, { leaf: "thread", flower: "daisy", eye: "#b8781a", tall: true });
add("gaillardia", "Blanket flower", AST, 18, 18, "full", "#e2502a", "mound", P([4, 5], 4, 6, 4, 11), 6, { leaf: "lance", flower: "daisy", eye: "#7a2a1a", tall: true });
add("aster", "New England aster", AST, 30, 48, "full", "#8a4ad8", "mound", P([4, 5], 5, 9, 2, 11), undefined, { leaf: "lance", flower: "daisy", eye: "#f2c230", tall: true });
add("mums", "Garden mum", AST, 24, 24, "full", "#e88a2a", "mound", P([4, 5, 9], 4, 9, 2, 11), undefined, { leaf: "lobed", flower: "pompom" });
add("stokes_aster", "Stokes' aster", AST, 18, 18, "full", "#6a7ae8", "mound", P([4, 5], 4, 6, 2, 12, true), 8, { leaf: "lance", flower: "burst", tall: true });
add("daylily", "Daylily", "Asphodelaceae", 24, 30, "full", "#f28a1a", "mound", P([3, 4, 9], 3, 6, 2, 11), undefined, { leaf: "grass", flower: "trumpet", tall: true });
add("hosta", "Hosta", "Asparagaceae", 30, 18, "shade", "#c8b8e8", "mound", P([4, 5], 4, 7, 1, 11), undefined, { leaf: "heart", leafColor: ["#4f7a4a", "#d8e2a8"], flower: "spike", tall: true });
add("peony", "Peony", "Paeoniaceae", 36, 36, "full", "#f2a0b8", "mound", P([10], 3, 5, 1, 11), undefined, { compound: { n: 3, shape: "lance" }, flower: "pompom", tall: true });
add("bearded_iris", "Bearded iris", "Iridaceae", 18, 30, "full", "#6a4ac8", "bulb", P([8, 9], 3, 5, 1, 11), undefined, { leaf: "strap", leafColor: ["#6a8a7a"], flower: "cup" });
add("perennial_salvia", "Salvia ('May Night')", LAM, 18, 20, "full", "#5a3ab0", "mound", P([4, 5], 4, 5, 4, 11), 8, { leaf: "lance", flower: "spike", tall: true });
add("catmint", "Catmint (nepeta)", LAM, 30, 24, "full", "#9a8ae0", "mound", P([4, 5], 3, 5, 4, 11), undefined, { leaf: "heart", leafColor: ["#8a9a80"], flower: "spike", tall: true });
add("russian_sage", "Russian sage", LAM, 36, 48, "full", "#9a9ae0", "shrub", P([4, 5], 4, 7, 3, 11), undefined, { leaf: "thread", leafColor: ["#a8b0a0"], flower: "spike" });
add("yarrow", "Yarrow", AST, 24, 30, "full", "#f2d24a", "mound", P([4, 5], 4, 6, 3, 11), 6, { leaf: "thread", flower: "umbel", tall: true });
add("garden_phlox", "Garden phlox", "Polemoniaceae", 24, 36, "full", "#e88ad0", "mound", P([4, 5], 4, 7, 2, 11), undefined, { leaf: "lance", flower: "ball", tall: true });
add("creeping_phlox", "Creeping phlox", "Polemoniaceae", 24, 6, "full", "#c890e8", "sprawl", P([3, 4], 3, 4, 1, 13, true), undefined, { leaf: "grass", flower: "bowl" });
add("sedum", "Sedum ('Autumn Joy')", "Crassulaceae", 24, 24, "full", "#c8506a", "mound", P([4, 5], 4, 8, 3, 11), undefined, { leaf: "round", leafColor: ["#8aa880"], flower: "umbel", tall: true });
add("heuchera", "Coral bells (heuchera)", "Saxifragaceae", 18, 12, "part", "#f2a0b0", "mound", P([4, 5], 3, 5, 2, 13, true), undefined, { leaf: "round", leafColor: ["#6a2a4a", "#9a5a7a"], flower: "spike", tall: true });
add("astilbe", "Astilbe", "Saxifragaceae", 18, 24, "shade", "#f28ab0", "mound", P([4, 5], 4, 6, 1, 11), undefined, { compound: { n: 5, shape: "lance" }, flower: "plume", tall: true });
add("lambs_ear", "Lamb's ear", LAM, 18, 12, "full", "#b8a0d8", "mound", P([4, 5], 3, 6, 1, 13, true), undefined, { leaf: "ovate", leafColor: ["#c3cbc0"], flower: "spike", tall: true });
add("liatris", "Liatris (blazing star)", AST, 12, 36, "full", "#a03ac8", "mound", P([4, 5], 4, 7, 2, 11), undefined, { leaf: "grass", flower: "spike", tall: true });
add("butterfly_weed", "Butterfly weed", "Apocynaceae", 18, 24, "full", "#f2701a", "mound", P([4, 5], 5, 6, 2, 11), 8, { leaf: "lance", flower: "umbel", tall: true });
add("penstemon", "Penstemon (beardtongue)", "Plantaginaceae", 18, 30, "full", "#f2e8f0", "mound", P([4, 5], 4, 5, 2, 11), 8, { leaf: "lance", leafColor: ["#5a3a3a"], flower: "spike", tall: true });
add("columbine", "Columbine", "Ranunculaceae", 18, 24, "part", "#d8402a", "mound", P([3, 4], 3, 4, 2, 11), 8, { compound: { n: 3, shape: "round" }, flower: "trumpet", tall: true });
add("foxglove", "Foxglove", "Plantaginaceae", 18, 48, "part", "#c870b8", "mound", P([4, 9], 3, 5, 1, 12), 10, { leaf: "ovate", flower: "spike", tall: true });
add("hellebore", "Lenten rose (hellebore)", "Ranunculaceae", 18, 15, "shade", "#c8a0b0", "mound", P([3, 10], 1, 2, 2, 13, true), undefined, { compound: { n: 7, shape: "lance" }, flower: "bowl" });
add("bleeding_heart", "Bleeding heart", "Papaveraceae", 24, 24, "shade", "#f25a8a", "mound", P([3, 4], 3, 4, 1, 7), undefined, { compound: { n: 3, shape: "lobed" }, flower: "umbel", tall: true });
add("joe_pye", "Joe Pye weed", AST, 36, 72, "full", "#b0607a", "stalk", P([4, 5], 5, 8, 2, 11), undefined, { leaf: "lance", flower: "umbel" });
add("goldenrod", "Goldenrod", AST, 24, 36, "full", "#f2c21a", "mound", P([4, 5], 5, 9, 2, 11), undefined, { leaf: "lance", flower: "plume", tall: true });
add("perennial_verbena", "Verbena ('Homestead Purple')", "Verbenaceae", 30, 10, "full", "#8a2ab0", "sprawl", P([4, 5], 4, 5, 5, 11), undefined, { leaf: "lobed", flower: "umbel" });
add("veronica", "Veronica (speedwell)", "Plantaginaceae", 18, 18, "full", "#4a5ad8", "mound", P([4, 5], 4, 6, 2, 11), undefined, { leaf: "lance", flower: "spike", tall: true });
add("dianthus", "Dianthus (pinks)", "Caryophyllaceae", 12, 10, "full", "#f05a90", "mound", P([3, 4], 3, 5, 2, 13, true), 8, { leaf: "grass", leafColor: ["#8aa8a0"], flower: "bowl", tall: true });
add("baptisia", "Baptisia (false indigo)", FAB, 36, 36, "full", "#3a4ab0", "shrub", P([4], 4, 5, 1, 11), undefined, { compound: { n: 3, shape: "ovate" }, flower: "spike" });
add("amsonia", "Amsonia (bluestar)", "Apocynaceae", 36, 30, "full", "#8ab0e8", "mound", P([4], 3, 4, 1, 11), undefined, { leaf: "thread", flower: "umbel", tall: true });
add("christmas_fern", "Christmas fern", "Dryopteridaceae", 24, 18, "shade", "#2f5a2a", "mound", P([4], 1, 13, 0, 13, true), undefined, { leaf: "lance", leafColor: ["#2f5a2a"], flower: "none" });
add("japanese_painted_fern", "Japanese painted fern", "Athyriaceae", 18, 15, "shade", "#a8a8b8", "mound", P([4], 4, 13, 0, 11), undefined, { leaf: "lance", leafColor: ["#9aa0a8", "#7a3a5a"], flower: "none" });

// ================================================================ bulbs
group = "Bulbs";
add("hyacinth", "Hyacinth", "Asparagaceae", 6, 10, "full", "#8a7ae8", "bulb", P([10, 11], 2, 3, 1, 6), undefined, { leaf: "strap", flower: "spike" });
add("muscari", "Grape hyacinth", "Asparagaceae", 3, 6, "full", "#3a4ab0", "bulb", P([10], 2, 3, 1, 5), undefined, { leaf: "grass", flower: "spike" });
add("allium", "Ornamental allium", ALL, 8, 36, "full", "#9a4ad8", "bulb", P([10], 3, 5, 1, 7), undefined, { leaf: "strap", flower: "ball" });
add("dutch_iris", "Dutch iris", "Iridaceae", 4, 20, "full", "#3a5ad8", "bulb", P([10], 2, 5, 1, 7), undefined, { leaf: "grass", flower: "cup", eye: "#f2c230" });
add("snowdrop", "Snowdrop", ALL, 3, 6, "part", "#f8f8f4", "bulb", P([10], 1, 2, 1, 4), undefined, { leaf: "strap", flower: "cup" });
add("gladiolus", "Gladiolus", "Iridaceae", 6, 48, "full", "#f25a5a", "bulb", A([4, 5, 6], 3, 1), undefined, { leaf: "strap", flower: "spike" });
add("surprise_lily", "Surprise lily (lycoris)", ALL, 6, 24, "full", "#f2a0c0", "bulb", P([6, 7], 8, 8, 1, 9), undefined, { leaf: "strap", flower: "trumpet" });

// ================================================================ vines
group = "Vines & climbers";
add("clematis", "Clematis", "Ranunculaceae", 24, 96, "full", "#7a4ac8", "vine", P([3, 4], 3, 5, 2, 11), undefined, { compound: { n: 3, shape: "ovate" }, flower: "bowl", eye: "#f2e8a0" });
add("climbing_rose", "Climbing rose", ROS, 36, 120, "full", "#e2386a", "vine", P([2, 3], 3, 5, 4, 12), undefined, { compound: { n: 5, shape: "ovate" }, flower: "pompom" });
add("coral_honeysuckle", "Coral honeysuckle", "Caprifoliaceae", 36, 144, "full", "#d8302a", "vine", P([3, 4], 2, 4, 4, 13, true), undefined, { leaf: "round", flower: "trumpet" });
add("carolina_jessamine", "Carolina jessamine", "Gelsemiaceae", 36, 144, "full", "#f2d020", "vine", P([3, 4], 1, 3, 1, 13, true), undefined, { leaf: "lance", flower: "trumpet" });
add("passionflower", "Passionflower (maypop)", "Passifloraceae", 36, 120, "full", "#9a7ad8", "vine", P([4, 5], 5, 6, 3, 10), undefined, { leaf: "lobed", flower: "burst" });
add("american_wisteria", "American wisteria", FAB, 60, 180, "full", "#9a8ae0", "vine", P([3], 4, 5, 1, 11), undefined, { compound: { n: 9, shape: "ovate" }, flower: "spike" });
add("sweet_pea", "Sweet pea", FAB, 6, 60, "full", "#e88ac0", "vine", A([2, 3], 3, 2, false), 0, { compound: { n: 2, shape: "ovate" }, flower: "bowl" });
add("cypress_vine", "Cypress vine", "Convolvulaceae", 12, 120, "full", "#e2202a", "vine", A([5], 2, 3), 0, { leaf: "thread", flower: "trumpet" });
add("thunbergia", "Black-eyed Susan vine", "Acanthaceae", 18, 72, "full", "#f29a1a", "vine", A([5], 2, 4), 6, { leaf: "heart", flower: "bowl", eye: "#2a1a0e" });
add("mandevilla", "Mandevilla", "Apocynaceae", 24, 96, "full", "#e2386a", "vine", A([5], 1, 5), undefined, { leaf: "ovate", leafColor: ["#2f5a2a"], flower: "trumpet" });

// ================================================================ shrubs
group = "Shrubs";
add("knockout_rose", "Knock Out rose", ROS, 36, 36, "full", "#e2285a", "shrub", P([3, 4, 10], 3, 5, 6, 12), undefined, { compound: { n: 5, shape: "ovate" }, flower: "pompom" });
add("bigleaf_hydrangea", "Bigleaf hydrangea", "Hydrangeaceae", 48, 48, "part", "#6a8ae8", "shrub", P([3, 4, 10], 4, 6, 2, 11), undefined, { leaf: "ovate", flower: "ball" });
add("oakleaf_hydrangea", "Oakleaf hydrangea", "Hydrangeaceae", 72, 72, "part", "#f6f2e2", "shrub", P([3, 10], 4, 6, 2, 11), undefined, { leaf: "lobed", flower: "plume" });
add("panicle_hydrangea", "Panicle hydrangea", "Hydrangeaceae", 72, 84, "full", "#f6f2e8", "shrub", P([3, 10], 4, 7, 3, 11), undefined, { leaf: "ovate", flower: "plume" });
add("azalea", "Azalea (Encore)", "Ericaceae", 36, 36, "part", "#f25a9a", "shrub", P([3, 10], 1, 4, 1, 13, true), undefined, { leaf: "ovate", leafColor: ["#2f5a2a"], flower: "trumpet" });
add("boxwood", "Boxwood", "Buxaceae", 36, 36, "part", "#2f5a2a", "shrub", P([3, 10], 1, 13, 0, 13, true), undefined, { leaf: "round", leafColor: ["#2f5a2a"], flower: "none" });
add("holly", "Holly ('Nellie R. Stevens')", "Aquifoliaceae", 96, 180, "full", "#c42a2a", "shrub", P([3, 10], 1, 11, 3, 13, true), undefined, { leaf: "ovate", leafColor: ["#1f4a2a"], flower: "ball" });
add("butterfly_bush", "Butterfly bush (sterile)", "Scrophulariaceae", 60, 60, "full", "#8a4ac8", "shrub", P([4], 4, 6, 4, 11), undefined, { leaf: "lance", leafColor: ["#7a8a70"], flower: "spike" });
add("abelia", "Glossy abelia", "Caprifoliaceae", 48, 48, "full", "#f6eef0", "shrub", P([3, 10], 4, 6, 4, 12), undefined, { leaf: "ovate", flower: "trumpet" });
add("spirea", "Spirea", ROS, 36, 30, "full", "#f28ab0", "shrub", P([3, 10], 3, 5, 2, 11), undefined, { leaf: "ovate", flower: "umbel" });
add("forsythia", "Forsythia", "Oleaceae", 96, 96, "full", "#f6d01a", "shrub", P([3, 10], 3, 3, 1, 11), undefined, { leaf: "lance", flower: "ball" });
add("lilac", "Lilac", "Oleaceae", 72, 96, "full", "#b09ae0", "shrub", P([3, 10], 4, 4, 1, 11), undefined, { leaf: "heart", flower: "plume" });
add("viburnum", "Viburnum (arrowwood)", "Adoxaceae", 96, 96, "part", "#f6f4e8", "shrub", P([3, 10], 4, 5, 1, 11), undefined, { leaf: "ovate", flower: "umbel" });
add("beautyberry", "American beautyberry", LAM, 60, 60, "part", "#9a3ac8", "shrub", P([3, 10], 4, 9, 2, 11), undefined, { leaf: "ovate", flower: "ball" });
add("weigela", "Weigela", "Caprifoliaceae", 60, 60, "full", "#e2387a", "shrub", P([3, 10], 4, 5, 1, 11), undefined, { leaf: "ovate", leafColor: ["#5a3a3a"], flower: "trumpet" });
add("gardenia", "Gardenia ('Kleim's Hardy')", "Rubiaceae", 36, 30, "part", "#f8f6ee", "shrub", P([4], 1, 6, 1, 13, true), undefined, { leaf: "ovate", leafColor: ["#1f4a2a"], flower: "pompom" });
add("sweetspire", "Virginia sweetspire", "Iteaceae", 48, 48, "part", "#f6f4ea", "shrub", P([3, 10], 4, 5, 1, 11), undefined, { leaf: "ovate", flower: "spike" });
add("loropetalum", "Loropetalum", "Hamamelidaceae", 60, 60, "full", "#f25aa0", "shrub", P([4], 1, 3, 1, 13, true), undefined, { leaf: "ovate", leafColor: ["#4a1f3a"], flower: "burst" });
add("rose_of_sharon", "Rose of Sharon (shrub)", "Malvaceae", 72, 120, "full", "#c87ad8", "shrub", P([3, 10], 5, 7, 3, 11), undefined, { leaf: "lobed", flower: "bowl", eye: "#8a1f4a" });

// ================================================================ small trees
group = "Small trees";
add("dogwood", "Flowering dogwood", "Cornaceae", 240, 240, "part", "#f8f4ec", "tree", P([3, 10], 4, 4, 1, 11), undefined, { leaf: "ovate" });
add("japanese_maple", "Japanese maple", "Sapindaceae", 180, 180, "part", "#a82a2a", "tree", P([3, 10], 4, 13, 0, 11), undefined, { leaf: "lobed", leafColor: ["#8a2a2a"], flower: "none" });
add("little_gem_magnolia", "Magnolia ('Little Gem')", "Magnoliaceae", 120, 240, "full", "#f8f6ee", "tree", P([3, 10], 1, 5, 3, 13, true), undefined, { leaf: "ovate", leafColor: ["#1f4a2a"] });
add("crabapple", "Flowering crabapple", ROS, 180, 180, "full", "#f2a0b8", "tree", P([3, 10], 4, 4, 1, 11), undefined, { leaf: "ovate" });
add("vitex", "Vitex (chaste tree)", LAM, 144, 144, "full", "#8a6ad8", "tree", P([3, 10], 5, 6, 3, 11), undefined, { compound: { n: 5, shape: "lance" } });
add("fringe_tree", "White fringe tree", "Oleaceae", 180, 180, "full", "#f8f6ee", "tree", P([3, 10], 4, 5, 1, 11), undefined, { leaf: "ovate" });
add("serviceberry", "Serviceberry", ROS, 180, 240, "part", "#f8f6f0", "tree", P([3, 10], 3, 3, 1, 11), undefined, { leaf: "ovate" });

// ================================================================ grasses & groundcovers
group = "Grasses & groundcovers";
add("pink_muhly", "Pink muhly grass", "Poaceae", 36, 36, "full", "#e88ab8", "mound", P([4, 5], 4, 9, 2, 11), undefined, { leaf: "grass", flower: "plume", tall: true });
add("little_bluestem", "Little bluestem", "Poaceae", 18, 30, "full", "#b07a4a", "mound", P([4, 5], 4, 9, 2, 11), undefined, { leaf: "grass", leafColor: ["#7a9aa0"], flower: "plume", tall: true });
add("switchgrass", "Switchgrass", "Poaceae", 30, 60, "full", "#c8b07a", "mound", P([4, 5], 5, 8, 3, 11), undefined, { leaf: "grass", flower: "plume", tall: true });
add("blue_fescue", "Blue fescue", "Poaceae", 10, 10, "full", "#8aa8b8", "mound", P([3, 4], 1, 13, 0, 13, true), undefined, { leaf: "grass", leafColor: ["#8aa8b8"], flower: "none" });
add("liriope", "Liriope (monkey grass)", "Asparagaceae", 15, 12, "part", "#8a5ac8", "mound", P([3, 4, 10], 1, 8, 1, 13, true), undefined, { leaf: "grass", leafColor: ["#2f5a2a"], flower: "spike", tall: true });
add("mondo_grass", "Dwarf mondo grass", "Asparagaceae", 6, 4, "shade", "#1f4a2a", "mound", P([3, 4], 1, 13, 0, 13, true), undefined, { leaf: "grass", leafColor: ["#1f4a2a"], flower: "none" });
add("creeping_jenny", "Creeping Jenny", "Primulaceae", 24, 4, "part", "#c8e04a", "sprawl", P([4, 5], 3, 13, 0, 11), undefined, { leaf: "round", leafColor: ["#b8d84a"], flower: "none" });
add("creeping_thyme", "Creeping thyme", LAM, 18, 3, "full", "#c87ad0", "sprawl", P([4, 5], 3, 6, 1, 12, true), undefined, { leaf: "round", leafColor: ["#5a7a4a"], flower: "ball" });
add("ajuga", "Ajuga (bugleweed)", LAM, 12, 6, "part", "#4a4ad8", "mound", P([3, 4], 3, 4, 1, 13, true), undefined, { leaf: "ovate", leafColor: ["#4a2a4a"], flower: "spike", tall: true });

/** By id. */
export const CATALOG_BY_ID = new Map(CATALOG.map((c) => [c.pt.id, c]));
