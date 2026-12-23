// Light and the dark. Underground (a caves zone) nothing is lit but what
// a torch or a fire lights, and the daylight at the mouth: a lit torch held in a hero's off hand, one
// thrown down and still burning, a Paladin's lantern helm, a lantern held, and the ground on fire. A hero can only
// make out an enemy that stands in the light or right beside one of the
// party; one in the dark cannot be picked out to strike or shoot at, and a
// blow at one that is beside you but unlit is struck blind (disadvantage).
// The things of the caves see in the dark: the enemy is never hampered.
//
// Everywhere else it is light enough to see: all of this is a no-op.

import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { gap, inFight, sees, span } from "./geometry";
import { propOf } from "./props";
import { AURAS, FIRE_GLOW, LIGHT_RADIUS } from "./kit";
import { GLOWCAP_LIGHT } from "./forage";
import { wearsLanternHelm } from "../gear/garb";
import { passiveDefs } from "../classpassives";

/** How far the daylight at a cave mouth reaches into the dark. */
export const DAYLIGHT_RADIUS = 2;
import type { Unit, ZoneState } from "./types";

/** Whether a hero has a lantern helm on, drawn or worn hidden: it lights the dark round them as a held torch does. */
export const carriesLantern = (u: Unit): boolean => u.side === "hero" && (!!u.lantern || wearsLanternHelm(u.kind, u.outfit));

/** Whether this zone is dark but where it is lit. */
export const isDark = (state: Pick<ZoneState, "options">): boolean => state.options.biome === "caves";

/** What gives light, and how far it reaches. */
export function lightSources(state: ZoneState): { at: HexPos; radius: number }[] {
  const out: { at: HexPos; radius: number }[] = [];
  for (const u of state.units) if ((u.torch ?? 0) > 0) out.push({ at: u.pos, radius: LIGHT_RADIUS });
  // A hero in a lantern helm carries a torch's light on their head, and it never burns down.
  for (const u of state.units) if (!u.torch && carriesLantern(u)) out.push({ at: u.pos, radius: LIGHT_RADIUS });
  // A light held in the hand (PassiveDef `light`: the Signal Lantern's Lamplight), the brightest they hold.
  for (const u of state.units) {
    const radius = u.down ? 0 : Math.max(0, ...passiveDefs(u.passives).map((d) => d.light ?? 0));
    if (radius > 0) out.push({ at: u.pos, radius });
  }
  // An enemy marked with a condition one of its foes' passives makes shine (PassiveDef `foesWith`: Bright Beacons),
  // whether that foe is up or down.
  for (const u of state.units) {
    for (const d of passiveDefs(u.passives)) {
      const shine = d.foesWith;
      if (!shine?.light) continue;
      for (const foe of state.units) if (foe.side !== u.side && !foe.down && foe.conditions.some((c) => c.kind === shine.condition)) out.push({ at: foe.pos, radius: shine.light });
    }
  }
  // A hero shining with a Beacon Aura.
  for (const u of state.units) if (!u.down && u.conditions.some((c) => c.kind === "beacon")) out.push({ at: u.pos, radius: AURAS.beaconLight });
  for (const key of Object.keys(state.lights ?? {})) {
    const [q, r] = key.split(",").map(Number);
    out.push({ at: { q, r }, radius: LIGHT_RADIUS });
  }
  // Glowing mushrooms, until they are picked.
  for (const p of state.map.pois) if (p.kind === "glowcap" && !p.cleared) out.push({ at: p.pos, radius: GLOWCAP_LIGHT });
  // Braziers, campfires and whatever else burns or glows where it stands.
  for (const t of state.map.tiles) {
    const glow = t.prop ? propOf(t)?.light : undefined;
    if (glow) out.push({ at: { q: t.q, r: t.r }, radius: glow });
  }
  // Daylight falls in at the way out.
  for (const p of state.map.pois) if (p.kind === "landing") out.push({ at: p.pos, radius: DAYLIGHT_RADIUS });
  for (const [key, s] of Object.entries(state.surfaces)) {
    if (s.kind !== "fire") continue;
    const [q, r] = key.split(",").map(Number);
    out.push({ at: { q, r }, radius: FIRE_GLOW });
  }
  return out;
}

/** Every lit hex, by key. Null where it is not dark at all. Light does not go round rock. */
export function litHexes(state: ZoneState): Set<string> | null {
  if (!isDark(state)) return null;
  const lit = new Set<string>();
  const sources = lightSources(state);
  if (sources.length === 0) return lit;
  for (const t of state.map.tiles) {
    for (const s of sources) {
      const d = hexDistance(s.at, t);
      if (d <= s.radius && (d <= 1 || sees(state.map, s.at, t))) {
        lit.add(posKey(t));
        break;
      }
    }
  }
  return lit;
}

/** Whether a hex lies in the dark. */
export const inDark = (state: ZoneState, pos: HexPos, lit: Set<string> | null = litHexes(state)): boolean => !!lit && !lit.has(posKey(pos));

/** Whether the party can make this unit out: it stands in the light, or right beside a hero. */
export function seenByHeroes(state: ZoneState, unit: Unit, lit: Set<string> | null = litHexes(state)): boolean {
  if (!lit || span(unit).some((p) => lit.has(posKey(p)))) return true;
  return state.units.some((h) => h.side === "hero" && !h.down && gap(h, unit) <= 1);
}

/** The enemies the dark hides from the party right now. */
export function hiddenEnemies(state: ZoneState): string[] {
  const lit = litHexes(state);
  if (!lit) return [];
  return state.units.filter((u) => u.side === "enemy" && !u.down && !seenByHeroes(state, u, lit)).map((u) => u.id);
}

/** Hidden enemies that are not in a fight are not sent to the client at all. */
export const sentToClient = (state: ZoneState, hidden: ReadonlySet<string>) => (u: Unit): boolean => !hidden.has(u.id) || inFight(state, u.id);
