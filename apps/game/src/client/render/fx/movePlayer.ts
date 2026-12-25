// Plays the moves (render/moves) and keeps what they start. A move is handed a context (render/moves/types.ts
// MoveCtx) built here, from what the fight's playback knows about the ability's use (MoveInput). This file owns
// everything a move may leave running: its timers and per-frame callbacks, what it has added to the scene, and the
// looks that last (a ring that stays while a condition does), and takes all of it away when the move is cut off, the
// fight ends or the view is left.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { ZoneEvent } from "@heylets/world";
import { audio } from "../../audio/engine";
import { FIGHT_SOUNDS } from "../../audio/fightSounds";
import { hasCue } from "../moves";
import type { MoveCaster, MoveCtx, MoveDef, MoveGround, MoveNeighbour, MoveSummon, MoveTarget } from "../moves/types";
import type { SpellFx } from "../SpellFx";
import type { WorldRenderer } from "../WorldRenderer";
import type { HandOver } from "./handOver";
import type { ParticleFx } from "./particles";
import { Strikes } from "./strikes";

/** What the fight's playback knows of one use of an ability: who, at what, where and how it fared. */
export interface MoveInput {
  id: string;
  name: string;
  color: string;
  caster: MoveCaster;
  targets: readonly MoveTarget[];
  /** The one it was aimed at, if that is someone other than its user. */
  whom?: MoveTarget | null;
  /** Everyone up within so many hexes of a hex, as they stood. */
  around?(hex: HexPos, within: number): readonly MoveNeighbour[];
  links?: MoveCtx["links"];
  leaptFrom?: THREE.Vector3 | null;
  again?: THREE.Vector3 | null;
  laid?: readonly HexPos[];
  aimed: HexPos | null;
  /** The raw hex the player pointed at (a push's direction, a blink's destination), which may differ from `aimed`. */
  pointed?: HexPos | null;
  picked: readonly HexPos[];
  covered: readonly HexPos[];
  /** The ground on a hex (its tile and what lies on it) as the picture shows it. */
  groundAt?(hex: HexPos): MoveGround;
  /** The creatures it called and where each landed (empty if none). */
  summons?: readonly MoveSummon[];
  /** The ground at the middle of a hex, lifted `lift` above it. */
  hexPoint(hex: HexPos, lift?: number): THREE.Vector3;
  /** Whether the fight's later events reach the move (ctx.onEvent): false for the dev toolbox's stand-in. */
  told?: boolean;
  /** The points of shield this unit has now on the picture on screen (0 if none). */
  shield?(unitId: string): number;
  /** Whether the picture on screen shows this unit with this condition. */
  holds(unitId: string, condition: string): boolean;
  /** Where the move gives way to what it leaves on the ground (MoveDef `handsOver`). Not given: nothing follows it (the dev toolbox). */
  handOver?: HandOver;
  /** Who is struck when: the playback waits on these (a fresh one if not given). */
  strikes?: Strikes;
}

// Whatever plays moves has their sounds, and the conditions' too: they are not among the game's own (audio/manifest.ts).
audio.add(FIGHT_SOUNDS);

/** A move being played, and how to wait on it. */
export interface MoveRun {
  readonly strikes: Strikes;
  /** Begin it (once): the caster's gesture has ended and the move is let go. */
  start(): void;
  /** Cut what it started short (what lasts is left to its own `until`). */
  cancel(): void;
}

/** The longest a move's strikes are waited for if its definition says nothing. */
const DEFAULT_LASTS = 3;
/** Seconds after a move begins that an "auto" move's targets are struck, if its definition says nothing. */
const DEFAULT_LANDS = 0.45;

interface Run {
  age: number;
  timers: { at: number; fn: () => void }[];
  frames: ((dt: number, age: number) => boolean | void)[];
  objects: THREE.Object3D[];
  stop?: () => void;
  /** Its figure is waiting to give way (ctx.handOver): the run is not over till it has. */
  handing?: boolean;
  handOver?: HandOver;
  over: boolean;
}

interface Kept {
  until: () => boolean;
  cleanup: ((ended: boolean) => void) | void;
  age: number;
  grace: number;
}

export class MovePlayer {
  private group = new THREE.Group();
  private runs = new Set<Run>();
  private kept = new Set<Kept>();
  /** The fight events delivered lately, numbered: a move that starts listening is told those shown since it was made ready (they may be shown before it has begun). */
  private recent: { n: number; ev: ZoneEvent }[] = [];
  private seq = 0;
  private listeners = new Set<{ fn: (ev: ZoneEvent) => boolean | void; until?: () => boolean }>();
  private stopTicker: () => void;

