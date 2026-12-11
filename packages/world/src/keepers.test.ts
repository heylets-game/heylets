import { describe, expect, it } from "vitest";
import { hexDistance } from "@heylets/core";
import { DEALER, HAGGLE_ASKS, HEX_DIRS, fittingHexes, KEEPER_HOUSES, KEEPER_PLACES, KEEPER_SHOPS, isKeeperHouse, isKeeperShop, keeperWallPieces, forgeStock, haggleChance, haggleLine, haggleOutcome, haggledPrice, keeperPath, keeperRoom, ownedTier, SHELF_PRICES, shelfPrice, smithyCost, tacticFor } from "./index";

describe("the apothecary's prices", () => {
  it("go by the best piece owned for each slot, averaged", () => {
    expect(ownedTier([])).toBe(1);
    expect(ownedTier([{ slot: "ring", tier: 2 }, { slot: "ring", tier: 10 }, { slot: "boots", tier: 4 }])).toBe(7);
  });

  it("start at the list and rise with tier, each well under a Rogue's Contraband of it", () => {
    expect(shelfPrice("healing", 1)).toBe(SHELF_PRICES.healing);
    // About what a Rogue in common gear of each tier has, measured on 2026-12-03.
    for (const [id, item] of [["contraband_firebomb", "fire"], ["contraband_poison", "poison"], ["contraband_healing", "healing"]] as const) {
      for (const [tier, dex, agi] of [[1, 21, 17], [5, 71, 61], [10, 137, 112], [20, 270, 218], [40, 511, 425], [60, 749, 624]]) {
        const contraband = tacticFor({ stats: { str: 0, int: 0, vit: 0, wis: 0, dex, agi }, level: 1 }, id).price!.gold;
        const share = shelfPrice(item, tier) / contraband;
        expect(share, `${item} at tier ${tier}`).toBeGreaterThan(0.6);
        expect(share, `${item} at tier ${tier}`).toBeLessThan(0.8);
      }
    }
  });
});

describe("the keepers' rooms", () => {
  it("lets a customer walk from the door to the keeper in every one, around the fittings", () => {
    for (const shop of KEEPER_HOUSES) {
      const room = keeperRoom(shop);
      const door = room.pois.find((p) => p.kind === "door")!.pos;
      const place = KEEPER_PLACES[shop];
      expect(keeperPath(shop, room, door, place.stand)).not.toBeNull();
      // The keeper's own spot and the fittings are walked around.
      expect(keeperPath(shop, room, door, place.keeperPos)).toBeNull();
      for (const p of place.fittings.flatMap(fittingHexes)) {
        expect(room.tiles.find((t) => t.q === p.q && t.r === p.r)?.biome).toBe("floor");
        expect(keeperPath(shop, room, door, p)).toBeNull();
      }
    }
  });
});

