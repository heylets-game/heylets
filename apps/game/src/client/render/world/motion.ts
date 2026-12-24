// How figures get from place to place: walked, leapt, dashed, knocked and flung, sunk, blinked, and knocked off their
// feet. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it needs of the renderer
// as a MotionHost, and the renderer keeps the public methods and passes them on.
import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { tileAt, type Pit, type WorldMap } from "@heylets/world";
import { sounds } from "../../audio/gameSounds";
import type { Fighter } from "../../audio/names";
import { ownMove } from "../../zone/ownMoves";
import type { Figure } from "../figures";
import { footfalls, worldToHex } from "../footsteps";
import { hexToWorld } from "../places/placing";
import { dashTime, pounceAt, pounceOver, type MoveStage } from "../signatureMoves";
import { FIGURE_SPEED, FLING_RISE, FLING_RUSH, KNOCK_RUSH, knockSeconds } from "../shoveTiming";

/** The longest a unit is held where it set off from for the leap of its Lunge (see lungeFrom), in seconds. */
const LAUNCH_HELD_S = 2.5;
/**
 * A jump from tile to tile (see leapUnit): how long it is off the ground and how high it goes at the top, each a
 * base and so much more per world unit jumped; the longest it is ever in the air; how far it clears the lip of
 * a ledge it is jumping up onto; and how far into the jump's sound the thud of the landing is.
 */
const LEAP = { air: 0.3, airPer: 0.045, longest: 0.56, high: 0.45, highPer: 0.13, clear: 0.45, thud: 0.3 };
/** How long a shove that knocks someone off their feet keeps them down, at least, before they get up (longer if Prone). */
const FLOORED_S = 1.4;
/**
 * How each pit takes whoever goes into it (Motion.sink), seconds: the fall to its surface, going down through that, and
 * how long nothing is seen of them after; and how deep they go, in world units (the void, with no surface: how far they
 * fall before they are lost to sight). The playback waits it out (pitTime).
 */
export const PITS: Record<Pit, { fall: number; sink: number; under: number; depth: number }> = {
  water: { fall: 0.6, sink: 0.3, under: 0.5, depth: 1.8 },
  lava: { fall: 0.6, sink: 1.1, under: 0.3, depth: 1.8 },
  void: { fall: 1, sink: 0, under: 0.3, depth: 9 },
};
/** How long going into a pit takes to see, in seconds, before what became of whoever went in is told. */
export const pitTime = (pit: Pit): number => PITS[pit].fall + PITS[pit].sink + PITS[pit].under;
/** A dive under the water and up elsewhere (Motion.diveUnit): how long it takes, in seconds, and how far under it goes. */
export const DIVE = { s: 2.4, depth: 7 };
/** The dust a unit moved by force leaves behind it (Motion.trailDust): a puff each `every` seconds, each lasting `life`. */
const DUST_TRAIL = { every: 0.045, life: 0.45, color: "#c9b994" };
/** How long a figure lying down is, as a share of its size: its tag hangs over the middle of it. */
export const LYING = 0.45;
/** Where open water's surface is drawn, for whoever goes into it. */
export const SEA_LEVEL = 0.14;

