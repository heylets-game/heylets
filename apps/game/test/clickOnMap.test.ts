import { describe, expect, it, vi } from "vitest";
import type { HexPos } from "@heylets/core";
import { zoneReach, type Unit } from "@heylets/world";
import type { clickOnMap as Click } from "../src/client/zone/clickOnMap";

const setZoneDev = vi.hoisted(() => vi.fn());
vi.mock("../src/client/zone/zoneDev", async (real) => ({ ...(await real<object>()), setZoneDev }));
// (The aim's own pieces reach the page they are on as they load.)
vi.stubGlobal("location", new URL("http://game.test/"));
const { makeAimer } = await import("../src/client/zone/aiming");
const { clickOnMap } = await import("../src/client/zone/clickOnMap");
const { asState } = await import("../src/client/zone/viewShared");

type Now = Parameters<typeof Click>[3];

const unit = (id: string, side: "hero" | "enemy", q: number, r: number, more: object = {}) => ({ id, name: id, side, pos: { q, r }, hp: 9, maxHp: 9, conditions: [], abilities: [], items: {}, stats: {}, kind: "paladin", level: 1, ...more }) as unknown as Unit;

/** A flat field with these on it, your hero `ann` at 0,0, and everything a click may ask for listened to. */
function field({ units = [], pois = [], landing, ...more }: { units?: Unit[]; pois?: object[]; landing?: HexPos } & Partial<Now> = {}) {
  const tiles: object[] = [];
  for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) tiles.push({ q, r, terrain: "grass", height: 1, ...(landing?.q === q && landing.r === r ? { prop: "landing" } : {}) });
  const ann = unit("ann", "hero", 0, 0);
  const state = { you: "ann", units: [ann, ...units], map: { tiles, pois }, options: { biome: "meadow" }, encounter: null, surfaces: {}, loot: [] } as unknown as NonNullable<Now["state"]>;
  const z = asState(state);
  const tacticNow = (() => ({ shape: "single", range: 1, effects: [] })) as unknown as Now["tacticNow"];
  const said = { walkTo: vi.fn(), use: vi.fn(), common: vi.fn(), reachFor: vi.fn(), declare: vi.fn(), pickHero: vi.fn(), setNote: vi.fn(), setWhichOne: vi.fn(), setPick: vi.fn(), send: vi.fn(), leave: vi.fn(), leaveOnArrival: vi.fn(), search: vi.fn(), searchOnArrival: vi.fn(), sea: vi.fn(() => false) };
  const beside = new Map([[-1, 0], [0, -1], [1, -1], [1, 0], [2, 0]].map(([q, r]) => [`${q},${r}`, { pos: { q, r }, cost: Math.abs(q) + Math.abs(r), stop: true }]));
  const now = {
    state, z, act: ann, selfId: "ann", enc: null, mine: [ann], fighting: false, ending: false, foe: null, dev: { tool: null }, pick: null,
    reach: beside as unknown as ReturnType<typeof zoneReach>, aimer: makeAimer({ state, z, act: ann, selfId: "ann" }), tacticNow, leanIn: () => undefined,
    hands: said, voyage: { click: said.sea }, loot: said, way: said, over: () => ({ x: 1, y: 2 }),
    pickHero: said.pickHero, setNote: said.setNote, setWhichOne: said.setWhichOne, setPick: said.setPick, send: said.send,
    ...more,
  } as unknown as Now;
  return { said, now, click: (q: number, r: number, on?: string, chosen?: boolean) => clickOnMap({ q, r }, on, chosen, now) };
}

describe("a click on the map", () => {
  it("walks to open ground, and calls off whatever was to happen on arrival", () => {
    const { said, click } = field();
    click(2, 0);
    expect(said.walkTo.mock.calls[0][0]).toEqual({ q: 2, r: 0 });
    expect(said.leaveOnArrival).toHaveBeenCalledWith(null);
    expect(said.searchOnArrival).toHaveBeenCalledWith(null);
  });

  it("is the voyage's first on open water, but not where someone stands", () => {
    const sea = field({ units: [unit("squid", "enemy", 2, 0)] });
    sea.said.sea.mockReturnValue(true);
    sea.click(1, 1);
    expect(sea.said.walkTo).not.toHaveBeenCalled();
    sea.click(2, 0);
    expect(sea.said.sea).toHaveBeenCalledTimes(1);
  });

  it("opens a chest from beside it, and walks up to one further off", () => {
    const chest = (q: number) => [{ id: "c", kind: "cache", pos: { q, r: 0 } }];
    const near = field({ pois: chest(1) });
    near.click(1, 0);
    expect(near.said.reachFor.mock.calls[0][0]).toEqual({ type: "open", unit: "ann", poi: "c" });
    const far = field({ pois: chest(3) });
    far.click(3, 0);
    expect(far.said.reachFor).not.toHaveBeenCalled();
    expect(far.said.walkTo.mock.calls[0][0]).toEqual({ q: 2, r: 0 });
  });

  it("leaves by the landing from beside it, and once there from further off", () => {
    const near = field({ landing: { q: 1, r: 0 } });
    near.click(1, 0);
    expect(near.said.leave).toHaveBeenCalled();
    const far = field({ landing: { q: 3, r: 0 } });
    far.click(3, 0);
    expect(far.said.leave).not.toHaveBeenCalled();
    expect(far.said.leaveOnArrival).toHaveBeenLastCalledWith({ q: 3, r: 0 });
  });

  it("asks which one is meant when two on the hex could be, and not again once told", () => {
    const { said, click } = field({ units: [unit("a", "enemy", 1, 0), unit("b", "enemy", 1, 0)], pick: { kind: "ability", id: "bash" } });
    click(1, 0);
    expect(said.setWhichOne).toHaveBeenLastCalledWith({ pos: { q: 1, r: 0 }, ids: ["a", "b"], x: 1, y: 2 });
    expect(said.use).not.toHaveBeenCalled();
    click(1, 0, "b", true);
    expect(said.use.mock.calls[0]).toEqual(["bash", expect.objectContaining({ target: "b" })]);
  });

  it("does nothing while the fight's end is still being shown", () => {
    const { said, click } = field({ ending: true });
    click(2, 0);
    expect(said.walkTo).not.toHaveBeenCalled();
  });

  it("is the dev's in the sandbox: picks an enemy to play, walks it, and goes back to a hero", () => {
    const foe = unit("foe", "enemy", 2, 0);
    const box = field({ units: [foe] });
    Object.assign(box.now.state!, { sandbox: true });
    const now = { ...box.now, enc: { order: ["ann", "foe"] } } as unknown as Now;
    clickOnMap({ q: 2, r: 0 }, undefined, undefined, now);
    expect(setZoneDev).toHaveBeenLastCalledWith({ picked: "foe", tool: null });
    clickOnMap({ q: 1, r: 1 }, undefined, undefined, { ...now, foe });
    expect(box.said.send).toHaveBeenCalledWith({ type: "move", unit: "foe", to: { q: 1, r: 1 } });
    clickOnMap({ q: 0, r: 0 }, undefined, undefined, { ...now, foe });
    expect(setZoneDev).toHaveBeenLastCalledWith({ picked: null });
    expect(box.said.pickHero).toHaveBeenCalledWith("ann");
    expect(box.said.walkTo).not.toHaveBeenCalled();
  });
});
