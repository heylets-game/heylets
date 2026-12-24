// What there is to take on a map: what a fallen enemy had on it, what a
// chest holds, and the spoils of a place cleared. Each is a list of things
// (LootItem) of the size one hero's share would be. A body's or a chest's
// is rolled once and is everyone's, first come first served; the spoils
// are rolled for each hero, and theirs alone to take (loot.ts).
//
// What a body holds follows from what it was:
//
//   beasts      hide and bone
//   bugs        what an apothecary wants: mushrooms, slime, herbs, and now
//               and then venom worth bottling
//   wildfolk    herbs and mushrooms, and the potions they brewed of them
//   raiders     coin, the iron and copper of their kit, a torch, a flask,
//               and once in a while a piece of gear worth keeping
//   cultists    coin, herbs and bones for their rites, fire to throw
//   the dead    bones, old coin, rusted iron, a gem off a finger
//   oozes       slime, and acid
//   giants      a great deal of bone and hide, the stone they throw, coin
//   constructs  stone and metal, and the gem that drove them
//
// A boss carries more of everything its kind does, a piece of gear more
// often than not, and on the atlas's maps sometimes a charter.

import type { ResourceKind } from "../hut";
import { ENEMIES } from "../content";
import { cacheDrops } from "../drops";
import { rollItem } from "../gear/make";
import { rollCharter, spoilCharters } from "../charter";
import type { Rng } from "../rng";
import { modsOf, type ModSum } from "./mods";
import type { LootItem, Throwable, ZoneOptions } from "./types";

export type Family = "beast" | "bug" | "wild" | "raider" | "cult" | "dead" | "ooze" | "giant" | "construct";

/** What each kind of enemy is, for what it carries. One not listed carries nothing (a training dummy). */
export const ENEMY_FAMILY: Record<string, Family> = {
  wolf: "beast", scarred_wolf: "beast", pack_leader: "beast", bear: "beast", giant_wolverine: "beast", great_bear: "beast", bat: "beast", frost_wolf: "beast", ember_hound: "beast", snow_bear: "beast",
  spider: "bug", huntsman_spider: "bug", spitting_spider: "bug", giant_tarantula: "bug", orbweaver: "bug", broodmother: "bug", spiderling: "bug", sea_imp: "beast",
  witch: "wild",
  hag: "wild", shambler: "wild",
  bandit: "raider", archer: "raider", brute: "raider", cutthroat: "raider", gunner: "raider", dark_knight: "raider",
  // What a squid hauled up with it from the bottom is a beast's, for its spoils.
  squid: "beast", kraken: "beast", kraken_arm: "beast",
  cultist: "cult", acolyte: "cult", fanatic: "cult",
  shade: "dead", skeleton: "dead", skeleton_archer: "dead", grave_hulk: "dead", specter: "dead", haunt: "dead", wraith: "dead",
  slime: "ooze",
  ogre: "giant", troll: "giant",
  guardian: "construct",
};

/** One line of a table: a material or something to drink or throw, how often it is there, and how many. */
interface Line {
  res?: ResourceKind;
  use?: Throwable;
  chance: number;
  n?: [number, number];
}

interface Table {
  /** The chance of coin, and how much before the enemy's tier is added. */
  gold?: { chance: number; n: [number, number] };
  lines: Line[];
  /** The chance of a piece of gear. */
  gear?: number;
}

