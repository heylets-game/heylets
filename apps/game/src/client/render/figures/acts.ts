// The timings and key frames of every act a figure can perform (blows, casts, roars, get-ups, dives, breath and the like).

import { type Emote } from "@heylets/world";

/** What a rig is posed by each frame. */
export interface Anim {
  /** Seconds on the render clock. */
  t: number;
  /** The walk cycle: -1 to 1 as the legs pass each other, 0 standing still. */
  swing: number;
  /** Walking backward: a many-legged gait runs the other way (crawlerKit walk). */
  backing?: boolean;
  /** A slow -1 to 1, for breathing and hovering. */
  breath: number;
  /** 1 at the start of an attack, easing to 0. */
  strike: number;
  /** Down, or asleep. */
  lying: boolean;
  /** A strike or a hit under way, for a rig that plays them (see Rig.acts); null otherwise. */
  act: Act | null;
  /** How many of the figure's own units make one of the world's, as it is drawn now: for a step measured in tiles. */
  scale: number;
  /** On a seat, 0 (standing) to 1: the hips stay where they are, the thighs go forward and the shins hang from the knee. */
  sitting: number;
  /** Sat on the floor, 0 (standing) to 1 (see FLOOR). */
  floor: number;
  /** At the oars of a rowboat (seated): where the stroke is, 0 (reached forward) to 1 (pulled back). -1: not rowing. */
  oars: number;
  /** A stage of getting up off the ground, for a rig that has them (see Rig.getUp); null otherwise. */
  getUp: GetUp | null;
  /** In open water: a creature of the sea swims low in it and rides the swell; out of it (come aboard), it stands. */
  afloat: boolean;
  /** Both hands on something before them (a harpoon gun's handle): standing, arms forward, what was in hand put away. */
  grip: boolean;
  /**
   * Holding someone it has hold of (a Kraken's arm wound round a hero): where they are from it, in the world's units,
   * across the ground and up, to keep reached out to until let go. Null: holding nobody.
   */
  holding: Holding | null;
  /**
   * Whoever it is striking at (Figure.aimAt), where the blow is to land from it, in the world's units, across the
   * ground and up: for a move that reaches out to them (a Kraken's Crushing Beak, KRAKEN_SNAP). Null: nobody said.
   */
  aim: { across: number; up: number } | null;
  /** Out of it for good (dead: drawn dimmed, Figure.setDim), not only lying down for now. */
  down: boolean;
  /** Seconds since it was last felled (Figure.fall), for a rig that falls in its own way (Rig.ownFall); Infinity for one never seen to fall: it lies as it ends up. */
  fell: number;
}
/**
 * What a figure holds, or hauls itself up to (Anim.holding), from where it stands, in the world's units: `across` the
 * ground the way it faces and `up`; and, for one that holds it from somewhere else than where it stands (a Kraken's
 * arm on her mast, run from its body hauled up on her rail), where that is: `across`, to its right `side`, and `up`.
 */
export interface Holding {
  across: number;
  up: number;
  from?: { across: number; side: number; up: number };
}
/**
 * The stages of getting up off the ground, each a pose held on the way: rolled onto the front, up on hands and
 * knees, and up on one knee (anyone on two legs); rolled onto the belly, the legs tucked under (a beast).
 */
export type GetUp = "front" | "crawl" | "kneel" | "belly";
/** How a two-legged figure gets up, and a four-legged one. */
export const BIPED_GET_UP: readonly GetUp[] = ["front", "crawl", "kneel"];
export const BEAST_GET_UP: readonly GetUp[] = ["belly"];
/** Seconds to come into each stage of getting up, and from the last of them up onto the feet. */
export const GET_UP_TIME: Record<GetUp | "stand", number> = { front: 0.45, crawl: 0.4, kneel: 0.4, belly: 0.5, stand: 0.45 };
/**
 * How much of the way round to the front each stage has turned (it gets up the way its head lay, and turns to face
 * forward as it rises), and how much of the way from where it lay to where it stands it has come.
 */
export const GET_UP_TURNED: Record<GetUp, number> = { front: 0, crawl: 0, kneel: 0.5, belly: 0 };
/** Where the hips are along the ground, from where it stands, as it gets up on two legs: a little back. */
export const GET_UP_HIPS = -1;
/**
 * A blow being struck or taken, `t` seconds into it: an ordinary strike (a cut, or with a stabbing weapon a
 * thrust), a heavy one (a sweep, or with a blade in each hand both jabbed downward), a spell or a throw being cast, an instrument being played, a gun or a crossbow being fired, or the flinch of being hit.
 * `n` counts the figure's actions, so two flinches in a row need not be the same.
 */
export interface Act {
  kind: "strike" | "stab" | "pounce" | "heavy" | "twin" | "slices" | "slam" | "drop" | "pound" | "channel" | "spook" | "claw" | "flurry" | "howl" | "breathe" | "flare" | "rake" | "roar" | "grasp" | "wail" | "hurl" | "engulf" | "spit" | "fang" | "web" | "lash" | "coil" | "snap" | "dive" | "cast" | "play" | "fire" | "guard" | "taunt" | "hit" | "hammer" | "stir" | "peer" | "jump" | Emote;
  t: number;
  n: number;
  /** A jump's seconds off the ground (see JUMP), or how long a dive is held (see DIVE). */
  air?: number;
}
export type Keys = readonly (readonly [number, number])[];
/** A value along keyframes [seconds, value], eased from each to the next; held before the first and after the last. */
export function along(keys: Keys, t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t > keys[i][0]) continue;
    const k = (t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]);
    return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * k * k * (3 - 2 * k);
  }
  return keys[keys.length - 1][1];
}
/**
 * A strike, key by key. `hit` is when the blow lands and `over` when the figure is back as it was. The weapon arm:
 * `arm` is the upper arm's turn (0 hangs, -π/2 points ahead, -π straight up), `bend` the elbow's, `out` how far
 * the arm is lifted from the side, and `blade` which way what the hand holds points (0 upright, π/2 flat ahead,
 * below 0 laid back over the shoulder). The body: `lean` forward, `twist` (above 0 brings the weapon shoulder
 * through), both mostly at the waist, `rise` up onto the toes, `crouch` into the knees (the hips come down with
 * them, the feet stay on the ground), and `off` the free arm's counter-swing.
 */
