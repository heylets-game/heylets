import { describe, expect, it } from "vitest";
import { at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { walk } from "./combat";
import { zoneOptions } from "./gen";
import { solid } from "./geometry";
import { ACTION_AP, AP_TURN } from "./kit";
import { landing } from "./rules";
import { createZone, ensureMouth, stepZone } from "./zone";
import { DELVE_GLOWCAPS as GLOWCAP_COUNT, generateDelve } from "./delve";
import { litHexes } from "./light";
import { CHEST_PAY } from "./loot";
import { NOISE_RANGE } from "./doors";
import { GLOWCAP_MUSHROOMS } from "./forage";
import type { ZoneEvent, ZoneState } from "./types";
import { IN_A_DIVING_HELM, hero, duel } from "./testkit";

// ---------- a delve ----------

describe("a delve", () => {
  const delveOptions = (party = 2) => zoneOptions({ biome: "caves", delve: true, party, tier: 3 });
  /** Every open hex walkable from the mouth. */
  const fromMouth = (state: ZoneState) => {
    // A locked door can be opened, so the way through it counts.
    const open = new Set(state.map.tiles.filter((t) => !solid(t) || t.biome === "gate").map((t) => posKey(t)));
    const seen = new Set([posKey(state.start)]);
    const queue = [state.start];
    for (let i = 0; i < queue.length; i++) {
      for (const n of hexNeighbors(queue[i], state.map.grid)) {
        if (!open.has(posKey(n)) || seen.has(posKey(n))) continue;
        seen.add(posKey(n));
        queue.push(n);
      }
    }
    return seen;
  };
  const tileOf = (state: ZoneState, p: HexPos) => state.map.tiles.find((t) => t.q === p.q && t.r === p.r);

  it("is the caverns' own layout: chambers and tunnels from the mouth, its bands as groups, and chests to open", () => {
    for (let seed = 0; seed < 12; seed++) {
      const where = `seed ${seed}`;
      const plan = generateDelve(`d${seed}`, delveOptions());
      expect(generateDelve(`d${seed}`, delveOptions()), where).toEqual(plan);
      // Every locked door is a door to work, standing where the caverns put it.
      const gates = plan.map.tiles.filter((t) => t.biome === "gate");
      expect(plan.map.pois.filter((p) => p.kind === "gate").map((p) => posKey(p.pos)).sort(), where).toEqual(gates.map((t) => posKey(t)).sort());
      expect(plan.map.pois.filter((p) => p.kind === "landing").map((p) => p.pos), where).toEqual([plan.start]);
      const state = createZone("DLVE", `d${seed}`, delveOptions());
      const reach = fromMouth(state);
      // Every band stands where the party can walk to it, under its chamber's name; every chest can be reached.
      for (const u of state.units) expect(reach.has(posKey(u.pos)), where).toBe(true);
      expect(Object.keys(state.groups).length, where).toBeGreaterThanOrEqual(2);
      for (const id of Object.keys(state.groups)) expect(id, where).toMatch(/^(band\d+|lair)$/);
      const caches = state.map.pois.filter((p) => p.kind === "cache");
      expect(caches.length, where).toBeGreaterThan(0);
      for (const c of caches) expect([...hexNeighbors(c.pos, state.map.grid), c.pos].some((n) => reach.has(posKey(n))), where).toBe(true);
      // The hoard is there, guarded by the haunt.
      const hoard = caches.find((c) => c.loot === "hoard");
      if (hoard) {
        expect(hoard.guard, where).toBe("lair");
        expect(state.units.some((u) => u.group === "lair" && u.kind === "haunt"), where).toBe(true);
      }
      // Nobody stands on the mouth, so the party always has room to arrive.
      expect(state.units.some((u) => posKey(u.pos) === posKey(state.start)), where).toBe(false);
    }
  });

  it("lets daylight in at the mouth: the hexes round it are lit with no torch", () => {
    const state = createZone("DLVE", "d2", delveOptions());
    const lit = litHexes(state)!;
    expect(lit.has(posKey(state.start))).toBe(true);
    for (const n of hexNeighbors(state.start, state.map.grid)) if (!solid(state.map.tiles.find((t) => t.q === n.q && t.r === n.r))) expect(lit.has(posKey(n))).toBe(true);
    // Far down the tunnels it is still dark.
    expect(state.map.tiles.some((t) => t.biome === "cave" && !lit.has(posKey(t)))).toBe(true);
  });

  /** A delve seed with a locked door, and a hero standing beside it with nobody else about. */
  const atDoor = () => {
    for (let seed = 0; seed < 60; seed++) {
      const state = createZone("DLVE", `d${seed}`, delveOptions());
      const door = state.map.pois.find((p) => p.kind === "gate");
      if (!door) continue;
      const beside = hexNeighbors(door.pos, state.map.grid).find((n) => tileOf(state, n)?.biome === "cave" && !state.units.some((u) => posKey(u.pos) === posKey(n)));
      if (!beside) continue;
      return { state, door, beside, seed };
    }
    throw new Error("no delve with a door in sixty seeds");
  };

  it("shuts a room or two behind a locked door: a wall that blocks the way and the view until it opens", () => {
    let doors = 0;
    for (let seed = 0; seed < 30; seed++) {
      const state = createZone("DLVE", `d${seed}`, delveOptions());
      for (const door of state.map.pois.filter((p) => p.kind === "gate")) {
        doors++;
        expect(solid(tileOf(state, door.pos))).toBe(true);
        expect(door.cleared).toBe(false);
      }
    }
    expect(doors).toBeGreaterThan(0);
  });

  it("unlocks a door quietly with a key off the ring, and uses the key up", () => {
    const { state, door, beside } = atDoor();
    hero(state, "ann", "paladin", beside);
    expect(fails(state, { type: "unlock", by: "ann", unit: "ann", poi: "gate99" })).toMatch(/no door/);
    state.keys = 1;
    const events: ZoneEvent[] = [];
    const next = must(state, { type: "unlock", by: "ann", unit: "ann", poi: door.id }, events);
    expect(next.keys).toBe(0);
    expect(next.map.pois.find((p) => p.id === door.id)!.cleared).toBe(true);
    expect(tileOf(next, door.pos)!.biome).toBe("cave");
    expect(events).toContainEqual({ t: "door", id: "ann", poi: door.id, how: "key" });
    expect(events.some((e) => e.t === "alert" || e.t === "roll")).toBe(false);
    expect(fails(next, { type: "unlock", by: "ann", unit: "ann", poi: door.id })).toMatch(/open already/);
  });

  it("forces a door without a key on a Strength roll, and the crash brings the nearest band that has not noticed anyone", () => {
    let held = false;
    let forced = false;
    for (let rng = 1; rng < 80 && !(held && forced); rng++) {
      const { state, door, beside } = atDoor();
      state.rng = rng;
      hero(state, "ann", "paladin", beside);
      const near = state.units.filter((u) => u.side === "enemy" && hexDistance(u.pos, door.pos) <= NOISE_RANGE);
      const events: ZoneEvent[] = [];
      const step = stepZone(state, { type: "unlock", by: "ann", unit: "ann", poi: door.id });
      if (!step.ok) throw new Error(step.error);
      events.push(...step.events);
      const roll = events.find((e) => e.t === "roll" && e.roll.kind === "save");
      expect(roll).toBeDefined();
      const ok = roll!.t === "roll" && roll!.roll.ok;
      // Held against her, the band that heard it may yet open it from its own side to get at her.
      const answered = events.some((e) => e.t === "door" && e.poi === door.id && e.how === "opened");
      expect(step.state.map.pois.find((p) => p.id === door.id)!.cleared).toBe(ok || answered);
      expect(events).toContainEqual({ t: "door", id: "ann", poi: door.id, how: ok ? "forced" : "held" });
      // Heard either way, if a band is near enough.
      expect(events.some((e) => e.t === "alert" && e.why.kind === "noise" && e.why.by === "ann")).toBe(near.length > 0);
      // A fight starts (it may be over within the step: a lone hero stunned by a band can go down before it ends).
      if (near.length > 0) expect(events.some((e) => e.t === "fight_start")).toBe(true);
      if (ok) forced = true;
      else held = true;
    }
    expect(forced && held).toBe(true);
  });

  it("puts a key on the ring from a chest that holds one, and from a band that carried one once it is beaten", () => {
    for (let seed = 0; seed < 60; seed++) {
      const state = createZone("DLVE", `d${seed}`, delveOptions());
      const keyChest = state.map.pois.find((p) => p.kind === "cache" && p.key);
      const band = state.keyHolders?.[0];
      if (!keyChest && !band) continue;
      if (keyChest) {
        state.units = state.units.filter((u) => u.side === "hero" || (u.group !== keyChest.guard && hexDistance(u.pos, keyChest.pos) > 3));
        const beside = hexNeighbors(keyChest.pos, state.map.grid).find((n) => tileOf(state, n)?.biome === "cave")!;
        hero(state, "ann", "paladin", beside);
        const events: ZoneEvent[] = [];
        const next = must(state, { type: "open", by: "ann", unit: "ann", poi: keyChest.id }, events);
        expect(next.keys).toBe(1);
        expect(events).toContainEqual({ t: "key", keys: 1, from: "chest", id: "ann" });
      }
      if (band) {
        const fresh = createZone("DLVE", `d${seed}`, delveOptions());
        const one = fresh.units.find((u) => u.group === band)!;
        hero(fresh, "ann", "paladin", hexNeighbors(one.pos, fresh.map.grid).find((n) => tileOf(fresh, n)?.biome === "cave" && !fresh.units.some((u) => posKey(u.pos) === posKey(n)))!);
        let s = must(fresh, { type: "dev", by: "ann", dev: { op: "start_fight" } });
        const events: ZoneEvent[] = [];
        s = must(s, { type: "dev", by: "ann", dev: { op: "end_fight" } }, events);
        if (!s.units.some((u) => u.group === band && !u.down)) {
          expect(s.keys).toBe(1);
          expect(events).toContainEqual({ t: "key", keys: 1, from: "band" });
          expect(s.keyHolders ?? []).not.toContain(band);
        }
      }
      return;
    }
    throw new Error("no delve with a key in sixty seeds");
  });

  it("sets out no chest or crate where it blocks the way up to a locked door", () => {
    let doors = 0;
    for (let seed = 0; seed < 60; seed++) {
      const state = createZone("DLVE", `d${seed}`, delveOptions());
      const things = new Set(state.map.pois.filter((p) => p.kind === "cache" || p.kind === "crate").map((p) => posKey(p.pos)));
      const seen = new Set([posKey(state.start)]);
      const queue = [state.start];
      for (let i = 0; i < queue.length; i++) {
        for (const n of hexNeighbors(queue[i], state.map.grid)) {
          if (seen.has(posKey(n)) || things.has(posKey(n)) || solid(tileOf(state, n))) continue;
          seen.add(posKey(n));
          queue.push(n);
        }
      }
      for (const door of state.map.pois.filter((p) => p.kind === "gate")) {
        doors++;
        // Some floor beside the door can be walked to from the mouth, round every chest and crate.
        expect(hexNeighbors(door.pos, state.map.grid).some((n) => seen.has(posKey(n))), `seed ${seed} ${door.id}`).toBe(true);
      }
    }
    expect(doors).toBeGreaterThan(0);
  });

  it("puts no chest where it shuts off any of the floor: one in the only way through is set aside in its chamber", () => {
    for (let seed = 0; seed < 60; seed++) {
      const where = `seed ${seed}`;
      const state = createZone("DLVE", `x${seed}`, delveOptions());
      const chests = state.map.pois.filter((p) => p.kind === "cache");
      const walk = (blocked: Set<string>) => {
        const seen = new Set([posKey(state.start)]);
        const queue = [state.start];
        for (let i = 0; i < queue.length; i++) {
          for (const n of hexNeighbors(queue[i], state.map.grid)) {
            if (seen.has(posKey(n)) || blocked.has(posKey(n)) || solid(tileOf(state, n))) continue;
            seen.add(posKey(n));
            queue.push(n);
          }
        }
        return seen;
      };
      const keys = new Set(chests.map((c) => posKey(c.pos)));
      const round = walk(keys);
      for (const key of walk(new Set())) if (!keys.has(key)) expect(round.has(key), `${where} ${key}`).toBe(true);
      expect(chests.some((c) => posKey(c.pos) === posKey(state.start)), where).toBe(false);
    }
  });

  it("gives a cave with no mouth one where heroes arrive, once, and leaves other maps alone", () => {
    const open = createZone("OPEN", "o1", zoneOptions({ biome: "caves", size: "small", groups: 1 }));
    expect(open.map.pois.filter((p) => p.kind === "landing").map((p) => p.pos)).toEqual([open.start]);
    // A cave saved before mouths were given out gets one as it is loaded, and only one however often.
    const old = structuredClone(open);
    old.map.pois = [];
    ensureMouth(ensureMouth(old));
    expect(old.map.pois.filter((p) => p.kind === "landing").map((p) => p.pos)).toEqual([old.start]);
    // A delve keeps the mouth it has; a meadow gets none.
    const delve = createZone("DLVE", "d1", delveOptions());
    expect(delve.map.pois.filter((p) => p.kind === "landing")).toHaveLength(1);
    expect(createZone("MEAD", "m1", zoneOptions({ biome: "meadow", size: "small" })).map.pois.some((p) => p.kind === "landing")).toBe(false);
  });

  it("grows a few clusters of glowing mushrooms against the rock, each lighting the dark round it until it is picked", () => {
    for (let seed = 0; seed < 12; seed++) {
      const where = `seed ${seed}`;
      const state = createZone("DLVE", `g${seed}`, delveOptions());
      const caps = state.map.pois.filter((p) => p.kind === "glowcap");
      expect(caps.length, where).toBeGreaterThanOrEqual(GLOWCAP_COUNT[0]);
      expect(caps.length, where).toBeLessThanOrEqual(GLOWCAP_COUNT[1]);
      const lit = litHexes(state)!;
      for (const c of caps) {
        expect(tileOf(state, c.pos)?.biome, where).toBe("cave");
        expect(state.map.pois.filter((p) => posKey(p.pos) === posKey(c.pos)), where).toHaveLength(1);
        expect(state.units.some((u) => posKey(u.pos) === posKey(c.pos)), where).toBe(false);
        expect(hexDistance(c.pos, state.start), where).toBeGreaterThan(2);
        expect(lit.has(posKey(c.pos)), where).toBe(true);
      }
      for (const a of caps) for (const b of caps) if (a !== b) expect(hexDistance(a.pos, b.pos), where).toBeGreaterThanOrEqual(4);
    }
  });

  it("lets a hero pick glowing mushrooms from beside them for a few mushrooms, once, and puts the glow out", () => {
    const state = createZone("DLVE", "g1", delveOptions());
    const cap = state.map.pois.find((p) => p.kind === "glowcap")!;
    state.units = state.units.filter((u) => u.side === "hero" || hexDistance(u.pos, cap.pos) > 4);
    // In a Diving Helm: the lantern helm would light the mushrooms too.
    hero(state, "ann", "paladin", state.start).outfit = IN_A_DIVING_HELM;
    expect(fails(state, { type: "forage", by: "ann", unit: "ann", poi: cap.id })).toMatch(/Go up to them/);
    unit(state, "ann").pos = hexNeighbors(cap.pos, state.map.grid).find((n) => tileOf(state, n)?.biome === "cave" && !state.units.some((u) => posKey(u.pos) === posKey(n)))!;
    const step = stepZone(state, { type: "forage", by: "ann", unit: "ann", poi: cap.id });
    if (!step.ok) throw new Error(step.error);
    const grant = step.effects.find((e) => e.heroId === "ann")!;
    expect(grant.resources.mushrooms).toBeGreaterThanOrEqual(GLOWCAP_MUSHROOMS[0]);
    expect(grant.resources.mushrooms).toBeLessThanOrEqual(GLOWCAP_MUSHROOMS[1]);
    expect(step.events.some((e) => e.t === "spoils" && e.id === "ann" && e.resources.mushrooms === grant.resources.mushrooms)).toBe(true);
    expect(step.state.map.pois.find((p) => p.id === cap.id)!.cleared).toBe(true);
    // Picked, it lights nothing (unless something else does).
    const others = step.state.map.pois.filter((p) => (p.kind === "glowcap" && !p.cleared) || p.kind === "landing").some((p) => hexDistance(p.pos, cap.pos) <= 3);
    if (!others) expect(litHexes(step.state)!.has(posKey(cap.pos))).toBe(false);
    expect(fails(step.state, { type: "forage", by: "ann", unit: "ann", poi: cap.id })).toMatch(/Picked already/);
  });

  it("sends a lone hero against smaller bands, and the haunt alone", () => {
    const solo = createZone("DLVE", "d3", delveOptions(1));
    const crew = createZone("DLVE", "d3", delveOptions(4));
    expect(solo.units.length).toBeLessThan(crew.units.length);
    expect(solo.units.filter((u) => u.group === "lair").map((u) => u.kind)).toEqual(["haunt"]);
  });

  it("opens a chest from beside it once its guards are gone: its opener is paid its XP, and what is in it is theirs to take", () => {
    let state = createZone("DLVE", "d1", delveOptions());
    const chest = state.map.pois.find((p) => p.kind === "cache" && p.loot === "chest")!;
    expect(chest).toBeDefined();
    const ann = hero(state, "ann", "paladin", state.start);
    expect(fails(state, { type: "open", by: "ann", unit: "ann", poi: chest.id })).toMatch(/Go up to it/);
    ann.pos = hexNeighbors(chest.pos, state.map.grid).find((n) => !solid(tileOf(state, n)) && !state.units.some((u) => posKey(u.pos) === posKey(n)))!;
    if (chest.guard) {
      expect(fails(state, { type: "open", by: "ann", unit: "ann", poi: chest.id })).toMatch(/guards still stand/);
      state.units = state.units.filter((u) => u.group !== chest.guard);
    }
    // Out of a fight, with nobody near enough to start one.
    state.units = state.units.filter((u) => u.side === "hero" || hexDistance(u.pos, ann.pos) > 3);
    const step = stepZone(state, { type: "open", by: "ann", unit: "ann", poi: chest.id });
    if (!step.ok) throw new Error(step.error);
    state = step.state;
    expect(state.map.pois.find((p) => p.id === chest.id)!.cleared).toBe(true);
    expect(step.events).toContainEqual({ t: "opened", id: "ann", poi: chest.id, loot: "chest" });
    // Opening it pays its XP and nothing more.
    expect(step.effects).toEqual([{ type: "grant", heroId: "ann", xp: CHEST_PAY.chest.xp, resources: {} }]);
    expect(step.events).toContainEqual({ t: "spoils", id: "ann", xp: CHEST_PAY.chest.xp, resources: {} });
    // It stands open, and ann is looking into it: what is in it (for whoever takes it first) has been rolled.
    expect(step.events).toContainEqual({ t: "looked", id: "ann", spot: chest.id });
    const spot = state.loot!.find((s) => s.id === chest.id)!;
    expect(spot).toMatchObject({ kind: "chest", chest: "chest", pos: chest.pos });
    const mine = spot.shared!;
    const gold = mine.find((i) => i.t === "gold")!;
    expect(gold.t === "gold" && gold.n).toBeGreaterThanOrEqual(CHEST_PAY.chest.gold[0]);
    expect(gold.t === "gold" && gold.n).toBeLessThanOrEqual(CHEST_PAY.chest.gold[1]);
    expect(fails(state, { type: "open", by: "ann", unit: "ann", poi: chest.id })).toMatch(/stands open already/);
    // Taken, it is hers: the gold and the rest as a grant, and nothing left in it for anyone.
    const took = stepZone(state, { type: "take", by: "ann", unit: "ann", spot: chest.id });
    if (!took.ok) throw new Error(took.error);
    expect(took.events).toEqual([{ t: "took", id: "ann", spot: chest.id, items: mine }]);
    expect(took.effects[0]).toMatchObject({ type: "grant", heroId: "ann", xp: 0, gold: gold.t === "gold" ? gold.n : 0 });
    expect(took.state.loot!.find((s) => s.id === chest.id)!.shared).toEqual([]);
    expect(fails(took.state, { type: "take", by: "ann", unit: "ann", spot: chest.id })).toMatch(/nothing left in it/);
  });

  it("pays every player's hero on the map the hoard's XP, but no stand-in; what is in it goes to whoever takes it first, and no stand-in opens or searches it", () => {
    const state = createZone("DLVE", "d1", delveOptions());
    const hoard = state.map.pois.find((p) => p.loot === "hoard")!;
    expect(hoard).toBeDefined();
    state.units = state.units.filter((u) => u.side === "hero");
    const beside = hexNeighbors(hoard.pos, state.map.grid).filter((n) => !solid(tileOf(state, n)));
    hero(state, "ann", "paladin", beside[0]);
    hero(state, "bo", "mage", state.start);
    const helper = hero(state, "cy", "rogue", beside[1]);
    helper.controller = "ann";
    expect(fails(state, { type: "open", by: "ann", unit: "cy", poi: hoard.id })).toMatch(/your own hero/);
    const step = stepZone(state, { type: "open", by: "ann", unit: "ann", poi: hoard.id });
    if (!step.ok) throw new Error(step.error);
    expect(step.effects.map((e) => e.heroId).sort()).toEqual(["ann", "bo"]);
    for (const e of step.effects) expect(e).toEqual({ type: "grant", heroId: e.heroId, xp: CHEST_PAY.hoard.xp, resources: {} });
    // What is in it is one lot for the party, first come first served, taken from beside it: a piece of gear for
    // certain, and gold. Bo gets there first and has all of it; there is none left for Ann.
    let open = step.state;
    expect(fails(open, { type: "take", by: "ann", unit: "cy", spot: hoard.id })).toMatch(/your own hero/);
    expect(fails(open, { type: "take", by: "bo", unit: "bo", spot: hoard.id })).toMatch(/Go up to it/);
    unit(open, "bo").pos = beside[1];
    const took = stepZone(open, { type: "take", by: "bo", unit: "bo", spot: hoard.id });
    if (!took.ok) throw new Error(took.error);
    open = took.state;
    expect(took.effects.every((e) => e.heroId === "bo")).toBe(true);
    expect(took.effects.filter((e) => !!e.item)).toHaveLength(1);
    const gold = took.effects[0].gold!;
    expect(gold).toBeGreaterThanOrEqual(CHEST_PAY.hoard.gold[0]);
    expect(gold).toBeLessThanOrEqual(CHEST_PAY.hoard.gold[1]);
    expect(fails(open, { type: "take", by: "ann", unit: "ann", spot: hoard.id })).toMatch(/nothing left in it/);
    expect(open.loot!.find((s) => s.id === hoard.id)).toMatchObject({ shared: [], loot: {} });
  });

  it("costs an Action to open a chest in a fight", () => {
    let { state } = duel("dummy");
    state.map.pois.push({ id: "chest9", kind: "cache", pos: at(5, 7), hidden: false, cleared: false, usedBy: [], enemies: [], loot: "chest" });
    state = must(state, { type: "open", by: "ann", unit: "ann", poi: "chest9" });
    expect(state.encounter!.budgets.ann.ap).toBe(AP_TURN - ACTION_AP);
    state.encounter!.budgets.ann.ap = 1;
    state.map.pois.push({ id: "chest10", kind: "cache", pos: at(5, 6), hidden: false, cleared: false, usedBy: [], enemies: [], loot: "chest" });
    expect(fails(state, { type: "open", by: "ann", unit: "ann", poi: "chest10" })).toMatch(/takes 2 AP/);
  });
});
