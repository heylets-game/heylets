// The apothecary and the smithy in D1: making potions and flasks for the
// pack, what the apothecary sells from his own stock for gold with the prices
// a customer talked him down to (the foot of this file), and the smith's work:
// raising a piece's rarity and making one to order. The galley has only its
// room: whether it is built.
//
// The rules (recipes, costs, the smith's prices) live in packages/world/src/apothecary.ts
// and smithy.ts. Each purchase here is one batch built on `spendStatements`:
// the gold and materials are taken, and the flask, the raised piece or the made one is written,
// together or not at all. The checks are made again inside the batch, so two
// requests at once cannot both pay for the same thing.

import type { Stats } from "@heylets/core";
import {
  APOTHECARY_PROJECT,
  FLASK_RECIPES,
  GALLEY_PROJECT,
  KEEPER_PLACES,
  flaskYield,
  SHELF_DAILY,
  SMITHY_PROJECT,
  THROWABLES,
  THROWABLE_KINDS,
  addedSlots,
  carryProblem,
  craftCost,
  craftItem,
  flaskProblem,
  gatherDay,
  gearColumns,
  haggleAsk,
  haggleChances,
  haggleLine,
  haggleOutcome,
  haggledPrice,
  isKeeperShop,
  itemCells,
  makeRng,
  ownedTier,
  raisedRarity,
  shelfKey,
  shelfPrice,
  smithyCraftProblem,
  smithyUpgradeProblem,
  upgradeCost,
  upgradeRarity,
  type Deal,
  type HaggleAsk,
  type ItemDef,
  type ItemKind,
  type KeeperShop,
  type Rarity,
  type Resources,
  type Slot,
  type SmithyCost,
  type CarryState,
  type Throwable,
  type Traits,
  HARBOR_XP,
} from "@heylets/world";
import { consumablesOf, type Consumables } from "./consumables";
import { prepareXp, xpOutcome, type XpResult } from "./harbor-xp";
import { carryState, crewFor, getCharacter, getItem, packHasRoomSql, paidItemStatement, payStatements, rowToItem, type InventoryRow } from "./db";
import { builtProjectIds, projectStock } from "./projects";

async function crewBuilt(db: D1Database, playerId: string, projectId: string): Promise<boolean> {
  const crew = await crewFor(db, playerId);
  return !!crew && (await builtProjectIds(db, crew.id)).includes(projectId);
}

async function holdings(db: D1Database, playerId: string): Promise<{ gold: number; resources: Resources }> {
  const { gold = 0, ...resources } = await projectStock(db, playerId);
  return { gold, resources };
}

// ---------- the apothecary ----------

export interface ApothecaryView {
  built: boolean;
  gold: number;
  resources: Resources;
  /** The potions, flasks and bombs already in the pack, and how full the pack is: the first of a kind needs a square. */
  carried: Consumables;
  carry: CarryState | null;
  /** What the apothecary sells ready-made, for gold. */
  wares: KeeperWare[];
  /** The chance, in percent, that he agrees to each ask from this hero. */
  chances: Record<HaggleAsk, number>;
}

/** The tier a hero's gear puts them at (ownedTier): all they own, worn, carried or stored. */
async function customerTier(db: D1Database, playerId: string): Promise<number> {
  const rows = await db.prepare("SELECT slot, MAX(tier) AS tier FROM inventory WHERE player_id = ? GROUP BY slot").bind(playerId).all<{ slot: Slot; tier: number }>();
  return ownedTier(rows.results);
}

