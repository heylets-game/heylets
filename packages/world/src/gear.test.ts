import { describe, expect, it } from "vitest";
import { GARB_HAT, GEAR_BASES, LANTERN_HELM_ICON, SHIPS_GUNS, itemOfRef, parseGarbIcon, rarityIndex, starterGarb, traitLines, traitsOf, wearsLanternHelm, weaponProfile } from "./gear";
import { rerollItem } from "./reroll";
import { GEAR_TUNING, TRAITS, traitCeiling, traitFloor, gearBudget, gearRating, pickFavoured, ratingSpent, spendRating, sumExtras, type GearProfile } from "./gearstats";
import { gearSheet } from "./hero";
import {
  ABILITIES,
  RARITIES,
  SLOTS,
  WEAPONS,
  abilitiesFor,
  equipProblem,
  itemPrice,
  kindOfSlot,
  loadoutOf,
  makeRng,
  rollItem,
  sellPrice,
  shopStock,
  weaponItem,
  statPoints,
  TIER_REACH,
  MAX_LEVEL,
  canWearTier,
  levelForTier,
  type ItemDef,
} from "./index";

const item = (over: Partial<ItemDef>): ItemDef => ({ kind: "armor", ref: "x", name: "x", rarity: "common", slot: "body", statBonus: {}, tier: 1, icon: "chest-armor", ...over });

describe("item generation", () => {
  it("always produces a well-formed item the class can use", () => {
    const rng = makeRng(11);
    const seen = { slots: new Set<string>(), rarities: new Set<string>() };
    for (let i = 0; i < 600; i++) {
      const classId = ["qa_paladin", "devops_mage", "refactor_rogue"][i % 3];
      const level = 1 + (i % 9);
      const item = rollItem(rng, classId, (i % 5) / 4, level);
      seen.slots.add(item.slot);
      seen.rarities.add(item.rarity);
      expect(item.kind).toBe(kindOfSlot(item.slot));
      expect(item.name.trim()).toBe(item.name);
      expect(item.icon).toMatch(/^[a-z-]+$/);
      // Its tier is the level it was made for.
      expect(item.tier).toBe(level);
      if (item.kind === "weapon") expect([classId, undefined]).toContain(WEAPONS[item.ref].classId);
      // Its budgets spent, whatever its kind: never more than its rarity and tier give, and too little left for another stat point.
      const b = gearBudget(rarityIndex(item.rarity), level);
      const rating = b.stats + b.extras;
      expect(ratingSpent(item)).toBeLessThanOrEqual(rating + 1e-9);
      expect(rating - ratingSpent(item)).toBeLessThan(Math.min(...Object.values(GEAR_TUNING.stats)));
      expect(item).not.toHaveProperty("power");
      expect(equipProblem(item, classId, level)).toBeNull();
    }
    expect([...seen.slots].sort()).toEqual([...SLOTS].sort());
    expect([...seen.rarities].sort()).toEqual([...RARITIES].sort());
  });

  it("makes rarer items carry more and cost more", () => {
    const at = (rarity: ItemDef["rarity"]) => {
      const rng = makeRng(5);
      for (let i = 0; i < 4000; i++) {
        const item = rollItem(rng, "qa_paladin", 0.5, 5, "body");
        if (item.rarity === rarity) return item;
      }
      throw new Error(`no ${rarity} rolled`);
    };
    const common = at("common");
    const epic = at("epic");
    expect(statPoints(epic)).toBeGreaterThan(statPoints(common));
    expect(itemPrice(epic)).toBeGreaterThan(itemPrice(common));
    expect(sellPrice(epic)).toBeLessThan(itemPrice(epic));
    expect(sellPrice(common)).toBeGreaterThan(0);
  });

  it("has a rating by rarity and tier alone, more for either", () => {
    const r = GEAR_TUNING.rating;
    expect(gearRating(0, 1)).toBe(r.perTier);
    expect(gearRating(2, 4)).toBe(Math.round(4 * r.perTier * (1 + r.rarityMult[2])));
    // Whole numbers, a half rounded up: at tier 1, 5 5 6 6 6.
    expect([0, 1, 2, 3, 4].map((i) => gearRating(i, 1))).toEqual([5, 5, 6, 6, 6]);
    expect(gearRating(0, 0)).toBe(0);
    expect(gearRating(4, 20)).toBeGreaterThan(gearRating(3, 20));
    // The starting kit carries none.
    expect(statPoints(weaponItem("staff"))).toBe(0);
  });

  it("lets a hero wear gear up to 2 tiers above their level, any tier at level 20, and only their class's weapons", () => {
    const staff = weaponItem("staff", "rare", 6);
    expect(staff.tier).toBe(6);
    expect(TIER_REACH).toBe(2);
    expect(equipProblem(staff, "devops_mage", 6)).toBeNull();
    expect(equipProblem(staff, "devops_mage", 4)).toBeNull();
    expect(equipProblem(staff, "devops_mage", 3)).toMatch(/Tier 6.*level 4/);
    expect(equipProblem(staff, "qa_paladin", 9)).toMatch(/Stormcall Mage/);
    // Tiers have no top, and a hero as high as heroes go wears any of them.
    const far = weaponItem("staff", "common", 60);
    expect(far.tier).toBe(60);
    expect(equipProblem(far, "devops_mage", 19)).toMatch(/Tier 60/);
    expect(equipProblem(far, "devops_mage", MAX_LEVEL)).toBeNull();
    expect([canWearTier(22, 20), canWearTier(21, 18), canWearTier(21, 19)]).toEqual([true, false, true]);
    expect(levelForTier(1)).toBe(1);
  });
});