interface Blow {
  hit: number;
  over: number;
  arm: Keys;
  bend: Keys;
  out: Keys;
  blade: Keys;
  lean: Keys;
  twist: Keys;
  rise: Keys;
  crouch: Keys;
  off: Keys;
  /** How far into its step toward the mark the figure is, 0 (where it stood) to 1 (a full STRIDE on). */
  step: Keys;
}
/** How far a figure steps in to strike, in the world's units: half way across a tile, to its edge. */
export const STRIDE = 0.8;
/** An ordinary strike: the weapon drawn back over the shoulder, cut down and across, and brought back to guard. */
export const SWING: Blow = {
  hit: 0.17,
  over: 0.52,
  arm: [[0, -0.4], [0.11, -2.0], [0.17, -1.0], [0.27, -0.5], [0.52, -0.3]],
  bend: [[0, -1.2], [0.11, -1.5], [0.17, -0.2], [0.27, -0.3], [0.52, -1.2]],
  out: [[0, 0.1], [0.11, 0.4], [0.17, 0.05], [0.52, 0.1]],
  blade: [[0, 0.3], [0.11, -0.9], [0.17, 1.5], [0.27, 1.75], [0.4, 1.1], [0.52, 0.3]],
  lean: [[0, 0], [0.11, -0.1], [0.17, 0.3], [0.3, 0.22], [0.52, 0]],
  twist: [[0, 0], [0.11, -0.35], [0.17, 0.45], [0.3, 0.3], [0.52, 0]],
  rise: [[0, 0], [0.11, 0.15], [0.17, 0], [0.52, 0]],
  crouch: [[0, 0], [0.17, 0.3], [0.3, 0.24], [0.52, 0]],
  off: [[0, 0], [0.11, -0.45], [0.17, 0.4], [0.52, 0]],
  step: [[0, 0], [0.1, 0.3], [0.17, 1], [0.32, 1], [0.52, 0]],
};
/**
 * Two side slashes in one breath, quick and flat: the arm lifted level and wound out to the figure's right, the
 * shoulders turned with it, swept across the front at chest height and on past the left, where the follow-through
 * is the wind-up of a backhand that sweeps it straight back across and out to the right; then back to guard. The
 * first cut lands at `hit` and the second at `second`. A Bandit's Cheap Shot (signatureMoves.ts).
 */
export const SLICES: Blow & { second: number } = {
  hit: 0.15,
  second: 0.3,
  over: 0.62,
  arm: [[0, -0.4], [0.08, -1.3], [0.15, -1.4], [0.22, -1.3], [0.3, -1.4], [0.39, -1.3], [0.62, -0.3]],
  bend: [[0, -1.2], [0.08, -0.9], [0.15, -0.15], [0.22, -1.1], [0.3, -0.15], [0.39, -0.3], [0.62, -1.2]],
  out: [[0, 0.1], [0.08, 1.3], [0.15, 0.2], [0.22, -0.9], [0.3, -0.2], [0.39, 1.2], [0.62, 0.1]],
  blade: [[0, 0.3], [0.08, 1.45], [0.15, 1.2], [0.22, 1.4], [0.3, 1.2], [0.39, 1.25], [0.62, 0.3]],
  lean: [[0, 0], [0.08, -0.05], [0.15, 0.12], [0.3, 0.14], [0.42, 0.1], [0.62, 0]],
  twist: [[0, 0], [0.08, -0.6], [0.15, 0.3], [0.22, 0.75], [0.3, -0.1], [0.39, -0.6], [0.62, 0]],
  rise: [[0, 0], [0.62, 0]],
  crouch: [[0, 0], [0.15, 0.12], [0.3, 0.14], [0.42, 0.1], [0.62, 0]],
  off: [[0, 0], [0.08, -0.3], [0.15, 0.3], [0.22, 0.3], [0.3, -0.3], [0.62, 0]],
  step: [[0, 0], [0.08, 0.3], [0.15, 1], [0.42, 1], [0.62, 0]],
};
/** Seconds from the first of the two side slashes landing to the second. */
export const SLICES_APART = SLICES.second - SLICES.hit;
/**
 * An overhead slam: the weapon heaved right up over the head and laid back behind it, the free arm thrown up with it
 * and the body rising onto its toes and leaning back; then brought straight down on the mark with the whole weight
 * behind it, the body driven forward and deep into the knees as it lands, held there a moment, and gathered back up.
 * An Ogre's Club Smash (signatureMoves.ts).
 */
export const SLAM: Blow = {
  hit: 0.42,
  over: 1.0,
  arm: [[0, -0.4], [0.3, -3.0], [0.34, -3.05], [0.42, -1.0], [0.6, -0.9], [1.0, -0.3]],
  bend: [[0, -1.2], [0.3, -0.5], [0.34, -0.45], [0.42, -0.1], [0.6, -0.2], [1.0, -1.2]],
  out: [[0, 0.1], [0.3, 0.25], [0.42, 0.05], [1.0, 0.1]],
  blade: [[0, 0.3], [0.3, -1.3], [0.34, -1.4], [0.42, 2.1], [0.6, 2.0], [1.0, 0.3]],
  lean: [[0, 0], [0.3, -0.25], [0.34, -0.28], [0.42, 0.5], [0.62, 0.45], [1.0, 0]],
  twist: [[0, 0], [0.3, -0.15], [0.42, 0.1], [1.0, 0]],
  rise: [[0, 0], [0.3, 0.25], [0.36, 0.22], [0.42, 0], [1.0, 0]],
  crouch: [[0, 0], [0.3, 0], [0.42, 0.55], [0.62, 0.45], [1.0, 0]],
  off: [[0, 0], [0.3, -2.6], [0.34, -2.65], [0.42, -1.0], [0.62, -0.9], [1.0, 0]],
  step: [[0, 0], [0.3, 0.3], [0.42, 1], [0.65, 1], [1.0, 0]],
};
/**
 * A seat drop: a deep crouch with the arms swung back, a spring straight up off both feet with the arms thrown high,
 * the legs swinging out ahead in the air, and down flat on its backside at `hit` (FLOOR's seat, legs out in front),
 * the body rocking back and the legs bouncing up off the ground with the weight of it, the arms flung out wide.
 * It sits there a moment, then heaves itself back up. `up` is how high off the ground it is, in the figure's own
 * units; `seat` how far into the sit, 0 to 1; `coil` the crouch; `arms` -1 swung back to 1 thrown up; `jolt` the
 * shock of landing, dying away; `rise` the crouch it gets back up through. An Ogre's Slam (signatureMoves.ts).
 */
