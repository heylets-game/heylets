// Inside the smithy, the apothecary and the galley: a small room each, with
// the keeper who runs it. The smith and the apothecary sell from their own
// stock for gold, and haggle; the galley's cook has nothing to sell. And
// inside the Chartmaker, which is the same kind of room with its own keeper,
// but was never a crew project: it stands from the start, since nobody goes
// out on the atlas without a charter (chartmaker.ts). Charter & Trade is also
// where Hollis Crane, the trader, keeps his board and his contracts (dealer.ts):
// a second figure in the room, with his own spot (`partners`).
//
// The rooms work like the pub's (a fixed room, fixed fittings that are walked
// around) but nobody else is in them: a customer walks about their own copy,
// so there is no Durable Object behind any of them. What is bought, and what was
// haggled, is checked and kept by the server (apps/game/src/server/keepers.ts).
//
// Haggling is over gold only. A customer may try once a day for each thing a
// keeper sells or does for gold, and picks how much to ask off: the more they
// ask, the less likely the keeper is to agree. A price that was talked down
// holds until the day turns; one that was not holds too, and that is that.

import type { HexGrid, HexPos } from "@heylets/core";
import { SHOP_TOP_RARITY, itemPrice, rollItem, type ItemDef, type Slot } from "./gear";
import { harborPoi } from "./harbor";
import { HEX_DIRS, buildRoom, hutPath, wallFaces } from "./hutroom";
import type { WorldMap } from "./map";
import { makeRng, seedFromString } from "./rng";
import type { Throwable } from "./zone/types";

/** The keepers who sell from a stock for gold, and haggle over it. */
export const KEEPER_SHOPS = ["smithy", "apothecary"] as const;
export type KeeperShop = (typeof KEEPER_SHOPS)[number];
export const isKeeperShop = (shop: unknown): shop is KeeperShop => KEEPER_SHOPS.includes(shop as KeeperShop);

/**
 * Every building with a keeper inside: the two shops above and the galley, which the crew builds, and the
 * Chartmaker, which nobody had to build.
 */
export const KEEPER_HOUSES = [...KEEPER_SHOPS, "galley", "chartmaker"] as const;
export type KeeperHouse = (typeof KEEPER_HOUSES)[number];
export const isKeeperHouse = (house: unknown): house is KeeperHouse => KEEPER_HOUSES.includes(house as KeeperHouse);

// ---------- the rooms ----------

/** Every shop is the same size: a floor 7 by 5, smaller than the pub and about a middling hut. */
export const KEEPER_GRID: HexGrid = { cols: 9, rows: 7 };

/** Offset coordinates (column, row) to the axial coordinates the map uses. */
const at = (col: number, row: number): HexPos => ({ q: col - Math.floor(row / 2), r: row });

export interface Keeper {
  /** The keeper's unit id in the scene. */
  id: string;
  name: string;
  short: string;
  /** What they are, in a few words: "the smith". */
  trade: string;
  /** The look they are drawn with (apps/game/src/client/render/looks.ts). */
  look: string;
  /** Said as a customer walks up. */
  hello: string;
  /** Under their name in their panel. */
  line: string;
}

/**
 * Hollis Crane, the Harbor's trader in materials: he buys what is brought in, sells what is short, and offers supply
 * contracts (dealer.ts). He works out of Charter & Trade, beside the chartmaker.
 */
export const DEALER = {
  id: "dealer",
  name: "Hollis Crane",
  short: "Hollis",
  trade: "the trader",
  look: "dealer",
  hello: "Wood, stone, iron, the lot. If it can be carried, I'll buy it, and if you're short, I'll sell it.",
  line: "Prices move with the tide. Mine move a little faster.",
} as const satisfies Keeper;

/**
 * Someone else who works out of a keeper's house, at a spot of their own: drawn standing there, walked up to and
 * talked to like the keeper. What talking to them opens is their own business (`deals`), which the client knows how
 * to show. A new kind of business is a new `deals` and its panel; a new partner anywhere is a line in `partners`.
 */
export interface KeeperPartner {
  keeper: Keeper;
  /** Where they stand. Nobody else does. */
  pos: HexPos;
  /** Where a customer stands to deal with them. */
  stand: HexPos;
  /** What they do for customers: "materials" is buying, selling and supply contracts (dealer.ts). */
  deals: "materials";
}

