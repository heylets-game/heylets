// A stand-in for everything playing out an update reaches for (zone/play/playing.ts): the renderer, the effects,
// the movers, the sounds and the view's own setters. Whatever would be called back when something lands is called
// back a little later, or never. With fake timers as its clock, whole fights (packages/world/src/test/replay.ts)
// play out with no screen.

import "./playPage";
import { expect, vi } from "vitest";
import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { ABILITIES, ENEMY_ABILITIES, shownDiff, shownOf, type Shown, type ZoneEvent, type ZoneView } from "@heylets/world";
import { VIEWER } from "../../../packages/world/src/test/replay";
import { asides } from "../src/client/zone/playback";
import { playOut, type PlayCtx } from "../src/client/zone/playOut";
import { Strikes } from "../src/client/render/fx/strikes";
import type { MoveInput } from "../src/client/render/fx/movePlayer";
import { detonationFor, moveFor } from "../src/client/render/moves";
import type { MoveCtx, MoveDef } from "../src/client/render/moves/types";
import type { Queued } from "../src/client/zone/playHelpers";
import { makeQueued as queued } from "../dev/scenes/queued";

export { queued };

/** The first walk among the events, as if it had been shown ahead: one hex of it, half a second ago. */
export function walkedAhead(q: Queued): Queued {
  const i = q.events.findIndex((e) => e.t === "moved" && e.path.length > 1);
  const ev = q.events[i];
  if (ev?.t !== "moved") return q;
  const entry = { n: 1, kind: "walk" as const, unit: ev.id, from: ev.path[0], path: ev.path.slice(0, 1), cost: 1, at: 0 };
  return { ...q, told: { ahead: [], entry, walk: { unit: ev.id, kept: 1, back: null, shown: new Map([[i, 1]]), at: performance.now() - 500 }, recall: [] } };
}

/** Which argument of a call is run when what it starts has landed, or is over. */
const LANDS: Record<string, number> = {
  "view.cast": 4, "view.burst": 3, "view.strikeAt": 3, "view.fell": 2, "view.whenThere": 1,
  "spells.launch": 4, "spells.barbs": 3, "spells.ricochet": 3, "spells.harpoon": 4, "spells.hook": 3, "spells.pike": 2,
  "spells.thunder": 3, "spells.blade": 3, "spells.sound": 4, "spells.sink": 2, "spells.splash": 3, "spells.chorus": 3,
};

