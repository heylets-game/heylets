import { describe, expect, it } from "vitest";
import { at, fails, has, must, standEnemy as enemy, unit } from "../test/zoneBoard";
import { STARTING_STATS, hexDistance, hexNeighbors, posKey } from "@heylets/core";
import { BEHAVIOURS, behaviourOf } from "./behaviours";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { ABILITIES, ENEMIES, WEAPONS } from "../content";
import { CLIMES } from "../map";
import { makeRng } from "../rng";
import { walk } from "./combat";
import { damage } from "./engine";
import { defenceOf, saveBonus } from "./unitstate";
import { ALERT_RANGE, DEFAULT_ZONE_OPTIONS, generateZone, zoneOptions } from "./gen";
import { solid, zoneReach } from "./geometry";
import { propOf } from "./props";
import { SITE_IDS, backdropOf, siteInside, type SiteId } from "./sites";
import { AP_TURN, POTION_PCT, BONUS_AP, ENEMY_KIT, TACTICS, DEFAULT_MIND, mindOf } from "./kit";
import { abilityStrikes, enemyStrikes, unitStrikes } from "./enemystats";
import { critMultiplier, d20, landing, rangeAverage, rangeFor, heroMove, HERO_ROLLS, hitChance, rollShown } from "./rules";
import { createZone, loadZone, standInHero } from "./zone";
import type { ZoneAction, ZoneEvent } from "./types";
import { board, hero, zoneBlastCount, duel, use } from "./testkit";

describe("dice", () => {
  it("turns an old damage number into dice that average about the same", () => {
    for (const amount of [2, 4, 5, 6, 7, 9, 12, 13]) expect(Math.abs(rangeAverage(rangeFor(amount)) - amount)).toBeLessThanOrEqual(0.75);
  });

  it("keeps the better of two with advantage and the worse with disadvantage", () => {
    for (let seed = 1; seed < 40; seed++) {
      const up = d20(makeRng(seed), { kind: "attack", id: "a", label: "", bonus: 0, vs: 10, adv: 1 });
      const down = d20(makeRng(seed), { kind: "attack", id: "a", label: "", bonus: 0, vs: 10, adv: -1 });
      expect(up.kept).toBe(Math.max(...up.d20));
      expect(down.kept).toBe(Math.min(...down.d20));
      expect(up.d20).toEqual(down.d20);
    }
  });

  it("always hits on a natural 20 and never on a natural 1", () => {
    expect(hitChance(-10, 30, 0)).toBeCloseTo(0.05);
    expect(hitChance(30, 5, 0)).toBeCloseTo(0.95);
    expect(hitChance(5, 15, 1)).toBeGreaterThan(hitChance(5, 15, 0));
    expect(hitChance(5, 15, -1)).toBeLessThan(hitChance(5, 15, 0));
  });

  it("gives every hero 2 steps for each AP, whatever their Agility", () => {
    expect(heroMove({ ...STARTING_STATS.paladin, agi: 1 })).toBe(2);
    expect(heroMove({ ...STARTING_STATS.paladin, agi: 5 })).toBe(2);
    expect(heroMove({ ...STARTING_STATS.paladin, agi: 11 })).toBe(2);
    expect(heroMove({ ...STARTING_STATS.paladin, agi: 30 })).toBe(2);
  });

  it("gives every hero the same to every save, to hit and to Defence, whatever their stats", () => {
    const { state } = duel();
    const ann = unit(state, "ann");
    const bare = { agi: saveBonus(ann), vit: saveBonus(ann), defence: defenceOf(ann) };
    expect(bare).toEqual({ agi: 0, vit: 0, defence: HERO_ROLLS.defence });
    ann.stats = { ...ann.stats!, agi: 200, vit: 100, wis: 150 };
    expect({ agi: saveBonus(ann), vit: saveBonus(ann), defence: defenceOf(ann) }).toEqual(bare);
  });

  it("makes a range that averages what it is given, a quarter either way, however big that is", () => {
    expect(rangeFor(12)).toEqual({ min: 9, max: 15 });
    expect(rangeFor(80)).toEqual({ min: 60, max: 100 });
    expect(rangeFor(0)).toEqual({ min: 1, max: 1 });
    for (let n = 1; n <= 2000; n += 0.5) {
      expect(rangeAverage(rangeFor(n))).toBe(n);
      expect(rangeFor(n).min).toBeGreaterThanOrEqual(1);
    }
  });

  it("multiplies a critical hit by 1.75, whatever the stats of who lands it", () => {
    expect(critMultiplier({})).toBe(1.75);
    const plain = rollShown(makeRng(7), { min: 60, max: 100 });
    expect(rollShown(makeRng(7), { min: 60, max: 100 }, 0, 2).total).toBe(plain.total * 2);
  });
});

