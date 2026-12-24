// The two-legged skeleton: jointed arms and legs with their animation (walk, strike, cast, emote), reach by inverse kinematics, and the limb joints.

import * as THREE from "three";
import { Act, Anim, CAST, CHANNEL, GET_UP_HIPS, GetUp, POUNCE, POUND, SEAT_DROP, SLAM, SLICES, SPOOK, STRIDE, SWEEP, SWING, THRUST, TWIN, along, twitch } from "./acts";
import { FIRE, GUN_AIM, GUN_PORT, PLAY, SWOOSH, SWOOSH_TINT, laid, makeMotes, makeNotes, makeSmoke, makeSwoosh } from "./effects";
import { Pt } from "./geometry";
import { headLift, heldLean } from "./head";
import { Instrument } from "./hold";
import { HALF_PI } from "./palette";
import { Part } from "./part";
import { ACT_OVER, BELL_MOUTH, BOW, BREAK, BREAK_ELBOW, BREAK_FIST, BREAK_HIP, BREAK_LIFT, BREAK_SKY, CHEER, DAB, DANCE, DRAWN, FLINCH, FLOOR, FLOOR_HAND, FLOSS, GUARD, HAMMER, JUMP, PEER, RECORDER_LENGTH, RECORDER_UP, RUNNING, SPIN_AT, STIR, TAUNT, WAVE, reachUp, spinning } from "./poses";
import { layAlong, scratch } from "./sling";
import { lowPoly, m, setBodyParts, setCastPace } from "./state";

// ---------- people ----------

