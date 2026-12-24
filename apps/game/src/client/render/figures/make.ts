// makeFigure: assembles a figure from its rig, materials and parts, and gives it its poses, fades and disposal.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { inkLine } from "../fancy";
import { type Emote, type Outfit } from "@heylets/world";
import type { Look } from "../looks";
import { makeSilhouette, type Silhouette } from "../silhouette";
import { anchorsForKind, type AnchorSpec } from "../fx/anchors";
import { Act, Anim, BREATHE, CAST, CHANNEL, CLAW, CLAW_ACTS, ENGULF, FANG, FLARE, FLURRY, GET_UP_TIME, GET_UP_TURNED, GRASP, HOWL, HURL, Holding, KRAKEN_SNAP, OOZE_ACTS, POUND, RAKE, ROAR, SEAT_DROP, SPECTRAL_ACTS, SPIN_ACTS, SPIT, SPOOK, TENTACLE_ACTS, TENTACLE_COIL, TENTACLE_LASH, WAIL, WEB } from "./acts";
import { swingBraids } from "./braids";
import { bodyCapsules, flashBolts, swingDangles, turnSpinners } from "./dangle";
import { FIRE, PLAY } from "./effects";
import { COLOURED_FOES, TOWNSFOLK, faceFor, hasOwnFace } from "./faces";
import { fitGoogly, rollGooglies } from "./googly";
import { HOVER, HOVER_BOB, HOVER_RATE, drift, hoverCloud } from "./hover";
import { MUD, MUD_HEIGHT, bodyMaterial, fadeable, inkMaterial } from "./materials";
import { BLOCKY_PREF, measuresOf } from "./measures";
import { FRAME, OUTLINE } from "./palette";
import { Mats } from "./part";
import { ACT_HIT, ACT_OVER, EMOTE_OVER, GUARD, HAMMER, JUMP, TAUNT } from "./poses";
import { RAG_PUSH, RISE_BODY, RISE_BODY_FROM, RISE_LIMBS, Ragdoll, _rq, _rv, ragdoll } from "./ragdoll";
import { rigFor } from "./registry";
import { FOLD_FOLLOW, SKIRT_FOLLOW } from "./skirts";
import { stow } from "./sling";
import { TIER, USUAL, bodyParts, braids, castEyes, castPace, chosen, dangles, extraParts, face, flickers, googlies, lids, lowPoly, mouths, puffs, setBeardFront, setBodyParts, setBraids, setCastEyes, setCastPace, setChosen, setDangles, setEdge, setExtraParts, setFace, setFigureKind, setFlickers, setGooglies, setLids, setLowPoly, setM, setMouths, setPuffs, setRodInHand, setSeed, setSkirts, setSlung, setSpare, setSpinners, setTalkFace, setTier, skirts, slung, spinners } from "./state";

/**
 * Mud and dust from the ground up: as the figure stands, whatever is near its feet (boots, shins, a coat's
 * hem, the foot of a staff) is stained toward the colour of dirt, most at the sole and none above the knee.
 */
function muddy(scaler: THREE.Group, body: THREE.Material) {
  scaler.updateMatrixWorld(true);
  const toModel = new THREE.Matrix4().copy(scaler.matrixWorld).invert();
  const at = new THREE.Vector3();
  const local = new THREE.Matrix4();
  const tint = new THREE.Color();
  scaler.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.material !== body) return;
    local.multiplyMatrices(toModel, o.matrixWorld);
    const pos = o.geometry.getAttribute("position");
    const col = o.geometry.getAttribute("color");
    for (let i = 0; i < pos.count; i++) {
      const y = at.fromBufferAttribute(pos, i).applyMatrix4(local).y;
      if (y >= MUD_HEIGHT) continue;
      const k = Math.pow(1 - Math.max(0, y) / MUD_HEIGHT, 1.6) * 0.7;
      tint.fromBufferAttribute(col, i).lerp(MUD, k);
      col.setXYZ(i, tint.r, tint.g, tint.b);
    }
  });
}
/** Seen by the lights only: it is drawn into their shadow maps and nowhere else. */
const SHADOW_ONLY = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
/**
 * What throws a figure's shadow: its whole body as it stands at rest, in one piece that never moves a limb.
 * Indoors the lights' shadow maps are small and are redrawn while someone walks; a striding figure's arms
 * and legs, redrawn into them a light or two a frame, threw rough shadows that jumped about the walls. A
 * still shape slides across them evenly, as the old shadow cards did. It lies down with the figure.
 */
function castShape(top: THREE.Group, made: THREE.BufferGeometry[]): THREE.Mesh | null {
  top.updateMatrixWorld(true);
  const toTop = new THREE.Matrix4().copy(top.matrixWorld).invert();
  const pieces: THREE.BufferGeometry[] = [];
  top.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !o.userData.body) return;
    const piece = o.geometry.clone();
    piece.deleteAttribute("color");
    piece.deleteAttribute("normal");
    piece.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toTop, o.matrixWorld));
    pieces.push(piece);
  });
  if (pieces.length === 0) return null;
  const shape = mergeGeometries(pieces)!;
  for (const piece of pieces) piece.dispose();
  made.push(shape);
  const mesh = new THREE.Mesh(shape, SHADOW_ONLY);
  mesh.castShadow = true;
  return mesh;
}
// ---------- the figure ----------

