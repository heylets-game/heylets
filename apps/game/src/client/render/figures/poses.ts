// Flinch, guard, taunt and the emotes, the working poses, and the tables that say how long each act lasts and when it lands.

import * as THREE from "three";
import { type Emote } from "@heylets/world";
import { Act, BREATHE, CAST, CHANNEL, CLAW, DIVE, ENGULF, FANG, FLARE, FLURRY, GRASP, HOWL, HURL, KRAKEN_SNAP, Keys, POUNCE, POUND, RAKE, ROAR, SEAT_DROP, SLAM, SLICES, SPIT, SPOOK, SWEEP, SWING, TENTACLE_COIL, TENTACLE_LASH, THRUST, TWIN, WAIL, WEB } from "./acts";
import { FIRE, PLAY } from "./effects";

/** How far up a hold's own +y what is held in it reaches: the top of everything drawn there, in the hold's frame. */
export function reachUp(hold: THREE.Object3D): number {
  hold.updateWorldMatrix(true, true);
  const back = new THREE.Matrix4().copy(hold.matrixWorld).invert();
  const all = new THREE.Box3();
  const one = new THREE.Box3();
  const into = new THREE.Matrix4();
  hold.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.geometry?.attributes.position) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    all.union(one.copy(mesh.geometry.boundingBox!).applyMatrix4(into.multiplyMatrices(back, mesh.matrixWorld)));
  });
  return all.isEmpty() ? 0 : all.max.y;
}
/** A blow taken: the body thrown back off its feet a little, head snapped back, arms flung wide, then gathered again. */
export const FLINCH = {
  over: 0.42,
  lean: [[0, 0], [0.06, -0.42], [0.2, 0.1], [0.42, 0]] as Keys,
  head: [[0, 0], [0.05, -0.5], [0.2, 0.12], [0.42, 0]] as Keys,
  back: [[0, 0], [0.07, -1.0], [0.24, -0.25], [0.42, 0]] as Keys,
  fling: [[0, 0], [0.06, 1], [0.2, 0.35], [0.42, 0]] as Keys,
  sway: [[0, 0], [0.07, 0.16], [0.42, 0]] as Keys,
  crouch: [[0, 0], [0.09, 0.3], [0.42, 0]] as Keys,
};
/**
 * Braced behind a guard: knees bent, weight forward, a shield (or, with none, what is in hand and the other
 * forearm) brought up before the body, held a moment and let down. `hold` is when the guard is up.
 */
export const GUARD = { hold: 0.22, over: 1.2, up: [[0, 0], [0.22, 1], [0.85, 1], [1.2, 0]] as Keys };
/**
 * A challenge bellowed (Taunt): no weapon in it. The figure draws itself up and back for breath, then throws its
 * chest forward and its arms out wide, head up, and roars at `roar`, holding it with a shake of the fists before
 * it lets go. `lean` is forward (below 0 back), `spread` how far the arms are flung, `head` its tip (below 0 up).
 */
export const TAUNT = {
  roar: 0.3,
  over: 1.2,
  lean: [[0, 0], [0.22, -0.26], [0.32, 0.28], [0.85, 0.22], [1.2, 0]] as Keys,
  spread: [[0, 0], [0.22, 0.25], [0.32, 1], [0.85, 1], [1.2, 0]] as Keys,
  head: [[0, 0], [0.22, -0.12], [0.32, -0.35], [0.85, -0.3], [1.2, 0]] as Keys,
  crouch: [[0, 0], [0.32, 0.22], [0.85, 0.2], [1.2, 0]] as Keys,
};
/**
 * Emotes (see EMOTES), only for show: nothing in hand is put down. A wave is the free hand (the left) raised beside
 * the head and rocked from side to side. A cheer is both fists thrown up, with four or five hops. A bow is the right hand
 * brought to the chest, the left swept back, and a bend at the waist. A dance is a jig: a hop from foot to foot,
 * the knees lifted in turn and the arms pumping, on a `beat` per second; it stops early if the dancer walks off.
 * `up` (and `down` for the bow) is how far into the pose it is, 0 to 1.
 */
