import { describe, expect, it } from "vitest";
import { at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { posKey } from "@heylets/core";
import { EFFECT_TICK } from "../content";
import { checkAbility } from "./aim";
import { walk } from "./combat";
import { attackContext, defenceOf } from "./unitstate";
import { AP_TURN, BONUS_AP, EXPLORE_ROUND_MS, LIGHT_RADIUS, SHIELD_SET_ASIDE, TORCH_GROUND_ROUNDS, TORCH_HELD_ROUNDS, TORCH_ROUND_MS } from "./kit";
import { MAX_CATCHUP_ROUNDS, nextTick } from "./clock";
import { loadZone, zoneView } from "./zone";
import { litHexes } from "./light";
import { DEFAULT_APPEARANCE } from "../appearance";
import type { ZoneEvent, ZoneState } from "./types";
import { IN_A_DIVING_HELM, IN_THE_LANTERN_HELM, IN_A_KNIT_CAP, board, hero, paint, duel } from "./testkit";

describe("light and the dark", () => {
  /** A cave board: dark but where a torch or a fire lights it. */
  const cave = () => {
    const state = board();
    state.options = { ...state.options, biome: "caves" };
    return state;
  };

  it("lights a torch from the pack to hold, for a Bonus action in a fight, and not a second while one burns", () => {
    let { state } = duel("dummy");
    state.options = { ...state.options, biome: "caves" };
    unit(state, "ann").items.torch = 2;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "light", by: "ann", unit: "ann" }, events);
    expect(unit(state, "ann")).toMatchObject({ torch: TORCH_HELD_ROUNDS, items: { torch: 1 } });
    expect(state.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - BONUS_AP);
    expect(events).toContainEqual({ t: "lit", id: "ann" });
    expect(fails(state, { type: "light", by: "ann", unit: "ann" })).toMatch(/already/);
  });

  it("hides an enemy in the dark from the party, and shows it once a torch or a hero is near", () => {
    let state = cave();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.outfit = IN_A_DIVING_HELM;
    ann.items.torch = 1;
    const wolf = enemy(state, "wolf", at(9, 6));
    expect(zoneView(state, "ann").units.map((u) => u.id)).toEqual(["ann"]);
    state = must(state, { type: "light", by: "ann", unit: "ann" });
    expect(zoneView(state, "ann").units.map((u) => u.id)).toEqual(["ann"]);
    // Walked up within the torch's reach, it is seen.
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(9 - LIGHT_RADIUS, 6) });
    expect(zoneView(state, "ann").units.map((u) => u.id)).toContain(wolf.id);
    // Out of the caves nothing is hidden.
    const open = board();
    hero(open, "ann", "paladin", at(3, 6));
    enemy(open, "wolf", at(14, 6));
    expect(zoneView(open, "ann").units).toHaveLength(2);
  });

  it("lights the dark around a Paladin in the lantern helm (their starter hat) as far as a torch does, and it never burns down", () => {
    let state = cave();
    state.aiOff = true;
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.outfit = { ...IN_THE_LANTERN_HELM, appearance: DEFAULT_APPEARANCE };
    const wolf = enemy(state, "wolf", at(3 + LIGHT_RADIUS, 6));
    let lit = litHexes(state)!;
    expect(lit.has(posKey(at(3 + LIGHT_RADIUS, 6)))).toBe(true);
    expect(lit.has(posKey(at(4 + LIGHT_RADIUS, 6)))).toBe(false);
    expect(zoneView(state, "ann").units.map((u) => u.id)).toContain(wolf.id);
    // Lit as it walks, with no torch in hand to burn down (the wolf gone, so the walk is not stopped by its seeing her).
    state.units = state.units.filter((u) => u.id !== wolf.id);
    state = must(state, { type: "move", by: "ann", unit: "ann", to: at(5, 6) });
    lit = litHexes(state)!;
    expect(lit.has(posKey(at(5 + LIGHT_RADIUS, 6)))).toBe(true);
    expect(unit(state, "ann").torch).toBeUndefined();
  });

  it("gives no light from any other helmet, a bare head, or another class's starter hat, but does from the lantern helm on anyone", () => {
    const state = cave();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    const near = at(4, 6);
    ann.outfit = IN_A_DIVING_HELM;
    expect(litHexes(state)!.has(posKey(near))).toBe(false);
    // Bare-headed, with a look of their own: nothing on the head.
    ann.outfit = { appearance: DEFAULT_APPEARANCE };
    expect(litHexes(state)!.has(posKey(near))).toBe(false);
    // Another class's starter hat is a plain knitted cap.
    ann.kind = "rogue";
    ann.outfit = IN_A_KNIT_CAP;
    expect(litHexes(state)!.has(posKey(near))).toBe(false);
    // But the Paladin's, passed on through the crew's chest, lights the dark for whoever wears it.
    ann.outfit = IN_THE_LANTERN_HELM;
    expect(litHexes(state)!.has(posKey(near))).toBe(true);
  });

  it("lights the dark from a lantern helm worn hidden, though the head is drawn bare", () => {
    const state = cave();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.outfit = { appearance: DEFAULT_APPEARANCE };
    expect(litHexes(state)!.has(posKey(at(4, 6)))).toBe(false);
    ann.lantern = true;
    expect(litHexes(state)!.has(posKey(at(4, 6)))).toBe(true);
  });

  it("will not pick out an enemy in the dark, and strikes blind at one beside you that is unlit", () => {
    let state = cave();
    state.aiOff = true;
    const ann = hero(state, "ann", "rogue", at(3, 6));
    const far = enemy(state, "dummy", at(6, 6));
    expect(checkAbility(state, ann, "bow_shot", { target: far.id })).toMatch(/too dark/);
    const near = enemy(state, "dummy", at(4, 6), "g2");
    expect(attackContext(state, ann, near, { melee: true }).notes).toContain("Disadvantage: the target is in the dark");
    ann.torch = 5;
    expect(checkAbility(state, ann, "bow_shot", { target: far.id })).toBeNull();
    expect(attackContext(state, ann, near, { melee: true }).notes).not.toContain("Disadvantage: the target is in the dark");
    // The enemy sees in the dark.
    ann.torch = undefined;
    expect(attackContext(state, near, ann, { melee: true }).notes.some((n) => n.includes("dark"))).toBe(false);
    expect(state.units).toHaveLength(3);
  });

  it("throws a torch down to burn where it lands, setting oil alight, and it burns out round by round", () => {
    let { state } = duel("dummy", "paladin", at(4, 6), at(12, 2));
    state.options = { ...state.options, biome: "caves" };
    unit(state, "ann").items.torch = 1;
    state = paint(state, "oil", [at(7, 6), at(8, 6)]);
    const events: ZoneEvent[] = [];
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "torch", at: at(7, 6) }, events);
    expect(unit(state, "ann").items.torch ?? 0).toBe(0);
    expect(state.lights?.[posKey(at(7, 6))]).toMatchObject({ rounds: TORCH_GROUND_ROUNDS });
    for (const p of [at(7, 6), at(8, 6)]) expect(state.surfaces[posKey(p)].kind).toBe("fire");
    expect(events).toContainEqual({ t: "light", at: at(7, 6), on: true });
    const round = state.encounter!.round;
    while (state.encounter && state.encounter.round < round + TORCH_GROUND_ROUNDS) state = must(state, { type: "timeout" });
    expect(state.lights?.[posKey(at(7, 6))]).toBeUndefined();
  });

  it("throws the lit torch from the hand with none left in the pack, and goes out in water", () => {
    let state = cave();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.items = {};
    ann.torch = 4;
    state = paint(state, "water", [at(6, 2)]);
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "torch", at: at(5, 6) });
    expect(unit(state, "ann").torch).toBeUndefined();
    expect(state.lights?.[posKey(at(5, 6))]).toMatchObject({ rounds: 4 });
    expect(fails(state, { type: "throw", by: "ann", unit: "ann", item: "torch", at: at(5, 6) })).toMatch(/no torch/);
    unit(state, "ann").items.torch = 1;
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "torch", at: at(6, 2) });
    expect(state.lights?.[posKey(at(6, 2))]).toBeUndefined();
    // Water thrown over a burning torch puts it out.
    state = paint(state, "water", [at(5, 6)]);
    expect(state.lights?.[posKey(at(5, 6))]).toBeUndefined();
  });

  it("burns a held torch down only while a fight goes on, and sets the shield aside while it is held", () => {
    let { state } = duel("dummy");
    const ann = unit(state, "ann");
    ann.outfit = { off_hand: { icon: "round-shield", ref: "buckler", rarity: "common" } };
    ann.passives = ["shield"];
    const guarded = defenceOf(ann);
    ann.torch = 2;
    expect(defenceOf(ann)).toBe(guarded - SHIELD_SET_ASIDE);
    const events: ZoneEvent[] = [];
    const round = state.encounter!.round;
    while (state.encounter && state.encounter.round < round + 2) state = must(state, { type: "timeout" }, events);
    expect(unit(state, "ann").torch).toBeUndefined();
    expect(events).toContainEqual({ t: "torch_out", id: "ann" });
    expect(defenceOf(unit(state, "ann"))).toBe(guarded);
  });
});

