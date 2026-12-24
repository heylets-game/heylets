// The scenes kept to be played and pictured again (see README.md here): each sets a small board, says who does what, and is
// played by the game's own renderer. The rules do the rest, with the dice thrown again until what is wanted comes up.
// One ability, condition or figure needs none written for it (made.ts), and something looked at once is a scratch file.

import { at, common, field, fight, foe, hero, itsTurn, on, told, unitOf, use, walk, type Scene } from "./board";

const PIT = [at(8, 5), at(8, 6), at(8, 7), at(9, 5), at(9, 6), at(9, 7), at(10, 6)];

/** Ann with her back to a pit and a bandit before her, and Bob near enough to help her up: she is shoved in, and he gets her out. */
const overboard = (pit: "water" | "lava" | "void"): Scene => ({
  about: `A hero is shoved into ${pit === "water" ? "deep water" : pit === "lava" ? "lava" : "the void"}, is an orb at the edge, and is helped up`,
  look: at(7, 6),
  board() {
    const state = field({
      gone: pit === "void" ? PIT : [],
      ...(pit === "void" ? {} : { edit: on(PIT, { biome: "water", ...(pit === "lava" ? { clime: "ash" as const } : {}) }) }),
    });
    if (pit === "void") state.scene = { site: "ruins", backdrop: "abyss" };
    hero(state, "ann", "paladin", at(7, 6));
    hero(state, "bob", "druid", at(4, 8));
    foe(state, "bandit", "bandit", at(6, 6));
    return fight(state);
  },
  acts: [
    // (With her back to a pit, it shoves her.)
    ...itsTurn("bandit", told("sunk", "ann")),
    walk("bob", at(6, 7)),
    common("bob", "help", { target: "ann" }, told("up", "ann")),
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
      const state = field({ edit: on(PIT, { biome: "water", clime: "ash" }) });
      hero(state, "ann", "paladin", at(6, 6));
      foe(state, "bandit", "bandit", at(7, 6), { hp: 20, maxHp: 20 });
      foe(state, "other", "bandit", at(3, 3));
      return fight(state);
    },
    acts: [common("ann", "shove", { target: "bandit" }, told("sunk"))],
  },
  "enemy-shield": {
    about: "A shielded enemy is struck: the shield is on its bar, and wears down",
    look: at(7, 6),
    far: 10,
    board() {
      const state = field();
      hero(state, "ann", "paladin", at(6, 6), ["bash"]);
      foe(state, "brute", "brute", at(7, 6), { hp: 60, maxHp: 100 });
      const begun = fight(state);
      unitOf(begun, "brute").conditions.push({ kind: "bolstered", rounds: 5, amount: 40 });
      return begun;
    },
    acts: [use("ann", "bash", { target: "brute" }, told("hit"))],
  },
  "door-opens": {
    about: "A locked door in a wall is opened with a key: the way stays shut until it is seen to open",
    look: DOOR,
    board() {
      const wall = [3, 4, 5, 7, 8, 9].map((row) => at(7, row));
      const state = field({ edit: (t) => (on(wall, { biome: "rock" })(t), on([DOOR], { biome: "gate" })(t)) });
      state.map.pois.push({ id: "door", kind: "gate", pos: DOOR, hidden: false, cleared: false, usedBy: [], enemies: [] });
      state.keys = 1;
      hero(state, "ann", "paladin", at(6, 6));
      return state;
    },
    acts: [{ does: { type: "unlock", by: "ann", unit: "ann", poi: "door" }, until: told("door") }],
  },
};
