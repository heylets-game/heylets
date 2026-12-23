// The scenes that can be played and pictured (see README.md here): each sets a small board, says who does what, and is
// played by the game's own renderer. The rules do the rest, with the dice thrown again until what is wanted comes up.

import type { HexPos } from "@heylets/core";
import { standInHero } from "../../../../packages/world/src/zone/zone";
import { at, flatBoard, must, standEnemy, standHero } from "../../../../packages/world/src/test/zoneBoard";
import { makeQueued, type Queued } from "./queued";
import type { Tile } from "../../../../packages/world/src/map";
import type { Unit, ZoneAction, ZoneEvent, ZoneState } from "../../../../packages/world/src/zone/types";

export interface Scene {
  about: string;
  /** The hex the camera looks at, and from how far (24 is the game's usual; 12 left out). */
  look: HexPos;
  far?: number;
  /** How the board stands before anything is done. */
  board(): ZoneState;
  /** What is done, one after another. `until`: thrown again on other dice till this is so of what comes of it. */
  acts: { does: ZoneAction | ((state: ZoneState) => ZoneAction); until?: (events: ZoneEvent[], after: ZoneState) => boolean }[];
}

/** Every action of a scene done, as the updates a client would be sent. */
export function stage(scene: Scene): { start: ZoneState; updates: Queued[] } {
  const start = scene.board();
  let state = start;
  const updates = scene.acts.map(({ does, until }, n) => {
    const action = typeof does === "function" ? does(state) : does;
    for (let seed = 1; seed <= 2000; seed++) {
      const events: ZoneEvent[] = [];
      const before = { ...structuredClone(state), rng: seed };
      const after = must(before, action, events);
      if (until && !until(events, after)) continue;
      state = after;
      return makeQueued({ before, after, events });
    }
    throw new Error(`Act ${n + 1} (${action.type}) never came out as wanted.`);
  });
  return { start, updates };
}

// ---------- what the boards are made of ----------

const on = (spots: HexPos[], over: Partial<Tile>) => (t: Tile) => {
  if (spots.some((p) => p.q === t.q && p.r === t.r)) Object.assign(t, over);
};
const hero = (state: ZoneState, id: string, classId: string, pos: HexPos, over: Partial<Unit> = {}) =>
  Object.assign(standHero(state, id, pos, { classId, level: 10, abilities: [], items: { healing: 2 } }), { name: id[0].toUpperCase() + id.slice(1), outfit: standInOutfit(classId) }, over);
/** (The game dresses a stand-in by their class: the same here.) */
const standInOutfit = (classId: string) => standInHero(classId, "x", 10)?.outfit;
/**
 * Everyone near enough in a fight, in the game's own combat sandbox: anyone in it may then act at once, an enemy too, with
 * no turns to wait through. (An action of theirs is asked for by Ann, whose game it is.)
 */
const fight = (state: ZoneState): ZoneState => must(must(state, { type: "dev", by: "ann", dev: { op: "sandbox", on: true } }), { type: "dev", by: "ann", dev: { op: "start_fight" } });
const foeAt = (state: ZoneState, pos: HexPos): string => state.units.find((u) => u.side === "enemy" && u.pos.q === pos.q && u.pos.r === pos.r)!.id;
const told = (kind: ZoneEvent["t"], id?: string) => (events: ZoneEvent[]) => events.some((e) => e.t === kind && (!id || ("id" in e && e.id === id)));

// ---------- the scenes ----------

const PIT = [at(8, 5), at(8, 6), at(8, 7), at(9, 5), at(9, 6), at(9, 7), at(10, 6)];