/** A figure on the map, as its motion sees it: where it is, where it is bound, and how it is getting there. */
export interface MovingFigure {
  /** How fast it walks, as a share of a hero's pace (see RenderHero.pace). */
  pace?: number;
  /** A hurried walk (walkUnit `gait`): this many times its pace, leaving afterimages and dust as it goes, until its path is walked. */
  hurry?: number;
  /** Backing away with someone hauled along (haul): whom it keeps its face to, its feet going the other way, until its path is walked. */
  hauling?: string;
  /** Knocked across the ground (a shove): moved this many times faster than a walk, without steps, until it arrives. */
  rush?: number;
  /** Its rush is a dash of its own through the air (dashUnit), not a knock: it throws up no dust. */
  glide?: boolean;
  /** While knocked across the ground: when (render clock) it next throws up a puff of its dust trail (trailDust). */
  dustAt?: number;
  /** Going into a pit (see sink): until the render clock passes this, nothing else lays it out or clears it away. */
  sinkUntil?: number;
  /** When (render clock) it is out of sight under the pit it last went into. */
  underAt?: number;
  /** When its fall into a pit has been seen: what comes of it is told then (isThere), a little before `sinkUntil`. */
  sunkBy?: number;
  /** Gone for good into a pit: nothing of it is drawn, its ring neither, until the next state clears it away. */
  gone?: boolean;
  /** What it was set to keep its eyes on (faceOnArrival: a kraken on her helm): it turns back to it after a dive. */
  watches?: { x: number; z: number };
  /** Going under and coming up elsewhere (diveUnit): since when, where it comes up, and whether it has been moved there yet. */
  dive?: { at: number; from: THREE.Vector3; to: THREE.Vector3; moved: boolean };
  /** Knocked off its feet: drawn lying until the render clock passes this. */
  floored?: number;
  /** Down in a fight, as last told. */
  down?: boolean;
  /**
   * Just killed, and still on its feet until the blow that did it lands: it falls (a ragdoll, see topple) at its
   * "down" beat, or failing one, when the render clock passes this.
   */
  dying?: number;
  /** Told it fell (see fell) before the picture had it down, at this time on the render clock, and to whom. */
  felled?: { at: number; by?: string; onDown?: () => void };
  /**
   * The waypoints in `path` that are jumped to, not walked: the Jump action (see leapUnit: true, and heard as
   * one), and any step of a walk that goes up or down a level of the ground (see walkUnit: false).
   */
  leaps?: Map<THREE.Vector3, boolean>;
  /**
   * The jump under way, to the next waypoint `to`: from `from`, the feet leaving the ground at `at` on the
   * render clock and off it for `air` seconds, `high` at the top of the arc.
   */
  leap?: { to: THREE.Vector3; from: THREE.Vector3; at: number; air: number; high: number };
  /** A startled hop on the spot (see hop): when it leaves the ground, on the render clock. */
  hopAt?: number;
  /** On a stool's hex: sat on it once they have walked up to it, its last step going to the stool itself. */
  seated?: boolean;
  /** The model, and its root: where the unit stands (its feet) and which way it is turned. */
  figure: Figure;
  root: THREE.Group;
  /** How tall it is drawn, in world units. */
  size: number;
  /** Which way it faces, about y (0 is toward +z), and the way it is turning to. */
  turn: number;
  turnGoal: number;
  /** Lying down: out of the fight, or asleep. */
  lying: boolean;
  goal: THREE.Vector3;
  /** Waypoints still to walk before settling on `goal`. */
  path: THREE.Vector3[];
  /** Brief attack lunge, decays to zero. */
  kick: THREE.Vector3;
  /**
   * Working something with both hands where it stands (a ship's harpoon gun, setManning): the figure stands at `at`
   * instead of its hex's middle, faces `face` (radians, as `turn`), and holds the grip pose.
   */
  manning?: { at: THREE.Vector3; face: number };
  /** Kept somewhere off its hex for a while, with nothing to walk (under the water, gone overboard): where. */
  holdAt?: THREE.Vector3;
  /**
   * A leap at a target under way (signatureMoves.ts pounceAt): begun at `at` on the render clock, along `way` (a unit
   * length), at a target `far` off, `air` seconds off the ground. `from`: it set off from there, not from its hex (a
   * Lunge from further off), and settles onto its hex after.
   */
  pounce?: { at: number; way: THREE.Vector3; far: number; air: number; from?: THREE.Vector3 };
  /**
   * Where it is held, though its hex is another (see lungeFrom), till its leap there is played: from `since` on the
   * render clock, and not for long.
   */
  launch?: { from: THREE.Vector3; since: number };
  /** Distance walked, which drives the hop, and the current hop height. */
  stride: number;
  bob: number;
  kind: string;
  /** How far above its feet the head is, in world units: where its tag and speech hang from. */
  head: number;
  /** Where its feet are this frame, the hop left out. */
  feet: THREE.Vector3;
}

/** What a figure was walking is over or dropped, and with it how it was going there (hurried, knocked, hauling someone). */
function dropPath(unit: MovingFigure): void {
  unit.path = [];
  unit.rush = unit.glide = unit.hurry = unit.hauling = undefined;
}

/** What the motion needs of the renderer that holds the figures. */
export interface MotionHost<U extends MovingFigure> {
  unit(id: string): U | undefined;
  units(): Iterable<[string, U]>;
  /** The render clock, seconds. */
  now(): number;
  /** The view has been let go. */
  gone(): boolean;
  /** The map the figures stand on, once there is one. */
  map(): WorldMap | undefined;
  /** Where one stands on a hex, its feet on whatever is there; and where the body of a unit of this kind does (one on three hexes: the middle of them). */
  standAt(pos: HexPos): THREE.Vector3;
  bodyAt(kind: string, pos: HexPos): THREE.Vector3;
  /** Run `run` once the render clock reaches `time`. */
  at(time: number, run: () => void): void;
  /** A unit has set off somewhere (the fight camera follows it). */
  setOff(id: string): void;
  /** Turn a unit to look at a spot of the world. */
  face(unit: U, x: number, z: number): void;
  /** A unit has just gone down: what it carried on it while standing is put right. */
  wentDown(unit: U): void;
  /** A short-lived effect sprite, here the dust behind a unit knocked across the ground. */
  spawnFx(kind: "dust", color: string, flip: boolean, opts: { from: THREE.Vector3; to: THREE.Vector3; life: number; size: [number, number]; spin: number; fade: boolean }): void;
  readonly camera: THREE.Camera;
  /** Who a unit is and where, for what is heard of it. */
  fighter(id: string): Fighter | undefined;
  spot(id: string): { x: number; z: number } | undefined;
  /** What a unit's own move is drawn with (signatureMoves.ts), for a dash that plays one. */
  moveStage(id: string, name: string, unit: U, dir: number): MoveStage;
}

/** How a figure came down this frame: from the Jump action (a heavy landing), or onto a footfall. */
export type Landing = "jump" | "step" | null;

export class Motion<U extends MovingFigure> {
  private stepSpot = new THREE.Vector3();
  private restSpot = new THREE.Vector3();
  /** What is waiting for figures to get where they are going (whenThere): looked at every frame. */
  private waiting: { there: () => boolean; then: () => void }[] = [];

  constructor(private readonly host: MotionHost<U>) {
    document.addEventListener("visibilitychange", this.onHidden);
  }

