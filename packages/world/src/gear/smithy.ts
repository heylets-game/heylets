// The smithy: a Harbor crew project where the smith works on gear. She sells nothing off a shelf and does not haggle.
//
// - Upgrade: any piece of equipment may have its rarity raised by one step, once in its life, and never to legendary.
//   Its tier and what it is stay as they are; it is given the stat points of the new rarity on top of the ones it has,
//   and a trait of the new rarity (upgradeRarity).
// - Craft: she makes the exact piece you ask for, of any weapon or base that is made at common, at any tier up to your
//   hero's own, in a rarity rolled as the market stall's odds are (craftItem).
//
// Both cost gold, gems and the piece's own material (gear/item.ts GearMaterial: iron for a blade, cloth for a robe). The gold
// of a raise climbs with the piece's tier and the rarity asked for, and of a craft is the market stall's price for an
// uncommon piece of the same base and tier (SMITHY_TUNING.craft.priceAs); the gems and material are a flat few at every tier and rarity. A raise's gold, gems and material are all times the piece's rating scale (a two-handed weapon asks double of each); a craft's gold is the stall's price, which has the scale in it already.
// Every number is in SMITHY_TUNING.

import type { StatKey, Stats } from "@heylets/core";
import { ABILITIES, WEAPONS, abilitiesFor } from "../content";
import { GEAR_BASES, madeIn } from "./bases";
import { RARITIES, RARITY_PREFIX, rarityIndex, rarityOdds, rollRarity, type Rarity } from "./rarity";
import { SHOP_TOP_RARITY, listPrice } from "./shop";
import { itemOfRef } from "./make";
import { kindOfSlot, tierOf, type GearMaterial, type ItemDef, type ItemKind, type Slot } from "./item";
import { materialOfRef, profileOfRef, slotOfRef } from "./refs";
import { bountyPay } from "../zone/spoils";
import { GEAR_TUNING } from "./tuning";
import { TRAITS, comesAt, traitAt, traitName, traitStrength, type GearTrait, type TraitRarity } from "./traits";
import { profileRating, ratingSpent, rollTrait, spendStats } from "./roll";
import { typeBonusAt, type Extras } from "./extras";
import type { GearProfile } from "./profile";
import { RESOURCE_LABEL, type ResourceKind, type Resources } from "../hut";
import { STAT_KEYS } from "../progression";
import type { Rng } from "../rng";

/** The project id the smithy is built under (see PROJECTS). */
export const SMITHY_PROJECT = "smithy";

/** Every number the smith's prices and rolls are made from. A first pass, untried in play. */
export const SMITHY_TUNING = {
  /** The gold to raise a tier 1 piece to uncommon: the price every other is a multiple of (smithyFactor). */
  gold: 20,
  /**
   * How much steeper each rarity step climbs than the stat points do: a step's price rises by this times the rise in a
   * piece's stat points (GEAR_TUNING.rating rarityMult). The tiers climb as income does (smithyFactor).
   */
  steepness: 2,
  /**
   * The gems and the piece's material one raise asks for: the same at every tier and rarity, since what the game drops of
   * them does not grow with the tier. Only the gold climbs (smithyFactor). The gold, gems and material are all times the
   * piece's profile ratingScale (scaleOf: a two-handed weapon's is 2, so it asks double), the gems and material rounded, at least 1.
   */
  upgrade: { gems: 1, material: 1 },
  /**
   * What crafting costs: the gold is what the market stall would ask for a piece of the rarity `priceAs` (of the same
   * base and tier, at its full budget: gear/shop.ts listPrice); the gems and material are a multiple of what one raise asks.
   */
  craft: { priceAs: "uncommon", gems: 2, material: 2 },
  /** The quality the rarity of a crafted piece is rolled with (rollRarity): the market stall's. */
  craftQuality: 0.3,
  /** The rarest a crafted piece comes out, and the rarest a piece can be raised to: as rare as a shop sells. */
  topRarity: SHOP_TOP_RARITY,
} as const;

/** What the smith asks for a job: gold, and gems and a material (`resources`, which the hero's hut or pack holds). */
export interface SmithyCost {
  gold: number;
  resources: Resources;
}