export interface FigurePose {
  /** Seconds on the render clock. */
  time: number;
  /** Distance walked, and whether it is walking now. */
  stride: number;
  walking: boolean;
  /** It is walking backward (hauling someone after it): its feet go the other way. */
  backing?: boolean;
  /** The lean into an attack: about half a radian as it starts, easing to zero. Either sign. */
  lean: number;
  /** Down in a fight, or asleep. */
  lying: boolean;
  /**
   * Seated: stand the figure with its feet `SITTING_DROP` of its size below the seat's top. A number is how far
   * into the pose it is, 0 (standing) to 1, for sitting down and getting up. Only people sit; a creature stands.
   */
  sitting?: boolean | number;
  /**
   * Sat on the floor where it stands (the sit emote), legs straight out: how far into it, 0 (standing) to 1, for
   * sitting down and getting up. Whoever draws it holds it until the hero walks off. Only people sit.
   */
  floor?: number;
  /**
   * At the oars of a rowboat (a person, seated): where the stroke is, 0 (hands reached forward) to 1 (pulled back
   * in). Whatever the hands held is put down meanwhile, so they can take the oars (see Figure.hands).
   */
  rowing?: number;
  /** Speaking: a townsperson's mouth opens and shuts (only a townsperson's face has a mouth that moves; see lowHead). */
  talking?: boolean;
  /** Over open water (see Anim.afloat). */
  afloat?: boolean;
  /** Working something with both hands before them (see Anim.grip): a person only. */
  grip?: boolean;
}
/** How far below a seat's top a seated figure's origin goes, as a share of its size: its hips, less half a thigh. */
export const SITTING_DROP = 3.7 / FRAME;
export interface Figure {
  /** Stands on its origin, facing +z: place it and turn it about y. */
  readonly root: THREE.Group;
  /** Where effects attach on it, in its own space (fx/anchors.ts): what a condition's look or a move's flash goes by. */
  readonly anchors: AnchorSpec;
  /** How far down it stands from the pose `anchors` are for, in the 22-unit frame's units, now (a flier landed); 0 for most. */
  anchorDrop(): number;
  /** How tall the 22-unit frame is in world units: what a sprite's height used to be. */
  setSize(size: number): void;
  update(pose: FigurePose): void;
  /** A person's head, for a portrait to look at; null for a creature. */
  head(): THREE.Object3D | null;
  /** A person's fists, right then left, for putting oars in; null for a creature. */
  hands(): [THREE.Object3D, THREE.Object3D] | null;
  /**
   * Shoot the bow carried: the figure draws and looses it. Returns the seconds until the arrow leaves the string,
   * for whatever throws the arrow to wait; 0 for a figure with no bow in hand, which does nothing.
   */
  loose(): number;
  /**
   * Strike a blow. "light" is the ordinary one for what is in hand: a cut, with a dagger a leap and a stab
   * downward, with a rapier a straight thrust. "stab" is that thrust at arm's length, with whatever is held. "heavy" is a great two-handed sweep from side to side, or with a weapon
   * in each hand both tossed up, caught points down and jabbed downward. "slices" is two flat side slashes, one
   * each way, the first landing when this says and the second SLICES_APART after. "slam" is the weapon heaved up
   * overhead and brought straight down on the mark (see SLAM). "claw" is a beast rearing up and
   * raking a forepaw down across its front (see CLAW), for one that has claws to swipe with (a bear); for anything
   * else it is "light". "flurry" is such a beast rearing right up and raking with both forepaws by turns (see
   * FLURRY), the first blow landing when this says and the rest at FLURRY_BLOWS. "rake" is such a beast sweeping a
   * forepaw wide and flat across everything before it (see RAKE); for anything else it is "light". "roar" is such a
   * beast rearing right up and bellowing, head thrown back (see ROAR), and returns the seconds until the roar; anything
   * else does nothing and returns 0. "breathe" is a beast on four legs drawing breath and thrusting its head out to
   * breathe on what is before it (see BREATHE), and returns the seconds until the breath bursts out; anything else does
   * nothing and returns 0. "flare" is a beast on four legs hunkering down and springing up as what burns in it bursts
   * out all round (see FLARE), and returns the seconds until it bursts; anything else does nothing and returns 0. "grasp" is a ghost surging in with its arms stretched out to lay its hands on the
   * target (see GRASP); for anything else it is "light". "wail" is a ghost flinging itself up and back to scream (see
   * WAIL), and returns the seconds until the scream; anything else does nothing and returns 0. "engulf" is an ooze pouring
   * itself over the target (see ENGULF); for anything else it is "light". "spit" is an ooze squashing down and springing
   * up to spit (see SPIT), and returns the seconds until the gob leaves it; anything else does nothing and returns 0. "fang"
   * is a spider rearing up and plunging its fangs into the target (see FANG); for anything else it is "light". "web" is a
   * spider arching its abdomen up over its back to throw silk (see WEB), and returns the seconds until the silk leaves it;
   * anything else does nothing and returns 0. "spook" is the head tipped over to one side and the whole body twitching in jerks (see SPOOK), for anything with poses of its own, and returns the seconds until it is at its worst; anything else does nothing and returns 0. "pound" is both fists heaved up overhead and driven down into the ground before
   * its feet (see POUND), for a person or a giant; a creature does nothing and it returns 0. A person, a giant or a skeleton (or a bear clawing) winds up and steps in first, and this
   * returns the seconds until the blow lands, for whatever it hits to wait; a creature lunges at once, as it always
   * did, and this returns 0, unless it winds up in its own way first (Rig.strikeLands).
   */
  strike(how?: "light" | "stab" | "heavy" | "slices" | "slam" | "drop" | "pound" | "channel" | "spook" | "claw" | "flurry" | "rake" | "roar" | "breathe" | "flare" | "grasp" | "wail" | "hurl" | "engulf" | "spit" | "fang" | "web" | "lash" | "coil" | "snap"): number;
  /**
   * How bright what glows on it is (eyes, gems, lamps), as a share of its own: 1 as made, more to flare it up (a
   * Guardian channelling). Greyed when down all the same.
   */
  setGlow(k: number): void;
  /** Holding someone (a Kraken's arm with a hero in its coils), where they are from it; or null, let go. A rig that has a hold of its own keeps it. */
  setHolding(at: Holding | null): void;
  /** Whoever it strikes at next, where the blow lands from it (Anim.aim); null: nobody. */
  aimAt(at: { across: number; up: number } | null): void;
  /** How far it has reached out to what it holds (setHolding): 1, all the way (or it has no way of reaching: it holds where it is). */
  holdReached(): number;
  /** Where the glowing pieces of the part tagged `tag` are (Part.glowTag), in the world, as it stands now; null if it has none. */
  glowAt(tag: string): THREE.Vector3 | null;
  /**
   * Cast a spell, or throw something: the casting hand swings round overhead and comes down to point at the mark.
   * Returns the seconds until it points, which is when what is cast should leave; 0 for a creature, which only
   * leans into it. Asked again while one is under way, it does not start over: it returns what is left of the
   * wait, or (already pointing) holds the point and returns 0, so a run of bolts leaves one hand.
   */
  cast(): number;
  /**
   * Play the instrument carried, for a song: a lute is strummed, a flute lifted to the mouth, a bell rung, and notes rise from
   * it. Returns the seconds until the song takes hold, for what it does to wait; 0 for a figure with no instrument,
   * which does nothing. Asked again mid-song, it plays on and returns what is left of the wait.
   */
  play(): number;
  /**
   * Fire the gun or crossbow carried: a pistol is levelled at arm's length, a long one brought to the shoulder,
   * and it goes off with a kick (and, a powder gun, a flash and smoke). Returns the seconds until it goes off, for
   * what it shoots to wait; 0 for a figure with neither, which does nothing.
   */
  fire(): number;
  /**
   * Brace behind a guard: knees bent, a shield brought up before the body (or, with none, what is in hand and the
   * other forearm). Returns the seconds until the guard is up; 0 for a creature, which does nothing.
   */
  guard(): number;
  /**
   * Bellow a challenge (Taunt): drawn back for breath, then the chest thrown out and the arms flung wide, roaring.
   * Returns the seconds until the roar; 0 for a creature, which does nothing.
   */
  taunt(): number;
  /**
   * Howl (a Pack Leader's Howl): sit back on its haunches and throw its head up at the sky (see HOWL). Returns the
   * seconds until the head is right up and the howl rings out; 0 for anything that does not howl, which does nothing.
   */
  howl(): number;
  /**
   * Dive (a Cave Bat's Fell Swoop): pitch nose-down, drop low and sweep the wings back, held for `seconds`, then flare
   * them out to brake and hover again (see DIVE). Anything that does not dive does nothing.
   */
  dive(seconds: number): void;
  /**
   * Work at a trade: `hammer` brings a hammer down on an anvil before the figure, and returns the seconds until it
   * lands, for the sparks and the ring of it to wait; `stir` stirs a pot before it, round and round for half a
   * minute, and returns 0. A creature does nothing and returns 0.
   */
  work(how: "hammer" | "stir" | "peer"): number;
  /** Put down whatever it was in the middle of (a blow, a stir, an emote) and stand easy: to turn and talk to someone. */
  rest(): void;
  /**
   * Wave, cheer, bow, dance or breakdance where it stands (see EMOTES). A dance or a breakdance stops when the figure walks off; anything else
   * asked of it (a blow, a jump) takes over at once. A creature does nothing.
   */
  emote(emote: Emote): void;
  /** Take a blow: the figure flinches from it. */
  hit(): void;
  /**
   * Jump, `air` seconds off the ground: a crouch, a spring with the arms thrown up, the knees drawn up over the top
   * and the feet put out to land, then a deep crouch on landing. The figure stays on its origin: whoever asks
   * carries it through the air. Returns the seconds until the feet leave the ground, for that to wait; 0 for a
   * creature, which only leans into it.
   */
  jump(air: number): number;
  /**
   * Go limp and fall where it stands (a ragdoll; or in a way of its own: a slime melts, Rig.ownFall), knocked along `push` (in the world, along the ground: away from
   * the blow) or, without one, any way. It lies as it fell for as long as it is posed lying; stood up again, it
   * gets up from how it lay (as from any lying down) and takes its usual poses. `onDown` runs once it is down and
   * lying still (at once if it has already fallen, or is got up again first).
   */
  fall(push?: THREE.Vector3, onDown?: () => void): void;
  /** Greyed, for someone down in a fight. */
  setDim(on: boolean): void;
  /** How much of it is left to see, 1 (all there) to 0 (gone): it thins out pixel by pixel as a camera passes through it. */
  setFade(left: number): void;
  /** Whether there is a body to draw at all: what hangs over it (its plate, a mark) stays either way. */
  setShown(shown: boolean): void;
  /**
   * Show the figure through a tree or a wall it stands behind, as a flat shape of this colour (see silhouette.ts);
   * null stops. Only in a scene drawn with a stencil buffer and with what hides drawn first. Not while it is faded.
   */
  setSilhouette(color: string | null): void;
  dispose(): void;
}
export interface FigureOptions {
  /** Eyes shut. */
  asleep?: boolean;
  /** Fishing: a rod in the right hand in place of whatever weapon is there. "gilded" for a full Catch Book. */
  rod?: boolean | "gilded";
  /** Outline thickness, in model units. */
  edge?: number;
  /** Draw it low-poly whatever the dev toolbox says (a hero with a chosen appearance always is). */
  lowPoly?: boolean;
  /** A townsperson's or an enemy's own name or id, which picks their face (see faceFor); without one, their kind picks it. */
  face?: string;
}
/**
 * The model for a hero class, enemy kind or townsperson, drawn with `look`. Pass a hero's outfit to
 * build them wearing it; without one the kind's stock look is used.
 */