/**
 * A ground-pound with both fists (a Guardian's Earthquake): both arms heaved up overhead together, the body drawn up
 * tall, and then a deep crouch, bent right forward, both fists driven down into the ground before its feet (at `hit`),
 * held there a moment as the ground takes it, jolted, and up again. Keys by seconds in: `lift` the arms overhead,
 * `rise` up on its toes with them, `down` them driven to the ground, `crouch` the knees, `lean` forward, `jolt` the shock of it.
 */
export const POUND = {
  hit: 0.5,
  over: 1.25,
  lift: [[0, 0], [0.3, 1], [0.38, 1.05], [0.5, 0], [1.25, 0]] as Keys,
  down: [[0, 0], [0.38, 0], [0.5, 1], [0.85, 1], [1.2, 0]] as Keys,
  rise: [[0, 0], [0.3, 1], [0.38, 1], [0.46, 0]] as Keys,
  crouch: [[0, 0], [0.38, 0], [0.5, 0.85], [0.85, 0.75], [1.2, 0]] as Keys,
  lean: [[0, 0], [0.3, -0.25], [0.38, -0.25], [0.5, 0.75], [0.85, 0.65], [1.2, 0]] as Keys,
  jolt: [[0, 0], [0.5, 0], [0.56, 1], [0.72, 0.2], [0.9, 0]] as Keys,
};
/**
 * Channelling (a Guardian's Slowing Field): the arms opened out wide to either side and a little up, hands open, the
 * chest thrown out and the head lifted, held there as something is drawn through it, trembling with it; let go at
 * `hit` with a jolt, held a moment more, and back. Keys by seconds in: `open` the arms out, `lift` the chest and head,
 * `shiver` the tremble while it is held, `jolt` the letting go.
 */
export const CHANNEL = {
  hit: 1.05,
  over: 1.9,
  open: [[0, 0], [0.35, 1], [1.05, 1.05], [1.15, 1.15], [1.5, 1], [1.9, 0]] as Keys,
  lift: [[0, 0], [0.35, 0.7], [1.0, 0.85], [1.12, 1.1], [1.5, 0.8], [1.9, 0]] as Keys,
  shiver: [[0, 0], [0.3, 0], [0.5, 0.6], [1.0, 1], [1.08, 0], [1.9, 0]] as Keys,
  jolt: [[0, 0], [1.05, 0], [1.11, 1], [1.3, 0.2], [1.5, 0]] as Keys,
};
/**
 * Spooking (a Skeleton's Memento Mori): the head tipped slowly over to one side and held there, and the whole body
 * twitching in sharp, uneven jerks, a little at first and worse as it goes on: the skull snapping this way and that,
 * the shoulders and arms flicking, a shudder through the hips. Not a tremble but a stutter, each jerk held a moment
 * (`rate` a second, at random). It is at its worst from `hit`, as what it puts off goes out, and settles by `over`.
 * Keys by seconds in: `tilt` the head over, `jerk` how hard it twitches.
 */
export const SPOOK = {
  hit: 0.6,
  over: 1.9,
  rate: 14,
  tilt: [[0, 0], [0.45, 1], [1.5, 1.05], [1.9, 0]] as Keys,
  jerk: [[0, 0], [0.2, 0.35], [0.55, 0.6], [0.65, 1], [1.4, 0.85], [1.75, 0.2], [1.9, 0]] as Keys,
};
/** A steady random number in -1..1 for each whole `i` and `salt`: the same every frame, so a jerk holds until the next. */
export const twitch = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
};
export const SEAT_DROP = {
  hit: 0.62,
  over: 1.65,
  /** Off the ground from `spring` till it lands at `hit`, `high` at the top: a true arc, so it comes down hard. */
  spring: 0.26,
  high: 6.5,
  seat: [[0, 0], [0.3, 0], [0.56, 1], [1.15, 1], [1.5, 0]] as Keys,
  coil: [[0, 0], [0.2, 0.8], [0.3, 0]] as Keys,
  arms: [[0, 0], [0.2, -0.8], [0.34, 1], [0.62, 0.2], [0.9, 0]] as Keys,
  jolt: [[0, 0], [0.62, 0], [0.7, 1], [0.84, 0.25], [1.0, 0]] as Keys,
  rise: [[0, 0], [1.15, 0], [1.3, 0.6], [1.5, 0.3], [1.65, 0]] as Keys,
  lean: [[0, 0], [0.2, 0.35], [0.3, 0], [0.62, -0.1], [1.15, 0], [1.3, 0.4], [1.65, 0]] as Keys,
};
/**
 * A beast's claw swipe, for one on four legs with a forepaw to swipe with (Rig.claws): it rears back onto its hind
 * legs, `rear` radians nose-up, and raises the paw high and out to its side (`lift`, the paw's turn forward and up from
 * hanging; `sweep`, how far across its front, inward from its own side, below 0 out past it); then it comes down
 * on the mark, the paw raking down and across its front as the body drops and lurches forward (`step`, as SLICES'),
 * the head kept on the mark however far it rears, and dipped down a little more into the blow (`head`, nose-down). Back on all fours by `over`. A Cave Bear's Rending
 * Swipe (signatureMoves.ts).
 */