  /** Whatever was waiting on a figure goes on now; call it once the host is `gone`. */
  dispose() {
    this.allThere();
    document.removeEventListener("visibilitychange", this.onHidden);
  }

  /** Once a frame, before the figures are stepped: whatever was waiting on one that has got there goes on. */
  step() {
    if (this.waiting.length > 0) {
      const ready = this.waiting.filter((w) => w.there());
      if (ready.length > 0) this.waiting = this.waiting.filter((w) => !ready.includes(w));
      for (const w of ready) w.then();
    }
  }

  /**
   * Once a frame for each figure: move it along its path, leap or dive, or settle it where it rests. The figure's
   * `root` is left where its body is, the hop (`bob`) not yet added. Returns how it landed, if it did.
   */
  stepFigure(unit: U, dt: number): Landing {
    const p = unit.root.position;
    let landing: Landing = null;
    // A jump whose landing place is no longer the next on the way (knocked aside, sent elsewhere) is off.
    if (unit.leap && unit.leap.to !== unit.path[0]) unit.leap = undefined;
    // Sent walking (or knocked aside) mid-pounce: the walk takes over from it.
    if (unit.path.length > 0) unit.pounce = unit.launch = undefined;
    if (unit.path.length === 0 && unit.leaps?.size) unit.leaps.clear();
    if (unit.path.length > 0) {
      const next = this.stepSpot.copy(unit.path[0]);
      next.z += 0.25;
      // The last step onto a stool goes to the stool itself, wherever in its hex it stands.
      if (unit.seated && unit.path.length === 1 && Math.hypot(unit.goal.x - next.x, unit.goal.z - next.z) < 1) next.copy(unit.goal);
      const acted = unit.rush ? undefined : unit.leaps?.get(unit.path[0]);
      if (acted !== undefined && !unit.leap) {
        // It begins: turned to where it is going, and crouched to spring. The further, the longer and higher.
        const far = Math.hypot(next.x - p.x, next.z - p.z);
        const air = Math.min(LEAP.longest, LEAP.air + LEAP.airPer * far);
        unit.leap = { to: unit.path[0], from: p.clone(), at: this.host.now() + unit.figure.jump(air), air, high: Math.max(LEAP.high + LEAP.highPer * far, next.y - p.y + LEAP.clear) };
        if (far > 1e-4) unit.turnGoal = Math.atan2(next.x - p.x, next.z - p.z);
        unit.stride = 0;
        // The Jump action is heard, so that its thud falls as the feet come down (the sound's own is LEAP.thud into it).
        const spot = { x: p.x, z: p.z };
        const land = unit.leap.at + air;
        if (acted) this.host.at(Math.max(this.host.now(), land - LEAP.thud), () => sounds.zone("jump", spot));
      }
      const leap = unit.leap;
      const step = FIGURE_SPEED * (unit.rush ?? unit.pace ?? 1) * (unit.hurry ?? 1) * dt;
      if (leap) {
        const k = (this.host.now() - leap.at) / leap.air;
        if (k >= 1) {
          p.copy(next);
          unit.leaps?.delete(unit.path[0]);
          unit.path.shift();
          unit.leap = undefined;
          unit.bob = 0;
          // The Jump action lands hard; a step up or down on a walk lands as a footstep does.
          landing = acted ? "jump" : "step";
        } else if (k > 0) {
          // Straight across from where it sprang to where it lands, and over the top between.
          p.lerpVectors(leap.from, next, k);
          unit.bob = 4 * leap.high * k * (1 - k);
        } else {
          unit.bob *= Math.exp(-dt * 18);
        }
      } else if (!unit.rush) {
        if (footfalls(unit.stride, unit.stride + step)) landing = "step";
        unit.stride += step;
        // They turn to face the way they are walking.
        // (Backing away, they keep their face to whoever they are hauling.)
        const held = unit.hauling ? this.host.unit(unit.hauling)?.root.position : undefined;
        const [dx, dz] = held ? [held.x - p.x, held.z - p.z] : [next.x - p.x, next.z - p.z];
        if (Math.hypot(dx, dz) > 1e-4) unit.turnGoal = Math.atan2(dx, dz);
      }
      // Knocked across the ground, it is followed by the dust it throws up (see trailDust).
      const slid = (unit.rush && !leap && !unit.glide) || (unit.hurry && !leap) ? p.clone() : null;
      if (leap) {
        // Carried by the jump, above.
      } else if (p.distanceTo(next) <= step) {
        p.copy(next);
        unit.path.shift();
        if (unit.path.length === 0) dropPath(unit);
      } else {
        p.add(next.sub(p).setLength(step));
      }
      if (slid) this.trailDust(unit, slid, p);
      // Two steps per hex, with a little bounce in each, landing as each hex is reached.
      if (!unit.rush && !leap) unit.bob = Math.abs(Math.sin(unit.stride * 3.6)) * 0.07;
    } else {
      const hopK = unit.hopAt === undefined ? -1 : (this.host.now() - unit.hopAt) / 0.42;
      if (hopK >= 0 && hopK < 1) unit.bob = 0.55 * 4 * hopK * (1 - hopK);
      else {
        if (hopK >= 1) unit.hopAt = undefined;
        unit.bob *= Math.exp(-dt * 18);
      }
      unit.stride = 0;
      // Manning something (a gun's handle): stood at it, off its hex's middle, and turned the way it points.
      const goal = unit.manning ? this.restSpot.copy(unit.manning.at) : unit.holdAt ? this.restSpot.copy(unit.holdAt) : this.restSpot.copy(unit.goal).add(unit.kick);
      if (unit.manning) unit.turnGoal = unit.manning.face;
      const pounce = unit.pounce;
      if (pounce && this.host.now() - pounce.at >= pounceOver(pounce.air)) unit.pounce = undefined;
      // Held for a leap that never came (its blow was not played): it goes on to its hex.
      if (unit.launch && this.host.now() - unit.launch.since > LAUNCH_HELD_S) unit.launch = undefined;
      if (unit.pounce && pounce) {
        // Leaping at a target: carried along the leap exactly, through the air and home again (signatureMoves.ts).
        const at = pounceAt(this.host.now() - pounce.at, pounce.far, pounce.air);
        if (pounce.from) {
          // From where it set off, up into the target's face, and from there onto its own new hex.
          p.copy(pounce.from).addScaledVector(pounce.way, at.home > 0 ? at.reach : at.ahead).lerp(goal, at.home);
          unit.bob = at.home > 0 ? 0 : at.up;
        } else {
          p.copy(goal.addScaledVector(pounce.way, at.ahead));
          unit.bob = at.up;
        }
      } else if (unit.launch) p.copy(unit.launch.from);
      // Put somewhere else with no walk to get there (sent back to its post when a fight ends, set down at the
      // spawn): it is simply there, not dragged across the map in a streak.
      else if (Math.hypot(goal.x - p.x, goal.z - p.z) > 3.5) p.copy(goal);
      else p.lerp(goal, 1 - Math.exp(-dt * 14));
      unit.kick.multiplyScalar(Math.exp(-dt * 9));
      // Diving (diveUnit): down out of sight, across while under, and up again, turned back toward where it went under.
      const dive = unit.dive;
      if (dive) {
        const k = (this.host.now() - dive.at) / DIVE.s;
        if (k >= 0.5 && !dive.moved) {
          dive.moved = true;
          unit.goal.copy(dive.to);
          // Up again with its eyes on what it watches (a kraken on her helm), or back across the way it went.
          const look = unit.watches ?? dive.from;
          this.host.face(unit, look.x, look.z);
        }
        const there = dive.moved ? dive.to : dive.from;
        p.x = there.x;
        p.z = there.z;
        const smooth = (x: number) => x * x * (3 - 2 * x);
        const under = k < 0.4 ? smooth(k / 0.4) : k < 0.6 ? 1 : 1 - smooth(Math.min(1, (k - 0.6) / 0.4));
        p.y = unit.goal.y - DIVE.depth * under;
        if (k >= 1) unit.dive = undefined;
      }
    }
    return landing;
  }

