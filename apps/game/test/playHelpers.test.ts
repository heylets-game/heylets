// What the playback asks of an update's events and of where the fight stands (client/zone/playHelpers.ts).

import { describe, expect, it } from "vitest";
import "./playPage";
import type { ZoneEvent } from "@heylets/world";
import { heldBack, marches, nextShown, walksAlong } from "../src/client/zone/playHelpers";

const at = (q: number, r = 0) => ({ q, r });
const changed: ZoneEvent = { t: "changed", units: { foe: { conditions: [] } } };
const began = (id: string): ZoneEvent => ({ t: "began", id });
const moved = (id: string, q: number): ZoneEvent => ({ t: "moved", id, path: [at(q)] });

describe("being kept from acting by what is still being shown", () => {
  it("holds through the enemy's turns, and through the end of a fight the server is done with", () => {
    expect(heldBack({ fighting: true, shownFighting: true, watching: true })).toBe("watching");
    expect(heldBack({ fighting: false, shownFighting: true, watching: false })).toBe("ending");
  });
  it("lets go on your own turn, out of any fight, and once the end has been shown", () => {
    expect(heldBack({ fighting: true, shownFighting: true, watching: false })).toBeNull();
    expect(heldBack({ fighting: false, shownFighting: false, watching: false })).toBeNull();
  });
});

describe("walking along with the one being played", () => {
  const fight = { order: ["bo", "foe"] };
  it("is not for one still drawn in a fight that is over for the server", () => {
    expect(walksAlong({ id: "bo" }, null, fight)).toBe(false);
    expect(walksAlong({ id: "bo" }, null, null)).toBe(true);
  });
  it("is not for one in a fight, or down; somebody else's fight is no matter", () => {
    expect(walksAlong({ id: "bo" }, fight, fight)).toBe(false);
    expect(walksAlong({ id: "bo", down: true }, null, null)).toBe(false);
    expect(walksAlong({ id: "cy" }, fight, fight)).toBe(true);
  });
});

describe("a `changed` between two events", () => {
  it("is passed over by whatever asks what comes next", () => {
    const events: ZoneEvent[] = [began("ann"), changed, { t: "turn", ids: ["ann"] }, changed];
    expect(nextShown(events, 0)?.t).toBe("turn");
    expect(nextShown(events, 2)).toBeUndefined();
  });
  it("counts on a slide, if it has its own place there", () => {
    const along: ZoneEvent = { ...changed, along: { target: "foe", at: 0 } } as ZoneEvent;
    const events: ZoneEvent[] = [{ t: "shoved", id: "ann", target: "foe", from: at(0), to: at(2) }, along, { t: "turn", ids: ["ann"] }];
    expect(nextShown(events, 0, true)).toBe(along);
    expect(nextShown(events, 0)?.t).toBe("turn");
  });
  it("does not end a far-off enemy's march", () => {
    const where = [{ id: "ann", side: "hero", pos: at(0) }, { id: "foe", side: "enemy", pos: at(20) }];
    expect(marches([began("foe"), moved("foe", 20), began("ann")], where)).toEqual([true, true, false]);
    expect(marches([began("foe"), changed, moved("foe", 20), changed, began("ann")], where)).toEqual([true, true, true, true, false]);
  });
});