export const CLAW = {
  hit: 0.3,
  over: 0.7,
  /** When the paw starts down from on high, and when the rake is through: its claws leave a swoosh only between. */
  rake: [0.2, 0.42] as const,
  rear: [[0, 0], [0.2, 0.42], [0.3, 0.1], [0.42, 0.06], [0.7, 0]] as Keys,
  lift: [[0, 0], [0.2, -2.3], [0.3, -0.85], [0.42, -0.55], [0.7, 0]] as Keys,
  sweep: [[0, 0], [0.2, -0.55], [0.3, 0.7], [0.42, 0.95], [0.7, 0]] as Keys,
  head: [[0, 0], [0.2, 0.1], [0.3, 0.3], [0.45, 0.2], [0.7, 0]] as Keys,
  step: [[0, 0], [0.2, 0.1], [0.3, 1], [0.45, 1], [0.7, 0]] as Keys,
};
/** Seconds into a bear's flurry (FLURRY) that each of its blows lands: right paw, left, right, left. */
export const FLURRY_BLOWS = [0.34, 0.46, 0.58, 0.7] as const;
/** A paw's swing in a flurry: held high, and for each of its own blows (`own`) whipped down and across and back up. */
function flurryPaw(own: readonly number[]): { lift: Keys; sweep: Keys } {
  const lift: [number, number][] = [[0, 0], [0.22, -2.3]];
  const sweep: [number, number][] = [[0, 0], [0.22, -0.5]];
  for (const h of own) {
    lift.push([h - 0.06, -2.45], [h, -0.95], [h + 0.05, -1.25]);
    sweep.push([h - 0.06, -0.6], [h, 0.75], [h + 0.05, 0.9]);
  }
  lift.push([0.86, -0.5], [1.1, 0]);
  sweep.push([0.86, 0.2], [1.1, 0]);
  return { lift, sweep };
}
/**
 * A bear's flurry: it rears right up onto its hind legs, both forepaws raised high, and rakes them down across its
 * front one after the other, right, left, right, left (FLURRY_BLOWS), lurching in as it goes; then drops back onto
 * all fours by `over`, its head on the mark throughout (`head`, as CLAW's). Each paw's swing is as CLAW's (`paws`, right then left), and its claws leave a swoosh from
 * `trail[0]` before each of its blows to `trail[1]` after. A Cave Bear's Maul (signatureMoves.ts).
 */
export const FLURRY = {
  hit: FLURRY_BLOWS[0],
  over: 1.1,
  rear: [[0, 0], [0.24, 0.62], [0.74, 0.58], [0.88, 0.2], [1.1, 0]] as Keys,
  head: [[0, 0], [0.24, 0.15], [0.34, 0.28], [0.74, 0.28], [0.88, 0.2], [1.1, 0]] as Keys,
  step: [[0, 0], [0.24, 0.05], [0.34, 0.7], [0.74, 0.9], [1.1, 0]] as Keys,
  paws: [flurryPaw([FLURRY_BLOWS[0], FLURRY_BLOWS[2]]), flurryPaw([FLURRY_BLOWS[1], FLURRY_BLOWS[3]])],
  trail: [0.07, 0.06] as const,
};
/**
 * A beast's wide rake, as CLAW's swipe but flat and wide: it rears a little and carries the paw right out to its side,
 * held up level, then sweeps it all the way across its front through everything before it, the body lurching in after
 * it. Its claws leave a red swoosh from `rake[0]` to `rake[1]`. A Great Bear's Rending Cleave (signatureMoves.ts).
 */
export const RAKE = {
  hit: 0.34,
  over: 0.8,
  rake: [0.22, 0.46] as const,
  rear: [[0, 0], [0.22, 0.32], [0.34, 0.12], [0.46, 0.08], [0.8, 0]] as Keys,
  lift: [[0, 0], [0.22, -1.75], [0.34, -1.45], [0.46, -1.35], [0.8, 0]] as Keys,
  sweep: [[0, 0], [0.22, -1.05], [0.34, 0.55], [0.46, 1.35], [0.8, 0]] as Keys,
  head: [[0, 0], [0.22, 0.05], [0.34, 0.25], [0.5, 0.15], [0.8, 0]] as Keys,
  step: [[0, 0], [0.22, 0.05], [0.34, 0.6], [0.5, 0.6], [0.8, 0]] as Keys,
};
/**
 * A beast's roar: it rears right up onto its hind legs, forepaws off the ground, throws its head back (`head`, below 0
 * nose-up) and bellows at `hit`, shaking with it until `shake[1]`, then drops back onto all fours by `over`. A Great
 * Bear's Thunderous Roar (signatureMoves.ts).
 */
export const ROAR = {
  hit: 0.32,
  over: 1.05,
  shake: [0.3, 0.8] as const,
  rear: [[0, 0], [0.26, 0.6], [0.8, 0.55], [1.05, 0]] as Keys,
  head: [[0, 0], [0.26, -0.45], [0.32, -0.55], [0.8, -0.45], [1.05, 0]] as Keys,
  step: [[0, 0], [1.05, 0]] as Keys,
};
/**
 * A ghost's grasp, for one that floats (Rig.spectral): it draws up and back, then surges in at the target, leaning
 * into it, its arms reaching out level and stretching long (`stretch`, how much longer they are drawn) to lay its
 * hands on them at `hit`; it hangs there a moment and drifts back to where it was by `over`. `step` is how far in it
 * surges, in strides. A Shade's Chill Touch (signatureMoves.ts).
 */
export const GRASP = {
  hit: 0.34,
  over: 0.8,
  step: [[0, 0], [0.18, -0.35], [0.34, 1.1], [0.48, 1.05], [0.8, 0]] as Keys,
  rise: [[0, 0], [0.18, 1.3], [0.34, 0.4], [0.48, 0.5], [0.8, 0]] as Keys,
  lean: [[0, 0], [0.18, -0.2], [0.34, 0.4], [0.48, 0.36], [0.8, 0]] as Keys,
  arms: [[0, -0.25], [0.18, -0.75], [0.34, 0.12], [0.48, 0.1], [0.8, -0.25]] as Keys,
  stretch: [[0, 1], [0.18, 0.85], [0.34, 1.6], [0.48, 1.55], [0.8, 1]] as Keys,
};
/**
 * A ghost's wail, for one that floats (Rig.spectral): it sinks and huddles in on itself, arms drawn across its front,
 * then flings itself up and back at `peak`, head thrown back and arms flung up and wide, swelling as it screams and
 * trembling as it holds it (`shake`), and settles back by `over`. A Shade's Wail (signatureMoves.ts).
 */