describe("the Chartmaker", () => {
  it("is a keeper's room like the others, with a keeper of its own, and is not one of the crew's shops", () => {
    expect(KEEPER_HOUSES).toEqual([...KEEPER_SHOPS, "galley", "chartmaker"]);
    expect(isKeeperHouse("chartmaker")).toBe(true);
    // Nothing is haggled over there, and nobody had to build it.
    expect(isKeeperShop("chartmaker")).toBe(false);
    const place = KEEPER_PLACES.chartmaker;
    expect(place.title).toBe("Charter & Trade");
    expect(place.keeper.id).toBe("keeper:chartmaker");
    // Nobody shares a name or a look with her.
    for (const shop of KEEPER_SHOPS) {
      expect(KEEPER_PLACES[shop].keeper.name).not.toBe(place.keeper.name);
      expect(KEEPER_PLACES[shop].keeper.look).not.toBe(place.keeper.look);
    }
    // She works at her counter, and nothing stands on her spot or the customer's, or on another's hex.
    expect(place.fittings.find((f) => f.id === place.work.fitting)?.model).toBe("chart_counter");
    const hexes = place.fittings.flatMap(fittingHexes).map((p) => `${p.q},${p.r}`);
    expect(new Set(hexes).size).toBe(hexes.length);
    for (const p of [place.keeperPos, place.stand]) expect(hexes).not.toContain(`${p.q},${p.r}`);
  });

  it("has Hollis, the trader, at a spot of his own: walked up to, not through", () => {
    const place = KEEPER_PLACES.chartmaker;
    const room = keeperRoom("chartmaker");
    const door = room.pois.find((p) => p.kind === "door")!.pos;
    const [hollis] = place.partners!;
    expect(hollis.keeper).toBe(DEALER);
    expect(hollis.deals).toBe("materials");
    const k = (p: { q: number; r: number }) => `${p.q},${p.r}`;
    const taken = [...place.fittings.flatMap(fittingHexes), place.keeperPos, place.stand].map(k);
    expect(taken).not.toContain(k(hollis.pos));
    expect(taken).not.toContain(k(hollis.stand));
    // Across his counter from his customer: two hexes, the counter between.
    expect(hexDistance(hollis.pos, hollis.stand)).toBe(2);
    expect(keeperPath("chartmaker", room, door, hollis.stand)!.at(-1)).toEqual(hollis.stand);
    expect(keeperPath("chartmaker", room, door, hollis.pos)).toBeNull();
    expect(room.pois.find((p) => p.id === DEALER.id)).toMatchObject({ kind: "dealer", pos: hollis.stand });
    // Nobody else in town works with a partner, and he is in no other room.
    for (const shop of KEEPER_HOUSES) if (shop !== "chartmaker") expect(KEEPER_PLACES[shop].partners ?? []).toEqual([]);
  });

  it("is a shop: an aisle up the middle, each of them behind a counter on their own side of it", () => {
    const place = KEEPER_PLACES.chartmaker;
    const room = keeperRoom("chartmaker");
    const door = room.pois.find((p) => p.kind === "door")!.pos;
    const [hollis] = place.partners!;
    const counter = (model: string) => place.fittings.find((f) => f.model === model)!;
    // Hers on the left of the door, his on the right; each keeper behind theirs and each customer in front of it.
    const x = (p: { q: number; r: number }) => p.q + p.r / 2;
    for (const [who, stand, c, side] of [[place.keeperPos, place.stand, counter("chart_counter"), -1], [hollis.pos, hollis.stand, counter("trade_counter"), 1]] as const) {
      expect(Math.sign(x(who) - x(door))).toBe(side);
      expect(who.r).toBeLessThan(c.r);
      expect(stand.r).toBeGreaterThan(c.r);
      expect(c.covers?.length).toBe(1);
    }
    // The aisle: a straight walk from the door up the middle to between the two counters.
    const walk = keeperPath("chartmaker", room, door, { q: door.q + 1, r: 3 })!;
    expect(walk).not.toBeNull();
    expect(walk.length).toBe(door.r - 3);
  });

  it("hangs its lights round the walls, clear of the racks", () => {
    const room = keeperRoom("chartmaker");
    const pieces = keeperWallPieces("chartmaker");
    expect(pieces.map((p) => p.model)).toEqual(KEEPER_PLACES.chartmaker.wall);
    expect(new Set(pieces.map((p) => `${p.pos.q},${p.pos.r},${p.side}`)).size).toBe(pieces.length);
    const tall = KEEPER_PLACES.chartmaker.fittings.filter((f) => f.model.startsWith("scroll_rack") || f.model.startsWith("goods_rack")).map((f) => `${f.q},${f.r}`);
    expect(tall).toHaveLength(5);
    for (const p of pieces) {
      const front = { q: p.pos.q + HEX_DIRS[p.side].q, r: p.pos.r + HEX_DIRS[p.side].r };
      expect(room.tiles.find((t) => t.q === front.q && t.r === front.r)?.biome).toBe("floor");
      expect(tall).not.toContain(`${front.q},${front.r}`);
    }
  });
});

