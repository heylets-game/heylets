import { describe, expect, it } from "vitest";
import { ENEMIES, ENEMY_ABILITIES } from "@heylets/world";
import { ENEMY_MOVES, RETORTS } from "../render/moves/enemies";
import { ownMove } from "./ownMoves";

// The enemies' own animations are keyed by ability id (so renaming an ability loses none), and found again from an event by
// its id, or by its name for one told without (a tab on an older build).

describe("the enemies' own moves", () => {
  it("are each keyed by an enemy ability's id, or a retort's name", () => {
    for (const key of Object.keys(ENEMY_MOVES)) expect(key in ENEMY_ABILITIES || RETORTS.has(key), key).toBe(true);
  });

  it("are found for every kind they were made for, by id and by name", () => {
    for (const [key, move] of Object.entries(ENEMY_MOVES)) {
      const def = ENEMY_ABILITIES[key];
      if (!def) continue;
      for (const kind of move.only ?? [move.who]) {
        if (!ENEMIES[kind]?.abilities.includes(key)) continue;
        expect(ownMove(def.name, { kind }, key), `${key} for ${kind} by id`).toBe(move);
        expect(ownMove(def.name, { kind }), `${key} for ${kind} by name`).toBe(move);
      }
    }
  });

  it("keep a bat's Bite apart from a wolf's", () => {
    expect(ownMove("Bite", { kind: "bat" })).toBe(ENEMY_MOVES.bat_bite);
    expect(ownMove("Bite", { kind: "wolf" })).toBe(ENEMY_MOVES.wolf_bite);
    expect(ownMove("Bite", { kind: "bat" }, "wolf_bite")).toBeUndefined();
  });

  it("are not played for a kind they were not made for", () => {
    expect(ownMove("Slam", { kind: "wolf" })).toBeUndefined();
  });
});