/** What the smith works from a player's hero and stores: whether the smithy stands, what they hold, and (to craft) the top tier they can ask for. */
export interface SmithyContext {
  built: boolean;
  gold: number;
  resources: Resources;
}

// ---------- what a job costs ----------

/**
 * What a hero earns in gold at a tier: the midpoint of the gold a cleared map pays (zone/spoils.ts bountyPay, with no
 * share of perils or boons added), so prices climb over the tiers at the pace income does.
 */
const income = (tier: number): number => {
  const [low, high] = bountyPay(tierOf(tier), 0).gold;
  return (low + high) / 2;
};

/** How much a rarity (an index) adds to the price: 1 at uncommon, and each step up climbs `steepness` times as fast as the stat points do. */
function rarityPart(rarity: number): number {
  const mult = GEAR_TUNING.rating.rarityMult;
  const at = (i: number) => 1 + mult[Math.min(Math.max(0, i), mult.length - 1)];
  return 1 + SMITHY_TUNING.steepness * (at(rarity) / at(rarityIndex("uncommon")) - 1);
}

/**
 * How many times the base price a job to `rarity` (an index) on a piece of `tier` costs: 1 for a tier 1 piece raised to
 * uncommon. It grows with the tier as income does, and with the rarity as rarityPart says.
 */
export function smithyFactor(tier: number, rarity: number): number {
  return (income(tier) / income(1)) * rarityPart(rarity);
}

/** How many times the base the smith asks for the piece `ref`: its profile's ratingScale (2 for a two-handed weapon), else 1. */
const scaleOf = (ref: string): number => profileOfRef(ref)?.ratingScale ?? 1;

/**
 * The cost of a job at `factor` for the piece `ref`, made of `material`: gold that follows the factor, flat gems, and
 * the material (SMITHY_TUNING.upgrade), each times scaleOf(ref); the gems and material rounded to a whole number, at least 1.
 */
function costAt(factor: number, ref: string, material: GearMaterial): SmithyCost {
  const t = SMITHY_TUNING;
  const n = (base: number) => Math.max(1, Math.round(base * scaleOf(ref)));
  return { gold: Math.round(t.gold * factor * scaleOf(ref)), resources: { gem: n(t.upgrade.gems), [material]: n(t.upgrade.material) } };
}

/** The cost of raising the piece `ref` of `material` and `tier` to `rarity` (the rarity it will have, not the one it has). */
export function upgradeCostFor(ref: string, material: GearMaterial, tier: number, rarity: Rarity): SmithyCost {
  return costAt(smithyFactor(tier, rarityIndex(rarity)), ref, material);
}

/** Whether a piece of this rarity can be raised: one step, never past the smithy's top rarity (epic). */
export const canRaiseRarity = (rarity: Rarity): boolean => rarityIndex(rarity) < rarityIndex(SMITHY_TUNING.topRarity);

/** The rarity a piece is raised to, or undefined if it cannot be (canRaiseRarity). */
export const raisedRarity = (rarity: Rarity): Rarity | undefined => (canRaiseRarity(rarity) ? RARITIES[rarityIndex(rarity) + 1] : undefined);

/**
 * What it costs to raise this piece one rarity (its tier, and the rarity it is raised to), or null for one that cannot
 * be (already raised once, as rare as the smith makes, or not a piece of gear).
 */
export function upgradeCost(item: Pick<ItemDef, "ref" | "rarity" | "tier" | "rarityRaised">): SmithyCost | null {
  const to = raisedRarity(item.rarity);
  const material = materialOfRef(item.ref);
  if (!to || !material || item.rarityRaised) return null;
  return upgradeCostFor(item.ref, material, item.tier, to);
}

/** The words for what a job still lacks: "That takes 40 gold.", "That takes 2 gems.", or null if `have` covers it. */
function shortOf(cost: SmithyCost, ctx: Pick<SmithyContext, "gold" | "resources">): string | null {
  if (ctx.gold < cost.gold) return `That takes ${cost.gold} gold.`;
  for (const [kind, qty] of Object.entries(cost.resources) as [ResourceKind, number][]) {
    if ((ctx.resources[kind] ?? 0) < qty) return `That takes ${qty} ${RESOURCE_LABEL[kind].toLowerCase()}.`;
  }
  return null;
}