export interface KeeperFitting {
  id: number;
  model: string;
  q: number;
  r: number;
  facing: number;
  /** Drawn this far (in world units, along +x and +z) from the middle of its hex: the keeper's workpiece is pulled in to within their reach. */
  x?: number;
  z?: number;
  /** Turned this far more (radians, the way the client turns models) on top of `facing`: a desk turned square to its keeper. */
  angle?: number;
  /** The other hexes it stands across, for a piece longer than a hex (a counter): walked around like its own. */
  covers?: HexPos[];
  /** Stood back against the walls beside it (the client slides it to them). By default every fitting but a workpiece pulled in to its keeper. */
  flush: boolean;
}

/** More about a fitting than where it stands: how it is turned, what else it stands across, and whether it is stood back against the walls. */
interface FitMore {
  angle?: number;
  /** Other hexes it covers, as (column, row). */
  covers?: [number, number][];
  flush?: boolean;
}

const fit = (id: number, model: string, col: number, row: number, facing = 0, pull?: { x: number; z: number }, more: FitMore = {}): KeeperFitting => ({
  id,
  model,
  ...at(col, row),
  facing,
  ...pull,
  ...(more.angle ? { angle: more.angle } : {}),
  ...(more.covers ? { covers: more.covers.map(([c, r]) => at(c, r)) } : {}),
  flush: more.flush ?? !pull,
});

/** Every hex a fitting stands on: its own and any more it covers. */
export const fittingHexes = (f: KeeperFitting): HexPos[] => [{ q: f.q, r: f.r }, ...(f.covers ?? [])];

/**
 * How a keeper keeps busy, at the fitting `fitting`: hammering at their anvil, stirring their cauldron, chopping at
 * their block, grinding a stone on a wheel, or bent over a chart with a magnifying glass (`peer`).
 */
export interface KeeperWork {
  how: "hammer" | "stir" | "chop" | "grind" | "peer";
  fitting: number;
  /** Where on the fitting the work is, from where it is drawn (a long counter's middle is not where its keeper stands): its middle if left out. */
  spot?: { x: number; z: number };
}

export interface KeeperPlace {
  shop: KeeperHouse;
  /** "The smithy". */
  title: string;
  keeper: Keeper;
  /** Where the keeper stands. Nobody else does. */
  keeperPos: HexPos;
  /** Where a customer stands to deal with them: the hex in front. */
  stand: HexPos;
  /** The furniture. It never moves, and it is walked around. */
  fittings: KeeperFitting[];
  /** What the keeper is at, the whole time: they turn to it and work, and go on working while they deal with you. */
  work: KeeperWork;
  /** Wall pieces to hang, one model each, spread along the back and side walls (see keeperWallPieces). */
  wall?: string[];
  /** Others who work here too, each at a spot of their own. */
  partners?: KeeperPartner[];
  /** Where the camera rests on the room when nobody is being dealt with: by default the hex in front of the keeper. */
  look?: HexPos;
}

/** A piece hung on a wall: on the wall hex `pos`, on its side `side` that faces the floor, its top `y` up from the floor. */
export interface KeeperWallPiece {
  id: number;
  model: string;
  pos: HexPos;
  side: number;
  y: number;
}

/** Wall pieces that give light: hung lower than the weapons, at about head height, so they light the wall round them. */
const WALL_LIGHTS = new Set(["sconce", "wall_lantern"]);

/** Fittings tall enough against a wall that nothing should hang over them. */
const TALL = new Set(["forge", "weapon_rack", "armor_stand", "potion_shelf", "potion_shelf_lit", "herb_rack", "cupboard", "cook_range", "larder_shelf", "plate_dresser", "scroll_rack", "scroll_rack_lit", "goods_rack_ore", "goods_rack_hide", "goods_rack_forage"]);

/**
 * Where a shop's wall pieces hang: spread evenly along the back and side walls, never over a tall fitting standing
 * against the wall, and none on the door's side. The same every time.
 */
