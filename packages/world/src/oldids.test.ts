import { describe, expect, it } from "vitest";
import { ENEMY_ABILITIES } from "./zone/enemyabilities";
import { ABILITIES, ENEMIES, HERO_CLASSES, WEAPONS } from "./content";
import { formerIds, renameIdsIn, renameOldIds, renamedId, RENAMED_IDS } from "./oldids";

describe("old ids", () => {
  it("map each to an id the game has now, never to another old one bar the swapped pair", () => {
    for (const [from, to] of Object.entries(RENAMED_IDS)) {
      expect(to, from).not.toBe(from);
      if (to !== "against_the_waves") expect(Object.hasOwn(RENAMED_IDS, to), `${from} → ${to}`).toBe(false);
    }
    expect(HERO_CLASSES.map((c) => c.id)).toEqual(["paladin", "mage", "rogue", "druid", "bard", "sage", "warden", "warlock"]);
    expect(WEAPONS.ships_anchor.name).toBe("Ship's Anchor");
    expect([ABILITIES.against_the_waves.name, ABILITIES.endure.name]).toEqual(["Against the Waves", "Endure"]);
    expect(ENEMIES.pack_leader.name).toBe("Pack Leader");
  });

  // What is sent or stored is read through renameOldIds (a dev order's ability id included), so an id in play that is also an
  // old one would be read as the new: the wolverine's `maul` was sent as `ships_anchor`, "no such ability".
  it("are not the id of any enemy or enemy ability in play", () => {
    for (const id of [...Object.keys(ENEMIES), ...Object.keys(ENEMY_ABILITIES)]) expect(Object.hasOwn(RENAMED_IDS, id), id).toBe(false);
  });

  it("rename a whole id, or the pieces of one joined with : and +, ranked modifiers too", () => {
    expect(renamedId("qa_paladin")).toBe("paladin");
    expect(renamedId("paladin")).toBe("paladin");
    expect(renameIdsIn("raise_guard")).toBe("against_the_waves");
    expect(renameIdsIn("against_the_waves")).toBe("endure");
    expect(renameIdsIn("ab:butt_stroke")).toBe("ab:bludgeon");
    expect(renameIdsIn("lodestone:piloted+lodebearing3")).toBe("charter:piloted+well_charted3");
    expect(renameIdsIn("Ann swings the maul")).toBe("Ann swings the maul");
  });

  it("rename the ids all through a value, keys too, but not a player's own words", () => {
    const sent = { classId: "devops_mage", name: "maul", stats: { int_stat: 3, str: 1 }, abilities: ["encore", "butt_stroke"] };
    expect(renameOldIds(sent)).toEqual({ classId: "mage", name: "maul", stats: { int: 3, str: 1 }, abilities: ["encore", "bludgeon"] });
    const kept = { classId: "mage", abilities: ["bash"] };
    expect(renameOldIds(kept)).toBe(kept);
  });

  it("find what an id was called before", () => {
    expect(formerIds("paladin")).toEqual(["qa_paladin"]);
    expect(formerIds("against_the_waves")).toEqual(["raise_guard"]);
    expect(formerIds("bash")).toEqual([]);
  });
});
