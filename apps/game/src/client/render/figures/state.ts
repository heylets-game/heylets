// What a figure being built reads as it goes: the measures, the chosen look, the lists of things that move, and the like. makeFigure resets all of it; the setters are for the modules that change it.

import * as THREE from "three";
import { type Appearance } from "@heylets/world";
import { Braid } from "./braids";
import { Dangling, Spinner } from "./dangle";
import { Face } from "./faces";
import { Pt } from "./geometry";
import { Googly } from "./googly";
import { Part } from "./part";
import { Slung } from "./sling";

/** Set by makeFigure for the figure being built: a fishing rod goes in its right hand (gilded, for a full Catch Book). */
export let rodInHand: boolean | "gilded" = false;
/** Sets `rodInHand` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setRodInHand(v: boolean | "gilded"): boolean | "gilded" {
  rodInHand = v;
  return v;
}

/** A small seeded generator, so a figure's patches fall the same way every time it is built. */
export let seed = 1;
/** Sets `seed` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setSeed(v: typeof seed): typeof seed {
  seed = v;
  return v;
}

/**
 * What is worn over what, as a number each piece carries (its `layer`): the legs under the hem of whatever is
 * worn on the body, a hood's mantle over the body and the tops of the arms, and headgear over the hair and the head.
 */
export const TIER = { legs: -1, body: 0, mantle: 1, headgear: 2 };
/** The layer whatever is drawn next belongs to (see TIER): set round the drawing of legs and of headgear. */
export let tier = TIER.body;
/** Sets `tier` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setTier(v: typeof tier): typeof tier {
  tier = v;
  return v;
}

/** Set by makeFigure for the figure being built: whether it is low-poly, and the look its hero chose (if any). */
export let lowPoly = false;
/** Sets `lowPoly` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setLowPoly(v: typeof lowPoly): typeof lowPoly {
  lowPoly = v;
  return v;
}

export let chosen: Appearance | null = null;
/** Sets `chosen` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setChosen(v: Appearance | null): Appearance | null {
  chosen = v;
  return v;
}

/** The body's proportions for the figure being built, from its chosen appearance: 1 is the usual for each. */
export interface Measures {
  legs: number;
  girth: number;
  shoulders: number;
  /** How wide the hips are, so how far apart the legs stand. */
  hips: number;
  head: number;
  /** How thick the legs are, over the build (see LEGS). */
  legGirth: number;
  /** How long the arms are, and how thick over the build (see ARMS). */
  armLen: number;
  armGirth: number;
  /** The side (-1 right, 1 left) whose shin is a peg, and whose hand is a hook, or 0 for none. */
  peg: number;
  hook: number;
  /** How much fuller the chest is: 1 for a female body, 0 for a male one (see chestRings). */
  bust: number;
}
export const USUAL: Measures = { legs: 1, girth: 1, shoulders: 1, hips: 1, head: 1, legGirth: 1, armLen: 1, armGirth: 1, peg: 0, hook: 0, bust: 0 };
export let m: Measures = USUAL;
/** Sets `m` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setM(v: Measures): Measures {
  m = v;
  return v;
}

/** How thick the dark outline is, in model units, for the figure being built. */
export let edge = 0.12;
/** Sets `edge` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setEdge(v: typeof edge): typeof edge {
  edge = v;
  return v;
}

/** Set by makeFigure for the figure being built: what turns freely in its hands. */
export let spinners: Spinner[] = [];
/** Sets `spinners` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setSpinners(v: Spinner[]): Spinner[] {
  spinners = v;
  return v;
}

/** Set by makeFigure for the figure being built: each set of shapes in its hands that flash in turn (see Kit.flicker). */
export let flickers: THREE.Object3D[][] = [];
/** Sets `flickers` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setFlickers(v: THREE.Object3D[][]): THREE.Object3D[][] {
  flickers = v;
  return v;
}

/** Set by makeFigure for the figure being built: what hangs loose in its hands. */
export let dangles: Dangling[] = [];
/** Sets `dangles` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setDangles(v: Dangling[]): Dangling[] {
  dangles = v;
  return v;
}

/** Set by biped for the figure being built: the parts of the body a weight swinging from a hand bumps against. */
export let bodyParts: Part[] = [];
/** Sets `bodyParts` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setBodyParts(v: Part[]): Part[] {
  bodyParts = v;
  return v;
}

/** Things made for a figure that are not its body's (a song's notes): thrown away with it. Set by makeFigure. */
export let spare: { dispose(): void }[] = [];
/** Sets `spare` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setSpare(v: { dispose(): void }[]): { dispose(): void }[] {
  spare = v;
  return v;
}

/** Set by makeFigure for the figure being built: parts hung on others outside the rig (braids), and the braids to swing. */
export let extraParts: Part[] = [];
/** Sets `extraParts` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setExtraParts(v: Part[]): Part[] {
  extraParts = v;
  return v;
}

export let braids: Braid[] = [];
/** Sets `braids` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setBraids(v: Braid[]): Braid[] {
  braids = v;
  return v;
}

/**
 * How many times longer than CAST a spell takes the figure being built (set by makeFigure, and by a rig carrying
 * an open book): the hand waved over the pages is slow and deliberate, so a book's cast is played slower, the
 * spell leaving as much later.
 */
