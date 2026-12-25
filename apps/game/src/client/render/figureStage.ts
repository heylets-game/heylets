// The stage an enemy's own move is performed on (render/moves/enemies): what a performance is given (FigureCtx), what it is
// lent to draw with (MoveStage), and what a move is made of (FigureMove). The map lends one (world/blows.ts), and so does
// the figure lab, so a move looks the same on both. The waves it sends out over the ground and the leaps and dashes that
// carry its user are worked out here too, for whoever is lending the stage.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { FxKind } from "./sprites";
import type { Figure } from "./figures";

/** One effect sprite: flown from `from` to `to` over `life` seconds, growing from one size to the other. */
export interface FxOpts {
  from: THREE.Vector3;
  to: THREE.Vector3;
  life: number;
  size: [number, number];
  /** Total rotation over its life, in radians. */
  spin: number;
  /** Its rotation to begin with, in radians. */
  turn?: number;
  fade: boolean;
  arc?: number;
  onEnd?: () => void;
}

/** A ring lying flat on the ground, spreading out from `at` to `radius` over `life` seconds and fading as it goes. */
export interface WaveOpts {
  at: THREE.Vector3;
  radius: number;
  life: number;
  color: string;
  /** How thick the ring is, as a share of how far out it has spread. */
  width: number;
}

/** How far out a wave has spread, `k` of the way through its life: fast at first, slowing as it goes. */
const waveOut = (k: number, radius: number) => WAVE_START + (radius - WAVE_START) * (1 - (1 - k) * (1 - k));
const WAVE_START = 0.2;

/** Seconds until a wave of `radius` over `life` reaches `far` out (never, past its radius: then as it ends). */
export function waveReaches(far: number, radius: number, life: number): number {
  const out = Math.min(1, Math.max(0, (far - WAVE_START) / (radius - WAVE_START)));
  return (1 - Math.sqrt(1 - out)) * life;
}

// One ring for every wave of a width (a Howl lays five at once): each wave scales it and fades its own material, and
// none disposes of it, as the next would be using it.
const waveRings = new Map<number, THREE.RingGeometry>();
const ringOf = (width: number): THREE.RingGeometry => {
  let ring = waveRings.get(width);
  if (!ring) waveRings.set(width, (ring = new THREE.RingGeometry(1 - width, 1, 48)));
  return ring;
};

/**
 * Lay a wave on the ground in `group` (see WaveOpts). Returns its step: run it every frame with the seconds gone by,
 * and it says whether it is still going; once it is over it has taken itself away.
 */