export const WAIL = {
  peak: 0.38,
  over: 1.35,
  rise: [[0, 0], [0.28, -0.8], [0.38, 2.6], [1.0, 2.3], [1.35, 0]] as Keys,
  lean: [[0, 0], [0.28, 0.28], [0.38, -0.5], [1.0, -0.42], [1.35, 0]] as Keys,
  lift: [[0, -0.25], [0.28, 0.25], [0.38, -1.25], [1.0, -1.15], [1.35, -0.25]] as Keys,
  wide: [[0, 0], [0.28, -0.7], [0.38, 0.85], [1.0, 0.8], [1.35, 0]] as Keys,
  swell: [[0, 1], [0.28, 0.92], [0.38, 1.1], [1.0, 1.06], [1.35, 1]] as Keys,
  shake: [[0, 0], [0.36, 0], [0.42, 1], [0.95, 1], [1.1, 0]] as Keys,
};
/**
 * A ghost's hurl, for one that floats (Rig.spectral): it rises and leans back, both arms raised high overhead and drawn
 * together (`wide` below 0), gathering what it throws between its hands; then at `hit` it flings it forward, leaning
 * in, arms swept down level at the mark, and settles back by `over`. `step` is how far in it lurches, in strides. A
 * Haunt's Ice Spear and Ghastly Fetter (signatureMoves.ts).
 */
export const HURL = {
  hit: 0.46,
  over: 1,
  rise: [[0, 0], [0.32, 1.1], [0.46, 0.3], [0.62, 0.4], [1, 0]] as Keys,
  lean: [[0, 0], [0.32, -0.38], [0.46, 0.45], [0.62, 0.32], [1, 0]] as Keys,
  arms: [[0, -0.25], [0.32, -1.7], [0.46, 0.2], [0.62, 0.12], [1, -0.25]] as Keys,
  wide: [[0, 0], [0.32, -0.38], [0.46, 0.05], [1, 0]] as Keys,
  step: [[0, 0], [0.32, -0.3], [0.46, 0.5], [0.62, 0.45], [1, 0]] as Keys,
};
/** The moves a ghost (Rig.spectral) plays as animations of its own. */
export const SPECTRAL_ACTS = new Set<Act["kind"]>(["grasp", "wail", "hurl"]);
/**
 * An ooze's engulf, for one that is all one wet blob (Rig.oozes): it draws itself up tall and thin and leans back, then
 * pours itself forward over the target at `hit`, flattened and spread wide over them (`reach` world units out),
 * churning as it holds them (`churn`), and draws back into shape by `over`. `tall` and `wide` are its height and
 * breadth, as shares of its own. A Cave Slime's Engulf (signatureMoves.ts).
 */
export const ENGULF = {
  hit: 0.46,
  over: 1.25,
  tall: [[0, 1], [0.3, 1.38], [0.46, 0.6], [0.88, 0.64], [1.08, 1.1], [1.25, 1]] as Keys,
  wide: [[0, 1], [0.3, 0.8], [0.46, 1.42], [0.88, 1.36], [1.08, 0.94], [1.25, 1]] as Keys,
  reach: [[0, 0], [0.3, -0.25], [0.46, 1.0], [0.88, 0.95], [1.25, 0]] as Keys,
  churn: [[0, 0], [0.46, 0], [0.52, 1], [0.86, 1], [0.98, 0]] as Keys,
};
/**
 * An ooze's spit (Rig.oozes): it squashes down low and wide, gathering itself, then springs up tall and tips forward at
 * `hit`, throwing a gob from its crown, and wobbles back into shape by `over`. A Cave Slime's Acid Splash.
 */
export const SPIT = {
  hit: 0.34,
  over: 0.85,
  tall: [[0, 1], [0.22, 0.7], [0.34, 1.34], [0.5, 1.18], [0.66, 0.92], [0.85, 1]] as Keys,
  wide: [[0, 1], [0.22, 1.24], [0.34, 0.8], [0.5, 0.9], [0.66, 1.06], [0.85, 1]] as Keys,
  tip: [[0, 0], [0.22, -0.16], [0.34, 0.28], [0.5, 0.22], [0.85, 0]] as Keys,
};
/**
 * An ooze's death: it starts up with a shudder, then loses its shape and sags away into a puddle that spreads from under
 * it, all that is left of it a low swell in the middle (`tall` and `wide`, as shares of its own in life; `puddle`, the
 * puddle's breadth as a share of its full one). Its eyes slide off down it (`eyes`, 0 in place to 1 where they end up)
 * and are left lying on the puddle. Down, to anyone watching, at `down`. A Cave Slime's.
 */
export const MELT = {
  down: 0.95,
  tall: [[0, 1], [0.14, 1.16], [0.42, 0.62], [0.8, 0.2], [1.15, 0.1]] as Keys,
  wide: [[0, 1], [0.14, 0.9], [0.42, 1.12], [0.8, 1.2], [1.15, 1.05]] as Keys,
  puddle: [[0, 0.01], [0.2, 0.4], [0.5, 0.82], [0.95, 1.06], [1.3, 1]] as Keys,
  eyes: [[0, 0], [0.2, 0], [0.95, 1]] as Keys,
};
/** How long the shape an ooze was in as it died (slumped, mid-move) goes on telling in its melting: one already flat does not spring up first. */
export const MELT_INTO = 0.8;
/** The moves an ooze (Rig.oozes) plays as animations of its own. */
export const OOZE_ACTS = new Set<Act["kind"]>(["engulf", "spit"]);
/**
 * A spider's fang strike (Rig.spins): it rears up (`rear`, nose up), its first pair of legs thrown up and wide (`legs`)
 * and its fangs spread open (`gape`), then plunges down and in at `hit` (`reach`, in its own units over 2.8), driving
 * its fangs into the target (`gape` below 0), holds there a moment and draws back by `over`. A Webweaver's
 * Snarebite (signatureMoves.ts).
 */
/**
 * A great tentacle's slap (a Kraken's arm's Lash): it draws itself up and back, high and slow, trembling at the top, and
 * then whips down over the rail onto the target, holds there a moment, and rises away. `pose` is how far it leans:
 * below 0 drawn back away from the ship, above 0 thrown forward over her deck.
 */
