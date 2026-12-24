// Playing out fights with no screen (zone/playOut.tsx, zone/play/): whole fights and made-up updates through a
// stand-in for the renderer and the effects, on a faked clock. Every update comes to an end, shows each event once
// and in order, and leaves the picture where the update does.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { band, play, VIEWER, type Seen } from "../../../packages/world/src/test/replay";
import { fakeClock, nothingLeft, oddUpdates, playsOut, queued, standIn, walkedAhead } from "./playStandIn";
import { waitsItsTurn, type Queued } from "../src/client/zone/playHelpers";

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

  it("has a wave sweep away all it reaches as it passes, not one after another", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const q = odd.find((q) => q.events[0].t === "used" && q.events[0].what === "tidal_wave")!;
    const foes = [...q.next.units.filter((u) => u.id !== VIEWER)].slice(0, 2);
    expect(foes).toHaveLength(2);
    // The furthest first, as the rules move them.
    const events = [q.events[0], ...foes.flatMap((u): Queued["events"] => [
      { t: "hit", actor: VIEWER, target: u.id, amount: 3, what: "tidal_wave", crit: false },
      { t: "shoved", id: VIEWER, target: u.id, from: u.pos, to: { q: u.pos.q + 1, r: u.pos.r } },
    ])];
    const s = standIn({ lands: true });
    s.play({ ...q, events });
    const at: number[] = [];
    for (let ms = 0; ms < 15_000 && at.length < 2; ms += 20) {
      await vi.advanceTimersByTimeAsync(20);
      while (at.length < s.shown.filter((e) => e.t === "shoved").length) at.push(ms);
    }
    expect(at).toHaveLength(2);
    // (What the stand-in takes to say someone has got there, twice over, and no slide or wave waited for besides.)
    expect(at[1] - at[0]).toBeLessThan(700);
    await s.finish();
  });

  it("says a hero who goes in is down only if they are", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const q = odd[0];
    const pos = q.next.units.find((u) => u.id === VIEWER)!.pos;
    const sunk = { t: "sunk", id: VIEWER, by: null, from: pos, into: { q: pos.q + 1, r: pos.r }, pit: "water", hauled: true } as const;
    for (const falls of [true, false]) {
      const s = standIn({ lands: true });
      const said = vi.spyOn(s.ctx, "logAdd");
      s.play({ ...q, events: [sunk, ...(falls ? [{ t: "down", id: VIEWER } as const] : [])] });
      await s.finish();
      const lines = JSON.stringify(said.mock.calls);
      expect(lines).toContain("into the deep water");
      expect(lines.includes("An ally can still reach them")).toBe(falls);
      expect(lines.includes("is down")).toBe(falls);
    }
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

  it("keeps an update waiting till the end of a fight has been seen", () => {
    const calm = { encounter: null } as Queued["next"];
    const fight = { encounter: { round: 1 } } as Queued["next"];
    const enc = fight.encounter as never;
    expect(waitsItsTurn({ next: fight, prev: calm }, null)).toBe(true);
    expect(waitsItsTurn({ next: calm, prev: fight }, null)).toBe(true);
    // The server's fight is over, and on screen it is still being lost: the burning ground's tick waits.
    expect(waitsItsTurn({ next: calm, prev: calm }, { encounter: enc })).toBe(true);
    expect(waitsItsTurn({ next: calm, prev: calm }, { encounter: null })).toBe(false);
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
