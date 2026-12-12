import { describe, expect, it } from "vitest";
import { RARITIES, WEAPONS, itemOfRef, materialOfRef, rarityIndex, starterGarb, type ItemDef } from "./index";
import { makeRng } from "./rng";
import { ratingSpent, profileRating } from "./gearstats";
import { profileOfRef } from "./gear";
import { SMITHY_TUNING, craftCost, craftItem, craftable, smithyCraftProblem, smithyUpgradeProblem, unsmithied, upgradeCost, upgradeRarity } from "./smithy";

const made = (ref: string, rarity: ItemDef["rarity"], tier: number, seed = 1): ItemDef => itemOfRef(makeRng(seed), "", ref, rarity, tier)!;
const rich = { built: true, gold: 100000, resources: { iron: 1000, gem: 1000, cloth: 1000, wood: 1000, fur: 1000, bone: 1000, glass: 1000, precious_metal: 1000 } };

describe("taking the old smithy's steps off", () => {
  it("takes a point from the best stat a step, the first of them on a tie, never below 0", () => {
    expect(unsmithied({ kind: "armor", ref: "hauberk", statBonus: { vit: 3, str: 1 } }, 2)).toEqual({ vit: 1, str: 1 });
    expect(unsmithied({ kind: "weapon", ref: "mace", statBonus: { dex: 2, str: 2 } }, 1)).toEqual({ dex: 2, str: 1 });
    expect(unsmithied({ kind: "armor", ref: "cap", statBonus: { vit: 1 } }, 3)).toEqual({});
    expect(unsmithied({ kind: "weapon", ref: "mace", statBonus: {} }, 2)).toEqual({});
  });
});

describe("the price of the smith's work", () => {
  it("is 20 gold, a gem and a material for a tier 1 piece raised to uncommon, and climbs with the tiers as income does", () => {
    expect(upgradeCost({ ref: "mace", rarity: "common", tier: 1 })).toEqual({ gold: 20, resources: { gem: 1, iron: 1 } });
    expect(upgradeCost({ ref: "mace", rarity: "common", tier: 10 })!.gold).toBe(66);
    expect(upgradeCost({ ref: "mace", rarity: "rare", tier: 20 })!.gold).toBe(139);
  });

  it("is nothing for a piece that cannot be raised", () => {
    expect(upgradeCost({ ref: "mace", rarity: "epic", tier: 5 })).toBeNull();
    expect(upgradeCost({ ref: "mace", rarity: "common", tier: 5, rarityRaised: true })).toBeNull();
  });

  it("asks for the piece's own material", () => {
    expect(upgradeCost({ ref: "kelp_robe", rarity: "common", tier: 5 })!.resources.cloth).toBeGreaterThan(0);
    expect(upgradeCost({ ref: "storm_pendant", rarity: "common", tier: 5 })!.resources.glass).toBeGreaterThan(0);
  });

  it("crafts for the common-to-uncommon gold, and twice its gems and material", () => {
    const up = upgradeCost({ ref: "mace", rarity: "common", tier: 10 })!;
    const c = craftCost("mace", 10)!;
    expect(c.gold).toBe(up.gold);
    expect(c.resources).toEqual({ gem: up.resources.gem! * 2, iron: up.resources.iron! * 2 });
    expect(craftCost("garb_tunic", 1)).toBeNull();
  });
});

