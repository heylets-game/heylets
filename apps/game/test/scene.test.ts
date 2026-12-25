// What the map is drawn from (client/zone/scene.ts, and the outlines of client/zone/aiming.ts): the picture, never
// the server's state (docs/shown-state.md).

import { posKey, type HexPos } from "@heylets/core";
import { createZone, standInHero, stepZone, zoneOptions, zoneView, shownOf, type LootSpot, type Shown, type Unit, type ZoneState } from "@heylets/world";
import { describe, expect, it, vi } from "vitest";
import { believeShown } from "../src/client/zone/ahead";
import { auraOverlays, lootOverlays, noticeOverlays } from "../src/client/zone/aiming";
import { sceneOf, type SceneAround } from "../src/client/zone/scene";

// The client's modules read the page's address as they load: there is none here.
vi.hoisted(() => vi.stubGlobal("location", { search: "", hash: "" }));

/** A meadow with a band of wolves and Ann walked in, as the server has it. */
function meadow(): ZoneState {
  const options = zoneOptions({ size: "small", biome: "meadow", groups: 1, kinds: ["wolf"], elevation: 0, obstacles: 0, clear: 3, party: 1 });
  const step = stepZone(createZone("TEST", "scene", options), { type: "join", hero: standInHero("paladin", "ann", 1)! });
  if (!step.ok) throw new Error(step.error);
  return step.state;
}

const state = meadow();
const view = zoneView(state, "ann");
/** A copy of the picture of it, to change. */
const picture = (): Shown => structuredClone(shownOf(view));
const around = (more: Partial<SceneAround> = {}): SceneAround => ({ code: "TEST", map: view.map, options: view.options, you: "ann", fighting: false, reach: new Map(), spot: null, ...more });
const annIn = (shown: Shown) => shown.units.find((u) => u.id === "ann")!;
const wolfIn = (shown: Shown) => shown.units.find((u) => u.side === "enemy")!;
const hex = (q: number, r: number): HexPos => ({ q, r });
const shieldOn = (unit: Unit, points: number) => unit.conditions.push({ kind: "bolstered", rounds: 2, amount: points });