/** The joints every two-legged figure shares, and how they move. */
export function biped(top: THREE.Group, parts: Part[], drawnElbow = ELBOW) {
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const p = new Part(parent, x, y, z);
    parts.push(p);
    return p;
  };
  // The proportions chosen (all 1 for a stock figure): longer legs lift the hips, broader shoulders set the arms out.
  const hipY = 5 * m.legs;
  // Longer or shorter arms: the elbow and the fist are that much further from the shoulder, and what is drawn on
  // the arm (in its own space, the elbow at `drawnElbow`) is stretched to fit. Everything that poses the arm goes by
  // `elbow` and `fist`, so it reaches as far as the arm does.
  const armK = m.armLen;
  const elbow = drawnElbow * armK;
  /** How long a thigh is, and a shin: this figure's own (the measures in force now are the next figure's later). */
  const shank = -KNEE * m.legs;
  const torso = part(top, 0, hipY, 0);
  const head = part(torso.joint, 0, 6 + (lowPoly ? headLift() : 0), 0);
  const shoulderX = lowPoly ? 4.05 * m.shoulders + 0.45 : 4.5;
  const armR = part(torso.joint, -shoulderX, 5.5, 0);
  const armL = part(torso.joint, shoulderX, 5.5, 0);
  // A leg is a thigh from the hip and a shin from the knee. It is drawn as one limb in the hip's space (see
  // `limb`), and whatever crosses the knee is cut in two there, so it can bend.
  const thighR = part(top, -1.7 * m.girth * m.hips, hipY, 0);
  const thighL = part(top, 1.7 * m.girth * m.hips, hipY, 0);
  const shinR = part(thighR.joint, 0, KNEE * m.legs, 0);
  const shinL = part(thighL.joint, 0, KNEE * m.legs, 0);
  // The feet stand on the ground below the shins, kept their own size however long the legs are.
  // The knee is -KNEE above the ground, so the sole is that far below it.
  const footR = part(shinR.joint, 0, KNEE * m.legs, 0);
  const footL = part(shinL.joint, 0, KNEE * m.legs, 0);
  const legGirth = m.girth * m.legGirth;
  for (const leg of [thighR, thighL, shinR, shinL]) leg.skin.scale.set(legGirth, m.legs, legGirth);
  // Wide hips carry fuller thighs; the shins stay as they are.
  for (const thigh of [thighR, thighL]) thigh.skin.scale.x = legGirth * (0.5 + 0.5 * m.hips);
  // An arm is an upper arm from the shoulder and a forearm from the elbow. It is still drawn as one limb in the
  // shoulder's space: the part shares what is drawn on it between the two, and cuts a sleeve at the elbow.
  const foreR = part(armR.joint, 0, elbow, 0);
  const foreL = part(armL.joint, 0, elbow, 0);
  armR.jointAt(drawnElbow, foreR);
  armL.jointAt(drawnElbow, foreL);
  const limbGirth = ((1 + m.girth) / 2) * m.armGirth;
  for (const arm of [armR, armL, foreR, foreL]) arm.skin.scale.set(limbGirth, armK, limbGirth);
  const legR = limb(thighR, shinR);
  const legL = limb(thighL, shinL);
  // What a weight swinging from the right hand can bump: all but that arm, which carries it.
  setBodyParts([torso, head, thighR, thighL, shinR, shinL, armL, foreL]);
  // What each hand holds, in the middle of the fist, kept upright however the arm is bent.
  const fist = (lowPoly ? -5.25 : -5) * armK;
  const heldR = part(foreR.joint, 0, fist - elbow, 0);
  const heldL = part(foreL.joint, 0, fist - elbow, 0);
  /** How far forward each upper arm rests, how far its elbow is bent (forward is below zero), and how what it holds is tipped. */
  const rest = { armR: -0.15, armL: -0.05, bendR: FREE_BEND, bendL: FREE_BEND, twistL: 0, twistR: 0, tiltR: 0, tiltL: 0 };
  // A forearm turns about the upper arm before it bends, so it can be brought across the body (a shield arm).
  foreL.joint.rotation.order = foreR.joint.rotation.order = "YXZ";
  /** What the left arm carries across the front (a shield's strap, a bow's grip): each kept standing as the body does. */
  /** A shield on the left arm (see shield): what a guard is made with. */
  let shielded = false;
  const levels: THREE.Object3D[] = [];
  /** And what the right arm carries before the chest (an open book), kept standing the same way. */
  const levelsR: THREE.Object3D[] = [];
  const level = { arm: new THREE.Quaternion() };
  /**
   * Carry a shield: the left arm bent round in front of the body, and on its forearm a strap that keeps the
   * shield upright and facing the front however the arm is bent. Returns the part to draw the shield on, laid
   * out as it always was on a straight arm (its middle about half a unit out, three down and two forward).
   */
  const shield = (): Part => {
    shielded = true;
    rest.armL = SHIELD_ARM.arm;
    rest.bendL = SHIELD_ARM.bend;
    rest.twistL = SHIELD_ARM.twist;
    const on = part(foreL.joint, 0, -1.7, 0);
    levels.push(on.joint);
    return part(on.joint, -0.5, 2.6, -0.7);
  };
  /**
   * Carry something in the right hand before the chest (an open book): the forearm turned in across the front.
   * Returns a part at the fist that stands as the body does, +y up and +z to the front.
   */
  const before = (): Part => {
    rest.twistR = BEFORE_TWIST;
    const on = part(foreR.joint, 0, fist - elbow, 0);
    levelsR.push(on.joint);
    return on;
  };
  /**
   * Carry something in the left fist across the front of the body (a bow): the arm bent round before the
   * belly. Returns a part at the fist that stands as the body does, +y up and +z to the front.
   */
  const across = (): Part => {
    rest.armL = ACROSS_ARM.arm;
    rest.bendL = ACROSS_ARM.bend;
    rest.twistL = ACROSS_ARM.twist;
    const on = part(foreL.joint, 0, fist - elbow, 0);
    levels.push(on.joint);
    return on;
  };
  /**
   * Hold something up in the left fist (a lit torch): the arm forward and bent so the fist is at the shoulder,
   * out in front. Returns a part at the fist that stands as the body does, +y up and +z to the front.
   */
  const aloft = (): Part => {
    rest.armL = TORCH_ARM.arm;
    rest.bendL = TORCH_ARM.bend;
    rest.twistL = TORCH_ARM.twist;
    const on = part(foreL.joint, 0, fist - elbow, 0);
    levels.push(on.joint);
    return on;
  };
  // What the hands hold leans out from the body, far enough to clear the head (see heldLean).
  const lean = lowPoly ? heldLean(shoulderX) : 0;
  /** A strung bow in the left hand (see heldGear), and the shot being made with it: when it began, and whether the next strike starts another. */
  let strung: Strung | null = null;
  const shot = { at: -Infinity, asked: false };
  /** Begin a shot on the next frame, if a bow is carried. Returns the seconds until the arrow leaves the string (0 with no bow). */
  const loose = (): number => {
    if (!strung) return 0;
    shot.asked = true;
    return BOW_DRAW;
  };
  const string = (bow: Strung) => {
    strung = bow;
    stringTo(bow, 0, true);
  };
  /** Lay the string from each tip to the nock, drawn back `pull`, the arrow on it (or gone, once loosed). */
  const stringTo = (bow: Strung, pull: number, nocked: boolean) => {
    bow.halves.forEach((half, i) => {
      const dy = (i === 0 ? -1 : 1) * bow.tip.y;
      half.joint.rotation.z = Math.atan2(-pull, -dy);
      half.joint.scale.y = Math.hypot(pull, dy);
    });
    bow.arrow.joint.position.x = bow.tip.x - pull;
    bow.arrow.joint.visible = nocked;
  };
  const aim = { grip: new THREE.Vector3(), nock: new THREE.Vector3(), down: new THREE.Vector3(0.5, -1, -0.2), back: new THREE.Vector3(-0.7, 0.15, -0.7), m: new THREE.Matrix4() };
  /** Keep what the left arm carries across the front standing as the body does, however the arm is posed just now. */
  const settle = () => {
    if (levels.length > 0) {
      level.arm.copy(armL.joint.quaternion).multiply(foreL.joint.quaternion).invert();
      for (const joint of levels) joint.quaternion.copy(level.arm);
    }
    if (levelsR.length > 0) {
      level.arm.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert();
      for (const joint of levelsR) joint.quaternion.copy(level.arm);
    }
  };
  /**
   * Shooting a bow, `since` seconds into it: the archer turns side-on, pushes the bow out toward the mark (it
   * comes upright, its belly to the mark), the other hand takes the string and draws it back with the arrow,
   * and looses; then the hand stays back a moment as the bow comes down.
   */
  const shoot = (bow: Strung, since: number) => {
    const ease = (a: number, b: number) => {
      const t = Math.min(1, Math.max(0, (since - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    const up = ease(0, 0.1) * (1 - ease(0.5, SHOT.over));
    const loosed = since >= SHOT.loose;
    const draw = ease(0.05, SHOT.loose - 0.03);
    top.rotation.y = -SHOT.turn * up;
    head.joint.rotation.y = SHOT.turn * 0.85 * up;
    // The bow hand: out toward the mark, which lies to the left of a body turned side-on, at chest height.
    const [ux, uz] = [Math.sin(SHOT.turn), Math.cos(SHOT.turn)];
    const reachOut = -bow.tip.x;
    aim.grip.set(-0.5 + reachOut * ux, 5.2, 2.8 + reachOut * uz);
    reach(armL.joint, foreL.joint, -elbow, elbow - fist, aim.grip, aim.down, up);
    settle();
    bow.bow.joint.rotation.set(0, -(HALF_PI - SHOT.turn) * up, BOW_CANT + (-0.12 - BOW_CANT) * up);
    bow.bow.joint.position.z = BOW_OUT * (1 - up);
    stringTo(bow, loosed ? 0 : draw * SHOT.pull, !loosed);
    // The string hand: to the nock, back with it, and a little further as it lets go.
    torso.joint.updateWorldMatrix(true, true);
    aim.nock.set(bow.tip.x - (draw + (loosed ? 0.2 * ease(SHOT.loose, SHOT.loose + 0.1) : 0)) * SHOT.pull, 0, 0);
    aim.nock.applyMatrix4(aim.m.copy(torso.joint.matrixWorld).invert().multiply(bow.bow.joint.matrixWorld));
    reach(armR.joint, foreR.joint, -elbow, elbow - fist, aim.nock, aim.back, up);
  };
  /** An instrument played in the hands (see sling): where it is held at rest, how long it is, and the notes of its song. */
  let music: { kind: Instrument; joint: THREE.Object3D; home: { pos: THREE.Vector3; quat: THREE.Quaternion }; span: number; notes: ReturnType<typeof makeNotes>; from: THREE.Vector3; mouth: THREE.Vector3; axis: THREE.Vector3 } | null = null;
  const instrument = (kind: Instrument, held: Part, span: number, color: string) => {
    const notes = makeNotes(color, kind === "squeeze_box" ? 1.8 : 1);
    torso.joint.add(notes.group);
    music = { kind, joint: held.joint, home: { pos: held.joint.position.clone(), quat: held.joint.quaternion.clone() }, span, notes, from: new THREE.Vector3(), mouth: new THREE.Vector3(), axis: new THREE.Vector3(1, 0.14, 0).normalize() };
  };
  /** Motes of light off what the right hand holds (see makeMotes): where on it they rise from, in the hand's frame. */
  /**
   * A gun or a crossbow carried (see heldGear and GUNS): the joint it is held by (the right hand's hold for a
   * pistol, its own for a long gun, which is turned to aim), its muzzle and its fore-end in that frame, and the
   * smoke it makes. The smoke hangs in the figure's own frame, not the torso's, so it stays put as the body turns.
   */
  let gun: { long: boolean; frame: THREE.Object3D; muzzle: THREE.Vector3; ahead: THREE.Vector3; fore: THREE.Vector3; smoke: ReturnType<typeof makeSmoke> | null; at: THREE.Vector3; way: THREE.Vector3 } | null = null;
  const armed = (long: boolean, frame: THREE.Object3D, muzzle: Pt, smoke: number) => {
    const fumes = smoke > 0 ? makeSmoke(smoke) : null;
    if (fumes) top.parent?.add(fumes.group);
    gun = { long, frame, muzzle: new THREE.Vector3(...muzzle), ahead: new THREE.Vector3(muzzle[0], muzzle[1], muzzle[2] + 1), fore: new THREE.Vector3(0, -0.25, 3.8), smoke: fumes, at: new THREE.Vector3(), way: new THREE.Vector3() };
  };
  /**
   * Which way what the right hand holds cuts, in the hold's frame: +z, for a model turned edge-forward in the
   * hand (an axe, a hammer's face, a curved blade) and for anything drawn in place; +x, for one held as its
   * model is made, flat to the front (a straight sword). A sweep leads with it.
   */
  let cuts: "x" | "z" = "z";
  const cutsAlong = (axis: "x" | "z") => {
    cuts = axis;
  };
  /** The swooshes behind what the hands swing, made the first time a blow is struck: the hold, how far up it the weapon reaches, and where that is this frame. */
  let swung: { hold: THREE.Object3D; tipAt: THREE.Vector3; handAt: THREE.Vector3; tip: THREE.Vector3; hand: THREE.Vector3; swoosh: ReturnType<typeof makeSwoosh> }[] | null = null;
  const trails = (a: Anim) => {
    const striking = !!a.act && DRAWN.has(a.act.kind) && !a.lying && a.sitting === 0;
    if (!swung) {
      if (!striking || !top.parent) return;
      swung = [];
      for (const held of [heldR, heldL]) {
        // Only something long enough to swing: not a bare fist, nor a thing that hangs below it.
        const far = reachUp(held.joint);
        if (far < 2.5) continue;
        const swoosh = makeSwoosh();
        top.parent.add(swoosh.mesh);
        swung.push({ hold: held.joint, tipAt: new THREE.Vector3(0, far, 0), handAt: new THREE.Vector3(), tip: new THREE.Vector3(), hand: new THREE.Vector3(), swoosh });
      }
    }
    // Each blow leaves its own colour, kept as it fades after the blow is done.
    const tint = striking ? (SWOOSH_TINT[a.act!.kind] ?? { color: SWOOSH.color, bright: SWOOSH.bright }) : null;
    for (const s of swung) {
      if (tint) s.swoosh.tint(tint.color, tint.bright);
      if (a.lying || !top.parent) s.swoosh.hide();
      else s.swoosh.track(a.t, placeOf(s.hold, s.handAt, s.hand, top.parent), placeOf(s.hold, s.tipAt, s.tip, top.parent), striking);
    }
  };
  /** A focus in the right hand (see FOCUS): cast with by being held aloft. */
  let focus = false;
  const focuses = () => {
    focus = true;
  };
  /** A knife in the right fist, out of sight until a blow is struck with it (an archer's: see heldGear). */
  let sidearm: THREE.Object3D | null = null;
  const sidearms = (knife: THREE.Object3D) => {
    sidearm = knife;
    knife.visible = false;
  };
  /** A weapon in each hand (see carryLeft): the heavy strike is both together. */
  let paired = false;
  const pair = () => {
    paired = true;
  };
  /**
   * A long haft carried in both hands (see heldGear HAFTED): slanting across the body from the right fist at the hip to
   * the left before the shoulder, clear of the head, as it is held for a guard. Not with a shield or a torch in the left.
   */
  let hafted = false;
  const hafts = () => {
    hafted = true;
  };
  /** Bring what the right hand holds to where it is carried in two, `w` of the way, and the left hand onto it. */
  const brace = (sway: number, w = 1) => {
    sweep.grip.copy(HAFT.right);
    sweep.grip.x += sway * 0.4;
    sweep.dir.copy(HAFT.along).normalize();
    reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, w);
    sweep.want.setFromUnitVectors(scratch.up, sweep.dir).multiply(sweep.edge);
    sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
    heldR.joint.quaternion.slerp(sweep.hold, w);
    offHaft(HAFT.apart, w);
  };
  /** The left hand onto the haft, `up` along it from the right, wherever the right hand and the haft have got to. */
  const offHaft = (up: number, w = 1) => {
    placeOf(heldR.joint, sweep.lead.set(0, up, 0), sweep.grip);
    reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
  };
  /** An open book carried before the chest (see openBook): a cast is the other hand waved over it. */
  let reading: THREE.Object3D | null = null;
  const reads = (book: THREE.Object3D) => {
    reading = book;
    setCastPace(BOOK_CAST_PACE);
  };
  const chain = new THREE.Matrix4();
  /** Where `at`, a point in `frame` (any joint hung, however far down, from the torso), is in the torso's own frame (or `root`'s, further up). */
  const placeOf = (frame: THREE.Object3D, at: THREE.Vector3, out: THREE.Vector3, root: THREE.Object3D = torso.joint) => {
    chain.identity();
    for (let joint: THREE.Object3D | null = frame; joint && joint !== root; joint = joint.parent) {
      joint.updateMatrix();
      chain.premultiply(joint.matrix);
    }
    return out.copy(at).applyMatrix4(chain);
  };
  let glow: { motes: ReturnType<typeof makeMotes>; at: THREE.Vector3; frame: THREE.Object3D; from: THREE.Vector3 } | null = null;
  /** Motes rise from `at`, in the frame of `frame` (the right hand's hold unless given: any joint hung, however far down, from the torso). */
  const emits = (color: string, at: Pt, frame: THREE.Object3D = heldR.joint) => {
    const motes = makeMotes(color);
    torso.joint.add(motes.group);
    glow = { motes, at: new THREE.Vector3(...at), frame, from: new THREE.Vector3() };
  };
  const sweep = {
    dir: new THREE.Vector3(),
    grip: new THREE.Vector3(),
    /** Over an open book's left page, in the book's frame: where a hand is waved (see the cast). */
    over: new THREE.Vector3(1.6, 1.9, -0.6),
    poleR: new THREE.Vector3(-0.6, -0.8, -0.2),
    poleL: new THREE.Vector3(0.6, -0.8, -0.2),
    want: new THREE.Quaternion(),
    hold: new THREE.Quaternion(),
    euler: new THREE.Euler(),
    edge: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), HALF_PI),
    lead: new THREE.Vector3(),
    side: new THREE.Vector3(),
    m: new THREE.Matrix4(),
  };
  /**
   * A strike or a hit, laid over the pose just set: the weapon arm, the hand's hold, the body and the legs follow
   * the action's keys, easing in from however the figure stood and back out to it.
   */
  const blow = (act: Act, scale: number) => {
    const t = act.t;
    /**
     * Step in toward the mark, `by` of a STRIDE: the body goes forward, the left foot ahead of it and the right
     * trailing on a bent knee, the hips coming down as the legs part, so by the full stride it stands in a lunge.
     */
    const stride = (by: number) => {
      top.position.z += by * STRIDE * scale;
      const gait = Math.sin(Math.min(1, Math.max(0, by)) * HALF_PI);
      thighL.joint.rotation.x -= gait * 0.75;
      thighR.joint.rotation.x += gait * 0.75;
      shinR.joint.rotation.x += gait * 0.5;
      footL.joint.rotation.x += gait * 0.75;
      top.position.y -= shank * (1 - Math.cos(gait * 0.75)) * 1.6;
    };
    /** Bend at the knees by `c`: the thighs forward, the shins back under them, the feet flat, and the hips lowered by what the legs give up, so the feet stay on the ground. */
    const knees = (c: number) => {
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.x -= c * 0.9;
      for (const shin of [shinL, shinR]) shin.joint.rotation.x += c * 1.8;
      for (const foot of [footL, footR]) foot.joint.rotation.x -= c * 0.9;
      top.position.y -= 2 * shank * (1 - Math.cos(c * 0.9));
    };
    /** Lean and turn, most of it at the waist and the rest through the whole body, so the feet stay planted. */
    const bow = (lean: number, twist: number) => {
      top.rotation.x += lean * 0.3;
      top.rotation.y += twist * 0.3;
      torso.joint.rotation.x += lean * 0.7;
      torso.joint.rotation.y += twist * 0.7;
    };
    if (act.kind === "hit") {
      const fling = along(FLINCH.fling, t);
      bow(along(FLINCH.lean, t), 0);
      // Rocked to one side or the other, turn about.
      top.rotation.z += along(FLINCH.sway, t) * (act.n % 2 ? 1 : -1);
      top.position.z += along(FLINCH.back, t);
      head.joint.rotation.x += along(FLINCH.head, t);
      armL.joint.rotation.x += 0.35 * fling;
      armR.joint.rotation.x += 0.35 * fling;
      armL.joint.rotation.z += 0.5 * fling;
      armR.joint.rotation.z -= 0.5 * fling;
      foreL.joint.rotation.x -= 0.45 * fling;
      foreR.joint.rotation.x -= 0.3 * fling;
      knees(along(FLINCH.crouch, t));
      return;
    }
    if (act.kind === "jump") {
      const air = act.air ?? 0.4;
      // How far through the air, held at 0 on the way up to the spring; and the seconds since coming down.
      const u = Math.min(1, Math.max(0, (t - JUMP.spring) / air));
      const down = t - JUMP.spring - air;
      const coil = along(JUMP.coil, t);
      const sink = along(JUMP.sink, down);
      // What the limbs were doing in the air goes out of them as the ground takes the weight.
      const k = Math.min(1, Math.max(0, down / 0.09));
      const aloft = t < JUMP.spring ? 0 : 1 - k * k * (3 - 2 * k);
      const tuck = along(JUMP.tuck, u) * aloft;
      const split = along(JUMP.split, u) * aloft;
      const ahead = along(JUMP.reach, u) * aloft;
      // Crouched to spring, and again to take the landing: the feet are on the ground for both.
      knees(0.62 * coil + 0.8 * sink);
      const pitch = t < JUMP.spring ? along(JUMP.lean, t) : along(JUMP.pitch, u) * aloft;
      bow(pitch + 0.5 * sink, 0);
      head.joint.rotation.x -= (pitch + 0.5 * sink) * 0.55;
      // In the air nothing holds the feet down: the left knee is driven up ahead and the right leg trails, both
      // are drawn up under the body over the top, and then the feet go out in front to meet the ground.
      thighL.joint.rotation.x -= 0.75 * split + 0.95 * tuck + 0.35 * ahead;
      shinL.joint.rotation.x += 0.9 * split + 1.5 * tuck - 0.55 * ahead * tuck;
      thighR.joint.rotation.x += 0.6 * split - 0.8 * tuck - 0.35 * ahead;
      shinR.joint.rotation.x += 0.35 * split + 1.3 * tuck - 0.5 * ahead * tuck;
      // Toes pointed while off the ground.
      const toes = 0.45 * aloft * Math.sin(Math.PI * Math.min(1, u * 1.15));
      footL.joint.rotation.x += toes;
      footR.joint.rotation.x += toes;
      // The arms: drawn back in the crouch, thrown forward and up with the spring, and brought down and out to
      // the sides for balance on landing. An arm with something carried across the front keeps mostly to its work,
      // and both keep to an instrument held in both hands (a lute, a flute, a squeeze box), so it goes up with them.
      const swing = t < JUMP.spring ? along(JUMP.wind, t) : along(JUMP.arms, u) * (1 - Math.min(1, Math.max(0, down / 0.22)));
      const lift = swing < 0 ? -0.9 * swing : -2.2 * swing;
      const wide = 0.55 * sink + 0.25 * Math.max(0, swing);
      const twoHanded = !!music && music.kind !== "bell";
      const left = twoHanded ? 0 : levels.length > 0 ? 0.25 : 1;
      const right = twoHanded ? 0 : levelsR.length > 0 ? 0.25 : 0.7;
      armL.joint.rotation.x += lift * left;
      armL.joint.rotation.z += wide * left;
      foreL.joint.rotation.x -= 0.5 * foreL.joint.rotation.x * Math.max(0, -swing) * left;
      // The weapon arm goes up less far, and what it holds stays pointing as it did, not swung over with the arm.
      armR.joint.rotation.x += lift * right;
      armR.joint.rotation.z -= wide * right;
      heldR.joint.rotation.x -= lift * right;
      if (levels.length === 0) heldL.joint.rotation.x -= lift * left;
      return;
    }
    if (act.kind === "channel") {
      const c = CHANNEL;
      const open = along(c.open, t);
      const lift = along(c.lift, t);
      const shiver = along(c.shiver, t) * Math.sin(t * 55) * 0.035;
      const jolt = along(c.jolt, t);
      // Leant back, the chest out to what it is drawing in; the head lifted with it.
      bow(-0.28 * lift + shiver, 0);
      head.joint.rotation.x -= 0.35 * lift;
      // Both arms swung out wide to the sides and a little up and forward, the elbows nearly straight, the hands open
      // to the front; trembling while it is held, and thrown a little wider as it is let go.
      const wide = 1.25 * open + 0.25 * jolt;
      armL.joint.rotation.z += wide + shiver;
      armR.joint.rotation.z -= wide + shiver;
      armL.joint.rotation.x -= 0.35 * open;
      armR.joint.rotation.x -= 0.35 * open;
      foreL.joint.rotation.x *= 1 - 0.85 * open;
      foreR.joint.rotation.x *= 1 - 0.85 * open;
      // Feet set apart and planted: a little down into the knees.
      knees(0.18 * open);
      top.position.y -= 0.25 * jolt;
      return;
    }
    if (act.kind === "spook") {
      const k = SPOOK;
      const tilt = along(k.tilt, t);
      const jerk = along(k.jerk, t);
      // Which jerk it is on: each held until the next, and the next comes a little early or late.
      const i = Math.floor(t * k.rate + 0.4 * twitch(Math.floor(t * k.rate), 9));
      const j = (salt: number) => twitch(i, salt) * jerk;
      // The head tipped over to one side (the same side each time for one figure, turn about between goes), and
      // snapping about on top of that.
      const side = act.n % 2 ? 1 : -1;
      head.joint.rotation.z += side * 0.6 * tilt + 0.28 * j(1);
      head.joint.rotation.y += 0.35 * j(2);
      head.joint.rotation.x += 0.15 * j(3) - 0.12 * tilt;
      // A shudder through the body, and the shoulders and arms flicking.
      bow(0.12 * j(4), 0.25 * j(5));
      top.rotation.z += 0.05 * j(6) - side * 0.04 * tilt;
      top.position.x += 0.12 * j(7);
      armL.joint.rotation.z += 0.18 + 0.3 * j(8);
      armR.joint.rotation.z -= 0.18 + 0.3 * j(9);
      armL.joint.rotation.x += 0.25 * j(10);
      armR.joint.rotation.x += 0.25 * j(11);
      foreL.joint.rotation.x -= 0.35 * Math.abs(j(12));
      foreR.joint.rotation.x -= 0.35 * Math.abs(j(13));
      knees(0.1 * tilt + 0.06 * Math.abs(j(14)));
      return;
    }
    if (act.kind === "pound") {
      const p = POUND;
      const lift = along(p.lift, t);
      const down = along(p.down, t);
      const jolt = along(p.jolt, t);
      const lean = along(p.lean, t);
      knees(along(p.crouch, t));
      // Drawn up tall as the fists go up: a little up on its toes.
      top.position.y += 0.5 * along(p.rise, t);
      bow(lean, 0);
      head.joint.rotation.x -= lean * 0.45;
      // Both arms together: straight up overhead, then driven down and forward to the ground before its feet, fists
      // close together; the forearms straight for the blow.
      const arm = -2.9 * lift - 1.05 * down;
      const close = 0.22 * (lift + down);
      armL.joint.rotation.x += arm;
      armR.joint.rotation.x += arm;
      armL.joint.rotation.z -= close;
      armR.joint.rotation.z += close;
      foreL.joint.rotation.x *= 1 - 0.8 * Math.max(lift, down);
      foreR.joint.rotation.x *= 1 - 0.8 * Math.max(lift, down);
      // The shock of it: the body thrown down a little, and the head jerked.
      top.position.y -= 0.35 * jolt;
      head.joint.rotation.x += 0.2 * jolt;
      return;
    }
    if (act.kind === "drop") {
      const d = SEAT_DROP;
      const seat = along(d.seat, t);
      const jolt = along(d.jolt, t);
      const arms = along(d.arms, t);
      // Crouched to spring and to get back up: the feet on the ground for both, then the legs go out ahead to sit.
      // The sit sets the hips' height itself, so what the knees take off them goes as far into it as it is.
      const hips = top.position.y;
      knees(0.75 * along(d.coil, t) + along(d.rise, t));
      top.position.y = hips + (top.position.y - hips) * (1 - seat);
      bow(along(d.lean, t), 0);
      head.joint.rotation.x -= along(d.lean, t) * 0.5;
      floorSit(seat);
      const air = (t - d.spring) / (d.hit - d.spring);
      if (air > 0 && air < 1) top.position.y += 4 * d.high * air * (1 - air);
      // Down on its backside: rocked back, the legs bounced up off the ground, the hips squashed into it.
      torso.joint.rotation.x -= 0.35 * jolt;
      head.joint.rotation.x += 0.3 * jolt;
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.x -= 0.3 * jolt;
      top.position.y -= 0.4 * jolt;
      // The arms: swung back in the crouch, thrown up with the spring, and flung out wide as it lands.
      const lift = arms < 0 ? -0.9 * arms : -2.6 * arms;
      const wide = 0.3 * Math.max(0, arms) + 1.1 * jolt;
      armL.joint.rotation.x += lift;
      armR.joint.rotation.x += lift;
      armL.joint.rotation.z += wide;
      armR.joint.rotation.z -= wide;
      return;
    }
    const k = act.kind === "stab" ? THRUST : act.kind === "pounce" ? POUNCE : act.kind === "twin" ? TWIN : act.kind === "slices" ? SLICES : act.kind === "slam" ? SLAM : SWING;
    // Eased in over the first moments and back out over the last, so it starts and ends wherever the figure was.
    const over = act.kind === "heavy" ? SWEEP.over : act.kind === "cast" ? CAST.over : act.kind === "play" ? PLAY.over : act.kind === "guard" ? GUARD.over : act.kind === "taunt" ? TAUNT.over : act.kind === "hammer" || act.kind === "stir" || act.kind === "peer" ? ACT_OVER[act.kind] : k.over;
    const fade = Math.min(1, Math.max(0, (over - t) / 0.18));
    const w = Math.min(1, t / 0.05) * fade * fade * (3 - 2 * fade);
    /**
     * Carry what the right hand holds to `sweep.grip`, lying along `sweep.dir` (both in the torso's frame), `w` of
     * the way from however it was held: the arm bends to reach, and the hold turns to keep the line.
     */
    if (act.kind === "fire") {
      if (!gun) return;
      const f = gun.long ? FIRE.long : FIRE.hand;
      const ease = (from: number, till: number) => {
        const k = Math.min(1, Math.max(0, (t - from) / (till - from)));
        return k * k * (3 - 2 * k);
      };
      // Brought up to the aim and let down again; and from the shot, a kick that dies away.
      const up = ease(0, f.aim) * (1 - ease(f.down, f.over));
      const kick = t >= f.shot ? Math.exp(-(t - f.shot) * 9) : 0;
      if (!gun.long) {
        // A pistol: straight out from the shoulder, level; the shot throws the hand back and up, the muzzle with it.
        bow((0.08 - 0.22 * kick) * up, 0);
        sweep.grip.set(armR.joint.position.x * 0.75, 6.2 + 0.7 * kick, 4.6 - 1.0 * kick);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, up);
        sweep.want.setFromEuler(sweep.euler.set(-0.6 * kick, 0, 0));
        sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
        heldR.joint.quaternion.slerp(sweep.hold, up);
        if (levels.length === 0) armL.joint.rotation.x += 0.4 * up;
        return;
      }
      // A long gun: the body turns side-on behind it and the head stays on the mark. The gun is levelled at the
      // chest and held out from the body in both hands (the other goes with it: see `steady`), not brought up to
      // the cheek: a head this size, and any helmet on it, hangs out over the shoulders, and a gun at the
      // shoulder would be inside it. The shot rocks the shooter back and jumps the muzzle.
      top.rotation.y -= FIRE.turn * up;
      head.joint.rotation.y += FIRE.turn * 0.85 * up;
      head.joint.rotation.x += 0.12 * up;
      bow((0.12 - 0.3 * kick) * up, 0);
      knees(0.15 * up);
      const [ux, uz] = [Math.sin(FIRE.turn), Math.cos(FIRE.turn)];
      const fwd = GUN_AIM.along - 0.7 * kick;
      sweep.grip.set(ux * fwd - uz * GUN_AIM.out, GUN_AIM.high + 0.15 * kick, uz * fwd + ux * GUN_AIM.out);
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, up);
      gun.frame.rotation.set(GUN_PORT.pitch + (-0.3 * kick - GUN_PORT.pitch) * up, GUN_PORT.yaw + (FIRE.turn - GUN_PORT.yaw) * up, 0);
      return;
    }
    if (act.kind === "play") {
      if (!music) return;
      // In time: about three strums (or breaths) a second, the body rocking at half that.
      const beat = t * 20;
      bow(0.04 * Math.sin(beat) * w, 0);
      top.rotation.z += 0.045 * Math.sin(beat * 0.5) * w;
      knees(0.07 * (0.5 + 0.5 * Math.sin(beat)) * w);
      if (music.kind === "bell") {
        // Rung: lifted high and out beside the head, and swung from the wrist to and fro on the beat, hanging
        // below the fist however the arm is turned; the head tips to it and the free arm comes out for balance.
        const rock = Math.sin(beat);
        sweep.grip.set(armR.joint.position.x * 0.8, 8.4 + 0.25 * Math.abs(rock), 3.8);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, w);
        sweep.want.setFromEuler(sweep.euler.set(0, 0, 0.6 * rock));
        sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
        heldR.joint.quaternion.slerp(sweep.hold, w);
        head.joint.rotation.z += 0.1 * Math.sin(beat * 0.5 + 0.6) * w;
        if (levels.length === 0) armL.joint.rotation.z += 0.3 * w;
        placeOf(heldR.joint, BELL_MOUTH, music.from);
      } else if (music.kind === "lute") {
        // The strumming hand goes down and up across the strings, the wrist loose; the head nods and tilts along.
        armR.joint.rotation.x += 0.17 * Math.sin(beat) * w;
        foreR.joint.rotation.x += (-0.3 + 0.12 * Math.sin(beat)) * w;
        armL.joint.rotation.x += 0.03 * Math.sin(beat * 0.5 + 1) * w;
        head.joint.rotation.z += 0.12 * Math.sin(beat * 0.5 + 0.6) * w;
        head.joint.rotation.x += 0.06 * Math.sin(beat) * w;
        music.from.copy(music.home.pos);
        music.from.y += 1.6;
      } else if (music.kind === "squeeze_box") {
        // Squeezed shut and drawn open on the beat, an end board in each hand, about its middle; the head sways along.
        const open = 1 + 0.16 * Math.sin(beat * 0.5) * w;
        music.axis.set(0, 1, 0).applyQuaternion(music.home.quat);
        music.from.copy(music.home.pos).addScaledVector(music.axis, music.span / 2);
        music.joint.position.copy(music.from).addScaledVector(music.axis, (-music.span / 2) * open);
        music.joint.scale.y = open;
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, music.joint.position, sweep.poleR, w);
        sweep.grip.copy(music.from).addScaledVector(music.axis, (music.span / 2) * open);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
        head.joint.rotation.z += 0.12 * Math.sin(beat * 0.5 + 0.6) * w;
        music.from.y += 2;
        // And a jig to it: a foot kicked out ahead on every squeeze and every draw, the right then the left, the
        // knee bent as it comes up and straight at the top of the kick, the body leaning back a little into each.
        const step = Math.sin(beat * 0.5);
        for (const [thigh, shin, foot, kick] of [[thighR, shinR, footR, Math.max(0, step)], [thighL, shinL, footL, Math.max(0, -step)]] as const) {
          thigh.joint.rotation.x -= 0.8 * kick * w;
          shin.joint.rotation.x += 1.6 * kick * (1 - kick) * w;
          foot.joint.rotation.x += 0.35 * kick * w;
        }
        bow(-0.08 * Math.abs(step) * w, 0);
      } else {
        // Played like a recorder, blown at its end: the mouthpiece at the lips and the flute angled down and out
        // before the chest, so the face shows above it; the left hand high on it and the right lower down, the
        // fingers working, the head bowed a little over it.
        const big = head.joint.scale.x;
        music.mouth.set(0, head.joint.position.y + 1.45 * big - 0.75, 2.95 * big + 0.35);
        // Up the flute toward the mouth: from its foot, down and out ahead of the chest. Drawn out hand to hand
        // across the body, it is drawn in to a recorder's length to be played.
        music.axis.copy(RECORDER_UP);
        const reach0 = music.span + 0.6;
        const len = Math.min(reach0, RECORDER_LENGTH);
        music.joint.scale.y = 1 + (len / reach0 - 1) * w;
        layAlong(laid, music.from.copy(music.mouth).addScaledVector(music.axis, -len), music.axis);
        music.joint.position.lerp(laid.position, w);
        music.joint.quaternion.slerp(laid.quaternion, w);
        sweep.grip.copy(music.mouth).addScaledVector(music.axis, -len * 0.4);
        sweep.grip.y += 0.06 * Math.sin(beat * 2);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
        sweep.grip.copy(music.mouth).addScaledVector(music.axis, -len * 0.78);
        sweep.grip.y += 0.06 * Math.sin(beat * 2 + 2);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, w);
        head.joint.rotation.x += 0.12 * w;
        music.from.copy(music.mouth);
        music.from.y += 0.3;
      }
      music.notes.show(t, music.from);
      return;
    }
    /** The right hand to `sweep.grip`, what it holds turned as `sweep.want` says (in the torso's frame): `by` of the way, the action's own easing unless given. */
    const carry = (by = w) => {
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.poleR, by);
      sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
      heldR.joint.quaternion.slerp(sweep.hold, by);
    };
    /** What the right hand holds, lying along `sweep.dir` by the shortest turn from upright; `edged`, a quarter turn round its own length besides. */
    const wield = (by = w, edged = true) => {
      sweep.want.setFromUnitVectors(scratch.up, sweep.dir);
      if (edged) sweep.want.multiply(sweep.edge);
      carry(by);
    };
    if (act.kind === "hammer") {
      // At the anvil: the hammer goes up beside the head and comes straight down on the work before the figure,
      // the body bowing and the knees giving behind the blow; the other hand holds the work steady with the tongs.
      const up = along(HAMMER.up, t);
      const side = armR.joint.position.x;
      // The anvil stands low, at the knuckles: the blow comes down to it with a bend at the waist and knees.
      bow((0.16 - 0.24 * up) * w, 0.12 * up * w);
      knees((0.12 * (1 - up)) * w);
      head.joint.rotation.x += 0.26 * w;
      // At the bottom of the blow the hammer's face stops on the work on her anvil, whose face is 0.44 above the
      // floor (measured in the smithy, against the anvil itself); raised, it is up over her head.
      sweep.grip.set(side * 0.7, 6.8 + 3.8 * up, 3.6 - 2.4 * up);
      // The handle stays in the plane of the swing (straight ahead and up), and the hammer's face (the head's +z)
      // always leads, at right angles to the handle on the side it is swinging toward: raised, the face is to the
      // sky; at the blow the handle is level and the face comes straight down on the anvil. Never rolled sideways.
      sweep.dir.set(0, -0.12 + 0.95 * up, 1 - 1.8 * up).normalize();
      sweep.lead.set(0, -sweep.dir.z, sweep.dir.y);
      sweep.side.crossVectors(sweep.dir, sweep.lead);
      sweep.m.makeBasis(sweep.side, sweep.dir, sweep.lead);
      sweep.want.setFromRotationMatrix(sweep.m);
      carry();
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(-side * 0.5, 4.3, 3.6), sweep.poleL, w);
      return;
    }
    if (act.kind === "stir") {
      // Over the cauldron: both hands on the paddle, its blade down in the pot, going round and round; the body
      // sways with it and the head is bent to the brew.
      const a = (t / STIR.over) * STIR.turns * Math.PI * 2;
      const side = armR.joint.position.x;
      // The paddle is angled out ahead into the pot, not straight down, so its shaft shows between the figure and
      // the brew under a wide hat.
      bow(0.32 * w, 0.12 * Math.sin(a) * w);
      knees(0.1 * w);
      head.joint.rotation.x += 0.3 * w;
      sweep.grip.set(side * 0.2 + 1.3 * Math.cos(a), 5.2, 3.9 + 0.9 * Math.sin(a));
      sweep.dir.set(-0.2 * Math.cos(a), -0.68, 0.72 - 0.12 * Math.sin(a)).normalize();
      wield(w, false);
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.addScaledVector(sweep.dir, -2.6), sweep.poleL, w);
      return;
    }
    if (act.kind === "peer") {
      // Over the chart on her counter: nearly upright (a counter stands high to a figure this size), the glass held
      // out ahead in the right hand and flat over the page a hand's breadth above it, drawn slowly round in loops;
      // the left hand rests on the counter's edge and the head follows the glass.
      const a = (t / PEER.over) * PEER.sweeps * Math.PI * 2;
      const side = armR.joint.position.x;
      bow(0.1 * w, 0.04 * Math.sin(a) * w);
      head.joint.rotation.x += 0.3 * w;
      head.joint.rotation.y += 0.14 * Math.sin(a) * w;
      sweep.grip.set(side * 0.3 + 0.9 * Math.sin(a), 5.0 + 0.2 * Math.sin(2 * a), 3.6 + 0.5 * Math.cos(a));
      sweep.dir.set(0, 0.05, 1).normalize();
      wield(w, true);
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(-side * 0.6, 5.0, 4.6), sweep.poleL, w);
      return;
    }
    if (act.kind === "wave") {
      // The free hand (the left) up beside the head, the elbow out and down, rocked from side to side.
      const up = along(WAVE.up, t);
      const rock = Math.sin(t * 11) * up;
      sweep.grip.copy(armL.joint.position).add(sweep.side.set(2.4 + 0.9 * rock, 4.6, 0.9));
      sweep.lead.set(1, -0.7, 0.1);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      head.joint.rotation.y -= 0.12 * up;
      top.rotation.z -= 0.05 * up;
      return;
    }
    if (act.kind === "cheer") {
      // Both fists flung up in a V, clear of the head, shaken, and a hop or two on bent knees.
      const up = along(CHEER.up, t);
      const hop = Math.max(0, Math.sin((t - 0.2) * 9)) * up;
      const shake = 0.5 * Math.sin(t * 14) * up;
      sweep.lead.set(1, 0, -0.4);
      sweep.grip.copy(armL.joint.position).add(sweep.side.set(4.2, 8 + shake, 1.2));
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      sweep.lead.set(-1, 0, -0.4);
      sweep.grip.copy(armR.joint.position).add(sweep.side.set(-4.2, 8 - shake, 1.2));
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      // Whatever each hand holds stands straight up beside the head, as it would in the torso at rest, not swung
      // over with the arm into the face: the hold undoes the arm's turn.
      for (const [arm, fore, held] of [[armL, foreL, heldL], [armR, foreR, heldR]] as const) {
        sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.quaternion.slerp(sweep.hold, up);
      }
      head.joint.rotation.x -= 0.25 * up;
      knees(0.18 * up * (1 - hop));
      top.position.y += 0.9 * hop;
      return;
    }
    if (act.kind === "dab") {
      const up = along(DAB.up, t);
      bow(0.18 * up, 0.25 * up);
      // The right arm straight up and out, reaching well past where it can go so it is held straight.
      sweep.grip.copy(armR.joint.position).add(sweep.side.set(-8, 6, 2.5));
      sweep.lead.set(0, -1, -0.3);
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      // The left fist across before the chin to the far side, below the brim (the head is too big for an arm across
      // the face), the elbow up and out.
      sweep.grip.set(-2.6, 5.4, 4);
      sweep.lead.set(1, 0.7, 0);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, up);
      // The head tipped a little down and turned toward the crook of the left arm, not into it.
      head.joint.rotation.x += 0.15 * up;
      head.joint.rotation.y += 0.35 * up;
      head.joint.rotation.z -= 0.12 * up;
      // What the flung hand holds points straight on out along the arm's line, past the fist (the line from the
      // shoulder to where the arm reaches); what the other holds stays upright.
      sweep.dir.set(-8, 6, 2.5).normalize();
      sweep.want.setFromUnitVectors(scratch.up, sweep.dir);
      sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
      heldR.joint.quaternion.slerp(sweep.hold, up);
      sweep.hold.copy(armL.joint.quaternion).multiply(foreL.joint.quaternion).invert();
      heldL.joint.quaternion.slerp(sweep.hold, up);
      return;
    }
    if (act.kind === "bow") {
      // The right hand to the chest, the left swept back, and a bend at the waist with the head down.
      const down = along(BOW.down, t);
      bow(0.5 * down, 0);
      head.joint.rotation.x += 0.25 * down;
      sweep.grip.set(0.4, 6.4, 3.1);
      sweep.lead.set(-1, -0.6, 0);
      reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead, down);
      armL.joint.rotation.x += 0.6 * down;
      armL.joint.rotation.z += 0.2 * down;
      return;
    }
    if (act.kind === "breakdance") {
      // Laid back onto the floor as the lying pose is (the front up, the head toward -z), and spun about the middle
      // of the body round the upright: the spin is turned first, about the world's up, over the lie.
      const down = along(BREAK.down, t);
      const tuck = along(BREAK.tuck, t);
      const side = along(BREAK.side, t);
      const k = Math.min(1, Math.max(0, (t - BREAK.spin[0]) / (BREAK.spin[1] - BREAK.spin[0])));
      // On the side the head end is raised off the floor, propped up on the elbow.
      top.rotation.x -= HALF_PI * down - BREAK_LIFT * side;
      top.quaternion.premultiply(spinning.q.setFromAxisAngle(spinning.up, k * BREAK.turns * Math.PI * 2));
      // Rolled a quarter turn about its own length onto the left side (the left, +x, to the floor).
      top.quaternion.multiply(spinning.roll.setFromAxisAngle(spinning.up, HALF_PI * side));
      // Kept where it spins: the middle of the body comes down from where it stands to just off the floor.
      spinning.at.copy(SPIN_AT).applyQuaternion(top.quaternion);
      top.position.set(-spinning.at.x, SPIN_AT.y - (3.4 - BREAK_HIP * side) * down - spinning.at.y, -spinning.at.z);
      // Tucked: the knees drawn right up to the chest, the shins folded under, the arms wrapped round the knees and
      // the head tipped forward.
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.x -= 2.1 * tuck;
      for (const shin of [shinL, shinR]) shin.joint.rotation.x += 2.3 * tuck;
      armL.joint.rotation.x -= 1.1 * tuck;
      armR.joint.rotation.x -= 1.1 * tuck;
      armL.joint.rotation.z -= 0.25 * tuck;
      armR.joint.rotation.z += 0.25 * tuck;
      foreL.joint.rotation.x -= 1.3 * tuck;
      foreR.joint.rotation.x -= 1.3 * tuck;
      head.joint.rotation.x += 0.45 * tuck;
      if (side > 0) {
        // The last pose. The legs out long and a little bent, the top (right) knee drawn forward over the other.
        thighL.joint.rotation.x -= 0.2 * side;
        shinL.joint.rotation.x += 0.3 * side;
        thighR.joint.rotation.x -= 0.75 * side;
        shinR.joint.rotation.x += 0.9 * side;
        // The left elbow on the floor below the shoulder, the fist up under the cheek; the head laid on it.
        sweep.grip.copy(BREAK_FIST);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.lead.copy(BREAK_ELBOW), side);
        head.joint.rotation.z -= 0.3 * side;
        // The right arm flung straight up to the sky (the torso's -x, now that it lies on its left side), and what
        // it holds pointed on out along it.
        sweep.grip.copy(armR.joint.position).add(BREAK_SKY);
        reach(armR.joint, foreR.joint, -elbow, elbow - fist, sweep.grip, sweep.lead.set(0, 0, -1), side);
        sweep.dir.copy(BREAK_SKY).normalize();
        sweep.want.setFromUnitVectors(scratch.up, sweep.dir);
        sweep.hold.copy(armR.joint.quaternion).multiply(foreR.joint.quaternion).invert().multiply(sweep.want);
        heldR.joint.quaternion.slerp(sweep.hold, side);
        sweep.hold.copy(armL.joint.quaternion).multiply(foreL.joint.quaternion).invert();
        heldL.joint.quaternion.slerp(sweep.hold, side);
      }
      return;
    }
    if (act.kind === "runningman") {
      const up = along(RUNNING.up, t);
      const step = t * RUNNING.beat;
      const legs = [
        { thigh: thighL, shin: shinL, foot: footL, u: step % 1 },
        { thigh: thighR, shin: shinR, foot: footR, u: (step + 0.5) % 1 },
      ];
      // How far each foot reaches below the hips; the hips come down to whichever is planted (the longer), so a foot
      // stays on the floor however the legs are split.
      let reachDown = 0;
      let push = 0;
      for (const leg of legs) {
        const a = along(RUNNING.thigh, leg.u) * up;
        const b = along(RUNNING.shin, leg.u) * up;
        leg.thigh.joint.rotation.x += a;
        leg.shin.joint.rotation.x += b;
        // The foot kept flat to the floor.
        leg.foot.joint.rotation.x -= a + b;
        reachDown = Math.max(reachDown, shank * (Math.cos(a) + Math.cos(a + b)));
        push = Math.max(push, along(RUNNING.push, leg.u));
      }
      top.position.y -= (2 * shank - reachDown);
      bow(-0.06 * up, 0);
      // Both arms driven down together as each knee comes up, elbows bent and fists ahead, then brought back up.
      push *= up;
      for (const [arm, fore] of [[armL, foreL], [armR, foreR]] as const) {
        arm.joint.rotation.x -= (1.0 - 0.75 * push) * up;
        fore.joint.rotation.x -= (1.5 - 0.6 * push) * up;
      }
      // Whatever is held stays upright, not swung round with the pumping arms.
      for (const [arm, fore, held] of [[armL, foreL, heldL], [armR, foreR, heldR]] as const) {
        sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.quaternion.slerp(sweep.hold, up);
      }
      return;
    }
    if (act.kind === "floss") {
      const up = along(FLOSS.up, t);
      // Which side the arms are on, -1 (the right) to 1 (the left), snapped to each end rather than swung evenly.
      const ph = t * FLOSS.beat * Math.PI * 2;
      const wave = Math.sin(ph);
      const to = Math.sign(wave) * Math.abs(wave) ** 0.55;
      // Each arm: `u` 0 out at its own side, 1 across the body to the other side. The right arm crosses when the
      // arms go left (at a quarter of each swing), the left arm when they go right (at three quarters). Each arm's
      // crossings take turns in front of the body and behind it, so the arms go round the front once (right, then
      // left) and then round the back. Which way an arm crosses changes only while it is out at its own side.
      for (const [arm, fore, own, u, from] of [[armR, foreR, -1, (1 + to) / 2, -HALF_PI], [armL, foreL, 1, (1 - to) / 2, HALF_PI]] as const) {
        const n = Math.floor((ph - from) / (Math.PI * 2));
        const way = n > 0 && n % 2 === 1 ? -1 : 1;
        const across = Math.min(1, Math.max(0, u / 0.4));
        sweep.grip.set(own * (FLOSS.side - (FLOSS.side + FLOSS.across) * u), -0.6 - 0.6 * u, -0.6 * way + way * (FLOSS.front + 0.6) * across * across * (3 - 2 * across));
        reach(arm.joint, fore.joint, -elbow, elbow - fist, sweep.grip, own < 0 ? sweep.poleR : sweep.poleL, up);
      }
      // The hips thrust out the other way on each beat over feet that stay where they are: the legs slant to carry
      // the hips across (and the hips sink by what that costs), the feet stay flat, and the body leans back from
      // the waist so the shoulders stay over the feet. The bend is in the middle; nothing slides.
      const dx = -FLOSS.hips * to * up;
      const slant = Math.asin(Math.max(-1, Math.min(1, dx / (2 * shank))));
      top.position.x += dx;
      top.position.y -= 2 * shank * (1 - Math.cos(slant));
      for (const thigh of [thighL, thighR]) thigh.joint.rotation.z -= slant;
      for (const foot of [footL, footR]) foot.joint.rotation.z += slant;
      torso.joint.rotation.z += (1.3 * dx) / 6;
      head.joint.rotation.z -= (0.5 * dx) / 6;
      for (const [arm, fore, held] of [[armL, foreL, heldL], [armR, foreR, heldR]] as const) {
        sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.quaternion.slerp(sweep.hold, up);
      }
      return;
    }
    if (act.kind === "dance") {
      // A jig: hopping from foot to foot, each knee lifted in turn, the arms pumping and the body swaying with it.
      const up = along(DANCE.up, t);
      const ph = t * DANCE.beat * Math.PI * 2;
      const side = Math.sin(ph);
      const hop = Math.abs(Math.sin(ph)) * up;
      thighL.joint.rotation.x -= Math.max(0, side) * 1.1 * up;
      shinL.joint.rotation.x += Math.max(0, side) * 1.5 * up;
      thighR.joint.rotation.x -= Math.max(0, -side) * 1.1 * up;
      shinR.joint.rotation.x += Math.max(0, -side) * 1.5 * up;
      top.position.y += 0.7 * hop;
      top.rotation.z += 0.12 * side * up;
      top.rotation.y += 0.25 * Math.sin(ph / 2) * up;
      head.joint.rotation.z -= 0.1 * side * up;
      armL.joint.rotation.z += (1.1 + 0.6 * side) * up;
      armR.joint.rotation.z -= (1.1 - 0.6 * side) * up;
      foreL.joint.rotation.x -= 0.6 * up;
      foreR.joint.rotation.x -= 0.6 * up;
      return;
    }
    if (act.kind === "taunt") {
      // Drawn back for breath, then thrown forward: the chest out, the arms flung wide and up, the head back, the
      // knees planted; held with a shake of the fists, and let go.
      const open = along(TAUNT.spread, t);
      bow(along(TAUNT.lean, t), 0);
      knees(along(TAUNT.crouch, t));
      head.joint.rotation.x += along(TAUNT.head, t);
      const shake = t > TAUNT.roar && t < 0.85 ? Math.sin(t * 42) * 0.08 * open : 0;
      armL.joint.rotation.z += 1.15 * open + shake;
      armR.joint.rotation.z -= 1.15 * open + shake;
      armL.joint.rotation.x -= 0.55 * open;
      armR.joint.rotation.x -= 0.55 * open;
      return;
    }
    if (act.kind === "guard") {
      // Braced: the knees bent, the weight forward, the head down behind the guard; held, then let go.
      const up = along(GUARD.up, t);
      knees(0.32 * up);
      head.joint.rotation.x += 0.14 * up;
      if (shielded) {
        // The shield side leads, and the shield comes up and round before the chest and chin.
        bow(0.16 * up, -0.35 * up);
        head.joint.rotation.y += 0.3 * up;
        sweep.grip.set(1.2, 6.5, 4.2);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, up);
        return;
      }
      bow(0.16 * up, 0.15 * up);
      // No shield: what the right hand holds is laid across the front like a bar, below the chin and tipped
      // forward (clear of the head, however long it is), and the other forearm comes up behind it.
      if (levelsR.length === 0) {
        sweep.grip.set(-1.8, 5.8, 3.6);
        sweep.dir.set(0.8, 0.45, 0.4).normalize();
        wield(up, false);
      }
      if (levels.length === 0) reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(2.0, 6.3, 3.7), sweep.poleL, up);
      return;
    }
    if (act.kind === "cast" && reading && levels.length === 0) {
      // From an open book: the free hand is waved round over the pages, the head bent to them, and then comes
      // forward to point at the mark as the spell leaves. The book stays where it is held.
      const p = along(CAST.point, t);
      bow((0.12 + 0.1 * p) * w, 0.3 * p * w);
      head.joint.rotation.x += 0.18 * (1 - p) * w;
      knees(along(CAST.crouch, t) * 0.6);
      const round = along(CAST.turn, t) * 1.7;
      placeOf(reading, sweep.over, sweep.grip);
      sweep.grip.x += 0.9 * Math.cos(round);
      sweep.grip.z += 0.6 * Math.sin(round);
      sweep.grip.lerp(sweep.dir.set(armL.joint.position.x * 0.62, 5.9, 4.8), p);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
      return;
    }
    if (act.kind === "cast") {
      bow(along(CAST.lean, t), along(CAST.twist, t));
      top.position.y += along(CAST.rise, t);
      knees(along(CAST.crouch, t));
      if (focus) {
        // A focus is not swung: it is lifted high beside the head, trembling as the spell gathers, then brought
        // down before the chest and presented to the mark, upright all the way, the other hand coming up to it.
        const p = along(CAST.point, t);
        const side = armR.joint.position.x;
        const [hx, hy, hz] = [side, 10.4 + 0.1 * Math.sin(t * 46), 1.0];
        sweep.grip.set(hx + (-1.6 - hx) * p, hy + (6.2 - hy) * p, hz + (4.2 - hz) * p);
        sweep.dir.set(0, 1, 0.3 * p).normalize();
        wield(w, false);
        if (levels.length > 0) return;
        armL.joint.rotation.x += along(CAST.off, t) * (1 - p);
        reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip.set(1.5, 5.9, 4.0), sweep.poleL, p * w);
        return;
      }
      // The hand goes round a circle held out to the side and a little forward, clear of the head, what it holds
      // tipped out along the circle and leaning away from the head, then comes down and forward to arm's length,
      // levelled at the mark.
      const turn = along(CAST.turn, t);
      const p = along(CAST.point, t);
      const side = armR.joint.position.x;
      const out = Math.sign(side);
      const [cx, cy, cz] = [side * 1.5 + 0.6 * Math.cos(turn), 8.4, 1.7 + 0.6 * Math.sin(turn)];
      sweep.grip.set(cx + (side * 0.62 - cx) * p, cy + (5.9 - cy) * p, cz + (4.8 - cz) * p);
      sweep.dir.set((0.4 * Math.cos(turn) + 0.75 * out) * (1 - p) + 0.1 * p, 0.8 * (1 - p) + 0.1 * p, (0.45 * Math.sin(turn) + 0.15) * (1 - p) + p).normalize();
      wield();
      if (levels.length === 0) armL.joint.rotation.x += along(CAST.off, t);
      return;
    }
    if (act.kind === "heavy") {
      const twist = along(SWEEP.twist, t);
      bow(along(SWEEP.lean, t), twist);
      stride(along(SWEEP.step, t));
      // The eyes stay on the mark while the body turns under them.
      head.joint.rotation.y -= twist * 0.75;
      knees(along(SWEEP.crouch, t));
      // Which way the weapon points, in the torso's frame, and where the right hand holds it: before the chest,
      // drawn a little toward the side it points.
      const yaw = along(SWEEP.yaw, t);
      const tilt = along(SWEEP.tilt, t);
      sweep.dir.set(-Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt));
      sweep.grip.set(-0.7 * Math.sin(yaw), 4.3, 2.5);
      // The weapon lies along that line with its edge (an axe's blade, a hammer's face) turned level to the way
      // the line sweeps, and kept so all the way round: never rolled over, as the shortest turn from upright
      // would roll it, to face up at the back of the swing and down at the end of it.
      sweep.lead.crossVectors(scratch.up, sweep.dir).normalize();
      if (cuts === "z") sweep.m.makeBasis(sweep.side.crossVectors(sweep.dir, sweep.lead), sweep.dir, sweep.lead);
      else sweep.m.makeBasis(sweep.lead, sweep.dir, sweep.side.crossVectors(sweep.lead, sweep.dir));
      sweep.want.setFromRotationMatrix(sweep.m);
      carry();
      // The other hand, if it carries nothing across the front, takes the haft below the first.
      if (levels.length > 0) return;
      sweep.grip.addScaledVector(sweep.dir, -1);
      reach(armL.joint, foreL.joint, -elbow, elbow - fist, sweep.grip, sweep.poleL, w);
      return;
    }
    const to = (from: number, goal: number) => from + (goal - from) * w;
    const lean = along(k.lean, t);
    const twist = along(k.twist, t);
    bow(lean, twist);
    stride(along(k.step, t));
    top.position.y += along(k.rise, t);
    head.joint.rotation.x -= lean * 0.5;
    head.joint.rotation.y -= twist * 0.6;
    knees(along(k.crouch, t));
    armR.joint.rotation.x = to(armR.joint.rotation.x, along(k.arm, t));
    armR.joint.rotation.z = to(armR.joint.rotation.z, -along(k.out, t));
    foreR.joint.rotation.x = to(foreR.joint.rotation.x, along(k.bend, t));
    // What the hand holds points as the keys say, whatever the arm is doing to carry it there.
    heldR.joint.rotation.x = to(heldR.joint.rotation.x, along(k.blade, t) - (armR.joint.rotation.x + foreR.joint.rotation.x));
    if (act.kind === "twin") {
      // The left hand and its blade do as the right, on their own side.
      armL.joint.rotation.x = to(armL.joint.rotation.x, along(k.arm, t));
      armL.joint.rotation.z = to(armL.joint.rotation.z, along(k.out, t));
      foreL.joint.rotation.x = to(foreL.joint.rotation.x, along(k.bend, t));
      heldL.joint.rotation.x = to(heldL.joint.rotation.x, along(k.blade, t) - (armL.joint.rotation.x + foreL.joint.rotation.x));
      // Tossed: the blades leave the hands, straight up however the arms are turned, spinning a whole turn as
      // they go over, and come back down into them. The eyes go up after them.
      const air = along(TWIN.toss, t) * w;
      const spin = (along(TWIN.spin, t) % (Math.PI * 2)) * w;
      for (const [held, arm, fore] of [[heldR, armR, foreR], [heldL, armL, foreL]]) {
        held.joint.rotation.x += spin;
        level.arm.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
        held.joint.position.add(sweep.dir.set(0, air, 0).applyQuaternion(level.arm));
      }
      head.joint.rotation.x -= 0.3 * Math.min(1, air / 3);
      return;
    }
    // The other arm, if it carries nothing across the front, is thrown back and through for balance.
    if (levels.length === 0) armL.joint.rotation.x += along(k.off, t);
  };
  /** Sat on the floor, `k` of the way down from however it stood (see FLOOR). */
  const floorSit = (k: number) => {
    top.position.y -= (hipY - FLOOR.hips) * k;
    // Each leg out straight ahead and level (the shin in line with the thigh), turned out to its own side.
    for (const [thigh, shin, foot, side] of [[thighL, shinL, footL, 1], [thighR, shinR, footR, -1]] as const) {
      thigh.joint.rotation.x += (-HALF_PI - thigh.joint.rotation.x) * k;
      thigh.joint.rotation.z += (side * FLOOR.spread - thigh.joint.rotation.z) * k;
      shin.joint.rotation.x *= 1 - k;
      foot.joint.rotation.x *= 1 - k;
    }
    torso.joint.rotation.x += FLOOR.lean * k;
    // A hand on each thigh, the elbows out to the sides; what each holds stays upright.
    for (const [arm, fore, held, side] of [[armL, foreL, heldL, 1], [armR, foreR, heldR, -1]] as const) {
      sweep.grip.copy(FLOOR_HAND).setX(FLOOR_HAND.x * side);
      reach(arm.joint, fore.joint, -elbow, elbow - fist, sweep.grip, sweep.lead.set(side, -0.3, 0), k);
      sweep.hold.copy(arm.joint.quaternion).multiply(fore.joint.quaternion).invert();
      held.joint.quaternion.slerp(sweep.hold, k);
    }
  };
  const animate = (a: Anim) => {
    pose(a);
    // A long gun is back at the port unless it is being fired (see blow).
    if (gun?.long) gun.frame.rotation.set(GUN_PORT.pitch, GUN_PORT.yaw, 0);
    if (sidearm) sidearm.visible = !!a.act && DRAWN.has(a.act.kind) && !a.lying && a.sitting === 0 && a.oars < 0;
    if (music) {
      // Back where it is carried (a bell stays in the hand, which the pose has already set), and silent, unless
      // a song is being played (see blow).
      if (music.kind !== "bell") {
        music.joint.position.copy(music.home.pos);
        music.joint.quaternion.copy(music.home.quat);
        music.joint.scale.y = 1;
      }
      if (a.act?.kind !== "play" || a.lying || a.sitting !== 0) music.notes.hide();
    }
    // Both hands on a long haft, unless they have something else to do (seated, down, at a gun's handles, getting up).
    const braced = hafted && levels.length === 0 && !a.lying && !a.getUp && !a.grip && a.sitting === 0 && a.floor === 0 && a.oars < 0;
    if (braced) brace(a.swing);
    if (a.act && !a.lying && a.sitting === 0 && a.floor === 0) blow(a.act, a.scale);
    // A struck pose moves the right arm alone: the left hand keeps to the haft through it.
    if (braced && a.act && HAFT.follows.has(a.act.kind)) offHaft(HAFT.close);
    if (a.floor > 0 && !a.lying && a.sitting === 0) floorSit(a.floor);
    if (strung) {
      // A shot asked for begins now, and plays out on its own clock.
      if (shot.asked) [shot.at, shot.asked] = [a.t, false];
      const since = a.t - shot.at;
      if (since >= 0 && since < SHOT.over && !a.lying && a.sitting === 0) {
        shoot(strung, since);
        return shine(a);
      }
      strung.bow.joint.rotation.set(0, 0, BOW_CANT);
      strung.bow.joint.position.z = BOW_OUT;
      stringTo(strung, 0, true);
    }
    settle();
    steady(a);
    shine(a);
    fume(a);
    trails(a);
  };
  /**
   * A long gun is a two-handed thing: the other hand has it by the barrel, wherever the gun and the body have
   * got to this frame (carried, aimed, kicking, on the march). Not a shield arm, which has its own work, nor at
   * the oars.
   */
  const steady = (a: Anim) => {
    if (!gun?.long || levels.length > 0 || a.lying || a.oars >= 0) return;
    reach(armL.joint, foreL.joint, -elbow, elbow - fist, placeOf(gun.frame, gun.fore, sweep.grip), sweep.poleL, 1);
  };
  /** A shot's flash and smoke, from where the muzzle is and the way it points, in the figure's own frame (see makeSmoke). */
  const fume = (a: Anim) => {
    if (!gun?.smoke) return;
    const since = a.act?.kind === "fire" ? a.act.t - (gun.long ? FIRE.long : FIRE.hand).shot : -1;
    if (since < 0 || a.lying || !top.parent) return gun.smoke.hide();
    placeOf(gun.frame, gun.muzzle, gun.at, top.parent);
    placeOf(gun.frame, gun.ahead, gun.way, top.parent).sub(gun.at).normalize();
    gun.smoke.show(since, gun.at, gun.way);
  };
  /** The motes off what the hand holds, risen from where it is this frame (worked out through the arm, in the torso's frame). */
  const shine = (a: Anim) => {
    if (!glow) return;
    if (a.lying || !heldR.joint.visible) return glow.motes.hide();
    glow.motes.show(a.t, a.act?.kind === "cast" ? a.act.t : -1, placeOf(glow.frame, glow.at, glow.from));
  };
  /** From the shoulder to the knuckles, and from the hip to a knee on the ground. */
  const armLength = -fist + 0.7;
  const kneeling = shank + 0.35;
  /**
   * A stage of getting up (see GetUp), its hips GET_UP_HIPS along the ground. Face down: the hands set flat under
   * the shoulders and the head lifted. On hands and knees: the thighs and arms straight down, the shins along the
   * ground behind. On one knee: the body upright, the right foot planted before it, a hand on that knee.
   */
  const gettingUp = (stage: GetUp) => {
    const grown = top.scale.y;
    if (stage === "front") {
      top.rotation.set(HALF_PI, 0, 0);
      top.position.set(0, 2.2 * grown, (GET_UP_HIPS - hipY) * grown);
      thighL.joint.rotation.set(0, 0, 0.08);
      thighR.joint.rotation.set(0, 0, -0.08);
      shinL.joint.rotation.x = shinR.joint.rotation.x = 0;
      footL.joint.rotation.x = footR.joint.rotation.x = 0.9;
      armL.joint.rotation.set(0.25, 0, 0.55);
      armR.joint.rotation.set(0.25, 0, -0.55);
      foreL.joint.rotation.x = foreR.joint.rotation.x = -1.5;
      head.joint.rotation.x = -0.6;
      return;
    }
    if (stage === "crawl") {
      // Tipped up from flat so both the hands and the knees reach the ground.
      const tilt = Math.acos(Math.max(0.15, Math.min(0.95, (armLength - kneeling) / 5.5)));
      top.rotation.set(tilt, 0, 0);
      top.position.set(0, (kneeling - hipY * Math.cos(tilt)) * grown, (GET_UP_HIPS - hipY * Math.sin(tilt)) * grown);
      thighL.joint.rotation.set(-tilt, 0, 0.1);
      thighR.joint.rotation.set(-tilt, 0, -0.1);
      shinL.joint.rotation.x = shinR.joint.rotation.x = HALF_PI;
      footL.joint.rotation.x = footR.joint.rotation.x = 0.4;
      armL.joint.rotation.set(-tilt, 0, 0.08);
      armR.joint.rotation.set(-tilt, 0, -0.08);
      foreL.joint.rotation.x = foreR.joint.rotation.x = -0.1;
      head.joint.rotation.x = -(HALF_PI - tilt) * 0.5 - 0.3;
      return;
    }
    // On one knee.
    const forward = 0.15;
    top.rotation.set(forward, 0, 0);
    top.position.set(0, (kneeling - hipY) * grown, GET_UP_HIPS * grown);
    thighL.joint.rotation.set(-forward, 0, 0.08);
    shinL.joint.rotation.x = HALF_PI;
    footL.joint.rotation.x = 0.4;
    thighR.joint.rotation.set(-HALF_PI + 0.1 - forward, 0, -0.12);
    shinR.joint.rotation.x = HALF_PI - 0.1;
    footR.joint.rotation.x = -(forward + thighR.joint.rotation.x + shinR.joint.rotation.x);
    armR.joint.rotation.set(-0.55, 0, -0.2);
    foreR.joint.rotation.x = -0.7;
    armL.joint.rotation.set(-0.15, 0, 0.18);
    foreL.joint.rotation.x = -0.35;
    head.joint.rotation.x = -0.1;
  };
  const pose = (a: Anim) => {
    // The waist and the ankles are straight unless a blow bends them (see blow).
    torso.joint.rotation.set(0, 0, 0);
    footL.joint.rotation.set(0, 0, 0);
    footR.joint.rotation.set(0, 0, 0);
    // Set whole every frame: a blow or a shot adds to these, or turns them outright, and must leave nothing behind.
    head.joint.rotation.set(0, 0, 0);
    heldR.joint.position.set(0, fist - elbow, 0);
    heldL.joint.position.set(0, fist - elbow, 0);
    heldR.joint.rotation.set(-(rest.armR + rest.bendR) + rest.tiltR, 0, lean);
    heldL.joint.rotation.set(-(rest.armL + rest.bendL) + rest.tiltL, 0, -lean);
    foreR.joint.rotation.y = rest.twistR;
    foreR.joint.rotation.x = rest.bendR;
    foreL.joint.rotation.x = rest.bendL;
    foreL.joint.rotation.y = rest.twistL;
    if (a.getUp) return gettingUp(a.getUp);

    if (a.lying) {
      // On their back, the head toward -z, centred on where they stood.
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 2.4, 9);
      for (const leg of [thighL, thighR, shinL, shinR]) leg.joint.rotation.x = 0;
      armL.joint.rotation.set(rest.armL, 0, 0.12);
      armR.joint.rotation.set(rest.armR, 0, -0.12);
      head.joint.rotation.x = 0;
      return;
    }
    top.position.set(0, (a.breath + 1) * 0.07, 0);
    top.rotation.set(a.strike * 0.3, 0, 0);
    if (a.sitting > 0) {
      // Thighs out along the seat, a little apart, shins hanging; the free hand forward, as if on the table.
      // Part way there, on the way down onto the seat or up off it, everything is that share of the way.
      const k = a.sitting;
      // Hips down to where a seat is for anyone (longer legs reach further below it).
      top.position.y -= (hipY - 5) * k;
      thighL.joint.rotation.set(-SIT * k, 0, 0.12 * k);
      thighR.joint.rotation.set(-SIT * k, 0, -0.12 * k);
      shinL.joint.rotation.x = shinR.joint.rotation.x = (SIT - 0.1) * k;
      if (a.oars >= 0) {
        // At the oars, facing the bow: both arms reach forward and up to the handles to push the blades back
        // through the water, then come down and back in to lift them out. The body leans into each push.
        const pull = a.oars;
        const forward = -1.12 + pull * 0.6;
        armL.joint.rotation.set(forward, 0, 0.03 + pull * 0.05);
        armR.joint.rotation.set(forward, 0, -0.03 - pull * 0.05);
        // Straight-armed at the oars: the stroke was laid out for arms that reach.
        foreL.joint.rotation.x = foreR.joint.rotation.x = 0;
        top.rotation.x = 0.12 - pull * 0.2;
        head.joint.rotation.x = -top.rotation.x * 0.7 + a.breath * 0.02;
        return;
      }
      // An arm already carried forward (a shield, an instrument) stays as it is; a free one comes up, bent at the elbow.
      const carried = rest.armL + rest.bendL < -0.5;
      const reach = rest.armL + ((carried ? rest.armL : -0.45) - rest.armL) * k;
      const crook = rest.bendL + ((carried ? rest.bendL : -0.95) - rest.bendL) * k;
      heldL.joint.rotation.x = -(reach + crook) + rest.tiltL;
      foreL.joint.rotation.x = crook;
      armL.joint.rotation.set(reach + a.breath * 0.02, 0, 0.1 - 0.05 * k);
      armR.joint.rotation.set(rest.armR, 0, -0.1 - a.breath * 0.015);
      head.joint.rotation.x = a.breath * 0.02;
      return;
    }
    if (a.grip) {
      // Both hands on a handle before them at waist height (a harpoon gun's), standing square behind it, leaning in a
      // little, breathing; what was in hand is put away meanwhile (see `heldAway`).
      thighL.joint.rotation.set(-0.12, 0, 0.06);
      thighR.joint.rotation.set(0.1, 0, -0.06);
      shinL.joint.rotation.x = 0.16;
      shinR.joint.rotation.x = 0.05;
      armL.joint.rotation.set(-0.95 + a.breath * 0.02, 0, -0.18);
      armR.joint.rotation.set(-0.95 - a.breath * 0.02, 0, 0.18);
      foreL.joint.rotation.x = foreR.joint.rotation.x = -0.55;
      top.rotation.x = 0.1;
      head.joint.rotation.x = -0.06 + a.breath * 0.02;
      return;
    }
    thighL.joint.rotation.set(a.swing * 0.8, 0, 0);
    thighR.joint.rotation.set(-a.swing * 0.8, 0, 0);
    // The knee of the leg swinging back bends a little.
    shinL.joint.rotation.x = Math.max(0, a.swing) * 0.6;
    shinR.joint.rotation.x = Math.max(0, -a.swing) * 0.6;
    // An arm carrying a shield or a bow is held where it is on the march; a free one swings.
    const free = levels.length > 0 ? 0.25 : 1;
    armL.joint.rotation.set(rest.armL - a.swing * 0.6 * free, 0, 0.1 + a.breath * 0.015);
    // The elbow of the arm swinging forward bends a little more.
    foreL.joint.rotation.x = rest.bendL - Math.max(0, a.swing) * 0.35 * free;
    // The weapon arm swings less on the march, and comes up and over in an attack, straightening as it comes down.
    armR.joint.rotation.set(rest.armR + a.swing * 0.3 - a.strike * 1.7, 0, -0.1 - a.breath * 0.015);
    foreR.joint.rotation.x = rest.bendR * (1 - 0.55 * a.strike) - Math.max(0, -a.swing) * 0.15;
    head.joint.rotation.x = a.breath * 0.02 - a.strike * 0.15;
  };
  return { torso, head, armR, armL, foreR, foreL, legR, legL, thighR, thighL, shinR, shinL, footR, footL, heldR, heldL, rest, carried: levelsR, shield, across, aloft, string, loose, instrument, plays: () => !!music, emits, before, reads, pair, hafts, focuses, sidearms, cutsAlong, twin: () => paired, armed, fires: () => !!gun, longGun: () => !!gun?.long, animate };
}
export type Biped = ReturnType<typeof biped>;
/** Where the elbow is, below the shoulder. */
export const ELBOW = -2.3;
/** How far an elbow is bent with nothing in the hand: a little, as an arm hangs. */
export const FREE_BEND = -0.25;
/** How far it is bent to carry a weapon: the forearm well forward, the fist closed round the haft. */
export const HELD_BEND = -1.35;
/** And how far back the upper arm is drawn for it, so the hand stays low at the side, clear of the face. */
export const HELD_BACK = 0.3;
/** And a shield: the upper arm a little forward, the elbow well bent, and the forearm turned in across the front of the body. */
const SHIELD_ARM = { arm: -0.2, bend: -1.2, twist: -0.85 };
/** How far the right forearm turns in to carry an open book before the chest. */
const BEFORE_TWIST = 0.8;
/** And a bow, carried across the body: the fist before the belly. */
export const ACROSS_ARM = { arm: -0.05, bend: -1.2, twist: -0.75 };
/**
 * A long haft carried in both hands, in the torso's frame: where the right fist is, the way the haft runs from it, and how
 * far up it the left hand is (`apart`; `close` while a blow has it out at arm's length). `follows`: the acts in which the
 * left hand stays on it; a cast, a cheer or a sweeping blow (which takes it in both hands itself) moves the arms its own way.
 */