export const FAMILY_LOOT: Record<Family, Table> = {
  beast: { lines: [{ res: "fur", chance: 0.8, n: [1, 2] }, { res: "bone", chance: 0.6, n: [1, 2] }] },
  bug: { lines: [{ res: "mushrooms", chance: 0.6, n: [1, 2] }, { res: "slime", chance: 0.5, n: [1, 2] }, { res: "herbs", chance: 0.3 }, { use: "poison", chance: 0.12 }, { use: "acid", chance: 0.08 }] },
  wild: { gold: { chance: 0.3, n: [1, 4] }, lines: [{ res: "herbs", chance: 0.85, n: [1, 3] }, { res: "mushrooms", chance: 0.6, n: [1, 2] }, { res: "wood", chance: 0.3 }, { use: "healing", chance: 0.11 }, { use: "poison", chance: 0.15 }, { res: "gem", chance: 0.04 }] },
  raider: { gold: { chance: 0.9, n: [2, 6] }, lines: [{ res: "iron", chance: 0.4, n: [1, 2] }, { res: "glass", chance: 0.4, n: [1, 2] }, { res: "cloth", chance: 0.4, n: [1, 2] }, { res: "precious_metal", chance: 0.32, n: [1, 2] }, { res: "copper", chance: 0.4, n: [1, 2] }, { use: "torch", chance: 0.15 }, { use: "healing", chance: 0.05 }, { use: "oil", chance: 0.08 }], gear: 0.1 },
  cult: { gold: { chance: 0.7, n: [2, 5] }, lines: [{ res: "herbs", chance: 0.4, n: [1, 2] }, { res: "bone", chance: 0.3 }, { use: "fire", chance: 0.15 }, { use: "healing", chance: 0.05 }, { res: "gem", chance: 0.05 }], gear: 0.08 },
  dead: { gold: { chance: 0.4, n: [1, 5] }, lines: [{ res: "bone", chance: 0.8, n: [1, 3] }, { res: "iron", chance: 0.25 }, { res: "glass", chance: 0.25 }, { res: "cloth", chance: 0.25 }, { res: "precious_metal", chance: 0.2 }, { res: "gem", chance: 0.05 }] },
  ooze: { lines: [{ res: "slime", chance: 0.95, n: [2, 3] }, { use: "acid", chance: 0.2 }, { use: "slime", chance: 0.15 }] },
  giant: { gold: { chance: 0.5, n: [4, 10] }, lines: [{ res: "bone", chance: 0.7, n: [2, 3] }, { res: "fur", chance: 0.5, n: [1, 2] }, { res: "stone", chance: 0.5, n: [1, 3] }, { res: "iron", chance: 0.3 }, { res: "glass", chance: 0.3 }, { res: "cloth", chance: 0.3 }, { res: "precious_metal", chance: 0.24 }], gear: 0.12 },
  construct: { lines: [{ res: "stone", chance: 0.9, n: [2, 4] }, { res: "iron", chance: 0.5, n: [1, 2] }, { res: "glass", chance: 0.5, n: [1, 2] }, { res: "cloth", chance: 0.5, n: [1, 2] }, { res: "precious_metal", chance: 0.4, n: [1, 2] }, { res: "copper", chance: 0.4 }, { res: "gem", chance: 0.2 }] },
};

/** What a boss has over the rank and file of its kind: everything likelier, more of it, coin for certain, gear more often than not, and (on the atlas) the chance of a charter. */
export const BOSS_LOOT = { chance: 1.5, amount: 2, gold: [10, 20] as [number, number], gear: 0.6, quality: 0.55, stone: 0.3 };

/** Things of a kind put together, so a list reads "3 bone" once and not three times (several rolls merged into one lot, as well). */
export function tidy(items: LootItem[]): LootItem[] {
  const out: LootItem[] = [];
  for (const item of items) {
    const same = out.find((o) => (o.t === "gold" && item.t === "gold") || (o.t === "res" && item.t === "res" && o.kind === item.kind) || (o.t === "use" && item.t === "use" && o.kind === item.kind));
    if (same && "n" in same && "n" in item) same.n += item.n;
    else out.push(item);
  }
  return out;
}

