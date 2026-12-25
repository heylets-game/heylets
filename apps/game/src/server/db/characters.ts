// Characters in D1: reading one, creating it (name, draft, confirm,
// re-roll), how it looks, and the abilities, passives and stat points picked
// as it levels.

import { CREATION_FREE_POINTS, type StatKey, type Stats } from "@heylets/core";
import {
  DEFAULT_APPEARANCE,
  HAIR_COLORS,
  SKIN_TONES,
  STAT_KEYS,
  abilitySlotError,
  unlockLevelOf,
  filledLoadout,
  heroClass,
  parseAbilityLoadout,
  parseAppearance,
  parsePassiveLoadout,
  passiveSlotError,
  starterGarb,
  starterWeapon,
  makeRng,
  withAbilityInSlot,
  withPassiveInSlot,
  type AbilityPools,
  type PassivePools,
  type Appearance,
} from "@heylets/world";
import { LOOKS } from "../../client/render/looks";
import { kitStatements } from "../consumables";
import { onAZone } from "../zones";
import { insertItemStatement, now, type CharacterRow } from "./rows";

const STAT_COLUMNS: StatKey[] = STAT_KEYS;

export async function getCharacter(db: D1Database, playerId: string): Promise<CharacterRow | null> {
  return db.prepare("SELECT * FROM characters WHERE player_id = ?").bind(playerId).first<CharacterRow>();
}

/**
 * Heroes who were active in clearing an island of `tier` (world zone/clearing.ts): each one's island tier goes up to it,
 * and never down. The shops roll their gear at it (gear/shop.ts shopStock).
 */
export function islandTierStatements(db: D1Database, heroIds: readonly string[], tier: number): D1PreparedStatement[] {
  if (heroIds.length === 0) return [];
  return [
    db
      .prepare(`UPDATE characters SET island_tier = MAX(island_tier, ?1) WHERE player_id IN (${heroIds.map((_, i) => `?${i + 2}`).join(", ")})`)
      .bind(Math.max(0, Math.floor(tier)), ...heroIds),
  ];
}

/** A hero name as typed, tidied (runs of spaces made one), or null when it is not 2 to 20 characters. */
export function cleanHeroName(raw: unknown): string | null {
  const name = String(raw ?? "").replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 20 ? name : null;
}

/**
 * Rename a confirmed hero. Refused (with the reason) when another player's hero already has the name, any case;
 * their own hero may change only its capitals.
 */
export async function renameCharacter(db: D1Database, playerId: string, name: string): Promise<string | null> {
  const taken = await db.prepare("SELECT 1 FROM characters WHERE name = ?1 COLLATE NOCASE AND player_id != ?2 LIMIT 1").bind(name, playerId).first();
  if (taken) return "Another hero already goes by that name.";
  const res = await db.prepare("UPDATE characters SET name = ? WHERE player_id = ? AND status = 'active'").bind(name, playerId).run();
  return res.meta.changes > 0 ? null : "No hero to rename.";
}

/** Create or overwrite the player's draft character with freshly rolled stats. */
export async function saveDraft(db: D1Database, playerId: string, name: string, classId: string, stats: Stats): Promise<void> {
  await db
    .prepare(
      `INSERT INTO characters (player_id, name, class_id, status, str, int, vit, agi, dex, wis, created_at, island_tier)
       VALUES (?1, ?2, ?3, 'draft', ?4, ?5, ?6, ?7, ?8, ?10, ?9, 0)
       ON CONFLICT(player_id) DO UPDATE SET name = ?2, class_id = ?3, str = ?4, int = ?5, vit = ?6, agi = ?7, dex = ?8, wis = ?10
       WHERE characters.status = 'draft'`,
    )
    .bind(playerId, name, classId, stats.str, stats.int, stats.vit, stats.agi, stats.dex, now(), stats.wis)
    .run();
}

/** A seed for what is made for a hero once and kept (their starting kit). */
const freshSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

