// Looting. Nothing on a map is put in anyone's pack for them: it lies where
// it fell until a hero walks up and takes it, so a party decides for itself
// when it is done with a place and leaves.
//
//   bodies      every enemy that falls (and is not lost to a pit) lies where
//               it fell, to be searched: what it holds follows from what it
//               was (spoils.ts).
//   chests      a chest, a strongbox or the hoard is opened from beside it,
//               by a player's own hero: an Action in a fight, free out of
//               one, and not while the band that guards it still stands.
//               Opening it pays a little XP (the hoard, to everyone); what
//               is inside is then there to take.
//   the spoils  on a map the atlas made (options.rings): once it is cleared
//               (no enemy left standing; in a sea cave, nothing left unopened) every
//               player's hero on it is paid its XP, and the place's spoils
//               are heaped beside whoever finished it. More the further out
//               the node lies, more again for each of its perils, and its
//               lodestones with them (lodestone.ts).
//
// Whose it is depends on which it is:
//
//   a body, a chest   everyone's, first come first served. One lot of
//                     things, rolled once, the first time anyone looks
//                     (and a piece of gear in it for one of the party as
//                     the dice have it, not for whoever looked). Everyone
//                     who looks sees the same things, and what one hero
//                     takes is gone for all of them.
//   the spoils        each hero's own share, rolled for them the first
//                     time they look, and nobody else's to take (a party's one
//                     share holds half a portion a hero: partyPortions).
//
// Looking (`look`) is free and can be done from beside it at any time out
// of a fight; so is taking (`take`), a thing at a time or all at once. A
// thing is named by its `uid`, never by where it lay in the list, so two
// heroes reaching into the same body at once each get what they reached
// for or are told it has gone. Everything taken is an effect the server
// carries out (ZoneRoom), and a `took` event the client tells.

import { hexDistance } from "@gantt-quest/core";
import { ENEMIES } from "../content";
import type { Resources } from "../hut";
import type { Poi } from "../map";
import { tileAt } from "../map";
import type { Ctx } from "./engine";
import { freeHexNear } from "./gen";
import { blockerAt, inFight, unitAt } from "./geometry";
import { unitTier } from "./kit";
import { modsOf } from "./mods";
import { bountyPay, rollBody, rollChest, rollSpoils, tidy, type Pay } from "./spoils";
import type { LootItem, LootSpot, Throwable, Unit, ZoneEffect, ZoneState } from "./types";

export { bountyPay } from "./spoils";

type Loot = "chest" | "vault" | "hoard";

/** What each kind pays: XP, a span of gold, the chance of a piece of gear and how good, and the chance of a potion. */
export const CHEST_PAY: Record<Loot, Pay> = {
  chest: { xp: 10, gold: [6, 16], gear: 0.25, quality: 0.3, potion: 0.3 },
  vault: { xp: 20, gold: [20, 35], gear: 1, quality: 0.5, potion: 1 },
  hoard: { xp: 30, gold: [30, 50], gear: 1, quality: 0.7, potion: 0 },
};

const lootOf = (chest: Poi): Loot => (chest.loot === "hoard" || chest.loot === "vault" ? chest.loot : "chest");
const CHEST_NAME: Record<Loot, string> = { chest: "Chest", vault: "Strongbox", hoard: "The hoard" };

/**
 * How many portions of the spoils a party's one share holds, for each hero in it: half a portion each, rounded down,
 * and never less than one. A party of 1–3 has one, 4–5 two, 6 three. Each portion is rolled for a different hero of
 * the party (their class and level), so any of their gear can turn up in it.
 */
export const PARTY_SPOILS_PER_HERO = 0.5;
export const partyPortions = (heroes: number): number => Math.max(1, Math.floor(heroes * PARTY_SPOILS_PER_HERO));

/** The id of the heap a cleared place's spoils lie in. */
export const SPOILS_ID = "spoils";

/** Why `unit` cannot open this, in words, or null if it can. */
export function checkOpen(state: ZoneState, unit: Unit, chest: Poi | undefined): string | null {
  if (!chest) return "There is nothing to open there.";
  if (chest.cleared) return "It stands open already.";
  if (unit.side !== "hero" || unit.controller) return "Only your own hero can open it.";
  if (unit.down) return "Not while you are down.";
  if (hexDistance(unit.pos, chest.pos) > 1) return "Go up to it first.";
  if (chest.guard && state.units.some((u) => u.group === chest.guard && !u.down)) return "Its guards still stand over it.";
  return null;
}

/** XP and nothing else, paid to one hero and told. */
function payXp(ctx: Ctx, hero: Unit, xp: number): void {
  if (xp <= 0) return;
  ctx.effects.push({ type: "grant", heroId: hero.id, xp, resources: {} });
  ctx.events.push({ t: "spoils", id: hero.id, xp, resources: {} });
}

