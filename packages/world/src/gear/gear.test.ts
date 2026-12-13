import { describe, expect, it } from "vitest";
import { statSpread, statSpreadOfRef, slotOfRef, passiveOf, profileOfRef } from "./refs";
import { GARB_HAT, LANTERN_HELM_ICON, parseGarbIcon, STARTER_TIER, wearsLanternHelm } from "./garb";
import { GEAR_BASES } from "./bases";
import { SHIELD_CUT } from "./passives";
import { SHIPS_GUNS, WEAPON_GEAR, weaponProfile } from "./weapons";
import { handsClash, traitLines, traitsOf, typeBonusOf, typeBonusSummary } from "./wear";
import { itemOfRef, starterGarb, starterWeapon } from "./make";
import { rarityIndex, groupRarities } from "./rarity";
import { heldCut } from "../zone/engine";
import { abilityChecks } from "../zone/combat";
import { tacticOf } from "../zone/kit";
import { RENAMED_IDS } from "../oldids";
import { canReroll, fillBare, isBare, rerollItem } from "./reroll";
import { GEAR_SHAPES, expectedSplit, fitsBuild, profileStats, type GearProfile } from "./profile";
import { GEAR_TRAITS, TRAITS, comesAt, traitName, traitRarities, traitStrength, traitsFrom, type GearTrait } from "./traits";
import { GEAR_TUNING, gearRating } from "./tuning";
import { pickFavoured, profileRating, ratingSpent, rollTrait, spendRating } from "./roll";
import { sumExtras, typeBonusAt } from "./extras";
import { gearSheet } from "../hero";
import {
  ABILITIES,
  HERO_CLASSES,
  heroClass,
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
  salesmanStock,
  type SalesmanVisit,
  weaponItem,
  statPoints,
  TIER_REACH,
  MAX_LEVEL,
  canWearTier,
  levelForTier,
  type ItemDef,
} from "../index";

const item = (over: Partial<ItemDef>): ItemDef => ({ kind: "armor", ref: "x", name: "x", rarity: "common", slot: "body", statBonus: {}, tier: 1, icon: "chest-armor", ...over });

