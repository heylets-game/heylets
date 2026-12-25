// How a blow is struck and a shot or a spell let go: the attacker's gesture, what flies or lands, and whoever it reaches
// rocked by it. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it needs of the
// renderer as a BlowsHost, and the renderer keeps the public methods and passes them on.
import * as THREE from "three";
import type { AttackStyle, Fighter, Outcome } from "../../audio/names";
import type { HexPos } from "@heylets/core";
import type { MovingFigure } from "./motion";
import { Effects } from "./effects";
import { sounds } from "../../audio/gameSounds";
import { ownMove } from "../../zone/ownMoves";
import { leapAir, POUNCE, pounceLands, type MoveStage, groundWave } from "../signatureMoves";
import { swingLands } from "../figures";
import { type FxKind, fxTexture } from "../sprites";


/** Spells fly as a coloured bolt; these are their colours, by ability name. */
const SPELL_COLOR: Record<string, string> = {
  Shock: "#c4b5fd",
  "Slicing Wind": "#dff4ff",
  Waterbolt: "#38bdf8",
  "Lightning Strike": "#ffe98a",
  "Dark Bolt": "#b06cff",
  "Sundering Curse": "#7fd4c8",
  "Withering Curse": "#7fc24a",
  "Evil Eye": "#7fc24a",
  Immolate: "#ff6a3c",
  "Frost Mote": "#bfeaff",
  "Icy Bomb": "#bfeaff",
  // An Orbweaver's three spells: its own moves are played (signatureMoves.ts), so this is what sounds as they are cast.
  "Arcane Bolt": "#a58bff",
  "Venom Orb": "#9dff5a",
  "Star Lance": "#cfc2ff",
};
const ARROW_ABILITIES = new Set(["Shot", "Volley"]);
/** Thrown things: a rock lobbed in an arc, tumbling, that bursts into dust where it lands. */
const THROWN: Record<string, string> = { "Hurl Rock": "#77726a" };
/** Melee blows heavy enough to knock the target back and raise dust at its feet. */
const SMASHES = new Set(["Club Smash"]);
/**
 * Melee blows struck as the figure's heavy strike (see Figure.strike), a great two-handed sweep or with a blade
 * in each hand both tossed and jabbed down: the smashes, and the other all-or-nothing swings.
 */
const HEAVY_SWINGS = new Set([...SMASHES, "Cleave", "Eviscerate", "Stone Fist", "Shockwave"]);
/** A ground-pound (the ogre's Slam, the guardian's Earthquake): no step in; the ground shakes out from the attacker's feet and jolts whoever it reaches. */
const QUAKES = new Set(["Slam", "Earthquake"]);
/** How an attack travels, for its sound: the same split the effects above are drawn by. */
const attackStyle = (ability: string): AttackStyle => (SPELL_COLOR[ability] ? "magic" : ARROW_ABILITIES.has(ability) || THROWN[ability] ? "ranged" : "melee");
/**
 * What an enemy's blow lays that lasts, for a move of its own that leads into it (SignatureMove `handsOver`): the hexes the
 * fight laid it on, and where the move gives way to it (MoveCtx `handOver`).
 */
export interface Laying {
  hexes: HexPos[];
  handOver(hide: () => void): void;
}
/** How long after you click a figure a blow of yours at it still lands where you clicked, in seconds (WorldRenderer.strikePoint). */
const STRIKE_CLICK_S = 6;
/** How much nearer than its middle the nearest part of a figure must be for a blow to land there instead, in world units. */
const STRIKE_REACHED_NEARER = 1.2;

/** An arrow left standing in a combatant: where on the figure it sits, and its tilt. */
interface StuckArrow {
  sprite: THREE.Sprite;
  /** Offset from the unit's feet, in world units. */
  off: THREE.Vector3;
  rot: number;
}

/** No more than this many arrows stay in one combatant; the oldest falls out. */
const MAX_STUCK_ARROWS = 6;
/** What of a figure this part keeps: how it leans, and what is stuck in it. */
export interface BlowFigure extends MovingFigure {
  /** Lean into an attack, in radians; decays to zero. */
  lean: number;
  /** Arrows that hit it and stayed in, until it goes down or the fight ends. */
  arrows?: StuckArrow[];
}