/** Why this piece cannot have its rarity raised now, or null if it can. */
export function smithyUpgradeProblem(item: Pick<ItemDef, "ref" | "name" | "rarity" | "tier" | "rarityRaised">, ctx: SmithyContext): string | null {
  if (!ctx.built) return "The crew has not built the smithy yet.";
  if (!materialOfRef(item.ref)) return "The smith only works gear.";
  if (item.rarityRaised) return `${item.name} has been raised once already.`;
  if (!canRaiseRarity(item.rarity)) return `${item.name} is as rare as the smith can make it.`;
  return shortOf(upgradeCost(item)!, ctx);
}

// ---------- raising a rarity ----------

/** A piece's name with the word of `rarity` in place of the one it has. */
function nameAt(item: Pick<ItemDef, "name" | "rarity">, rarity: Rarity): string {
  const old = RARITY_PREFIX[item.rarity];
  const bare = old && item.name.startsWith(old) ? item.name.slice(old.length) : item.name;
  return `${RARITY_PREFIX[rarity]}${bare}`;
}

/** What a profile's pieces of `rarity` can have for a trait: their own (named for it, when it comes at that rarity), or else the ones of the pool for it. */
export function traitOptions(profile: GearProfile | undefined, rarity: Rarity): { own?: GearTrait; pool: GearTrait[] } {
  if (!profile || rarity === "common") return { pool: [] };
  if (profile.trait && comesAt(profile.trait, rarity)) return { own: profile.trait, pool: [] };
  return { pool: (profile.traits?.[rarity as TraitRarity] ?? []).filter((t) => comesAt(t, rarity)) };
}

/** A trait as a piece of this rarity and tier has it: its name, and what it does at that strength. */
export function traitReading(trait: GearTrait, rarity: Rarity, tier: number): { trait: GearTrait; name: string; blurb: string } {
  return { trait, name: traitName(trait, rarity), blurb: TRAITS[trait].blurb(traitAt(trait, traitStrength(trait, rarity), tier)) };
}

/** What raising a piece would do, worked out before it is done (upgradeRarity does it, with the rolls). */
export interface UpgradePreview {
  /** The rarity it becomes, and its name then. */
  to: Rarity;
  name: string;
  /** The stat points it is given: what the new rarity's rating comes to over the points it has, never below 0. Where they land is rolled. */
  addedPoints: number;
  /** The trait it keeps (a piece named for one has it at the new rarity, stronger), if so. */
  keepsTrait?: GearTrait;
  /** Otherwise, the traits one is drawn from at the new rarity (none for an off-hand piece). */
  traitPool: GearTrait[];
}

/** What raising this piece's rarity would do, or null for a piece that cannot be raised (as for upgradeCost). */
export function upgradePreview(item: Pick<ItemDef, "ref" | "name" | "rarity" | "tier" | "statBonus" | "rarityRaised">): UpgradePreview | null {
  const to = raisedRarity(item.rarity);
  const profile = profileOfRef(item.ref);
  if (!to || !profile || item.rarityRaised) return null;
  const { own, pool } = traitOptions(profile, to);
  return {
    to,
    name: nameAt(item, to),
    addedPoints: Math.max(0, profileRating(profile, rarityIndex(to), item.tier) - ratingSpent(item)),
    ...(own ? { keepsTrait: own } : {}),
    traitPool: pool,
  };
}

/**
 * `item` with its rarity raised one step (never legendary, once only: smithyUpgradeProblem says when it cannot, and this
 * throws): its name takes the new rarity's word, and its tier stays. It keeps the stat points it has and spends more
 * until it has the gear rating of the new rarity (gear/roll.ts spendStats), none if it has that much already. Its
 * trait is drawn again for the new rarity as a new piece's is (rollTrait). A piece with a trait of its own (a base named
 * for it) keeps that if it comes at the new rarity (comesAt), else draws one from its pool; a piece whose pool for the new
 * rarity is empty (an off-hand piece's) has none. The type bonus follows the rarity by itself (gear/wear.ts typeBonusOf).
 */
