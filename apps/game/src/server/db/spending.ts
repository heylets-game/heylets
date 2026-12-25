// Spending gold and materials in D1, all or nothing, out of the whole party's packs (payStatements, purse.ts),
// and what a hut's owner spends them on: a furnishing crafted or bought, one
// sold back to the stall, and a bigger hut.

import {
  FURNISHINGS,
  HARBOR_XP,
  HUT_TIERS,
  RESOURCE_KINDS,
  buyFurnitureProblem,
  craftProblem,
  displacedFurnishings,
  furnitureSellPrice,
  nextHutTier,
  sellFurnitureProblem,
  upgradeProblem,
  type HutSummary,
  type Resources,
} from "@heylets/world";
import { prepareXp, xpOutcome, type XpResult } from "../harbor-xp";
import { partyGold, purseOf, shareCost, type Cost, type Share } from "../purse";
import { getCharacter } from "./characters";
import { getHut } from "./huts";
import { usedSql } from "./inventory";
import { homeCrewSql, inHomeSql, newFurnishingCrewSql, now } from "./rows";

// ---------- huts: spending gold and materials ----------

/**
 * Statements that take a price from the heroes who pay it (`shares`, as `splitCost` in purse.ts has it: the hero acting
 * first, ?1 in `alsoIf`), all or nothing. The first checks every hero's part (and `alsoIf`, if given) and takes the
 * first hero's gold; each one after it runs only if the one before it changed a row. Follow them with whatever is
 * being paid for, guarded by `changes() > 0` in the same way, and run the lot as one batch: either everything happens
 * or nothing does. `alsoIf` may be `changes() > 0` itself, to pay only if the statement before it did something.
 *
 * Build on `payStatements`, which splits the price over the party, rather than calling this alone. Amounts, kinds and
 * `alsoIf` are inlined, so they must come from the catalogue, never from a request.
 */
export function spendStatements(db: D1Database, all: readonly Share[], alsoIf = "1"): D1PreparedStatement[] {
  const amount = (n: number | undefined) => Math.max(0, Math.floor(n ?? 0));
  const kinds = (s: Share) => RESOURCE_KINDS.filter((k) => amount(s.resources[k]) > 0);
  const items = (s: Share) => Object.entries(s.items).filter(([, n]) => amount(n) > 0);
  // Only heroes who pay something are bound (one bound and never used is an error), but always the first: ?1.
  const shares = all.filter((s, i) => i === 0 || amount(s.gold) > 0 || kinds(s).length > 0 || items(s).length > 0);
  const text = (kind: string) => `'${kind.replace(/'/g, "''")}'`;
  // Every hero is bound in the first statement, the hero acting as ?1; each statement after it binds only its own.
  const enough = shares.flatMap((s, i) => {
    const who = `?${i + 1}`;
    return [
      ...(i > 0 && amount(s.gold) > 0 ? [`COALESCE((SELECT gold FROM characters WHERE player_id = ${who} AND status = 'active'), 0) >= ${amount(s.gold)}`] : []),
      ...kinds(s).map((k) => `COALESCE((SELECT qty FROM resources WHERE player_id = ${who} AND kind = '${k}'), 0) >= ${amount(s.resources[k])}`),
      ...items(s).map(([k, n]) => `COALESCE((SELECT qty FROM consumables WHERE player_id = ${who} AND kind = ${text(k)}), 0) >= ${amount(n)}`),
    ];
  });
  const [first, ...rest] = shares;
  const price = amount(first.gold);
  const takes = (s: Share, gold: boolean) => [
    ...(gold && amount(s.gold) > 0 ? [db.prepare(`UPDATE characters SET gold = gold - ${amount(s.gold)} WHERE player_id = ? AND changes() > 0`).bind(s.id)] : []),
    ...kinds(s).map((k) => db.prepare(`UPDATE resources SET qty = qty - ${amount(s.resources[k])} WHERE player_id = ? AND kind = '${k}' AND changes() > 0`).bind(s.id)),
    ...items(s).map(([k, n]) => db.prepare(`UPDATE consumables SET qty = qty - ${amount(n)} WHERE player_id = ? AND kind = ${text(k)} AND changes() > 0`).bind(s.id)),
  ];
  return [
    db
      .prepare(`UPDATE characters SET gold = gold - ${price} WHERE player_id = ?1 AND status = 'active' AND gold >= ${price} AND ${["(" + alsoIf + ")", ...enough].join(" AND ")}`)
      .bind(...shares.map((s) => s.id)),
    ...takes(first, false),
    ...rest.flatMap((s) => takes(s, true)),
  ];
}

