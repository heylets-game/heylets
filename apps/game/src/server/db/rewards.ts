// What a map pays its heroes, as statements: they are written in one batch with the map itself (zone-room.ts), so that
// what was won is paid exactly once, whatever goes wrong on the way.

import { addedSlots, applyXp, cleanCharter, itemCells, lootPlace, charterItem, type FurnishingGrant, type ItemDef, type LootPlace, type Progress, type Resources } from "@heylets/world";
import { getCharacter } from "./characters";
import { giveStatements, type Goods } from "./goods";
import { carryState, containersWithRoom } from "./inventory";
import { statsOf } from "./rows";

// ---------- rewards ----------

/** What a map pays one hero: XP, and whatever goods were found, as the map tells of them. */
export interface HeroGrant {
  heroId: string;
  xp: number;
  resources: Resources;
  gold?: number;
  item?: ItemDef | null;
  blueprint?: string;
  furnishing?: FurnishingGrant;
  /** Things to drink or throw, so many of each kind. */
  items?: Partial<Record<string, number>>;
  /** A charter, as it came (cleaned here). */
  stone?: unknown;
}

/** What came of one grant: the levels it gained, and where its piece of gear went (null: it had none). */
export interface Granted {
  levelsGained: number;
  place: LootPlace | null;
}

/** A hero as the grants of one batch leave them: each is reckoned from where the one before it left off, since none of them is in the database yet. */
interface Tally {
  progress: Progress;
  gold: number;
  /** Read only for a hero who is given gear. */
  pack: { carry: NonNullable<Awaited<ReturnType<typeof carryState>>>; boxes: { id: number; free: number }[]; heaps: Map<string, number> } | null;
}

async function tallyOf(db: D1Database, heroId: string, gear: boolean): Promise<Tally | null> {
  const [c, carry, boxes, heaps] = await Promise.all([
    getCharacter(db, heroId),
    gear ? carryState(db, heroId) : null,
    gear ? containersWithRoom(db, heroId) : [],
    gear
      ? db.prepare("SELECT 'material:' || kind AS heap, qty FROM resources WHERE player_id = ?1 UNION ALL SELECT 'item:' || kind, qty FROM consumables WHERE player_id = ?1").bind(heroId).all<{ heap: string; qty: number }>()
      : null,
  ]);
  if (!c) return null;
  return {
    progress: { classId: c.class_id, level: c.level, xp: c.xp, stats: statsOf(c), unspent: c.unspent_points },
    gold: 0,
    pack: carry && { carry: { ...carry }, boxes: boxes.map((b) => ({ ...b })), heaps: new Map(heaps?.results.map((r) => [r.heap, r.qty])) },
  };
}

/**
 * The statements that pay these grants, to be run in one batch, and what comes of each (in the order given). A hero may
 * be paid several times over: XP levels them up as it goes, and each piece of gear goes to the pack if there is still
 * room, else to a container at home, else the pack anyway, over the limit. Earned gear is never lost.
 */
export async function grantStatements(db: D1Database, grants: readonly HeroGrant[]): Promise<{ statements: D1PreparedStatement[]; granted: Granted[] }> {
  const heroes = [...new Set(grants.map((g) => g.heroId))];
  const tallies = new Map(await Promise.all(heroes.map(async (id) => [id, await tallyOf(db, id, grants.some((g) => g.heroId === id && !!g.item))] as const)));
  const statements: D1PreparedStatement[] = [];
  const granted: Granted[] = [];
  for (const grant of grants) {
    const id = grant.heroId;
    const tally = tallies.get(id);
    if (!tally) {
      granted.push({ levelsGained: 0, place: null });
      continue;
    }
    const { levelsGained, ...progress } = applyXp(tally.progress, grant.xp);
    tally.progress = progress;
    tally.gold += grant.gold ?? 0;

    const { pack } = tally;
    let place: LootPlace | null = null;
    let gear: Goods["gear"];
    if (grant.item) {
      const cells = itemCells(grant.item);
      place = pack && lootPlace(pack.carry, cells);
      // The best container with the squares for it, or the best there is.
      const box = place === "storage" ? (pack!.boxes.find((b) => b.free >= cells) ?? pack!.boxes.find((b) => b.free > 0)) : undefined;
      gear = { item: grant.item, storedIn: box?.id };
      if (box) {
        pack!.carry.room -= Math.min(cells, box.free);
        box.free = Math.max(0, box.free - cells);
      } else if (pack) pack.carry.carried += cells;
    }
    /** A stack grew: it may fill another square of the pack. */
    const heaped = (heap: string, qty: number) => {
      if (!pack) return;
      const had = pack.heaps.get(heap) ?? 0;
      pack.carry.carried += addedSlots(had, qty);
      pack.heaps.set(heap, had + qty);
    };

    // A charter found in a bounty goes in the pack with the rest: a kind of item of its own (see server/charters.ts).
    const stone = grant.stone === undefined ? null : cleanCharter(grant.stone);
    const items = { ...grant.items };
    if (stone) items[charterItem(stone)] = (items[charterItem(stone)] ?? 0) + 1;
    // (Gold goes with the XP, below: it is the same row.)
    const { resources, blueprint, furnishing } = grant;
    statements.push(...giveStatements(db, id, { resources, items, gear, furnishing, blueprint }));
    for (const [kind, qty] of Object.entries(resources)) heaped(`material:${kind}`, qty ?? 0);
    for (const [kind, qty] of Object.entries(items)) heaped(`item:${kind}`, qty ?? 0);
    granted.push({ levelsGained, place });
  }
  for (const [id, tally] of tallies) {
    if (!tally) continue;
    const { level, xp, stats, unspent } = tally.progress;
    statements.push(
      db
        .prepare("UPDATE characters SET level = ?, xp = ?, str = ?, int = ?, vit = ?, agi = ?, dex = ?, wis = ?, unspent_points = ?, gold = gold + ? WHERE player_id = ?")
        .bind(level, xp, stats.str, stats.int, stats.vit, stats.agi, stats.dex, stats.wis, unspent, tally.gold, id),
    );
  }
  return { statements, granted };
}
