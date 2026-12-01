import { describe, expect, it } from "vitest";
import { ABILITY_POOLS, WEAPONS } from "@gantt-quest/world";
import { ACTION_ART } from "../actionArt";
import { ABILITY_ICON } from "./actionIcons";

/** Every ability a hero can have: each weapon's and each class's own. */
const heroAbilities = [...new Set([...Object.values(WEAPONS).flatMap((w) => w.abilities), ...Object.values(ABILITY_POOLS).flatMap((pool) => pool.map((a) => a.id))])];

describe("ability icons", () => {
  it("gives every hero ability a drawing that is there", () => {
    for (const id of heroAbilities) {
      expect(ABILITY_ICON[id], id).toBeDefined();
      expect(ACTION_ART[ABILITY_ICON[id].name], `${id}: ${ABILITY_ICON[id].name}`).toBeDefined();
    }
  });

  it("gives every hero ability a drawing no other hero ability has", () => {
    const by = new Map<string, string[]>();
    for (const id of heroAbilities) by.set(ABILITY_ICON[id].name, [...(by.get(ABILITY_ICON[id].name) ?? []), id]);
    expect([...by].filter(([, ids]) => ids.length > 1)).toEqual([]);
  });
});
