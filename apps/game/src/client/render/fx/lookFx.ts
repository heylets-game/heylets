// Keeps each condition's look (render/conditions) on the units that carry it. The fight's view calls `sync` with
// what the picture on screen shows (who has which condition, with how many stacks), and this starts a look when a
// unit gains a condition, tells it when its stacks change, and stops it when the condition ends, the unit dies or
// the fight is over. A look rides its figure by itself: a group kept at the unit's feet every frame, and the figure's effect anchors
// (fx/anchors.ts) refreshed every frame for the look to place itself by.

import * as THREE from "three";
import type { ZoneEvent } from "@heylets/world";
import { audio } from "../../audio/engine";
import { hasLookCue, lookFor } from "../conditions";
import type { LookCtx, LookHandle } from "../conditions/types";
import type { SpellFx } from "../SpellFx";
import type { WorldRenderer } from "../WorldRenderer";
import type { WorldAnchors } from "./anchors";
import type { Emitter, EmitterOptions, ParticleFx } from "./particles";

/** One unit as the picture shows it. */
export interface LookUnit {
  id: string;
  /** Alive and on the map: a dead one carries no looks. */
  alive: boolean;
  /** The points of shield it has left (0 if none). */
  shield?: number;
  conditions: readonly { kind: string; stacks: number; rounds: number }[];
}

interface Live {
  unit: string;
  kind: string;
  stacks: number;
  rounds: number;
  group: THREE.Group;
  handle: LookHandle | void;
  emitters: Emitter[];
  frames: ((dt: number, age: number) => void)[];
  listeners: ((ev: ZoneEvent) => boolean | void)[];
  age: number;
  /** Its figure's anchors in the world, refreshed every frame (null while it is not on the map). */
  anchors: WorldAnchors | null;
}

export class ConditionLooks {
  private lives = new Map<string, Live>();
  /** Looks put on by hand (the dev toolbox): the picture does not take them off. */
  private forced = new Set<string>();
  /** The shield each unit shown has left, as of the last `sync`. */
  private shields = new Map<string, number>();
  private group = new THREE.Group();
  private stopTicker: () => void;

  constructor(
    private renderer: WorldRenderer,
    private fx: SpellFx,
    private particles: ParticleFx,
    /** The condition's colour in the game. */
    private colorOf: (kind: string) => string,
  ) {
    renderer.addObject(this.group);
    this.stopTicker = renderer.addTicker((dt) => {
      if (this.lives.size === 0) return;
      const step = Math.min(dt, 0.05);
      for (const live of this.lives.values()) {
        live.age += step;
        live.anchors = renderer.unitAnchors(live.unit, live.anchors ?? undefined);
        live.group.visible = !!live.anchors;
        if (live.anchors) live.group.position.copy(live.anchors.feet);
        for (const fn of live.frames) this.guard(() => fn(step, live.age));
      }
    });
  }

  private guard<T>(fn: () => T): T | undefined {
    try {
      return fn();
    } catch (e) {
      console.error("[conditions]", e);
      return undefined;
    }
  }

  /** The kinds of condition that have a look and are being shown now, on whom (for the dev panel). */
  get shown(): { unit: string; kind: string }[] {
    return [...this.lives.values()].map((l) => ({ unit: l.unit, kind: l.kind }));
  }

  /** Tell every look of a fight event, as it is shown (LookCtx.onEvent). */
  deliver(ev: ZoneEvent) {
    for (const live of [...this.lives.values()]) {
      if (live.listeners.length === 0) continue;
      live.listeners = live.listeners.filter((fn) => this.guard(() => fn(ev)) !== false);
    }
  }

  /** Make the looks match what the picture shows. */
  sync(units: readonly LookUnit[]) {
    this.shields = new Map(units.map((u) => [u.id, u.shield ?? 0]));
    const wanted = new Map<string, { unit: LookUnit; kind: string; stacks: number; rounds: number }>();
    for (const unit of units) {
      if (!unit.alive) continue;
      for (const c of unit.conditions) if (lookFor(c.kind)) wanted.set(`${unit.id}|${c.kind}`, { unit, kind: c.kind, stacks: c.stacks, rounds: c.rounds });
    }
    for (const [key, live] of [...this.lives]) if (!wanted.has(key) && !this.forced.has(key)) this.end(key, live);
    for (const [key, want] of wanted) {
      const live = this.lives.get(key);
      if (!live) this.begin(key, want.unit.id, want.kind, want.stacks, want.rounds);
      else if (this.forced.has(key)) continue;
      else if (live.stacks !== want.stacks || live.rounds !== want.rounds) this.change(key, live, want.stacks, want.rounds);
    }
  }