export function standIn(o: { lands: boolean; view?: boolean }) {
  /** The events told to the movers, which is each event as it is shown. */
  const shown: ZoneEvent[] = [];
  /** The ability moves set going, by who used them and what, in order. */
  const moves: string[] = [];
  const after = (ms: number, run: () => void) => {
    if (o.lands) setTimeout(run, ms);
  };
  const ref = <T,>(current: T): { current: T } => ({ current });
  let now: ZoneView | null = null;
  let picture: Shown | null = null;

  /** An object that has every method there is, each doing nothing but what `answers` says, and calling back what LANDS says it does. */
  const nothing = (name: string, answers: Record<string, (...args: any[]) => unknown> = {}, has: Record<string, unknown> = {}): any =>
    new Proxy(has, {
      get: (target, prop) => {
        if (typeof prop !== "string" || prop === "then") return undefined;
        if (prop in target) return target[prop];
        return (...args: unknown[]) => {
          const k = LANDS[`${name}.${prop}`];
          if (k !== undefined && typeof args[k] === "function") {
            const land = args[k] as (v?: unknown) => void;
            after(120 + prop.length * 20, () => land(new THREE.Vector3()));
          }
          return answers[prop]?.(...args);
        };
      },
    });

  const view = nothing(
    "view",
    {
      whereIs: () => ({ x: 0, z: 0 }),
      unitHead: () => new THREE.Vector3(0, 1.6, 0),
      unitFeet: () => new THREE.Vector3(),
      unitAnchors: () => null,
      poiSpot: () => new THREE.Vector3(1, 1, 1),
      canPerform: (id: string) => !!now?.units.some((u) => u.id === id),
      blow: (_a: string, _t: string, _n: string, opts: { onImpact?: () => void }) => after(260, () => opts.onImpact?.()),
    },
    { canvas: undefined },
  );

  /** What was asked of the effects, by name, in order. */
  const effects: string[] = [];
  const drawn = nothing("spells");
  const spells = ref(
    new Proxy(drawn, {
      get: (target, prop) => {
        const does = target[prop];
        if (typeof does !== "function") return does;
        return (...args: unknown[]) => {
          effects.push(String(prop));
          return does(...args);
        };
      },
    }),
  );
  const movers = nothing("movers", {
    deliver: (ev: ZoneEvent) => shown.push(ev),
    prepare: (def: MoveDef, input: MoveInput) => {
      const strikes = new Strikes();
      if (def.strikes === "never") strikes.strikeAll();
      // A move made for one ability (its own file's, an enemy's own) only lands a little later. A look many share
      // (render/moves/looks) is really played, on the stand-ins: it is little more than what it asks of the effects.
      const own = "perform" in def || def === moveFor(input.id) || def === detonationFor(input.id);
      return {
        strikes,
        start: () => {
          if (def.strikes === "begins") strikes.strikeAll();
          if (own) {
            moves.push(`${input.caster.id} ${input.id}`);
            after(300, () => {
              input.handOver?.offer(() => {});
              strikes.strikeAll();
            });
          } else
            def.play({
              ...input,
              fx: spells.current,
              renderer: view,
              area: input.covered.map((h) => input.hexPoint(h)),
              pointed: input.pointed ?? input.aimed,
              pointedGround: input.pointed ? input.hexPoint(input.pointed) : input.aimed ? input.hexPoint(input.aimed) : null,
              whom: input.whom ?? null,
              links: input.links ?? [],
              leaptFrom: input.leaptFrom ?? null,
              strikeAll: () => strikes.strikeAll(),
              after: (seconds: number, run: () => void) => void setTimeout(run, seconds * 1000),
            } as unknown as MoveCtx);
        },
      };
    },
  });

  const shownNow = ref<Shown | null>(null);
  const names = ref(new Map<string, string>());
  const nobody = () => {};
  const ctx = {
    renderer: ref(o.view === false ? null : view),
    layer: ref(nothing("layer")),
    spells,
    movers: ref(movers),
    looks: ref(nothing("looks")),
    voyageNow: ref(null),
    shownNow,
    names,
    asides: ref(asides()),
    playing: ref(null),
    handOvers: ref(new Set()),
    settled: ref(null),
    replaying: ref(false),
    backlog: ref([]),
    owed: ref(new Set<string>()),
    unwalked: ref(new Set()),
    lootingNow: ref(null),
    sounds: nothing("sounds"),
    point: (p: { q: number; r: number }, lift = 0) => new THREE.Vector3(p.q + p.r / 2, lift, p.r),
    logAdd: nobody,
    announce: nobody,
    ringOut: nobody,
    refresh: async () => {},
    setPicture: (v: Shown) => {
      picture = v;
      shownNow.current = v;
    },
    setSpot: nobody,
    setWatching: nobody,
    setRoll: nobody,
    setNote: nobody,
    setClearedAsk: nobody,
    setLooting: nobody,
  } satisfies Record<string, unknown> as unknown as PlayCtx;

  return {
    ctx,
    shown,
    moves,
    effects,
    picture: () => picture,
    /** Start on an update, as the view does. */
    play(q: Queued) {
      now = q.next;
      for (const u of q.next.units) names.current.set(u.id, u.name);
      if (!ctx.settled.current && q.prev) ctx.settled.current = shownOf(q.prev);
      shownNow.current ??= ctx.settled.current;
      playOut(q, ctx);
    },
    /** Let the clock run till the update has played out. False if it never does. */
    async finish(): Promise<boolean> {
      for (let n = 0; n < 1000 && ctx.replaying.current; n++) await vi.advanceTimersByTimeAsync(500);
      return !ctx.replaying.current;
    },
  };
}

type Stand = ReturnType<typeof standIn>;

/** Play an update to its end, and see that it showed each of its events once, in order, and ended where the update does. */
export async function playsOut(s: Stand, q: Queued): Promise<void> {
  const before = s.shown.length;
  s.play(q);
  expect(await s.finish()).toBe(true);
  expect(s.shown.slice(before)).toEqual(q.events);
  expect(shownDiff(s.picture()!, shownOf(q.next))).toEqual([]);
}