describe("time out of a fight", () => {
  const T0 = 1_000_000;
  const tell = (state: ZoneState, now: number, sink: ZoneEvent[] = []) => must(state, { type: "time", now }, sink);

  it("starts counting from the first time it is told, without anything passing", () => {
    let state = board();
    hero(state, "ann", "paladin", at(3, 6)).torch = 3;
    state = paint(state, "poison", [at(8, 6)]);
    const rounds = state.surfaces[posKey(at(8, 6))].rounds;
    state = tell(state, T0);
    expect(state.clock).toEqual({ at: T0, torchAt: T0 });
    expect(state.surfaces[posKey(at(8, 6))].rounds).toBe(rounds);
    expect(unit(state, "ann").torch).toBe(3);
  });

  it("runs cooldowns down a round at a time, and says when the next round is due while anything is running out", () => {
    let state = board();
    hero(state, "ann", "paladin", at(3, 6));
    state = tell(state, T0);
    // Nothing running out: no round to wait for.
    expect(nextTick(state)).toBeNull();
    unit(state, "ann").cooldowns = { bash: 2 };
    expect(nextTick(state)).toBe(T0 + EXPLORE_ROUND_MS);
    state = tell(state, T0 + EXPLORE_ROUND_MS);
    expect(unit(state, "ann").cooldowns).toEqual({ bash: 1 });
    state = tell(state, T0 + 2 * EXPLORE_ROUND_MS);
    expect(unit(state, "ann").cooldowns).toEqual({});
    expect(nextTick(state)).toBeNull();
    // Only a torch alight: the torch's own, far slower clock.
    unit(state, "ann").torch = 3;
    expect(nextTick(state)).toBe(T0 + TORCH_ROUND_MS);
  });

  it("counts every three seconds out of a fight as a round: the ground wears, burning burns, conditions run down", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.conditions = [{ kind: "burning", rounds: 2 }, { kind: "slowed", rounds: 5 }];
    state = paint(state, "oil", [at(8, 6)]);
    const oil = state.surfaces[posKey(at(8, 6))].rounds;
    state = tell(state, T0);
    const hp = unit(state, "ann").hp;
    const events: ZoneEvent[] = [];
    // Two rounds and a bit: two rounds pass, and the bit is kept for next time.
    state = tell(state, T0 + 2 * EXPLORE_ROUND_MS + 2_000, events);
    expect(state.clock!.at).toBe(T0 + 2 * EXPLORE_ROUND_MS);
    expect(state.surfaces[posKey(at(8, 6))].rounds).toBe(oil - 2);
    expect(unit(state, "ann").hp).toBe(hp - 2 * EFFECT_TICK.burning!);
    expect(unit(state, "ann").conditions).toEqual([{ kind: "slowed", rounds: 3 }]);
    expect(events.filter((e) => e.t === "tick" && e.kind === "burning")).toHaveLength(2);
  });

  it("counts a long absence as a few rounds at most, and catches the clock up", () => {
    let state = board();
    hero(state, "ann", "paladin", at(3, 6)).conditions = [{ kind: "bleeding", rounds: 30 }];
    state = tell(state, T0);
    const events: ZoneEvent[] = [];
    state = tell(state, T0 + 3_600_000, events);
    expect(events.filter((e) => e.t === "tick")).toHaveLength(MAX_CATCHUP_ROUNDS);
    expect(state.clock!.at).toBe(T0 + 3_600_000);
  });

  it("burns torches on a far kinder clock out of a fight, held or lying on the ground", () => {
    let state = board();
    hero(state, "ann", "paladin", at(3, 6)).torch = 2;
    state.lights = { [posKey(at(6, 6))]: { rounds: 1, by: "ann" } };
    state = tell(state, T0);
    // A minute and a half less a moment: nothing yet, though the ground has had its rounds.
    state = tell(state, T0 + TORCH_ROUND_MS - 1);
    expect(unit(state, "ann").torch).toBe(2);
    expect(state.lights![posKey(at(6, 6))]).toBeDefined();
    const events: ZoneEvent[] = [];
    state = tell(state, T0 + TORCH_ROUND_MS, events);
    expect(unit(state, "ann").torch).toBe(1);
    expect(state.lights![posKey(at(6, 6))]).toBeUndefined();
    expect(events).toContainEqual({ t: "light", at: at(6, 6), on: false });
    state = tell(state, T0 + 2 * TORCH_ROUND_MS, events);
    expect(unit(state, "ann").torch).toBeUndefined();
    expect(events).toContainEqual({ t: "torch_out", id: "ann" });
  });

  it("leaves time to the fight's own rounds while one is on", () => {
    let { state } = duel("dummy");
    unit(state, "ann").torch = 3;
    state = tell(state, T0);
    state = tell(state, T0 + 10 * TORCH_ROUND_MS);
    expect(unit(state, "ann").torch).toBe(3);
    expect(state.clock).toEqual({ at: T0 + 10 * TORCH_ROUND_MS, torchAt: T0 + 10 * TORCH_ROUND_MS });
  });
});

