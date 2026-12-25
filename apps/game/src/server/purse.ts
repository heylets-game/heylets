// The party's purse: what a player's party (party.ts) has between them to spend. Every hero of it keeps their own gold,
// materials and charters, but whatever any of them pays for (a shop, the hut, a workshop, the well, the ferry, a
// trade, a bet...) is paid out of all of them together: the hero acting first, then the rest of the party, oldest
// first, each giving what they have until the cost is met.
//
// A cost is split up here (`splitCost`) and paid by `spendStatements` (db/spending.ts) in one all-or-nothing batch:
// its first statement checks every hero's part still stands, and each one after it runs only if the one before did.
// `payStatements` does both: it is what anything that spends gold, materials or charters should build on, and
// `purseOf` what it should check a price against first, and show as what there is to spend.

import { RESOURCE_KINDS, type ResourceKind, type Resources } from "@heylets/world";
import { partyOf } from "./party";

/** What something costs: gold, materials, and stacks from the consumables table (charters, to drink or to throw) by kind. */
export interface Cost {
  gold?: number;
  resources?: Resources;
  items?: Readonly<Record<string, number>>;
}

/** What one hero of the party holds of what a cost could take, or pays of it. */
export interface Share {
  id: string;
  gold: number;
  resources: Resources;
  items: Record<string, number>;
}

/** What a party has between them: every hero's holdings summed. */
export type Purse = Omit<Share, "id">;

const whole = (n: number | undefined): number => Math.max(0, Math.floor(n ?? 0));

/**
 * Who pays what of `cost`, out of these holdings (the hero acting first, then the rest in the order they give): each in
 * turn gives what they have of each thing until it is met. Only heroes who pay something are listed, but the first of
 * the holdings always is (they pay the price's first statement). Null if they have not enough between them.
 */
export function splitCost(holdings: readonly Share[], cost: Cost): Share[] | null {
  if (holdings.length === 0) return null;
  const shares: Share[] = holdings.map((h) => ({ id: h.id, gold: 0, resources: {}, items: {} }));
  let gold = whole(cost.gold);
  for (let i = 0; i < holdings.length && gold > 0; i++) {
    const take = Math.min(gold, whole(holdings[i].gold));
    shares[i].gold = take;
    gold -= take;
  }
  if (gold > 0) return null;
  for (const k of RESOURCE_KINDS) {
    let left = whole(cost.resources?.[k]);
    for (let i = 0; i < holdings.length && left > 0; i++) {
      const take = Math.min(left, whole(holdings[i].resources[k]));
      if (take > 0) shares[i].resources[k] = take;
      left -= take;
    }
    if (left > 0) return null;
  }
  for (const [kind, n] of Object.entries(cost.items ?? {})) {
    let left = whole(n);
    for (let i = 0; i < holdings.length && left > 0; i++) {
      const take = Math.min(left, whole(holdings[i].items[kind]));
      if (take > 0) shares[i].items[kind] = (shares[i].items[kind] ?? 0) + take;
      left -= take;
    }
    if (left > 0) return null;
  }
  const pays = (s: Share) => s.gold > 0 || Object.keys(s.resources).length > 0 || Object.keys(s.items).length > 0;
  return shares.filter((s, i) => i === 0 || pays(s));
}

/** The whole of a cost, as one hero's share of it. */
export const wholeCost = (id: string, cost: Cost): Share => ({
  id,
  gold: whole(cost.gold),
  resources: Object.fromEntries(RESOURCE_KINDS.filter((k) => whole(cost.resources?.[k]) > 0).map((k) => [k, whole(cost.resources![k])])),
  items: Object.fromEntries(Object.entries(cost.items ?? {}).filter(([, n]) => whole(n) > 0).map(([k, n]) => [k, whole(n)])),
});

/** The heroes whose holdings pay for what `playerId` buys: themselves first, then the rest of their party (partyOf). */
export async function purseHeroes(db: D1Database, playerId: string): Promise<string[]> {
  return [playerId, ...(await partyOf(db, playerId))];
}