/**
 * Lock in the draft, fill its class ability slots and hand out the class's starting weapon. `picks`: the free points
 * placed as it was made (creationPicks has checked them), on top of its stats; what of CREATION_FREE_POINTS is not
 * placed is left to spend.
 */
export async function confirmCharacter(db: D1Database, playerId: string, picks: Partial<Stats> = {}): Promise<boolean> {
  const c = await getCharacter(db, playerId);
  if (!c || c.status !== "draft") return false;
  const cls = heroClass(c.class_id);
  if (!cls) return false;
  // Their starting kit is made as a drop of a common piece of tier 1 would be: with stats, their own.
  const rng = makeRng(freshSeed());
  const weapon = starterWeapon(rng, cls.weapons[0]);
  // A hero who chose how they look starts in their class's clothes as items they can take off.
  const garb = parseAppearance(c.appearance ?? null) ? starterGarb(c.class_id, rng) : [];
  const placed = STAT_KEYS.reduce((n, k) => n + (picks[k] ?? 0), 0);
  // The columns are the fixed stat keys, never anything sent.
  const raise = STAT_KEYS.map((k) => `${k} = ${k} + ${Math.max(0, Math.floor(picks[k] ?? 0))}`).join(", ");
  await db.batch([
    db
      .prepare(`UPDATE characters SET status = 'active', ability_loadout = ?, ability_loadout_filled = 1, ${raise}, unspent_points = ? WHERE player_id = ? AND status = 'draft'`)
      .bind(JSON.stringify(filledLoadout(c.class_id, c.level, parseAbilityLoadout(c.ability_loadout))), Math.max(0, CREATION_FREE_POINTS - placed), playerId),
    insertItemStatement(db, playerId, weapon, { equipped: true }),
    ...garb.map((item) => insertItemStatement(db, playerId, item, { equipped: true })),
    // And the potions and flasks every hero starts out with.
    ...kitStatements(db, playerId),
  ]);
  return true;
}

/**
 * Set how a hero looks (draft or active). Every field is checked against its presets. False if there is no
 * hero. A hero already out in the world who has never had their starting clothes is given them too (see
 * dressInGarb); a draft gets them when it is confirmed.
 */
export async function saveAppearance(db: D1Database, playerId: string, raw: unknown): Promise<boolean> {
  const appearance = parseAppearance(raw);
  if (!appearance) return false;
  const row = await db
    .prepare("UPDATE characters SET appearance = ? WHERE player_id = ? RETURNING class_id, status")
    .bind(JSON.stringify(appearance), playerId)
    .first<{ class_id: string; status: string }>();
  if (!row) return false;
  if (row.status === "active") await dressInGarb(db, playerId, row.class_id);
  return true;
}

/**
 * The look a hero who never chose one is given: their class's own skin and hair (the nearest of the presets),
 * the usual everything else. They can change any of it from their hero sheet.
 */
export function classAppearance(classId: string): Appearance {
  const look = LOOKS[classId];
  const nearest = (hex: string | undefined, list: readonly string[]) => {
    if (!hex) return list[0];
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [r, g, b] = rgb(hex);
    let best = list[0];
    let gap = Infinity;
    for (const c of list) {
      const [cr, cg, cb] = rgb(c);
      const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
      if (d < gap) [best, gap] = [c, d];
    }
    return best;
  };
  return { ...DEFAULT_APPEARANCE, skin: nearest(look?.skin, SKIN_TONES), hair: nearest(look?.hair, HAIR_COLORS) };
}

/**
 * Give an active hero who has never chosen a look their class's (classAppearance), and their starting
 * clothes. Done once, the first time they are loaded after looks came in; true if it was done now.
 */