export function makeFigure(kind: string, look: Look, outfit?: Outfit, opts: FigureOptions = {}): Figure {
  const root = new THREE.Group();
  const scaler = new THREE.Group();
  const top = new THREE.Group();
  root.add(scaler);
  scaler.add(top);
  scaler.scale.setScalar(1 / FRAME);
  setEdge(opts.edge ?? 0.12);
  setSeed(20261113);
  setTier(TIER.body);
  const extras: { dispose(): void }[] = (setSpare([]));
  setRodInHand(opts.rod ?? false);
  setExtraParts([]);
  setBraids([]);
  setDangles([]);
  setSpinners([]);
  setFlickers([]);
  setBodyParts([]);
  setBeardFront(null);
  setCastEyes([]);
  setMouths([]);
  setLids([]);
  setGooglies([]);
  setSkirts([]);
  setPuffs([]);
  setFigureKind(kind);
  setCastPace(1);
  setSlung(null);
  setChosen(outfit?.appearance ?? null);
  setLowPoly(!!chosen || !!opts.lowPoly || !BLOCKY_PREF);
  setM(lowPoly ? measuresOf(chosen) : USUAL);
  // A hero's own colouring over their class's; a townsperson's or an enemy's own face, and a villager's or a raider's own colouring.
  if (chosen) look = { ...look, skin: chosen.skin, hair: chosen.hair };
  setFace(!chosen && hasOwnFace(kind) ? faceFor(opts.face ?? kind, kind === "npc" || COLOURED_FOES.has(kind)) : null);
  if (face?.skin && face.hair) look = { ...look, skin: face.skin, hair: face.hair };
  setTalkFace(lowPoly && !chosen && TOWNSFOLK.test(kind));
  const rig = rigFor(kind, top, look, outfit, !!opts.asleep);
  // Cloudstep Boots: the wearer floats, bobbing, over a little cloud of their own (see HOVER).
  const hovers = outfit?.boots?.ref === "cloudsteps" && !!rig.hands;
  const cloud = hovers ? hoverCloud(top) : null;
  const fade = { value: 1 };
  // Greyed while down (setDim), and how bright its glow is turned up (setGlow).
  let dim = false;
  let glowK = 1;
  const mats: Mats = {
    body: fadeable(bodyMaterial(), fade, "gq-figure-body"),
    outline: inkLine(fadeable(new THREE.MeshBasicMaterial({ color: OUTLINE, side: THREE.BackSide }), fade, "gq-figure-line")),
    glow: fadeable(new THREE.MeshBasicMaterial({ vertexColors: true }), fade, "gq-figure-glow"),
    ink: fadeable(inkMaterial(), fade, "gq-figure-ink"),
  };
  const made: THREE.BufferGeometry[] = [];
  const allParts = [...rig.parts, ...extraParts];
  for (const part of allParts) part.build(mats, made);
  const googly = googlies;
  for (const g of googly) fitGoogly(g);
  const swinging = braids;
  const loose = dangles;
  const turners = spinners;
  const flashers = flickers;
  const spellEyes = castEyes;
  const mouthParts = mouths;
  const lidParts = lids;
  const hems = skirts;
  const clouds = puffs;
  const pace = castPace;
  /** How long an action of this kind takes this figure. */
  const lasts = (kind: Act["kind"]) => ACT_OVER[kind] * (kind === "cast" ? pace : 1);
  // What a swinging weight bumps against: only worth fitting for someone carrying one.
  const body = loose.length > 0 ? bodyCapsules(bodyParts) : [];
  const sling = slung;
  if (!rig.clean) muddy(scaler, mats.body);
  // Each figure breathes on its own beat.
  const beat = Math.random() * 6;
  let swing = 0;
  let last = -1;
  /** Whether what the hands hold is put away (at the oars). */
  let heldAway = false;
  /** The strike or hit asked for (it begins on the next frame), the one under way, and how many there have been. */
  /** Whom it holds, where they are from it (setHolding). */
  let holding: Holding | null = null;
  let aimed: { across: number; up: number } | null = null;
  let asked: Act["kind"] | null = null;
  let action: { kind: Act["kind"]; at: number; n: number; air: number } | null = null;
  /** How long the jump asked for is off the ground. */
  let airtime = 0;
  /** Its shape seen through trees and walls, made the first time it is asked for, and the colour asked for. */
  let through: Silhouette | null = null;
  let throughColor: string | null = null;
  let actions = 0;
  /** Fallen dead: the fall under way (or come to rest), which poses it in place of the rig while it lies. */
  let fallen: { doll: Ragdoll; moving: boolean; onDown?: () => void } | null = null;
  /** Falling in its own way (Rig.ownFall): when it was last felled, on the render clock, and who is to be told it is down, and when. */
  let fellAt = -Infinity;
  let falling: { until: number; onDown: () => void } | null = null;
  /** Told the one fallen is down (fall's onDown), once: it may be got up again before it is. */
  const landed = () => {
    const told = fallen?.onDown;
    if (fallen) fallen.onDown = undefined;
    told?.();
  };
  /** Lying the frame before, to see it get up. */
  let wasLying = false;
  /** A pose: every joint's turn (the top first), and where the top is. */
  type Held = { turns: THREE.Quaternion[]; place: THREE.Vector3 };
  /**
   * Getting up, from `at` on the render clock: from how it lay, through each of the rig's stages of getting up (see
   * GetUp), to the pose the rig gives each frame; a rig with none eases straight there. `posed` is that last pose
   * as the rig gave it the frame before, put back before the rig poses it again: a rig sets only some of a joint's
   * turn (a leg swung forward and back), and would otherwise build on the blend, keeping the twist of how the body
   * lay (legs crossed when it stood).
   */
  let rising: { at: number; from: Held; stages: Held[]; posed: Held } | null = null;
  const risers: THREE.Object3D[] = [top, ...allParts.map((part) => part.joint)];
  const ease = (k: number) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
  const hold = (): Held => ({ turns: risers.map((o) => o.quaternion.clone()), place: top.position.clone() });
  const put = (pose: Held) => {
    risers.forEach((o, i) => o.quaternion.copy(pose.turns[i]));
    top.position.copy(pose.place);
  };
  /**
   * Lay the stages of getting up (posed facing forward, where it stands) along the ground the way the body lies,
   * from where it lies: the first turned about upright so its head points the way the head lay, and getting into it
   * is a roll about the length of the body (not a somersault up through standing and over onto the face). Each stage
   * after turns and comes back to where it stands by its share (see GET_UP_TURNED), and the last of them up onto
   * the feet the rest of the way.
   */
  const turnToLie = (from: Held, stages: Held[]) => {
    const upright = new THREE.Vector3(0, 1, 0);
    const turn = new THREE.Quaternion();
    // Which way the head is, in the body's own frame: what points ahead along the ground in the first stage.
    const headward = new THREE.Vector3(0, 0, 1).applyQuaternion(stages[0].turns[0].clone().invert());
    const lay = headward.applyQuaternion(from.turns[0]);
    const best = Math.hypot(lay.x, lay.z) > 0.2 ? Math.atan2(lay.x, lay.z) : 0;
    const shift = from.place.clone().sub(stages[0].place.clone().applyAxisAngle(upright, best));
    shift.y = 0;
    rig.getUp!.forEach((stage, i) => {
      const left = 1 - GET_UP_TURNED[stage];
      stages[i].turns[0].premultiply(turn.setFromAxisAngle(upright, best * left));
      stages[i].place.applyAxisAngle(upright, best * left).addScaledVector(shift, left);
    });
  };
  const update = (p: FigurePose) => {
    const first = last < 0;
    const dt = last < 0 ? 1 : Math.min(0.1, Math.max(0, p.time - last));
    last = p.time;
    if (asked) [action, asked] = [{ kind: asked, at: p.time, n: ++actions, air: asked === "jump" || asked === "dive" ? airtime : 0 }, null];
    const since = action ? p.time - action.at : 0;
    if (action && (since < 0 || since >= lasts(action.kind) + action.air)) action = null;
    // Walking off ends a dance (or any emote) at once.
    if (action && p.walking && action.kind in EMOTE_OVER) action = null;
    const want = p.walking ? Math.sin(p.stride * 3.6) : 0;
    swing += (want - swing) * Math.min(1, dt * 20);
    const rowing = p.rowing !== undefined && !!rig.hands && !p.lying;
    const anim: Anim = { t: p.time, swing, backing: !!p.backing, breath: Math.sin(p.time * 2.2 + beat), strike: Math.min(1, Math.abs(p.lean) * 2), act: action && (rig.acts || (rig.claws && CLAW_ACTS.has(action.kind)) || (rig.howls && action.kind === "howl") || (rig.breathes && action.kind === "breathe") || (rig.flares && action.kind === "flare") || (rig.dives && action.kind === "dive") || (rig.hurts && action.kind === "hit") || (rig.spectral && SPECTRAL_ACTS.has(action.kind)) || (rig.oozes && OOZE_ACTS.has(action.kind)) || (rig.spins && SPIN_ACTS.has(action.kind)) || (rig.tentacle && TENTACLE_ACTS.has(action.kind)) || (rig.snaps && action.kind === "snap")) ? { kind: action.kind, t: action.kind === "cast" ? since / pace : since, n: action.n, air: action.air } : null, scale: 1 / scaler.scale.x, lying: p.lying, sitting: rowing ? 1 : typeof p.sitting === "number" ? Math.max(0, Math.min(1, p.sitting)) : p.sitting ? 1 : 0, floor: rowing || p.lying ? 0 : Math.max(0, Math.min(1, p.floor ?? 0)), oars: rowing ? Math.max(0, Math.min(1, p.rowing!)) : -1, getUp: null, afloat: !!p.afloat, grip: !!p.grip && !p.lying && !!rig.hands, holding: p.lying ? null : holding, aim: p.lying ? null : aimed, down: dim, fell: p.time - fellAt };
    // A rig with no animations of its own is leant into a blow, and a little into a hit, easing off as it always has.
    if (action && !rig.acts && !anim.act) anim.strike = Math.max(anim.strike, Math.min(1, (action.kind === "hit" ? 0.5 : 1.8) * Math.exp(-8 * since)));
    if (sling) stow(sling, p.walking, Math.max(anim.strike, anim.act && anim.act.kind !== "hit" ? 1 : 0), dt);
    // At the oars (or both hands on a gun's handle), whatever was in hand is put away; it is back in hand after.
    const away = rowing || anim.grip;
    if (rig.hands && away !== heldAway) {
      heldAway = away;
      for (const hand of rig.hands) for (const held of hand.children) held.visible = !away;
      for (const thing of rig.carried ?? []) thing.visible = !away;
    }
    // Up off the ground (from a fall, or from lying down): it gets up from how it lay, not all at once.
    if (wasLying && !p.lying && !first) {
      const from = hold();
      if (fallen) {
        landed();
        fallen.doll.restore();
        fallen = null;
      }
      const posed = hold();
      const stages = (rig.getUp ?? []).map((stage) => {
        rig.animate({ ...anim, act: null, strike: 0, swing: 0, getUp: stage });
        return hold();
      });
      if (stages.length > 0) turnToLie(from, stages);
      put(posed);
      rising = { at: p.time, from, stages, posed };
    }
    if (falling && (!p.lying || p.time >= falling.until)) {
      const { onDown } = falling;
      falling = null;
      onDown();
    }
    if (p.lying) rising = null;
    wasLying = p.lying;
    if (fallen && !p.lying) {
      landed();
      fallen.doll.restore();
      fallen = null;
    }
    if (fallen) {
      if (fallen.moving) fallen.moving = fallen.doll.step(first ? 0 : dt);
      if (!fallen.moving || fallen.doll.down()) landed();
    } else {
      if (rising) put(rising.posed);
      rig.animate(anim);
    }
    if (rising) {
      risers.forEach((o, i) => rising!.posed.turns[i].copy(o.quaternion));
      rising.posed.place.copy(top.position);
      const since = p.time - rising.at;
      if (rising.stages.length === 0) {
        // Arms and legs drawn in first, the body rising after them.
        const limbs = ease(since / RISE_LIMBS);
        const rise = ease((since - RISE_BODY_FROM) / RISE_BODY);
        risers.forEach((o, i) => o.quaternion.slerpQuaternions(rising!.from.turns[i], _rq.copy(o.quaternion), o === top ? rise : limbs));
        top.position.lerpVectors(rising.from.place, _rv.copy(top.position), rise);
        if (since >= RISE_BODY_FROM + RISE_BODY) rising = null;
      } else {
        // From one stage to the next, and from the last up onto the feet.
        const times = [...rig.getUp!.map((stage) => GET_UP_TIME[stage]), GET_UP_TIME.stand];
        let stage = 0;
        let into = since;
        while (stage < times.length - 1 && into >= times[stage]) into -= times[stage++];
        const k = ease(into / times[stage]);
        const was = stage === 0 ? rising.from : rising.stages[stage - 1];
        const next = stage < rising.stages.length ? rising.stages[stage] : null;
        risers.forEach((o, i) => o.quaternion.slerpQuaternions(was.turns[i], next ? next.turns[i] : _rq.copy(o.quaternion), k));
        top.position.lerpVectors(was.place, next ? next.place : _rv.copy(top.position), k);
        if (stage === times.length - 1 && into >= times[stage]) rising = null;
      }
    }
    if (swinging.length > 0) swingBraids(swinging, anim);
    if (loose.length > 0) swingDangles(loose, first ? 0 : dt, top, body);
    if (turners.length > 0) turnSpinners(turners, first ? 0 : dt);
    if (flashers.length > 0) flashBolts(flashers, p.time);
    if (hovers) {
      // Floating on Cloudstep Boots, on top of whatever else lifts it (a leap, a stride): lifted on the scaler, which
      // nothing else moves, so the rig's own poses and the caller's placing are left as they are. Down on the
      // ground (or in a seat, or at the oars) it does not float, and its cloud is gone.
      const afloat = !p.lying && !fallen && !rowing && anim.sitting === 0 && anim.floor === 0;
      scaler.position.y = afloat ? (HOVER + HOVER_BOB * Math.sin(p.time * HOVER_RATE + beat)) * scaler.scale.x : 0;
      cloud!.joint.visible = afloat;
    }
    if (clouds.length > 0) drift(clouds, p.time + beat);
    // A long coat's skirts swing with the legs under them, forward and back and out to the side.
    for (const h of hems) {
      h.joint.rotation.set(h.thigh.rotation.x * SKIRT_FOLLOW, 0, h.thigh.rotation.z * SKIRT_FOLLOW);
      h.fold.rotation.x = h.shin.rotation.x * FOLD_FOLLOW;
    }
    if (spellEyes.length > 0) {
      // Eyes that light with a spell: swelling up as it gathers, brightest as it leaves, and out again after.
      const t = anim.act?.kind === "cast" ? anim.act.t / CAST.over : -1;
      const k = t < 0 || t >= 1 ? 0 : Math.sin(Math.PI * Math.min(1, t * 1.25));
      for (const eye of spellEyes) {
        eye.visible = k > 0.02;
        eye.scale.setScalar(Math.max(0.01, k));
      }
    }
    if (googly.length > 0) rollGooglies(googly, first ? 0 : dt, top);
    if (lidParts.length > 0) {
      // A blink every few seconds, on the figure's own beat, so a room of them never blinks together.
      const every = 3 + (beat % 3);
      const shut = !p.lying && (p.time + beat * 7) % every < 0.12;
      for (const lid of lidParts) lid.visible = shut;
    }
    if (mouthParts.length > 0) {
      // Talking: the mouth opens and shuts at the pace of speech, never quite in a rhythm.
      const open = p.talking && !p.lying ? Math.max(0, Math.sin(p.time * 15) * 0.6 + Math.sin(p.time * 6.7 + beat) * 0.5) : 0;
      for (const mouth of mouthParts) mouth.scale.y = 1 + open * 1.5;
    }
  };
  update({ time: 0, stride: 0, walking: false, lean: 0, lying: false });
  last = -1;
  // Its shadow: one still shape at rest, or (one that is drawn far from that, Rig.reshapes) its own pieces as they lie.
  if (rig.reshapes) top.traverse((o) => void (o instanceof THREE.Mesh && o.userData.body && (o.castShadow = true)));
  else {
    const shadow = castShape(top, made);
    if (shadow) top.add(shadow);
  }
  return {
    root,
    anchors: rig.anchors ?? anchorsForKind(""),
    anchorDrop: () => rig.dropped?.() ?? 0,
    setSize: (size) => scaler.scale.setScalar(size / FRAME),
    update,
    head: () => rig.head ?? null,
    hands: () => rig.hands ?? null,
    loose: () => rig.loose?.() ?? 0,
    strike(how = "light") {
      if ((how === "claw" || how === "flurry" || how === "rake" || how === "roar") && rig.claws) {
        asked = how;
        return { claw: CLAW.hit, flurry: FLURRY.hit, rake: RAKE.hit, roar: ROAR.hit }[how];
      }
      // Nothing to rear up and roar with: it does nothing.
      if (how === "roar") return 0;
      if (how === "breathe") {
        // Nothing of its own to breathe with: it does nothing, and the breath comes from where it stands.
        if (!rig.breathes) return 0;
        asked = "breathe";
        return BREATHE.hit;
      }
      if (how === "flare") {
        // Nothing of its own to burst out of: it does nothing, and the burst comes from where it stands.
        if (!rig.flares) return 0;
        asked = "flare";
        return FLARE.hit;
      }
      if ((how === "grasp" || how === "wail" || how === "hurl") && rig.spectral) {
        asked = how;
        return how === "grasp" ? GRASP.hit : how === "hurl" ? HURL.hit : WAIL.peak;
      }
      if (how === "wail") return 0;
      if (how === "grasp" || how === "hurl") how = "light";
      if ((how === "engulf" || how === "spit") && rig.oozes) {
        asked = how;
        return how === "engulf" ? ENGULF.hit : SPIT.hit;
      }
      if (how === "spit") return 0;
      if (how === "engulf") how = "light";
      if ((how === "fang" || how === "web") && rig.spins) {
        asked = how;
        return how === "fang" ? FANG.hit : WEB.hit;
      }
      if (how === "web") return 0;
      if (how === "fang") how = "light";
      if ((how === "lash" || how === "coil") && rig.tentacle) {
        asked = how;
        return how === "lash" ? TENTACLE_LASH.hit : TENTACLE_COIL.hit;
      }
      if (how === "lash" || how === "coil") how = "light";
      if (how === "snap") {
        if (rig.snaps) {
          asked = "snap";
          return KRAKEN_SNAP.hit;
        }
        how = "light";
      }
      if (how === "drop") {
        if (!rig.acts) return 0;
        asked = "drop";
        return SEAT_DROP.hit;
      }
      if (how === "pound") {
        if (!rig.acts) return 0;
        asked = "pound";
        return POUND.hit;
      }
      if (how === "channel" || how === "spook") {
        if (!rig.acts) return 0;
        asked = how;
        return how === "channel" ? CHANNEL.hit : SPOOK.hit;
      }
      if (how === "claw" || how === "flurry" || how === "rake") how = "light";
      const kind = how === "heavy" ? (rig.twin ? "twin" : "heavy") : how === "stab" || how === "slices" || how === "slam" ? how : (rig.light ?? "strike");
      asked = kind;
      return rig.acts ? ACT_HIT[kind] : (rig.strikeLands ?? 0);
    },
    work(how) {
      if (!rig.acts) return 0;
      asked = how;
      return how === "hammer" ? HAMMER.hit : 0;
    },
    rest() {
      asked = null;
      action = null;
    },
    cast() {
      if (rig.acts && action?.kind === "cast" && !asked) {
        const since = last - action.at;
        if (since < CAST.emit * pace) return CAST.emit * pace - since;
        if (since < (CAST.over - 0.25) * pace) {
          action.at = last - CAST.emit * pace;
          return 0;
        }
      }
      asked = "cast";
      return rig.acts ? CAST.emit * pace : 0;
    },
    play() {
      if (!rig.plays) return 0;
      if (action?.kind === "play" && !asked) {
        const since = last - action.at;
        if (since < PLAY.emit) return PLAY.emit - since;
        // Mid-song: play on from where the song took hold.
        action.at = last - PLAY.emit;
        return 0;
      }
      asked = "play";
      return PLAY.emit;
    },
    fire() {
      if (!rig.fires) return 0;
      asked = "fire";
      return (rig.long ? FIRE.long : FIRE.hand).shot;
    },
    guard() {
      if (!rig.acts) return 0;
      asked = "guard";
      return GUARD.hold;
    },
    taunt() {
      if (!rig.acts) return 0;
      asked = "taunt";
      return TAUNT.roar;
    },
    howl() {
      if (!rig.howls) return 0;
      asked = "howl";
      return HOWL.peak;
    },
    dive(seconds) {
      if (!rig.dives) return;
      asked = "dive";
      airtime = Math.max(0, seconds);
    },
    emote(emote) {
      // A sit is not played out but held, as a pose (FigurePose.floor).
      if (rig.acts && emote !== "sit") asked = emote;
    },
    hit() {
      asked = "hit";
    },
    jump(air) {
      asked = "jump";
      airtime = Math.max(0.1, air);
      return rig.acts ? JUMP.spring : 0;
    },
    fall(push, onDown) {
      if (fallen) return onDown?.();
      if (rig.ownFall !== undefined) {
        // Its animate draws the fall, from now; one never drawn yet is simply found lying.
        falling?.onDown();
        falling = null;
        if (last >= 0) fellAt = last;
        if (last < 0 || rig.ownFall === 0) return onDown?.();
        if (onDown) falling = { until: last + rig.ownFall, onDown };
        return;
      }
      // Into the figure's own space, along the ground; a blow from nowhere in particular knocks it any way.
      const dir = push ? push.clone() : new THREE.Vector3(Math.random() - 0.5, 0, Math.random() - 0.5);
      dir.applyQuaternion(scaler.getWorldQuaternion(new THREE.Quaternion()).invert());
      dir.y = 0;
      if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
      dir.setLength(RAG_PUSH);
      fallen = { doll: ragdoll(top, allParts, dir), moving: true, onDown };
    },
    setDim(on) {
      dim = on;
      mats.body.color.setScalar(on ? 0.5 : 1);
      mats.glow.color.setScalar((on ? 0.4 : 1) * glowK);
      mats.ink.color.setScalar(on ? 0.5 : 1);
    },
    glowAt(tag) {
      let found: THREE.Mesh | null = null;
      root.traverse((o) => {
        if (!found && o instanceof THREE.Mesh && o.userData.glowTag === tag) found = o;
      });
      const mesh = found as THREE.Mesh | null;
      if (!mesh) return null;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox!.getCenter(new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
    },
    setHolding(at) {
      holding = at;
    },
    aimAt(at) {
      aimed = at;
    },
    holdReached() {
      return rig.holdReached?.() ?? 1;
    },
    setGlow(k) {
      glowK = Math.max(0, k);
      mats.glow.color.setScalar((dim ? 0.4 : 1) * glowK);
    },
    setShown(shown) {
      scaler.visible = shown;
    },
    setFade(left) {
      const was = fade.value;
      fade.value = Math.max(0, Math.min(1, left));
      root.visible = fade.value > 0;
      // Thinned away for a camera passing through it, it is not then drawn solid through a wall.
      if (through && fade.value < 1 !== was < 1) through.show(fade.value < 1 ? null : throughColor);
    },
    setSilhouette(color) {
      if (color === throughColor) return;
      throughColor = color;
      if (!through) {
        if (!color) return;
        const bodies: THREE.Mesh[] = [];
        top.traverse((o) => {
          if (o instanceof THREE.Mesh && o.userData.body) bodies.push(o);
        });
        through = makeSilhouette(bodies);
      }
      through.show(fade.value < 1 ? null : color);
    },
    dispose() {
      through?.dispose();
      for (const g of made) g.dispose();
      for (const thing of extras) thing.dispose();
      mats.body.dispose();
      mats.outline.dispose();
      mats.glow.dispose();
      mats.ink.dispose();
    },
  };
}