/**
 * What each hero of `playerId`'s party holds that a cost could take, the hero acting first: their gold, their materials,
 * and of the consumables table the kinds in `items` (all of them if it is "all"). A hero with no active character holds nothing.
 */
export async function holdingsOf(db: D1Database, playerId: string, items: readonly string[] | "all" = []): Promise<Share[]> {
  const ids = await purseHeroes(db, playerId);
  const marks = ids.map((_, i) => `?${i + 1}`).join(", ");
  const kinds = items === "all" ? [] : [...new Set(items)];
  const [gold, res, held] = await Promise.all([
    db.prepare(`SELECT player_id AS id, gold FROM characters WHERE status = 'active' AND player_id IN (${marks})`).bind(...ids).all<{ id: string; gold: number }>(),
    db.prepare(`SELECT player_id AS id, kind, qty FROM resources WHERE qty > 0 AND player_id IN (${marks})`).bind(...ids).all<{ id: string; kind: ResourceKind; qty: number }>(),
    items === "all" || kinds.length > 0
      ? db
          .prepare(
            `SELECT player_id AS id, kind, qty FROM consumables WHERE qty > 0 AND player_id IN (${marks})${
              items === "all" ? "" : ` AND kind IN (${kinds.map((_, i) => `?${ids.length + i + 1}`).join(", ")})`
            }`,
          )
          .bind(...ids, ...kinds)
          .all<{ id: string; kind: string; qty: number }>()
      : Promise.resolve({ results: [] as { id: string; kind: string; qty: number }[] }),
  ]);
  return ids.map((id) => {
    const share: Share = { id, gold: gold.results.find((r) => r.id === id)?.gold ?? 0, resources: {}, items: {} };
    for (const r of res.results) if (r.id === id) share.resources[r.kind] = r.qty;
    for (const r of held.results) if (r.id === id) share.items[r.kind] = r.qty;
    return share;
  });
}

/** Holdings summed: what the party has between them. */
export function totalOf(holdings: readonly Share[]): Purse {
  const out: Purse = { gold: 0, resources: {}, items: {} };
  for (const h of holdings) {
    out.gold += h.gold;
    for (const [k, n] of Object.entries(h.resources) as [ResourceKind, number][]) out.resources[k] = (out.resources[k] ?? 0) + n;
    for (const [k, n] of Object.entries(h.items)) out.items[k] = (out.items[k] ?? 0) + n;
  }
  return out;
}

/** Shares of several prices put together: one for each hero, of all they pay. */
export function sumShares(shares: readonly Share[]): Share[] {
  return [...new Set(shares.map((s) => s.id))].map((id) => ({ id, ...totalOf(shares.filter((s) => s.id === id)) }));
}

/** What `playerId`'s party has between them to spend: gold, materials, and the consumables of `items` (or "all"). */
export async function purseOf(db: D1Database, playerId: string, items: readonly string[] | "all" = []): Promise<Purse> {
  return totalOf(await holdingsOf(db, playerId, items));
}

/** The gold `playerId`'s party has between them. */
export async function partyGold(db: D1Database, playerId: string): Promise<number> {
  return (await purseOf(db, playerId)).gold;
}

/**
 * Who pays what of `cost` when `playerId` buys something: split over their party as it stands now. `extra` is what the
 * hero acting will have more of by the time the price is taken (moved into their pack earlier in the same batch, as
 * the hut's chests are), and counts as theirs. If the party has not enough, the whole cost falls on the hero acting,
 * so the batch it goes into finds it unpaid and does nothing.
 */
export async function shareCost(db: D1Database, playerId: string, cost: Cost, extra: Resources = {}): Promise<Share[]> {
  const holdings = await holdingsOf(db, playerId, Object.keys(cost.items ?? {}));
  for (const [k, n] of Object.entries(extra) as [ResourceKind, number][]) holdings[0].resources[k] = (holdings[0].resources[k] ?? 0) + n;
  return splitCost(holdings, cost) ?? [wholeCost(playerId, cost)];
}