export const WAVE = { over: 1.9, up: [[0, 0], [0.3, 1], [1.55, 1], [1.9, 0]] as Keys };
export const CHEER = { over: 3.4, up: [[0, 0], [0.2, 1], [3.1, 1], [3.4, 0]] as Keys };
export const BOW = { over: 1.8, down: [[0, 0], [0.45, 1], [1.15, 1], [1.8, 0]] as Keys };
export const DANCE = { over: 5, beat: 2.4, up: [[0, 0], [0.25, 1], [4.7, 1], [5, 0]] as Keys };
/**
 * A breakdance: a backspin. Down onto the back (`down`), the knees tucked up to the chest and hugged there, spun
 * flat on the floor about the middle of the body `turns` times from `spin[0]` to `spin[1]` seconds (whole turns, so
 * it ends facing the way it went down). Out of the spin it rolls onto its left side (`side`) and holds a last pose:
 * propped on the left elbow with the head resting on that fist, the right arm thrown up to the sky; then up again.
 */
export const BREAK = {
  over: 8,
  spin: [0.65, 4.35],
  turns: 6,
  down: [[0, 0], [0.55, 1], [7.4, 1], [8, 0]] as Keys,
  tuck: [[0, 0], [0.4, 0.4], [0.7, 1], [4.3, 1], [4.9, 0]] as Keys,
  side: [[0, 0], [4.35, 0], [5, 1], [7.3, 1], [8, 0]] as Keys,
};
/**
 * The running man: running on the spot. Each leg in turn has its knee driven up high, steps down well out in front,
 * and is then dragged back along the floor to behind the body while the other knee comes up; the legs are half a
 * step apart. `thigh` and `shin` are one leg's swing (forward is below 0) and knee bend, keyed to how far through its
 * own step it is, 0 to 1; `push` is how far the arms are driven down, keyed the same way. `beat` is whole steps
 * (both legs) a second.
 */
export const RUNNING = {
  over: 5,
  beat: 0.95,
  up: [[0, 0], [0.3, 1], [4.7, 1], [5, 0]] as Keys,
  thigh: [[0, 0.75], [0.22, -1.65], [0.36, -0.8], [1, 0.75]] as Keys,
  shin: [[0, 0.35], [0.1, 1.5], [0.22, 2.1], [0.36, 0.05], [0.7, 0.1], [1, 0.35]] as Keys,
  push: [[0, 0], [0.2, 1], [0.36, 0.15], [0.5, 0]] as Keys,
};
/**
 * The breakdance's last pose, in the torso's frame: how far the head end is raised off the floor (radians), how much
 * higher the hips lie on the side than on the back, where the left fist is (under the cheek), which way its elbow
 * points (to the floor, a little forward), and where the right arm reaches to (straight up) from its shoulder.
 */
export const BREAK_LIFT = 0.45;
export const BREAK_HIP = 0.6;
export const BREAK_FIST = new THREE.Vector3(2.2, 7.2, 1.6);
export const BREAK_ELBOW = new THREE.Vector3(1, -0.6, 0.5);
export const BREAK_SKY = new THREE.Vector3(-8, 1.5, 0.5);
/** The point of the body a backspin turns about, in the figure's own frame (about the hips): where it lies when on its back. */
export const SPIN_AT = new THREE.Vector3(0, 6, 0);
export const spinning = { at: new THREE.Vector3(), q: new THREE.Quaternion(), up: new THREE.Vector3(0, 1, 0), roll: new THREE.Quaternion() };
/**
 * The dab: snapped into it and held a moment. The right arm flung straight up and out to the side, the left bent
 * across below the chin with its elbow raised, and the head turned down toward the crook of it. `up` is how far into it.
 */