const HAFT = {
  right: new THREE.Vector3(-1.9, 2.9, 3.0),
  along: new THREE.Vector3(0.76, 0.64, 0.1),
  apart: 3.9,
  close: 1.4,
  follows: new Set<Act["kind"]>(["strike", "stab", "hit"]),
};
/** A torch held up: the upper arm forward, the forearm raised, the fist out before the shoulder. */
const TORCH_ARM = { arm: -0.55, bend: -1.35, twist: -0.2 };
/** How far a bow carried across the body leans, its upper limb toward the left shoulder, and how far before the fist it is carried. */
export const BOW_CANT = -0.6;
export const BOW_OUT = 0.55;
/** A shot: how far the archer turns side-on to it, how far the string is drawn, and (in seconds) when it is loosed and when the shot is over. */
const SHOT = { turn: 0.9, pull: 1.9, loose: 0.24, over: 0.8 };
/** How long an archer takes to draw before the arrow flies, in seconds: what throws the arrow waits for it (see Figure.loose). */
const BOW_DRAW = SHOT.loose;
/** A bow in the hand, strung: its string in two halves from the tips (`tip`, in the bow's frame) to the nock, and the arrow on it. */
interface Strung {
  bow: Part;
  halves: Part[];
  arrow: Part;
  tip: { x: number; y: number };
}
const ik = { t: new THREE.Vector3(), pole: new THREE.Vector3(), upper: new THREE.Vector3(), fore: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), m: new THREE.Matrix4(), q: new THREE.Quaternion() };
/**
 * Bend an arm (upper arm `arm` hung at `shoulder`, forearm `fore` from its elbow `upper` below, the fist `lower`
 * below that) so its fist reaches `target`, `w` of the way from however it is posed: the elbow kept toward
 * `pole`. All in the frame the shoulder is set in (the torso's). A target out of reach is reached toward.
 */