describe("item generation", () => {
  it("always produces a well-formed item the class can use", () => {
    const rng = makeRng(11);
    const seen = { slots: new Set<string>(), rarities: new Set<string>() };
    for (let i = 0; i < 600; i++) {
      const classId = ["paladin", "mage", "rogue"][i % 3];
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
      // Its gear rating spent on its stats, whatever its kind: all of it a stat point can be bought with, and no more.
      // A two-handed weapon spends twice a one-handed piece's (GearProfile.ratingScale).
      const rating = gearRating(rarityIndex(item.rarity), level) * (profileOfRef(item.ref)?.ratingScale ?? 1);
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
        const item = rollItem(rng, "paladin", 0.5, 5, "body");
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
    expect(equipProblem(staff, "mage", 6)).toBeNull();
    expect(equipProblem(staff, "mage", 4)).toBeNull();
    expect(equipProblem(staff, "mage", 3)).toMatch(/Tier 6.*level 4/);
    expect(equipProblem(staff, "paladin", 9)).toMatch(/Stormcall Mage/);
    // Tiers have no top, and a hero as high as heroes go wears any of them.
    const far = weaponItem("staff", "common", 60);
    expect(far.tier).toBe(60);
    expect(equipProblem(far, "mage", 19)).toMatch(/Tier 60/);
    expect(equipProblem(far, "mage", MAX_LEVEL)).toBeNull();
    expect([canWearTier(22, 20), canWearTier(21, 18), canWearTier(21, 19)]).toEqual([true, false, true]);
    expect(levelForTier(1)).toBe(1);
  });
});

describe("shop stock", () => {
  it("is the same for a seed and stocks one item per slot", () => {
    const a = shopStock("player-1|100", "rogue", 3);
    expect(shopStock("player-1|100", "rogue", 3)).toEqual(a);
    expect(shopStock("player-1|101", "rogue", 3)).not.toEqual(a);
    expect(a.map((e) => e.item.slot)).toEqual([...SLOTS]);
    expect(a.every((e) => e.price === itemPrice(e.item) && e.price > 0)).toBe(true);
    expect(WEAPONS[a[0].item.ref].classId).toBe("rogue");
  });
  it("never holds a legendary piece, in the market stall or with the curio dealer", () => {
    const rarities = new Set<string>();
    for (let day = 0; day < 400; day++) {
      for (const e of shopStock(`p|${day}`, "paladin", 5)) rarities.add(e.item.rarity);
      for (const e of salesmanStock(`crew|${day}`, { salesmanId: "curio", visit: day } as SalesmanVisit, "p", "paladin", 5)) if (e.goods.kind === "item") rarities.add(e.goods.item.rarity);
    }
    expect(rarities.has("legendary")).toBe(false);
    expect(rarities.has("epic")).toBe(true);
  });

  it("a cap on a roll lowers its rarity, and leaves a roll under it as it was", () => {
    for (let seed = 1; seed < 300; seed++) {
      const [free, capped] = [makeRng(seed), makeRng(seed)];
      const a = rollItem(free, "paladin", 1, 3);
      const b = rollItem(capped, "paladin", 1, 3, undefined, { maxRarity: "rare" });
      expect(["common", "uncommon", "rare"]).toContain(b.rarity);
      if (a.rarity !== "epic" && a.rarity !== "legendary") expect(b).toEqual(a);
    }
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
    expect(loadout).toEqual({ weapon: "mace", bonus: { str: 2, vit: 3, dex: 2 }, extras: { to_hit: 3 }, passives: [] });
    // A type bonus comes from the piece's kind and rarity: a rare Lookout's Cap adds 2 Initiative.
    const cap = item({ ref: "lookout_cap", slot: "helmet", rarity: "rare" });
    expect(loadoutOf([cap]).extras).toEqual({ saves: 1, initiative: 2 });
    expect(gearSheet("paladin", [cap]).extras).toEqual({ saves: 1, initiative: 2 });
    expect(gearSheet("paladin", [])).not.toHaveProperty("extras");
    expect(loadoutOf([]).weapon).toBeNull();
  });
});

describe("gearSheet", () => {
  /** A paladin's real gear: a greatsword, a breastplate, a cap and a ring. */
  const WORN: ItemDef[] = [
    item({ kind: "weapon", ref: "cutlass", name: "Breakwater Greatsword", slot: "main_hand", statBonus: { str: 2 }, icon: "cutlass" }),
    item({ kind: "armor", ref: "plate", name: "Breastplate", slot: "body", statBonus: { vit: 2 }, icon: "plate" }),
    item({ kind: "armor", ref: "cap", name: "Cap", slot: "helmet", statBonus: { wis: 1 }, icon: "cap" }),
    item({ kind: "trinket", ref: "band", name: "Band", slot: "ring", statBonus: { agi: 1, vit: 1 }, icon: "band" }),
  ];

  it("sums what is worn", () => {
    const sheet = gearSheet("paladin", WORN);
    expect(sheet.weapon).toBe("cutlass");
    expect(sheet.bonus).toEqual({ str: 2, vit: 3, agi: 1, wis: 1 });
    expect(sheet).not.toHaveProperty("weaponPower");
    expect(sheet).not.toHaveProperty("armor");
    expect(sheet.outfit?.main_hand?.ref).toBe("cutlass");
  });

  it("counts hidden gear but does not draw it", () => {
    const sheet = gearSheet("paladin", WORN.map((i) => (i.slot === "helmet" ? { ...i, hidden: true } : i)));
    expect(sheet.bonus).toEqual({ str: 2, vit: 3, agi: 1, wis: 1 });
    expect(sheet.outfit?.helmet).toBeUndefined();
    expect(sheet.outfit?.body?.ref).toBe("plate");
  });

  it("always draws what is held in the hands, even if marked hidden", () => {
    const sheet = gearSheet("paladin", WORN.map((i) => (i.slot === "main_hand" ? { ...i, hidden: true } : i)));
    expect(sheet.outfit?.main_hand?.ref).toBe("cutlass");
  });

  it("is unarmed with nothing in hand, and can only punch", () => {
    const sheet = gearSheet("mage", []);
    expect(sheet.weapon).toBe("");
    expect(abilitiesFor(sheet.weapon)).toEqual(["punch"]);
    expect(abilitiesFor("staff")).toContain("shock");
    expect(ABILITIES.punch.target).toBe("enemy");
    // No weapon gives a punch: it is what is left when the weapon is put down.
    for (const w of Object.values(WEAPONS)) expect(w.abilities).not.toContain("punch");
  });
});

describe("the Lighthouse Paladin's Lantern Helm", () => {
  const hat = (classId: string) => starterGarb(classId, makeRng(1)).find((i) => i.ref === GARB_HAT)!;

  it("is the Paladin's starter hat; every other class starts in its own hat, pictured in its look", () => {
    expect(hat("paladin")).toMatchObject({ name: "Lantern Helm", icon: LANTERN_HELM_ICON, slot: "helmet" });
    expect(hat("rogue")).toMatchObject({ name: "Smuggler Rogue Hat", icon: "garb-hat:rogue" });
  });

  it("names each piece of a class's starting clothes for the class, and gives it the class's own picture", () => {
    const sage = starterGarb("sage", makeRng(1));
    expect(sage.map((i) => i.icon)).toEqual(["garb-hat:sage", "garb-tunic:sage", "garb-trousers:sage", "garb-shoes:sage"]);
    expect(sage.map((i) => parseGarbIcon(i.icon))).toEqual(["hat", "tunic", "trousers", "shoes"].map((piece) => ({ piece, classId: "sage" })));
    expect(parseGarbIcon("knit-cap")).toBeNull();
    // With no class, the plain pictures.
    expect(starterGarb("nobody", makeRng(1)).map((i) => i.icon)).toEqual(["knit-cap", "naval-tunic", "armored-pants", "deck-boots"]);
  });

  it("is worn by whoever has it on; any starter hat on a Paladin is one; and a Paladin with no look chosen is drawn in it bare-headed", () => {
    const on = (icon: string, ref = GARB_HAT) => ({ helmet: { icon, ref, rarity: "common" as const } });
    expect(wearsLanternHelm("paladin", on(LANTERN_HELM_ICON))).toBe(true);
    expect(wearsLanternHelm("rogue", on(LANTERN_HELM_ICON))).toBe(true);
    // Another class's starter hat, or an old one of their own saved before it was the helm, is the Paladin's own hat on them.
    expect(wearsLanternHelm("paladin", on("knit-cap"))).toBe(true);
    expect(wearsLanternHelm("rogue", on("knit-cap"))).toBe(false);
    // Armor on the head is not.
    expect(wearsLanternHelm("paladin", on("heavy-helm", "diving_helm"))).toBe(false);
    expect(wearsLanternHelm("paladin", undefined)).toBe(true);
    expect(wearsLanternHelm("paladin", { appearance: {} as never })).toBe(false);
    expect(wearsLanternHelm("rogue", undefined)).toBe(false);
  });

  it("still lights the way worn hidden, though it is not drawn", () => {
    const hat = { ...starterGarb("paladin", makeRng(1)).find((i) => i.ref === GARB_HAT)!, hidden: true };
    const sheet = gearSheet("paladin", [hat]);
    expect(sheet.outfit?.helmet).toBeUndefined();
    expect(sheet.lantern).toBe(true);
    expect(gearSheet("paladin", []).lantern).toBeUndefined();
    expect(gearSheet("rogue", [{ ...starterGarb("rogue", makeRng(1)).find((i) => i.ref === GARB_HAT)!, hidden: true }]).lantern).toBeUndefined();
  });
});

describe("gear with traits", () => {
  const rolls = (n: number, quality = 0.9) => {
    const rng = makeRng(99);
    return Array.from({ length: n }, () => rollItem(rng, "paladin", quality, 6));
  };

  it("is never made below its base's rarity floor, and every base turns up", () => {
    const seen = new Set<string>();
    for (const it of rolls(40000)) {
      seen.add(it.ref);
      const base = GEAR_BASES.find((b) => b.ref === it.ref);
      if (base?.min) expect(rarityIndex(it.rarity)).toBeGreaterThanOrEqual(rarityIndex(base.min));
    }
    for (const b of GEAR_BASES) expect(seen.has(b.ref), b.ref).toBe(true);
  });

  it("has one trait at most, its base's own or from its weapon's or base's pool for its rarity, at the strength the rarity gives it", () => {
    for (const it of rolls(20000)) {
      const base = profileOfRef(it.ref);
      const traits = Object.entries(it.traits ?? {}) as [GearTrait, number][];
      expect(traits.length).toBeLessThanOrEqual(1);
      if (it.rarity === "common") expect(traits).toEqual([]);
      for (const [t, n] of traits) {
        if (base?.trait) expect(t, it.ref).toBe(base.trait);
        else expect(base?.traits?.[it.rarity as Exclude<typeof it.rarity, "common">], `${it.ref} ${t}`).toContain(t);
        expect(n).toBe(traitStrength(t, it.rarity));
      }
      // A base with a trait of its own, or a pool for its rarity, always has one.
      const pool = it.rarity === "common" ? undefined : base?.traits?.[it.rarity];
      if (it.rarity !== "common" && (base?.trait || (pool && pool.length > 0))) expect(traits.length).toBe(1);
    }
  });

  it("gives every weapon and base a trait it can have at every rarity above common", () => {
    const refs = [...Object.keys(WEAPON_GEAR), ...GEAR_BASES.map((b) => b.ref)];
    for (const ref of refs) {
      const p = profileOfRef(ref)!;
      // An off-hand piece has no traits at all (8d12a08f): its passive is what it adds.
      if (p.trait || slotOfRef(ref) === "off_hand") continue;
      for (const r of ["uncommon", "rare", "epic", "legendary"] as const) expect((p.traits?.[r] ?? []).filter((t) => comesAt(t, r)).length, `${ref} ${r}`).toBeGreaterThan(0);
    }
  });

  it("made by ref is lifted to its floor, with a trait from its pool", () => {
    const boots = itemOfRef(makeRng(1), "paladin", "phase_treads", "common", 5)!;
    expect(boots).toMatchObject({ rarity: "legendary", traits: { blink: 5 } });
  });

  it("works hidden: a hero gets every trait they wear, at the strongest any piece has it", () => {
    const worn = [
      item({ ref: "springheels", slot: "boots", kind: "trinket", rarity: "epic", traits: { spring_heels: 2 }, hidden: true }),
      item({ ref: "storm_crown", slot: "helmet", rarity: "legendary", traits: { clear_head: 1, spring_heels: 1 } }),
      item({ ref: "miners_lamp", slot: "helmet", rarity: "rare", traits: { lamp: 1 } }),
    ];
    expect(traitsOf(worn)).toEqual({ spring_heels: 2, clear_head: 1, lamp: 1 });
    expect(gearSheet("paladin", worn.slice(2))).toMatchObject({ lantern: true, traits: { lamp: 1 } });
    expect(gearSheet("paladin", [])).not.toHaveProperty("traits");
  });

  it("says what each does with its own number", () => {
    const boots = item({ ref: "springheels", slot: "boots", kind: "trinket", rarity: "epic", traits: { spring_heels: 2 } });
    expect(traitLines(boots)).toEqual([{ trait: "spring_heels", name: "Spring heels II", blurb: "Jump reaches 2 hexes farther and costs 1 AP less" }]);
    expect(traitLines(item({ ref: "boots" }))).toEqual([]);
  });
});

describe("spending a gear rating", () => {
  const many = (profile: GearProfile, rating: number, n = 2000) => {
    const rng = makeRng(3);
    return Array.from({ length: n }, () => spendRating(rng, profile, rating, "legendary"));
  };

  it("never spends on a stat ranked none or left out, and spends on higher ranks more", () => {
    const made = many({ stats: { str: "extreme", dex: "very_low", vit: "none" } }, 6);
    const sum = (f: (m: (typeof made)[number]) => number) => made.reduce((a, m) => a + f(m), 0);
    expect(sum((m) => m.statBonus.vit ?? 0)).toBe(0);
    expect(sum((m) => m.statBonus.int ?? 0)).toBe(0);
    const [str, dex] = [sum((m) => m.statBonus.str ?? 0), sum((m) => m.statBonus.dex ?? 0)];
    expect(str).toBeGreaterThan(dex);
    expect(dex).toBeGreaterThan(0);
  });

  it("spends all its rating on its stats, and nothing on anything else", () => {
    for (const m of many({ stats: { str: "medium", wis: "high" }, traits: traitsFrom("uncommon", ["thorns"]) }, 7, 50)) {
      expect(ratingSpent(m)).toBe(7);
      expect(m.traits).toEqual({ thorns: traitStrength("thorns", "legendary") });
    }
    expect(spendRating(makeRng(1), { stats: {} }, 10, "rare")).toEqual({ statBonus: {}, traits: {} });
  });

  it("adds up what everything worn adds to a number, with no cap, fractions and all", () => {
    const worn = [{ throw_range: 2, shove: 2 }, { throw_range: 2, shove: 1, defence: 2 }, { defence: 3, crit: 0.05 }, { crit: 0.1 }];
    expect(sumExtras(...worn)).toEqual({ throw_range: 4, shove: 3, defence: 5, crit: 0.15 });
    expect(sumExtras({ to_hit: 3, saves: 3, save_dc: 3 }, { to_hit: 3, saves: 1, save_dc: 2 })).toEqual({ to_hit: 6, saves: 4, save_dc: 5 });
  });
});

describe("a piece's trait", () => {
  const profile: GearProfile = { traits: { uncommon: ["thorns"], epic: ["thorns", "spring_heels", "swift"] } };

  it("is none on a common piece, or at a rarity with no pool", () => {
    const rng = makeRng(2);
    expect(rollTrait(rng, profile, "common")).toEqual({});
    expect(rollTrait(rng, profile, "rare")).toEqual({});
    expect(rollTrait(rng, profile, "legendary")).toEqual({});
  });

  it("is one from the pool for its rarity, drawn evenly", () => {
    const rng = makeRng(9);
    const count: Record<string, number> = {};
    for (let i = 0; i < 3000; i++) {
      const got = Object.keys(rollTrait(rng, profile, "epic"));
      expect(got.length).toBe(1);
      count[got[0]] = (count[got[0]] ?? 0) + 1;
    }
    for (const t of ["thorns", "spring_heels", "swift"]) expect(count[t] / 3000).toBeCloseTo(1 / 3, 1);
  });

  it("comes at the strength its rarity gives it", () => {
    expect(traitStrength("swift", "rare")).toBe(1);
    expect(traitStrength("swift", "epic")).toBe(2);
    expect(traitStrength("swift", "legendary")).toBe(3);
    expect(traitStrength("ghostly", "epic")).toBe(1);
    expect(traitStrength("ghostly", "legendary")).toBe(2);
    expect(traitStrength("blink", "legendary")).toBe(TRAITS.blink.min);
  });

  it("is the one kept, when a piece keeps one", () => {
    const withRare: GearProfile = { traits: { rare: ["lamp", "steady"] } };
    expect(rollTrait(makeRng(1), withRare, "rare", "lamp")).toEqual({ lamp: 1 });
    // A piece with no pool at its rarity loses it, as an off-hand piece's does.
    expect(rollTrait(makeRng(1), profile, "rare", "lamp")).toEqual({});
  });

  it("is always the base's own trait, when it has one, even over a kept or pooled one", () => {
    const own: GearProfile = { trait: "steady", traits: { rare: ["swift"] } };
    const rng = makeRng(4);
    for (let i = 0; i < 50; i++) expect(rollTrait(rng, own, "rare")).toEqual({ steady: 1 });
    expect(rollTrait(rng, own, "rare", "lamp")).toEqual({ steady: 1 });
    expect(rollTrait(rng, own, "common")).toEqual({});
  });

  it("is as rare as the base named for it: from the base's floor, and the base only where the trait comes", () => {
    for (const b of GEAR_BASES.filter((b) => b.trait)) {
      expect(TRAITS[b.trait!].from ?? "uncommon", b.ref).toBe(b.min);
      for (const r of ["uncommon", "rare", "epic", "legendary"] as const) {
        const made = itemOfRef(makeRng(1), "paladin", b.ref, r, 1)!;
        expect(comesAt(b.trait!, made.rarity), `${b.ref} asked ${r}, made ${made.rarity}`).toBe(true);
      }
    }
  });

  it("has each strength at one rarity only", () => {
    for (const t of GEAR_TRAITS) {
      const at = (["uncommon", "rare", "epic", "legendary"] as const).filter((r) => comesAt(t, r)).map((r) => traitStrength(t, r));
      expect(new Set(at).size, `${t}: ${at.join(", ")}`).toBe(at.length);
    }
  });
});

describe("a type bonus", () => {
  it("is one number at every rarity, or one for each", () => {
    expect(typeBonusAt({ defence: 2 }, "common")).toEqual({ defence: 2 });
    expect(typeBonusAt({ defence: 2, to_hit: [0, 0, 1, 1, 2] }, "uncommon")).toEqual({ defence: 2 });
    expect(typeBonusAt({ defence: 2, to_hit: [0, 0, 1, 1, 2] }, "legendary")).toEqual({ defence: 2, to_hit: 2 });
    expect(typeBonusAt(undefined, "epic")).toEqual({});
  });

  it("is read from a piece's kind, never kept on it", () => {
    expect(typeBonusOf({ ref: "lookout_cap", rarity: "uncommon" })).toEqual({ saves: 1, initiative: 1 });
    expect(typeBonusOf({ ref: "ring", rarity: "legendary" })).toEqual({ saves: 1 });
    expect(typeBonusSummary({ ref: "lookout_cap", rarity: "rare" })).toBe("+1 to saves, +2 Initiative");
  });

  it("is to hit on every weapon, or the save DC on one whose basic attack is saved against, +1 a rarity from uncommon", () => {
    for (const id of Object.keys(WEAPONS)) {
      // Its basic attack: the ability on it with no cooldown, or its first (the Squeeze Box has none: Bellows Blast).
      const basic = WEAPONS[id].abilities.find((a) => !tacticOf(a).cooldown) ?? WEAPONS[id].abilities[0];
      const kind = abilityChecks(basic).toHit ? "to_hit" : "save_dc";
      expect(typeBonusOf({ ref: id, rarity: "common" }), id).toEqual({});
      for (const [i, rarity] of (["uncommon", "rare", "epic", "legendary"] as const).entries()) expect(typeBonusOf({ ref: id, rarity }), `${id} ${rarity}`).toEqual({ [kind]: i + 1 });
    }
  });

  it("is +2 Defence on body armor and +1 Defence and +1 to saves on body clothing, a point more Defence from epic up", () => {
    for (const ref of ["hauberk", "diving_plate", "gambeson", "barnacle_mail"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ defence: 2 });
      expect(typeBonusOf({ ref, rarity: "epic" }), ref).toEqual({ defence: 3 });
    }
    for (const ref of ["greatcoat", "jersey", "jerkin", "stoker_apron", "ghostsail"]) {
      expect(typeBonusOf({ ref, rarity: "common" }), ref).toEqual({ defence: 1, saves: 1 });
      expect(typeBonusOf({ ref, rarity: "legendary" }), ref).toEqual({ defence: 2, saves: 1 });
    }
  });

  it("a piece favours the classes whose build its shape fits, unless it names its own", () => {
    for (const ref of ["hauberk", "diving_plate", "barnacle_mail"]) expect([...(profileOfRef(ref)?.favours ?? [])].sort(), ref).toEqual(["paladin", "warden"]);
    expect([...(profileOfRef("gambeson")?.favours ?? [])].sort()).toEqual(["druid", "paladin"]);
    expect([...(profileOfRef("greatcoat")?.favours ?? [])].sort()).toEqual(["bard", "mage", "sage", "warlock"]);
    expect(profileOfRef("jerkin")?.favours).toEqual(["rogue"]);
  });

  it("is a helmet's, a hat's or a crown's on the head", () => {
    for (const ref of ["diving_helm", "miners_lamp"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ defence: 1 });
      expect(typeBonusOf({ ref, rarity: "epic" }), ref).toEqual({ defence: 1, saves: 1 });
      expect([...(profileOfRef(ref)?.favours ?? [])].sort(), ref).toEqual(["paladin", "warden"]);
    }
    for (const ref of ["hood", "visor", "tricorn", "sun_hat", "bandana"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ saves: 1 });
      expect(typeBonusOf({ ref, rarity: "legendary" }), ref).toEqual({ saves: 2 });
    }
    expect(profileOfRef("sun_hat")?.favours).toEqual(["druid"]);
    expect(profileOfRef("lookout_cap")?.favours).toEqual(["rogue"]);
    expect(typeBonusOf({ ref: "lookout_cap", rarity: "epic" })).toEqual({ saves: 2, initiative: 3 });
    expect(typeBonusOf({ ref: "lookout_cap", rarity: "legendary" })).toEqual({ saves: 2, initiative: 4 });
    expect(typeBonusOf({ ref: "storm_crown", rarity: "legendary" })).toEqual({ saves: 2 });
    expect(profileOfRef("storm_crown")?.favours?.length).toBe(8);
  });

  it("is greaves' or pants' on the legs", () => {
    for (const ref of ["greaves", "sea_legs"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ defence: 1 });
      expect(typeBonusOf({ ref, rarity: "epic" }), ref).toEqual({ defence: 2 });
    }
    expect([...(profileOfRef("greaves")?.favours ?? [])].sort()).toEqual(["paladin", "warden"]);
    expect([...(profileOfRef("sea_legs")?.favours ?? [])].sort()).toEqual(["druid", "paladin"]);
    for (const ref of ["trousers", "diving_legs", "breeches", "chaps", "kilt", "pathfinders", "windrunners"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ saves: 1, initiative: 1 });
      expect(typeBonusOf({ ref, rarity: "legendary" }), ref).toEqual({ saves: 1, initiative: 2 });
    }
    expect([...(profileOfRef("kilt")?.favours ?? [])].sort()).toEqual(["bard", "rogue"]);
  });

  it("is heavy boots' or shoes' on the feet", () => {
    for (const ref of ["boots", "lead_boots", "cleats"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ saves: 1, initiative: 1 });
      expect(typeBonusOf({ ref, rarity: "epic" }), ref).toEqual({ saves: 1, initiative: 2 });
    }
    for (const ref of ["treads", "clogs", "sandals", "buckled_shoes", "springheels", "couriers", "sneaks", "cloudsteps", "phase_treads"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({ initiative: 2 });
      expect(typeBonusOf({ ref, rarity: "legendary" }), ref).toEqual({ initiative: 3 });
    }
    expect(profileOfRef("sneaks")?.favours).toEqual(["rogue"]);
    expect(profileOfRef("cloudsteps")?.favours?.length).toBe(8);
  });

  it("is a trinket's on a ring or an amulet: nothing below epic", () => {
    for (const ref of ["ring", "bands", "lanyard", "lighthouse_key", "badge"]) {
      expect(typeBonusOf({ ref, rarity: "rare" }), ref).toEqual({});
      expect(typeBonusOf({ ref, rarity: "epic" }), ref).toEqual({ saves: 1 });
    }
    expect([...(profileOfRef("ring")?.favours ?? [])].sort()).toEqual(["druid", "paladin", "sage"]);
    expect([...(profileOfRef("badge")?.favours ?? [])].sort()).toEqual(["paladin", "warden"]);
  });

  it("is +2 Defence on a shield, whatever its rarity", () => {
    for (const ref of ["buckler", "seawall_shield"]) for (const rarity of RARITIES) expect(typeBonusOf({ ref, rarity })).toEqual({ defence: 2 });
  });
});

