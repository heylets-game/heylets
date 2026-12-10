import { describe, expect, it } from "vitest";
import { atlasNode, atlasRings, nodeOptions, type AtlasNode } from "./atlas";
import { PLAIN_CHARTER_COST, CHARTER_MODS, cleanCharter, needsCharter, rollCharter, charterChance, charterItem, charterKey, charterName, charterOfItem, charterOn } from "./charter";
import { makeRng } from "./rng";
import { MAX_MODS, ZONE_MODS, ZONE_MOD_IDS, bountyPay, modOf, modsOf, type ZoneMod, type ZoneModId } from "./zone";

const place = (mods: ZoneMod[], kind: AtlasNode["kind"] = "landfall") => ({ mods, kind });

describe("a charter", () => {
  it("is the list of what it carries, in the modifiers' own order, however it was written down", () => {
    expect(cleanCharter(["savage", "tangled"])).toEqual(["tangled", "savage"]);
    expect(cleanCharter("savage+tangled")).toEqual(["tangled", "savage"]);
    expect(charterKey(cleanCharter("swift+hardy+craggy")!)).toBe("craggy+hardy+swift");
    // A plain one carries nothing.
    expect(cleanCharter("")).toEqual([]);
    expect(cleanCharter([])).toEqual([]);
    // Not a stone: nothing at all, too much, something unknown, the same thing twice, two kinds of ground.
    for (const bad of [null, undefined, 7, "tangled+craggy+hardy+swift", "tangled+rainy", "hardy+hardy", "fouled+frozen", ["hardy", 3]]) expect(cleanCharter(bad), JSON.stringify(bad)).toBeNull();
  });

  it("is an item in a pack: one kind for the plain ones, and one for each thing a stone can carry", () => {
    expect(charterItem([])).toBe("charter");
    expect(charterItem(["tangled", "savage"])).toBe("charter:tangled+savage");
    expect(charterOfItem("charter")).toEqual([]);
    expect(charterOfItem("charter:savage+tangled")).toEqual(["tangled", "savage"]);
    for (const other of ["healing", "charter:", "charter:rainy", "charters", 4, null]) expect(charterOfItem(other), String(other)).toBeNull();
    // A plain one can always be cut, from what a hero can gather.
    expect(Object.values(PLAIN_CHARTER_COST).every((n) => n > 0)).toBe(true);
  });

  it("is needed to set out for anywhere but the places beside the Harbor", () => {
    expect(needsCharter({ ring: 0, kind: "harbor" })).toBe(false);
    expect(needsCharter({ ring: 1, kind: "landfall" })).toBe(false);
    expect(needsCharter({ ring: 2, kind: "landfall" })).toBe(true);
    expect(needsCharter({ ring: 9, kind: "lair" })).toBe(true);
  });

  it("is named for how much it carries", () => {
    expect(charterName([])).toBe("Blank charter");
    expect(charterName(["hardy"])).toBe("Faded charter");
    expect(charterName(["tangled", "hardy"])).toBe("Fine charter");
    expect(charterName(["tangled", "hardy", "swift"])).toBe("Sealed charter");
  });

  it("is found carrying one modifier near the Harbor and up to three far out, more often the further out", () => {
    for (const [tier, most] of [[1, 1], [3, 1], [5, 2], [7, 2], [9, 3], [30, 3]] as const) {
      const sizes = new Set<number>();
      for (let i = 0; i < 300; i++) {
        const stone = rollCharter(makeRng(i * 7 + tier), tier);
        expect(cleanCharter(stone), `${tier}: ${stone}`).toEqual(stone);
        sizes.add(stone.length);
      }
      expect(Math.max(...sizes), `tier ${tier}`).toBe(most);
      expect(Math.min(...sizes), `tier ${tier}`).toBe(Math.max(1, most - 1));
    }
    expect(charterChance(1)).toBeLessThan(charterChance(6));
    expect(charterChance(1)).toBeGreaterThanOrEqual(0.5);
    expect(charterChance(400)).toBeLessThanOrEqual(0.9);
    expect(CHARTER_MODS).toBe(3);
  });
});