export function keeperWallPieces(shop: KeeperHouse): KeeperWallPiece[] {
  const place = KEEPER_PLACES[shop];
  const models = place.wall ?? [];
  if (models.length === 0) return [];
  const tall = new Set(place.fittings.filter((f) => TALL.has(f.model)).flatMap(fittingHexes).map((p) => `${p.q},${p.r}`));
  const faces = wallFaces(keeperRoom(shop))
    .filter((f) => !tall.has(`${f.pos.q + HEX_DIRS[f.side].q},${f.pos.r + HEX_DIRS[f.side].r}`))
    .sort((a, b) => a.pos.r - b.pos.r || a.pos.q - b.pos.q || a.side - b.side);
  const step = faces.length / models.length;
  return models.map((model, i) => {
    const f = faces[Math.min(faces.length - 1, Math.floor(i * step + step / 2))];
    return { id: 100 + i, model, pos: f.pos, side: f.side, y: WALL_LIGHTS.has(model) ? 1.35 : 1.72 };
  });
}

/**
 * The keeper stands in the middle of the room with their work around them; the customer comes up in front. Their
 * workpiece (the anvil, the cauldron) is the hex to their left, drawn pulled in against them and a little toward the
 * room (`WORK_PULL`), so they stand three-quarters on to it and their blows and their stirring are seen from the side.
 */
const WORK_PULL = { x: 1.05, z: 0.55 };
const KEEPER_POS = at(4, 2);
const KEEPER_STAND = at(4, 3);
/**
 * The cook is not laid out like the other two: he stands a hex nearer the larder with his block to his right (the
 * next hex along, pulled in as far from him as the anvil is from the smith, so the same blow lands on it), nearly
 * side-on to the room, and the customer comes up at his other shoulder.
 */
const COOK_PULL = { x: -0.92, z: 0.48 };
const COOK_POS = at(3, 2);
const COOK_STAND = at(2, 3);