  /** One that was to fall once the blow landed, and has heard nothing of it, falls when its time is up. */
  stepFall(id: string, unit: U) {
    if (unit.dying !== undefined && this.host.now() >= unit.dying) this.topple(id);
  }

  /**
   * A figure as the latest state has it (`told`), once its place (`goal`) is set: `seen` if it was drawn before.
   * It leaps on if it was told to arrive so, and one that has gone down is set to fall.
   */
  setState(id: string, unit: U, told: { down?: boolean; falls?: boolean }, seen: boolean) {
    // Arriving by a leap from off its hex (arriveFrom): told shortly before it was made.
    const coming = this.arriving.get(id);
    if (coming) {
      this.arriving.delete(id);
      if (!seen && this.host.now() - coming.at < 3) this.springFrom(unit, coming.from(unit.goal));
    }
    // Seen going down: it stays on its feet for the blow to land, then falls (see topple).
    if (told.down && !unit.down && seen && told.falls && !(unit.sinkUntil !== undefined && this.host.now() < unit.sinkUntil)) unit.dying = this.host.now() + 2;
    if (!told.down) unit.dying = undefined;
    // Told it fell just before this: it falls now. (Told long ago, the word is stale.) Down with no fall to show
    // (not seen going down), it is down at once.
    if (unit.felled && (this.host.now() - unit.felled.at > 1 || (told.down && unit.dying === undefined))) {
      unit.felled.onDown?.();
      unit.felled = undefined;
    }
    if (unit.felled && unit.dying !== undefined) {
      this.topple(id, unit.felled.by, unit.felled.onDown);
      unit.felled = undefined;
    }
    unit.down = !!told.down;
  }

  /** Still going into a pit (see sink). */
  sinking(unit: U): boolean {
    return unit.sinkUntil !== undefined && this.host.now() < unit.sinkUntil;
  }

  /** Walk a unit along exactly these hexes, dropping whatever it was walking (a "moved" scene event). */
  setPath(id: string, path: HexPos[]) {
    const unit = this.host.unit(id);
    if (unit) unit.path = path.map((p) => this.host.bodyAt(unit.kind, p));
  }