export async function apothecaryView(db: D1Database, playerId: string): Promise<ApothecaryView> {
  const day = dealDay();
  const [tier, built, held, carried, carry, c, deals] = await Promise.all([
    customerTier(db, playerId),
    crewBuilt(db, playerId, APOTHECARY_PROJECT),
    holdings(db, playerId),
    consumablesOf(db, playerId),
    carryState(db, playerId),
    getCharacter(db, playerId),
    dealsOf(db, playerId, "apothecary", day),
  ]);
  const wares = THROWABLE_KINDS.map((kind): KeeperWare => {
    const key = shelfKey(kind);
    const row = deals.get(key);
    const qty = flaskYield(kind);
    const list = shelfPrice(kind, tier);
    const price = haggledPrice(list, row?.pct ?? 0);
    const left = Math.max(0, SHELF_DAILY - (row?.bought ?? 0));
    const problem = !built ? "The crew has not built the apothecary yet."
      : left <= 0 ? `That is all the ${THROWABLES[kind].name.toLowerCase()}s he will sell you today.`
      : held.gold < price ? "Not enough gold."
      : carry ? carryProblem(carry, addedSlots(carried[kind] ?? 0, qty)) : null;
    return { key, goods: { kind: "flask", flask: kind, qty }, list, price, deal: dealOf(row), left, problem };
  });
  return { built, gold: held.gold, resources: held.resources, carried, carry, wares, chances: haggleChances(c?.class_id ?? "") };
}

/**
 * Make one potion, flask or bomb and put it in the pack. Returns an error message, or what it earned.
 * The materials are taken and the pack gains one in a single batch, which checks again that the
 * materials are there and (for the first of a kind, which takes a square) that the pack has the room.
 */
export async function brewFlask(db: D1Database, playerId: string, kind: string): Promise<string | { xp?: XpResult }> {
  const view = await apothecaryView(db, playerId);
  const problem = flaskProblem(kind, view);
  if (problem) return problem;
  const k = kind as Throwable;
  const made = flaskYield(k);
  const squares = addedSlots(view.carried[k] ?? 0, made);
  const spend = await payStatements(db, playerId, { resources: FLASK_RECIPES[k] }, squares > 0 && view.carry ? packHasRoomSql(view.carry.limit, squares) : "1");
  const xp = await prepareXp(db, playerId, HARBOR_XP.brew);
  const res = await db.batch([
    ...spend,
    db.prepare("INSERT INTO consumables (player_id, kind, qty) SELECT ?1, ?2, ?3 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + ?3").bind(playerId, k, made),
    ...(xp?.statements() ?? []),
  ]);
  return res[spend.length].meta.changes > 0 ? { xp: xpOutcome(xp, res) } : "You no longer have what that takes, or the room in your pack for it.";
}

// ---------- the smithy ----------

/** One piece of the hero's equipment as the smith sees it: what it is, and what raising its rarity would take. */
export interface SmithyItem {
  id: number;
  name: string;
  /** Weapon id or base id: what it is. */
  ref: string;
  kind: ItemKind;
  slot: Slot;
  icon: string;
  rarity: Rarity;
  tier: number;
  statBonus: Partial<Stats>;
  traits?: Traits;
  equipped: boolean;
  /** True once its rarity has been raised: it can be done only once. */
  rarityRaised: boolean;
  /** The rarity it would be raised to, or null if it can't be. */
  next: Rarity | null;
  /** What raising it costs, or null if it can't be. */
  cost: SmithyCost | null;
  /** Why it can't be raised right now (smithyUpgradeProblem), or null. */
  problem: string | null;
}

export interface SmithyView {
  built: boolean;
  gold: number;
  resources: Resources;
  /** The highest tier the hero may ask the smith to craft: their island tier, at least 1. */
  heroTier: number;
  /** Every piece of equipment the hero has with them, worn or in the pack, of every slot. Gear in the hut's storage is left at home. */
  items: SmithyItem[];
}