// ---------- the kit ----------

describe("the kit", () => {
  it("has a tactical entry for every ability", () => {
    for (const id of Object.keys(ABILITIES)) expect(TACTICS[id], id).toBeDefined();
    for (const id of Object.keys(TACTICS)) expect(ABILITIES[id], id).toBeDefined();
  });

  it("has an entry for every enemy, and every ability an enemy starts with is in the pool", () => {
    for (const kind of Object.keys(ENEMIES)) {
      expect(ENEMY_KIT[kind], kind).toBeDefined();
      expect(ENEMIES[kind].abilities.length, kind).toBeGreaterThan(0);
      for (const id of ENEMIES[kind].abilities) expect(ENEMY_ABILITIES[id], `${kind}: ${id}`).toBeDefined();
      // All but the passive ones (an aura), which are had, never used.
      expect(enemyStrikes(kind, 1).length).toBe(ENEMIES[kind].abilities.filter((id) => !ENEMY_ABILITIES[id].aura).length);
    }
  });

  it("gives each enemy its own copy of its kind's abilities, so one can be given another, and fills in one saved without any", () => {
    const state = createZone("ABL", "abilities", zoneOptions({ size: "small", biome: "meadow", groups: 2, party: 2 }));
    const [a, b] = state.units.filter((u) => u.side === "enemy");
    expect(a.abilities).toEqual(ENEMIES[a.kind].abilities);
    expect(a.abilities).not.toBe(ENEMIES[a.kind].abilities);
    a.abilities.push("frost_mote");
    expect(unitStrikes(state, a).map((s) => s.id)).toContain("frost_mote");
    expect(b.abilities).not.toContain("frost_mote");
    expect(ENEMIES[a.kind].abilities).not.toContain("frost_mote");
    // One that has to wait for an ability (a cooldown) does not have it to use.
    a.cooldowns.frost_mote = 1;
    expect(unitStrikes(state, a).map((s) => s.id)).not.toContain("frost_mote");
    // Saved before enemies carried their own: given their kind's on load.
    b.abilities = [];
    expect(loadZone(state).units.find((u) => u.id === b.id)!.abilities).toEqual(ENEMIES[b.kind].abilities);
    // Saved holding an ability since retired (a kit reworked since): given their kind's as it is now, not left with
    // nothing to use. One whose abilities all still exist keeps its own.
    b.abilities = ["thorn_hex", ...ENEMIES[b.kind].abilities];
    expect(loadZone(state).units.find((u) => u.id === b.id)!.abilities).toEqual(ENEMIES[b.kind].abilities);
    expect(loadZone(state).units.find((u) => u.id === a.id)!.abilities).toContain("frost_mote");
  });

  it("gives each kind a mind: the usual one, with those that shoot liking room and high ground", () => {
    for (const kind of Object.keys(ENEMIES)) expect(Object.keys(mindOf(kind)).sort(), kind).toEqual(Object.keys(DEFAULT_MIND).sort());
    expect(mindOf("archer").spacing).toBeGreaterThan(0);
    expect(mindOf("archer").height).toBeGreaterThan(0);
    expect(mindOf("bandit")).toEqual(DEFAULT_MIND);
  });

  it("has every ability in the pool named, and none an enemy cannot use", () => {
    for (const [id, a] of Object.entries(ENEMY_ABILITIES)) {
      expect(a.id, id).toBe(id);
      expect(a.name.length, id).toBeGreaterThan(0);
      // A passive one (an aura) is never used: there is nothing to strike with.
      if (a.aura) {
        expect(abilityStrikes([id], 1)).toHaveLength(0);
        continue;
      }
      expect(abilityStrikes([id], 1)).toHaveLength(1);
      // Judged by one of the behaviours.
      expect(Object.values(BEHAVIOURS), id).toContain(behaviourOf(abilityStrikes([id], 1)[0]));
    }
  });

  it("gives melee abilities a reach of one hex and everything else a range", () => {
    for (const [id, t] of Object.entries(TACTICS)) {
      // (A melee leap, Lead the Charge, springs up to its range to the open hex beside its target; a line aimed any way
      // round, Wave of Mutilation, starts beside its user and reaches by its length.)
      if (t.reach === "melee" && !t.leap) expect(t.range, id).toBe(1);
      else if (t.shape === "line" && t.reach !== "melee") expect(t.range, id).toBeGreaterThanOrEqual(1);
      else if (t.shape !== "self" && t.shape !== "burst" && !t.leap) expect(t.range, id).toBeGreaterThan(1);
    }
  });
});