/** What is on the body of an enemy of this kind and tier: one lot, however many are in the party. `classId`: whose gear a piece in it would be, of the enemy's tier. */
export function rollBody(rng: Rng, kind: string, tier: number, classId: string, options: Pick<ZoneOptions, "rings" | "mods">): LootItem[] {
  const family = ENEMY_FAMILY[kind];
  if (!family) return [];
  const table = FAMILY_LOOT[family];
  const boss = !!ENEMIES[kind]?.boss;
  const often = (chance: number) => Math.min(1, chance * (boss ? BOSS_LOOT.chance : 1));
  const items: LootItem[] = [];
  if (boss) items.push({ t: "gold", n: rng.int(BOSS_LOOT.gold[0], BOSS_LOOT.gold[1]) + Math.max(0, tier) * 2 });
  else if (table.gold && rng.chance(table.gold.chance)) items.push({ t: "gold", n: rng.int(table.gold.n[0], table.gold.n[1]) + Math.floor(Math.max(0, tier) / 2) });
  for (const line of table.lines) {
    if (!rng.chance(often(line.chance))) continue;
    const n = rng.int(line.n?.[0] ?? 1, line.n?.[1] ?? 1) * (boss && line.res ? BOSS_LOOT.amount : 1);
    if (line.res) items.push({ t: "res", kind: line.res, n });
    else if (line.use) items.push({ t: "use", kind: line.use, n });
  }
  const gear = boss ? BOSS_LOOT.gear : (table.gear ?? 0);
  if (gear > 0 && rng.chance(gear)) items.push({ t: "gear", item: rollItem(rng, classId, boss ? BOSS_LOOT.quality : 0.3, Math.max(1, tier)) });
  // A boss on one of the atlas's maps may have a charter on it: one of the lesser sort for its ring.
  if (boss && options.rings && rng.chance(BOSS_LOOT.stone + modsOf(options).stones)) items.push({ t: "stone", stone: rollCharter(rng, options.rings) });
  return tidy(items);
}

/** What a chest, a strongbox or the hoard pays: a span of gold, the chance of a piece of gear and how good, and the chance of a potion. */
export interface Pay {
  xp: number;
  gold: [number, number];
  gear: number;
  quality: number;
  potion: number;
}

/** What is in a chest that pays `pay` (one lot, however many are in the party): its gold, a few materials, and now and then gear (of `tier`, the map's, for a hero of `classId`), a potion, a blueprint or a furnishing. */
export function rollChest(rng: Rng, pay: Pay, classId: string, tier: number): LootItem[] {
  const drops = cacheDrops(rng);
  const items: LootItem[] = [{ t: "gold", n: rng.int(pay.gold[0], pay.gold[1]) }];
  for (const [kind, n] of Object.entries(drops.resources) as [ResourceKind, number][]) if (n > 0) items.push({ t: "res", kind, n });
  if (rng.chance(pay.gear)) items.push({ t: "gear", item: rollItem(rng, classId, pay.quality, Math.max(1, tier)) });
  if (rng.chance(pay.potion)) items.push({ t: "use", kind: "healing", n: 1 });
  if (drops.blueprint) items.push({ t: "blueprint", id: drops.blueprint });
  if (drops.furnishing) items.push({ t: "furnishing", grant: drops.furnishing });
  return tidy(items);
}

/**
 * What clearing a map the atlas made pays each player's hero on it: more by the ring its node lies in, more
 * again by the share its perils add (the harder the map, the better it pays), and each thing in it more
 * again by the map's boons, which multiply what the perils made of it.
 */
export function bountyPay(tier: number, share: number, boons: Partial<Pick<ModSum, "gold" | "xp" | "gear">> = {}): Pay {
  const more = 1 + share;
  const [gold, xp, gear] = [1 + (boons.gold ?? 0), 1 + (boons.xp ?? 0), boons.gear ?? 0];
  return {
    xp: Math.round((20 + 6 * tier) * more * xp),
    gold: [Math.round((14 + 5 * tier) * more * gold), Math.round((24 + 8 * tier) * more * gold)],
    gear: Math.min(1, 0.35 + 0.05 * tier + share * 0.5 + gear),
    quality: Math.min(0.9, 0.3 + 0.04 * tier + share * 0.3 + gear * 0.5),
    potion: 0.25,
  };
}

/**
 * One hero's share of the spoils of a place on the atlas, cleared: what a good chest would hold at that ring, and
 * its charters (charter.ts `spoilCharters`): always one, as good as the stone that opened the place or a little
 * better, and more of them the more that stone carried.
 */
export function rollSpoils(rng: Rng, classId: string, options: Pick<ZoneOptions, "tier" | "rings" | "mods" | "stone">): LootItem[] {
  const rings = options.rings ?? 1;
  const sum = modsOf(options);
  const items = rollChest(rng, bountyPay(rings, sum.pay, sum), classId, options.tier);
  for (const stone of spoilCharters(rng, rings, options.stone, sum.stones)) items.push({ t: "stone", stone });
  return items;
}