export async function ensureLook(db: D1Database, playerId: string): Promise<boolean> {
  const c = await db.prepare("SELECT class_id FROM characters WHERE player_id = ? AND status = 'active' AND appearance IS NULL").bind(playerId).first<{ class_id: string }>();
  if (!c) return false;
  const res = await db
    .prepare("UPDATE characters SET appearance = ? WHERE player_id = ? AND status = 'active' AND appearance IS NULL")
    .bind(JSON.stringify(classAppearance(c.class_id)), playerId)
    .run();
  if (!res.meta.changes) return false;
  await dressInGarb(db, playerId, c.class_id);
  return true;
}

/**
 * Starting clothes for a hero who was out in the world before there were any: each piece they do not
 * already have, put on in its slot if that slot is empty. A slot with armor in it gets nothing (so nothing
 * they wear is moved and their pack is not filled); they go bare there if they take the armor off.
 */
export async function dressInGarb(db: D1Database, playerId: string, classId: string): Promise<void> {
  const now = Date.now();
  await db.batch(
    starterGarb(classId, makeRng(freshSeed())).map((item) =>
      db
        .prepare(
          `INSERT INTO inventory (player_id, kind, ref, name, rarity, slot, tier, icon, stat_bonus_json, equipped, created_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 1, ?10
           WHERE NOT EXISTS (SELECT 1 FROM inventory WHERE player_id = ?1 AND slot = ?6 AND equipped = 1)
             AND NOT EXISTS (SELECT 1 FROM inventory WHERE player_id = ?1 AND ref = ?3)`,
        )
        .bind(playerId, item.kind, item.ref, item.name, item.rarity, item.slot, item.tier, item.icon, JSON.stringify(item.statBonus), now),
    ),
  );
}

/**
 * Fill the empty class ability slots of an active hero from before heroes started with them filled
 * (filledLoadout). Done once, the first time they are loaded after that came in; true if it was done now.
 */
export async function fillAbilitySlots(db: D1Database, playerId: string): Promise<boolean> {
  const c = await db
    .prepare("SELECT class_id, level, ability_loadout FROM characters WHERE player_id = ? AND status = 'active' AND ability_loadout_filled = 0")
    .bind(playerId)
    .first<{ class_id: string; level: number; ability_loadout: string }>();
  if (!c) return false;
  const next = JSON.stringify(filledLoadout(c.class_id, c.level, parseAbilityLoadout(c.ability_loadout)));
  // Only if the loadout is still what was read, as in setAbilitySlot.
  const res = await db
    .prepare("UPDATE characters SET ability_loadout = ?, ability_loadout_filled = 1 WHERE player_id = ? AND status = 'active' AND ability_loadout_filled = 0 AND ability_loadout = ?")
    .bind(next, playerId, c.ability_loadout)
    .run();
  return res.meta.changes > 0;
}

/** Said when a hero cannot be retired: they are out on a map. */
export const RETIRE_IN_TOWN = "Bring that hero back to the Harbor before retiring them.";

/**
 * Retire one of an account's heroes for good: the character and their gear are discarded, they leave every world they
 * are in (their huts give up their plots there, as on leaving one) and the party, and their slot is let go of the
 * account (players.user_id), so it no longer counts towards MAX_HEROES and a new hero starts from nothing rather than
 * in what the old one left. The players row stays, since other rows still name it (who made a world, who put gear in
 * the town chest). Answers why not, or the worlds they were in, for their Harbors to be told.
 */
