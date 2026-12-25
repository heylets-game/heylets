// Playing out fights with no screen (zone/playOut.tsx, zone/play/): whole fights and made-up updates through a
// stand-in for the renderer and the effects, on a faked clock. Every update comes to an end, shows each event once
// and in order, and leaves the picture where the update does.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { band, play, VIEWER, type Seen } from "../../../packages/world/src/test/replay";
import { fakeClock, nothingLeft, oddUpdates, playsOut, queued, standIn, walkedAhead } from "./playStandIn";
import { ABILITIES, tacticOf } from "@heylets/world";
import { moveFor } from "../src/client/render/moves";
import { lookFor } from "../src/client/render/moves/looks";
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

  it("draws something for every ability with a shared look, used as the rules tell it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    // New Moon puts out whoever is lit, and nobody here is.
    const nothingToDo = ["new_moon"];
    const dark: string[] = [];
    for (const what of Object.keys(ABILITIES)) {
      // (A move file's own is not played on the stand-ins, and a blow by hand is the figures' to show.)
      if (moveFor(what) || lookFor(what).move.gesture === "blow") continue;
      const full = odd.find((q) => q.events[0].t === "used" && q.events[0].what === what)!;
      const [used] = full.events;
      if (used.t !== "used") throw new Error("not a use");
      // One aimed at someone is told with who and no hex; one aimed at the ground with the hex and nobody.
      const { target, at, ...bare } = used;
      const atSomeone = (tacticOf(what).shape ?? "single") === "single" || ABILITIES[what].target === "ally";
      const s = standIn({ lands: true });
      await playsOut(s, { ...full, events: [atSomeone ? { ...bare, target } : { ...bare, at }, ...(ABILITIES[what].heal ? full.events.filter((e) => e.t === "heal") : full.events.filter((e) => e.t === "hit").slice(0, 1))] });
      if (s.effects.length === 0) dark.push(what);
      await nothingLeft(s);
    }
    expect(dark).toEqual(nothingToDo);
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

  it("plays a move however it fares: a miss, a save, a weak hit, a blocked one, or nothing told, with an enemy's turn after it", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const q = odd.find((q) => q.events[0].t === "used" && q.events[0].what === "focus_light")!;
    const [used] = q.events;
    if (used.t !== "used") throw new Error("not a use");
    const foe = q.next.units.find((u) => u.id === used.target)!;
    const of = { actor: VIEWER, target: foe.id, what: "focus_light" };
    const fares: Queued["events"][] = [
      [{ t: "miss", ...of }],
      [{ t: "miss", ...of, saved: true }],
      [{ t: "hit", ...of, amount: 1, crit: false, dice: { weak: "hit" } } as unknown as Queued["events"][number]],
      [{ t: "hit", ...of, amount: 0, crit: false, blocked: 3 }],
      [],
    ];
    // The last of the hero's AP spent on it, the enemy's turn is told in the same update; and one nobody can see strikes too.
    const after: Queued["events"] = [
      { t: "used", id: foe.id, what: "pistol_shot", name: "Pistol Shot", target: VIEWER },
      { t: "miss", actor: foe.id, target: VIEWER, what: "pistol_shot" },
      { t: "used", id: "unseen", what: "pistol_shot", name: "Pistol Shot", target: VIEWER },
      { t: "miss", actor: "unseen", target: VIEWER, what: "pistol_shot" },
    ];
    for (const fared of fares) {
      const s = standIn({ lands: true });
      const said = vi.spyOn(s.ctx, "logAdd");
      s.play({ ...q, events: [used, ...fared, ...after] });
      expect(await s.finish()).toBe(true);
      expect(s.moves).toEqual([`${VIEWER} focus_light`]);
      // Each blow is told once: none is left waiting on a move that never strikes.
      const blows = said.mock.calls.filter(([line]) => line.k === "hit" || line.k === "miss");
      expect(blows).toHaveLength(fared.length + 2);
      await nothingLeft(s);
    }
  });

  it("runs a chain of lightning from its caster to each it strikes in turn, and never out of the sky", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const q = odd.find((q) => q.events[0].t === "used" && q.events[0].what === "chain_lightning")!;
    const foes = q.next.units.filter((u) => u.id !== VIEWER).slice(0, 2);
    const s = standIn({ lands: true });
    const spells = s.ctx.spells.current! as unknown as Record<string, unknown>;
    const [spark, strike] = [vi.fn(), vi.fn()];
    // (The game only reads it.)
    const held: { current: typeof s.ctx.spells.current } = s.ctx.spells;
    held.current = new Proxy(spells, { get: (of, prop) => (prop === "spark" ? spark : prop === "strike" ? strike : of[prop as string]) }) as unknown as typeof s.ctx.spells.current;
    s.play({ ...q, events: [q.events[0], ...foes.map((u) => ({ t: "hit" as const, actor: VIEWER, target: u.id, amount: 3, what: "chain_lightning", crit: false }))] });
    expect(await s.finish()).toBe(true);
    expect(strike).not.toHaveBeenCalled();
    expect(spark).toHaveBeenCalledTimes(2);
    // The second leap sets off from where the first came down.
    expect(spark.mock.calls[1][0][0]).toEqual(spark.mock.calls[0][0][1]);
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
    // A fight begun and won by the one blow still being shown: the same tick waits for that too.
    expect(waitsItsTurn({ next: calm, prev: calm }, { encounter: null }, [{ t: "fight_start", units: [] }, { t: "fight_end", outcome: "victory" }])).toBe(true);
    expect(waitsItsTurn({ next: calm, prev: calm }, { encounter: null }, [{ t: "changed" }])).toBe(false);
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
