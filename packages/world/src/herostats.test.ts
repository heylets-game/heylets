import { describe, expect, it } from "vitest";
import { STARTING_STATS } from "@gantt-quest/core";
import { abilityChecks, abilitySaveDc, abilityToHit, heroDefence, heroFigures, maxHpFor } from "./index";

const sum = (parts: { n: number }[]) => parts.reduce((n, p) => n + p.n, 0);

describe("a hero's numbers, part by part", () => {
  const base = { ...STARTING_STATS.qa_paladin };
  const f = heroFigures({ base, gear: { str: 2, agi: 1 }, meal: { vit: 1 }, level: 4, extras: { defence: 1, to_hit: 1, saves: 2, save_dc: 1, max_hp: 3 }, abilities: ["bash", "recover", "stoke_the_fire"] });
  const total = { ...base, str: base.str + 2, agi: base.agi + 1, vit: base.vit + 1 };

  it("adds each stat up from the hero, their gear and their meal", () => {
    expect(f.stats.find((s) => s.stat === "str")!.total).toBe(total.str);
    expect(f.stats.find((s) => s.stat === "vit")!.parts.map((p) => p.name)).toEqual(["Hero", "Meal"]);
  });

  it("comes to what a fight works out, and its parts add up to it", () => {
    expect(f.maxHp.total).toBe(maxHpFor(total, 4, { max_hp: 3 }));
    expect(sum(f.maxHp.parts)).toBe(f.maxHp.total);
    expect(f.defence.total).toBe(heroDefence(total, 0) + 1);
    expect(sum(f.defence.parts)).toBe(f.defence.total);
    const bash = f.abilities.find((a) => a.id === "bash")!;
    expect(bash.toHit!.total).toBe(abilityToHit({ stats: total, level: 4 }, "bash") + 1);
    expect(bash.saveDc!.total).toBe(8 + abilitySaveDc({ stats: total, level: 4 }, "bash") + 1);
  });

  it("shows a to hit and a save only where a fight rolls one", () => {
    expect(abilityChecks("bash")).toEqual({ toHit: true, save: true });
    expect(abilityChecks("recover")).toEqual({ toHit: false, save: false });
    expect(abilityChecks("stoke_the_fire")).toEqual({ toHit: false, save: true });
    const recover = f.abilities.find((a) => a.id === "recover")!;
    expect(recover.toHit).toBeUndefined();
    expect(recover.heal).toBeDefined();
  });
});