/** What the blows need of the renderer. */
export interface BlowsHost {
  unit(id: string): BlowFigure | undefined;
  /** The render clock, seconds. */
  now(): number;
  /** Run `run` in `seconds` from now, on the render clock (at the next frame, if none are given). */
  later(run: () => void, seconds?: number): void;
  /** Your own hero's id. */
  you(): string | undefined;
  /** The part of a unit last clicked on, and when: a blow of yours just after lands there. */
  clicked(): { unit: string; at: THREE.Vector3; clock: number } | null;
  standAt(pos: HexPos): THREE.Vector3;
  /** A unit has set off somewhere (the fight camera follows it). */
  setOff(id: string): void;
  /** Turn a unit to look at a spot of the world. */
  face(unit: BlowFigure, x: number, z: number): void;
  /** Who a unit is and where, for what is heard of it. */
  fighter(id: string): Fighter | undefined;
  spot(id: string): { x: number; z: number } | undefined;
  /** The top of a unit's head, from its anchors. */
  headOf(id: string): THREE.Vector3 | undefined;
  /** Rock the whole view. */
  shake(by: number, seconds: number): void;
  readonly camera: THREE.Camera;
  readonly effects: Effects;
}

export class Blows {
  constructor(private readonly host: BlowsHost) {}

  /** When each attacker last shook the ground, on the render clock: a stomp hits everyone, but shakes the ground once. */
  private quakeAt = new Map<string, number>();

  /**
   * A unit about to do something to a spot, shown the moment it is asked for, while what comes of it is still
   * being decided elsewhere: it turns to the spot and leans into it. Nothing of the result is shown; the blow,
   * shot or spell itself is played when it is known (blow, cast). Not while it is walking or off its feet.
   */
  ready(id: string, x: number, z: number) {
    const unit = this.host.unit(id);
    if (!unit || unit.lying || unit.path.length > 0) return;
    this.host.face(unit, x, z);
    // Toward the spot as the viewer sees it, as a stomp is leant into (see attack), but slighter.
    const side = new THREE.Vector3(x, unit.goal.y, z).project(this.host.camera).x >= unit.goal.clone().project(this.host.camera).x ? 1 : -1;
    unit.lean = -side * 0.35;
  }

  /**
   * One blow or shot from one unit at another, named for its look and sound. `onImpact` runs as it lands (or flies
   * wide). `color` tints a blow's slash (a critical one is gold whatever it is). `how`: how its roll came out, for its sound.
   */
  blow(actorId: string, targetId: string, name: string, opts: { crit?: boolean; landed?: boolean; onImpact?: () => void; color?: string; how?: Outcome; lays?: Laying } = {}) {
    const style = attackStyle(name);
    this.attack(actorId, targetId, name, !!opts.crit, () => {
      if (opts.landed) {
        sounds.impact(name, style, !!opts.crit, this.host.fighter(targetId), this.host.spot(targetId), this.host.fighter(actorId), opts.how);
        this.recoil(targetId, actorId, opts.crit ? 0.6 : 0.38);
      } else sounds.miss(name, style, this.host.spot(targetId), opts.how);
      opts.onImpact?.();
    }, !!opts.landed, opts.color, opts.lays);
  }

  /** A unit rocked back by a blow: knocked a little away from whoever dealt it (or just jolted), and settling back. */
  private recoil(targetId: string, fromId: string | null, by: number) {
    const t = this.host.unit(targetId);
    const a = fromId ? this.host.unit(fromId) : undefined;
    if (!t || t.lying) return;
    if (a && a !== t) t.kick.copy(t.goal).sub(a.goal).setLength(by);
    else t.kick.set((Math.random() - 0.5) * by, 0, (Math.random() - 0.5) * by);
    t.bob = Math.max(t.bob, 0.1);
    t.figure.hit();
  }

  /**
   * A shot or a spell going off, drawn elsewhere (SpellFx): the unit turns to face where it is aimed, makes its
   * gesture (a bow is drawn, a gun or crossbow fired, an instrument played; anything else is swung round
   * overhead and pointed), and is heard. `then` is what leaves it (the bolt, the arrow, the flask): it runs as
   * the string is loosed, the gun goes off, the song takes hold or the hand points, not before. `thrown` is something flung by hand, whatever else is carried.
   */
  cast(actorId: string, name: string, x: number, z: number, then?: () => void, thrown = false) {
    const unit = this.host.unit(actorId);
    let wait = 0;
    if (unit && !unit.lying) {
      this.host.face(unit, x, z);
      wait = (!thrown && (unit.figure.loose() || unit.figure.fire() || unit.figure.play())) || unit.figure.cast();
    }
    sounds.attack(name, attackStyle(name), this.host.fighter(actorId), this.host.spot(actorId));
    if (!then) return;
    if (wait > 0) this.host.later(then, wait);
    else then();
  }