/** A hero's id or a stack's kind, written into SQL as text. They are ours (ids from the database, kinds from the catalogue), never a request's. */
const sqlText = (v: string) => `'${v.replace(/'/g, "''")}'`;

/**
 * SQL that is true while every hero still holds their share of a price (ids written in as text): for a statement that
 * decides something is paid for before it is taken, as an errand's claim does. Follow it with `takeSharesStatements`.
 */
export function sharesHeldSql(shares: readonly Share[]): string {
  const parts = shares.flatMap((s) => {
    const who = sqlText(s.id);
    return [
      ...(s.gold > 0 ? [`COALESCE((SELECT gold FROM characters WHERE player_id = ${who} AND status = 'active'), 0) >= ${Math.floor(s.gold)}`] : []),
      ...RESOURCE_KINDS.filter((k) => (s.resources[k] ?? 0) > 0).map((k) => `COALESCE((SELECT qty FROM resources WHERE player_id = ${who} AND kind = '${k}'), 0) >= ${Math.floor(s.resources[k]!)}`),
      ...Object.entries(s.items).filter(([, n]) => n > 0).map(([k, n]) => `COALESCE((SELECT qty FROM consumables WHERE player_id = ${who} AND kind = ${sqlText(k)}), 0) >= ${Math.floor(n)}`),
    ];
  });
  return parts.length > 0 ? parts.join(" AND ") : "1";
}

/** Statements that take each hero's share, each only while `guard` (SQL on the hero acting, ?1) holds: what `sharesHeldSql` checked. */
export function takeSharesStatements(db: D1Database, playerId: string, shares: readonly Share[], guard: string): D1PreparedStatement[] {
  return shares.flatMap((s) => [
    ...(s.gold > 0 ? [db.prepare(`UPDATE characters SET gold = gold - ${Math.floor(s.gold)} WHERE player_id = ?2 AND gold >= ${Math.floor(s.gold)} AND ${guard}`).bind(playerId, s.id)] : []),
    ...RESOURCE_KINDS.filter((k) => (s.resources[k] ?? 0) > 0).map((k) => {
      const n = Math.floor(s.resources[k]!);
      return db.prepare(`UPDATE resources SET qty = qty - ${n} WHERE player_id = ?2 AND kind = '${k}' AND qty >= ${n} AND ${guard}`).bind(playerId, s.id);
    }),
    ...Object.entries(s.items).filter(([, n]) => n > 0).map(([k, n]) =>
      db.prepare(`UPDATE consumables SET qty = qty - ${Math.floor(n)} WHERE player_id = ?2 AND kind = ${sqlText(k)} AND qty >= ${Math.floor(n)} AND ${guard}`).bind(playerId, s.id),
    ),
  ]);
}

/**
 * Statements that take `cost` from `playerId`'s party (purse.ts), all or nothing, as `spendStatements` says. `extra`:
 * materials earlier statements of the same batch put in the hero's own pack (shareCost).
 */
export async function payStatements(db: D1Database, playerId: string, cost: Cost, alsoIf = "1", extra?: Resources): Promise<D1PreparedStatement[]> {
  return spendStatements(db, await shareCost(db, playerId, cost, extra), alsoIf);
}

/**
 * A statement that fails its whole batch, so that nothing in it is written, unless the statement before it changed a
 * row. Put it after a price (payStatements) when what is being paid for is many statements that could not each be
 * guarded with `changes() > 0`. The batch then throws: ask again what they hold to say why (goldRefusal).
 */
