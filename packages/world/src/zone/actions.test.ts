// What a client's message comes to as an action (actions.ts, devops.ts). What each action does has tests of its own, by area.
import { describe, expect, it } from "vitest";
import { must, unit } from "../test/zoneBoard";
import { packUsedBy, zoneActionFrom } from "./actions";
import { duel } from "./testkit";
import { stepZone } from "./zone";
import type { ZoneAction } from "./types";

const read = (message: object, dev = false) => zoneActionFrom({ unit: "ann", ...message }, "ann", dev);
const at = { q: 1, r: 2 };

/** A whole message for every action a player takes: one missing here does not compile. */
const MESSAGES: { [K in Extract<ZoneAction, { unit: string; by: string }>["type"]]: object } = {
  move: { to: at, from: { q: 0, r: 2 }, wary: true },
  use: { ability: "bash", target: "e1", at, lean: { q: 0.2, r: 0 }, hexes: [at, at], leans: [null, { q: 0.1, r: 0.1 }], targets: ["e1", "e2"] },
  common: { what: "shove", target: "e1", at },
  throw: { item: "fire", at },
  drink: { item: "healing" },
  light: {},
  pickup: { at },
  stow: {},
  open: { poi: "box" },
  loot: { spot: "box" },
  take: { spot: "box", uid: 3 },
  unlock: { poi: "gate" },
  forage: { poi: "caps" },
  harpoon: { station: "harpoon-port", aim: { x: -3, y: 1.5 } },
  steer: { dir: -1 },
  cannon: { station: "cannon-port", target: "e1" },
  patch: { leak: 2 },
  end_turn: {},
};

describe("a client's message", () => {
  it("is read whole, whatever the action, with who sent it from the connection and nothing in it that was not asked for", () => {
    for (const [type, parts] of Object.entries(MESSAGES)) {
      expect(read({ type, ...parts, by: "bo", hero: "x" }), type).toEqual({ type, by: "ann", unit: "ann", ...parts });
      expect(read({ type, ...parts, calm: true }), type).toMatchObject({ calm: true });
      expect(zoneActionFrom({ type, ...parts }, "ann", true), `${type} with no unit`).toBeNull();
    }
  });

  it("is dropped if it is no action of a player's, whatever its name", () => {
    for (const type of ["join", "away", "stock", "time", "timeout", "dance", "constructor", "__proto__", 3, null, undefined]) expect(read({ type }, true)).toBeNull();
    for (const raw of [null, undefined, "move", 4, []]) expect(zoneActionFrom(raw, "ann", true)).toBeNull();
  });

  it("is dropped if a part it cannot do without is missing or makes no sense", () => {
    // Everything but these asks for something.
    const bare = ["light", "stow", "end_turn"];
    for (const type of Object.keys(MESSAGES)) expect(read({ type }) === null, type).toBe(!bare.includes(type));
    expect(read({ type: "steer", dir: 2 })).toBeNull();
    expect(read({ type: "harpoon", station: "harpoon-port", aim: { x: "3", y: 1 } })).toBeNull();
    expect(read({ type: "throw", item: "fire", at: { q: 0.5, r: 1 } })).toBeNull();
  });

  it("fires a cannon at one thing only: what is adrift, else a spot, else an enemy", () => {
    const all = { type: "cannon", station: "cannon-port", adrift: 4, aim: { x: 1, y: 2 }, target: "e1" };
    const cannon = { type: "cannon", by: "ann", unit: "ann", station: "cannon-port" };
    expect(read(all)).toEqual({ ...cannon, adrift: 4 });
    expect(read({ ...all, adrift: undefined })).toEqual({ ...cannon, aim: { x: 1, y: 2 } });
    expect(read({ ...all, adrift: undefined, aim: undefined })).toEqual({ ...cannon, target: "e1" });
  });

  it("gives an order of the dev toolbox's only on a development deployment, and only one there is", () => {
    const paint = { type: "dev", dev: { op: "paint", kind: "web", hexes: [at, "x"] } };
    expect(read(paint)).toBeNull();
    // (Any ground there is, webs too.)
    expect(read(paint, true)).toEqual({ type: "dev", by: "ann", dev: { op: "paint", kind: "web", hexes: [at] } });
    for (const op of ["toString", "dance", undefined]) expect(read({ type: "dev", dev: { op } }, true)).toBeNull();
    expect(read({ type: "dev", dev: { op: "paint", kind: "lava", hexes: [at] } }, true)).toBeNull();
  });
});

it("knows which actions draw on what a hero carries, and whose", () => {
  const using = Object.entries(MESSAGES).filter(([type, parts]) => packUsedBy(read({ type, ...parts })!) === "ann").map(([type]) => type);
  expect(using.sort()).toEqual(["drink", "light", "pickup", "stow", "throw"]);
  expect(packUsedBy({ type: "time", now: 1 })).toBeUndefined();
});

it("refuses a name that is no action or flask of the game's, even one every object answers to", () => {
  const { state } = duel();
  const ann = unit(state, "ann").pos;
  const near = { q: ann.q, r: ann.r + 1 };
  for (const name of ["__proto__", "constructor", "toString", "valueOf", "dance"]) {
    for (const message of [{ type: "common", what: name, at: near, target: "ann" }, { type: "throw", item: name, at: near }, { type: "drink", item: name }]) {
      expect(stepZone(state, read(message)!), `${message.type} ${name}`).toMatchObject({ ok: false, error: expect.stringMatching(/^No such/) });
    }
  }
  // (And what there is still goes.)
  must(state, read({ type: "drink", item: "healing" })!);
});
