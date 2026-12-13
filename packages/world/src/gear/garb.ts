// A hero's starting clothes (garb), made in their class's colours, and the Paladin's lantern helm that is its hat.

import type { GearMaterial } from "./item";
import type { Outfit } from "./outfit";
import type { GearProfile } from "./profile";

/**
 * Starting clothes: a class's own hat, tunic, trousers and shoes as items, worn from the first day. They
 * give no armor and never drop or sell in the shop; they are there so a hero can take them off (and be
 * seen in what is under them) or swap them for armor. Drawn in the wearer's class colours.
 */
export const GARB_PREFIX = "garb_";

/** The starter hat's ref. */
export const GARB_HAT = "garb_hat";

export type GarbPiece = "hat" | "tunic" | "trousers" | "shoes";

/** The pieces of starting clothes. `piece` names the class's own picture of it (garbIcon); `icon` is the plain one, for a piece with no class. */
export const GARB: { slot: "helmet" | "body" | "legs" | "boots"; ref: string; name: string; piece: GarbPiece; icon: string; material: GearMaterial }[] = [
  { slot: "helmet", ref: GARB_HAT, name: "Hat", piece: "hat", icon: "knit-cap", material: "cloth" },
  { slot: "body", ref: "garb_tunic", name: "Tunic", piece: "tunic", icon: "naval-tunic", material: "cloth" },
  { slot: "legs", ref: "garb_trousers", name: "Trousers", piece: "trousers", icon: "armored-pants", material: "cloth" },
  { slot: "boots", ref: "garb_shoes", name: "Shoes", piece: "shoes", icon: "deck-boots", material: "cloth" },
];

/**
 * What each piece of starting clothes is made with (profileOfRef), as a base is: its stats, type bonus and traits. Each
 * is made as a common piece of tier 1 (starterGarb). None is set yet: a profile with no stats spends evenly over all six
 * (DEFAULT_STATS), and with no type bonus or traits it adds nothing else.
 */
export const GARB_PROFILES: Record<string, GearProfile> = Object.fromEntries(GARB.map((g) => [g.ref, {}]));

/** What a hero starts with is made as a common piece of this tier, a drop's way, from its profile. */
export const STARTER_TIER = 1;

/**
 * The icon of a class's own piece of starting clothes, "garb-tunic:sage": pictured in that class's look, as
 * it is drawn on a hero of that class. Read back with parseGarbIcon.
 */
export const garbIcon = (piece: GarbPiece, classId: string) => `garb-${piece}:${classId}`;

export function parseGarbIcon(icon: string): { piece: GarbPiece; classId: string } | null {
  const m = /^garb-(hat|tunic|trousers|shoes):([a-z_]+)$/.exec(icon);
  return m ? { piece: m[1] as GarbPiece, classId: m[2] } : null;
}

/** The class whose own hat is a lantern helm: a steel helm with a little lantern burning on top. */
export const LANTERN_HELM_CLASS = "paladin";

/** The lantern helm's icon: the Lighthouse Paladin's starter hat is saved with it, and it is what makes a hat one. */
export const LANTERN_HELM_ICON = "lantern-helm";

/**
 * Whether this hat, on someone of this class, is a lantern helm: the Lantern Helm itself (on whoever has it on: it
 * can be passed on through the crew's chest), or any starter hat on a Lighthouse Paladin, whose own hat is the helm.
 */
export function isLanternHelm(classId: string, helmet: { icon: string; ref: string }): boolean {
  return helmet.icon === LANTERN_HELM_ICON || (helmet.ref === GARB_HAT && classId === LANTERN_HELM_CLASS);
}

/**
 * Whether a hero is drawn in a lantern helm, which lights the dark around them as far as a held torch does and
 * never burns down: a hat that is one (isLanternHelm), or a Paladin's own class hat on a figure with nothing on the
 * head and no look of their own chosen. The one rule for what is drawn and what is lit; a helm worn hidden still
 * lights (HeroSheet.lantern), since hidden gear is worn for what it does.
 */
export function wearsLanternHelm(classId: string, outfit: Outfit | undefined): boolean {
  const helmet = outfit?.helmet;
  if (helmet) return isLanternHelm(classId, helmet);
  return classId === LANTERN_HELM_CLASS && !outfit?.appearance;
}