export async function smithyView(db: D1Database, playerId: string): Promise<SmithyView> {
  const [built, held, rows, c] = await Promise.all([
    crewBuilt(db, playerId, SMITHY_PROJECT),
    holdings(db, playerId),
    db.prepare("SELECT * FROM inventory WHERE player_id = ? AND stored_in IS NULL ORDER BY equipped DESC, id").bind(playerId).all<InventoryRow>(),
    getCharacter(db, playerId),
  ]);
  const ctx = { built, ...held };
  return {
    built,
    ...held,
    heroTier: Math.max(1, c?.island_tier ?? 1),
    items: rows.results.map((row): SmithyItem => {
      const item = rowToItem(row);
      return {
        id: row.id,
        name: item.name,
        ref: item.ref,
        kind: item.kind,
        slot: item.slot,
        icon: item.icon,
        rarity: item.rarity,
        tier: item.tier,
        statBonus: item.statBonus,
        ...(item.traits ? { traits: item.traits } : {}),
        equipped: !!row.equipped,
        rarityRaised: !!item.rarityRaised,
        next: raisedRarity(item.rarity) ?? null,
        cost: upgradeCost(item),
        problem: smithyUpgradeProblem(item, ctx),
      };
    }),
  };
}

/** Dice for the smith's rolls: a fresh seed each time, so no two jobs are alike. */
const dice = () => makeRng(crypto.getRandomValues(new Uint32Array(1))[0]);

/**
 * Raise a piece's rarity one step, once in its life (smithy.ts upgradeRarity). Returns an error message, or the piece's
 * new name. Everything is checked again here; the batch only goes through while the piece is still the rarity it was
 * priced at and not yet raised, so two requests at once cannot both pay and raise it.
 */
export async function upgradeAtSmithy(db: D1Database, playerId: string, itemId: unknown): Promise<string | { upgraded: string; item: InventoryRow }> {
  const id = typeof itemId === "number" && Number.isSafeInteger(itemId) && itemId > 0 ? itemId : null;
  if (id === null) return "No such item.";
  const row = await db.prepare("SELECT * FROM inventory WHERE id = ? AND player_id = ? AND stored_in IS NULL").bind(id, playerId).first<InventoryRow>();
  if (!row) return "Bring the item with you: worn or in your pack.";
  const [built, held] = await Promise.all([crewBuilt(db, playerId, SMITHY_PROJECT), holdings(db, playerId)]);
  const item = rowToItem(row);
  const problem = smithyUpgradeProblem(item, { built, ...held });
  if (problem) return problem;
  const raised = upgradeRarity(dice(), item);
  const c = gearColumns(raised);
  // The rarity is a catalogue word (inlined, as payStatements says), the id a checked whole number.
  const stillSo = `EXISTS (SELECT 1 FROM inventory WHERE id = ${id} AND player_id = ?1 AND stored_in IS NULL AND rarity_raised = 0 AND rarity = '${item.rarity}')`;
  const spend = await payStatements(db, playerId, upgradeCost(item)!, stillSo);
  const res = await db.batch([
    ...spend,
    db
      .prepare("UPDATE inventory SET name = ?3, rarity = ?4, stat_bonus_json = ?5, traits_json = ?6, rarity_raised = 1 WHERE id = ?1 AND player_id = ?2 AND rarity_raised = 0 AND changes() > 0")
      .bind(id, playerId, raised.name, raised.rarity, JSON.stringify(raised.statBonus), c.traits_json),
  ]);
  if (res[spend.length].meta.changes === 0) return "You no longer have what that costs, or it has changed since.";
  // The piece as it is now, for the client to show.
  const now = await getItem(db, playerId, id);
  return now ? { upgraded: raised.name, item: now } : "You no longer have what that costs, or it has changed since.";
}

/**
 * Have the smith make a piece (smithy.ts craftItem) of a tier up to the hero's own, into the pack. Returns an error
 * message, or the piece's name. The pay and the piece are one batch, which checks the pack's room again.
 */
