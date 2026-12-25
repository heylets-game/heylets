// The dev toolbox's seeding (client/DevToolbox.tsx): gold, gear and materials
// handed straight to your own hero, to set up whatever you are testing.
//
// These are the only things the server does differently on a development
// deployment. The worker mounts their routes under /api/dev and refuses every
// one of them unless its ENVIRONMENT var is "dev" (local and staging), so in
// production they do not exist. Each acts on the signed-in player alone.
//
// Each returns what it did, or a sentence saying why it did not.

import { MAX_LEVEL, RARITIES, RESOURCE_KINDS, RESOURCE_LABEL, addedSlots, carryProblem, itemCells, itemOfRef, makeRng, toLevel, type ItemDef, type Rarity, type ResourceKind } from "@heylets/world";
import { carryState, type Env, getCharacter, giveStatements } from "./db";
import { statsOf } from "./db/rows";

/** Whether this deployment hands out the dev toolbox and answers its routes. */
export const isDev = (env: Pick<Env, "ENVIRONMENT">) => env.ENVIRONMENT === "dev";

/** The most gold, or of one material, a single press can add or take. */
export const SEED_MAX = 1_000_000;
/** The highest level a seeded piece of gear can be made at. */
export const SEED_LEVEL_MAX = 50;

const whole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);
const NO_HERO = "Create a character first.";

/** Add gold to the hero's purse, or take it with a negative amount (never below nothing). Returns the purse afterwards. */
export async function seedGold(db: D1Database, playerId: string, amount: unknown): Promise<{ gold: number } | string> {
  if (!whole(amount) || amount === 0 || Math.abs(amount) > SEED_MAX) return `Give a whole amount of gold, up to ${SEED_MAX.toLocaleString("en")} either way.`;
  const res = await db.prepare("UPDATE characters SET gold = MAX(0, gold + ?2) WHERE player_id = ?1 AND status = 'active'").bind(playerId, amount).run();
  if (res.meta.changes === 0) return NO_HERO;
  return { gold: (await getCharacter(db, playerId))!.gold };
}

/**
 * Put one piece of gear in the hero's pack: `ref` is a weapon or a base, and
 * the stat points for its rarity are rolled as a drop's would be. `level`
 * defaults to the hero's own. Refused, like a purchase, if the pack has no room.
 */
export async function seedGear(db: D1Database, playerId: string, want: { ref?: unknown; rarity?: unknown; level?: unknown }): Promise<{ item: ItemDef } | string> {
  const [c, carry] = await Promise.all([getCharacter(db, playerId), carryState(db, playerId)]);
  if (c?.status !== "active" || !carry) return NO_HERO;
  const rarity = want.rarity === undefined ? "common" : want.rarity;
  if (!RARITIES.includes(rarity as Rarity)) return "No such rarity.";
  const level = want.level === undefined ? c.level : want.level;
  if (!whole(level) || level < 1 || level > SEED_LEVEL_MAX) return `Give a level from 1 to ${SEED_LEVEL_MAX}.`;
  const item = typeof want.ref === "string" ? itemOfRef(makeRng(crypto.getRandomValues(new Uint32Array(1))[0]), c.class_id, want.ref, rarity as Rarity, level) : undefined;
  if (!item) return "No such piece of gear.";
  const full = carryProblem(carry, itemCells(item));
  if (full) return full;
  await db.batch(giveStatements(db, playerId, { gear: { item } }));
  return { item };
}

/** Add some of one material to the hero's pack, or take it with a negative amount. Refused if the new stacks would not fit. Returns how much they hold afterwards. */
export async function seedMaterial(db: D1Database, playerId: string, kind: unknown, qty: unknown): Promise<{ kind: ResourceKind; qty: number } | string> {
  if (!RESOURCE_KINDS.includes(kind as ResourceKind)) return "No such material.";
  if (!whole(qty) || qty === 0 || Math.abs(qty) > SEED_MAX) return `Give a whole amount, up to ${SEED_MAX.toLocaleString("en")} either way.`;
  const k = kind as ResourceKind;
  const held = () => db.prepare("SELECT qty FROM resources WHERE player_id = ? AND kind = ?").bind(playerId, k).first<{ qty: number }>();
  const [c, carry, had] = await Promise.all([getCharacter(db, playerId), carryState(db, playerId), held()]);
  if (c?.status !== "active" || !carry) return NO_HERO;
  if (qty < 0 && !had?.qty) return `You have no ${RESOURCE_LABEL[k].toLowerCase()} to take.`;
  const full = qty > 0 ? carryProblem(carry, addedSlots(had?.qty ?? 0, qty)) : null;
  if (full) return full;
  if (qty > 0) await db.batch(giveStatements(db, playerId, { resources: { [k]: qty } }));
  else await db.prepare("UPDATE resources SET qty = MAX(0, qty + ?3) WHERE player_id = ?1 AND kind = ?2").bind(playerId, k, qty).run();
  return { kind: k, qty: (await held())?.qty ?? 0 };
}

/**
 * Take each of these heroes straight to `level` (world toLevel): up, as levelling would; down, what those levels gave
 * taken back off (or their stats reset to it, should they have placed more free points than it gives). No XP into it.
 * Returns each hero as they are now; a hero with no active character is left out.
 */
export async function seedLevel(db: D1Database, heroes: readonly string[], level: unknown): Promise<{ heroes: { id: string; name: string; level: number }[] } | string> {
  if (!whole(level) || level < 1 || level > MAX_LEVEL) return `Give a level from 1 to ${MAX_LEVEL}.`;
  const rows = (await Promise.all(heroes.map((id) => getCharacter(db, id)))).filter((c) => c?.status === "active");
  if (rows.length === 0) return NO_HERO;
  const done = rows.map((c) => ({ c: c!, next: toLevel({ classId: c!.class_id, level: c!.level, xp: c!.xp, stats: statsOf(c!), unspent: c!.unspent_points }, level) }));
  await db.batch(
    done.map(({ c, next }) =>
      db
        .prepare("UPDATE characters SET level = ?, xp = ?, str = ?, int = ?, vit = ?, agi = ?, dex = ?, wis = ?, unspent_points = ? WHERE player_id = ? AND status = 'active'")
        .bind(next.level, next.xp, next.stats.str, next.stats.int, next.stats.vit, next.stats.agi, next.stats.dex, next.stats.wis, next.unspent, c.player_id),
    ),
  );
  return { heroes: done.map(({ c, next }) => ({ id: c.player_id, name: c.name, level: next.level })) };
}

/**
 * Open every class ability and passive to the hero whatever their level (`on`), or go back to what their level opens
 * (world classabilities.ts unlockLevelOf, read through HeroSheet.unlockAll). What they slotted while it was on stays
 * slotted, and gives nothing again once it is off if their level does not reach it, as for any locked pick.
 */
export async function seedUnlockAll(db: D1Database, playerId: string, on: unknown): Promise<{ on: boolean } | string> {
  if (typeof on !== "boolean") return "Say on or off.";
  const res = await db.prepare("UPDATE characters SET dev_unlock_all = ? WHERE player_id = ? AND status = 'active'").bind(on ? 1 : 0, playerId).run();
  return res.meta.changes === 0 ? NO_HERO : { on };
}