/** Every player's own hero on the map: who a place's rewards are for. */
const players = (state: ZoneState): Unit[] => state.units.filter((u) => u.side === "hero" && !u.controller && !u.summon);

/** Open a chest that has passed its check: it stands open, with what is in it there for the taking. The hoard's XP is everyone's; any other, its opener's. */
export function openChest(ctx: Ctx, unit: Unit, chest: Poi): void {
  const { state } = ctx;
  const loot = lootOf(chest);
  chest.cleared = true;
  ctx.events.push({ t: "opened", id: unit.id, poi: chest.id, loot });
  // A key to a locked door, left in it: on the party's ring.
  if (chest.key) {
    state.keys = (state.keys ?? 0) + 1;
    ctx.events.push({ t: "key", keys: state.keys, from: "chest", id: unit.id });
  }
  for (const hero of loot === "hoard" ? players(state) : [unit]) payXp(ctx, hero, CHEST_PAY[loot].xp);
  (state.loot ??= []).push({ id: chest.id, kind: "chest", name: CHEST_NAME[loot], pos: { q: chest.pos.q, r: chest.pos.r }, chest: loot, loot: {} });
  // The last thing left to open on a map the atlas made, with nobody left to fight: it is cleared.
  payBounty(ctx, unit);
}

/** An enemy that has fallen and been cleared out of the fight lies where it fell, to be searched. One lost to a pit leaves nothing. */
export function leaveBody(state: ZoneState, unit: Unit): void {
  if (unit.lost || unit.summon || !ENEMIES[unit.kind] || unit.kind === "dummy") return;
  (state.loot ??= []).push({ id: unit.id, kind: "body", name: unit.name, pos: { q: unit.pos.q, r: unit.pos.r }, unit: unit.kind, tier: unitTier(unit), loot: {} });
}

/**
 * A map the atlas made has just been cleared (nobody left to fight and nothing left to open): every player's hero
 * on it is paid its XP, and its spoils are heaped on open ground beside `by` (whoever finished it), each hero's
 * share their own to take (unlike a body or a chest, which is first come first served). Once only. Called wherever either of those can become true.
 */
export function payBounty(ctx: Ctx, by?: Unit): void {
  const { state } = ctx;
  if (!state.options.rings || state.bounty || !zoneCleared(state)) return;
  state.bounty = true;
  const sum = modsOf(state.options);
  const xp = bountyPay(state.options.rings, sum.pay, sum).xp;
  const heroes = players(state);
  for (const hero of heroes) payXp(ctx, hero, xp);
  const near = (by && by.side === "hero" ? by : heroes[0])?.pos ?? state.start;
  const taken = (p: { q: number; r: number }) => !!unitAt(state, p) || blockerAt(state, p) || !!state.loot?.some((s) => s.pos.q === p.q && s.pos.r === p.r);
  const pos = freeHexNear(state.map, near, taken, (p) => tileAt(state.map, p)) ?? near;
  (state.loot ??= []).push({ id: SPOILS_ID, kind: "spoils", name: `The spoils of ${state.options.name ?? "this place"}`, pos: { q: pos.q, r: pos.r }, loot: {} });
  ctx.events.push({ t: "bounty", spot: SPOILS_ID });
}

/**
 * What is searched together with `spot`: a body and every other body within a hex of it (one on the same hex too), so a
 * heap of the fallen is gone through at once. Anything else on its own. `spot` first.
 */
export function lootGroup(state: Pick<ZoneState, "loot">, spot: LootSpot): LootSpot[] {
  if (spot.kind !== "body") return [spot];
  return [spot, ...(state.loot ?? []).filter((s) => s !== spot && s.kind === "body" && hexDistance(s.pos, spot.pos) <= 1)];
}

/**
 * Why `unit` cannot look into (or take from) this, in words, or null if it can. A body is in reach from beside it, or
 * from beside another body searched with it (lootGroup).
 */
export function checkLoot(state: ZoneState, unit: Unit, spot: LootSpot | undefined): string | null {
  if (!spot) return "There is nothing there to search.";
  if (unit.side !== "hero" || unit.controller || unit.summon) return "Only your own hero can search it.";
  if (unit.down) return "Not while you are down.";
  if (inFight(state, unit.id)) return "Not in the middle of a fight: it will keep.";
  if (!lootGroup(state, spot).some((s) => hexDistance(unit.pos, s.pos) <= 1)) return "Go up to it first.";
  return null;
}

/**
 * Whether what is in a spot is everyone's, first come first served: a body or a chest. The spoils are each hero's
 * own. (So is a body or a chest on a map saved when those were too, if someone had looked into it by then: it has
 * shares in `loot` and nothing in `shared`, and is finished as it was begun. One nobody had looked into is shared.)
 */