export function groundWave(group: THREE.Object3D, o: WaveOpts): (dt: number) => boolean {
  const material = new THREE.MeshBasicMaterial({ color: o.color, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  const mesh = new THREE.Mesh(ringOf(o.width), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.copy(o.at);
  mesh.renderOrder = 8;
  group.add(mesh);
  let age = 0;
  return (dt) => {
    age += dt;
    const k = Math.min(1, age / o.life);
    const r = waveOut(k, o.radius);
    mesh.scale.set(r, r, 1);
    material.opacity = 0.85 * (1 - k) * (1 - k * 0.3);
    if (k < 1) return true;
    group.remove(mesh);
    material.dispose();
    return false;
  };
}

/** What a stage lends a move. */
export interface MoveStage {
  spawnFx(kind: FxKind, color: string, flip: boolean, opts: FxOpts): void;
  /** A wave spreading out over the ground (see groundWave). */
  wave(opts: WaveOpts): void;
  /**
   * Lay something flat on the ground (see groundSlash): `lay` puts it in the group it is given and returns its step,
   * run every frame with the seconds gone by until it says it is over (and has taken itself away).
   */
  lay(lay: (group: THREE.Object3D) => (dt: number) => boolean): void;
  /** Run this so many seconds on, on the stage's clock (slowed and paused with it, in the lab). */
  later(run: () => void, seconds: number): void;
  /** The attack's sound again, for a swing after the first (the stage plays the first itself). */
  sound(): void;
  /** Spring the attacker at the target: for a creature, which has no swing of its own. */
  lunge(): void;
  /**
   * Leap the attacker bodily at the target and home again after (see pounceAt): a crouch, a jump through the air
   * that comes down in the target's face, a moment there, and a hop back; or, for one that leapt in from further
   * off (a Lunge), from where it set off, settling onto the hex it took after. Returns the seconds until it lands.
   */
  pounce(): number;
  /** A blow has landed on the target: jolt it. `by` is how hard, 1 an ordinary blow (a heavy shot is more). */
  jolt(by?: number): void;
  /**
   * Dash the attacker straight along its way and on through whoever is on it, to come to rest at the far end (a Cave
   * Bat's Fell Swoop): where it goes through each one it passes, how many seconds in, and a jolt for them as it does;
   * and how long the whole dash takes (dashTime). Only where it is played as a dash (WorldRenderer.dashUnit, the lab).
   */
  dash?(): DashWay;
  /** Rock the whole view, `by` world units at first and dying away over `seconds` (a great quake). None in the lab. */
  shake?(by: number, seconds: number): void;
}

/** A dash under way (MoveStage.dash): whoever it passes through, and when, and the seconds it takes to come to rest. */
export interface DashWay {
  passes: { at: THREE.Vector3; when: number; jolt(): void }[];
  over: number;
}

/** How long a dash `far` world units long takes: quick, and not much longer the further it goes. */
export const dashTime = (far: number) => Math.min(0.6, 0.22 + 0.05 * far);

export interface FigureCtx {
  figure: Figure;
  /** Where on the target it lands. */
  hitAt: THREE.Vector3;
  /** The top of the target's head, from its anchors (fx/anchors.ts), for a move that aims there; none where it is not known (the lab, a round-it move). */
  head?: THREE.Vector3;
  /**
   * The tops of the heads of everyone it catches, from their anchors, for a move played at a spot over an area (a cone,
   * a clump: WorldRenderer.moveAt) that marks each of them as it lands, all together. None in the lab or where unknown.
   */
  heads?: THREE.Vector3[];
  /** Which way the target is from the attacker as the viewer sees it: 1 right, -1 left. */
  dir: 1 | -1;
  /** A critical hit: what lands is drawn gold, as any critical blow is. */
  crit: boolean;
  /** When the blow is told: the damage and what it leaves show then. */
  onImpact(): void;
  /**
   * The blow missed: nothing it does once it lands happened (a wall raised behind the target), so a move that draws that
   * leaves it out. Left out: it landed (and in the lab).
   */
  missed?: boolean;
  /**
   * For a move that leaves something lasting (FigureMove `handsOver`), in a fight: the hexes the fight laid it on, as it
   * told them (a wall may rise on fewer than the move would have drawn). Not in the lab, nor on a miss.
   */
  lays?: HexPos[];
  /** As a hero's FigureCtx `leaves` and `handOver`: the lasting thing follows, and the move says when to give way to it. */
  leaves?: boolean;
  handOver?(hide: () => void): void;
  /**
   * For a move that catches several at once (a Slam), played once for each: this one is not the first, so what it
   * throws out round its user has been drawn already, and only its landing on this target is left to time.
   */
  echo?: boolean;
  /**
   * Played round its user alone, before anyone it catches is known (a fight's burst, ZoneView): nobody is reached
   * by it here, and `onImpact` runs as it lands. Whoever it catches flinches as their own hit is told.
   */
  alone?: boolean;
  /**
   * Where on the ground it goes off from, when not from its user's feet: an Earthquake's heave comes up out of the
   * cracked ground, from the middle of it, wherever the Guardian stands now.
   */
  ground?: THREE.Vector3;
  /**
   * Where those it calls into the fight will stand (a Broodmother's Brood Swarm), on the ground, so its move can bring
   * them there: they appear as it lands. None in the lab, or if nobody came.
   */
  calls?: THREE.Vector3[];
}

export interface FigureMove {
  /** Who uses it, by enemy kind, for the lab. */
  who: string;
  /** What it looks like, for the lab's tooltip. */
  blurb: string;
  /**
   * The kinds it is played for, where more than `who` should have it (every bear's Maul, not a Brute's): any other
   * strikes as usual. None: `who` alone, since others have abilities of the same name (a bat's Bite is not a wolf's).
   */
  only?: readonly string[];
  /**
   * One swing that catches several at once, each told as a hit of its own (a Brute's Great Cleave): played in full
   * for the first, and as an `echo` for the rest, which are told once it has landed.
   */
  sweeps?: boolean;
  /**
   * Its blow carries its user through the air onto the hex it took beside the target (MoveStage.pounce: a Dire Wolf's
   * Lunge), so the leap told before it is held for it, not drawn by itself (ZoneView lungeBlow). A hero's move does the
   * same with MoveDef `carries`; any other leaping blow is leapt first, as a Jump, and then struck.
   */
  carries?: boolean;
  /**
   * How long, in seconds, the telling of the fight waits on it before going on, where what it brings is only to be seen
   * once it has landed (a Kraken's Squid Toss: the squid is on the deck once it has flown there). None: the usual pause.
   */
  holds?: number;
  /**
   * It sounds its own attack sound where its shot goes off, with `MoveStage.sound`, in place of the stage sounding it as the
   * move begins (a gun's report should come with the flash, not before the aim).
   */
  ownSound?: boolean;
  /**
   * It leaves something lasting on the ground (a wall of vines) and leads into it: it calls FigureCtx `handOver` when it is
   * ready to give way, and the weather is not shown before. As a hero's MoveDef `handsOver`.
   */
  handsOver?: boolean;
  perform(stage: MoveStage, ctx: FigureCtx): void;
  /**
   * It moves its user by a walk of its own (a `scuttle` effect: the fight tells the walk as moved `via` this ability): how
   * that walk is gaited, `hurry` times a walk's pace, leaving afterimages and dust as it goes (WorldRenderer.walkUnit).
   */
  gait?: { hurry: number };
  /**
   * Its second part, played on a later turn (an Earthquake's heave, told as the ability used `again`): the lab has a
   * button for it too.
   */
  again?: { blurb: string; perform(stage: MoveStage, ctx: FigureCtx): void };
}

/**
 * A creature's leap at its target (MoveStage.pounce), in seconds for each part: gathering itself (drawn back by
 * `gather`), in the air (`high` at the top), held where it landed, and the hop home (`homeHop` high). It comes down
 * `short` of the target's middle: in its face, not on top of it. A leap that carries it to a new hex (a Lunge from
 * further off) is longer in the air the further it goes (leapAir), and settles onto its new hex in place of the hop.
 */
export const POUNCE = { crouch: 0.14, air: 0.26, hold: 0.2, back: 0.24, gather: 0.22, high: 0.6, homeHop: 0.12, short: 0.6 };
/** Seconds from a pounce's start to its landing, and to its end, home again (or settled on its new hex). */
export const pounceLands = (air: number = POUNCE.air) => POUNCE.crouch + air;
export const pounceOver = (air: number = POUNCE.air) => pounceLands(air) + POUNCE.hold + POUNCE.back;
export const POUNCE_LANDS = pounceLands();
export const POUNCE_OVER = pounceOver();
/** How long a leap to a new hex, at a target `far` world units off, is in the air: longer the further it goes. */
export const leapAir = (far: number) => Math.min(0.6, POUNCE.air + 0.06 * Math.max(0, far - 1.5));

const ease = (k: number) => k * k * (3 - 2 * k);

/**
 * Where a pounce has its creature `s` seconds in, at a target `far` away, `air` seconds off the ground: how far it is
 * toward the target from where it set off (back from it while gathering itself), how high off the ground, the most
 * it comes toward the target (`reach`), and how far it is on its way home from there, 0 to 1 (`home`).
 */
export function pounceAt(s: number, far: number, air: number = POUNCE.air): { ahead: number; up: number; reach: number; home: number } {
  const reach = Math.max(0, far - POUNCE.short);
  if (s <= 0) return { ahead: 0, up: 0, reach, home: 0 };
  if (s >= pounceOver(air)) return { ahead: 0, up: 0, reach, home: 1 };
  if (s < POUNCE.crouch) return { ahead: -POUNCE.gather * ease(s / POUNCE.crouch), up: 0, reach, home: 0 };
  s -= POUNCE.crouch;
  if (s < air) {
    const k = s / air;
    // A longer leap goes higher, but not as much higher as it goes further.
    const high = POUNCE.high * Math.sqrt(air / POUNCE.air);
    return { ahead: -POUNCE.gather + (reach + POUNCE.gather) * k, up: 4 * high * k * (1 - k), reach, home: 0 };
  }
  s -= air;
  if (s < POUNCE.hold) return { ahead: reach, up: 0, reach, home: 0 };
  const k = (s - POUNCE.hold) / POUNCE.back;
  return { ahead: reach * (1 - ease(k)), up: 4 * POUNCE.homeHop * k * (1 - k), reach, home: ease(k) };
}