export async function retireHero(db: D1Database, userId: string, heroId: string): Promise<{ error: string } | { crews: string[] }> {
  const mine = await db
    .prepare("SELECT 1 FROM players p JOIN characters ch ON ch.player_id = p.id AND ch.status = 'active' WHERE p.id = ? AND p.user_id = ?")
    .bind(heroId, userId)
    .first();
  if (!mine) return { error: "That is not one of your heroes." };
  if (await onAZone(db, heroId)) return { error: RETIRE_IN_TOWN };
  const crews = await db.prepare("SELECT crew_id FROM crew_members WHERE player_id = ?").bind(heroId).all<{ crew_id: string }>();
  await db.batch([
    db.prepare("DELETE FROM inventory WHERE player_id = ?").bind(heroId),
    db.prepare("DELETE FROM characters WHERE player_id = ?").bind(heroId),
    db.prepare("DELETE FROM crew_members WHERE player_id = ?").bind(heroId),
    db.prepare("DELETE FROM garden_beds WHERE player_id = ?").bind(heroId),
    db.prepare("UPDATE huts SET plot = NULL WHERE player_id = ?").bind(heroId),
    db.prepare("DELETE FROM sessions WHERE player_id = ?").bind(heroId),
    db.prepare("UPDATE players SET user_id = NULL, party = 0, current_crew_id = NULL WHERE id = ?").bind(heroId),
  ]);
  return { crews: crews.results.map((r) => r.crew_id) };
}

/**
 * Put a class ability in one of the hero's slots, or (`null`) empty it. Null on success, else why not.
 * Only in the Harbor: a hero out on a zone keeps the loadout they walked out with.
 */
/** `onMap`: allowed while the hero is on a map too (the dev toolbox's slotsOnMap; the route grants it on a development deployment only). */
export async function setAbilitySlot(db: D1Database, playerId: string, slot: number, abilityId: string | null, pools?: AbilityPools, onMap = false): Promise<string | null> {
  const c = await getCharacter(db, playerId);
  if (!c || c.status !== "active") return "No character.";
  const error = abilitySlotError(c.class_id, unlockLevelOf(c.level, !!c.dev_unlock_all), slot, abilityId, pools);
  if (error) return error;
  if (!onMap && (await onAZone(db, playerId))) return "Abilities can only be changed in the Harbor.";
  const next = JSON.stringify(withAbilityInSlot(parseAbilityLoadout(c.ability_loadout), slot, abilityId));
  // Only if the loadout is still what was read, so two quick clicks can't both land.
  const res = await db
    .prepare("UPDATE characters SET ability_loadout = ? WHERE player_id = ? AND status = 'active' AND ability_loadout = ?")
    .bind(next, playerId, c.ability_loadout)
    .run();
  return res.meta.changes > 0 ? null : "Try again.";
}

/**
 * Pick one of a passive slot's options for the hero (classpassives.ts). Null on success, else why not.
 * Only in the Harbor, as for class abilities, unless `onMap` (as in setAbilitySlot).
 */
export async function setPassiveSlot(db: D1Database, playerId: string, slot: number, passiveId: string, pools?: PassivePools, onMap = false): Promise<string | null> {
  const c = await getCharacter(db, playerId);
  if (!c || c.status !== "active") return "No character.";
  const error = passiveSlotError(c.class_id, unlockLevelOf(c.level, !!c.dev_unlock_all), slot, passiveId, pools);
  if (error) return error;
  if (!onMap && (await onAZone(db, playerId))) return "Passives can only be changed in the Harbor.";
  const was = c.passive_loadout ?? "[]";
  const next = JSON.stringify(withPassiveInSlot(parsePassiveLoadout(was), slot, passiveId));
  // Only if the loadout is still what was read, so two quick clicks can't both land.
  const res = await db
    .prepare("UPDATE characters SET passive_loadout = ? WHERE player_id = ? AND status = 'active' AND passive_loadout = ?")
    .bind(next, playerId, was)
    .run();
  return res.meta.changes > 0 ? null : "Try again.";
}

export async function spendPoint(db: D1Database, playerId: string, stat: string): Promise<boolean> {
  if (!STAT_COLUMNS.includes(stat as StatKey)) return false;
  // `stat` is checked against the fixed column list above before being inlined.
  const res = await db
    .prepare(`UPDATE characters SET ${stat} = ${stat} + 1, unspent_points = unspent_points - 1 WHERE player_id = ? AND status = 'active' AND unspent_points > 0`)
    .bind(playerId)
    .run();
  return res.meta.changes > 0;
}