describe("shapes", () => {
  const droppable = (b: (typeof GEAR_BASES)[number]) => rarityIndex(b.min ?? "common") <= rarityIndex("uncommon");
  const oneHanded = (classId: string) => heroClass(classId)!.weapons.some((w) => !WEAPON_GEAR[w]?.twoHanded);

  it("gives every class at least three pieces in every slot that fit its build and drop from uncommon down", () => {
    for (const cls of HERO_CLASSES) {
      for (const slot of SLOTS.filter((s) => s !== "main_hand")) {
        // A class whose weapons are all held in both hands never holds an off-hand piece.
        if (slot === "off_hand" && !oneHanded(cls.id)) continue;
        const fit = GEAR_BASES.filter((b) => slotOfRef(b.ref) === slot && droppable(b) && fitsBuild(profileStats(b), cls.id));
        expect(fit.length, `${cls.id} ${slot}: ${fit.map((b) => b.ref).join(", ")}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("makes a shaped piece with its shape's stats, and favours whoever it fits", () => {
    for (const b of GEAR_BASES.filter((b) => b.shape)) {
      expect(b.stats, b.ref).toEqual(GEAR_SHAPES[b.shape!]);
      expect(b.favours?.length, b.ref).toBeGreaterThan(0);
    }
  });

  it("splits a led shape about 62 / 31 / 8 and an even one 44 / 44 / 11", () => {
    const pct = (split: Record<string, number | undefined>) => Object.values(split).map((n) => Math.round(n! * 100)).sort((a, b) => b - a);
    expect(pct(expectedSplit(GEAR_SHAPES.int_dex))).toEqual([62, 31, 8]);
    expect(pct(expectedSplit(GEAR_SHAPES.str_vit_even))).toEqual([44, 44, 11]);
  });
});

describe("a profile's stat spread", () => {
  it("lists what it can roll in stat order, the shares adding to 1", () => {
    const spread = statSpread({ ...profileOfRef("hauberk")!, shape: undefined, stats: { vit: "high", str: "medium", wis: "none" } });
    expect(spread.map((s) => s.stat)).toEqual(["str", "vit"]);
    expect(spread.map((s) => s.share)).toEqual([8 / 24, 16 / 24]);
  });

  it("is the share the ranks give, of a piece made from a ref", () => {
    const spread = statSpreadOfRef("hauberk");
    expect(spread.reduce((n, s) => n + s.share, 0)).toBeCloseTo(1);
    expect(statSpreadOfRef("no_such_ref")).toEqual([]);
  });
});

describe("what is held in the hands", () => {
  it("a shield in the off hand takes a share off every hit, and nothing else does", () => {
    const shield = item({ ref: "buckler", slot: "off_hand", rarity: "rare" });
    expect(passiveOf(shield)).toBe("shield");
    expect(passiveOf(item({ ref: "hood", slot: "helmet" }))).toBeUndefined();
    expect(gearSheet("paladin", [shield]).passives).toEqual(["shield"]);
    expect(gearSheet("paladin", [])).not.toHaveProperty("passives");
    for (const b of GEAR_BASES.filter((b) => profileOfRef(b.ref) && ["buckler", "seawall_shield"].includes(b.ref))) expect(b.offhandPassive).toBe("shield");
    expect(heldCut({ passives: ["shield"] }, 20)).toBe(Math.round((20 * (100 - SHIELD_CUT)) / 100));
    expect(heldCut({ passives: ["shield"] }, 1)).toBe(1);
    expect(heldCut({}, 20)).toBe(20);
  });

  it("is held in both hands for the staves, knives, bows, hooks, pipes, the Squeeze Box, the Lute, the Astrolabe, the pike and the long guns", () => {
    const two = Object.keys(WEAPON_GEAR).filter((id) => WEAPON_GEAR[id]!.twoHanded).sort();
    expect(two).toEqual(["astrolabe", "blunderbuss", "boarding_pike", "bosuns_pipe", "coral_staff", "driftwood_staff", "gaff_hook", "gutting_knives", "harpoon_gun", "lute", "shortbow", "squeeze_box", "staff", "undertow_staff"]);
  });

  it("a two-handed weapon and an off-hand piece take each other off, and are never counted together", () => {
    const pike = weaponItem("boarding_pike", "rare", 3);
    const shield = item({ ref: "buckler", slot: "off_hand", rarity: "rare" });
    const mace = weaponItem("mace", "rare", 3);
    expect(handsClash(pike, [shield, mace])).toEqual([shield]);
    expect(handsClash(shield, [pike])).toEqual([pike]);
    expect(handsClash(shield, [mace])).toEqual([]);
    expect(handsClash(mace, [shield])).toEqual([]);
    expect(loadoutOf([pike, shield]).passives).toEqual(["long_reach"]);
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
    const pool = [{ id: "a", favours: ["paladin"] }, { id: "b", favours: ["paladin"] }, { id: "c" }, { id: "d", favours: ["mage"] }];
    const of = share(20000, () => pickFavoured(rng, pool, "paladin").id);
    expect(of("a") + of("b")).toBeCloseTo(GEAR_TUNING.favoured, 1);
    expect(of("a")).toBeCloseTo(of("b"), 1);
    // None favours the class: all alike.
    const none = share(20000, () => pickFavoured(rng, pool, "rogue").id);
    for (const k of ["a", "b", "c", "d"]) expect(none(k)).toBeCloseTo(0.25, 1);
  });

  it("gives a group its share first, evenly within it: the universal weapons are a fifth of the weapons found", () => {
    const gunShare = GEAR_TUNING.groups.universal;
    expect(gunShare).toBe(0.2);
    for (const id of SHIPS_GUNS) expect(weaponProfile(id).group).toBe("universal");
    expect(weaponProfile("staff").group).toBeUndefined();
    const rng = makeRng(4);
    const of = share(6000, () => (SHIPS_GUNS.includes(rollItem(rng, "mage", 0.3, 3, "main_hand").ref) ? "gun" : "own"));
    expect(of("gun")).toBeCloseTo(gunShare, 1);
    expect(weaponProfile("staff").favours).toEqual(["mage"]);
    expect(weaponProfile("pistol").favours).toBeUndefined();
  });
});

describe("old gear made again from its profile", () => {
  const old = (over: Partial<ItemDef> = {}): ItemDef => item({ ref: "barnacle_mail", slot: "body", kind: "armor", rarity: "epic", tier: 8, statBonus: { str: 9 }, ...over });

  it("keeps what it is and its trait, at its rarity's strength, and spends its rating afresh", () => {
    const was = old({ traits: { thorns: 3, steady: 1 }, name: "Masterwork Barnacle Mail" });
    const now = rerollItem(was, 41);
    expect(now).toMatchObject({ ref: was.ref, rarity: was.rarity, tier: was.tier, name: was.name, slot: was.slot });
    expect(now.traits).toEqual({ thorns: traitStrength("thorns", "epic") });
    expect(ratingSpent(now)).toBe(gearRating(rarityIndex("epic"), 8));
    expect(now.statBonus).not.toEqual(was.statBonus);
    // The same piece always comes out the same.
    expect(rerollItem(was, 41)).toEqual(now);
    // One with no trait draws one from its pool.
    expect(rerollItem(old(), 41).traits).toEqual({ thorns: traitStrength("thorns", "epic") });
  });

  it("leaves a piece with no profile as it is", () => {
    const odd = item({ ref: "no_such_thing", statBonus: {} });
    expect(rerollItem(odd, 1)).toEqual(odd);
    expect(canReroll(odd)).toBe(false);
    expect(canReroll(old())).toBe(true);
  });

  it("reads a ref an old build wrote by the id it has now", () => {
    const [was, now] = Object.entries(RENAMED_IDS).find(([, to]) => profileOfRef(to)) ?? [];
    if (!was || !now) return;
    expect(profileOfRef(was)).toBeUndefined();
    expect(canReroll({ ref: was })).toBe(true);
    const piece = old({ ref: was, slot: slotOfRef(now) ?? "body" });
    expect(rerollItem(piece, 3).statBonus).toEqual(rerollItem({ ...piece, ref: now }, 3).statBonus);
  });
});

describe("starting gear", () => {
  const total = (i: ItemDef) => Object.values(i.statBonus).reduce((a, v) => a + (v ?? 0), 0);
  const tier1 = gearRating(rarityIndex("common"), STARTER_TIER);

  it("is made with the stats of a common piece of tier 1: the weapon from its profile, the clothes evenly", () => {
    expect(STARTER_TIER).toBe(1);
    const weapon = starterWeapon(makeRng(3), "staff");
    expect(weapon).toMatchObject({ ref: "staff", rarity: "common", tier: 1, name: WEAPONS.staff.name });
    // A staff is two-handed, so it spends twice the rating of the clothes.
    expect(ratingSpent(weapon)).toBe(profileRating(profileOfRef("staff"), 0, STARTER_TIER));
    for (const piece of starterGarb("sage", makeRng(3))) {
      expect(piece).toMatchObject({ rarity: "common", tier: 1 });
      expect(ratingSpent(piece)).toBe(tier1);
      expect(piece.traits).toBeUndefined();
      expect(profileOfRef(piece.ref)).toEqual({});
    }
    // Each hero's comes out their own way.
    expect(starterGarb("sage", makeRng(3)).map((i) => i.statBonus)).not.toEqual(starterGarb("sage", makeRng(4)).map((i) => i.statBonus));
  });

  it("from before it had stats is given them, anything else is left as it is", () => {
    const bare = weaponItem("staff");
    expect(isBare(bare)).toBe(true);
    const filled = fillBare(bare, 9);
    expect(ratingSpent(filled)).toBe(profileRating(profileOfRef("staff"), 0, STARTER_TIER));
    expect(fillBare(bare, 9)).toEqual(filled);
    // A starting tunic with nothing on it is given the rest.
    const garb = { ...starterGarb("paladin", makeRng(1))[1], statBonus: {} };
    expect(isBare(garb)).toBe(true);
    expect(total(fillBare(garb, 5))).toBe(tier1);
    // Gear that was made with its stats is never touched.
    const made = starterWeapon(makeRng(2), "staff");
    expect(isBare(made)).toBe(false);
    expect(fillBare(made, 9)).toBe(made);
    const dropped = item({ ref: "barnacle_mail", slot: "body", kind: "armor", rarity: "common", tier: 1, statBonus: { str: 5 } });
    expect(fillBare(dropped, 9)).toBe(dropped);
  });
});

describe("traitName", () => {
  it("numbers a trait that comes at several rarities by its place among them", () => {
    const at = traitRarities("group_therapy");
    expect(at.length).toBeGreaterThan(1);
    at.forEach((r, i) => expect(traitName("group_therapy", r)).toBe(`Group Therapy ${["I", "II", "III", "IV", "V"][i]}`));
    expect(traitName("group_therapy", "uncommon")).toBe("Group Therapy I");
    expect(traitName("group_therapy", "rare")).toBe("Group Therapy II");
    expect(traitName("group_therapy", "epic")).toBe("Group Therapy III");
  });
  it("leaves a single-rarity trait, or a rarity it can't come at, plain", () => {
    for (const t of GEAR_TRAITS) {
      const at = traitRarities(t);
      expect(at).not.toContain("common");
      if (at.length === 1) expect(traitName(t, at[0]!)).toBe(TRAITS[t].name);
      expect(traitName(t, "common")).toBe(TRAITS[t].name);
    }
  });
});

describe("groupRarities", () => {
  const g = (vals: [Parameters<typeof rarityIndex>[0], string][]) => groupRarities(vals, (v) => v).map((x) => [x.from, x.to, x.toEnd]);
  it("joins consecutive equal values and leaves others alone", () => {
    expect(g([["common", "a"], ["uncommon", "a"], ["rare", "a"], ["epic", "b"]])).toEqual([["common", "rare", false], ["epic", "epic", false]]);
  });
  it("marks a run reaching the end, but not a lone last entry", () => {
    expect(g([["common", "a"], ["uncommon", "b"], ["rare", "b"]])).toEqual([["common", "common", false], ["uncommon", "rare", true]]);
    expect(g([["common", "a"], ["uncommon", "b"]])).toEqual([["common", "common", false], ["uncommon", "uncommon", false]]);
  });
  it("does not join equal values that are not neighbours", () => {
    expect(g([["common", "a"], ["uncommon", "b"], ["rare", "a"]]).length).toBe(3);
  });
  it("handles nothing", () => expect(g([])).toEqual([]));
});