export async function craftAtSmithy(db: D1Database, playerId: string, ref: unknown, tier: unknown): Promise<string | { made: string; item: InventoryRow }> {
  if (typeof ref !== "string" || typeof tier !== "number") return "The smith cannot make that.";
  const [built, held, c, carry] = await Promise.all([crewBuilt(db, playerId, SMITHY_PROJECT), holdings(db, playerId), getCharacter(db, playerId), carryState(db, playerId)]);
  if (c?.status !== "active" || !carry) return "Create a character first.";
  const problem = smithyCraftProblem(ref, tier, { built, ...held, maxTier: c.island_tier });
  if (problem) return problem;
  const item = craftItem(dice(), ref, tier);
  const full = carryProblem(carry, itemCells(item));
  if (full) return full;
  const spend = await payStatements(db, playerId, craftCost(ref, tier)!, packHasRoomSql(carry.limit, itemCells(item)));
  const res = await db.batch([...spend, paidItemStatement(db, playerId, item)]);
  const last = res[res.length - 1].meta;
  const made = last.changes > 0 ? await getItem(db, playerId, last.last_row_id) : null;
  return made ? { made: item.name, item: made } : "You no longer have what that costs, or the room in your pack for it.";
}

// ---------- the galley ----------

/** The galley as someone standing in it sees it: only whether their crew has built it. The cook sells and makes nothing. */
export interface GalleyView {
  built: boolean;
}

export async function galleyView(db: D1Database, playerId: string): Promise<GalleyView> {
  return { built: await crewBuilt(db, playerId, GALLEY_PROJECT) };
}

// ---------- the keepers: their own stock, and haggling ----------

/** One thing a keeper sells from their own stock, as one customer sees it today. */
export interface KeeperWare {
  /** What it is bought and haggled over by: "flask:healing", "gear:2". */
  key: string;
  goods: { kind: "flask"; flask: Throwable; qty: number } | { kind: "item"; item: ItemDef };
  /** The price on the shelf. */
  list: number;
  /** What it costs this customer today, after any haggling. */
  price: number;
  /** What they asked off it today and what came of it, or null if they have not haggled over it. */
  deal: Deal | null;
  /** How many more of it they may buy today. */
  left: number;
  /** Why it cannot be bought now, or null if it can. */
  problem: string | null;
}

interface DealRow {
  ask: HaggleAsk | null;
  pct: number;
  bought: number;
}

/** The day a keeper's prices and limits are for: the UTC date, as for gathering. */
const dealDay = () => gatherDay(Date.now());

const dealOf = (row: DealRow | undefined): Deal | null => (row?.ask ? { ask: row.ask, pct: row.pct } : null);

/** What this player haggled over and bought at a shop today, by entry. */
async function dealsOf(db: D1Database, playerId: string, shop: KeeperShop, day: string): Promise<Map<string, DealRow>> {
  const rows = await db
    .prepare("SELECT entry, ask, pct, bought FROM keeper_deals WHERE player_id = ? AND shop = ? AND day = ?")
    .bind(playerId, shop, day)
    .all<{ entry: string; ask: string | null; pct: number; bought: number }>();
  return new Map(rows.results.map((r) => [r.entry, { ask: haggleAsk(r.ask)?.id ?? null, pct: r.pct, bought: r.bought }]));
}

// The apothecary is the only keeper with a shelf (KEEPER_SHOPS); a keeper with another stock names it here.
const keeperView = (db: D1Database, playerId: string, _shop: KeeperShop) => apothecaryView(db, playerId);

/**
 * Buy one thing from a keeper's own stock. Returns an error message, or what was had. The price is the
 * day's for this customer (the list price, less anything they talked off it), never the request's. The
 * gold goes, the day's count goes up and the thing arrives in one batch, which checks the gold, the
 * daily limit and the room in the pack again.
 */
