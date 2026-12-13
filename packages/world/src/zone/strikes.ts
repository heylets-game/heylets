// An enemy's ability aimed by hand: the combat sandbox (the Maps tab), where the dev plays the enemy too. What it
// does once aimed is the same as when the enemy's own turn uses it (combat.ts useAbility); this is only what it is
// aimed at, whether it reaches, and what it would land on, for the map to show before it is used.

import type { HexPos } from "@heylets/core";
import { aimReaches, strikeReaches } from "./behaviours";
import { alliesReached } from "./combat";
import { burstHexes, dashWay, scuttleWay, spreadHexes } from "./aim";
import { dashes, dashWide, effectOf, scuttleHexes, spreadOf } from "./spec";
import { sameHex, span } from "./geometry";
import { ENEMY_BURST } from "./kit";
import { type EnemyStrike } from "./enemystats";
import { quakeHexes } from "./weather";
import { kinSpots } from "./summon";
import type { Unit, ZoneState } from "./types";

/**
 * What an enemy ability is aimed at: `self`, nothing (a burst round it, a call to its own side or for more of it, a blow at
 * the ship's hull, a dive); `hex`, a hex (one that
 * lands on a clump of hexes or a blast of them, sweeps through rows of them, reaches over a cone or down a line of them, or dashes through a line of them); `unit`, one of the other side (a blow, a shot, a leap).
 */
export type StrikeAim = "self" | "hex" | "unit";

export const strikeAim = (attack: EnemyStrike): StrikeAim => {
  const { kind } = attack.spec.reach;
  // A scuttle is run to a hex, though its reach is its user alone.
  return kind === "single" ? "unit" : kind === "spread" || kind === "dash" || scuttleHexes(attack.spec) > 0 ? "hex" : "self";
};

/** Why `enemy` cannot use `attack` on this aim from where it stands, in words, or null if it can. `anywhere`: range and line of sight are not asked. */
export function checkStrike(state: ZoneState, enemy: Unit, attack: EnemyStrike, aim: { target?: Unit; at?: HexPos }, anywhere = false): string | null {
  const kind = strikeAim(attack);
  if (kind === "unit") {
    if (!aim.target || aim.target.side === enemy.side || aim.target.down) return "Pick one of the other side, standing.";
    return anywhere || strikeReaches(state, enemy, enemy.pos, attack, aim.target) ? null : `${attack.name} does not reach them from there.`;
  }
  if (kind === "hex") {
    if (!aim.at) return "Pick a hex.";
    const run = effectOf(attack.spec, "scuttle");
    if (run) return scuttleWay(state, enemy, aim.at, run.hexes, run.through) ? null : "It cannot run there from here.";
    const spread = spreadOf(attack.spec);
    if (spread && ["sweep", "cone", "line"].includes(spread.shape)) return sameHex(aim.at, enemy.pos) ? "Pick a hex to aim toward." : null;
    if (dashes(attack.spec)) {
      if (sameHex(aim.at, enemy.pos)) return "Pick a hex to dash toward.";
      return dashWay(state, enemy, enemy.pos, aim.at, attack.range, dashWide(attack.spec)) ? null : `There is nowhere to come to rest that way.`;
    }
    return anywhere || aimReaches(state, enemy, enemy.pos, attack, aim.at) ? null : `${attack.name} does not reach there from here.`;
  }
  return null;
}

/** The hexes `attack` would land on, used by `enemy` from where it stands at `at` (its target's hex, for one aimed at a unit). */
export function strikeHexes(state: ZoneState, enemy: Unit, attack: EnemyStrike, at?: HexPos): HexPos[] {
  const { spec } = attack;
  if (spec.reach.kind === "allies") return alliesReached(state, enemy, enemy.pos, attack).map((u) => u.pos);
  // An Earthquake shakes the ground round all of a big one; a burst reaches out from any of its hexes.
  if (effectOf(spec, "quake")) return quakeHexes(state, span(enemy), ENEMY_BURST);
  const field = effectOf(spec, "field");
  if (field) return quakeHexes(state, span(enemy), field.radius);
  const summon = effectOf(spec, "summon");
  if (summon) return kinSpots(state, enemy, summon.call);
  if (strikeAim(attack) === "self") return burstHexes(state, enemy, attack.range);
  if (!at) return [];
  const run = effectOf(spec, "scuttle");
  if (run) return scuttleWay(state, enemy, at, run.hexes, run.through) ?? [];
  const spread = spreadHexes(state, spec, enemy.pos, at);
  if (spread) return spread;
  if (dashes(spec)) {
    const way = dashWay(state, enemy, enemy.pos, at, attack.range, dashWide(attack.spec));
    // A band shows all of it, the hex it comes to rest on within it.
    return way ? [...way.struck, ...(way.struck.some((p) => sameHex(p, way.land)) ? [] : [way.land])] : [];
  }
  return [at];
}