export let castPace = 1;
/** Sets `castPace` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setCastPace(v: typeof castPace): typeof castPace {
  castPace = v;
  return v;
}

/** Set by makeFigure for the figure being built: a townsperson's or an enemy's own face, or null (a hero has `chosen`; beasts neither). */
export let face: Face | null = null;
/** Sets `face` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setFace(v: Face | null): Face | null {
  face = v;
  return v;
}

/** Set by makeFigure for the figure being built: its kind (a hero's class), for the rules that go by it. */
export let figureKind = "";
/** Sets `figureKind` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setFigureKind(v: typeof figureKind): typeof figureKind {
  figureKind = v;
  return v;
}

/** Set by makeFigure for the figure being built: a long coat's two skirts, each folded at the knee, and the leg each swings with. */
export let skirts: { joint: THREE.Object3D; thigh: THREE.Object3D; fold: THREE.Object3D; shin: THREE.Object3D }[] = [];
/** Sets `skirts` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setSkirts(v: { joint: THREE.Object3D; thigh: THREE.Object3D; fold: THREE.Object3D; shin: THREE.Object3D }[]): { joint: THREE.Object3D; thigh: THREE.Object3D; fold: THREE.Object3D; shin: THREE.Object3D }[] {
  skirts = v;
  return v;
}

/** Set by makeFigure for the figure being built: eyes that light only while a spell is cast (see Look.glowOnCast). */
export let castEyes: THREE.Object3D[] = [];
/** Sets `castEyes` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setCastEyes(v: THREE.Object3D[]): THREE.Object3D[] {
  castEyes = v;
  return v;
}

/**
 * Set by makeFigure for the figure being built: a townsperson, whose face can talk and blink. Its mouth is a part of
 * its own (`mouths`), opened and shut as it speaks, and each eye has a lid (`lids`), shown for the blink of an eye.
 */
export let talkFace = false;
/** Sets `talkFace` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setTalkFace(v: typeof talkFace): typeof talkFace {
  talkFace = v;
  return v;
}

export let mouths: THREE.Object3D[] = [];
/** Sets `mouths` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setMouths(v: THREE.Object3D[]): THREE.Object3D[] {
  mouths = v;
  return v;
}

export let lids: THREE.Object3D[] = [];
/** Sets `lids` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setLids(v: THREE.Object3D[]): THREE.Object3D[] {
  lids = v;
  return v;
}

/** Set by makeFigure for the figure being built: the loose pupil of each googly eye (see rollGooglies). */
export let googlies: Googly[] = [];
/** Sets `googlies` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setGooglies(v: Googly[]): Googly[] {
  googlies = v;
  return v;
}

/** The front of a long (wizard's) beard on the figure being built, if it has one: where an amulet goes. */
export let beardFront: { part: Part; at: Pt } | null = null;
/** Sets `beardFront` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setBeardFront(v: { part: Part; at: Pt } | null): { part: Part; at: Pt } | null {
  beardFront = v;
  return v;
}

/**
 * Cloud that drifts, set by makeFigure for the figure being built: puffs round Cloudstep Boots' soles and under a
 * hero floating on them, each wandering a little round where it was put, out of step with the rest (see drift).
 */
export let puffs: { joint: THREE.Object3D; at: THREE.Vector3; phase: number }[] = [];
/** Sets `puffs` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setPuffs(v: { joint: THREE.Object3D; at: THREE.Vector3; phase: number }[]): { joint: THREE.Object3D; at: THREE.Vector3; phase: number }[] {
  puffs = v;
  return v;
}

export let slung: Slung | null = null;
/** Sets `slung` (an importing module cannot assign to it); returns the value so it can sit in an expression. */
export function setSlung(v: Slung | null): Slung | null {
  slung = v;
  return v;
}