  /**
   * Walk a unit along these hexes, after whatever it is already walking. Any unit, not only a hero. A step
   * onto a hex a level higher or lower than the one before is jumped, not walked (see leapUnit). `gait`: a hurried run
   * (an ability's own: signatureMoves.ts gaitOf), `hurry` times as fast, its feet still stepping.
   */
  walkUnit(id: string, path: HexPos[], gait?: { hurry: number }) {
    const unit = this.host.unit(id);
    if (!unit) return;
    if (gait && path.length > 0) unit.hurry = gait.hurry;
    if (path.length > 0) this.host.setOff(id);
    const map = this.host.map();
    const level = (pos: HexPos) => (map ? (tileAt(map, pos)?.elev ?? 0) : 0);
    // Where it sets off from: the last hex it is already bound for, or the one it stands on (a quarter hex
    // toward the camera from the middle: see syncUnits).
    const last = unit.path[unit.path.length - 1];
    let from: HexPos = last ? worldToHex(last.x, last.z) : worldToHex(unit.root.position.x, unit.root.position.z - 0.25);
    for (const p of path) {
      const at = this.host.bodyAt(unit.kind, p);
      unit.path.push(at);
      if (level(from) !== level(p)) (unit.leaps ??= new Map()).set(at, false);
      from = p;
    }
  }

  /**
   * A unit jumps to a hex, after whatever it is already walking: it crouches, springs, goes over in an arc
   * (higher the further it is, and clear of a ledge it is jumping up onto) and lands in a crouch, with a puff
   * of whatever it landed on. Any unit; a creature has no crouch and springs at once.
   */
  leapUnit(id: string, to: HexPos) {
    const unit = this.host.unit(id);
    if (!unit) return;
    this.host.setOff(id);
    const at = this.host.standAt(to);
    unit.path.push(at);
    (unit.leaps ??= new Map()).set(at, true);
  }

  /**
   * A unit that has just come onto the map arrives by leaping onto its hex from somewhere off it (boarders coming
   * over a ship's rail): `from` gives the spot it springs from, for where it lands. Told before its figure is made,
   * the figure is made there; told after, it is put back there. Either way it then leaps home (leapUnit's arc).
   */
  arriveFrom(id: string, from: (lands: THREE.Vector3) => THREE.Vector3) {
    const unit = this.host.unit(id);
    if (!unit) {
      this.arriving.set(id, { from, at: this.host.now() });
      return;
    }
    if (unit.path.length > 0) return;
    this.springFrom(unit, from(unit.goal));
  }
  private arriving = new Map<string, { from: (lands: THREE.Vector3) => THREE.Vector3; at: number }>();
  /** Put a unit at `from` and leap it home to its goal. */
  private springFrom(unit: U, from: THREE.Vector3) {
    unit.root.position.copy(from);
    unit.feet.copy(from);
    const at = unit.goal.clone();
    unit.path.push(at);
    (unit.leaps ??= new Map()).set(at, true);
    unit.turn = unit.turnGoal = Math.atan2(at.x - from.x, at.z - from.z);
  }

  /**
   * A unit dashes to a hex in a straight line, through whoever is on `through` (the hexes it passes on the way), with
   * no steps and no leap: a Cave Bat's Fell Swoop, `name`, played as its own move as it goes (signatureMoves.ts), each
   * one it passes jolted as it goes through them. Whatever it was walking is dropped.
   */
  dashUnit(id: string, to: HexPos, name: string, through: HexPos[]) {
    const unit = this.host.unit(id);
    if (!unit) return;
    this.host.setOff(id);
    const from = unit.root.position.clone();
    from.y -= unit.bob;
    const end = this.host.bodyAt(unit.kind, to);
    // Where it is drawn on its hex: a quarter hex toward the camera from the middle (see syncUnits).
    const ends = end.clone().setZ(end.z + 0.25);
    const far = Math.hypot(ends.x - from.x, ends.z - from.z);
    const over = dashTime(far);
    unit.leaps?.clear();
    unit.leap = unit.pounce = unit.launch = undefined;
    dropPath(unit);
    unit.path = [end];
    unit.rush = far / (4.2 * over);
    unit.glide = true;
    if (far > 1e-4) unit.turn = unit.turnGoal = Math.atan2(ends.x - from.x, ends.z - from.z);
    sounds.attack(name, "melee", this.host.fighter(id), this.host.spot(id));
    const move = ownMove(name, unit);
    if (!move || far < 1e-4) return;
    // Whoever stands on a hex it passes: gone through as it reaches them, as far along the way as they stand.
    const passed = new Set(through.map((p) => `${p.q},${p.r}`));
    const passes = [...this.host.units()]
      .filter(([other, u]) => other !== id && !u.lying && u.root.visible && passed.has((({ q, r }) => `${q},${r}`)(worldToHex(u.goal.x, u.goal.z - 0.25))))
      .map(([, u]) => {
        const along = Math.min(1, Math.max(0, ((u.goal.x - from.x) * (ends.x - from.x) + (u.goal.z - from.z) * (ends.z - from.z)) / (far * far)));
        return { at: u.goal.clone().add(new THREE.Vector3(0, u.size * 0.4, 0.05)), when: along * over, jolt: () => u.kick.set((ends.x - from.x) / far * 0.14, 0.08, (ends.z - from.z) / far * 0.14) };
      });
    const dir = ends.clone().project(this.host.camera).x >= from.clone().project(this.host.camera).x ? 1 : -1;
    const stage: MoveStage = { ...this.host.moveStage(id, name, unit, dir), dash: () => ({ passes, over }) };
    move.play(stage, { figure: unit.figure, hitAt: ends.clone().setY(ends.y + unit.size * 0.4), dir, crit: false, onImpact: () => {} });
  }