  /**
   * An attack all round where the unit stands (a ring): struck as its heavy blow, or, `sung`, played on what it
   * carries (cast, with no instrument); a ground-pound is leant into, or played as its own move where it has one
   * (an Ogre's Slam). `then` runs as the blow lands. Returns whether it played its own move, which draws the
   * ground shaking round it itself (so whoever asked draws no ring of their own).
   */
  burst(actorId: string, name: string, sung: boolean, then: () => void, again = false, ground?: THREE.Vector3, calls?: THREE.Vector3[]): boolean {
    const unit = this.host.unit(actorId);
    let wait = 0;
    if (unit && !unit.lying) {
      // Any burst with a move of its own plays it, not only a ground-pound (zone/ownMoves.ts); the second part of
      // one (an Earthquake's heave, `again`) plays that part of it.
      const own = ownMove(name, unit);
      if (own) {
        sounds.attack(name, "melee", this.host.fighter(actorId), this.host.spot(actorId));
        // Should a hit on someone come through attack after all, it is not played a second time.
        this.quakeAt.set(actorId, this.host.now());
        const play = (again && own.again?.play) || own.play;
        play(this.moveStage(actorId, actorId, name, unit, 1, false), { figure: unit.figure, hitAt: unit.goal.clone(), dir: 1, crit: false, onImpact: then, alone: true, ...(ground ? { ground } : {}), ...(calls?.length ? { calls } : {}) });
        return true;
      }
      if (QUAKES.has(name)) unit.lean = -0.9;
      else wait = sung ? unit.figure.play() || unit.figure.cast() : unit.figure.strike("heavy");
    }
    sounds.attack(name, sung ? "magic" : "melee", this.host.fighter(actorId), this.host.spot(actorId));
    if (wait > 0) this.host.later(then, wait);
    else then();
    return false;
  }

  /** A heal or a blessing given: the giver turns to whoever it is for (if not themselves) and plays it, or casts it. */
  bless(actorId: string, toward: { x: number; z: number } | null) {
    const unit = this.host.unit(actorId);
    if (!unit || unit.lying) return;
    if (toward) this.host.face(unit, toward.x, toward.z);
    if (!unit.figure.play()) unit.figure.cast();
  }

  /** A challenge bellowed (Taunt): the unit throws its arms wide and roars, and is heard. No weapon in it. */
  roar(actorId: string, name: string) {
    const unit = this.host.unit(actorId);
    if (unit && !unit.lying) unit.figure.taunt();
    sounds.attack(name, "melee", this.host.fighter(actorId), this.host.spot(actorId));
  }

  /** A guard put up: the unit braces behind its shield, or what it has in hand. */
  brace(actorId: string) {
    const unit = this.host.unit(actorId);
    if (unit && !unit.lying) unit.figure.guard();
  }

  /** That shot or spell arriving: the sound of it landing on its target, or going wide. `how`: how its roll came out, for its sound. */
  landed(targetId: string, name: string, hit: boolean, crit = false, fromId: string | null = null, how?: Outcome) {
    if (hit) {
      sounds.impact(name, attackStyle(name), crit, this.host.fighter(targetId), this.host.spot(targetId), fromId ? this.host.fighter(fromId) : undefined, how);
      this.recoil(targetId, fromId, crit ? 0.5 : 0.3);
    } else sounds.miss(name, attackStyle(name), this.host.spot(targetId), how);
  }

  /** Whether this unit plays `ability` as a move of its own (signatureMoves.ts), not as the usual cast or blow. */
  ownsMove(actorId: string, ability: string, id?: string): boolean {
    const unit = this.host.unit(actorId);
    return !!unit && !unit.lying && !!ownMove(ability, unit, id);
  }

