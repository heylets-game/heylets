// Shared setup for the zone tests: a flat board, heroes and enemies set on it, and the moves most of them make.
import { expect } from "vitest";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { type HexPos } from "@heylets/core";
import { ABILITIES } from "../content";
import { type Tile } from "../map";
import { blast } from "./geometry";
import { rangeFor } from "./rules";
import { GARB_HAT, LANTERN_HELM_ICON } from "../gear/garb";
import { type Outfit } from "../gear/outfit";
import type { SurfaceKind, Unit, ZoneAction, ZoneEvent, ZoneState } from "./types";



/** A Diving Helm on the head: a Paladin in it has no lantern helm to light the dark. */
export const IN_A_DIVING_HELM: Outfit = { helmet: { icon: "heavy-helm", ref: "diving_helm", rarity: "common" } };
/** The Lighthouse Paladin's starter hat on the head: the lantern helm. */
export const IN_THE_LANTERN_HELM: Outfit = { helmet: { icon: LANTERN_HELM_ICON, ref: GARB_HAT, rarity: "common" } };
/** Any other class's starter hat: a plain knitted cap. */
export const IN_A_KNIT_CAP: Outfit = { helmet: { icon: "knit-cap", ref: GARB_HAT, rarity: "common" } };

/** A flat, open board with nothing on it. */
export const board = (edit: (tile: Tile) => void = () => {}): ZoneState => flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { shareTurns: true }, edit });
export const tileEdit = (pos: HexPos, change: Partial<Tile>) => (t: Tile) => { if (t.q === pos.q && t.r === pos.r) Object.assign(t, change); };

export const hero = (state: ZoneState, id: string, classId: string, pos: HexPos): Unit =>
  standHero(state, id, pos, {
    classId, level: 1,
    abilities: classId === "rogue" ? ["bow_shot", "stab"] : classId === "mage" ? ["shock", "mend"] : ["bash", "block"],
    items: { healing: 2, poison: 2, fire: 1, oil: 1, water: 1 },
  });
export const zoneBlastCount = (state: ZoneState, pos: HexPos) => blast(state.map, pos, 1).length;
export const paint = (state: ZoneState, kind: SurfaceKind | null, hexes: HexPos[]) => must(state, { type: "dev", by: "dev", dev: { op: "paint", kind, hexes } });
/** Set the nearest group on a hero where they stand, without anyone having to walk up to anyone. */
export const provoke = (state: ZoneState, by = "ann", sink: ZoneEvent[] = []) => must(state, { type: "dev", by, dev: { op: "start_fight" } }, sink);
/** Put a hero in a fight with one enemy, with the enemy AI off, and it is the hero's turn. */
export function duel(kind = "bandit", classId = "paladin", heroAt = at(5, 6), enemyAt = at(8, 6)) {
  let state = board();
  state.aiOff = true;
  hero(state, "ann", classId, heroAt);
  const foe = enemy(state, kind, enemyAt);
  // A step toward it, and the fight is on (by walking up to it, if that step did; set on them, if not).
  state = must(state, { type: "move", by: "ann", unit: "ann", to: { q: heroAt.q + 1, r: heroAt.r } });
  if (!state.encounter) state = provoke(state);
  // The enemy's turn (if it won initiative) passes with the AI off.
  expect(state.encounter?.acting).toEqual(["ann"]);
  return { state, foe: foe.id };
}

/** Ann uses an ability, at a target or a hex if it takes one. */
export const use = (ability: string, aim: { target?: string; at?: HexPos; hexes?: HexPos[] } = {}): ZoneAction => ({ type: "use", by: "ann", unit: "ann", ability, ...aim });
/** Everyone sharing ann's turn ends it (conditions run down as a shared turn ends, not as each one in it does). A stand-in or a summon is ended by whoever plays it. */
export function endShared(state: ZoneState, sink: ZoneEvent[] = []): ZoneState {
  for (const id of [...state.encounter!.acting]) if (!state.encounter!.done.includes(id) && !unit(state, id).down) state = must(state, { type: "end_turn", by: unit(state, id).controller ?? id, unit: id }, sink);
  return state;
}
/** On to ann's next turn. */
export function nextTurn(state: ZoneState, sink: ZoneEvent[] = []): ZoneState {
  state = endShared(state, sink);
  while (!state.encounter!.acting.includes("ann") || state.encounter!.done.includes("ann")) state = must(state, { type: "timeout" }, sink);
  return state;
}
/** The action tried on fresh seeds until it hits `target` and `want` holds: the state after, and what it said. */
export const untilHit = (state: ZoneState, action: ZoneAction, target: string, want: (events: ZoneEvent[]) => boolean = () => true) => {
  for (let seed = 1; seed < 120; seed++) {
    const tryState = structuredClone(state);
    tryState.rng = seed;
    const events: ZoneEvent[] = [];
    const next = must(tryState, action, events);
    if (events.some((e) => e.t === "hit" && e.target === target) && want(events)) return { state: next, events };
  }
  throw new Error("never landed");
};
export const failedSave = (events: ZoneEvent[]) => events.some((e) => e.t === "roll" && e.roll.kind === "save" && !e.roll.ok);
export const savedAll = (events: ZoneEvent[]) => events.some((e) => e.t === "roll" && e.roll.kind === "save") && !failedSave(events);

/** An ability's damage dice, from its content. */
export const abilityDiceOf = (id: string) => rangeFor(ABILITIES[id].damage ?? 0);