  /**
   * Whether this unit's figure has got to `at`: it is not still on its way there (walking, leaping, flung or dashing),
   * nor under the water or going into a pit. One that has gone on past it, on a walk asked for after (client/zone/ahead.ts),
   * has got there; so has one with no figure, or none to be seen.
   */
  isThere(id: string, at: HexPos): boolean {
    const unit = this.host.unit(id);
    if (!unit || !unit.root.visible) return true;
    if (unit.dive || (unit.sunkBy ?? 0) > this.host.now()) return false;
    // A walk's and a fling's points are where its body stands (bodyAt); a leap's, where its feet do (standAt).
    const spots = [this.host.bodyAt(unit.kind, at), this.host.standAt(at)];
    return !unit.path.some((p) => spots.some((s) => Math.hypot(p.x - s.x, p.z - s.z) < 0.05));
  }

  /**
   * Run `then` once every one of these units' figures has got to its hex (isThere): at once if they all have. So
   * whatever a fight plays next is not shown at a hex the figure has yet to reach. Nothing is drawn in a hidden tab,
   * so there, and when the view is let go, it runs straight away.
   */
  whenThere(where: readonly { id: string; at: HexPos }[], then: () => void) {
    const there = () => where.every((w) => this.isThere(w.id, w.at));
    if (this.host.gone() || document.hidden || there()) return then();
    this.waiting.push({ there, then });
  }

  /** Everything waiting on figures (whenThere) goes on now. */
  private allThere() {
    const all = this.waiting;
    this.waiting = [];
    for (const w of all) w.then();
  }

  private onHidden = () => {
    if (document.hidden) this.allThere();
  };

  /**
   * A walk that was shown before the server had made it (client/zone/ahead.ts) turned out shorter than shown, or
   * was refused: the unit's walk ends at this hex after all. Whatever it was to walk after that hex is dropped;
   * if it has already gone past (or was never bound for it), it turns round and walks straight back.
   */
  stopWalkAt(id: string, at: HexPos) {
    const unit = this.host.unit(id);
    if (!unit) return;
    const stop = this.host.bodyAt(unit.kind, at);
    const i = unit.path.findIndex((p) => Math.hypot(p.x - stop.x, p.z - stop.z) < 0.01);
    const dropped = i >= 0 ? unit.path.splice(i + 1) : unit.path.splice(0);
    if (i < 0) unit.path.push(stop);
    for (const p of dropped) unit.leaps?.delete(p);
  }

  /**
   * A unit knocked from where it stands to another hex (a shove, a blow that throws it back): it is
   * flung there, not walked, and with `fall` lands on its back for a moment before getting up.
   */
  knock(id: string, to: HexPos | readonly HexPos[], fall = true, rush = KNOCK_RUSH) {
    const unit = this.host.unit(id);
    if (!unit) return;
    // Driven over several hexes at once: one slide through them all, without a stop on any.
    const hexes = Array.isArray(to) ? (to as readonly HexPos[]) : [to as HexPos];
    if (hexes.length === 0) return;
    const path: THREE.Vector3[] = [];
    let y = unit.root.position.y;
    let dropped = false;
    for (const hex of hexes) {
      const dest = this.host.standAt(hex);
      // Knocked off a height: out over the edge first, then straight down to the ground below.
      if (y - dest.y > 0.6) {
        path.push(new THREE.Vector3(dest.x, y, dest.z));
        dropped = true;
      }
      path.push(dest);
      y = dest.y;
    }
    const last = path[path.length - 1];
    const before = path.length > 1 ? path[path.length - 2] : unit.root.position;
    dropPath(unit);
    unit.path = path;
    unit.rush = rush;
    unit.bob = 0.22;
    if (fall) this.knockDown(unit, last.clone().sub(before).setY(0), FLOORED_S + (dropped ? 0.35 : 0) + knockSeconds(hexes.length - 1));
  }

  /**
   * A unit backs away along `path` with another hauled along behind it over `trail`, hex for hex (a Giant Tarantula's
   * Drag): the two go at one pace, so neither runs into the other or is left behind, and the one hauling keeps its face to
   * the one it has hold of. Neither springs over a step in the ground: they are holding on to each other.
   */
  haul(id: string, path: HexPos[], target: string, trail: HexPos[], gait?: { hurry: number }) {
    const unit = this.host.unit(id);
    if (unit && path.length > 0) {
      this.walkUnit(id, path, gait);
      unit.leaps?.clear();
      unit.hauling = target;
    }
    this.knock(target, trail, false, (unit?.pace ?? 1) * (gait?.hurry ?? 1));
  }