describe("setting a charter into a place", () => {
  it("adds what the stone carries to what the place has", () => {
    expect(charterOn(place([]), ["tangled", "hardy"])).toEqual({ added: ["tangled", "hardy"], mods: ["tangled", "hardy"] });
    expect(charterOn(place(["craggy"]), ["hardy"])).toEqual({ added: ["hardy"], mods: ["craggy", "hardy"] });
    // A plain one adds nothing.
    expect(charterOn(place(["craggy"]), [])).toEqual({ added: [], mods: ["craggy"] });
  });

  it("does not take twice, nor lay a second kind of ground over the first, nor load a place past what it can carry", () => {
    expect(charterOn(place(["hardy"]), ["hardy", "swift"]).added).toEqual(["swift"]);
    expect(charterOn(place(["fouled"]), ["frozen", "savage"]).added).toEqual(["savage"]);
    const full = ZONE_MOD_IDS.filter((id) => ZONE_MODS[id].kind === "enemy").slice(0, MAX_MODS);
    expect(charterOn(place(full.slice(0, 3)), ["tangled", "craggy"]).added).toEqual(["tangled"]);
    expect(charterOn(place(full), ["tangled"]).added).toEqual([]);
    expect(charterOn(place(["fouled"]), ["frozen"])).toEqual({ added: [], mods: ["fouled"] });
  });

  it("under the earth takes only what changes the enemy", () => {
    expect(charterOn(place([], "seacave"), ["tangled", "hardy"]).added).toEqual(["hardy"]);
    expect(charterOn(place([], "seacave"), ["tangled", "fouled"]).added).toEqual([]);
  });

  it("makes the place's map with the stone's modifiers on it, and its bounty the richer", () => {
    const seed = "CREWAA";
    const node = atlasNode(seed, { q: 2, r: 1 });
    const stone: ZoneModId[] = ["hardy", "numerous"];
    const { added, mods } = charterOn(node, stone);
    expect(added.length).toBeGreaterThan(0);
    const plain = nodeOptions(seed, node, 2);
    const set = nodeOptions(seed, node, 2, added);
    expect(set.mods).toEqual(mods);
    expect(modsOf(set).pay).toBeGreaterThan(modsOf(plain).pay);
    expect(bountyPay(set.tier!, modsOf(set).pay).xp).toBeGreaterThan(bountyPay(plain.tier!, modsOf(plain).pay).xp);
    // Everything else about the map is as it was.
    expect({ ...set, mods: undefined }).toEqual({ ...plain, mods: undefined });
  });
});

describe("a lair's bounty", () => {
  it("is paid as a place some rings further out", () => {
    expect(atlasRings({ ring: 4, kind: "lair" })).toBeGreaterThan(atlasRings({ ring: 4, kind: "landfall" }));
    expect(atlasRings({ ring: 0, kind: "landfall" })).toBe(1);
  });
});

describe("a stone that carries ranks and boons", () => {
  it("raises what a place has of its own to the stone's rank, and never lowers it", () => {
    expect(charterOn(place(["hardy"]), ["hardy2"])).toEqual({ added: ["hardy2"], mods: ["hardy2"] });
    expect(charterOn(place(["hardy2"]), ["hardy"])).toEqual({ added: [], mods: ["hardy2"] });
    expect(charterOn(place(["hardy2"]), ["hardy2", "savage3"])).toEqual({ added: ["savage3"], mods: ["hardy2", "savage3"] });
    expect(cleanCharter("savage3+hardy2")).toEqual(["hardy2", "savage3"]);
    // A rank a thing has not got, or the same thing at two ranks, is no stone.
    expect(cleanCharter("swift3")).toBeNull();
    expect(cleanCharter("hardy+hardy2")).toBeNull();
  });

  it("lays its boons on any place, a sea cave too, beside its perils and not in their room", () => {
    const full: ZoneModId[] = ["tangled", "hardy", "savage", "swift"];
    expect(charterOn(place(full), ["gilded", "storied2"]).added).toEqual(["gilded", "storied2"]);
    expect(charterOn(place([], "seacave"), ["tangled", "gilded"]).added).toEqual(["gilded"]);
    expect(charterName(["gilded"])).toBe("Faded charter");
  });

  it("makes the bounty richer by its boons, and by more on a harder map", () => {
    const plain = bountyPay(4, 0);
    const gilded = bountyPay(4, 0, modsOf({ mods: ["gilded"] }));
    expect(gilded.gold[0]).toBeGreaterThan(plain.gold[0]);
    expect(gilded.xp).toBe(plain.xp);
    expect(bountyPay(4, 0, modsOf({ mods: ["storied2"] })).xp).toBeGreaterThan(bountyPay(4, 0, modsOf({ mods: ["storied"] })).xp);
    expect(bountyPay(4, 0, modsOf({ mods: ["laden"] })).gear).toBeGreaterThan(plain.gear);
    // The harder the map, the better it pays: and a boon is a share of that.
    const hard = modsOf({ mods: ["hardy3", "gilded"] });
    const gain = (share: number, sum: ReturnType<typeof modsOf>) => bountyPay(4, share, sum).gold[0] - bountyPay(4, share).gold[0];
    expect(gain(hard.pay, hard)).toBeGreaterThan(gain(0, modsOf({ mods: ["gilded"] })));
  });

  it("is found carrying perils or boons, by weight: most carry a peril, and a boon is the rarer find", () => {
    let [perils, boons, ranked] = [0, 0, 0];
    for (let i = 0; i < 1500; i++) {
      for (const mod of rollCharter(makeRng(i * 13 + 1), 12)) {
        if (ZONE_MODS[modOf(mod)!.id].kind === "boon") boons++;
        else perils++;
        if (modOf(mod)!.rank > 1) ranked++;
      }
    }
    expect(boons).toBeGreaterThan(100);
    expect(perils).toBeGreaterThan(boons * 2);
    expect(ranked).toBeGreaterThan(100);
    // Near the Harbor nothing is above its first rank.
    for (let i = 0; i < 300; i++) for (const mod of rollCharter(makeRng(i), 2)) expect(modOf(mod)!.rank).toBe(1);
  });
});