describe("the scene", () => {
  it("has each unit where the picture has it, with the picture's HP and shield", () => {
    const shown = picture();
    const ann = annIn(shown);
    Object.assign(ann, { pos: hex(9, 9), hp: 3 });
    shieldOn(ann, 4);
    const wolf = wolfIn(shown);
    Object.assign(wolf, { pos: hex(8, 8), hp: wolf.maxHp - 1 });
    const { world } = sceneOf(shown, around());
    expect(world.heroes[0]).toMatchObject({ id: "ann", pos: hex(9, 9), hp: 3, maxHp: ann.maxHp, shield: 4 });
    expect(world.units!.find((u) => u.id === wolf.id)).toMatchObject({ pos: hex(8, 8), hp: (wolf.maxHp - 1) / wolf.maxHp });
  });

  it("gives an enemy's shield to its bar, and puts the bar up for it", () => {
    const shown = picture();
    const wolf = wolfIn(shown);
    const plain = sceneOf(shown, around()).world.units!.find((u) => u.id === wolf.id)!;
    expect(plain.hp).toBeUndefined();
    expect(plain.shield).toBeUndefined();
    shieldOn(wolf, 5);
    const shielded = sceneOf(shown, around()).world.units!.find((u) => u.id === wolf.id)!;
    expect(shielded).toMatchObject({ hp: 1, shield: 5 / wolf.maxHp, shieldPoints: 5 });
  });

  it("lays the fallen where they fell, chests as the picture left them, and the spoils as a hoard", () => {
    const shown = picture();
    const spot = (more: Partial<LootSpot>): LootSpot => ({ id: "x", kind: "body", pos: hex(2, 2), name: "Wolf", loot: {}, ...more }) as LootSpot;
    shown.loot = [spot({ id: "dead", unit: "wolf" }), spot({ id: "spoils", kind: "spoils", pos: hex(3, 3) })];
    shown.pois = [{ id: "chest", kind: "cache", pos: hex(4, 4), hidden: false, cleared: true, usedBy: [], enemies: [] }];
    const { world } = sceneOf(shown, around());
    expect(world.units!.find((u) => u.id === "dead")).toMatchObject({ kind: "wolf", pos: hex(2, 2), down: true });
    expect(world.map.pois.map((p) => [p.id, p.kind, p.cleared])).toEqual([["chest", "cache", true], ["spoils", "cache", true]]);
  });

  it("leaves out what the dark hides and what the void took", () => {
    const shown = picture();
    const [first, second] = shown.units.filter((u) => u.side === "enemy");
    shown.dark = [first.id];
    second.lost = "void";
    const drawn = sceneOf(shown, around()).world.units!.map((u) => u.id);
    expect(drawn).not.toContain(first.id);
    expect(drawn).not.toContain(second.id);
  });

  it("marks a hero a pit has as having no body to draw, and no one else", () => {
    const shown = picture();
    expect(sceneOf(shown, around()).world.heroes[0].under).toBeUndefined();
    Object.assign(annIn(shown), { down: true, hp: 0, under: "lava" });
    expect(sceneOf(shown, around()).world.heroes[0]).toMatchObject({ down: true, under: true });
  });

  it("keeps a doorway shut till its door is seen to open", () => {
    const shown = picture();
    const at = view.map.tiles[0];
    // The rules have it open already: cave floor.
    const tiles = view.map.tiles.map((t, i) => (i === 0 ? { ...t, biome: "cave" as const } : t));
    const door = { id: "door", kind: "gate" as const, pos: hex(at.q, at.r), hidden: false, cleared: false, usedBy: [], enemies: [] };
    const map = { ...view.map, tiles };
    shown.pois = [door];
    const drawn = () => sceneOf(shown, around({ map })).world.map.tiles;
    const first = drawn();
    expect(first[0].biome).toBe("gate");
    expect(first.slice(1)).toEqual(tiles.slice(1));
    // The same ground again until something changes, so it is not all drawn anew.
    expect(drawn()).toBe(first);
    shown.pois = [{ ...door, cleared: true }];
    expect(drawn()).toBe(tiles);
  });

  it("lights a cave from the picture's torches", () => {
    const shown = picture();
    shown.lights = { [posKey(hex(1, 2))]: { rounds: 3, by: null } };
    annIn(shown).torch = 3;
    const cave = sceneOf(shown, around({ options: { biome: "caves" } })).world;
    expect(cave.kind).toBe("caverns");
    expect(cave.lights).toEqual([hex(1, 2)]);
    expect(cave.heroes[0]).toMatchObject({ torch: true, outfit: { off_hand: { ref: "torch" } } });
    expect(sceneOf(shown, around()).world.lights).toBeUndefined();
  });

  it("has only the walls, ground and marks the picture has", () => {
    const shown = picture();
    expect(sceneOf(shown, around()).weather).toEqual([]);
    const wall: Shown["weather"][number] = { kind: "wall", hexes: [hex(1, 1)], rounds: 2, by: "ann", side: "hero", touched: {} };
    shown.weather = [wall];
    shown.surfaces = { "1,2": { kind: "fire", rounds: 1, by: null } };
    annIn(shown).conditions.push({ kind: "charted", rounds: 2, at: hex(5, 5) });
    expect(sceneOf(shown, around())).toMatchObject({ weather: [wall], surfaces: shown.surfaces, charts: [hex(5, 5)] });
  });

  it("stands a hero walked ahead where they were shown ending", () => {
    const shown = believeShown(picture(), [{ n: 1, kind: "walk", unit: "ann", from: annIn(picture()).pos, path: [hex(7, 7)], cost: 1, at: 0 }]);
    expect(sceneOf(shown, around()).world.heroes[0].pos).toEqual(hex(7, 7));
  });

  it("lights no walk as a turn's until the fight is seen to start", () => {
    const shown = picture();
    expect(sceneOf(shown, around({ fighting: true })).world.freeRoam).toBe(true);
    shown.encounter = { round: 1, order: ["ann"], init: {}, acting: ["ann"], done: [], budgets: {}, reacted: [], turnNo: 0, deadline: null };
    const { world } = sceneOf(shown, around({ fighting: true }));
    expect(world.freeRoam).toBe(false);
    expect(world.heroes[0].active).toBe(true);
  });
});

describe("the outlines of how things stand", () => {
  const stand = { map: view.map, hero: { id: "ann", side: "hero" as const } };

  it("keeps a band's sight till the picture has it alerted", () => {
    const shown = picture();
    expect(noticeOverlays(shown, stand)).toHaveLength(1);
    for (const band of Object.keys(shown.groups)) shown.groups[band] = { ...shown.groups[band], alerted: true };
    expect(noticeOverlays(shown, stand)).toEqual([]);
  });

  it("rings an aura round its bearer in the picture, and what is left to search", () => {
    const shown = picture();
    annIn(shown).conditions.push({ kind: "beacon", rounds: 2 });
    expect(auraOverlays(shown, stand)).toHaveLength(1);
    shown.loot = [{ id: "dead", kind: "body", pos: hex(2, 2), name: "Wolf", loot: {} } as unknown as LootSpot];
    expect(lootOverlays(shown, "ann", "ann").map((o) => o.hexes)).toEqual([[hex(2, 2)]]);
  });
});
