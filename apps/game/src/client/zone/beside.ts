// What stands within the hero's reach on the map (a door, a chest, a crate, a torch on the ground, mushrooms, a cave's
// mouth), and the words for it. The bar's line, the buttons over it and the card under the pointer all ask here.

import { hexDistance, type HexPos } from "@heylets/core";
import type { Poi, Unit, ZoneView } from "@heylets/world";

/** What the hero could reach out and use from where they stand. */
export interface Beside {
  /** A torch burning on the ground. */
  torch?: HexPos;
  /** A locked door. */
  door?: Poi;
  chest?: Poi;
  crate?: Poi;
  /** Glowing mushrooms. */
  glow?: Poi;
  /** At a cave's way out. */
  atMouth: boolean;
}

const near = (at: HexPos, hero: Pick<Unit, "pos">) => hexDistance(at, hero.pos) <= 1;

export function besideHero(state: ZoneView, hero: Pick<Unit, "pos">): Beside {
  const place = (kind: Poi["kind"]) => state.map.pois.find((p) => p.kind === kind && !p.cleared && near(p.pos, hero));
  return {
    torch: Object.keys(state.lights ?? {}).map((k) => { const [q, r] = k.split(",").map(Number); return { q, r }; }).find((at) => near(at, hero)),
    door: place("gate"),
    chest: place("cache"),
    crate: place("crate"),
    glow: place("glowcap"),
    atMouth: isCave(state) && near(mouthOf(state), hero),
  };
}

export const isCave = (state: ZoneView) => state.options.biome === "caves";
/** The way out: the cave's mouth, or (should a cave ever come without one) where heroes arrive. */
export const mouthOf = (state: ZoneView): HexPos => state.map.pois.find((p) => p.kind === "landing")?.pos ?? state.start;

/** The keys on the party's one ring, in words. */
export const keysText = (keys: number) => (keys === 1 ? "1 key" : `${keys} keys`);

/** What a chest is called: "the hoard", or, to start a line, "The hoard". */
export function chestName(p: { loot?: string }, cap = false): string {
  const n = p.loot === "hoard" ? "the hoard" : p.loot === "vault" ? "the strongbox" : "the chest";
  return cap ? n.charAt(0).toUpperCase() + n.slice(1) : n;
}
/** Whether the band that guards it still has anyone standing. */
export const chestGuarded = (state: Pick<ZoneView, "units">, p: { guard?: string }) => !!p.guard && state.units.some((u) => u.group === p.guard && !u.down);