// ---------- generation ----------

describe("zone generation", () => {
  it("makes the same map from the same seed and options", () => {
    const a = generateZone("seed-1", DEFAULT_ZONE_OPTIONS);
    const b = generateZone("seed-1", DEFAULT_ZONE_OPTIONS);
    expect(a).toEqual(b);
    expect(generateZone("seed-2", DEFAULT_ZONE_OPTIONS)).not.toEqual(a);
  });

  it("keeps the start clear and level, posts every band well away from it, and leaves a way on foot to every post and beside every chest", () => {
    let laid = 0;
    let under = 0;
    for (const biome of ["meadow", "woods", "caves", "shore"] as const) {
      for (const size of ["small", "medium", "large"] as const) {
        for (let seed = 0; seed < 6; seed++) {
          // Half of them whatever kind of place suits the ground, the rest each kind in turn; and every climate comes round.
          const site = biome === "caves" || seed < 3 ? undefined : SITE_IDS[laid++ % SITE_IDS.length];
          const clime = CLIMES[(seed + (size === "small" ? 0 : size === "medium" ? 1 : 2)) % CLIMES.length];
          const options = zoneOptions({ size, biome, groups: 3, elevation: 3, obstacles: 3, clear: 4, party: 2, site, clime });
          const where = `${biome} ${size} ${seed} ${site ?? ""} ${clime}`;
          const state = createZone("GEN", `${biome}-${size}-${seed}`, options);
          // The same seed and options: the same map, and the same bands at the same posts.
          expect(createZone("GEN", `${biome}-${size}-${seed}`, options), where).toEqual(state);
          const tiles = new Map(state.map.tiles.map((t) => [posKey(t), t]));
          // No hex is laid twice.
          expect(tiles.size, where).toBe(state.map.tiles.length);
          const foes = state.units.filter((u) => u.side === "enemy");
          expect(foes.length, where).toBeGreaterThan(0);
          // Under a roof or under ground (indoors.ts) the party arrives in a room of its own, and what keeps the bands off is its walls.
          const indoors = !!state.scene && siteInside(state.scene.site);
          if (indoors) under++;
          for (const f of foes) expect(hexDistance(f.pos, state.start), where).toBeGreaterThan(indoors ? 3 : options.clear + ALERT_RANGE);
          // Each at a post of its own, on ground it can stand on.
          expect(new Set(foes.map((f) => posKey(f.pos))).size, where).toBe(foes.length);
          for (const f of foes) expect(solid(tiles.get(posKey(f.pos))), `${where}: ${f.kind} in the ground`).toBe(false);
          expect(solid(tiles.get(posKey(state.start))), where).toBe(false);
          if (biome === "caves") {
            // Open cave floor is made the old way: open, level ground all round the start (the map's own edge aside), and no scene.
            for (const t of state.map.tiles) if (hexDistance(t, state.start) <= options.clear && hexNeighbors(t, state.map.grid).length === 6) expect(solid(t) || (t.elev ?? 0) !== 0, where).toBe(false);
            expect(state.scene, where).toBeUndefined();
          } else {
            if (!indoors) {
              // Round the start, what land there is lies level and open: nothing stands on it but the landing the party
              // came ashore by, beside them. Where the sea lies round the land they came in from it, so it is at their backs.
              const sea = state.scene?.backdrop === "sea";
              const round = state.map.tiles.filter((t) => hexDistance(t, state.start) <= options.clear);
              for (const t of round) {
                expect(t.elev ?? 0, where).toBe(0);
                if (t.prop) expect([t.prop, hexDistance(t, state.start)], where).toEqual(["landing", 1]);
                else expect(solid(t) && !(sea && t.biome === "water"), where).toBe(false);
              }
              // And there is a fair stretch of it: as much as two hexes all round would be, at the least.
              expect(round.filter((t) => !solid(t)).length, where).toBeGreaterThanOrEqual(19);
            } else {
              // Indoors the room's own walls are near, so it is a smaller stretch. The party stands on floor with floor all
              // round them: nothing on it but the landing they came ashore by, beside them.
              const beside = state.map.tiles.filter((t) => hexDistance(t, state.start) <= 1);
              expect(beside, where).toHaveLength(7);
              for (const t of beside) {
                if (t.prop) expect([t.prop, hexDistance(t, state.start)], where).toEqual(["landing", 1]);
                else expect(solid(t), where).toBe(false);
              }
              expect(beside.filter((t) => t.prop === "landing"), where).toHaveLength(1);
              // Two hexes out, what is not floor is the wall of the room (or a doorway in it), or the rock of the chamber:
              // nothing else stands there to bar the way, and the floor is level.
              const round = state.map.tiles.filter((t) => hexDistance(t, state.start) <= 2);
              for (const t of round) {
                if (t.biome === "rock") continue;
                expect(t.elev ?? 0, where).toBe(0);
                if (t.prop && t.prop !== "landing") expect(["wall", "wall_torch", "arch"], `${where}: ${t.prop}`).toContain(t.prop);
              }
              // And most of that is floor to stand on.
              expect(round.filter((t) => !solid(t)).length, where).toBeGreaterThanOrEqual(13);
              // Nothing lies beyond the walls, and it is dark.
              expect(state.scene!.backdrop, where).toBe("dark");
            }
            // It says what kind of place it is, and what lies round its land (on a shore, the sea).
            expect(state.scene, where).toEqual({ site: site ?? state.scene!.site, backdrop: backdropOf(state.scene!.site as SiteId, options.clime, options.biome) });
            expect(SITE_IDS, where).toContain(state.scene!.site);
          }
          // A hero alone on the map can walk from the start to every post, by the rules of the walk: no cliff climbed without a ladder.
          const walker = hero(state, "ann", "paladin", state.start);
          const reach = zoneReach({ ...state, units: [walker] }, walker, 5000);
          for (const f of foes) expect(reach.has(posKey(f.pos)), `${where}: ${f.kind} cut off`).toBe(true);
          // And to a hex beside every chest. Nothing stands where a chest or a post is.
          const chests = state.map.pois.filter((p) => p.kind === "cache");
          for (const c of chests) {
            expect(solid(tiles.get(posKey(c.pos))), `${where}: ${c.id} in the ground`).toBe(false);
            expect(foes.some((f) => posKey(f.pos) === posKey(c.pos)), `${where}: ${c.id} stood on`).toBe(false);
            expect(hexNeighbors(c.pos, state.map.grid).some((n) => reach.get(posKey(n))?.stop), `${where}: ${c.id} cut off`).toBe(true);
          }
          for (const p of [...foes.map((f) => f.pos), ...chests.map((c) => c.pos)]) expect(propOf(tiles.get(posKey(p)))?.blocks, where).toBeFalsy();
        }
      }
    }
    // Every kind of place there is was laid at least once: the four under a roof or under ground among them.
    expect(laid).toBeGreaterThanOrEqual(SITE_IDS.length);
    expect(under).toBeGreaterThanOrEqual(SITE_IDS.filter(siteInside).length);
  }, 60_000);

  it("makes options safe", () => {
    expect(zoneOptions({ size: "huge", groups: 99, kinds: ["wolf", "dragon"], clear: -3 })).toEqual({ ...DEFAULT_ZONE_OPTIONS, groups: 8, kinds: ["wolf"], clear: 2 });
    expect(zoneOptions(null)).toEqual(DEFAULT_ZONE_OPTIONS);
    // The kind of place: one there is, or none. How much the charter that opened it carried: 0 to 3.
    expect(zoneOptions({ site: "keep", stone: 7 })).toEqual({ ...DEFAULT_ZONE_OPTIONS, site: "keep", stone: 3 });
    expect(zoneOptions({ site: "nowhere", stone: "two" })).toEqual(DEFAULT_ZONE_OPTIONS);
    expect(zoneOptions({ stone: -2 }).stone).toBe(0);
    expect(zoneOptions({ stone: 1.6 }).stone).toBe(2);
  });
});

