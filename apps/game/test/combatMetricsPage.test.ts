// The combat metrics page's sums (src/client/metrics/aggregate.ts): fights filtered, units added up by group, their
// abilities, and the flat rows exported for a spreadsheet.

import { describe, expect, it } from "vitest";
import type { AbilityTally, UnitTally } from "@gantt-quest/world";
import { ABILITY_COLUMNS, DEFAULT_FILTERS, GROUP_COLUMNS, abilitiesCsv, groupAbilities, groupUnits, keep, seenOf, toCsv, unitsCsv, type FightRow } from "../src/client/metrics/aggregate";

const ability = (o: Partial<AbilityTally>): AbilityTally => ({
  name: "Bash", uses: 0, attacks: 0, hits: 0, misses: 0, crits: 0, fumbles: 0, damage: 0, critDamage: 0, instances: 0, biggest: 0, rolled: 0, absorbed: 0,
  allyDamage: 0, healing: 0, overheal: 0, shielding: 0, saves: 0, saved: 0, kills: 0, conditions: {}, ...o,
});

const unit = (o: Partial<UnitTally> & Pick<UnitTally, "id" | "side" | "kind">): UnitTally => ({
  name: o.id, level: 1, maxHp: 20, armor: 0, abilitiesKnown: [], joinedRound: 1, downRound: null, startHp: 20, lowestHp: 20, endHp: 20, turns: 2, initiative: 10,
  lostTurns: {}, actions: 2, reactions: 0, moved: 0, downs: 0, revives: 0, fled: false, dealt: 0, critDealt: 0, allyDamage: 0, kills: 0, taken: 0, critTaken: 0,
  absorbed: 0, takenFrom: {}, healingDone: 0, overheal: 0, healingTaken: 0, shieldingDone: 0, shieldingTaken: 0,
  attack: { made: 0, hit: 0, missed: 0, crit: 0, fumble: 0, adv: 0, dis: 0, bonusSum: 0, vsSum: 0 },
  defence: { against: 0, hitBy: 0, missedBy: 0, critBy: 0, bonusSum: 0 },
  saves: { rolled: 0, passed: 0, bonusSum: 0, vsSum: 0, forced: 0, forcedPassed: 0 },
  inflicted: {}, received: {}, shoves: { done: 0, taken: 0 }, abilities: {}, ...o,
});

const fight = (id: string, units: UnitTally[], o: Partial<FightRow> = {}): FightRow => ({
  id, recordedAt: 1000, commit: "abc1234def", branch: "main", dirty: false, build: "dev", environment: "dev", zone: "Z", crewId: null, outcome: "victory",
  rounds: 3, level: 2, heroes: 1, enemies: 1, flags: [], version: 1,
  record: { v: 2, outcome: "victory", rounds: 3, zone: { code: "Z", tier: 2, biome: "woods", size: "small", party: 1, sizedFor: 1, voyage: false, delve: false }, flags: [], units },
  ...o,
});

const name = (_side: string, kind: string) => kind.toUpperCase();
const col = (id: string) => GROUP_COLUMNS.find((c) => c.id === id)!;

