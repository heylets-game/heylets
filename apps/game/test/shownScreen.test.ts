// The pure parts of showing things as they are seen (docs/shown-state.md): where a move gives way to what it leaves,
// which of an update's events that is, and what has been walked ahead laid over the picture.

import type { Shown, ZoneEvent } from "@heylets/world";
import { describe, expect, it, vi } from "vitest";
import { HandOver } from "../src/client/render/fx/handOver";
import { believeShown, type Ahead } from "../src/client/zone/ahead";
import { raisedBy } from "../src/client/zone/playHelpers";

describe("a move handing over to what it leaves", () => {
  it("keeps its figure till the lasting thing is drawn, when the move is ready first", () => {
    const handOver = new HandOver();
    const hide = vi.fn();
    handOver.offer(hide);
    const go = vi.fn();
    handOver.whenReady(go);
    expect(go).toHaveBeenCalledOnce();
    expect(hide).not.toHaveBeenCalled();
    handOver.show();
    expect(hide).toHaveBeenCalledOnce();
  });

  it("has what waits on it wait for the move, when its event comes first", () => {
    const handOver = new HandOver();
    const go = vi.fn();
    handOver.whenReady(go);
    expect(go).not.toHaveBeenCalled();
    const hide = vi.fn();
    handOver.offer(hide);
    expect(go).toHaveBeenCalledOnce();
    handOver.show();
    expect(hide).toHaveBeenCalledOnce();
  });

  it("takes the figure at once when it is ready only after the thing is drawn", () => {
    const handOver = new HandOver();
    handOver.show();
    const hide = vi.fn();
    handOver.offer(hide);
    expect(hide).toHaveBeenCalledOnce();
  });
});

describe("the weather a use left", () => {
  const at = { q: 0, r: 0 };
  const used = (id: string) => ({ t: "used", id, what: "stone_wall", name: "Stone Wall" }) as unknown as ZoneEvent;
  const weather = (by: string, kind: "wall" | null = "wall"): ZoneEvent => ({ t: "weather", kind, hexes: [at], by });

  it("is the next one its user raised", () => {
    expect(raisedBy([used("ann"), { t: "shoved", id: "ann", target: "foe", from: at, to: at }, weather("ann")], 0, "ann")).toBe(2);
  });

  it("is not one cleared, another's, or one that comes of a later use", () => {
    expect(raisedBy([used("ann"), weather("ann", null)], 0, "ann")).toBe(-1);
    expect(raisedBy([used("ann"), weather("bob")], 0, "ann")).toBe(-1);
    expect(raisedBy([used("ann"), used("ann"), weather("ann")], 0, "ann")).toBe(-1);
  });
});

describe("what was done ahead, over the picture", () => {
  const picture = {
    units: [{ id: "ann", pos: { q: 0, r: 0 } }, { id: "bob", pos: { q: 1, r: 0 } }],
    encounter: { acting: ["bob"], done: [] },
  } as unknown as Shown;

  it("is the picture itself with nothing ahead", () => {
    expect(believeShown(picture, [])).toBe(picture);
  });

  it("stands a hero where their walk was shown ending, and ends their turn", () => {
    const ahead: Ahead[] = [
      { n: 1, kind: "walk", unit: "ann", from: { q: 0, r: 0 }, path: [{ q: 0, r: 1 }], cost: 1, at: 0 },
      { n: 2, kind: "end", unit: "bob" },
    ];
    const shown = believeShown(picture, ahead);
    expect(shown.units[0].pos).toEqual({ q: 0, r: 1 });
    expect(shown.units[1]).toBe(picture.units[1]);
    expect(shown.encounter?.done).toEqual(["bob"]);
    expect(picture.encounter?.done).toEqual([]);
  });
});