/** Once everything still in the air has come down: nothing waits, nothing is owed, and no timer is left. */
export async function nothingLeft(s: Stand): Promise<void> {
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

/** The page's clock and timers, faked. Math.random is pinned too (the hop of a roused band). */
export function fakeClock(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
  vi.stubGlobal("window", globalThis);
  vi.spyOn(Math, "random").mockReturnValue(0.5);
}

/** The blows told by what did them that are drawn as something else than a blow of the striker's (zone/play/blows.ts). */
const ODD_BLOWS = ["thorns", "deflect", "coral_armor", "shove", "fall", "throw:fire", "static_charge", "riposte", "nothing_of_that_name"];

/**
 * Updates made up by hand, over a fight's view: every ability used, and every kind of event a fight on the replay's
 * board does not come to (chests, bells, doors, a dive). The state does not move on: only the telling is played.
 */
export function oddUpdates(base: ZoneView): Queued[] {
  const view = structuredClone(base) as ZoneView & { pois: unknown[]; loot: unknown[] };
  const hero = view.units.find((u) => u.id === VIEWER)!;
  const ally = view.units.find((u) => u.side === "hero" && u.id !== VIEWER)!;
  const [foe, other = foe] = view.units.filter((u) => u.side === "enemy");
  const next = (p: HexPos, q = 1, r = 0) => ({ q: p.q + q, r: p.r + r });
  view.pois ??= [];
  view.pois.push({ id: "chest", type: "chest", pos: next(hero.pos) }, { id: "bell", type: "bell", pos: next(hero.pos, 0, 1) }, { id: "box", type: "crate", pos: next(foe.pos), hp: 20, maxHp: 20 });
  view.loot = [
    { id: "s1", kind: "chest", chest: "vault", name: "Strongbox", pos: hero.pos, shared: [], loot: {} },
    { id: "s2", kind: "spoils", name: "Spoils", pos: next(foe.pos), loot: {} },
    { id: "s3", kind: "body", name: "Brute", pos: foe.pos, shared: [], loot: {} },
  ];
  const lists: unknown[][] = [];
  for (const what of [...Object.keys(ABILITIES), ...Object.keys(ENEMY_ABILITIES), "join", "flee", "drink:healing", "throw:fire", "throw:acid"]) {
    const enemys = !!ENEMY_ABILITIES[what];
    const by = enemys ? foe : hero;
    const at = enemys ? hero : foe;
    const friend = enemys ? other : ally;
    const name = ENEMY_ABILITIES[what]?.name ?? ABILITIES[what]?.name ?? what;
    const after = [
      { t: "roll", roll: { id: by.id, target: at.id, kind: "attack", label: name, total: 12, kept: 12, ok: true, dice: [12], mods: [] } },
      { t: "hit", actor: by.id, target: at.id, what, amount: 3, crit: false },
      { t: "miss", actor: by.id, target: friend.id, what },
      { t: "hit", actor: by.id, target: at.id, what, amount: 2, crit: true, dice: { weak: "hit" } },
      { t: "heal", actor: by.id, target: friend.id, what, amount: 4 },
      { t: "crate_hit", poi: "box", actor: by.id, amount: 3, what },
    ];
    lists.push([{ t: "used", id: by.id, what, name, target: at.id, at: at.pos }, ...after]);
    lists.push([{ t: "used", id: by.id, what, name, at: at.pos, hexes: [at.pos, next(at.pos)] }, ...after.slice(1, 3)]);
    lists.push([{ t: "used", id: by.id, what, name, target: friend.id, again: true, tossed: true }, ...after.slice(4, 5)]);
  }
  for (const what of ODD_BLOWS)
    lists.push([
      { t: "hit", actor: foe.id, target: hero.id, what, amount: 0, crit: false, blocked: 2, splash: true },
      { t: "hit", actor: foe.id, target: hero.id, what, amount: 2, crit: false },
      { t: "miss", actor: hero.id, target: foe.id, what, saved: true },
    ]);
  const slid = { t: "shoved", id: foe.id, target: hero.id, from: hero.pos, to: next(hero.pos, -2), path: [next(hero.pos, -1), next(hero.pos, -2)] };
  lists.push(
    [slid, { t: "tick", target: hero.id, kind: "fire", amount: 2, along: { target: hero.id, at: 0 } }, { t: "fell", id: hero.id, levels: 3, along: { target: hero.id, at: 1 } }, { t: "held", id: hero.id, at: hero.pos }],
    [{ ...slid, to: null, path: undefined }, { ...slid, pulled: true }, { ...slid, flung: true }],
    [{ t: "dragged", id: foe.id, target: hero.id, from: foe.pos, targetFrom: hero.pos, path: [next(foe.pos)], trail: [next(hero.pos)], via: "none" }],
    [{ t: "jumped", id: foe.id, from: foe.pos, to: next(foe.pos), dash: { name: "Fell Swoop", through: [] } }, { t: "jumped", id: foe.id, from: foe.pos, to: foe.pos, lunge: hero.id }, { t: "jumped", id: hero.id, from: hero.pos, to: hero.pos }],
    [{ t: "blinked", id: hero.id, from: hero.pos, to: next(hero.pos), phase: true }, { t: "blinked", id: hero.id, from: hero.pos, to: next(hero.pos), via: "shadowstep" }, { t: "dived", id: foe.id, from: foe.pos, to: next(foe.pos) }],
    [{ t: "sunk", id: foe.id, by: hero.id, from: foe.pos, into: next(foe.pos), pit: "lava" }, { t: "sunk", id: hero.id, by: null, from: hero.pos, into: next(hero.pos), pit: "void", hauled: true }],
    [{ t: "looked", id: VIEWER, spot: "s1" }, { t: "looked", id: VIEWER, spot: "gone" }, { t: "took", id: VIEWER, spot: "s1", items: [{ t: "gold", amount: 3 }] }, { t: "took", id: ally.id, spot: "s2", items: [] }],
    [{ t: "seen", id: hero.id }, { t: "heavy", id: foe.id }, { t: "heavy", id: foe.id, why: "Anchored" }, { t: "detonated", by: hero.id, what: "depth_charge", kind: "mine", hexes: [foe.pos] }, { t: "detonated", by: foe.id, what: "nothing", kind: "mine", hexes: [foe.pos] }, { t: "burst", hexes: [foe.pos] }],
    [{ t: "surface", kind: "fire", hexes: [foe.pos] }, { t: "weather", kind: null, hexes: [], by: hero.id }, { t: "hull_crushed", id: foe.id, hull: 3, name: "Crushing Hold" }, { t: "fled", id: VIEWER }],
    [{ t: "opened", id: VIEWER, poi: "chest", loot: "vault" }, { t: "key", keys: 2, from: "chest", id: VIEWER }, { t: "key", keys: 1, from: "band" }, { t: "foraged", id: VIEWER, poi: "chest" }, { t: "door", id: VIEWER, poi: "chest", how: "forced" }],
    [{ t: "bell_goer", id: foe.id }, { t: "bell", poi: "bell", id: foe.id }, { t: "roused", groups: ["g1"], units: [foe.id, other.id] }, { t: "joined", id: ally.id }, { t: "summoned", id: foe.id, by: other.id, at: foe.pos }, { t: "dismissed", id: "nobody" }],
    [{ t: "crate_hit", poi: "box", actor: null, amount: 7, what: "fire" }, { t: "crate_broken", poi: "box", id: null }, { t: "paid", id: VIEWER, gold: 2 }, { t: "stowed", id: VIEWER, item: "a hat", place: "storage" }],
    [{ t: "lit", id: VIEWER }, { t: "torch_out", id: VIEWER }, { t: "took_torch", id: VIEWER, at: hero.pos, stowed: true }, { t: "torch_stowed", id: VIEWER }, { t: "light", at: hero.pos, on: false }],
    [{ t: "spoils", id: VIEWER, xp: 10, gold: 5, resources: { wood: 2 }, potions: 2, torches: 1, blueprint: "x", item: "a hat", furnishing: "a chair" }, { t: "cleared" }, { t: "bounty", spot: "s2" }],
    [{ t: "down", id: foe.id }, { t: "up", id: foe.id }, { t: "fight_end", outcome: "victory" }],
    [{ t: "down", id: hero.id }, { t: "fight_end", outcome: "fled" }],
  );
  return (lists as ZoneEvent[][]).map((events) => ({ next: view, prev: view, events: JSON.parse(JSON.stringify(events)) as ZoneEvent[], told: null }));
}