  /**
   * A unit thrown up into the air (Whirlwind): up high over where it was, across, and down on `to`, flat on its back
   * for a moment once it lands.
   */
  fling(id: string, to: HexPos) {
    const unit = this.host.unit(id);
    if (!unit) return;
    const from = unit.root.position.clone();
    const dest = this.host.standAt(to);
    const top = Math.max(from.y, dest.y) + FLING_RISE;
    dropPath(unit);
    unit.path = [new THREE.Vector3(from.x, top, from.z), new THREE.Vector3(dest.x, top, dest.z), dest];
    unit.rush = FLING_RUSH;
    unit.bob = 0.22;
    this.knockDown(unit, dest.clone().sub(from).setY(0), FLOORED_S + 0.6);
  }

  /**
   * A unit goes into a pit (deep water, lava, off the edge of the land): over the edge, down onto what is there, and
   * under it, as PITS says for each. `gone`: it is not seen again (an enemy lost to it). Else its body is kept out of
   * sight (bodyless) until the picture says what became of it: down, it is an orb where it stood; still up, it is back.
   * `splash` runs as it meets the surface, with where; never for the void, which has none.
   */
  sink(id: string, into: HexPos, pit: Pit, gone: boolean, splash?: (at: THREE.Vector3) => void) {
    const unit = this.host.unit(id);
    if (!unit) return;
    const { fall, sink, under, depth } = PITS[pit];
    const from = unit.root.position.clone();
    const brink = unit.goal.clone();
    const { x, z } = hexToWorld(into);
    const ground = pit === "void" ? 0 : this.host.standAt(into).y;
    const surface = pit === "void" ? from.y : pit === "water" ? Math.max(SEA_LEVEL, ground) : ground;
    const edge = new THREE.Vector3(x, from.y + 0.2, z);
    const met = new THREE.Vector3(x, pit === "void" ? from.y - depth : surface, z);
    const deep = new THREE.Vector3(x, surface - depth, z);
    unit.dying = undefined;
    unit.felled = undefined;
    unit.leaps?.clear();
    dropPath(unit);
    unit.path = [edge, met];
    unit.holdAt = met;
    unit.rush = (edge.distanceTo(from) + edge.distanceTo(met)) / FIGURE_SPEED / fall;
    // Through the air, not over the ground: no dust.
    unit.glide = true;
    unit.bob = 0.2;
    const t = this.host.now();
    if (pit !== "void") {
      this.host.at(t + fall, () => {
        splash?.(new THREE.Vector3(x, surface, z));
        unit.path = [deep];
        unit.holdAt = deep;
        unit.rush = met.distanceTo(deep) / FIGURE_SPEED / sink;
        unit.glide = true;
      });
    }
    unit.underAt = t + fall + sink;
    this.host.at(unit.underAt, () => {
      dropPath(unit);
      unit.holdAt = undefined;
      unit.gone = gone;
      if (gone) unit.root.visible = false;
      else unit.root.position.copy(brink);
    });
    // Until then nothing else lays it out or clears it away; a hero, till a little after the time their going down is due.
    unit.sunkBy = unit.underAt + (gone ? 0 : under);
    unit.sinkUntil = unit.sunkBy + (gone ? 0.1 : 0.4);
  }

  /** Under a pit's surface, or not come back out of it yet: there is no body to draw. `under`: the picture has it down there. */
  bodyless(unit: U, under: boolean): boolean {
    return this.host.now() >= (unit.underAt ?? 0) && (under || this.sinking(unit));
  }

  /**
   * Under the water and up again elsewhere (a Kraken's Dive): it sinks out of sight where it is, is moved while it is
   * under, and rises where it comes up, its eyes on what it watches (faceOnArrival), else facing back the way it went
   * (across her). DIVE.s long; DIVE.depth down.
   */
  diveUnit(id: string, to: HexPos) {
    const unit = this.host.unit(id);
    if (!unit) return;
    this.host.setOff(id);
    dropPath(unit);
    const at = this.host.standAt(to).add(new THREE.Vector3(0, 0, 0.25));
    // Where it goes down: where it is drawn now (its hex in the picture may already be the one it comes up on).
    unit.dive = { at: this.host.now(), from: unit.root.position.clone(), to: at, moved: false };
  }

  /** A unit gone from where it stands and on another hex at once (a blink): whatever it was walking is dropped. */
  blinkUnit(id: string, to: HexPos) {
    const unit = this.host.unit(id);
    if (!unit) return;
    // One put out of sight for its blink (hideUnit) is seen again where it comes out.
    if (this.hidden.delete(id)) unit.root.visible = true;
    this.host.setOff(id);
    dropPath(unit);
    unit.leaps?.clear();
    unit.leap = undefined;
    // Where it stands on the hex: a quarter hex toward the camera from the middle (see syncUnits). The goal moves with it, so it does not slide back.
    const at = this.host.standAt(to).add(new THREE.Vector3(0, 0, 0.25));
    unit.root.position.copy(at);
    unit.goal.copy(at);
  }

  /** The units put out of sight for a blink (hideUnit), to be seen again when blinkUnit puts them down. */
  private hidden = new Set<string>();

  /**
   * Put a unit out of sight for a blink that takes a moment (a Shadowstep, melted into shadow): call blinkUnit to bring
   * it back where it comes out. Take any afterimages of it first, as they are copied from it as it stands.
   */
  hideUnit(id: string) {
    const unit = this.host.unit(id);
    if (!unit || !unit.root.visible) return;
    this.hidden.add(id);
    unit.root.visible = false;
  }