  /** Put a look on a unit whatever the picture says (the dev panel's way in). It lasts until `remove` or the next `sync` that does not show it. */
  force(unit: string, kind: string, stacks = 1, rounds = 0) {
    const key = `${unit}|${kind}`;
    const live = this.lives.get(key);
    if (live) this.change(key, live, stacks, rounds);
    else if (lookFor(kind)) this.begin(key, unit, kind, stacks, rounds);
    if (this.lives.has(key)) this.forced.add(key);
  }

  /** Take one look off a unit. */
  remove(unit: string, kind: string) {
    const key = `${unit}|${kind}`;
    const live = this.lives.get(key);
    if (live) this.end(key, live);
  }

  private begin(key: string, unit: string, kind: string, stacks: number, rounds: number) {
    const def = lookFor(kind);
    if (!def) return;
    const { renderer } = this;
    const group = new THREE.Group();
    this.group.add(group);
    const live: Live = { unit, kind, stacks, rounds, group, handle: undefined, emitters: [], frames: [], listeners: [], age: 0, anchors: renderer.unitAnchors(unit) };
    this.lives.set(key, live);
    if (live.anchors) group.position.copy(live.anchors.feet);
    const anchors = () => live.anchors;
    // The old measures, now read off the anchors (a copy each time: the caller may move it).
    const feet = () => live.anchors?.feet.clone() ?? null;
    const head = () => live.anchors?.head.clone() ?? null;
    const body = () => live.anchors?.core.clone() ?? null;
    const ctx: LookCtx = {
      unitId: unit,
      kind,
      color: this.colorOf(kind),
      stacks,
      rounds,
      renderer,
      fx: this.fx,
      particles: this.particles,
      group,
      anchors,
      local: (world, out = new THREE.Vector3()) => out.copy(world).sub(group.position),
      feet,
      head,
      body,
      height: () => live.anchors?.height ?? 1.4,
      camera: () => this.fx.camera,
      shield: () => this.shields.get(unit) ?? 0,
      emit: (options: EmitterOptions) => {
        const e = this.particles.emit({ follow: () => live.anchors?.core ?? null, ...options });
        live.emitters.push(e);
        return e;
      },
      every: (fn) => live.frames.push(fn),
      onEvent: (fn) => void live.listeners.push(fn),
      sound: (cue, o) => {
        if (import.meta.env.DEV && !hasLookCue(kind, cue)) console.warn(`[conditions] ${kind} plays "${cue}" but declares no such cue in its sounds`);
        const f = live.anchors?.feet;
        audio.play([`look.${kind}.${cue}`], { at: f ? { x: f.x, z: f.z } : undefined, ...o });
      },
    };
    live.handle = this.guard(() => def.attach(ctx));
  }

  private change(key: string, live: Live, stacks: number, rounds: number) {
    const handle = live.handle;
    live.stacks = stacks;
    live.rounds = rounds;
    if (handle && handle.update) return void this.guard(() => handle.update!(stacks, rounds));
    // No way to change in place: begun again.
    this.end(key, live);
    this.begin(key, live.unit, live.kind, stacks, rounds);
  }

  private end(key: string, live: Live, now = false) {
    this.lives.delete(key);
    this.forced.delete(key);
    for (const e of live.emitters) now ? e.dispose() : e.stop();
    this.guard(() => live.handle?.stop?.());
    this.group.remove(live.group);
    live.group.clear();
  }

  /** Take every look put on by hand away. */
  clearForced() {
    for (const key of [...this.forced]) {
      const live = this.lives.get(key);
      if (live) this.end(key, live);
    }
  }

  /** Take every look away at once (a fight over, a view left). */
  clear() {
    for (const [key, live] of [...this.lives]) this.end(key, live, true);
  }

  dispose() {
    this.stopTicker();
    this.clear();
    this.renderer.removeObject(this.group);
  }
}