  constructor(
    private renderer: WorldRenderer,
    private fx: SpellFx,
    private particles: ParticleFx,
  ) {
    renderer.addObject(this.group);
    this.stopTicker = renderer.addTicker((dt) => {
      if (this.runs.size === 0 && this.kept.size === 0) return;
      const step = Math.min(dt, 0.05);
      for (const run of [...this.runs]) {
        run.age += step;
        // Timers first (they may add more), then every-frame callbacks.
        const due = run.timers.filter((t) => t.at <= run.age);
        run.timers = run.timers.filter((t) => t.at > run.age);
        for (const t of due) this.guard(() => t.fn());
        run.frames = run.frames.filter((f) => this.guard(() => f(step, run.age)) !== false);
        if (run.over || (!run.handing && run.timers.length === 0 && run.frames.length === 0)) this.finish(run);
      }
      for (const k of [...this.kept]) {
        k.age += step;
        if (k.age < k.grace) continue;
        if (!this.guard(k.until)) this.release(k, true);
      }
    });
  }

  /** A move's own mistake is told in the console and goes no further: the fight carries on. */
  private guard<T>(fn: () => T): T | undefined {
    try {
      return fn();
    } catch (e) {
      console.error("[moves]", e);
      return undefined;
    }
  }

  /** Make a move ready to play. Nothing shows until `start()`. */
  prepare(def: MoveDef, input: MoveInput): MoveRun {
    const strikes = input.strikes ?? new Strikes();
    const mark = this.seq;
    let run: Run | null = null;
    if (def.strikes === "never") strikes.strikeAll();
    const start = () => {
      if (run) return;
      run = { age: 0, timers: [], frames: [], objects: [], over: false, ...(input.handOver ? { handOver: input.handOver } : {}) };
      this.runs.add(run);
      const ctx = this.contextFor(run, input, strikes, mark);
      // Struck on the move's own say; anything it leaves is struck at the end, so nothing waits on it for ever.
      if (def.strikes === "begins") strikes.strikeAll();
      if (!strikes.all) ctx.after(def.strikes === "manual" ? (def.lasts ?? DEFAULT_LASTS) : (def.lands ?? DEFAULT_LANDS), () => strikes.strikeAll());
      const cut = this.guard(() => def.play(ctx));
      if (typeof cut === "function") run.stop = cut;
    };
    return {
      strikes,
      start,
      cancel: () => {
        if (run) this.finish(run, true);
        else {
          strikes.strikeAll();
          input.handOver?.offer(() => {});
        }
      },
    };
  }

  /** A run is over: what it added to the scene is taken out, and if it was `cut` short its own way of stopping runs. */
  private finish(run: Run, cut = false) {
    if (!this.runs.delete(run)) return;
    run.over = true;
    // Nothing waits on a run that is over: what follows it is shown, whether or not it said it was ready.
    run.handOver?.offer(() => {});
    if (cut) this.guard(() => run.stop?.());
    for (const o of run.objects) this.group.remove(o);
    run.objects = [];
  }

  /** `ended`: it ran out on its own (its `until` went false), not cut short. */
  private release(k: Kept, ended = false) {
    if (!this.kept.delete(k)) return;
    this.guard(() => (typeof k.cleanup === "function" ? k.cleanup(ended) : undefined));
  }