describe("items", () => {
  it("heals the drinker in full for a Bonus action, and uses the potion up", () => {
    let { state } = duel("dummy");
    unit(state, "ann").hp = 5;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "drink", by: "ann", unit: "ann", item: "healing" }, events);
    const healed = events.find((e) => e.t === "heal");
    expect(healed && healed.t === "heal" && healed.amount).toBeGreaterThanOrEqual(8);
    expect(unit(state, "ann").items.healing).toBe(1);
    expect(state.encounter!.budgets.ann).toMatchObject({ ap: AP_TURN - BONUS_AP });
    expect(fails(state, { type: "drink", by: "ann", unit: "ann", item: "poison" })).toMatch(/not for drinking/);
  });

  it("heals everyone a thrown potion splashes a quarter of their own max HP, wherever in it they stand", () => {
    let state = board();
    hero(state, "ann", "paladin", at(3, 6));
    const centre = hero(state, "bo", "paladin", at(6, 6));
    const edge = hero(state, "cy", "paladin", at(7, 6));
    const outside = hero(state, "di", "paladin", at(8, 6));
    for (const h of [centre, edge, outside]) h.hp = 1;
    const events: ZoneEvent[] = [];
    state = must(state, { type: "throw", by: "ann", unit: "ann", item: "healing", at: at(6, 6) }, events);
    const got = (id: string) => events.find((e) => e.t === "heal" && e.target === id);
    // Each their own: a quarter of their max HP, the one it lands on and the ones beside alike.
    for (const id of ["bo", "cy"]) {
      const e = got(id);
      expect(e?.t === "heal" && e.amount, id).toBe(Math.floor((unit(state, id).maxHp * POTION_PCT) / 100));
    }
    expect(got("di")).toBeUndefined();
    expect(unit(state, "di").hp).toBe(1);
    // Seven hexes in all: the one it lands on and the six around.
    expect(zoneBlastCount(state, at(6, 6))).toBe(7);
    expect(unit(state, "ann").items.healing).toBe(1);
  });
});

