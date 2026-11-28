// The hero classes as data: each is complete, with stats, levelling, weapons
// of its own and abilities that exist. What their passives and abilities do
// in a fight is in zone/zone.test.ts.

import { describe, expect, it } from "vitest";
import { LEVELUP_AUTO_ALLOC, STARTING_STATS } from "@gantt-quest/core";
import { ABILITIES, HERO_CLASSES, SHIPS_GUNS, WEAPONS, WEAPON_ICON, equipProblem, makeRng, rollItem, weaponItem } from "./index";

describe("hero classes", () => {
  it("offers all eight, each with stats, levelling, weapons of its own and abilities that exist", () => {
    expect(HERO_CLASSES.map((c) => c.id)).toEqual(["qa_paladin", "devops_mage", "refactor_rogue", "backend_druid", "frontend_bard", "staff_sage", "sre_warden", "data_warlock"]);
    for (const cls of HERO_CLASSES) {
      expect(STARTING_STATS[cls.id], cls.id).toBeDefined();
      expect(LEVELUP_AUTO_ALLOC[cls.id]?.length, cls.id).toBeGreaterThan(0);
      expect(cls.weapons.length).toBeGreaterThanOrEqual(2);
      for (const w of cls.weapons) {
        expect(WEAPONS[w]?.classId, w).toBe(cls.id);
        for (const a of WEAPONS[w].abilities) expect(ABILITIES[a], a).toBeDefined();
      }
      // Loot rolled for the class only ever gives it weapons it can use: its own, or a ship's gun anyone can.
      const rng = makeRng(cls.id.length);
      for (let i = 0; i < 40; i++) {
        const item = rollItem(rng, cls.id, 0.5, 3, "main_hand");
        expect(equipProblem(item, cls.id, 99), item.ref).toBeNull();
      }
    }
  });

  it("drops the ship's guns for any class, and lets any class equip and fire them", () => {
    expect(SHIPS_GUNS.sort()).toEqual(["blunderbuss", "harpoon_gun", "pistol"]);
    for (const id of SHIPS_GUNS) {
      expect(WEAPON_ICON[id], id).toBeTruthy();
      for (const a of WEAPONS[id].abilities) expect(ABILITIES[a], a).toBeDefined();
    }
    for (const cls of HERO_CLASSES) {
      const rng = makeRng(7);
      const seen = new Set<string>();
      for (let i = 0; i < 300; i++) seen.add(rollItem(rng, cls.id, 0.3, 3, "main_hand").ref);
      for (const id of SHIPS_GUNS) {
        expect(seen.has(id), `${cls.id} finds a ${id}`).toBe(true);
        expect(equipProblem(weaponItem(id), cls.id, 1)).toBeNull();
      }
    }
  });

  it("gives every new class a starting weapon that can both hurt and, for the healers, heal", () => {
    const start = (id: string) => WEAPONS[HERO_CLASSES.find((c) => c.id === id)!.weapons[0]].abilities.map((a) => ABILITIES[a]);
    for (const id of ["backend_druid", "frontend_bard", "staff_sage", "sre_warden", "data_warlock"]) expect(start(id).some((a) => a.damage)).toBe(true);
    for (const id of ["backend_druid", "frontend_bard"]) expect(start(id).some((a) => a.heal && a.target === "ally")).toBe(true);
  });
});

describe("weapon drops", () => {
  it("rolls each of a class's weapons about as often as the next, however good the loot", () => {
    for (const quality of [0, 0.9]) {
      const count: Record<string, number> = {};
      for (let seed = 0; seed < 3000; seed++) {
        const ref = rollItem(makeRng(seed), "qa_paladin", quality, 3, "main_hand", undefined, false).ref;
        count[ref] = (count[ref] ?? 0) + 1;
      }
      const weapons = HERO_CLASSES.find((c) => c.id === "qa_paladin")!.weapons;
      expect(Object.keys(count).sort()).toEqual([...weapons].sort());
      for (const w of weapons) expect(count[w], `${w} at ${quality}`).toBeGreaterThan(3000 / weapons.length * 0.85);
    }
  });

  it("draws a weapon with no shape of its own like another of the class's", () => {
    for (const w of Object.values(WEAPONS)) if (w.looksLike) expect(WEAPONS[w.looksLike]?.classId, w.id).toBe(w.classId);
  });
});