  /**
   * A unit's own move thrown at a spot on the ground, not at anyone (a Cultist's Immolate, thrown at a hex): it turns
   * to the spot and plays it there, and `then` runs as it lands. Whoever it catches flinches as their hit is told.
   */
  moveAt(actorId: string, ability: string, ground: THREE.Vector3, then: () => void, caught: readonly string[] = []) {
    const unit = this.host.unit(actorId);
    const move = unit && ownMove(ability, unit);
    if (!unit || !move || unit.lying) return then();
    this.host.face(unit, ground.x, ground.z);
    const dir = ground.clone().project(this.host.camera).x >= unit.goal.clone().project(this.host.camera).x ? 1 : -1;
    sounds.attack(ability, attackStyle(ability), this.host.fighter(actorId), this.host.spot(actorId));
    // Nobody is jolted by it here: the stage's target is the thrower, and it has not landed on them.
    const stage = this.moveStage(actorId, actorId, ability, unit, dir, false);
    // The heads of everyone it catches, for a move that marks each of them as it lands.
    const heads = caught.flatMap((id) => { const head = this.host.headOf(id); return head ? [head] : []; });
    move.play(stage, { figure: unit.figure, hitAt: ground.clone().setY(ground.y + 0.45), dir, crit: false, onImpact: then, ...(heads.length ? { heads } : {}) });
  }

  private lunge(actorId: string, targetId: string) {
    const a = this.host.unit(actorId);
    const t = this.host.unit(targetId);
    if (!a || !t || a === t) return;
    // Right at them: most of the way across the gap, with a spring off the ground.
    a.kick.copy(t.goal).sub(a.goal).setLength(Math.min(1.15, a.goal.distanceTo(t.goal) * 0.6));
    a.bob = 0.2;
  }

  /**
   * Leap a creature bodily at its target and home again (signatureMoves.ts pounceAt); or, held where it set off from
   * (lungeFrom), from there, onto the hex it has taken beside them. Returns the seconds until it lands.
   */
  private pounce(actorId: string, targetId: string): number {
    const a = this.host.unit(actorId);
    const t = this.host.unit(targetId);
    if (!a || !t || a === t) return 0;
    const from = a.launch?.from;
    a.launch = undefined;
    const way = t.goal.clone().sub(from ?? a.goal);
    const far = way.length();
    if (far < 1e-4) return 0;
    const air = from ? leapAir(far) : undefined;
    a.pounce = { at: this.host.now(), way: way.divideScalar(far), far, air: air ?? POUNCE.air, ...(from ? { from } : {}) };
    a.kick.set(0, 0, 0);
    return pounceLands(a.pounce.air);
  }

  /**
   * Leap a unit bodily at `targetId` as a Dire Wolf's Lunge does (pounce): a crouch, a low fast spring that comes down in
   * the target's face, a moment there, then settling onto `to`, the hex it took beside them (none: back where it set
   * off, as in the dev toolbox). For a hero's move that carries its user (MoveDef `carries`: Lead the Charge), which is
   * played before the leap is told (see lungeFrom). `swing`: a blow of the figure's own (a person's), started so that it
   * comes down as it lands. Returns the seconds until it lands, 0 if it does not leap.
   */
  leapAt(actorId: string, targetId: string, o: { to?: HexPos | null; swing?: Parameters<typeof swingLands>[0] } = {}): number {
    const a = this.host.unit(actorId);
    if (!a) return 0;
    if (o.to) {
      this.host.setOff(actorId);
      const from = a.root.position.clone();
      from.y -= a.bob;
      a.launch = { from, since: this.host.now() };
      a.goal.copy(this.host.standAt(o.to));
    }
    const lands = this.pounce(actorId, targetId);
    const swing = o.swing;
    if (lands > 0 && swing) this.host.later(() => a.figure.strike(swing), Math.max(0, lands - swingLands(swing)));
    return lands;
  }

  /**
   * The leap of a Lunge, given before its blow: the unit is held where it stands, though its hex is now the one
   * beside its target, and the blow's own animation (signatureMoves.ts wolfLunge, by pounce) carries it there.
   */
  lungeFrom(id: string) {
    const unit = this.host.unit(id);
    // Already leaping there (leapAt: a hero's move that carries them, played before the leap was told).
    if (!unit || unit.pounce) return;
    this.host.setOff(id);
    const from = unit.root.position.clone();
    from.y -= unit.bob;
    unit.launch = { from, since: this.host.now() };
  }

