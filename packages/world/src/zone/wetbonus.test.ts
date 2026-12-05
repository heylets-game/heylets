import { effectOf } from "./spec";
import { describe, expect, it } from "vitest";
import { at, flatBoard, must, standEnemy as enemy, standHero, unit } from "../test/zoneBoard";
import { ABILITIES } from "../content";
import { makeRng } from "../rng";
import { resolveAbility } from "./combat";
import type { Ctx } from "./engine";
import { TACTICS, tacticOf } from "./kit";
import { tacticFor } from "./abilityscale";
import type { ZoneEvent } from "./types";

// A wave or blast that does more to one who is Wet (a `vsWet` effect) shows it with that one's dice, as a part of the
// moment, and the dice add up to what they took.

describe("a wave that does more to the Wet", () => {
  it("shows a Wet victim's extra as a part of their dice, and does the same damage as before", () => {
    // No ability in the book sweeps with `vsWet` just now, so this one is made up for the test.
    ABILITIES.test_wave = { ...ABILITIES.tidal_wave, id: "test_wave" };
    TACTICS.test_wave = { ...TACTICS.tidal_wave, effects: [...(TACTICS.tidal_wave.effects ?? []), { kind: "vsWet", n: 3 }] };
    try {
      let state = flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { shareTurns: true } });
      state.aiOff = true;
      Object.assign(standHero(state, "ann", at(4, 6), { classId: "qa_paladin", level: 3, abilities: ["test_wave"], items: {} }), { hp: 900, maxHp: 900 });
      const dry = enemy(state, "bandit", at(5, 6), "g1", { hp: 900, maxHp: 900 }).id;
      const wet = enemy(state, "bandit", at(6, 6), "g1", { hp: 900, maxHp: 900 }).id;
      unit(state, wet).conditions.push({ kind: "wet", rounds: 3 });
      state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
      for (let seed = 1; seed <= 8; seed++) {
        const ctx: Ctx = { state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] };
        resolveAbility(ctx, unit(ctx.state, "ann"), "test_wave", { at: at(6, 6) });
        const hits = ctx.events.filter((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit");
        const drySide = hits.find((e) => e.target === dry);
        const wetSide = hits.find((e) => e.target === wet);
        // Both failed, neither with a natural 1: all of it lands, and the Wet one takes the 3 more.
        const whole = (e?: typeof drySide) => !!e?.dice && !e.dice.weak && !e.dice.crit;
        if (whole(wetSide)) expect(wetSide?.dice?.mods).toEqual([{ name: "Wet", n: 3 }]);
        if (whole(wetSide) && whole(drySide)) expect(wetSide?.dice?.total).toBe((drySide?.dice?.total ?? 0) + 3);
        expect(drySide?.dice?.mods?.some((m) => m.name === "Wet")).toBeFalsy();
        // Each took the whole of what their dice say.
        expect(wetSide?.amount).toBe(wetSide?.dice?.total);
      }
    } finally {
      delete ABILITIES.test_wave;
      delete TACTICS.test_wave;
    }
  });
});

describe("Shock does a share more to the Wet", () => {
  it("a flat 20% more, whatever the Dexterity, shown as Wet with its dice", () => {
    expect(effectOf(tacticFor({ stats: { str: 5, int_stat: 5, vit: 5, agi: 5, dex: 20, wis: 5 }, level: 3 }, "shock"), "against")).toEqual({ kind: "against", condition: "wet", pct: 20 });
    expect(effectOf(tacticFor({ stats: { str: 5, int_stat: 5, vit: 5, agi: 5, dex: 0, wis: 5 }, level: 3 }, "shock"), "against")?.pct).toBe(effectOf(tacticOf("shock"), "against")?.pct);
    let state = flatBoard({ rng: 12345, start: at(2, 6), options: { party: 1 }, flags: { shareTurns: true } });
    state.aiOff = true;
    const ann = standHero(state, "ann", at(4, 6), { classId: "devops_mage", level: 3, abilities: ["shock"], items: {} });
    ann.stats = { ...ann.stats!, dex: 40, int_stat: 30 };
    const wet = enemy(state, "bandit", at(6, 6), "g1", { hp: 900, maxHp: 900 }).id;
    unit(state, wet).conditions.push({ kind: "wet", rounds: 9 });
    state = must(state, { type: "dev", by: "ann", dev: { op: "start_fight" } });
    let seen = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const ctx: Ctx = { state: structuredClone(state), rng: makeRng(seed), events: [] as ZoneEvent[], effects: [] };
      resolveAbility(ctx, unit(ctx.state, "ann"), "shock", { target: wet });
      const hit = ctx.events.find((e): e is Extract<ZoneEvent, { t: "hit" }> => e.t === "hit" && e.target === wet);
      // A full hit: a weak one and a critical remake the roll and what it adds (rules.ts rollLanded).
      if (!hit?.dice || hit.dice.weak || hit.dice.crit) continue;
      seen++;
      const extra = hit.dice.mods?.find((m) => m.name === "Wet")?.n ?? 0;
      // 20% of what the blow came to before it, rounded down.
      expect(extra).toBe(Math.floor((hit.dice.total - extra) * 0.2 + 1e-9));
    }
    expect(seen).toBeGreaterThan(0);
  });
});