export function orNothing(db: D1Database): D1PreparedStatement {
  // SQLite has no way to raise an error outside a trigger, but reading text that is not JSON as JSON is one.
  return db.prepare("SELECT json(CASE WHEN changes() > 0 THEN '1' ELSE 'not paid' END)");
}

/** Why `playerId`'s party (purse.ts) cannot pay `gold` as things stand, in words, or null if they can. */
export async function goldRefusal(db: D1Database, playerId: string, gold: number): Promise<string | null> {
  const have = await partyGold(db, playerId);
  return have >= gold ? null : `That costs ${gold} gold, and you have ${have}.`;
}

/**
 * Statements that sell `goods` (materials, and consumables by kind) out of `playerId`'s party's packs for `gold`, which
 * goes to the hero selling: the goods are taken as a price is (payStatements, the hero selling first, then the rest of
 * the party), and the gold given only if they were. Run them as one batch; its first result has changes only if the
 * sale went through. `alsoIf` and the amounts are inlined, as payStatements says: from the catalogue, never a request.
 */
export async function sellFromPartyStatements(db: D1Database, playerId: string, goods: Resources, gold: number, alsoIf = "1", items?: Cost["items"]): Promise<D1PreparedStatement[]> {
  return [
    ...(await payStatements(db, playerId, { resources: goods, items }, alsoIf)),
    db.prepare("UPDATE characters SET gold = gold + ?2 WHERE player_id = ?1 AND status = 'active' AND changes() > 0").bind(playerId, gold),
  ];
}

/** Sell `goods` out of the party's packs for `gold` now (sellFromPartyStatements). True when it went through. */
export async function sellFromParty(db: D1Database, playerId: string, goods: Resources, gold: number): Promise<boolean> {
  const [first] = await db.batch(await sellFromPartyStatements(db, playerId, goods, gold));
  return first.meta.changes > 0;
}

/** What the owner has to build with at home: the pack's materials and everything in the hut's containers. */
export function atHome(hut: Pick<HutSummary, "resources" | "stash">): Resources {
  const all: Resources = { ...hut.resources };
  for (const s of hut.stash) all[s.kind] = (all[s.kind] ?? 0) + s.qty;
  return all;
}

/** What the owner and their party have to build with: every pack's materials (purseOf) and everything in the owner's hut's containers. */
export async function atHomeWithParty(db: D1Database, playerId: string, hut: Pick<HutSummary, "stash">): Promise<{ gold: number; resources: Resources }> {
  const purse = await purseOf(db, playerId);
  return { gold: purse.gold, resources: atHome({ resources: purse.resources, stash: hut.stash }) };
}

/**
 * Statements that bring out of the hut's containers whatever of `need` the
 * pack is short of, to run ahead of the price in the same batch, and what
 * they bring (the price's `extra`: the rest of the party pays what is still
 * short). Each stack only moves if it still held that many; the spend checks
 * the pack again, so a stack that went elsewhere just leaves the cost unpaid.
 */
function drawFromChests(db: D1Database, playerId: string, need: Resources, hut: Pick<HutSummary, "resources" | "stash">): { statements: D1PreparedStatement[]; drawn: Resources } {
  const out: D1PreparedStatement[] = [];
  const drawn: Resources = {};
  for (const k of RESOURCE_KINDS) {
    let short = (need[k] ?? 0) - (hut.resources[k] ?? 0);
    for (const stack of hut.stash) {
      if (short <= 0) break;
      if (stack.kind !== k || stack.qty <= 0) continue;
      const take = Math.min(stack.qty, short);
      short -= take;
      drawn[k] = (drawn[k] ?? 0) + take;
      out.push(
        db.prepare("UPDATE stash SET qty = qty - ?4 WHERE furnishing_id = ?1 AND player_id = ?2 AND kind = ?3 AND qty >= ?4").bind(stack.containerId, playerId, k, take),
        db
          .prepare("INSERT INTO resources (player_id, kind, qty) SELECT ?1, ?2, ?3 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + excluded.qty")
          .bind(playerId, k, take),
      );
    }
  }
  if (out.length) out.push(db.prepare("DELETE FROM stash WHERE player_id = ? AND qty <= 0").bind(playerId));
  return { statements: out, drawn };
}