describe("shop stock", () => {
  it("is the same for a seed and stocks one item per slot", () => {
    const a = shopStock("player-1|100", "refactor_rogue", 3);
    expect(shopStock("player-1|100", "refactor_rogue", 3)).toEqual(a);
    expect(shopStock("player-1|101", "refactor_rogue", 3)).not.toEqual(a);
    expect(a.map((e) => e.item.slot)).toEqual([...SLOTS]);
    expect(a.every((e) => e.price === itemPrice(e.item) && e.price > 0)).toBe(true);
    expect(WEAPONS[a[0].item.ref].classId).toBe("refactor_rogue");
  });
});

describe("what gear does", () => {
  it("adds up a loadout", () => {
    const loadout = loadoutOf([
      weaponItem("mace", "epic", 4, { str: 1 }),
      item({ slot: "body", statBonus: { vit: 2 } }),
      item({ slot: "helmet", statBonus: { vit: 1, str: 1 } }),
      item({ kind: "trinket", slot: "ring", statBonus: { dex: 2 } }),
    ]);
    expect(loadout).toEqual({ weapon: "mace", bonus: { str: 2, vit: 3, dex: 2 }, extras: {} });
    // Extras add up over what is worn, fractions and all.
    const worn = loadoutOf([item({ extras: { defence: 1, crit: 0.05 } }), item({ slot: "ring", extras: { defence: 2, crit: 0.1, to_hit: 1 } })]);
    expect(worn.extras).toEqual({ defence: 3, crit: 0.15, to_hit: 1 });
    expect(gearSheet("qa_paladin", [item({ extras: { saves: 1 } })]).extras).toEqual({ saves: 1 });
    expect(gearSheet("qa_paladin", [])).not.toHaveProperty("extras");
    expect(loadoutOf([]).weapon).toBeNull();
  });
});