  /** A unit knocked off its feet where it stands, by `by` if anyone (it falls away from them). */
  floor(id: string, seconds = FLOORED_S, by?: string) {
    const unit = this.host.unit(id);
    if (!unit) return;
    const from = by ? this.host.unit(by) : undefined;
    this.knockDown(unit, from ? unit.root.position.clone().sub(from.root.position).setY(0) : undefined, seconds);
  }

  /**
   * Off their feet for `seconds` (longer while Prone, or down): they fall limp along `away` (see Figure.fall),
   * and get up again once nothing keeps them lying.
   */
  private knockDown(unit: U, away: THREE.Vector3 | undefined, seconds: number) {
    unit.floored = Math.max(unit.floored ?? 0, this.host.now() + seconds);
    if (unit.lying) return;
    unit.figure.fall(away && away.lengthSq() > 1e-6 ? away : undefined);
  }

  /**
   * Shown going down now (a zone fight's "down"): it falls at once, away from `by`, rather than waiting on a beat.
   * Told before the picture has it down, it falls as soon as the picture does. `onDown` runs once it is down and
   * lying still: at once if it is not here, or is already down, or is laid out without a fall.
   */
  fell(id: string, by?: string, onDown?: () => void) {
    const unit = this.host.unit(id);
    if (!unit) return onDown?.();
    // Gone into a pit: it is not laid out where it stood.
    if (unit.sinkUntil !== undefined && this.host.now() < unit.sinkUntil) return onDown?.();
    if (unit.dying !== undefined) return this.topple(id, by, onDown);
    if (!unit.down) {
      unit.felled?.onDown?.();
      unit.felled = { at: this.host.now(), by, onDown };
    } else onDown?.();
  }

  /** Which way units still to be drawn are to face when they are (faceOnArrival): a spot each. */
  private readonly arrivalFacing = new Map<string, { x: number; z: number }>();

  /**
   * Turn a unit to face a spot of the world: at once if it is drawn, or as it first is (a creature come up beside a
   * ship, facing her).
   */
  faceOnArrival(id: string, at: { x: number; z: number }) {
    const unit = this.host.unit(id);
    if (unit) {
      this.host.face(unit, at.x, at.z);
      unit.watches = { x: at.x, z: at.z };
    } else this.arrivalFacing.set(id, { x: at.x, z: at.z });
  }

  /** Which way a unit about to be drawn for the first time is to face, if it was told (faceOnArrival). */
  takeFacing(id: string): { x: number; z: number } | undefined {
    const toward = this.arrivalFacing.get(id);
    this.arrivalFacing.delete(id);
    return toward;
  }

  /**
   * One just killed falls where it stands, limp (see Figure.fall): knocked away from `by`, who struck the blow.
   * Only for one held up for it (see Unit.dying); anyone else is already lying as they should.
   */
  private topple(id: string, by?: string, onDown?: () => void) {
    const unit = this.host.unit(id);
    if (!unit || unit.dying === undefined) return onDown?.();
    unit.dying = undefined;
    unit.lying = true;
    unit.head = unit.size * LYING + 0.3;
    dropPath(unit);
    unit.figure.setDim(true);
    // Its arrows go, and a dead enemy's name goes as it falls (see nameless).
    this.host.wentDown(unit);
    const from = by ? this.host.unit(by) : undefined;
    const away = from ? unit.goal.clone().sub(from.goal).setY(0) : undefined;
    unit.figure.fall(away && away.lengthSq() > 1e-6 ? away : undefined, onDown);
  }

  /**
   * A unit moved by force (shoved, knocked back, swept along, hauled in) throws up dust behind it as it goes, every
   * DUST_TRAIL.every seconds of its slide from `from` to `to` this frame: puffs at its feet, kicked back the way it came
   * and out to either side. None as it drops straight down off a ledge, and none for one that did not move: a shove
   * that only knocks someone flat leaves no trail.
   */
  private trailDust(unit: U, from: THREE.Vector3, to: THREE.Vector3) {
    const way = new THREE.Vector3(to.x - from.x, 0, to.z - from.z);
    if (way.lengthSq() < 1e-6 || this.host.now() < (unit.dustAt ?? 0)) return;
    unit.dustAt = this.host.now() + DUST_TRAIL.every;
    way.normalize();
    const feet = to.clone().setY(to.y - unit.bob + 0.12);
    for (const side of [-1, 1]) {
      const out = new THREE.Vector3(-way.z * side, 0, way.x * side);
      const end = feet.clone().addScaledVector(way, -0.35).addScaledVector(out, 0.35 + Math.random() * 0.2).setY(feet.y + 0.25 + Math.random() * 0.15);
      this.host.spawnFx("dust", DUST_TRAIL.color, side > 0, { from: feet.clone(), to: end, life: DUST_TRAIL.life, size: [0.45, 1.1], spin: 0, fade: true });
    }
  }

  /** Whether a unit is still on its way along a walked path. */
  isWalking(id: string): boolean {
    return (this.host.unit(id)?.path.length ?? 0) > 0;
  }

  /** The hexes a unit still has to walk, in order, the one it is stepping onto now first. Empty if it is not walking. */
  walkLeft(id: string): HexPos[] {
    return (this.host.unit(id)?.path ?? []).map((p) => worldToHex(p.x, p.z));
  }
}