export const TENTACLE_LASH = {
  hit: 1.55,
  over: 2.4,
  pose: [[0, 0], [0.5, -0.5], [1.25, -0.9], [1.4, -0.95], [1.55, 0.78], [1.85, 0.72], [2.4, 0]] as Keys,
  lift: [[0, 0], [1.25, 1], [1.45, 1.1], [1.55, -0.3], [2.4, 0]] as Keys,
  shake: [[0, 0], [1, 0], [1.25, 1], [1.45, 1], [1.5, 0]] as Keys,
};
/**
 * A great tentacle's grip (a Kraken's arm's Constrict): it gathers itself back, reaches out slowly over the deck, and
 * closes on the target, writhing as it squeezes. Its hold is drawn after by what holds them (SpellFx.coil).
 */
export const TENTACLE_COIL = {
  hit: 1.3,
  over: 2.2,
  pose: [[0, 0], [0.55, -0.6], [1.1, 0.62], [1.3, 0.7], [1.9, 0.62], [2.2, 0.62]] as Keys,
  twist: [[0, 0], [1.1, 0], [1.35, 1], [1.9, 1], [2.2, 0]] as Keys,
  /** How far it stays reached out over the deck while it holds someone (Anim.holding). */
  hold: 0.62,
};
export const FANG = {
  hit: 0.36,
  over: 0.85,
  rear: [[0, 0], [0.26, 1], [0.36, -0.45], [0.52, -0.4], [0.85, 0]] as Keys,
  reach: [[0, 0], [0.26, -0.4], [0.36, 1], [0.52, 0.95], [0.85, 0]] as Keys,
  legs: [[0, 0], [0.22, 1], [0.33, 0.15], [0.6, 0.1], [0.85, 0]] as Keys,
  gape: [[0, 0], [0.24, 1], [0.34, -0.35], [0.52, -0.35], [0.85, 0]] as Keys,
};
/**
 * A spider's silk throw (Rig.spins): it sinks low (`sink`) on legs set wide (`brace`), nose down (`pitch`), and arches
 * its abdomen up over its back (`arch`, radians), spinnerets aimed ahead; then snaps it on over at `hit`, throwing a
 * ball of silk, shuddering with it (`shake`), and settles by `over`. A Webweaver's Web Spit (signatureMoves.ts).
 */
export const WEB = {
  hit: 0.4,
  over: 1.0,
  arch: [[0, 0], [0.3, 1.2], [0.4, 1.5], [0.62, 1.3], [1.0, 0]] as Keys,
  pitch: [[0, 0], [0.3, 0.14], [0.4, 0.24], [0.62, 0.2], [1.0, 0]] as Keys,
  sink: [[0, 0], [0.3, -0.55], [0.4, -0.7], [0.62, -0.55], [1.0, 0]] as Keys,
  brace: [[0, 0], [0.3, 1], [0.62, 1], [1.0, 0]] as Keys,
  shake: [[0, 0], [0.38, 0], [0.42, 1], [0.6, 1], [0.72, 0]] as Keys,
};
/**
 * A great sea beast's bite (Rig.snaps: a Kraken's Crushing Beak): it rears up out of the water and back, water
 * streaming off it, its beak gaping and trembling at the top (`rise`, `pitch` back, `gape`, `shake`); then it heaves
 * itself forward over her rail at whoever it bites (`reach`, out to Anim.aim) with its head still a little back (`pitch`),
 * the beak snapping shut at `hit`; holds there a moment, and slides back down into the sea.
 */
export const KRAKEN_SNAP = {
  hit: 1.5,
  over: 2.5,
  rise: [[0, 0], [0.9, 1], [1.3, 1.15], [1.5, 0.6], [1.9, 0.6], [2.5, 0]] as Keys,
  reach: [[0, 0], [1.25, 0], [1.5, 1], [1.9, 1], [2.5, 0]] as Keys,
  pitch: [[0, 0], [0.9, -0.35], [1.3, -0.42], [1.5, -0.12], [1.9, -0.12], [2.5, 0]] as Keys,
  gape: [[0, 0], [0.9, 0.7], [1.3, 1], [1.44, 1], [1.5, 0], [2.5, 0]] as Keys,
  shake: [[0, 0], [1, 0], [1.15, 1], [1.35, 1], [1.45, 0]] as Keys,
};
/** The moves a spider (Rig.spins) plays as animations of its own. */
export const SPIN_ACTS = new Set<Act["kind"]>(["fang", "web"]);
/** What a great tentacle plays as animations of its own (TENTACLE_LASH, TENTACLE_COIL). */
export const TENTACLE_ACTS = new Set<Act["kind"]>(["lash", "coil"]);
/** The blows a beast with claws (Rig.claws) plays as animations of its own. */
export const CLAW_ACTS = new Set<Act["kind"]>(["claw", "flurry", "rake", "roar"]);
/**
 * A dive, for a flier that dives (Rig.dives, Figure.dive): in `into` seconds it pitches nose-down (`pitch`), drops low
 * (`drop`, in its own units) and sweeps its wings back along its sides (`sweep`, folded up a little by `fold`), and holds
 * so, barely fluttering, for as long as the dive is (the act's `air`); then in `flare` seconds it throws its head up
 * and its wings out wide to brake (`brake`), and in `settle` more is hovering as before. A Cave Bat's Fell Swoop
 * (signatureMoves.ts).
 */
export const DIVE = { into: 0.08, flare: 0.12, settle: 0.22, pitch: 0.8, drop: -3, sweep: 1.05, fold: 0.45, brake: -0.45 };
/** Where a dive held for `air` seconds is, `t` seconds in (see DIVE): its pitch, drop, wing sweep and fold. */
export function diveAt(t: number, air: number): { pitch: number; drop: number; sweep: number; fold: number } {
  const held = Math.max(DIVE.into, air);
  const up = held + DIVE.flare;
  const end = up + DIVE.settle;
  return {
    pitch: along([[0, 0], [DIVE.into, DIVE.pitch], [held, DIVE.pitch], [up, DIVE.brake], [end, 0]], t),
    drop: along([[0, 0], [DIVE.into, DIVE.drop], [held, DIVE.drop], [up, DIVE.drop * 0.3], [end, 0]], t),
    sweep: along([[0, 0], [DIVE.into, DIVE.sweep], [held, DIVE.sweep], [up, -0.25], [end, 0]], t),
    fold: along([[0, 0], [DIVE.into, DIVE.fold], [held, DIVE.fold], [up, -0.2], [end, 0]], t),
  };
}
/**
 * A beast's howl, for one on four legs that howls (Rig.howls): it drops its head and draws breath, then sits back on
 * its haunches (`rear`, nose-up, the hind feet kept on the ground) and throws its head right up at the sky (`head`,
 * on top of keeping level as the body tips), holding the note with a tremble in it (`shake`), and comes back down
 * onto all fours by `over`. `peak` is when the head is right up and the howl rings out. A Pack Leader's Howl
 * (signatureMoves.ts).
 */