describe("gearSheet", () => {
  /** A paladin's real gear: a greatsword, a breastplate, a cap and a ring. */
  const WORN: ItemDef[] = [
    item({ kind: "weapon", ref: "greatsword", name: "Breakwater Greatsword", slot: "main_hand", statBonus: { str: 2 }, icon: "greatsword" }),
    item({ kind: "armor", ref: "plate", name: "Breastplate", slot: "body", statBonus: { vit: 2 }, icon: "plate" }),
    item({ kind: "armor", ref: "cap", name: "Cap", slot: "helmet", statBonus: { wis: 1 }, icon: "cap" }),
    item({ kind: "trinket", ref: "band", name: "Band", slot: "ring", statBonus: { agi: 1, vit: 1 }, icon: "band" }),
  ];

  it("sums what is worn", () => {
    const sheet = gearSheet("qa_paladin", WORN);
    expect(sheet.weapon).toBe("greatsword");
    expect(sheet.bonus).toEqual({ str: 2, vit: 3, agi: 1, wis: 1 });
    expect(sheet).not.toHaveProperty("weaponPower");
    expect(sheet).not.toHaveProperty("armor");
    expect(sheet.outfit?.main_hand?.ref).toBe("greatsword");
  });

  it("counts hidden gear but does not draw it", () => {
    const sheet = gearSheet("qa_paladin", WORN.map((i) => (i.slot === "helmet" ? { ...i, hidden: true } : i)));
    expect(sheet.bonus).toEqual({ str: 2, vit: 3, agi: 1, wis: 1 });
    expect(sheet.outfit?.helmet).toBeUndefined();
    expect(sheet.outfit?.body?.ref).toBe("plate");
  });

  it("always draws what is held in the hands, even if marked hidden", () => {
    const sheet = gearSheet("qa_paladin", WORN.map((i) => (i.slot === "main_hand" ? { ...i, hidden: true } : i)));
    expect(sheet.outfit?.main_hand?.ref).toBe("greatsword");
  });

  it("is unarmed with nothing in hand, and can only punch", () => {
    const sheet = gearSheet("devops_mage", []);
    expect(sheet.weapon).toBe("");
    expect(abilitiesFor(sheet.weapon)).toEqual(["punch"]);
    expect(abilitiesFor("staff")).toContain("shock");
    expect(ABILITIES.punch.target).toBe("enemy");
    // No weapon gives a punch: it is what is left when the weapon is put down.
    for (const w of Object.values(WEAPONS)) expect(w.abilities).not.toContain("punch");
  });
});

describe("the Lighthouse Paladin's Lantern Helm", () => {
  const hat = (classId: string) => starterGarb(classId).find((i) => i.ref === GARB_HAT)!;

  it("is the Paladin's starter hat; every other class starts in its own hat, pictured in its look", () => {
    expect(hat("qa_paladin")).toMatchObject({ name: "Lantern Helm", icon: LANTERN_HELM_ICON, slot: "helmet" });
    expect(hat("refactor_rogue")).toMatchObject({ name: "Smuggler Rogue Hat", icon: "garb-hat:refactor_rogue" });
  });

  it("names each piece of a class's starting clothes for the class, and gives it the class's own picture", () => {
    const sage = starterGarb("staff_sage");
    expect(sage.map((i) => i.icon)).toEqual(["garb-hat:staff_sage", "garb-tunic:staff_sage", "garb-trousers:staff_sage", "garb-shoes:staff_sage"]);
    expect(sage.map((i) => parseGarbIcon(i.icon))).toEqual(["hat", "tunic", "trousers", "shoes"].map((piece) => ({ piece, classId: "staff_sage" })));
    expect(parseGarbIcon("knit-cap")).toBeNull();
    // With no class, the plain pictures.
    expect(starterGarb("nobody").map((i) => i.icon)).toEqual(["knit-cap", "naval-tunic", "armored-pants", "deck-boots"]);
  });

  it("is worn by whoever has it on; any starter hat on a Paladin is one; and a Paladin with no look chosen is drawn in it bare-headed", () => {
    const on = (icon: string, ref = GARB_HAT) => ({ helmet: { icon, ref, rarity: "common" as const } });
    expect(wearsLanternHelm("qa_paladin", on(LANTERN_HELM_ICON))).toBe(true);
    expect(wearsLanternHelm("refactor_rogue", on(LANTERN_HELM_ICON))).toBe(true);
    // Another class's starter hat, or an old one of their own saved before it was the helm, is the Paladin's own hat on them.
    expect(wearsLanternHelm("qa_paladin", on("knit-cap"))).toBe(true);
    expect(wearsLanternHelm("refactor_rogue", on("knit-cap"))).toBe(false);
    // Armor on the head is not.
    expect(wearsLanternHelm("qa_paladin", on("heavy-helm", "hardhat"))).toBe(false);
    expect(wearsLanternHelm("qa_paladin", undefined)).toBe(true);
    expect(wearsLanternHelm("qa_paladin", { appearance: {} as never })).toBe(false);
    expect(wearsLanternHelm("refactor_rogue", undefined)).toBe(false);
  });

  it("still lights the way worn hidden, though it is not drawn", () => {
    const hat = { ...starterGarb("qa_paladin").find((i) => i.ref === GARB_HAT)!, hidden: true };
    const sheet = gearSheet("qa_paladin", [hat]);
    expect(sheet.outfit?.helmet).toBeUndefined();
    expect(sheet.lantern).toBe(true);
    expect(gearSheet("qa_paladin", []).lantern).toBeUndefined();
    expect(gearSheet("refactor_rogue", [{ ...starterGarb("refactor_rogue").find((i) => i.ref === GARB_HAT)!, hidden: true }]).lantern).toBeUndefined();
  });
});