describe("the smithy's walls", () => {
  it("hangs each weapon and light on its own spot of a back or side wall, facing the floor and not over the forge or a rack", () => {
    const room = keeperRoom("smithy");
    const pieces = keeperWallPieces("smithy");
    expect(pieces).toHaveLength(KEEPER_PLACES.smithy.wall!.length);
    expect(new Set(pieces.map((p) => `${p.pos.q},${p.pos.r},${p.side}`)).size).toBe(pieces.length);
    const tall = KEEPER_PLACES.smithy.fittings.filter((f) => ["forge", "weapon_rack", "armor_stand"].includes(f.model)).map((f) => `${f.q},${f.r}`);
    for (const p of pieces) {
      expect(room.tiles.find((t) => t.q === p.pos.q && t.r === p.pos.r)?.biome).toBe("wall");
      const front = { q: p.pos.q + HEX_DIRS[p.side].q, r: p.pos.r + HEX_DIRS[p.side].r };
      expect(room.tiles.find((t) => t.q === front.q && t.r === front.r)?.biome).toBe("floor");
      expect(tall).not.toContain(`${front.q},${front.r}`);
    }
    // The apothecary's walls have only candles, hung lower than the smith's weapons.
    expect(keeperWallPieces("apothecary").map((p) => p.model)).toEqual(KEEPER_PLACES.apothecary.wall);
    for (const p of keeperWallPieces("smithy")) expect(p.y).toBe(p.model === "sconce" || p.model === "wall_lantern" ? 1.35 : 1.72);
  });
});

describe("the galley", () => {
  it("hangs its pans, onions and lights round the walls, clear of the range and the shelves", () => {
    const room = keeperRoom("galley");
    const pieces = keeperWallPieces("galley");
    expect(pieces.map((p) => p.model)).toEqual(KEEPER_PLACES.galley.wall);
    expect(new Set(pieces.map((p) => `${p.pos.q},${p.pos.r},${p.side}`)).size).toBe(pieces.length);
    const tall = KEEPER_PLACES.galley.fittings.filter((f) => ["cook_range", "larder_shelf", "plate_dresser"].includes(f.model)).map((f) => `${f.q},${f.r}`);
    expect(tall).toHaveLength(3);
    for (const p of pieces) {
      const front = { q: p.pos.q + HEX_DIRS[p.side].q, r: p.pos.r + HEX_DIRS[p.side].r };
      expect(room.tiles.find((t) => t.q === front.q && t.r === front.r)?.biome).toBe("floor");
      expect(tall).not.toContain(`${front.q},${front.r}`);
    }
  });

  it("has a cook in it who sells nothing and is not haggled with", () => {
    expect(isKeeperHouse("galley")).toBe(true);
    expect(isKeeperShop("galley")).toBe(false);
    expect(KEEPER_PLACES.galley.keeper.id).toBe("keeper:galley");
  });
});

describe("haggling", () => {
  it("is less likely the more is asked, and better for a Bard, and never certain", () => {
    const chances = HAGGLE_ASKS.map((a) => haggleChance(a.id, "paladin"));
    expect([...chances].sort((a, b) => b - a)).toEqual(chances);
    expect(haggleChance("push", "bard")).toBeGreaterThan(haggleChance("push", "paladin"));
    for (const a of HAGGLE_ASKS) for (const c of ["paladin", "bard"]) expect(haggleChance(a.id, c)).toBeGreaterThan(0), expect(haggleChance(a.id, c)).toBeLessThan(100);
  });

  it("takes off what was asked when the roll is under the chance, and nothing otherwise", () => {
    expect(haggleOutcome("nudge", "paladin", 0)).toEqual({ ask: "nudge", pct: 10 });
    expect(haggleOutcome("nudge", "paladin", 99.9)).toEqual({ ask: "nudge", pct: 0 });
    expect(haggleLine("smithy", { ask: "lowball", pct: 35 }, 3)).toBeTruthy();
  });

  it("rounds in the keeper's favour and never below a gold piece", () => {
    expect(haggledPrice(28, 10)).toBe(26);
    expect(haggledPrice(1, 35)).toBe(1);
    expect(haggledPrice(0, 35)).toBe(0);
    expect(smithyCost({ kind: "weapon" }, 0, 20)).toEqual({ gold: 32, resources: { iron: 3 } });
    expect(smithyCost({ kind: "armor" }, 0, 20)).toEqual({ gold: 0, resources: { iron: 2, copper: 2 } });
  });
});

describe("the smith's rack", () => {
  it("is the same for the same customer and day, a weapon first and no trinkets", () => {
    const a = forgeStock("ann|2026-11-16", "paladin", 4);
    expect(forgeStock("ann|2026-11-16", "paladin", 4)).toEqual(a);
    expect(a).toHaveLength(4);
    expect(a[0].item.kind).toBe("weapon");
    for (const e of a) expect(e.item.kind).not.toBe("trinket");
    expect(new Set(a.map((e) => e.item.slot)).size).toBe(4);
  });
});