export const DAB = { over: 1.6, up: [[0, 0], [0.16, 1], [1.3, 1], [1.6, 0]] as Keys };
/**
 * The floss: on each beat both straight arms go to one side, one swung across the body and the other out to its own
 * side, and the hips thrust the other way over planted feet; then they change over to the other side. The arms cross
 * in front of the body for one swing (each arm once), then behind it for the next, and so on. `beat` is whole
 * swings (there and back) a second. An arm's way from out at its side (`side`) to across the front (`across`) comes
 * forward (`front`) before it reaches the body, so it never passes through it. All in the torso's frame.
 */
export const FLOSS = { over: 4.5, beat: 1.3, side: 8.5, across: 2.6, front: 4.4, hips: 1.5, up: [[0, 0], [0.25, 1], [4.2, 1], [4.5, 0]] as Keys };
/**
 * Sat on the floor (the sit emote; see FigurePose.floor): the hips just off it, both legs straight out in front and
 * spread wide, toes up, the body leaning a little forward with a hand on each thigh. How high off the floor the hips
 * are, how far each leg is spread from straight ahead (radians), the lean, and where the left hand rests, in the
 * torso's frame (the right is its mirror).
 */
export const FLOOR = { hips: 1.1, spread: 0.8, lean: 0.15 };
export const FLOOR_HAND = new THREE.Vector3(3.2, 1.1, 1.7);
export const EMOTE_OVER: Record<Emote, number> = { wave: WAVE.over, cheer: CHEER.over, bow: BOW.over, dab: DAB.over, floss: FLOSS.over, dance: DANCE.over, runningman: RUNNING.over, breakdance: BREAK.over, sit: 0 };
/**
 * A jump from one tile to another. The figure only makes the shapes of it; whoever jumps it carries it through
 * the air (see WorldRenderer.leapUnit). A crouch with the arms drawn back (`coil`), and at `spring` the legs
 * straighten and the feet leave the ground, the body tipping forward all the while (`lean`, and `wind` for the arms). Off it, the arms are thrown forward and up (`arms`, -1 back to 1 up),
 * the body is laid forward into the leap and comes upright (`pitch`), one knee is driven ahead of the other
 * (`split`), both are drawn up at the top (`tuck`) and the feet are put out ahead to land on (`reach`): all keyed
 * to how far through the air it is, 0 to 1, however long that takes. Then it comes down into a deep crouch, arms
 * out for balance (`sink`, in seconds from landing), and stands, `land` seconds after touching down.
 */
export const JUMP = {
  spring: 0.16,
  land: 0.36,
  coil: [[0, 0], [0.11, 1], [0.16, 0]] as Keys,
  wind: [[0, 0], [0.1, -1], [0.16, 0.3]] as Keys,
  lean: [[0, 0], [0.16, 0.5]] as Keys,
  arms: [[0, 0.3], [0.3, 1], [0.65, 0.8], [1, 0.3]] as Keys,
  pitch: [[0, 0.5], [0.35, 0.12], [0.7, -0.12], [1, 0.2]] as Keys,
  split: [[0, 0], [0.22, 1], [0.6, 0.35], [1, 0]] as Keys,
  tuck: [[0, 0], [0.5, 1], [0.82, 0.5], [1, 0.12]] as Keys,
  reach: [[0.45, 0], [0.88, 1], [1, 0.6]] as Keys,
  sink: [[0, 0], [0.07, 1], [0.16, 0.85], [0.36, 0]] as Keys,
};
/** Where a bell rung in the hand sounds from, in the hand's frame: its mouth, hanging below the fist. */
export const BELL_MOUTH = new THREE.Vector3(0, -2.2, 0);
/** Up along a flute played like a recorder, toward the mouth from its foot (down and out ahead of the chest). */
export const RECORDER_UP = new THREE.Vector3(0, 0.74, -0.67).normalize();
/** How long a flute is, played like a recorder, from its foot to the lips. */
export const RECORDER_LENGTH = 6.4;
/**
 * Work at a trade, not a fight: a smith's blow on the anvil (`hammer`), and a stir of a cauldron (`stir`). Neither
 * steps in. The hammer is raised high on the near side of the head, brought straight down to the anvil before the
 * figure as the body drops behind it (`hit`), bounces off it, and is lifted a little for the next. `up` is how high
 * the hammer is, 0 (on the anvil) to 1 (raised). A stir goes twice round the pot before the figure, in `over`
 * seconds (a long while, so a keeper asked to stir again and again does not straighten up between), the paddle
 * pointing down into it in both hands.
 */