describe("picking up a torch", () => {
  it("takes a torch burning on the ground into a free hand, with what it has left to burn", () => {
    let state = board();
    hero(state, "ann", "paladin", at(3, 6)).items = {};
    state.lights = { [posKey(at(4, 6))]: { rounds: 5, by: "bo" } };
    const events: ZoneEvent[] = [];
    state = must(state, { type: "pickup", by: "ann", unit: "ann", at: at(4, 6) }, events);
    expect(unit(state, "ann").torch).toBe(5);
    expect(state.lights![posKey(at(4, 6))]).toBeUndefined();
    expect(events).toContainEqual({ t: "took_torch", id: "ann", at: at(4, 6), stowed: false });
    expect(fails(state, { type: "pickup", by: "ann", unit: "ann", at: at(4, 6) })).toMatch(/no torch/);
  });

  it("puts it out and stows it in the pack with a torch already in hand, and wants you beside it", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.items = { torch: 1 };
    ann.torch = 7;
    state.lights = { [posKey(at(4, 6))]: { rounds: 2, by: null }, [posKey(at(9, 6))]: { rounds: 2, by: null } };
    expect(fails(state, { type: "pickup", by: "ann", unit: "ann", at: at(9, 6) })).toMatch(/Go up to it/);
    state = must(state, { type: "pickup", by: "ann", unit: "ann", at: at(4, 6) });
    expect(unit(state, "ann")).toMatchObject({ torch: 7, items: { torch: 2 } });
  });

  it("costs 1 AP in a fight", () => {
    let { state } = duel("dummy");
    state.lights = { [posKey(at(5, 5))]: { rounds: 3, by: null }, [posKey(at(5, 7))]: { rounds: 3, by: null } };
    state = must(state, { type: "pickup", by: "ann", unit: "ann", at: at(5, 5) });
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - BONUS_AP);
    state.encounter!.budgets.ann.ap = 0;
    expect(fails(state, { type: "pickup", by: "ann", unit: "ann", at: at(5, 7) })).toMatch(/takes 1 AP/);
  });
});