export function upgradeRarity(rng: Rng, item: ItemDef): ItemDef {
  const to = raisedRarity(item.rarity);
  const profile = profileOfRef(item.ref);
  if (!to || !profile || item.rarityRaised) throw new Error(`${item.name} cannot be raised`);
  const own = profile.trait && comesAt(profile.trait, to) ? profile : { ...profile, trait: undefined };
  const traits = rollTrait(rng, own, to);
  const statBonus = spendStats(rng, profile, profileRating(profile, rarityIndex(to), item.tier), item.statBonus);
  const { traits: _t, ...rest } = item;
  return { ...rest, name: nameAt(item, to), rarity: to, statBonus, ...(Object.keys(traits).length > 0 ? { traits } : {}), rarityRaised: true };
}

// ---------- crafting ----------

/** One piece the smith can make, for a picker: what it is and what it is made of. */
export interface Craftable {
  ref: string;
  name: string;
  slot: Slot;
  kind: ItemKind;
  material: GearMaterial;
  icon: string;
  /** A weapon's class (undefined for a ship's gun, which any hero can use, and for armor and trinkets). */
  classId?: string;
}

/**
 * Everything the smith can make: every weapon, then every base slot by slot, that is made at common: not a base with a
 * rarity floor, nor one named for a trait (which no common piece has). Not starting clothes. The same order every time.
 */
export function craftable(): Craftable[] {
  const weapons = Object.values(WEAPONS).map((w): Craftable => ({ ref: w.id, name: w.name, slot: "main_hand", kind: "weapon", material: materialOfRef(w.id)!, icon: weaponIcon(w.id), classId: w.classId }));
  const bases = GEAR_BASES.filter((b) => madeIn(b, "common")).map((b): Craftable => {
    const slot = slotOfRef(b.ref)!;
    return { ref: b.ref, name: b.name, slot, kind: kindOfSlot(slot), material: b.material, icon: b.icon };
  });
  return [...weapons, ...bases];
}

/** A weapon's icon, as an item of it carries it. */
const weaponIcon = (ref: string): string => itemOfRef({ next: () => 0 } as Rng, "", ref, "common", 1)?.icon ?? "broadsword";

/** The piece the smith can make with this ref, or undefined. */
export const craftableOf = (ref: string): Craftable | undefined => craftable().find((c) => c.ref === ref);

/**
 * What the smith asks to make a piece of `tier`: the gold the market stall would ask for a piece of that base and tier
 * at the rarity SMITHY_TUNING.craft.priceAs, at its full budget (so no luck of the roll moves it, and a two-handed
 * weapon, with its bigger budget, costs more), and the gems and material of a raise (scaled by the
 * piece's rating scale, so double for a two-handed weapon; the gold needs no scaling, the stall's price has it) times SMITHY_TUNING.craft (twice). Null for a ref she cannot make.
 */
export function craftCost(ref: string, tier: number): SmithyCost | null {
  const made = craftableOf(ref);
  if (!made) return null;
  const up = upgradeCostFor(ref, made.material, tier, "uncommon");
  const c = SMITHY_TUNING.craft;
  const gold = listPrice(c.priceAs, profileRating(profileOfRef(ref), rarityIndex(c.priceAs), tier));
  return { gold, resources: Object.fromEntries(Object.entries(up.resources).map(([k, n]) => [k, Math.round(n! * (k === "gem" ? c.gems : c.material))])) };
}

/** Why the smith cannot make this piece at this tier now, or null if she can. `maxTier` is the highest tier the hero may ask for (their island tier). */
export function smithyCraftProblem(ref: string, tier: number, ctx: SmithyContext & { maxTier: number }): string | null {
  if (!ctx.built) return "The crew has not built the smithy yet.";
  const cost = craftCost(ref, tier);
  if (!cost) return "The smith cannot make that.";
  if (!Number.isInteger(tier) || tier < 1) return "Pick a tier of 1 or more.";
  if (tier > Math.max(1, ctx.maxTier)) return `You can ask for up to tier ${Math.max(1, ctx.maxTier)}.`;
  return shortOf(cost, ctx);
}

/**
 * The piece the smith makes: its rarity rolled as the market stall's is (SMITHY_TUNING.craftQuality, never past epic),
 * its stats and trait as for any new piece of that ref, rarity and tier (gear/make.ts itemOfRef). It can be raised later
 * (upgradeRarity). Throws for a ref she cannot make (smithyCraftProblem says).
 */