  /**
   * Play one attack: the attacker leans in, then either a melee swipe lands
   * on the target at once, or a bolt or arrow flies across first. `onImpact`
   * runs when it lands.
   */
  private attack(actorId: string, targetId: string, ability: string, crit: boolean, onImpact: () => void, landed = false, tint?: string, lays?: Laying) {
    const a = this.host.unit(actorId);
    const t = this.host.unit(targetId);
    if (!a || !t || a === t) return onImpact();
    // One that sounds its own (a gun's report, where the shot goes off) is not sounded as it begins.
    if (!ownMove(ability, a)?.ownSound) sounds.attack(ability, attackStyle(ability), this.host.fighter(actorId), this.host.spot(actorId));
    // Left or right as the viewer sees it, whichever way the camera has been turned.
    const dir = t.goal.clone().project(this.host.camera).x >= a.goal.clone().project(this.host.camera).x ? 1 : -1;
    const flip = dir < 0;
    const spell = SPELL_COLOR[ability];
    // A stomp is leant well into, so it is held long enough to be seen. A spell, a shot or a throw is the
    // figure's own gesture, and a blow in the hand its own strike (see below).
    // One with an animation of its own (an Ogre's Slam, a seat drop) is not leant: it plays that instead.
    const ownQuake = QUAKES.has(ability) ? ownMove(ability, a) : undefined;
    const playsOwn = !!ownQuake;
    if (QUAKES.has(ability) && !playsOwn) a.lean = -dir * 0.9;
    // One swing that catches several (a Brute's Great Cleave) is swung once, at the first, and lands on the rest.
    const signature = ownMove(ability, a);
    const ownSweep = !!signature?.sweeps;
    // It faces the first it catches, and stays so for the rest: turning to each would jerk it round mid-move.
    const caughtAlready = (playsOwn || ownSweep) && this.host.now() - (this.quakeAt.get(actorId) ?? -Infinity) <= 1;
    const hitAt = this.strikePoint(actorId, a, targetId, t);
    if (!a.lying && !caughtAlready) a.turn = a.turnGoal = Math.atan2(hitAt.x - a.goal.x, hitAt.z - a.goal.z);
    // Where its blow is to land, for a move that reaches out to it (figures.ts Anim.aim).
    a.figure.aimAt({ across: Math.hypot(hitAt.x - a.goal.x, hitAt.z - a.goal.z), up: hitAt.y - a.goal.y });

    if (QUAKES.has(ability)) {
      // It stays where it is and brings its weight down: dust rings out from its feet (once for the whole crew),
      // and each hero it reaches is jolted off their feet.
      const first = this.host.now() - (this.quakeAt.get(actorId) ?? -Infinity) > 1;
      if (first) this.quakeAt.set(actorId, this.host.now());
      // One with an animation of its own (an Ogre's Slam) plays it for each hero caught, drawn round it only once.
      if (ownQuake && playsOwn) {
        ownQuake.play(this.moveStage(actorId, targetId, ability, t, dir, landed), { figure: a.figure, hitAt, dir, crit, onImpact, echo: !first });
        return;
      }
      if (first) this.host.effects.quakeRing(a);
      if (landed) {
        t.kick.set(dir * 0.12, 0.22, 0);
        this.host.effects.dustAt(t, crit);
      }
      onImpact();
      return;
    }
    // An enemy ability with an animation of its own (signatureMoves.ts), the same one the figure lab plays: ahead of the
    // usual shot, throw or spell, so one from afar is played as its own too (zone/ownMoves.ts).
    if (signature) {
      const stage = this.moveStage(actorId, targetId, ability, t, dir, landed);
      if (ownSweep && !caughtAlready) this.quakeAt.set(actorId, this.host.now());
      signature.play(stage, { figure: a.figure, hitAt, head: this.host.headOf(targetId), dir, crit, onImpact, echo: caughtAlready, ...(landed ? {} : { missed: true }), ...(lays ? { lays: lays.hexes, leaves: true, handOver: lays.handOver } : {}) });
      return;
    }
    const rock = THROWN[ability];
    if (rock) {
      // Lobbed high, tumbling, and it breaks into dust where it lands.
      const from = a.goal.clone().add(new THREE.Vector3(dir * 0.5, a.size * 0.7, 0.05));
      const hurl = () =>
        this.host.effects.spawnFx("rock", rock, flip, { from, to: hitAt, life: 0.4, size: [0.85, 1.0], spin: -dir * 9, fade: false, arc: 0.9, onEnd: () => {
          this.host.effects.spawnFx("burst", crit ? "#ffd23f" : "#c9c1aa", false, { from: hitAt, to: hitAt, life: 0.22, size: [0.7, 1.6], spin: 0.5, fade: true });
          if (landed) {
            this.host.effects.dustAt(t, crit);
            t.kick.set(dir * 0.18, 0, 0);
          }
          onImpact();
        } });
      // Swung round overhead first: it leaves the hand as the hand comes down to point.
      const wait = a.figure.cast();
      if (wait > 0) this.host.later(hurl, wait);
      else hurl();
      return;
    }

    if (spell || ARROW_ABILITIES.has(ability)) {
      const kind: FxKind = spell ? "bolt" : "arrow";
      const color = spell ?? "#e8dcc0";
      const from = a.goal.clone().add(new THREE.Vector3(dir * 0.5, a.size * 0.5, 0.05));
      const fly = () =>
        this.host.effects.spawnFx(kind, color, flip, { from, to: hitAt, life: 0.24, size: [1.0, 1.0], spin: 0, fade: false, onEnd: () => {
          this.host.effects.spawnFx("burst", crit ? "#ffd23f" : color, false, { from: hitAt, to: hitAt, life: 0.22, size: [0.7, 1.7], spin: 0.5, fade: true });
          // An arrow that lands stays in: point first, the shaft toward whoever shot it.
          if (kind === "arrow" && landed) this.stickArrow(t, dir);
          onImpact();
        } });
      // An archer draws the bow first, and the arrow leaves when the string does; a bard plays, and the spell
      // goes as the song takes hold; any other spell (or an arrow from no bow) is swung round overhead, and
      // leaves as the hand points.
      const wait = (kind === "arrow" && (a.figure.loose() || a.figure.fire())) || (spell && a.figure.play()) || a.figure.cast();
      if (wait > 0) this.host.later(fly, wait);
      else fly();
      return;
    }
    // Melee: the figure winds up, steps half way across its tile and strikes (a creature, with no such
    // animation, is sprung at the target instead); the swipe across the target, and all that follows from it,
    // waits for the blow to land.
    const heavy = SMASHES.has(ability);
    const wait = a.figure.strike(HEAVY_SWINGS.has(ability) ? "heavy" : "light");
    const land = () => {
      // A heavy blow comes down from higher, wider, and knocks the target back with dust thrown up round its feet.
      this.host.effects.spawnFx("slash", crit ? "#ffd23f" : (tint ?? "#dfe9ff"), flip, { from: hitAt, to: hitAt, life: heavy ? 0.3 : 0.26, size: heavy ? [1.7, 3] : [1.3, 2.3], spin: -dir * (heavy ? 1.6 : 0.9), fade: true });
      // An ability's blow throws a burst of its colour off the target as it lands.
      if (tint && landed) this.host.effects.spawnFx("burst", tint, flip, { from: hitAt, to: hitAt, life: 0.22, size: [0.7, 1.6], spin: 0.5, fade: true });
      if (heavy && landed) {
        t.kick.set(dir * 0.35, -0.08, 0);
        this.host.effects.dustAt(t, crit);
      }
      onImpact();
    };
    if (wait <= 0) {
      this.lunge(actorId, targetId);
      return land();
    }
    this.host.later(land, wait);
  }