export const sharedLoot = (spot: LootSpot): boolean => spot.kind !== "spoils" && (!!spot.shared || Object.keys(spot.loot).length === 0);

/** What `hero` would find in a spot now: what is left in a body or a chest, or of their own share of the spoils (their party's). Undefined: it has not been looked into yet. */
export const lootIn = (spot: LootSpot, hero: string): LootItem[] | undefined => (sharedLoot(spot) ? spot.shared : spot.loot[shareKey(spot, hero)]);

/** Whose share of a spot `hero` takes from: their party's, once it has been rolled with them in it, else their own. */
const shareKey = (spot: LootSpot, hero: string): string => spot.shareOf?.[hero] ?? hero;

/**
 * The key a hero's share of the spoils is kept under: their party's if they play in one, else their own. Once a
 * party's share is rolled, every hero of it on the map is written down as taking from it, so none of them rolls another.
 */
function shareFor(hero: Unit, spot: LootSpot): string {
  const known = spot.shareOf?.[hero.id];
  if (known) return known;
  if (spot.kind !== "spoils" || !hero.party) return hero.id;
  return hero.party;
}

/** What is in a spot, as `hero` finds it: rolled now if nobody has looked into a body or a chest before, or they have not looked at their share of the spoils. */
export function look(ctx: Ctx, hero: Unit, spot: LootSpot): LootItem[] {
  const shared = sharedLoot(spot);
  const key = shared ? hero.id : shareFor(hero, spot);
  const had = shared ? spot.shared : spot.loot[key];
  if (had) {
    if (!shared && key !== hero.id) (spot.shareOf ??= {})[hero.id] = key;
    return had;
  }
  const { options } = ctx.state;
  // Whose a piece of gear in it would be: the looker's, in a share of their own. In what is everyone's, one of the
  // players' heroes on the map as the dice have it, so that what is found is nothing to do with who looked first.
  const owner = shared ? (ctx.rng.pick(players(ctx.state)) ?? hero) : hero;
  const rolled =
    spot.kind === "body" ? rollBody(ctx.rng, spot.unit ?? "", spot.tier ?? 1, owner.kind, options)
    : spot.kind === "chest" ? rollChest(ctx.rng, CHEST_PAY[spot.chest ?? "chest"], owner.kind, options.tier)
    // A crate's is rolled as it breaks (crates.ts spill): there is nothing left to roll.
    : spot.kind === "crate" ? []
    : tidy(partyRollers(ctx, hero, key).flatMap((u) => rollSpoils(ctx.rng, u.kind, options)));
  const found = rolled.map((item, i) => ({ ...item, uid: i + 1 }));
  if (shared) spot.shared = found;
  else {
    spot.loot[key] = found;
    // A party's one share: each of them on the map now takes from it, whichever of them looks next.
    if (key !== hero.id) for (const u of players(ctx.state)) if (u.party === key) (spot.shareOf ??= {})[u.id] = key;
  }
  return found;
}

/**
 * Who a share of the spoils is rolled for, a portion each: `hero` alone for a share of their own; for a party's share
 * (`key`), as many of the party's heroes on the map as it has portions (partyPortions), `hero` first and the rest as
 * the dice have them.
 */
function partyRollers(ctx: Ctx, hero: Unit, key: string): Unit[] {
  if (key === hero.id) return [hero];
  const others = players(ctx.state).filter((u) => u.party === key && u.id !== hero.id);
  const out = [hero];
  const portions = partyPortions(others.length + 1);
  while (out.length < portions && others.length > 0) out.push(others.splice(Math.floor(ctx.rng.next() * others.length), 1)[0]);
  return out;
}

/**
 * Take from a spot: the thing with this `uid` (or, in a share of `hero`'s own, the `index`th), or with neither all
 * that is there. Out of a body or a chest it is gone for everyone, and whoever reaches for it next is told so. Gold,
 * materials and what there is to drink or throw go as one grant; each piece of gear, lodestone, blueprint or
 * furnishing past the first is a grant of its own. All of them to `hero`, and each thing once.
 */