/** Ann with her back to a pit and a bandit before her, and Bob near enough to help her up: she is shoved in, and he gets her out. */
const overboard = (pit: "water" | "lava" | "void"): Scene => ({
  about: `A hero is shoved into ${pit === "water" ? "deep water" : pit === "lava" ? "lava" : "the void"}, is an orb at the edge, and is helped up`,
  look: at(7, 6),
  board() {
    const state = flatBoard({
      rng: 1,
      start: at(2, 6),
      gone: pit === "void" ? PIT : [],
      ...(pit === "void" ? {} : { edit: on(PIT, { biome: "water", ...(pit === "lava" ? { clime: "ash" as const } : {}) }) }),
    });
    if (pit === "void") state.scene = { site: "ruins", backdrop: "abyss" };
    hero(state, "ann", "paladin", at(7, 6));
    hero(state, "bob", "druid", at(4, 8), { controller: "ann" });
    standEnemy(state, "bandit", at(6, 6), "g1", { hp: 200, maxHp: 200 });
    return fight(state);
  },
  acts: [
    // Its turn, and then the sandbox off: it plays it as it would in any fight, and with her back to a pit it shoves her.
    { does: (s) => ({ type: "dev", by: "ann", dev: { op: "set_turn", unit: foeAt(s, at(6, 6)) } }) },
    { does: { type: "dev", by: "ann", dev: { op: "sandbox", on: false } }, until: told("sunk", "ann") },
    { does: { type: "dev", by: "ann", dev: { op: "sandbox", on: true } } },
    { does: { type: "move", by: "ann", unit: "bob", to: at(6, 7) } },
    { does: { type: "common", by: "ann", unit: "bob", what: "help", target: "ann" }, until: told("up", "ann") },
  ],
});

const DOOR = at(7, 6);

export const SCENES: Record<string, Scene> = {
  "hero-into-water": overboard("water"),
  "hero-into-lava": overboard("lava"),
  "hero-into-void": overboard("void"),
  "enemy-into-lava": {
    about: "An enemy is shoved into lava, and is gone for good",
    look: at(7, 6),
    board() {
      const state = flatBoard({ rng: 1, start: at(2, 6), edit: on(PIT, { biome: "water", clime: "ash" }) });
      hero(state, "ann", "paladin", at(6, 6));
      standEnemy(state, "bandit", at(7, 6));
      standEnemy(state, "bandit", at(3, 3), "g1", { hp: 200, maxHp: 200 });
      return fight(state);
    },
    acts: [{ does: (s) => ({ type: "common", by: "ann", unit: "ann", what: "shove", target: foeAt(s, at(7, 6)) }), until: told("sunk") }],
  },
  "enemy-shield": {
    about: "A shielded enemy is struck: the shield is on its bar, and wears down",
    look: at(7, 6),
    far: 10,
    board() {
      const state = flatBoard({ rng: 1, start: at(2, 6) });
      hero(state, "ann", "paladin", at(6, 6), { abilities: ["bash"] });
      standEnemy(state, "brute", at(7, 6), "g1", { hp: 60, maxHp: 100 });
      const begun = fight(state);
      begun.units.find((u) => u.side === "enemy")!.conditions.push({ kind: "bolstered", rounds: 5, amount: 40 });
      return begun;
    },
    acts: [{ does: (s) => ({ type: "use", by: "ann", unit: "ann", ability: "bash", target: foeAt(s, at(7, 6)) }), until: told("hit") }],
  },
  "door-opens": {
    about: "A locked door in a wall is opened with a key: the way stays shut until it is seen to open",
    look: DOOR,
    board() {
      const wall = [3, 4, 5, 7, 8, 9].map((row) => at(7, row));
      const state = flatBoard({ rng: 1, start: at(2, 6), edit: (t) => (on(wall, { biome: "rock" })(t), on([DOOR], { biome: "gate" })(t)) });
      state.map.pois.push({ id: "door", kind: "gate", pos: DOOR, hidden: false, cleared: false, usedBy: [], enemies: [] });
      state.keys = 1;
      hero(state, "ann", "paladin", at(6, 6));
      return state;
    },
    acts: [{ does: { type: "unlock", by: "ann", unit: "ann", poi: "door" }, until: told("door") }],
  },
};