describe("raising a rarity", () => {
  it("raises it one step, once, keeps the tier and the stats it has, and tops up to the new rating", () => {
    const was = made("hauberk", "common", 8);
    const now = upgradeRarity(makeRng(5), was);
    expect(now).toMatchObject({ rarity: "uncommon", tier: 8, rarityRaised: true, name: "Sturdy Hauberk of Calm Seas" });
    for (const [k, v] of Object.entries(was.statBonus)) expect(now.statBonus[k as keyof typeof now.statBonus] ?? 0).toBeGreaterThanOrEqual(v!);
    expect(ratingSpent(now)).toBe(profileRating(profileOfRef("hauberk"), 1, 8));
    expect(now.traits).toBeDefined();
    expect(upgradeRarity(makeRng(5), was)).toEqual(now);
  });

  it("is refused for a piece already raised, an epic piece and a legendary one", () => {
    const rare = upgradeRarity(makeRng(1), made("hauberk", "uncommon", 3));
    expect(smithyUpgradeProblem({ ...rare }, rich)).toMatch(/once already/);
    expect(smithyUpgradeProblem(made("hauberk", "epic", 3), rich)).toMatch(/as rare as/);
    expect(smithyUpgradeProblem(made("barnacle_mail", "legendary", 3), rich)).toMatch(/as rare as/);
    expect(() => upgradeRarity(makeRng(1), made("hauberk", "epic", 3))).toThrow();
  });

  it("keeps a named piece's own trait where it comes at the new rarity, and draws another where it does not", () => {
    const apron = upgradeRarity(makeRng(2), made("stoker_apron", "rare", 4));
    expect(Object.keys(apron.traits ?? {})).toEqual(["fireproof"]);
    const boots = upgradeRarity(makeRng(2), made("springheels", "rare", 4));
    expect(Object.keys(boots.traits ?? {})).toEqual(["spring_heels"]);
  });

  it("gives an off-hand piece no trait, and starting clothes a name with the new rarity", () => {
    expect(upgradeRarity(makeRng(3), made("seawall_shield", "common", 4)).traits).toBeUndefined();
    const tunic = starterGarb("sage", makeRng(1))[1];
    expect(upgradeRarity(makeRng(1), tunic).name).toBe(`Sturdy ${tunic.name}`);
  });

  it("needs the smithy built and the price in hand, naming what is short", () => {
    const piece = made("hauberk", "common", 10);
    expect(smithyUpgradeProblem(piece, { ...rich, built: false })).toMatch(/not built/);
    expect(smithyUpgradeProblem(piece, { ...rich, gold: 379 })).toMatch(/380 gold/);
    expect(smithyUpgradeProblem(piece, { ...rich, resources: { ...rich.resources, gem: 1 } })).toMatch(/2 gems/);
    expect(smithyUpgradeProblem(piece, { ...rich, resources: { gem: 5 } })).toMatch(/iron/);
    expect(smithyUpgradeProblem(piece, rich)).toBeNull();
  });
});

describe("crafting", () => {
  it("lists every weapon and every base made at common, in the same order, and no starting clothes", () => {
    const list = craftable();
    expect(craftable()).toEqual(list);
    expect(list.filter((c) => c.kind === "weapon")).toHaveLength(Object.keys(WEAPONS).length);
    const refs = list.map((c) => c.ref);
    expect(refs).toContain("hauberk");
    expect(refs).not.toContain("barnacle_mail");
    expect(refs).not.toContain("stoker_apron");
    expect(refs).not.toContain("garb_tunic");
    for (const c of list) expect(c.material).toBe(materialOfRef(c.ref));
  });

  it("makes the piece asked for at the tier asked for, never legendary, with a rarity rolled each time", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 400; seed++) {
      const piece = craftItem(makeRng(seed), "cutlass", 6);
      expect(piece).toMatchObject({ ref: "cutlass", tier: 6 });
      expect(piece.rarityRaised).toBeUndefined();
      seen.add(piece.rarity);
    }
    expect(seen.has("legendary")).toBe(false);
    expect(seen.has("common")).toBe(true);
    expect([...seen].every((r) => rarityIndex(r as ItemDef["rarity"]) <= rarityIndex(SMITHY_TUNING.topRarity))).toBe(true);
    expect(RARITIES).toContain("epic");
  });

  it("is refused for what she cannot make, a tier above the hero's, and a price not in hand", () => {
    const ctx = { ...rich, maxTier: 5 };
    expect(smithyCraftProblem("cutlass", 5, ctx)).toBeNull();
    expect(smithyCraftProblem("cutlass", 6, ctx)).toMatch(/up to tier 5/);
    expect(smithyCraftProblem("cutlass", 0, ctx)).toBeTruthy();
    expect(smithyCraftProblem("barnacle_mail", 1, ctx)).toMatch(/cannot make/);
    expect(smithyCraftProblem("cutlass", 5, { ...ctx, built: false })).toMatch(/not built/);
    expect(smithyCraftProblem("cutlass", 5, { ...ctx, gold: 1 })).toMatch(/gold/);
    expect(() => craftItem(makeRng(1), "garb_tunic", 1)).toThrow();
  });
});