export function take(ctx: Ctx, hero: Unit, spot: LootSpot, which: { index?: number; uid?: number } = {}): string | null {
  const shared = sharedLoot(spot);
  const there = look(ctx, hero, spot);
  const all = which.uid === undefined && which.index === undefined;
  // A place in the list names a thing only where nobody else can have changed the list.
  const one = which.uid !== undefined ? there.find((item) => item.uid === which.uid) : shared || which.index === undefined ? undefined : there[which.index];
  const taken = all ? [...there] : one ? [one] : [];
  if (taken.length === 0) {
    if (!shared) return all ? "There is nothing left in it for you." : "That is not there any more.";
    if (all) return "There is nothing left in it.";
    if (which.uid === undefined) return "That is not there any more.";
    return spot.gone?.[which.uid] === hero.id ? "You have taken that already." : "Someone else took that.";
  }
  const left = there.filter((item) => !taken.includes(item));
  if (shared) {
    spot.shared = left;
    for (const item of taken) if (item.uid !== undefined) (spot.gone ??= {})[item.uid] = hero.id;
  } else spot.loot[shareKey(spot, hero.id)] = left;
  const blank = (): Extract<ZoneEffect, { type: "grant" }> => ({ type: "grant", heroId: hero.id, xp: 0, resources: {} });
  const grants = [blank()];
  /** The first grant with nothing of this sort in it yet, or a fresh one. */
  const slot = (key: "item" | "stone" | "blueprint" | "furnishing") => {
    let g = grants.find((x) => x[key] === undefined || x[key] === null);
    if (!g) grants.push((g = blank()));
    return g;
  };
  const resources: Resources = grants[0].resources;
  for (const item of taken) {
    if (item.t === "gold") grants[0].gold = (grants[0].gold ?? 0) + item.n;
    else if (item.t === "res") resources[item.kind] = (resources[item.kind] ?? 0) + item.n;
    else if (item.t === "use") {
      const items: Partial<Record<Throwable, number>> = (grants[0].items ??= {});
      items[item.kind] = (items[item.kind] ?? 0) + item.n;
      // In the pack at once, on the map as in the bag.
      hero.items[item.kind] = (hero.items[item.kind] ?? 0) + item.n;
    } else if (item.t === "gear") slot("item").item = item.item;
    else if (item.t === "stone") slot("stone").stone = item.stone;
    else if (item.t === "blueprint") slot("blueprint").blueprint = item.id;
    else slot("furnishing").furnishing = item.grant;
  }
  ctx.effects.push(...grants);
  ctx.events.push({ t: "took", id: hero.id, spot: spot.id, items: taken });
  clearEmptied(ctx, [spot]);
  return null;
}

/** Of `spots`, the bodies with nothing left on them are cleared away, where the map has no room for the dead (clearsLooted). */
export function clearEmptied(ctx: Ctx, spots: readonly LootSpot[]): void {
  if (!clearsLooted(ctx.state.options)) return;
  for (const spot of spots) {
    if (spot.kind !== "body" || !spot.shared || spot.shared.length > 0) continue;
    ctx.state.loot = (ctx.state.loot ?? []).filter((s) => s !== spot);
    ctx.events.push({ t: "cleared_body", spot: spot.id, pos: { q: spot.pos.q, r: spot.pos.r } });
  }
}

/**
 * Whether a map clears a body away once nothing is left on it: a ship's deck, where the dead are put over the side
 * (they would stand in the way of her guns and stations). Elsewhere the fallen lie where they fell.
 */
export const clearsLooted = (options: Pick<ZoneState["options"], "voyage">): boolean => !!options.voyage;

/** Whether anything on the map is still to be opened. */
export const unopened = (state: Pick<ZoneState, "map">): number => state.map.pois.filter((p) => p.kind === "cache" && !p.cleared).length;

/**
 * Whether a map is cleared: no enemy left on it. A delve into the caves is there for its chests as much as its
 * fights, so it is cleared only once the last of those is open too; anywhere else a chest left shut is the
 * party's own loss.
 */
export const zoneCleared = (state: Pick<ZoneState, "map" | "units" | "options" | "voyage">): boolean =>
  // A voyage is cleared when the ship is through its stretch of sea, and not before, however quiet the deck is.
  state.options.voyage ? state.voyage?.outcome === "through" : !state.units.some((u) => u.side === "enemy") && (!state.options.delve || unopened(state) === 0);

/**
 * What is left to take on the map for `hero`: the bodies and chests that still hold anything, and the spoils while
 * their own share is untaken (what has not been looked into counts).
 */
export const unlooted = (state: Pick<ZoneState, "loot">, hero: string): number => (state.loot ?? []).filter((s) => (lootIn(s, hero)?.length ?? 1) > 0).length;

/** What a client is sent of the loot: every spot, with what is everyone's in it as it stands, and of the shares in it only `you`'s own (or, given several, each of theirs). */
export function lootFor(state: Pick<ZoneState, "loot">, you: string | readonly string[]): LootSpot[] | undefined {
  const whose = typeof you === "string" ? [you] : you;
  return state.loot?.map((s) => {
    const { shareOf: _shareOf, ...rest } = s;
    // A party's share is sent with which of them it is for; nobody else's is sent at all.
    const keys = [...new Set(whose.map((id) => shareKey(s, id)))].filter((k) => s.loot[k]);
    const mapped = whose.filter((id) => s.shareOf?.[id]);
    return { ...rest, loot: Object.fromEntries(keys.map((k) => [k, s.loot[k]])), ...(mapped.length > 0 ? { shareOf: Object.fromEntries(mapped.map((id) => [id, s.shareOf![id]])) } : {}) };
  });
}