function reach(arm: THREE.Object3D, fore: THREE.Object3D, upper: number, lower: number, target: THREE.Vector3, pole: THREE.Vector3, w: number) {
  if (w <= 0) return;
  ik.t.copy(target).sub(arm.position);
  const far = Math.min(upper + lower - 0.02, Math.max(Math.abs(upper - lower) + 0.05, ik.t.length()));
  ik.t.normalize();
  const open = Math.acos(Math.min(1, Math.max(-1, (upper * upper + far * far - lower * lower) / (2 * upper * far))));
  ik.pole.copy(pole).addScaledVector(ik.t, -pole.dot(ik.t)).normalize();
  ik.upper.copy(ik.t).multiplyScalar(Math.cos(open)).addScaledVector(ik.pole, Math.sin(open));
  ik.fore.copy(ik.t).multiplyScalar(far).addScaledVector(ik.upper, -upper).normalize();
  const bend = Math.acos(Math.min(1, Math.max(-1, ik.upper.dot(ik.fore))));
  // The upper arm hangs along its own -y, and bends toward its own +z.
  ik.y.copy(ik.upper).negate();
  ik.z.copy(ik.fore).addScaledVector(ik.upper, -ik.fore.dot(ik.upper));
  if (ik.z.lengthSq() < 1e-6) ik.z.copy(ik.pole).negate();
  ik.z.normalize();
  ik.x.crossVectors(ik.y, ik.z);
  arm.quaternion.slerp(ik.q.setFromRotationMatrix(ik.m.makeBasis(ik.x, ik.y, ik.z)), w);
  fore.rotation.x += (-bend - fore.rotation.x) * w;
  fore.rotation.y *= 1 - w;
}
/** Where the knee is, below the hip, and how far a thigh swings forward to sit. */
export const KNEE = -2.5;
const SIT = HALF_PI - 0.08;
/** A leg to draw boxes on in the hip's space: each goes to the thigh or the shin, and one that crosses the knee is cut there. */
export type Limb = ReturnType<typeof limb>;
function limb(thigh: Part, shin: Part) {
  return {
    box(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0) {
      const high = y + h / 2;
      const low = y - h / 2;
      if (low >= KNEE) thigh.box(color, w, h, d, x, y, z);
      else if (high <= KNEE) shin.box(color, w, h, d, x, y - KNEE, z);
      else {
        thigh.box(color, w, high - KNEE, d, x, (high + KNEE) / 2, z);
        shin.box(color, w, KNEE - low, d, x, (KNEE + low) / 2 - KNEE, z);
      }
    },
  };
}
const BOOK_CAST_PACE = 2;
