// The Rig a figure kind builds and returns: its parts, hands and poses.

import * as THREE from "three";
import { type AnchorSpec } from "../fx/anchors";
import { Anim, GetUp } from "./acts";
import { Part } from "./part";

export interface Rig {
  parts: Part[];
  /** Where effects attach on it (fx/anchors.ts); set by rigFor from the kind's entry in CREATURE_ANCHORS (the person's if none). */
  anchors?: AnchorSpec;
  animate(a: Anim): void;
  /**
   * How far down it stands from the pose its anchors are drawn for, in the figure's own units, now: a flier come down to
   * land (the anchors' core, head, spots and height follow it down). Absent: it stays where the anchors say.
   */
  dropped?: () => number;
  /** Never touches the ground (a ghost, a bat) or is all one wet thing (a slime): no mud on it. */
  clean?: boolean;
  /** A person's fists, right then left: where they hold things, and take hold of oars. */
  hands?: [THREE.Object3D, THREE.Object3D];
  /** A person's head: where a portrait looks (see Figure.head). */
  head?: THREE.Object3D;
  /** What the right hand carries on a hold of its own (an open book, a long gun): put down at the oars with the rest. */
  carried?: THREE.Object3D[];
  /** Draw and loose the bow carried, if one is (see Figure.loose). */
  loose?: () => number;
  /** Plays strikes and hits as timed animations of its own (see Act); a rig without is leant into them, as it always was. */
  acts?: boolean;
  /**
   * A beast that swipes with a forepaw (see CLAW): it plays that one blow as an animation of its own, though it is
   * leant into every other, as a rig without `acts` is.
   */
  claws?: boolean;
  /** A beast that howls (see HOWL, Figure.howl): it plays that as an animation of its own. */
  howls?: boolean;
  /** A beast on four legs that breathes something out (see BREATHE, Figure.strike "breathe"): it plays that as an animation of its own. */
  breathes?: boolean;
  /** A beast on four legs that lets what burns in it out all round (see FLARE, Figure.strike "flare"): it plays that as an animation of its own. */
  flares?: boolean;
  /** A flier that dives (see DIVE, Figure.dive): it plays that as an animation of its own. */
  dives?: boolean;
  /** A creature that plays being hit (see Anim.act "hit") as an animation of its own, and is leant into the rest. */
  hurts?: boolean;
  /** A ghost: it plays its grasp and its wail (see GRASP, WAIL) as animations of its own, and is leant into the rest. */
  spectral?: boolean;
  /** An ooze: it plays its engulf and its spit (see ENGULF, SPIT) as animations of its own, and is leant into the rest. */
  oozes?: boolean;
  /** A spider: it plays its fang strike and its silk throw (see FANG, WEB) as animations of its own, and is leant into the rest. */
  spins?: boolean;
  /** A great tentacle: it plays its slap and its grip (see TENTACLE_LASH, TENTACLE_COIL) as animations of its own. */
  tentacle?: boolean;
  /**
   * It is drawn far from the shape it stands in at rest (a great tentacle laid over a deck onto someone): its own
   * pieces throw its shadow, as they lie, in place of the one still shape at rest every other figure throws (castShape).
   */
  reshapes?: boolean;
  /**
   * It never falls as a ragdoll, but in a way of its own: lying, its own `animate` draws it, going by Anim.down (dead,
   * or only knocked flat) and Anim.fell. For what a ragdoll does not suit: a great tentacle is a chain of loose
   * segments it would throw about every way, and sinks where it is; a slime is one squat blob it would leave standing
   * as it stood in life, and melts. The number is how many seconds it takes to be down, as far as anyone watching can
   * tell (Figure.fall `onDown`): 0, at once.
   */
  ownFall?: number;
  /** How far it has gone over to holding what it holds (Anim.holding): 0 not at all, 1 reached right out to it. */
  holdReached?: () => number;
  /** A great sea beast with a beak: it plays its bite (see KRAKEN_SNAP) as an animation of its own, out to Anim.aim. */
  snaps?: boolean;
  /**
   * A creature with no acts of its own whose `animate` winds up before its blow lands: how many seconds in it does
   * (Figure.strike returns it, so what the blow does waits for it). It reaches out to its mark itself (Anim.aim): it is
   * not sprung at it. Without, its blow lands at once, as it is sprung at the target.
   */
  strikeLands?: number;
  /** Its ordinary strike, where what it carries does not cut (see LIGHT): a leaping stab, a straight thrust, or a sweep in both hands. */
  light?: "pounce" | "stab" | "heavy";
  /** It carries an instrument, and plays it (see Figure.play). */
  plays?: boolean;
  /** It carries a gun or a crossbow, and fires it (see Figure.fire); `long` is one that takes both hands. */
  fires?: boolean;
  long?: boolean;
  /** A weapon in each hand: its heavy strike is both flipped over and jabbed downward, not a sweep. */
  twin?: boolean;
  /** The stages it goes through getting up (see GetUp), posed by `animate`; without, it eases straight up from how it lay. */
  getUp?: readonly GetUp[];
}
