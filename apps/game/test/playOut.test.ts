// Playing out fights with no screen (zone/playOut.tsx, zone/play/): whole fights and made-up updates through a
// stand-in for the renderer and the effects, on a faked clock. Every update comes to an end, shows each event once
// and in order, and leaves the picture where the update does.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { shownDiff, shownOf } from "@heylets/world";
import { band, play, VIEWER, type Seen } from "../../../packages/world/src/test/replay";
import { fakeClock, oddUpdates, queued, standIn, walkedAhead } from "./playStandIn";
import type { Queued } from "../src/client/zone/playHelpers";

/** Each fight's steps, one after another as they happened. */
const fights: Seen[][] = [];
let odd: Queued[] = [];

beforeAll(() => {
  const bands = [["paladin", ["brute", "bandit"], 3], ["mage", ["wolf", "cultist"], 4], ["rogue", ["slime", "brute"], 5], ["bard", ["kraken"], 6]] as const;
  for (const [classId, kinds, seed] of bands) {
    const steps: Seen[] = [];
    play(band(classId, [...kinds], seed, { foeHp: 60, onStep: (s) => steps.push(s) }), 8);
    fights.push(steps);
  }
  odd = oddUpdates(queued(fights[0][0]).next);
});

beforeEach(fakeClock);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Stand = ReturnType<typeof standIn>;

/** Play an update to its end, and see that it showed each of its events once, in order, and ended where the update does. */
async function playsOut(s: Stand, q: Queued): Promise<void> {
  const before = s.shown.length;
  s.play(q);
  expect(await s.finish()).toBe(true);
  expect(s.shown.slice(before)).toEqual(q.events);
  expect(shownDiff(s.picture()!, shownOf(q.next))).toEqual([]);
}

/** Once everything still in the air has come down: nothing waits, nothing is owed, and no timer is left. */
async function nothingLeft(s: Stand): Promise<void> {
  await vi.advanceTimersByTimeAsync(30_000);
  const { handOvers, owed, unwalked, replaying } = s.ctx;
  expect({ timers: vi.getTimerCount(), handOvers: handOvers.current.size, owed: owed.current.size, unwalked: unwalked.current.size, replaying: replaying.current }).toEqual({
    timers: 0,
    handOvers: 0,
    owed: 0,
    unwalked: 0,
    replaying: false,
  });
}

// (A minute each: this machine often runs several suites at once.)
describe("playing out updates with no screen", { timeout: 60_000 }, () => {
  it.each([
    ["everything landing", { lands: true }],
    ["nothing ever said to have landed", { lands: false }],
    ["no renderer yet", { lands: true, view: false }],
  ])("plays whole fights, %s", async (_, how) => {
    const warned = vi.spyOn(console, "warn");
    for (const steps of fights) {
      const s = standIn(how);
      for (const step of steps) await playsOut(s, queued(step));
      await nothingLeft(s);
    }
    // (The playback's own check that the events brought the picture to where the update ends.)
    expect(warned).not.toHaveBeenCalled();
  });

  it("plays every look and every kind of event", async () => {
    // Made up over a state that does not move on with them, so the picture is not where the events leave it.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const [n, q] of odd.entries()) {
      const s = standIn({ lands: n % 4 !== 1 });
      await playsOut(s, q);
      await nothingLeft(s);
    }
  });

  it("plays the move of every use in an update, not only the last one's", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const uses = (what: string) => odd.find((q) => q.events[0].t === "used" && q.events[0].what === what)!;
    const [first, second] = [uses("moonlight"), uses("whirlpool")];
    const s = standIn({ lands: true });
    await playsOut(s, { ...first, events: [...first.events, ...second.events] });
    expect(s.moves).toEqual([`${VIEWER} moonlight`, `${VIEWER} whirlpool`]);
    await nothingLeft(s);
  });

  it("lets the last effects of an update come, with the next one already playing", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const used = { ...odd[0], events: odd[0].events.slice(0, 1) };
    const s = standIn({ lands: true });
    const seen: string[] = [];
    s.play(used);
    // As the use is shown, an effect of it is set to come after the update is over.
    s.ctx.asides.current.after(20_000, () => seen.push("late"));
    expect(await s.finish()).toBe(true);
    s.play(used);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen).toEqual(["late"]);
    // Cut short, it is dropped with the rest.
    s.play(used);
    s.ctx.asides.current.after(20_000, () => seen.push("dropped"));
    s.play(used);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(seen).toEqual(["late"]);
  });

  it("takes up a walk already shown ahead", async () => {
    const q = fights.flat().map(queued).find((q) => q.events.some((e) => e.t === "moved" && e.path.length > 1))!;
    const s = standIn({ lands: true });
    await playsOut(s, walkedAhead(q));
    await nothingLeft(s);
  });

  it("leaves nothing of an update behind when the next cuts it short", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const [f, steps] of fights.entries()) {
      for (const lands of [true, false]) {
        const s = standIn({ lands });
        for (let i = f % 2; i + 1 < steps.length; i += 2) {
          const first = queued(steps[i]);
          const from = s.shown.length;
          s.play(first);
          await vi.advanceTimersByTimeAsync(100 + ((i * 370) % 2300));
          const told = s.shown.slice(from);
          expect(told).toEqual(first.events.slice(0, told.length));
          // Then all of the second, and no more of the first.
          await playsOut(s, queued(steps[i + 1]));
        }
        await nothingLeft(s);
      }
    }
  });
});