describe("putting a held torch away", () => {
  it("puts out the torch and stows it in the pack, the weapon in hand all along", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.items = { torch: 1 };
    const weapon = [...ann.abilities];
    state = must(state, { type: "light", by: "ann", unit: "ann" });
    expect(unit(state, "ann")).toMatchObject({ abilities: weapon, items: { torch: 0 } });
    const events: ZoneEvent[] = [];
    state = must(state, { type: "stow", by: "ann", unit: "ann" }, events);
    const after = unit(state, "ann");
    expect(after.abilities).toEqual(weapon);
    expect(after.items.torch).toBe(1);
    expect(after.torch).toBeUndefined();
    expect(events).toContainEqual({ t: "torch_stowed", id: "ann" });
    // With none in hand there is nothing to put away, and it can be lit again.
    expect(fails(state, { type: "stow", by: "ann", unit: "ann" })).toMatch(/not holding/);
    must(state, { type: "light", by: "ann", unit: "ann" });
  });

  it("a hero saved swinging one in the main hand has it in the off hand, and their weapon back", () => {
    const state = board();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    const weapon = [...ann.abilities];
    Object.assign(ann, { torch: 4, torchHand: "main", stowed: weapon, abilities: ["torch_swing"] });
    const after = unit(loadZone(state), "ann");
    expect(after).toMatchObject({ torch: 4, abilities: weapon });
    expect(after).not.toHaveProperty("torchHand");
    expect(after).not.toHaveProperty("stowed");
  });

  it("takes the shield up again from the off hand", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(3, 6));
    ann.items = { torch: 1 };
    ann.outfit = { off_hand: { icon: "round-shield", ref: "buckler", rarity: "common" } };
    ann.passives = ["shield"];
    const guarded = defenceOf(ann);
    const weapon = [...ann.abilities];
    state = must(state, { type: "light", by: "ann", unit: "ann" });
    expect(defenceOf(unit(state, "ann"))).toBe(guarded - SHIELD_SET_ASIDE);
    state = must(state, { type: "stow", by: "ann", unit: "ann" });
    expect(defenceOf(unit(state, "ann"))).toBe(guarded);
    expect(unit(state, "ann")).toMatchObject({ abilities: weapon, items: { torch: 1 } });
  });

  it("costs 1 AP in a fight, and is not done while down", () => {
    let { state } = duel("dummy");
    unit(state, "ann").items.torch = 2;
    state = must(state, { type: "light", by: "ann", unit: "ann" });
    state.encounter!.budgets.ann.ap = 0;
    expect(fails(state, { type: "stow", by: "ann", unit: "ann" })).toMatch(/takes 1 AP/);
    expect(unit(state, "ann").torch).toBeGreaterThan(0);
    const fresh = duel("dummy").state;
    unit(fresh, "ann").torch = 4;
    const stowed = must(fresh, { type: "stow", by: "ann", unit: "ann" });
    expect(stowed.encounter!.budgets.ann.ap).toBeLessThanOrEqual(AP_TURN - BONUS_AP);
    const down = board();
    const bo = hero(down, "bo", "paladin", at(3, 6));
    bo.torch = 4;
    bo.down = true;
    expect(fails(down, { type: "stow", by: "bo", unit: "bo" })).toMatch(/down/);
  });
});