export const HOWL = {
  peak: 0.42,
  over: 1.55,
  rear: [[0, 0], [0.18, -0.05], [0.42, 0.38], [1.2, 0.36], [1.55, 0]] as Keys,
  head: [[0, 0], [0.18, 0.35], [0.42, -1.35], [1.2, -1.25], [1.55, 0]] as Keys,
  shake: [[0, 0], [0.42, 0], [0.5, 1], [1.15, 1], [1.3, 0]] as Keys,
};
/**
 * A beast breathing something out over what is in front of it, for one on four legs that does (Rig.breathes): it
 * draws breath, front lifted and head thrown up and back (`rear`, `head`, the body settled back on its haunches by
 * `step`), then thrusts its head out and down at what it breathes on, braced and leant in, the front dipped, and holds
 * it there with a tremble (`shake`) for as long as the breath pours out, coming back to stand by `over`. `hit` is when
 * the breath bursts from its mouth, and it pours on for `pour`. Any four-legged beast's breath can use it (a Frost
 * Wolf's Frost Breath, signatureMoves.ts).
 */
export const BREATHE = {
  hit: 0.42,
  pour: 0.6,
  over: 1.4,
  rear: [[0, 0], [0.32, 0.14], [0.42, -0.07], [1.02, -0.06], [1.4, 0]] as Keys,
  head: [[0, 0], [0.32, -0.55], [0.42, 0.22], [1.02, 0.25], [1.4, 0]] as Keys,
  step: [[0, 0], [0.32, -0.3], [0.42, 0.35], [1.02, 0.32], [1.4, 0]] as Keys,
  shake: [[0, 0], [0.42, 0], [0.46, 1], [0.98, 1], [1.1, 0]] as Keys,
};
/**
 * A beast on four legs letting what burns in it out all round at once, for one that does (Rig.flares): it hunkers
 * down, legs splayed wide and the body sunk between them (`crouch`, `splay`), head low (`head`, nose-down) and
 * trembling harder and harder as it gathers itself (`shake`); then at `hit` it springs up stiff-legged off the ground
 * (`crouch` below 0: lifted), legs flung out and head thrown up, as it bursts out of it, and comes back to stand by
 * `over`. Any four-legged beast's pulse round itself can use it (an Ember Hound's Ember Burst, signatureMoves.ts).
 */
export const FLARE = {
  hit: 0.52,
  over: 1.35,
  crouch: [[0, 0], [0.42, 1], [0.52, -0.6], [0.66, -0.15], [1, -0.05], [1.35, 0]] as Keys,
  splay: [[0, 0], [0.42, 0.42], [0.52, 0.5], [0.95, 0.38], [1.35, 0]] as Keys,
  head: [[0, 0], [0.42, 0.42], [0.52, -0.5], [0.95, -0.38], [1.35, 0]] as Keys,
  shake: [[0, 0], [0.12, 0.3], [0.48, 1], [0.52, 0], [1.35, 0]] as Keys,
};
/**
 * A thrust, for a weapon that stabs: the hand drawn back to the hip with the point levelled at the mark, then a
 * step half way across the tile into a deep lunge, the arm shot out straight behind the point and the shoulder
 * turned in after it; held there a moment at full stretch, and drawn back to guard.
 */
export const THRUST: Blow = {
  hit: 0.17,
  over: 0.52,
  arm: [[0, -0.3], [0.09, 0.5], [0.17, -1.42], [0.29, -1.38], [0.52, -0.3]],
  bend: [[0, -1.2], [0.09, -2.0], [0.17, -0.06], [0.29, -0.1], [0.52, -1.2]],
  out: [[0, 0.1], [0.09, 0.3], [0.17, 0], [0.52, 0.1]],
  blade: [[0, 0.3], [0.09, 1.45], [0.17, 1.57], [0.29, 1.57], [0.42, 1.0], [0.52, 0.3]],
  lean: [[0, 0], [0.09, -0.05], [0.17, 0.32], [0.29, 0.3], [0.52, 0]],
  twist: [[0, 0], [0.09, -0.4], [0.17, 0.55], [0.29, 0.5], [0.52, 0]],
  rise: [[0, 0], [0.52, 0]],
  crouch: [[0, 0], [0.09, 0.18], [0.17, 0.3], [0.29, 0.28], [0.52, 0]],
  off: [[0, 0], [0.09, -0.3], [0.17, 0.75], [0.29, 0.7], [0.52, 0]],
  step: [[0, 0], [0.09, 0.2], [0.17, 1], [0.3, 1], [0.52, 0]],
};
/**
 * A dagger's strike: a stab downward out of the air. A quick crouch, then a leap forward and up, the right blade
 * turned over in the fist and lifted high, legs flung apart in the stride; it is driven down as the figure comes
 * down, landing at the far edge of the tile in a deep crouch behind the point. The other arm is thrown back.
 */