describe("the combat metrics page's sums", () => {
  const rows = [
    fight("f1", [
      unit({ id: "ann", side: "hero", kind: "paladin", dealt: 12, turns: 2, attack: { made: 4, hit: 3, missed: 1, crit: 1, fumble: 0, adv: 0, dis: 0, bonusSum: 16, vsSum: 48 }, abilities: { bash: ability({ uses: 3, attacks: 4, hits: 3, damage: 12, instances: 3, conditions: { stunned: 1 } }) } }),
      unit({ id: "e1", side: "enemy", kind: "bandit", taken: 12, downRound: 2 }),
    ]),
    fight("f2", [
      unit({ id: "ann", side: "hero", kind: "paladin", dealt: 8, turns: 2, attack: { made: 2, hit: 1, missed: 1, crit: 0, fumble: 1, adv: 0, dis: 0, bonusSum: 8, vsSum: 24 }, abilities: { bash: ability({ uses: 2, attacks: 2, hits: 1, damage: 4, instances: 1 }), block: ability({ name: "Block", uses: 1, shielding: 5 }) } }),
      unit({ id: "e2", side: "enemy", kind: "bandit", taken: 8 }),
    ]),
    fight("f3", [unit({ id: "ann", side: "hero", kind: "paladin", dealt: 100 })], { flags: ["sandbox"] }),
  ];

  it("leaves out fights played with dev switches on unless asked", () => {
    expect(keep(rows, DEFAULT_FILTERS).map((r) => r.id)).toEqual(["f1", "f2"]);
    expect(keep(rows, { ...DEFAULT_FILTERS, flagged: true })).toHaveLength(3);
    expect(keep(rows, { ...DEFAULT_FILTERS, outcomes: new Set(["defeat"]) })).toEqual([]);
    expect(keep(rows, { ...DEFAULT_FILTERS, minLevel: 3 })).toEqual([]);
  });

  it("adds up each class's fights into figures a fight, a turn and a roll", () => {
    const seen = seenOf(keep(rows, DEFAULT_FILTERS));
    const [hero] = groupUnits(seen, "hero", "class", false, name);
    expect(hero.label).toBe("PALADIN");
    expect(col("units").value(hero)).toBe(2);
    expect(col("dmgFight").value(hero)).toBe(10);
    expect(col("dmgTurn").value(hero)).toBe(5);
    expect(col("hit").value(hero)).toBeCloseTo(4 / 6);
    expect(col("toHit").value(hero)).toBe(4);
    const [bandit] = groupUnits(seen, "enemy", "class", false, name);
    // One went down in round 2 (2 rounds in it), the other stood to the end of round 3.
    expect(col("rounds").value(bandit)).toBe(2.5);
    expect(col("standing").value(bandit)).toBe(0.5);
  });

  it("puts each commit apart when asked", () => {
    const seen = seenOf([rows[0], { ...rows[1], commit: "fff0000aaa" }]);
    expect(groupUnits(seen, "hero", "class", true, name).map((g) => g.label).sort()).toEqual(["abc1234 PALADIN", "fff0000 PALADIN"]);
  });

  it("adds up each ability, with its share of the group's damage", () => {
    const seen = seenOf(keep(rows, DEFAULT_FILTERS));
    const abilities = groupAbilities(seen, "hero", "class", false, name);
    const bash = abilities.find((r) => r.key === "bash")!;
    expect(bash.a).toMatchObject({ uses: 5, attacks: 6, hits: 4, damage: 16, conditions: { stunned: 1 } });
    const value = (id: string) => ABILITY_COLUMNS.find((c) => c.id === id)!.value(bash);
    expect(value("share")).toBeCloseTo(16 / 20);
    expect(value("dmgUse")).toBeCloseTo(16 / 5);
    expect(abilities.find((r) => r.key === "block")!.a.shielding).toBe(5);
  });

  it("exports a row a unit a fight, and a row a unit's ability a fight", () => {
    const units = unitsCsv(rows).trim().split("\r\n");
    expect(units).toHaveLength(1 + 5);
    expect(units[0]).toContain("attack.hit");
    expect(units[0].split(",")).toContain("rounds_alive");
    expect(abilitiesCsv(rows).trim().split("\r\n")).toHaveLength(1 + 3);
  });

  it("puts each unit's stats and each piece of its gear in columns, on its own rows and its abilities'", () => {
    const stats = { str: 5, int_stat: 1, vit: 3, agi: 2, dex: 1, wis: 1 };
    const ann = unit({
      id: "ann", side: "hero", kind: "paladin", level: 4, stats, baseStats: { ...stats, str: 3 }, fed: "stew",
      gear: { main_hand: { ref: "mace", rarity: "rare", name: "Fine Mace", tier: 4, stats: { str: 2 } } },
      abilities: { bash: ability({ uses: 1 }) },
    });
    const base = fight("g", [ann]);
    const geared = [{ ...base, record: { ...base.record, zone: { ...base.record.zone, rings: 3 } } }];
    const read = (csv: string) => {
      // A cell may be quoted (the gear's JSON), with commas and doubled quotes inside.
      const cells = (line: string) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].slice(0, -1).map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"'));
      const [head, row] = csv.trim().split("\r\n").map(cells);
      return (k: string) => row[head.indexOf(k)];
    };
    for (const cell of [read(unitsCsv(geared)), read(abilitiesCsv(geared))]) {
      expect(cell("map_rings")).toBe("3");
      expect(cell("stats.str")).toBe("5");
      expect(cell("baseStats.str")).toBe("3");
      expect(cell("fed")).toBe("stew");
      expect(cell("gear.main_hand.ref")).toBe("mace");
      expect(cell("gear.main_hand.rarity")).toBe("rare");
      expect(cell("gear.main_hand.tier")).toBe("4");
    }
    // A record from before enemies went by tier: its zone's `tier` was the atlas ring.
    const old = [{ ...base, record: { ...base.record, v: 1, zone: { ...base.record.zone, tier: 3 } } }];
    expect(read(unitsCsv(old))("map_rings")).toBe("3");
  });

  it("names who each hero had with them: in the fight, played by the same player, and on the map but out of it", () => {
    const ann = unit({ id: "ann", side: "hero", kind: "paladin", level: 4, party: "p1", abilities: { bash: ability({ uses: 1 }) } });
    const bo = unit({ id: "ann:2", name: "Bo", side: "hero", kind: "mage", level: 3, party: "p1", controller: "ann" });
    const cy = unit({ id: "cy", name: "Cy", side: "hero", kind: "rogue", level: 5 });
    const wolf = unit({ id: "s1", name: "Wolf", side: "hero", kind: "wolf", summonedBy: "cy" });
    const base = fight("p", [ann, bo, cy, wolf, unit({ id: "e1", side: "enemy", kind: "bandit" })]);
    const crew = [ann, bo, cy].map((u) => ({ id: u.id, name: u.name, kind: u.kind, level: u.level, inFight: true }));
    const rows = [{ ...base, record: { ...base.record, crew: [...crew, { id: "dee", name: "Dee", kind: "druid", level: 2, inFight: false }] } }];
    const cells = (line: string) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(,|$)/g)].slice(0, -1).map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"'));
    const [head, ...lines] = unitsCsv(rows).trim().split("\r\n").map(cells);
    const row = (id: string) => (k: string) => lines.find((l) => l[head.indexOf("id")] === id)![head.indexOf(k)];
    expect(row("ann")("allies_in_fight")).toBe("Bo (mage L3); Cy (rogue L5)");
    expect(row("ann")("heroes_in_fight")).toBe("3");
    expect(row("ann")("same_player")).toBe("Bo (mage L3)");
    expect(row("ann")("crew_not_in_fight")).toBe("Dee (druid L2)");
    expect(row("cy")("same_player")).toBe("");
    expect(row("e1")("allies_in_fight")).toBe("");
    const [aHead, aRow] = abilitiesCsv(rows).trim().split("\r\n").map(cells);
    expect(aRow[aHead.indexOf("allies_in_fight")]).toBe("Bo (mage L3); Cy (rogue L5)");
  });

  it("quotes what a CSV cell needs quoting", () => {
    expect(toCsv(["a", "b"], [["x,y", 'say "hi"'], [null, { k: 1 }]])).toBe('a,b\r\n"x,y","say ""hi"""\r\n,"{""k"":1}"\r\n');
  });
});
