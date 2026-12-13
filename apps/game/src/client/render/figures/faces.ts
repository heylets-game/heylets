// A townsperson's or enemy's own face, picked from their name or kind.

import { APPEARANCE_OPTIONS, HAIR_COLORS, SKIN_TONES, type Appearance } from "@heylets/world";

/** A townsperson's face and hair, picked for them from a name (see faceFor): what a hero chooses for themselves. */
export type Face = Pick<Appearance, "headShape" | "ears" | "hairStyle" | "eyes" | "nose" | "mustache" | "beard"> & { skin?: string; hair?: string };
/** The kinds that are townsfolk, each given a face of their own (see faceFor). */
export const TOWNSFOLK = /^(npc|dealer|regular_|salesman_|keeper_)/;
/** The enemies drawn as people, each given a face of its own by its id (see faceFor), so no two in a fight are twins. */
const FACED_FOES = new Set(["bandit", "brute", "archer", "cultist", "acolyte", "cutthroat", "gunner", "fanatic", "dark_knight"]);
/** Of those, the living raiders, who also get their own skin, hair colour and facial hair; the drowned and the stone keep their look's. */
export const COLOURED_FOES = new Set(["bandit", "brute", "archer", "cutthroat", "gunner", "fanatic"]);
/** Whether a kind's figure picks its face from a key (makeFigure's `face`): townsfolk and the enemies drawn as people. */
export const hasOwnFace = (kind: string) => TOWNSFOLK.test(kind) || FACED_FOES.has(kind);
/** Skin tones and hair colours a townsperson may have: the everyday ones, not the painted. */
const TOWN_SKIN = SKIN_TONES.slice(0, 8);
const TOWN_HAIR = HAIR_COLORS.slice(0, 9);
/**
 * A face for a townsperson, the same every time for the same `key` (their id, or their kind for one who is always
 * the same person): head shape, ears, hair, eyes and nose. With `colours` (a generic villager), their skin and
 * hair colour too, and a mustache or beard on some; a named one keeps the colouring and facial hair their look gives.
 */
export function faceFor(key: string, colours: boolean): Face {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  const pick = <T extends { id: string }>(list: readonly T[]): T["id"] => list[Math.floor(next() * list.length)].id;
  const o = APPEARANCE_OPTIONS;
  // The eyes townsfolk are drawn with: the first six there were, so each keeps the eyes they had.
  const TOWN_EYES: readonly string[] = ["round", "big", "beady", "narrow", "sleepy", "fierce"];
  const f: Face = {
    headShape: pick(o.headShape),
    ears: pick(o.ears),
    hairStyle: pick(o.hairStyle),
    // (Not a patch: that is a hero's choice. Picked from the same six as ever, so each keeps the eyes they had.)
    eyes: pick(o.eyes.filter((e) => TOWN_EYES.includes(e.id))),
    // (From the noses there were before the rounded one, so each keeps the nose they had.)
    nose: pick(o.nose.filter((n) => n.id !== "rounded")),
    // A villager may have a mustache, a beard or both; a named townsperson has only what their look gives them.
    mustache: !colours || next() < 0.6 ? "none" : pick(o.mustache),
    // (From the beards there were before big chops, so each keeps the beard they had.)
    beard: !colours || next() < 0.65 ? "none" : pick(o.beard.filter((b) => b.id !== "bigChops")),
  };
  if (colours) {
    f.skin = TOWN_SKIN[Math.floor(next() * TOWN_SKIN.length)];
    f.hair = TOWN_HAIR[Math.floor(next() * TOWN_HAIR.length)];
  }
  return f;
}