export function craftItem(rng: Rng, ref: string, tier: number): ItemDef {
  if (!craftableOf(ref)) throw new Error(`the smith cannot make ${ref}`);
  const rolled = rollRarity(rng, SMITHY_TUNING.craftQuality);
  const rarity = rarityIndex(rolled) > rarityIndex(SMITHY_TUNING.topRarity) ? SMITHY_TUNING.topRarity : rolled;
  return itemOfRef(rng, "", ref, rarity, tierOf(tier))!;
}

/** The rarities a crafted piece can come out as: common up to the smithy's top rarity. */
export const CRAFT_RARITIES: readonly Rarity[] = RARITIES.slice(0, rarityIndex(SMITHY_TUNING.topRarity) + 1);

/** The chance of each rarity a crafted piece rolls (0..1, adding to 1): craftItem's roll, with what is rarer than the top folded into it. */
export const craftOdds = (): Record<Rarity, number> => rarityOdds(SMITHY_TUNING.craftQuality, SMITHY_TUNING.topRarity);

/** The stat points a made piece of this ref and tier carries in all, at each rarity it can come as (profileRating: a two-handed piece's are doubled). */
export function craftRatings(ref: string, tier: number): Partial<Record<Rarity, number>> {
  const profile = profileOfRef(ref);
  return Object.fromEntries(CRAFT_RARITIES.map((r) => [r, profileRating(profile, rarityIndex(r), tier)] as const));
}

/** What a made piece of this ref carries by its kind, at each rarity it can come as (typeBonusAt): empty at the rarities that give nothing. */
export function craftTypeBonus(ref: string): Partial<Record<Rarity, Extras>> {
  const bonus = profileOfRef(ref)?.typeBonus;
  return Object.fromEntries(CRAFT_RARITIES.map((r) => [r, typeBonusAt(bonus, r)] as const).filter(([, e]) => Object.keys(e).length > 0));
}

/** The traits a made piece of this ref could come with, at each rarity it can come as (traitOptions): its own, or the pool one is drawn from. */
export function craftTraits(ref: string): Partial<Record<Rarity, { own?: GearTrait; pool: GearTrait[] }>> {
  const profile = profileOfRef(ref);
  return Object.fromEntries(CRAFT_RARITIES.map((r) => [r, traitOptions(profile, r)] as const).filter(([, t]) => t.own || t.pool.length > 0));
}

// ---------- taking the old work off ----------

/**
 * The stat the old smithy's step added a point to: the one a piece carried most of (the first in STAT_KEYS on a tie),
 * or for a piece that carried none, its weapon's first ability's stat, or Vitality for armor. A copy of the rule from
 * before the smithy was reworked, here only for unsmithied.
 */
function oldSmithyStat(item: Pick<ItemDef, "kind" | "ref" | "statBonus">): StatKey {
  const best = STAT_KEYS.reduce<StatKey | null>((b, k) => ((item.statBonus[k] ?? 0) > (b ? item.statBonus[b] ?? 0 : 0) ? k : b), null);
  if (best) return best;
  if (item.kind === "weapon") return ABILITIES[abilitiesFor(item.ref)[0]]?.stat ?? "str";
  return "vit";
}

/**
 * A piece's stat points with `steps` of the old smithy's sharpening and reinforcing taken off: each step is undone by
 * taking a point from the stat it would have added to (a step never leaves the best stat, so this is the current best,
 * the first in STAT_KEYS on a tie), never below 0. Only for the migration that removes those steps: nothing else
 * works with them now.
 */
export function unsmithied(item: Pick<ItemDef, "kind" | "ref" | "statBonus">, steps: number): Partial<Stats> {
  let statBonus: Partial<Stats> = { ...item.statBonus };
  for (let i = 0; i < Math.floor(steps); i++) {
    const stat = oldSmithyStat({ ...item, statBonus });
    const left = Math.max(0, (statBonus[stat] ?? 0) - 1);
    const { [stat]: _gone, ...rest } = statBonus;
    statBonus = left > 0 ? { ...rest, [stat]: left } : rest;
  }
  return statBonus;
}