export const KEEPER_PLACES: Record<KeeperHouse, KeeperPlace> = {
  smithy: {
    shop: "smithy",
    title: "The smithy",
    keeper: { id: "keeper:smithy", name: "Greta Ironhand", short: "Greta", trade: "the smith", look: "keeper_smith", hello: "Mind the sparks. What needs an edge?", line: "Good iron costs what it costs. Mostly." },
    keeperPos: KEEPER_POS,
    stand: KEEPER_STAND,
    work: { how: "hammer", fitting: 3 },
    // Her work hung up round the walls for customers to see, with iron sconces and a lantern between, for the look of it.
    wall: ["wall_sword", "sconce", "wall_shield_axes", "crossed_blades", "wall_lantern", "wall_hammers", "sconce", "wall_sword", "wall_shield_axes"],
    fittings: [
      // The forge against the back wall behind her, the coal beside it, the anvil close before her (she faces it, to
      // her left as you look) and the quench behind her.
      fit(1, "forge", 4, 1),
      fit(2, "coal_bin", 3, 1),
      // Turned a sixth, so its face lies across her and the horn points off into the room.
      fit(3, "anvil", 3, 2, 1, WORK_PULL),
      fit(4, "quench_tub", 5, 2),
      // Finished work along the back wall, and the bench and the wheel down the sides.
      fit(5, "weapon_rack", 1, 1),
      fit(6, "armor_stand", 6, 1),
      fit(7, "grindstone", 7, 2),
      // The lamp is kept out here too: the forge, a lantern on the bench and a candle on the barrel light the shop.
      fit(8, "workbench_lit", 1, 3),
      fit(9, "crate", 1, 5),
      fit(10, "barrel_lit", 6, 5),
    ],
  },
  apothecary: {
    shop: "apothecary",
    title: "The apothecary",
    keeper: { id: "keeper:apothecary", name: "Ansel Reed", short: "Ansel", trade: "the apothecary", look: "keeper_apothecary", hello: "Don't touch the green ones. What ails you?", line: "Everything on the shelf is fresh. Fresh enough." },
    keeperPos: KEEPER_POS,
    stand: KEEPER_STAND,
    work: { how: "stir", fitting: 3 },
    // Candles in iron sconces round the walls: small pools of light on the green panelling and the paper.
    wall: ["sconce", "sconce", "sconce", "sconce"],
    fittings: [
      // Shelves of bottles along the back wall, the cauldron close before him (he faces it, to his left as you look)
      // and the counter with the scales behind him.
      fit(1, "potion_shelf", 3, 1),
      fit(2, "potion_shelf", 4, 1),
      fit(3, "cauldron", 3, 2, 0, WORK_PULL),
      fit(4, "shop_counter", 5, 2),
      fit(5, "herb_rack", 1, 1),
      // The one shelf with a candle on it, in the far corner: the lamp is kept out, so this, the counter's candle, the
      // herb table's and the cauldron light the shop in pools.
      fit(6, "potion_shelf_lit", 6, 1),
      fit(7, "cupboard", 7, 2),
      fit(8, "herb_table", 1, 3),
      fit(9, "barrel", 1, 5),
      fit(10, "crate", 6, 5),
    ],
  },
  galley: {
    shop: "galley",
    title: "The galley",
    keeper: { id: "keeper:galley", name: "Gorm Gristle", short: "Gorm", trade: "the cook", look: "keeper_cook", hello: "Boots off my boards. What d'you want?", line: "You eat what's in the pot. You pay what's on the slate." },
    keeperPos: COOK_POS,
    stand: COOK_STAND,
    work: { how: "chop", fitting: 3 },
    // Copper pans on a rail, strings of onions and garlic, a prize fish, and candles and a lantern between them.
    wall: ["pot_rack", "sconce", "onion_strings", "wall_lantern", "mounted_fish", "pot_rack", "sconce", "onion_strings"],
    fittings: [
      // The range against the back wall behind him with the stockpot on it, the firewood beside it, the block close
      // before him (he faces it, to his right as you look) and the table he plates up on at his back.
      fit(1, "cook_range", 3, 1),
      fit(2, "firewood", 2, 1),
      fit(3, "chopping_block", 4, 2, 0, COOK_PULL),
      fit(4, "galley_table", 2, 2),
      // The larder along the back wall, and the crockery; the day's catch in brine down the side.
      fit(5, "larder_shelf", 1, 1),
      fit(6, "plate_dresser", 6, 1),
      fit(7, "fish_barrel", 7, 2),
      // The lamp is kept out here as well: the range, the table's candle and a candle on a barrel light the galley.
      fit(8, "sacks", 5, 1),
      fit(9, "crate", 1, 5),
      fit(10, "barrel_lit", 6, 5),
    ],
  },
  chartmaker: {
    shop: "chartmaker",
    title: "Charter & Trade",
    keeper: { id: "keeper:chartmaker", name: "Tilda Meridian", short: "Tilda", trade: "the chartmaker", look: "keeper_chartmaker", hello: "Lay it flat under the lamp. Let's see what you have.", line: "Every chart has an error. I charge for finding it." },
    // Laid out as a shop: an aisle up the middle from the door, Tilda's charters on the left and Hollis's
    // materials on the right, each behind a long counter with their stock on the wall at their back.
    keeperPos: at(2, 2),
    stand: at(2, 4),
    // At her counter, facing the room across it: bent over the chart laid on it, her glass in her hand.
    work: { how: "peer", fitting: 6, spot: { x: 0.43, z: 0 } },
    // Candles round the walls, and a ship's lantern: small warm pools over the charts and the stacked goods.
    wall: ["sconce", "wall_lantern", "sconce", "sconce"],
    look: at(4, 3),
    fittings: [
      // Her side, the left: racks of rolled charts and a plan chest on the back wall, her great table of the sea at
      // her elbow and her chart desk at the end of her counter.
      fit(1, "scroll_rack", 1, 1),
      fit(2, "map_chest", 2, 1),
      fit(3, "cartography_table", 1, 2),
      fit(4, "scroll_rack_lit", 3, 1),
      fit(5, "chart_desk", 3, 2),
      // Her counter, from the wall to the aisle, laid with charts; scrolls in a basket against the wall, and a
      // table of charts out front for customers to pore over.
      // (Drawn a little back toward the keepers, so she can reach the chart on hers, and he his ledger.)
      fit(6, "chart_counter", 1, 3, 0, { x: 0.43, z: -0.35 }, { covers: [[2, 3]], flush: false }),
      fit(7, "scroll_basket", 1, 4),
      fit(8, "map_table", 1, 5),
      // His side, the right: three racks of what he buys and sells along the back wall, a shelf of each, crates and
      // sacks of it about him, and his counter from the aisle to the wall.
      fit(11, "trade_counter", 6, 3, 0, { x: -0.43, z: -0.35 }, { covers: [[5, 3]], flush: false }),
      fit(12, "goods_rack_ore", 4, 1),
      fit(13, "goods_rack_hide", 5, 1),
      fit(14, "goods_rack_forage", 6, 1),
      fit(15, "crate_stack", 5, 2),
      fit(16, "sacks", 7, 2),
      fit(17, "crate", 7, 4),
      fit(10, "barrel_lit", 6, 5),
    ],
    // Hollis behind his counter, facing the room, his customer in front of it.
    partners: [{ keeper: DEALER, pos: at(6, 2), stand: at(6, 4), deals: "materials" }],
  },
};

