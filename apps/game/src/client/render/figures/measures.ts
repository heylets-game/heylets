// A hero's proportions from their appearance, and whether people are drawn blocky or low-poly.

import { appearanceK, limbsOf, type Appearance } from "@heylets/world";
import { Measures, USUAL } from "./state";

/**
 * People (heroes, townsfolk and the humanoid enemies) are drawn low-poly, from tapered, faceted shapes with
 * exaggerated proportions (a big head, big hands and feet, broad shoulders over a narrow waist). The old box
 * people can be brought back per browser from the dev toolbox, to compare (it reloads the page); a hero who
 * has chosen how they look (appearance.ts) is low-poly regardless. The creatures (see rigFor) are drawn
 * low-poly too, from the same tapered, faceted shapes, and have no box models left.
 */
export const BLOCKY_KEY = "gq.dev.blockyPeople";
export const BLOCKY_PREF = (() => {
  try {
    return localStorage.getItem(BLOCKY_KEY) === "1";
  } catch {
    return false;
  }
})();
/** How much bigger a low-poly head is than the box head it stands in for: a hat or helmet drawn in its space grows with it. */
export const BIG_HEAD = 1.22;
export function measuresOf(look: Appearance | null): Measures {
  if (!look) return USUAL;
  const legs = limbsOf("legs", look);
  const arms = limbsOf("arms", look);
  const side = (s?: "right" | "left") => (s === "right" ? -1 : s === "left" ? 1 : 0);
  return {
    legs: appearanceK("height", look) * legs.len,
    girth: appearanceK("build", look),
    shoulders: appearanceK("shoulders", look),
    hips: appearanceK("hips", look),
    head: appearanceK("headSize", look),
    legGirth: legs.thick,
    armLen: arms.len,
    armGirth: arms.thick,
    peg: side(legs.side),
    hook: side(arms.side),
    bust: look.body === "female" ? 1 : 0,
  };
}