describe("gear with traits", () => {
  const rolls = (n: number, quality = 0.9) => {
    const rng = makeRng(99);
    return Array.from({ length: n }, () => rollItem(rng, "qa_paladin", quality, 6));
  };

  it("is never made below its base's rarity floor, and every base turns up", () => {
    const seen = new Set<string>();
    for (const it of rolls(20000)) {
      seen.add(it.ref);
      const base = GEAR_BASES.find((b) => b.ref === it.ref);
      if (base?.min) expect(rarityIndex(it.rarity)).toBeGreaterThanOrEqual(rarityIndex(base.min));
    }
    for (const b of GEAR_BASES) expect(seen.has(b.ref)).toBe(true);
  });

  it("only has traits its base can have, each within its strength", () => {
    const strengths: Record<string, Set<number>> = {};
    for (const it of rolls(20000)) {
      const base = GEAR_BASES.find((b) => b.ref === it.ref);
      for (const [t, n] of Object.entries(it.traits ?? {})) {
        expect(base?.traits?.some((o) => o.trait === t), `${it.ref} ${t}`).toBe(true);
        expect(n).toBeGreaterThanOrEqual(TRAITS[t as keyof typeof TRAITS].min);
        expect(n).toBeLessThanOrEqual(TRAITS[t as keyof typeof TRAITS].max);
        (strengths[t] ??= new Set()).add(n);
      }
    }
    // Phase Treads blink 5 to 7 hexes, as much as their rating buys; a trait with no number is 1.
    for (const n of strengths.blink) expect([5, 6, 7]).toContain(n);
    expect([...strengths.hover]).toEqual([1]);
  });

  it("made by ref is lifted to its floor and given every trait it can have, at its strongest", () => {
    const boots = itemOfRef(makeRng(1), "qa_paladin", "phase_treads", "common", 5)!;
    expect(boots).toMatchObject({ rarity: "legendary", traits: { blink: 7 } });
  });

  it("works hidden: a hero gets every trait they wear, at the strongest any piece has it", () => {
    const worn = [
      item({ ref: "springheels", slot: "boots", kind: "trinket", rarity: "epic", traits: { long_jump: 2 }, hidden: true }),
      item({ ref: "storm_crown", slot: "helmet", rarity: "legendary", traits: { clear_head: 1, long_jump: 1 } }),
      item({ ref: "miners_lamp", slot: "helmet", rarity: "rare", traits: { lamp: 1 } }),
    ];
    expect(traitsOf(worn)).toEqual({ long_jump: 2, clear_head: 1, lamp: 1 });
    expect(gearSheet("qa_paladin", worn.slice(2))).toMatchObject({ lantern: true, traits: { lamp: 1 } });
    expect(gearSheet("qa_paladin", [])).not.toHaveProperty("traits");
  });

  it("says what each does with its own number, and costs what it is worth", () => {
    const boots = item({ ref: "springheels", slot: "boots", kind: "trinket", rarity: "epic", traits: { long_jump: 2 } });
    expect(traitLines(boots)).toEqual([{ trait: "long_jump", name: "Spring heels", blurb: "Jump reaches 2 hexes farther and costs 1 AP less" }]);
    expect(traitLines(item({ ref: "boots" }))).toEqual([]);
    const plain = item({ ref: "clogs", slot: "boots", kind: "trinket", rarity: "epic" });
    const t = GEAR_TUNING.traits.long_jump;
    expect(itemPrice(boots)).toBe(Math.round(itemPrice(plain) + (t.cost + t.stepCost) * 10));
  });
});