export const POUNCE: Blow = {
  hit: 0.3,
  over: 0.74,
  arm: [[0, -0.3], [0.1, -0.9], [0.2, -2.7], [0.25, -2.75], [0.3, -1.1], [0.43, -1.05], [0.74, -0.3]],
  bend: [[0, -1.2], [0.2, -1.3], [0.25, -1.35], [0.3, -0.5], [0.43, -0.55], [0.74, -1.2]],
  out: [[0, 0.1], [0.2, 0.3], [0.3, 0], [0.74, 0.1]],
  blade: [[0, 0.3], [0.1, 1.4], [0.2, 2.25], [0.25, 2.2], [0.3, 2.95], [0.43, 2.95], [0.6, 1.8], [0.74, 0.3]],
  lean: [[0, 0], [0.1, 0.15], [0.2, -0.15], [0.3, 0.5], [0.43, 0.45], [0.74, 0]],
  twist: [[0, 0], [0.2, -0.35], [0.3, 0.4], [0.43, 0.35], [0.74, 0]],
  rise: [[0, 0], [0.1, 0], [0.2, 6.5], [0.3, 0], [0.74, 0]],
  crouch: [[0, 0], [0.1, 0.45], [0.15, 0.1], [0.22, 0.45], [0.3, 0.75], [0.43, 0.65], [0.74, 0]],
  off: [[0, 0], [0.2, 0.6], [0.3, 0.9], [0.43, 0.8], [0.74, 0]],
  step: [[0, 0], [0.1, 0.1], [0.3, 1], [0.5, 1], [0.74, 0]],
};
/**
 * The heavy strike of a blade in each hand, with a flourish: a dip and a flick tosses both blades up out of the
 * hands; they turn over in the air as the arms go up after them, and are caught points down over the head; then a
 * long step into a deep lunge as both are jabbed downward together, the whole body dropping behind them. Held
 * there, and the blades turned back upright as the figure gathers itself. Both arms follow the same keys, each on
 * its own side (`blade` past π/2 is a point turned over, π straight down). `toss` is how high over the hands the
 * blades are, and `spin` the whole turn they make in the air on top of turning over.
 */
export const TWIN: Blow & { toss: Keys; spin: Keys } = {
  hit: 0.46,
  over: 1.06,
  arm: [[0, -0.3], [0.07, 0.1], [0.12, -1.1], [0.3, -2.5], [0.38, -2.7], [0.46, -1.15], [0.61, -1.1], [1.06, -0.3]],
  bend: [[0, -1.2], [0.07, -1.5], [0.12, -0.9], [0.3, -1.3], [0.38, -1.35], [0.46, -0.55], [0.61, -0.6], [1.06, -1.2]],
  out: [[0, 0.1], [0.3, 0.36], [0.46, -0.04], [0.61, -0.04], [1.06, 0.1]],
  blade: [[0, 0.3], [0.12, 0.3], [0.38, 2.2], [0.46, 2.95], [0.61, 2.95], [0.86, 2.0], [1.06, 0.3]],
  lean: [[0, 0], [0.07, 0.1], [0.2, -0.15], [0.38, -0.22], [0.46, 0.5], [0.61, 0.45], [1.06, 0]],
  twist: [[0, 0], [1.06, 0]],
  rise: [[0, 0], [0.07, 0], [0.14, 0.3], [0.3, 0.2], [0.38, 0.5], [0.46, 0], [1.06, 0]],
  crouch: [[0, 0], [0.07, 0.3], [0.14, 0], [0.3, 0.1], [0.38, 0], [0.46, 0.7], [0.61, 0.62], [1.06, 0]],
  off: [[0, 0], [1.06, 0]],
  step: [[0, 0], [0.36, 0.15], [0.46, 1], [0.75, 1], [1.06, 0]],
  toss: [[0, 0], [0.12, 0], [0.25, 6.5], [0.38, 0], [1.06, 0]],
  spin: [[0.12, 0], [0.38, Math.PI * 2]],
};
/**
 * A heavy strike: a great sweep from one side to the other. Both hands to the weapon, it is wound far out to the
 * figure's right, hips and shoulders turned with it; swung flat across the front in one wide arc, the blade
 * leading; and carried on round to the left, where it hangs a moment before the figure gathers itself. The hands
 * stay before the chest (two can only meet near the middle of so broad a body): the arc is the waist's turn and
 * the weapon's own. `twist` is the body's turn (below 0 to the right), `yaw` the weapon's across the body (above 0
 * to the right) and `tilt` its rise above the level, `step` how far into its step toward the mark it is.
 */
export const SWEEP = {
  hit: 0.35,
  over: 0.98,
  twist: [[0, 0], [0.24, -1.25], [0.3, -1.4], [0.35, 0.05], [0.42, 0.9], [0.62, 1.0], [0.98, 0]] as Keys,
  yaw: [[0, 0.15], [0.24, 1.45], [0.3, 1.65], [0.35, 0.1], [0.42, -0.95], [0.62, -1.05], [0.98, 0.15]] as Keys,
  tilt: [[0, 1.0], [0.24, 0.5], [0.3, 0.4], [0.35, 0.02], [0.42, -0.12], [0.62, -0.1], [0.98, 1.0]] as Keys,
  lean: [[0, 0], [0.26, -0.06], [0.35, 0.2], [0.62, 0.2], [0.98, 0]] as Keys,
  crouch: [[0, 0], [0.26, 0.28], [0.35, 0.42], [0.62, 0.36], [0.98, 0]] as Keys,
  step: [[0, 0], [0.24, 0.2], [0.3, 0.3], [0.36, 1], [0.66, 1], [0.98, 0]] as Keys,
};
/**
 * A cast, for a spell or anything thrown: the casting hand (and the staff, orb or book in it) is swung up and once
 * round overhead, the body rising under it, then brought down to point straight at the mark, the shoulder turned
 * in behind it. What is cast leaves at `emit`, as the point arrives; the point is held, and let fall. `turn` is
 * where round the overhead circle the hand is, and `point` how far it has come down from the circle to the mark.
 */
export const CAST = {
  emit: 0.44,
  over: 0.88,
  turn: [[0, -1.6], [0.08, -1.0], [0.34, 5.6], [0.88, 5.6]] as Keys,
  point: [[0, 0], [0.33, 0], [0.44, 1], [0.88, 1]] as Keys,
  lean: [[0, 0], [0.12, -0.12], [0.34, -0.16], [0.44, 0.2], [0.66, 0.18], [0.88, 0]] as Keys,
  twist: [[0, 0], [0.3, -0.3], [0.44, 0.35], [0.66, 0.3], [0.88, 0]] as Keys,
  rise: [[0, 0], [0.14, 0.3], [0.34, 0.35], [0.44, 0], [0.88, 0]] as Keys,
  crouch: [[0, 0], [0.34, 0], [0.44, 0.2], [0.66, 0.18], [0.88, 0]] as Keys,
  off: [[0, 0], [0.2, -0.35], [0.44, 0.5], [0.66, 0.45], [0.88, 0]] as Keys,
};