// ---------- a hero's sheet ----------

describe("a hero's sheet", () => {
  it("is read again when they come back in different gear, but not in the middle of a fight", () => {
    const plain = standInHero("paladin", "ann", 1)!;
    // Gear gives stats: a ring of Strength.
    const changed = { ...plain, stats: { ...plain.stats, str: plain.stats.str + 3 } };
    let state = board();
    hero(state, "ann", "paladin", at(5, 6));
    state = must(state, { type: "join", hero: changed });
    expect(unit(state, "ann").stats?.str).toBe(changed.stats.str);

    const fight = duel().state;
    const before = unit(fight, "ann").stats?.str;
    expect(unit(must(fight, { type: "join", hero: changed }), "ann").stats?.str).toBe(before);
  });
});

// ---------- what a hero carries ----------

describe("what a hero carries", () => {
  it("is what their pack holds when they walk in, and the starting kit for one with no pack", () => {
    let state = board();
    state = must(state, { type: "join", hero: { ...standInHero("paladin", "ann", 1)!, items: { healing: 5 } } });
    expect(unit(state, "ann").items).toEqual({ healing: 5 });
    state = must(state, { type: "join", hero: standInHero("mage", "bo", 1)! });
    expect(unit(state, "bo").items).toEqual({ healing: 2, poison: 2, fire: 1, oil: 1, water: 1, torch: 2 });
  });

  it("follows the pack when the server says what it holds now, even in a fight", () => {
    const { state } = duel();
    const next = must(state, { type: "stock", unit: "ann", items: { healing: 1, fire: 0, nonsense: 4 } as never });
    expect(unit(next, "ann").items).toEqual({ healing: 1 });
    // And coming back mid-fight takes the pack's count.
    const back = must(state, { type: "join", hero: { ...standInHero("paladin", "ann", 1)!, items: { poison: 3 } } });
    expect(unit(back, "ann").items).toEqual({ poison: 3 });
  });

  it("is topped up to the starting kit by the dev restock, and never cut down", () => {
    let state = board();
    const ann = hero(state, "ann", "paladin", at(5, 6));
    ann.items = { healing: 7, poison: 0 };
    state = must(state, { type: "dev", by: "ann", dev: { op: "heal" } });
    expect(unit(state, "ann").items).toEqual({ healing: 7, poison: 2, fire: 1, oil: 1, water: 1, torch: 2 });
  });
});