describe("spending a gear rating", () => {
  const many = (profile: GearProfile, rating: number, n = 2000) => {
    const rng = makeRng(3);
    return Array.from({ length: n }, () => spendRating(rng, profile, { stats: rating, extras: rating }, "legendary"));
  };

  it("never spends on a stat or extra ranked none or left out, and spends on higher ranks more", () => {
    const made = many({ stats: { str: "extreme", dex: "very_low", vit: "none" }, extras: { defence: "medium" } }, 6);
    const sum = (f: (m: (typeof made)[number]) => number) => made.reduce((a, m) => a + f(m), 0);
    expect(sum((m) => m.statBonus.vit ?? 0)).toBe(0);
    expect(sum((m) => m.statBonus.int_stat ?? 0)).toBe(0);
    expect(sum((m) => m.extras.to_hit ?? 0)).toBe(0);
    const [str, dex, def] = [sum((m) => m.statBonus.str ?? 0), sum((m) => m.statBonus.dex ?? 0), sum((m) => m.extras.defence ?? 0)];
    expect(str).toBeGreaterThan(def);
    expect(def).toBeGreaterThan(dex);
    expect(dex).toBeGreaterThan(0);
  });

  it("buys a trait on its own chance, never one it cannot pay for, and grows it only up to its most", () => {
    const always = many({ stats: { str: "medium" }, traits: [{ trait: "thorns", chance: 1, grow: "extreme" }, { trait: "steady", chance: 0 }] }, 20, 200);
    for (const m of always) {
      expect(m.traits.thorns).toBeLessThanOrEqual(TRAITS.thorns.max);
      expect(m.traits.thorns).toBeGreaterThanOrEqual(TRAITS.thorns.min);
      expect(m.traits).not.toHaveProperty("steady");
    }
    const half = many({ traits: [{ trait: "hover", chance: 0.5 }] }, GEAR_TUNING.traits.hover.cost + 5);
    const got = half.filter((m) => m.traits.hover).length / half.length;
    expect(got).toBeGreaterThan(0.4);
    expect(got).toBeLessThan(0.6);
    // Too dear for what there is to spend: never.
    expect(many({ traits: [{ trait: "hover", chance: 1 }] }, GEAR_TUNING.traits.hover.cost - 0.5, 50).every((m) => !m.traits.hover)).toBe(true);
  });

  it("has no more kinds of extra and trait than its rarity allows", () => {
    const profile: GearProfile = {
      extras: { defence: "high", to_hit: "high", initiative: "high", healing: "high", max_hp: "high" },
      traits: [{ trait: "thorns", chance: 1 }, { trait: "steady", chance: 1 }, { trait: "fireproof", chance: 1 }, { trait: "swift", chance: 1 }],
    };
    const rng = makeRng(5);
    for (const rarity of ["common", "uncommon", "rare", "epic", "legendary"] as const) {
      const most = GEAR_TUNING.kinds[rarity];
      for (let i = 0; i < 50; i++) {
        const m = spendRating(rng, profile, { stats: 0, extras: 200 }, rarity);
        expect(Object.keys(m.extras).length).toBe(most.extras);
        expect(Object.keys(m.traits).length).toBe(Math.min(most.traits, 4));
      }
    }
  });

  it("never puts more on a piece than an extra's cap", () => {
    for (const m of many({ extras: { throw_range: "extreme", shove: "extreme" } }, 60, 100)) {
      expect(m.extras.throw_range).toBe(GEAR_TUNING.extras.throw_range.cap);
      expect(m.extras.shove).toBe(GEAR_TUNING.extras.shove.cap);
    }
  });

  it("holds what everything worn adds to an extra to its cap", () => {
    const worn = [{ extras: { throw_range: 2, shove: 2 } }, { extras: { throw_range: 2, shove: 1, defence: 2 } }, { extras: { defence: 3 } }];
    expect(sumExtras(...worn.map((w) => w.extras))).toEqual({ throw_range: 3, shove: 2, defence: 4 });
    expect(sumExtras({ to_hit: 3, saves: 3, save_dc: 3 }, { to_hit: 3, saves: 1, save_dc: 2 })).toEqual({ to_hit: 4, saves: 4, save_dc: 4 });
  });

  it("spends its extras budget on extras and traits, and what that cannot use on its stats", () => {
    // Nothing to spend it on: all of it goes to the stats.
    expect(spendRating(makeRng(1), { stats: { str: "medium" } }, { stats: 4, extras: 6 }, "rare").statBonus).toEqual({ str: 10 });
    // Its extras from that budget alone: never more than it pays for, its stats from the rest.
    for (let seed = 1; seed < 40; seed++) {
      const m = spendRating(makeRng(seed), { stats: { str: "medium" }, extras: { defence: "medium" } }, { stats: 4, extras: 7 }, "rare");
      expect(m.extras.defence).toBe(2);
      expect(m.statBonus.str).toBe(4 + 1);
    }
    expect(gearBudget(rarityIndex("legendary"), 5)).toEqual({ stats: gearRating(4, 5), extras: 5 * GEAR_TUNING.extraBudget });
  });

  it("spends nothing it does not have, and stops when nothing more can be paid for", () => {
    const m = spendRating(makeRng(1), { stats: { str: "low" } }, { stats: 3.5, extras: 0 }, "rare");
    expect(m.statBonus.str).toBe(Math.floor(3.5 / GEAR_TUNING.stats.str));
    expect(spendRating(makeRng(1), { stats: {} }, { stats: 10, extras: 10 }, "rare")).toEqual({ statBonus: {}, extras: {}, traits: {} });
  });
});