export const HAMMER = { hit: 0.4, over: 0.86, up: [[0, 0.25], [0.3, 1], [0.4, 0], [0.48, 0.18], [0.86, 0.25]] as Keys };
export const STIR = { over: 30, turns: 25 };
/**
 * Bent over a chart with a magnifying glass (`peer`): the glass held out over the page in the right hand and drawn
 * slowly about it, `sweeps` loops in `over` seconds, the left hand on the edge of the counter, the head bent to follow
 * it.
 */
export const PEER = { over: 30, sweeps: 6 };
/** How long each kind of action lasts. */
export const ACT_OVER: Record<Act["kind"], number> = { strike: SWING.over, stab: THRUST.over, slices: SLICES.over, slam: SLAM.over, drop: SEAT_DROP.over, pound: POUND.over, channel: CHANNEL.over, spook: SPOOK.over, claw: CLAW.over, flurry: FLURRY.over, howl: HOWL.over, breathe: BREATHE.over, flare: FLARE.over, rake: RAKE.over, roar: ROAR.over, grasp: GRASP.over, wail: WAIL.over, hurl: HURL.over, engulf: ENGULF.over, spit: SPIT.over, fang: FANG.over, web: WEB.over, lash: TENTACLE_LASH.over, coil: TENTACLE_COIL.over, snap: KRAKEN_SNAP.over, dive: DIVE.into + DIVE.flare + DIVE.settle, pounce: POUNCE.over, heavy: SWEEP.over, twin: TWIN.over, cast: CAST.over, play: PLAY.over, fire: FIRE.ends, guard: GUARD.over, taunt: TAUNT.over, hit: FLINCH.over, hammer: HAMMER.over, stir: STIR.over, peer: PEER.over, jump: JUMP.spring + JUMP.land, ...EMOTE_OVER };
/** When each kind of blow lands. */
export const ACT_HIT = { strike: SWING.hit, stab: THRUST.hit, slices: SLICES.hit, slam: SLAM.hit, pounce: POUNCE.hit, heavy: SWEEP.hit, twin: TWIN.hit };
/**
 * Seconds from a person's `strike(how)` to its blow landing, for one of the swings a person makes with a weapon ("light"
 * by the usual sword swing): to start it so that it lands at a given time (WorldRenderer.leapAt).
 */
export const swingLands = (how: "light" | "stab" | "heavy" | "slices" | "slam") => (how === "light" ? SWING.hit : ACT_HIT[how]);
/**
 * The weapons whose ordinary blow is not a cut, by weapon or by the icon in the hand: a dagger's is a leap and a
 * stab downward (see POUNCE), a rapier's a straight thrust at arm's length (see THRUST). An archer strikes with
 * the knife kept for it (see heldGear), as with a dagger; and bare hands jab straight out, a punch. A long staff is
 * swept round in both hands (see SWEEP), and a pike thrust.
 */
export const LIGHT: Record<string, "pounce" | "stab" | "heavy"> = { staff: "heavy", driftwood_staff: "heavy", coral_staff: "heavy", undertow_staff: "heavy", boarding_pike: "stab", gutting_knives: "pounce", dirk: "pounce", ritual_dagger: "stab", rapier: "stab", shortbow: "pounce", crossbow: "pounce", pistol: "pounce", blunderbuss: "pounce", harpoon_gun: "pounce", bow: "pounce", none: "stab" };
/** The blows a knife kept out of sight is drawn for (see biped's sidearm). */
export const DRAWN = new Set<Act["kind"]>(["strike", "stab", "pounce", "heavy", "twin", "slices", "slam"]);
/** Things cast with by being held up, not swung: lifted high beside the head, then presented to the mark in both hands, upright all the while. */
export const FOCUS = new Set(["orb", "astrolabe", "bilge-chalice"]);
