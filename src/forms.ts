// Growth form of each plant (no three.js here, so the 2D plan can use it too).
import type { PlantType } from "./types";
import { CATALOG } from "./data/catalog";

export type Form = "bush" | "vine" | "sprawl" | "bulb" | "stalk" | "mound" | "shrub" | "tree";

/** Shape family per plant id. Anything not listed is guessed from its size / climber flag. */
const FORMS: Record<string, Form> = {
  tomato: "bush", jalapeno: "bush", serrano: "bush", ghost_pepper: "bush", bell_purple: "bush", basil: "bush",
  pole_bean: "vine", hyacinth_bean: "vine", cucumber: "vine", bottle_gourd: "vine", malabar_spinach: "vine", moonflower: "vine", morning_glory: "vine",
  pumpkin: "sprawl", spaghetti_squash: "sprawl", patty_pan: "sprawl", sweet_potato_vine: "sprawl", strawberry: "mound",
  lily: "bulb", tulip: "bulb", daffodil: "bulb", crocus: "bulb",
  sunflower: "stalk", hollyhock: "stalk", canna: "stalk", canna_yellow: "stalk", dahlia: "stalk",
  marigold: "mound", lettuce: "mound", radish: "mound", coleus: "mound", purple_shamrock: "mound", red_clover: "mound",
  mixed_flowers: "mound", wildflower_mix: "mound", black_eyed_susan: "mound", balloon_flower: "mound", milkweed: "mound",
  spider_plant: "mound", bee_balm: "mound", dill: "mound", snapdragon: "mound",
  nandina: "shrub", rose_mallow: "shrub", shrub_clump: "shrub",
  crape_myrtle: "tree", redbud: "tree",
};
for (const c of CATALOG) FORMS[c.pt.id] ??= c.form;

export function formOf(pt: PlantType): Form {
  if (FORMS[pt.id]) return FORMS[pt.id];
  if (pt.climber) return "vine";
  if (pt.heightIn >= 120) return "tree";
  if (pt.perennial && pt.heightIn >= 48 && pt.spreadIn >= 36) return "shrub";
  if (pt.heightIn >= 48) return "stalk";
  if (pt.spreadIn > pt.heightIn * 2) return "sprawl";
  return "mound";
}