describe("which piece drops", () => {
  const share = (n: number, pick: () => string) => {
    const count: Record<string, number> = {};
    for (let i = 0; i < n; i++) {
      const k = pick();
      count[k] = (count[k] ?? 0) + 1;
    }
    return (k: string) => (count[k] ?? 0) / n;
  };

  it("is one that favours the hero's class GEAR_TUNING.favoured of the time, when some do and some don't", () => {
    const rng = makeRng(8);
    const pool = [{ id: "a", favours: ["qa_paladin"] }, { id: "b", favours: ["qa_paladin"] }, { id: "c" }, { id: "d", favours: ["devops_mage"] }];
    const of = share(20000, () => pickFavoured(rng, pool, "qa_paladin").id);
    expect(of("a") + of("b")).toBeCloseTo(GEAR_TUNING.favoured, 1);
    expect(of("a")).toBeCloseTo(of("b"), 1);
    // None favours the class: all alike.
    const none = share(20000, () => pickFavoured(rng, pool, "refactor_rogue").id);
    for (const k of ["a", "b", "c", "d"]) expect(none(k)).toBeCloseTo(0.25, 1);
  });

  it("gives a group its share first, evenly within it: the universal weapons are a fifth of the weapons found", () => {
    const gunShare = GEAR_TUNING.groups.universal;
    expect(gunShare).toBe(0.2);
    for (const id of SHIPS_GUNS) expect(weaponProfile(id).group).toBe("universal");
    expect(weaponProfile("staff").group).toBeUndefined();
    const rng = makeRng(4);
    const of = share(6000, () => (SHIPS_GUNS.includes(rollItem(rng, "devops_mage", 0.3, 3, "main_hand").ref) ? "gun" : "own"));
    expect(of("gun")).toBeCloseTo(gunShare, 1);
    expect(weaponProfile("staff").favours).toEqual(["devops_mage"]);
    expect(weaponProfile("pistol").favours).toBeUndefined();
  });
});

