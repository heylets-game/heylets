// What a condition look file (render/conditions/<condition kind>.ts) is given and what it gives back. See
// ../moves/README.md for how to write one; this file is only the shapes. Like a move file, a look file imports
// nothing of the renderer at run time (types only): it gets everything through `ctx`.

import type * as THREE from "three";
import type { ZoneEvent } from "@heylets/world";
import type { LookSounds } from "../../audio/moveSounds";
import type { WorldAnchors } from "../fx/anchors";
import type { Emitter, EmitterOptions, ParticleFx } from "../fx/particles";
import type { SpellFx } from "../SpellFx";
import type { WorldRenderer } from "../WorldRenderer";

/** Everything a look is given for one unit carrying one condition. */
export interface LookCtx {
  /** The unit, and the condition's kind (the file's name). */
  unitId: string;
  kind: string;
  /** The condition's colour in the game (CONDITION_INFO), a hex string. */
  color: string;
  /** How many stacks it has now (1 for a condition that does not stack): grow the look with this. */
  stacks: number;
  /** Turns it has left (0 for one that lasts until used up). */
  rounds: number;

  renderer: WorldRenderer;
  fx: SpellFx;
  particles: ParticleFx;

  /**
   * A group kept at the unit's feet every frame, however they move: walking, knocked back, leaping, falling, lying
   * down. Add meshes to it in local coordinates (feet at 0,0,0, up is +y); it is hidden while the figure is not on the
   * map, and taken out of the scene when the look ends.
   */
  group: THREE.Group;
  /**
   * Where effects go on this creature's body, in the world, as of this frame (null while it is not on the map): the
   * ground footprint, the core and its radius, the head, the body's `spots`, how high it hangs over the ground. Every
   * model declares its own (render/fx/anchors.ts), so place a look by these and it fits a snake, a gull or a mass
   * as well as a person: do not assume an upright body from feet to shoulders. It is one object, refilled each frame:
   * read it in `every`, copy what you keep. Particle shapes `spots` and `footprint` take this function as their `anchors`.
   */
  anchors(): WorldAnchors | null;
  /** A world point in `group`'s own coordinates (the group is at the feet, unturned): to place a mesh at an anchor. Fills `out` if given. */
  local(world: THREE.Vector3, out?: THREE.Vector3): THREE.Vector3;
  /** Their feet now (null while they are not on the map). A copy; the same as `anchors().feet`. */
  feet(): THREE.Vector3 | null;
  /** The top of their head now (a copy; `anchors().head`). */
  head(): THREE.Vector3 | null;
  /** The middle of their body now (a copy; `anchors().core`). */
  body(): THREE.Vector3 | null;
  /** Where the camera is now (one object, refilled each frame: copy what you keep): to turn a flat thing to face the viewer. */
  camera(): THREE.Vector3;
  /** The points of shield they have left now (0 if none): what blows take off before their HP. Read it in `every` to show a shield wearing down or breaking. */
  shield(): number;
  /** How high their body stands, in world units (`anchors().height`; shorter as they lie down). */
  height(): number;
  /** The points of shield they have left now (0 if none): what blows take off before their HP. Read it in `every` to show a shield wearing down or breaking. */
  shield(): number;

  /**
   * Start a particle emitter that rides the figure (its `follow` is set to the unit's body unless you give one).
   * It is stopped (what is alive finishes) when the look ends, and taken away at once if the unit dies or the fight ends.
   */
  emit(options: EmitterOptions): Emitter;
  /** Run `fn(dt, age)` every frame while the look lasts (age in seconds since it began); it is dropped when the look ends. */
  every(fn: (dt: number, age: number) => void): void;
  /**
   * Hear the fight's events as they are shown while the look lasts (a Deflecting Warden's ricochet, a Regenerating
   * unit's heal): `fn` is given each event (`ZoneEvent`: filter on `t`, and on the unit it is about, `unitId`), and may
   * return `false` to stop listening. Dropped when the look ends. Not told of events in the dev toolbox.
   */
  onEvent(fn: (ev: ZoneEvent) => boolean | void): void;
  /** Play one of the look's own sounds (a cue declared in its `sounds`) from the unit. */
  sound(cue: string, o?: { gainDb?: number; delay?: number }): void;
}

/** What a look gives back once it has begun. */
export interface LookHandle {
  /** The condition's stacks or turns have changed: grow or shrink the look. Without it a change starts the look afresh. */
  update?(stacks: number, rounds: number): void;
  /** The condition has ended (or the unit died, or the fight ended): take down anything not made through `ctx`. */
  stop?(): void;
}

export interface LookDef {
  /** Other condition kinds this look also serves (the file's own name always is one). */
  also?: readonly string[];
  /** Begin the look on one unit. */
  attach(ctx: LookCtx): LookHandle | void;
}

/** A look file's exports. */
export interface LookModule {
  look?: LookDef;
  sounds?: LookSounds;
}

/** Declare a condition look (a typed identity: the file gets completion and a check). */
export const defineLook = (look: LookDef): LookDef => look;