/** A shop's room: the same every time. The hex in front of the keeper is a place to stand, not an obstacle. */
export function keeperRoom(shop: KeeperHouse): WorldMap {
  const room = buildRoom(KEEPER_GRID);
  const place = KEEPER_PLACES[shop];
  const partners = (place.partners ?? []).map((p) => harborPoi(p.keeper.id, "dealer", p.stand));
  return { ...room, pois: [...room.pois, harborPoi("keeper", "dealer", place.stand), ...partners] };
}

/** A walkable route across a shop, or null. The fittings are walked around, and the keeper's spot (and any partner's) is theirs alone. */
export function keeperPath(shop: KeeperHouse, room: WorldMap, from: HexPos, to: HexPos): HexPos[] | null {
  const place = KEEPER_PLACES[shop];
  return hutPath(room, [...place.fittings.flatMap(fittingHexes), place.keeperPos, ...(place.partners ?? []).map((p) => p.pos)], from, to);
}

// ---------- haggling ----------

export interface HaggleAskDef {
  id: string;
  /** On the button. */
  label: string;
  /** How much comes off the price if the keeper agrees, in percent. */
  pct: number;
  /** The chance the keeper agrees, in percent, before anything the hero's class adds. */
  chance: number;
}

/** What a customer may ask for, from the safe to the cheeky. */
export const HAGGLE_ASKS = [
  { id: "nudge", label: "Ask a little off", pct: 10, chance: 75 },
  { id: "push", label: "Push for a fifth off", pct: 20, chance: 45 },
  { id: "lowball", label: "Lowball", pct: 35, chance: 20 },
] as const satisfies readonly HaggleAskDef[];
export type HaggleAsk = (typeof HAGGLE_ASKS)[number]["id"];
export const haggleAsk = (id: unknown): (typeof HAGGLE_ASKS)[number] | undefined => HAGGLE_ASKS.find((a) => a.id === id);

/** A price talked down, or not: what was asked, and how much came off (0 if the keeper would not have it). */
export interface Deal {
  ask: HaggleAsk;
  pct: number;
}

/** What a class adds to the chance, in percentage points: the Bard talks best, the Rogue and the Sage well enough. */
const HAGGLE_BONUS: Record<string, number> = { bard: 10, rogue: 5, sage: 5 };
export const haggleBonus = (classId: string): number => HAGGLE_BONUS[classId] ?? 0;

/** The chance, in percent, that a keeper agrees to this ask from a hero of this class. Never certain either way. */
export function haggleChance(ask: HaggleAsk, classId: string): number {
  return Math.min(95, Math.max(5, haggleAsk(ask)!.chance + haggleBonus(classId)));
}

/** Every ask's chance for this class, for the buttons. */
export function haggleChances(classId: string): Record<HaggleAsk, number> {
  return Object.fromEntries(HAGGLE_ASKS.map((a) => [a.id, haggleChance(a.id, classId)])) as Record<HaggleAsk, number>;
}

/** A list price with `pct` percent off, rounded in the keeper's favour and never under 1 gold. A price of nothing stays nothing. */
export function haggledPrice(list: number, pct: number): number {
  if (list <= 0) return 0;
  return Math.max(1, Math.ceil((list * (100 - Math.min(100, Math.max(0, pct)))) / 100));
}

/** How a haggle comes out. `roll` is a number from 0 up to (not including) 100: under the chance, the keeper agrees. */
export function haggleOutcome(ask: HaggleAsk, classId: string, roll: number): Deal {
  return { ask, pct: roll < haggleChance(ask, classId) ? haggleAsk(ask)!.pct : 0 };
}