/** Statements that pay `cost` out of the owner's pack, then their hut's containers, then their party's packs, all or nothing. */
async function payAtHome(db: D1Database, playerId: string, cost: Cost, hut: Pick<HutSummary, "resources" | "stash">, alsoIf = "1"): Promise<D1PreparedStatement[]> {
  const chests = drawFromChests(db, playerId, cost.resources ?? {}, hut);
  return [...chests.statements, ...(await payStatements(db, playerId, cost, alsoIf, chests.drawn))];
}

/** A new furnishing into storage (the hut of the world they are in now; a boat, every world's), but only if the statement before it in the batch changed a row. */
export function paidFurnishingStatement(db: D1Database, playerId: string, defId: string): D1PreparedStatement {
  return db
    .prepare(`INSERT INTO furnishings (player_id, def_id, label, meta_json, created_at, crew_id) SELECT ?1, ?2, ?3, '{}', ?4, ${newFurnishingCrewSql("?1", "?2")} WHERE changes() > 0`)
    .bind(playerId, defId, FURNISHINGS[defId].name, now());
}

/** Craft a furnishing from materials. Returns an error message, or null once it is in storage. */
export async function craftFurnishing(db: D1Database, playerId: string, defId: string): Promise<string | { xp?: XpResult }> {
  const [c, hut] = await Promise.all([getCharacter(db, playerId), getHut(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  // Crafting is done at home, so what is in the chests counts as well as what is in the pack.
  // So do the packs of the rest of the party.
  const problem = craftProblem(defId, hut.blueprints, (await atHomeWithParty(db, playerId, hut)).resources, hut.tier);
  if (problem) return problem;
  const xp = await prepareXp(db, playerId, HARBOR_XP.craft);
  const recipe = FURNISHINGS[defId].recipe!;
  const made = [...(await payAtHome(db, playerId, { resources: recipe }, hut)), paidFurnishingStatement(db, playerId, defId)];
  const res = await db.batch([...made, ...(xp?.statements() ?? [])]);
  // The materials went elsewhere between the check and the batch: nothing was spent.
  return res[made.length - 1].meta.changes > 0 ? { xp: xpOutcome(xp, res) } : "You no longer have the materials for that.";
}

/** Buy a furnishing at the market stall. The price is the catalogue's; the client names only the piece. */
export async function buyFurniture(db: D1Database, playerId: string, defId: string): Promise<string | null> {
  const [c, hut] = await Promise.all([getCharacter(db, playerId), db.prepare(`SELECT tier FROM huts WHERE player_id = ?1 AND crew_id = ${homeCrewSql("?1")}`).bind(playerId).first<{ tier: number }>()]);
  if (c?.status !== "active") return "Create a character first.";
  // The biggest pieces wait for a bigger hut (a player with no hut yet has a Shack's worth of room).
  const problem = buyFurnitureProblem(defId, await partyGold(db, playerId), hut?.tier ?? 1);
  if (problem) return problem;
  const res = await db.batch([...(await payStatements(db, playerId, { gold: FURNISHINGS[defId].price! })), paidFurnishingStatement(db, playerId, defId)]);
  return res[res.length - 1].meta.changes > 0 ? null : "Not enough gold.";
}

/**
 * Sell a stored piece of furniture back to the market stall, for half what
 * the stall charges for it (furnitureSellPrice). Returns the gold paid, or an
 * error. The piece and the gold move in one batch: the delete re-checks that
 * it is still in storage, empty, with nothing on it or hung on it, and the
 * gold is only paid if the delete went through.
 */
export async function sellFurniture(db: D1Database, playerId: string, furnishingId: unknown): Promise<number | string> {
  const id = Number(furnishingId);
  if (!Number.isSafeInteger(id)) return "You do not own that.";
  const c = await getCharacter(db, playerId);
  if (c?.status !== "active") return "Create a character first.";
  const row = await db
    .prepare(
      `SELECT def_id AS defId, q, in_id AS inId, meta_json AS meta, ${usedSql("?2")} + (SELECT COUNT(*) FROM furnishings WHERE on_id = ?2 AND player_id = ?1) AS used
       FROM furnishings WHERE id = ?2 AND player_id = ?1 AND ${inHomeSql(homeCrewSql("?1"))}`,
    )
    .bind(playerId, id)
    .first<{ defId: string; q: number | null; inId: number | null; meta: string | null; used: number }>();
  const fish = row ? ((JSON.parse(row.meta || "{}") as { fish?: unknown }).fish ?? null) : null;
  const problem = sellFurnitureProblem(row ? { defId: row.defId, q: row.q, inId: row.inId, fish } : undefined, row?.used ?? 0);
  if (problem) return problem;
  const gold = furnitureSellPrice(row!.defId)!;
  const [gone] = await db.batch([
    db
      .prepare(
        `DELETE FROM furnishings WHERE id = ?2 AND player_id = ?1 AND q IS NULL AND in_id IS NULL AND def_id = ?3
           AND ${usedSql("?2")} = 0
           AND NOT EXISTS (SELECT 1 FROM furnishings WHERE on_id = ?2 AND player_id = ?1)
           AND NOT EXISTS (SELECT 1 FROM fish WHERE furnishing_id = ?2 AND player_id = ?1)`,
      )
      .bind(playerId, id, row!.defId),
    db.prepare("UPDATE characters SET gold = gold + ?2 WHERE player_id = ?1 AND status = 'active' AND changes() > 0").bind(playerId, gold),
  ]);
  return gone.meta.changes > 0 ? gold : "That has already changed. Try again.";
}

/**
 * Make the player's hut one tier bigger. Returns an error message, or the new
 * tier. Furniture the new room has no place for goes back to storage in the
 * same batch (growing never displaces anything, but the rule is kept here so
 * a change to the room shapes cannot strand a piece inside a wall).
 */
export async function upgradeHut(db: D1Database, playerId: string): Promise<string | { tier: number }> {
  const [c, hut] = await Promise.all([getCharacter(db, playerId), getHut(db, playerId)]);
  if (c?.status !== "active") return "Create a character first.";
  const have = await atHomeWithParty(db, playerId, hut);
  const problem = upgradeProblem(hut.tier, have.gold, have.resources);
  if (problem) return problem;
  const next = nextHutTier(hut.tier)!;
  // The tier is checked again inside the batch, so two requests at once cannot both pay.
  // The hut of the world they are in now, and they must be in one.
  const here = `player_id = ?1 AND crew_id = ${homeCrewSql("?1")}`;
  const stillThisTier = `${homeCrewSql("?1")} != '' AND COALESCE((SELECT tier FROM huts WHERE ${here}), ${HUT_TIERS[0].tier}) = ${Math.floor(hut.tier)}`;
  const spend = await payAtHome(db, playerId, { gold: next.gold, resources: next.resources }, hut, stillThisTier);
  const res = await db.batch([
    ...spend,
    db
      .prepare(`INSERT INTO huts (player_id, crew_id, tier) SELECT ?1, ${homeCrewSql("?1")}, ?2 WHERE changes() > 0 ON CONFLICT(player_id, crew_id) DO UPDATE SET tier = ?2`)
      .bind(playerId, next.tier),
    ...displacedFurnishings(next.tier, hut.furnishings).map((f) =>
      db.prepare(`UPDATE furnishings SET q = NULL, r = NULL, on_id = NULL WHERE id = ?1 AND player_id = ?2 AND (SELECT tier FROM huts WHERE player_id = ?2 AND crew_id = ${homeCrewSql("?2")}) = ?3`).bind(f.id, playerId, next.tier),
    ),
  ]);
  return res[spend.length].meta.changes > 0 ? { tier: next.tier } : "You no longer have what that costs.";
}