describe("old gear made again from its profile", () => {
  const old = (over: Partial<ItemDef> = {}): ItemDef => item({ ref: "barnacle_mail", slot: "body", kind: "armor", rarity: "epic", tier: 8, statBonus: { str: 9 }, ...over });

  it("keeps what it is and the traits it had, and spends the rest of its rating afresh", () => {
    const was = old({ traits: { thorns: 3 }, name: "Masterwork Barnacle Mail" });
    const now = rerollItem(was, 41);
    expect(now).toMatchObject({ ref: was.ref, rarity: was.rarity, tier: was.tier, name: was.name, slot: was.slot });
    expect(now.traits?.thorns).toBeGreaterThanOrEqual(3);
    const b = gearBudget(rarityIndex("epic"), 8);
    expect(ratingSpent(now)).toBeLessThanOrEqual(b.stats + b.extras + 1e-9);
    expect(now.statBonus).not.toEqual(was.statBonus);
    // The same piece always comes out the same.
    expect(rerollItem(was, 41)).toEqual(now);
  });

  it("puts the smithy's steps back on its best stat", () => {
    const now = rerollItem(old({ upgrades: 2 }), 7);
    const plain = rerollItem(old(), 7);
    const total = (i: ItemDef) => Object.values(i.statBonus).reduce((a, v) => a + (v ?? 0), 0);
    expect(total(now)).toBe(total(plain) + 2);
    expect(now.upgrades).toBe(2);
  });

  it("leaves a piece made with nothing (the starting kit) and one with no profile as they are", () => {
    expect(rerollItem(weaponItem("staff"), 1)).toEqual(weaponItem("staff"));
    const garb = starterGarb("qa_paladin")[0];
    expect(rerollItem(garb, 1)).toEqual(garb);
  });
});

describe("which rarities can have a trait", () => {
  it("never a common piece, and each trait and step from its own floor", () => {
    expect(traitCeiling("thorns", "common")).toBe(0);
    expect(traitCeiling("swift", "uncommon")).toBe(1);
    expect(traitCeiling("swift", "rare")).toBe(2);
    expect(traitCeiling("swift", "epic")).toBe(3);
    expect(traitCeiling("ghostly", "rare")).toBe(0);
    expect(traitCeiling("ghostly", "epic")).toBe(1);
    expect(traitCeiling("ghostly", "legendary")).toBe(2);
    // A step a trait doesn't name needs what the one before did.
    expect(traitFloor("long_jump", 3)).toBe("uncommon");
    for (const k of Object.keys(TRAITS) as (keyof typeof TRAITS)[]) expect(traitFloor(k, TRAITS[k].min)).not.toBe("common");
  });

  it("is never bought or grown past what the piece's rarity allows", () => {
    const profile: GearProfile = { traits: [{ trait: "swift", chance: 1, grow: "extreme" }, { trait: "ghostly", chance: 1, grow: "extreme" }] };
    const rng = makeRng(2);
    for (let i = 0; i < 200; i++) {
      expect(spendRating(rng, profile, { stats: 0, extras: 200 }, "common").traits).toEqual({});
      const rare = spendRating(rng, profile, { stats: 0, extras: 200 }, "rare").traits;
      expect(rare.swift).toBeLessThanOrEqual(2);
      expect(rare).not.toHaveProperty("ghostly");
      expect(spendRating(rng, profile, { stats: 0, extras: 200 }, "legendary").traits).toEqual({ swift: 3, ghostly: 2 });
    }
    expect(spendRating(rng, profile, { stats: 0, extras: 0 }, "rare", { allTraits: true }).traits).toEqual({ swift: 2 });
  });

  it("keeps what an old piece has, extras too, even past its rarity", () => {
    const m = spendRating(makeRng(1), { stats: { str: "medium" } }, { stats: 5, extras: 5 }, "common", { kept: { traits: { thorns: 2 }, extras: { initiative: 2 } } });
    expect(m.traits).toEqual({ thorns: 2 });
    expect(m.extras).toEqual({ initiative: 2 });
    // They cost 13, more than its budgets of 5 and 5: nothing else is bought.
    expect(m.statBonus).toEqual({});
  });
});