export async function buyFromKeeper(db: D1Database, playerId: string, shop: KeeperShop, key: unknown): Promise<string | { got: string }> {
  const day = dealDay();
  const view = await keeperView(db, playerId, shop);
  const ware = view.wares.find((w) => w.key === key);
  if (!ware) return `${KEEPER_PLACES[shop].keeper.trade.replace(/^t/, "T")} has nothing like that.`;
  if (ware.problem) return ware.problem;
  const { goods } = ware;
  // Inlined into the spend, so only what the catalogue and the clock made: never the request's own text.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^[a-z]+:[a-z0-9_]+$/.test(ware.key)) return "Not today.";
  const limit = goods.kind === "flask" ? SHELF_DAILY : 1;
  const notSoldOut = `COALESCE((SELECT bought FROM keeper_deals WHERE player_id = ?1 AND shop = '${shop}' AND day = '${day}' AND entry = '${ware.key}'), 0) < ${limit}`;
  const counted = db
    .prepare("INSERT INTO keeper_deals (player_id, shop, day, entry, bought) SELECT ?1, ?2, ?3, ?4, 1 WHERE changes() > 0 ON CONFLICT(player_id, shop, day, entry) DO UPDATE SET bought = bought + 1")
    .bind(playerId, shop, day, ware.key);

  const carry = view.carry;
  const cells = goods.kind === "flask" ? addedSlots(view.carried[goods.flask] ?? 0, goods.qty) : itemCells(goods.item);
  const spend = await payStatements(db, playerId, { gold: ware.price }, `${notSoldOut} AND ${cells > 0 && carry ? packHasRoomSql(carry.limit, cells) : "1"}`);
  const res = await db.batch([
    ...spend,
    counted,
    goods.kind === "flask"
      ? db.prepare("INSERT INTO consumables (player_id, kind, qty) SELECT ?1, ?2, ?3 WHERE changes() > 0 ON CONFLICT(player_id, kind) DO UPDATE SET qty = qty + ?3").bind(playerId, goods.flask, goods.qty)
      : paidItemStatement(db, playerId, goods.item),
  ]);
  if (res[res.length - 1].meta.changes === 0) return "You no longer have the gold for that, or the room in your pack, or it has gone.";
  return { got: goods.kind === "flask" ? `${THROWABLES[goods.flask].name}${goods.qty > 1 ? ` × ${goods.qty}` : ""}` : goods.item.name };
}

export interface HaggleResult {
  deal: Deal;
  won: boolean;
  /** What the keeper says to it. */
  line: string;
  /** The price before, and the price for the rest of today. */
  list: number;
  price: number;
}

/**
 * Ask a keeper to take something off a price. One try a day for each thing they sell or do for gold;
 * the answer is kept either way. `roll` (0 up to 100) is the luck of it: the dice, unless a test names it.
 * Returns an error message, or how it came out.
 */
export async function haggle(db: D1Database, playerId: string, shop: unknown, key: unknown, ask: unknown, roll = Math.random() * 100): Promise<string | HaggleResult> {
  if (!isKeeperShop(shop)) return "There is nobody there to haggle with.";
  const asked = haggleAsk(ask);
  if (!asked) return "Ask for what, exactly?";
  const c = await getCharacter(db, playerId);
  if (c?.status !== "active") return "Create a character first.";
  const day = dealDay();
  const view = await keeperView(db, playerId, shop);
  if (!view.built) return `The crew has not built ${KEEPER_PLACES[shop].title.toLowerCase()} yet.`;

  // What is being haggled over: something on the shelf.
  const ware = view.wares.find((w) => w.key === key);
  if (!ware) return "There is nothing like that to haggle over.";
  if (ware.left <= 0) return "There is none of that left to haggle over today.";
  const list = ware.list;
  const already = ware.deal;
  const had = "You have had your say on that today. Try again tomorrow.";
  if (already) return had;

  const deal = haggleOutcome(asked.id, c.class_id, roll);
  const entry = ware.key;
  const res = await db.batch([
    // Yesterday's prices are no use to anyone.
    db.prepare("DELETE FROM keeper_deals WHERE player_id = ? AND day < ?").bind(playerId, day),
    // A row may be there already from a purchase; an answer already given is never changed.
    db
      .prepare(
        "INSERT INTO keeper_deals (player_id, shop, day, entry, ask, pct) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT(player_id, shop, day, entry) DO UPDATE SET ask = excluded.ask, pct = excluded.pct WHERE keeper_deals.ask IS NULL",
      )
      .bind(playerId, shop, day, entry, deal.ask, deal.pct),
  ]);
  if (res[1].meta.changes === 0) return had;
  return { deal, won: deal.pct > 0, line: haggleLine(shop, deal, Math.floor(roll)), list, price: haggledPrice(list, deal.pct) };
}