/** What the keeper says to it. `pick` chooses among a few lines (any whole number). */
const HAGGLE_LINES: Record<KeeperShop, { won: Record<HaggleAsk, string[]>; lost: Record<HaggleAsk, string[]> }> = {
  smithy: {
    won: {
      nudge: ["Fine. A little off, for a customer who asks nicely.", "Call it that. Don't tell the others."],
      push: ["Hm. You've a good eye for iron. A fifth off, then.", "You argue like my mother. Done."],
      lowball: ["Ha! Nobody's had the nerve in years. Take it, before I think better of it.", "At that price I'm paying you. Go on, then, just this once."],
    },
    lost: {
      nudge: ["The price is the price.", "Not today. Coal isn't getting cheaper."],
      push: ["A fifth? For this work? No.", "I'd sooner melt it down."],
      lowball: ["Out of the question. And mind your cheek.", "I've thrown people in the quench for less."],
    },
  },
  apothecary: {
    won: {
      nudge: ["Oh, very well. A little off.", "For a regular face, yes."],
      push: ["You drive a bargain. A fifth off, and not a word to anyone.", "Hm. It is nearly past its best. Agreed."],
      lowball: ["…You know, nobody ever asks. All right. All right!", "Daylight robbery. I rather admire it. Take it."],
    },
    lost: {
      nudge: ["I'm afraid not. Those herbs don't pick themselves.", "No, no. The price stands."],
      push: ["A fifth? I have a cauldron to feed.", "Certainly not."],
      lowball: ["I shall pretend I did not hear that.", "At that price you may lick the spoon, and nothing more."],
    },
  },
};

export function haggleLine(shop: KeeperShop, deal: Deal, pick = 0): string {
  const lines = HAGGLE_LINES[shop][deal.pct > 0 ? "won" : "lost"][deal.ask];
  return lines[Math.abs(Math.floor(pick)) % lines.length];
}

// ---------- what the keepers sell ----------

/** How many of each ready-made potion, flask or bomb the apothecary will sell one customer in a day. */
export const SHELF_DAILY = 3;

/**
 * What the apothecary asks a customer in tier 1 gear for one made up and ready, in gold (shelfPrice: more for one in
 * better). Dearer than making it yourself from what you gathered (herbs and mushrooms fetch 3 gold apiece at the
 * stall), which is the point of gathering. The fire bomb, poison flask and healing potion are each about 30% cheaper than a Rogue's Contraband of it at every tier
 * (zone/kit.ts CONTRABAND_PRICE): he sells only so many a day, and only in the Harbor.
 */
export const SHELF_PRICES: Record<Throwable, number> = {
  healing: 10,
  poison: 9,
  fire: 11,
  oil: 7,
  water: 4,
  acid: 13,
  slime: 9,
  torch: 4,
};

/** What each tier of the customer's gear past the first adds to a price on the shelf, as a share of it: the pace Contraband's price grows at. */
export const SHELF_GROWTH = 0.35;

/** What the apothecary asks for one of these, before any haggling, of a customer geared for `tier` (gear.ts ownedTier; it may be a fraction). */
export const shelfPrice = (kind: Throwable, tier: number): number => Math.round(SHELF_PRICES[kind] * (1 + SHELF_GROWTH * (Math.max(1, tier) - 1)));

/** The key a ready-made flask is bought and haggled over by. */
export const shelfKey = (kind: Throwable) => `flask:${kind}`;

/** The armour the smith forges, besides a weapon and something for the off hand. Nothing she could not also work on later: no boots, rings or amulets. */
const FORGE_ARMOUR: Slot[] = ["body", "helmet", "legs"];

export interface ForgeEntry {
  index: number;
  item: ItemDef;
  price: number;
}

/** The key a piece on the smith's rack is bought and haggled over by. */
export const forgeKey = (index: number) => `gear:${index}`;

/**
 * What the smith has made for one customer on one day: a weapon for their class, a piece for the off hand, and
 * two pieces of armour, none legendary, at their island tier (as the market stall's are). Deterministic in the seed, like the market stall's stock, so the server
 * re-derives it to check a purchase instead of storing it. Not the same pieces as the stall has that day.
 */
export function forgeStock(seed: string, classId: string, tier: number): ForgeEntry[] {
  const rng = makeRng(seedFromString(`forge|${seed}`));
  const first = Math.floor(rng.next() * FORGE_ARMOUR.length);
  const slots: Slot[] = ["main_hand", "off_hand", FORGE_ARMOUR[first], FORGE_ARMOUR[(first + 1 + Math.floor(rng.next() * (FORGE_ARMOUR.length - 1))) % FORGE_ARMOUR.length]];
  return slots.map((slot, index) => {
    const item = rollItem(rng, classId, 0.3, tier, slot, { maxRarity: SHOP_TOP_RARITY });
    return { index, item, price: itemPrice(item) };
  });
}

/** The key the smith's work on one item is haggled over by. */
export const workKey = (itemId: number) => `work:${itemId}`;