describe("a dev kit", () => {
  function onMap() {
    const state = board();
    hero(state, "ann", "paladin", at(5, 6));
    hero(state, "bo", "mage", at(3, 6));
    return state;
  }
  const kit = (unit: string, over: Partial<{ classId: string; weapon: string; level: number; abilities: string[] }> = {}): ZoneAction => ({
    type: "dev", by: "ann", dev: { op: "kit", unit, classId: "mage", weapon: "logbook", level: 7, abilities: ["chain_lightning", "tidal_wave", "soothing_rain", "trade_winds"], ...over },
  });

  it("makes your hero any class, level and weapon, with as many of the class's abilities as you like", () => {
    const state = must(onMap(), kit("ann"));
    const ann = unit(state, "ann");
    expect(ann).toMatchObject({ kind: "mage", level: 7, devKit: true });
    expect(ann.abilities).toEqual([...WEAPONS.logbook.abilities, "chain_lightning", "tidal_wave", "soothing_rain", "trade_winds"]);
    expect(ann.outfit?.main_hand?.ref).toBe("logbook");
    expect(ann.hp).toBe(ann.maxHp);
  });

  it("drops abilities that are not the class's, and refuses a weapon of another class or a hero not yours", () => {
    expect(unit(must(onMap(), kit("ann", { abilities: ["bolster", "tidal_wave"] })), "ann").abilities).not.toContain("bolster");
    expect(fails(onMap(), kit("ann", { weapon: "mace" }))).toMatch(/weapon/);
    expect(fails(onMap(), kit("bo"))).toMatch(/not one of your heroes/);
  });

  it("holds through coming back to the map", () => {
    let state = must(onMap(), kit("ann"));
    state = must(state, { type: "join", hero: { ...standInHero("paladin", "ann", 1)!, name: "ann" } });
    expect(unit(state, "ann")).toMatchObject({ kind: "mage", level: 7 });
  });
});

describe("a map saved before the ships", () => {
  it("has its waygate turned into the landing as it is loaded, so the way back is still there", () => {
    const state = createZone("OLD", "old-gate", zoneOptions({ size: "small", biome: "meadow" }));
    const landing = state.map.tiles.find((t) => t.prop === "landing")!;
    expect(landing).toBeDefined();
    landing.prop = "waygate";
    const loaded = loadZone(state);
    expect(loaded.map.tiles.filter((t) => t.prop === "landing")).toHaveLength(1);
    expect(loaded.map.tiles.some((t) => t.prop === "waygate")).toBe(false);
  });
});