  /**
   * Where a blow from `a` at `t` lands, in the world. On most figures, its middle. On one that reaches far from where it
   * stands (a Kraken's arm laid over the deck), the part struck: where you clicked it, for a blow of yours just
   * clicked; else the part of it nearest whoever strikes.
   */
  private strikePoint(actorId: string, a: BlowFigure, targetId: string, t: BlowFigure): THREE.Vector3 {
    const middle = t.goal.clone().add(new THREE.Vector3(0, t.size * 0.4, 0.05));
    const clicked = this.host.clicked();
    if (actorId === this.host.you() && clicked?.unit === targetId && this.host.now() - clicked.clock < STRIKE_CLICK_S) return clicked.at.clone();
    let near: THREE.Vector3 | null = null;
    let best = Infinity;
    const at = new THREE.Vector3();
    t.root.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !o.userData.body || !o.visible) return;
      const g = o.geometry as THREE.BufferGeometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      at.copy(g.boundingSphere!.center).applyMatrix4(o.matrixWorld);
      const d = (at.x - a.goal.x) ** 2 + (at.z - a.goal.z) ** 2;
      if (d < best) [best, near] = [d, at.clone()];
    });
    // Only when it is well nearer than its middle: a figure standing whole on its hex is struck in the middle, as ever.
    const toMiddle = (middle.x - a.goal.x) ** 2 + (middle.z - a.goal.z) ** 2;
    return near && Math.sqrt(toMiddle) - Math.sqrt(best) > STRIKE_REACHED_NEARER ? near : middle;
  }

  /** The map lent to an enemy's own animation (signatureMoves.ts) of `ability`, from one unit at another (`t`). */
  moveStage(actorId: string, targetId: string, ability: string, t: BlowFigure, dir: number, landed: boolean): MoveStage {
    return {
      wave: (opts) => this.host.effects.waves.push(groundWave(this.host.effects.fxGroup, opts)),
      lay: (lay) => this.host.effects.waves.push(lay(this.host.effects.fxGroup)),
      spawnFx: (kind, color, flipped, opts) => this.host.effects.spawnFx(kind, color, flipped, opts),
      later: (run, seconds) => this.host.later(run, seconds),
      sound: () => sounds.attack(ability, attackStyle(ability), this.host.fighter(actorId), this.host.spot(actorId)),
      lunge: () => this.lunge(actorId, targetId),
      pounce: () => this.pounce(actorId, targetId),
      shake: (by, seconds) => this.host.shake(by, seconds),
      jolt: (by = 1) => {
        if (landed) t.kick.set(dir * 0.1 * by, 0, 0);
      },
    };
  }

  /** Leave an arrow standing in `unit`, shot from the `dir` side (1: from the left). */
  private stickArrow(unit: BlowFigure, dir: number) {
    const arrows = (unit.arrows ??= []);
    if (arrows.length >= MAX_STUCK_ARROWS) this.dropArrow(arrows.shift()!);
    const size = 0.6;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture("arrow", "#e8dcc0", dir < 0), transparent: true, depthTest: false }));
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = 5;
    const h = unit.size * 0.8;
    const w = unit.size * 0.5;
    // Somewhere on the body, the point a little inside it, the shaft drooping a touch.
    // Spread over the body: each new one avoids the height of the last so they don't bunch up.
    const last = arrows.at(-1)?.off.y ?? -1;
    let y = h * (0.25 + Math.random() * 0.5);
    if (Math.abs(y - last) < h * 0.12) y = h * 0.25 + ((y - h * 0.25 + h * 0.2) % (h * 0.5));
    const off = new THREE.Vector3(-dir * (size * 0.3) + (Math.random() - 0.5) * w * 0.3, y, 0.06);
    const rot = dir * (-0.05 - Math.random() * 0.35);
    this.host.effects.fxGroup.add(sprite);
    arrows.push({ sprite, off, rot });
  }

  private dropArrow(a: StuckArrow) {
    this.host.effects.fxGroup.remove(a.sprite);
    a.sprite.material.dispose();
  }

  clearArrows(unit: BlowFigure) {
    for (const a of unit.arrows ?? []) this.dropArrow(a);
    unit.arrows = [];
  }

  /**
   * A blow struck by hand at a place rather than at a unit (a crate): the unit turns to it, winds up and strikes,
   * and `onImpact` runs as the blow lands.
   */
  strikeAt(actorId: string, at: THREE.Vector3, name: string, onImpact: () => void) {
    const a = this.host.unit(actorId);
    if (!a || a.lying) return onImpact();
    sounds.attack(name, attackStyle(name), this.host.fighter(actorId), this.host.spot(actorId));
    this.host.face(a, at.x, at.z);
    a.figure.aimAt({ across: Math.hypot(at.x - a.goal.x, at.z - a.goal.z), up: at.y - a.goal.y });
    const dir = at.clone().project(this.host.camera).x >= a.goal.clone().project(this.host.camera).x ? 1 : -1;
    const heavy = SMASHES.has(name);
    const land = () => {
      this.host.effects.spawnFx("slash", "#dfe9ff", dir < 0, { from: at, to: at, life: heavy ? 0.3 : 0.26, size: heavy ? [1.7, 3] : [1.3, 2.3], spin: -dir * (heavy ? 1.6 : 0.9), fade: true });
      onImpact();
    };
    const wait = a.figure.strike(HEAVY_SWINGS.has(name) ? "heavy" : "light");
    if (wait > 0) return this.host.later(land, wait);
    // A creature with no swing of its own springs at it.
    a.kick.copy(at).sub(a.goal).setY(0).setLength(Math.min(0.6, a.goal.distanceTo(at) * 0.4));
    a.bob = 0.2;
    land();
  }
}