  private contextFor(run: Run, input: MoveInput, strikes: Strikes, mark: number): MoveCtx {
    const { renderer } = this;
    const idOf = (who: string | MoveTarget) => (typeof who === "string" ? who : who.id);
    const area = input.covered.map((h) => input.hexPoint(h));
    const aimedGround = input.aimed ? input.hexPoint(input.aimed) : null;
    const centre = area.length > 0 ? area.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(area.length) : (aimedGround ?? input.caster.ground.clone());
    const radius = Math.max(1, ...area.map((p) => p.distanceTo(centre)));
    const toward = (aimedGround ?? centre).clone().sub(input.caster.ground).setY(0);
    const facing = toward.lengthSq() > 1e-6 ? toward.normalize() : new THREE.Vector3(0, 0, 1);
    const bare: MoveGround = { biome: "", surface: null };
    const groundAt = (hex: HexPos): MoveGround => input.groundAt?.(hex) ?? bare;
    const ctx: MoveCtx = {
      id: input.id,
      name: input.name,
      color: input.color,
      renderer,
      fx: this.fx,
      particles: this.particles,
      caster: input.caster,
      targets: input.targets,
      whom: input.whom ?? null,
      around: input.around ?? (() => []),
      links: input.links ?? [],
      leaptFrom: input.leaptFrom ?? null,
      again: input.again ?? null,
      laid: input.laid ?? [],
      aimed: input.aimed,
      aimedGround,
      pointed: input.pointed ?? input.aimed,
      pointedGround: input.pointed ? input.hexPoint(input.pointed) : aimedGround,
      picked: input.picked,
      pickedGround: input.picked.map((h) => input.hexPoint(h)),
      covered: input.covered,
      area,
      areaCentre: centre,
      areaRadius: radius,
      ground: input.covered.map(groundAt),
      groundAt,
      summons: input.summons ?? [],
      summonArea: (input.summons ?? []).flatMap((s) => s.ground),
      facing,
      camera: () => this.fx.camera,
      hexPoint: input.hexPoint,
      arc: (from, to, height, t) => from.clone().lerp(to, t).addScaledVector(new THREE.Vector3(0, 1, 0), height * 4 * t * (1 - t)),
      strike: (who) => strikes.strike(idOf(who)),
      strikeAll: () => strikes.strikeAll(),
      struck: (who) => strikes.struck(idOf(who)),
      after: (seconds, fn) => run.timers.push({ at: run.age + Math.max(0, seconds), fn }),
      every: (fn) => run.frames.push(fn),
      add: (obj) => {
        this.group.add(obj);
        run.objects.push(obj);
        return obj;
      },
      remove: (obj) => {
        this.group.remove(obj);
        run.objects = run.objects.filter((o) => o !== obj);
      },
      holds: input.holds,
      leaves: !!input.handOver,
      handOver: (hide) => {
        run.handing = true;
        input.handOver?.offer(() => {
          run.handing = false;
          hide();
        });
      },
      told: input.told ?? true,
      onEvent: (fn, until) => {
        const l = { fn, ...(until ? { until } : {}) };
        this.listeners.add(l);
        // What was shown since this move was made ready, before it began: told now, in order.
        for (const { n, ev } of [...this.recent]) {
          if (n <= mark || !this.listeners.has(l)) continue;
          if (this.guard(() => fn(ev)) === false) this.listeners.delete(l);
        }
      },
      lasting: (until, build, grace = 2.5) => {
        const kept: Kept = { until, cleanup: undefined, age: 0, grace };
        kept.cleanup = this.guard(build);
        this.kept.add(kept);
      },
      shield: (who) => input.shield?.(idOf(who)) ?? 0,
      whileShielded: (who, build, grace = 2.5) => ctx.lasting(() => ctx.shield(who) > 0, build, grace),
      sound: (cue, at, o) => {
        if (import.meta.env.DEV && !hasCue(input.id, cue)) console.warn(`[moves] ${input.id} plays "${cue}" but declares no such cue in its sounds`);
        const spot = at ?? (() => {
          const f = input.caster.feet();
          return f ? { x: f.x, z: f.z } : undefined;
        })();
        audio.play([`${input.id}.${cue}`], { at: spot, ...(o?.gainDb !== undefined ? { gainDb: o.gainDb } : {}), ...(o?.delay !== undefined ? { delay: o.delay } : {}) });
      },
    };
    return ctx;
  }

  /** Tell every move listening (ctx.onEvent) of a fight event, as it is shown. */
  deliver(ev: ZoneEvent) {
    this.recent.push({ n: ++this.seq, ev });
    if (this.recent.length > 64) this.recent.shift();
    if (this.listeners.size === 0) return;
    for (const l of [...this.listeners]) {
      if (l.until && this.guard(l.until) === false) this.listeners.delete(l);
      else if (this.guard(() => l.fn(ev)) === false) this.listeners.delete(l);
    }
  }

  /** Take away every lasting look (the fight is over, or a unit's gone). */
  endLasting() {
    this.listeners.clear();
    for (const k of [...this.kept]) this.release(k);
  }

  /** Cut every move short and take away everything it left, lasting looks too. */
  clear() {
    for (const run of [...this.runs]) this.finish(run, true);
    this.endLasting();
  }

  dispose() {
    this.stopTicker();
    this.clear();
    this.renderer.removeObject(this.group);
  }
}
