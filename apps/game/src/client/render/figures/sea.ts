// Sea creatures: turtle, snake, monster and squid.

import * as THREE from "three";
import { gaze, rebound, taper, tint, writhe } from "../tentacle";
import { flipperStroke, type DomeRing } from "../shell";
import { chainAlong, ease, spineEnd, travelling, type SpinePt } from "../serpent";
import { Anim, Keys, along } from "./acts";
import { lengthwise, spot, strut } from "./beastKit";
import { Pt, Ring } from "./geometry";
import { GEAR, HALF_PI, OUTLINE, Rot } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/**
 * A Druid's sea turtle, nose toward +z: a sturdy old green turtle under a smooth high dome, dark at its foot and bright at
 * the crown, barnacles crusted on, a pale plastron showing under the rim, broad mottled
 * flippers, and a beaked head on a thick neck with a heavy brow and calm, half-lidded eyes. At rest it breathes slowly,
 * its head easing in and out, a flipper paddling now and then, a slow blink. Over land its flippers crawl in turns, the
 * diagonal pairs together; afloat it rides low and rows with both front flippers in one long stroke. To bite, the neck
 * draws in, shoots out with the beak agape and snaps shut, and comes home; struck, head and flippers pull into the shell
 * and ease out again; down, it tips onto its side, head hanging, eyes shut.
 */
export function seaTurtle(top: THREE.Group): Rig {
  const skin = "#7fa68a";
  const skinDark = "#4c6f5a";
  const belly = "#e0d093";
  const horn = "#c9a95a";
  const seam = "#2f3f1e";
  const barnacle = "#d8d4c4";
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // The pale plastron under the rim, then the dark rim itself, then the dome in two tints, dark at its foot to bright at the crown.
  body.loft(belly, [[1.3, 6.3, 7.4], [2.1, 7.1, 8.2], [2.7, 7, 8.1]], 12);
  const dome: DomeRing[] = [[2.5, 7, 8.1], [4, 6.6, 7.6], [5.6, 5.5, 6.4], [7, 3.9, 4.6], [8, 1.9, 2.3], [8.5, 0.5, 0.6]];
  body.loft(seam, [[2.3, 7.1, 8.2], [3.1, 7.1, 8.2]], 12);
  body.loft(tint("#3b5426", "#4f6d30", 0.5), dome.slice(0, 3).map(([y, rx, rz]): [number, number, number] => [y, rx, rz]), 12);
  body.loft(tint("#4f6d30", "#7d9c45", 0.7), dome.slice(2).map(([y, rx, rz]): [number, number, number] => [y, rx, rz]), 12);
  // Barnacles crusted here and there.
  for (const [x, y, z, r] of [[3.7, 5.2, -2.4, 0.55], [4.1, 4.5, -1.7, 0.4], [-4.3, 4.2, 1.4, 0.5], [-3.8, 5.3, 2.2, 0.35], [1.4, 7.2, -3.4, 0.4], [-1.9, 7.0, -2.8, 0.45], [5.4, 3.3, 3.4, 0.38]]) {
    body.cone(barnacle, r, r * 1.5, x, y, z, 6);
    body.ball(seam, r * 0.4, x, y + r * 0.7, z);
  }

  // The head, out on a thick neck: the neck runs back inside the shell, so drawing the head in hides it there.
  const head = part(top, 0, 3.2, 7.4);
  lengthwise(head, skinDark, [[-5, 1.5, 1.4], [-2, 1.6, 1.45], [0, 1.65, 1.5, 0.05]], 8);
  lengthwise(head, skin, [[0, 1.65, 1.5, 0.05], [1.4, 1.55, 1.4, 0.15], [2.6, 1.3, 1.15, 0.2], [3.4, 0.95, 0.8, 0.15]], 8);
  // A few wrinkles round the neck, a pale throat.
  for (const z of [-0.8, -1.8]) head.ring(skinDark, 1.55, 0.14, 0, 0.05, z, [0, 0, 0]);
  head.ball(tint(skin, belly, 0.55), 1, 0, -1.0, 0.9, 0, [1.1, 0.5, 1.5]);
  // The upper beak, hooked at its tip, and the lower, hinged below it.
  head.ball(horn, 1, 0, 0.05, 3.4, 0, [0.95, 0.65, 1.0]);
  head.cone(horn, 0.5, 0.9, 0, -0.5, 4.15, 5, [Math.PI * 0.8, 0, 0]);
  const jaw = part(head.joint, 0, -0.55, 1.8);
  lengthwise(jaw, tint(horn, belly, 0.35), [[0, 0.95, 0.35], [1.4, 0.8, 0.3], [2.2, 0.45, 0.22]], 6, 0, -0.1, 0);
  // A heavy brow over each eye, calm half-lidded eyes under it, a lid that comes down for a blink.
  const lids = [-1, 1].map((s) => {
    head.box(skinDark, 1.1, 0.45, 1.5, s * 0.95, 0.95, 1.9, [0.12, s * -0.15, s * 0.32]);
    head.ball(OUTLINE, 0.38, s * 1.12, 0.6, 2.05);
    head.glowBall("#f4e8b0", 0.12, s * 1.28, 0.7, 2.3);
    const lid = part(head.joint, s * 1.12, 0.6, 2.05);
    lid.ball(skin, 0.46, 0, 0.25, 0.04, 0, [1, 0.6, 1]);
    return lid;
  });
  for (const s of [-1, 1]) head.ball(OUTLINE, 0.1, s * 0.3, 0.2, 4.1);

  // Four flippers, mottled: hinged at the shoulder, the broad pair in front.
  const flipper = (x: number, z: number, long: number, wide: number) => {
    const side = Math.sign(x);
    const f = part(top, x, 2.8, z);
    f.ball(skin, 1, side * long * 0.8, -0.1, wide * 0.1, 1, [long, 0.4, wide]);
    f.ball(skinDark, 1, side * long * 0.7, -0.45, wide * 0.1, 0, [long * 0.85, 0.2, wide * 0.8]);
    for (const [u, w, r] of [[0.45, 0.3, 0.5], [0.75, -0.25, 0.42], [1.05, 0.2, 0.34], [0.6, -0.5, 0.3]]) {
      spot(f, skinDark, r * wide * 0.6, r * wide * 0.5, 0.2, side * long * u, 0.38, w * wide, [-HALF_PI, 0, 0]);
    }
    f.ball(belly, 0.55, side * long * 1.55, -0.1, wide * 0.15, 0, [0.6, 0.4, 0.5]);
    return { part: f, side, front: z > 0 };
  };
  const flippers = [flipper(6.2, 3.8, 3.4, 1.6), flipper(-6.2, 3.8, 3.4, 1.6), flipper(5.6, -4.8, 2.1, 1.1), flipper(-5.6, -4.8, 2.1, 1.1)];
  // The tail, a short wedge.
  body.cone(skinDark, 0.7, 2.4, 0, 2.3, -8.6, 5, [-HALF_PI, 0, 0]);

  // The bite: draws in, shoots out and holds, comes home; the jaw agape on the way and snapping shut at the full reach.
  const BITE: Keys = [[0, 0], [0.14, -0.35], [0.24, 1], [0.34, 1], [0.7, 0]];
  const JAW: Keys = [[0, 0], [0.12, 0.2], [0.24, 0.8], [0.32, 0], [0.5, 0]];
  const BITE_OVER = 0.7;
  // Struck: everything in at once, a little past, then eased out.
  const TUCK: Keys = [[0, 0], [0.08, 1], [0.4, 0.9], [0.62, -0.1], [0.8, 0]];
  const HIT_OVER = 0.8;
  let prevStrike = 0;
  let biteAt = -9;
  let hitAt = -9;
  let wc = 0;
  let moving = 0;
  let was = -1;
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // A blow it deals begins with the full pulse; one it takes with half (see Figure.strike, Figure.hit).
    if (a.strike > prevStrike + 0.25 && prevStrike < 0.3) {
      if (a.strike > 0.65) biteAt = a.t;
      else hitAt = a.t;
    }
    prevStrike = a.strike;
    const walk = Math.abs(a.swing) > 0.03 ? 1 : 0;
    moving += (walk - moving) * Math.min(1, dt * 6);
    wc += dt * (1.2 + moving * (a.afloat ? 3.2 : 5));
    const down = a.lying ? ease(Number.isFinite(a.fell) ? a.fell : 9, 0, 0.7) : 0;
    const biteS = a.t - biteAt;
    const hitS = a.t - hitAt;
    const biting = !a.lying && biteS >= 0 && biteS < BITE_OVER;
    const reach = biting ? along(BITE, biteS) : 0;
    const jawOpen = biting ? along(JAW, biteS) : 0;
    const tuck = !a.lying && hitS >= 0 && hitS < HIT_OVER ? along(TUCK, hitS) : 0;
    const pulled = Math.max(0, tuck);

    // The shell: breathes slowly, rides low afloat, tips onto its side when down, dips when struck and leans into a bite.
    const rock = a.afloat ? Math.sin(a.t * 1.3) * 0.025 : 0;
    top.rotation.set(-reach * 0.06 + pulled * 0.05, 0, rock + down * 1.38);
    top.position.set(0, (a.afloat ? -0.7 : 0) + (a.breath + 1) * 0.07 - pulled * 0.35 + down * 7.8, reach * 1.2);
    top.scale.set(1, 1 + a.breath * 0.012 - pulled * 0.03, 1);

    // The head: eased in and out a little at rest, shot out to bite, drawn right in when struck, limp when down.
    const bob = a.lying ? 0 : Math.sin(a.t * 0.55) * 0.45 + a.breath * 0.15 + Math.sin(wc * 1.4) * moving * 0.35;
    head.joint.position.set(0, 3.2 - pulled * 0.4 - down * 0.9, 7.4 + bob + reach * 4.2 - pulled * 4.4 + down * 0.8);
    head.joint.rotation.set(-reach * 0.12 + pulled * 0.15 + down * 0.5, Math.sin(a.t * 0.4) * 0.08 * (1 - Math.abs(reach)) * (1 - pulled), 0);
    jaw.joint.rotation.x = 0.04 + jawOpen * 0.55 + pulled * 0.1 + down * 0.25;
    // Blinks every few seconds; lids half down at rest, shut when struck or down.
    const phase = (a.t * 0.23) % 1;
    const blink = phase < 0.03 ? Math.sin((phase / 0.03) * Math.PI) : 0;
    const lidClosed = Math.min(1, 0.32 + blink * 0.7 + pulled * 0.6 + down);
    lids.forEach((l) => l.joint.scale.set(1, Math.max(0.001, lidClosed * 1.9), 1));

    // Flippers. Over land the diagonal pairs go together; afloat the front pair row as one, the rear trailing.
    // At rest a front flipper paddles now and then.
    flippers.forEach((f, i) => {
      const right = f.side > 0;
      const idle = Math.max(0, Math.sin(a.t * (i === 0 ? 0.8 : 0.57) + i * 2)) ** 14;
      let back: number;
      let lift: number;
      if (a.afloat) {
        const st = flipperStroke(wc * 1.2 + (f.front ? 0 : 1.2), true, f.front ? 0.85 : 0.35);
        back = st.back * moving + (f.front ? idle * Math.sin(a.t * 6) * 0.35 : 0);
        lift = st.lift * moving;
      } else {
        const st = flipperStroke(wc + (right === f.front ? 0 : Math.PI), false, f.front ? 0.6 : 0.45);
        back = st.back * moving + (f.front ? idle * 0.5 : 0);
        lift = st.lift * moving + (f.front ? idle * 0.2 : 0);
      }
      // Struck: swept hard back against the shell; down: let drop.
      back = back * (1 - pulled) + pulled * (f.front ? 1.1 : 0.7) + down * 0.2;
      f.part.joint.rotation.set(0, f.side * back, f.side * (lift - 0.1 - pulled * 0.25 - down * 0.35));
      f.part.joint.scale.set(1 - pulled * 0.35, 1, 1 - pulled * 0.2);
    });
  };
  return { parts, animate, ownFall: 0.7 };
}
/**
 * A Druid's sea snake, head toward +z: a banded sea krait, teal with dark rings, its body a chain of tapered segments
 * lying in S-coils along the ground from a paddle-flat tail, the front third reared with a wedge head held over the
 * ground, bright eyes, a flicking forked tongue. A wave runs down it always, quicker as it slithers (quickest over
 * water); to bite it coils slowly back, lunges out to its mark with its jaws wide and a green glint of venom on its
 * fangs, holds, and draws home; struck, it rears back once and settles, writhing a little; down, it goes limp. Its spine is laid out and followed by serpent.ts.
 */
export function seaSnake(top: THREE.Group): Rig {
  const teal = "#2fb3a6";
  const deep = "#0f4a52";
  const ring = "#0c2a31";
  const belly = "#d9f0c8";
  const venomColor = "#7dff4a";
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  /** How many pieces its body is, tail to neck. */
  const N = 18;
  const LEN = 15.5;
  const Z0 = -8.2;
  /** Its girth at `u` along it (0 tail, 1 neck): fine at the tail, thickest past the middle, narrowing into the neck. */
  const girth = (u: number) => 0.36 + 0.7 * ease(u, 0, 0.5) - 0.26 * ease(u, 0.8, 1);
  const segs = Array.from({ length: N }, (_, i) => {
    const u0 = i / N;
    const u1 = (i + 1) / N;
    const seg = part(top, 0, 0, 0);
    // A dark ring every third piece, pale underneath; shaded from a dark tail to a bright head.
    const ringed = i % 3 === 1;
    const base = tint(deep, teal, u0 * 1.1);
    const color = ringed ? tint(ring, deep, u0) : base;
    // One unit long along z, stretched to fit its stretch of the spine each frame.
    strut(seg, color, [0, 0, 0], [0, 0, 1], girth(u0), girth(u1), 7);
    seg.ball(color, girth(u0) * 1.02, 0, 0, 0, 0, [1, 1, 0.8]);
    seg.ball(belly, girth(u0) * 0.5, 0, -girth(u0) * 0.7, 0.4, 0, [1, 0.4, 1.4]);
    seg.skin.scale.y = 0.85;
    return { seg, u0 };
  });
  // The tail's paddle: flat and tall, behind the last piece, edged dark.
  const paddle = part(segs[0].seg.joint, 0, 0, 0);
  paddle.ball(deep, 1, 0, 0, -0.7, 0, [0.14, 1.7, 1.9]);
  paddle.ball(ring, 0.6, 0, 0.1, -1.7, 0, [0.12, 1.5, 1.2]);

  // The head: a wedge of a skull, a pale throat, eyes bright in dark sockets, fangs, and a jaw hinged below it.
  const head = part(top, 0, 0, 0);
  lengthwise(head, tint(deep, teal, 0.9), [[-0.9, 0.75, 0.5, 0], [0.3, 1.15, 0.55, 0.05], [1.5, 0.8, 0.42, 0], [2.3, 0.4, 0.28, -0.05]], 8);
  head.ball(ring, 0.5, 0, 0.5, 0.2, 0, [1.3, 0.3, 2]);
  head.ball("#b43c55", 0.6, 0, -0.38, 1, 0, [1, 0.25, 1.9]);
  for (const side of [-1, 1]) {
    head.ball(ring, 0.36, side * 0.72, 0.28, 0.85, 0, [1, 1, 1.1]);
    head.glowBall("#ffe45c", 0.27, side * 0.78, 0.3, 0.9);
    head.ball(OUTLINE, 0.14, side * 0.9, 0.3, 0.98, 0, [0.4, 1.4, 0.6]);
    head.cone(GEAR.bone, 0.13, 0.8, side * 0.34, -0.6, 1.6, 4, [Math.PI, 0, 0]);
  }
  const jaw = part(head.joint, 0, -0.3, -0.5);
  lengthwise(jaw, belly, [[0, 0.62, 0.2, 0], [1.4, 0.55, 0.18, 0], [2.4, 0.36, 0.14, 0], [3, 0.15, 0.1, 0]], 6);
  for (const side of [-1, 1]) jaw.cone(GEAR.bone, 0.09, 0.45, side * 0.28, 0.35, 2.4, 4);
  // Venom: a green glint at each fang's tip, swelling as it bites.
  const venom = [-1, 1].map((side) => {
    const p = part(head.joint, side * 0.34, -1.05, 1.62);
    p.glowBall(venomColor, 0.24);
    return p;
  });
  // The tongue: a red fork, out and in.
  const tongue = part(head.joint, 0, -0.35, 2.2);
  strut(tongue, "#ff4d4d", [0, 0, 0], [0, 0, 1.3], 0.07, 0.05);
  for (const side of [-1, 1]) strut(tongue, "#ff4d4d", [0, 0, 1.3], [side * 0.28, 0, 1.9], 0.05, 0.02);

  // The bite: drawn slowly back and coiled, a moment held there, out to the full reach (the fangs land), held on, then
  // home; as a fraction of the lunge.
  const BITE_LANDS = 0.76;
  const BITE: Keys = [[0, 0], [0.42, -0.95], [0.58, -1], [BITE_LANDS, 1], [1, 0.92], [1.7, 0]];
  const BITE_OVER = 1.7;
  // Struck: knocked back, a little past rest as it comes home, and still.
  const HURT: Keys = [[0, 0], [0.14, 1], [0.34, 0.85], [0.9, -0.12], [1.2, 0]];
  const HIT_OVER = 1.2;
  /** How far ahead its head is at rest, how high, and how far short of the middle of its mark the bite stops (its own units). */
  const HEAD = { ahead: LEN + Z0 + 2.3, high: 3.9, short: 3.5 };

  let wc = 0;
  let moving = 0;
  let was = -1;
  let prevStrike = 0;
  let biteAt = -9;
  let hitAt = -9;
  const pts: SpinePt[] = Array.from({ length: N + 1 }, () => [0, 0, 0] as SpinePt);
  const joints = segs.map((s) => s.seg.joint);
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // A blow it deals begins with the full pulse; one it takes with half (see Figure.strike, Figure.hit).
    if (a.strike > prevStrike + 0.25 && prevStrike < 0.3) {
      if (a.strike > 0.65) biteAt = a.t;
      else hitAt = a.t;
    }
    prevStrike = a.strike;
    const dead = a.lying;
    const walk = Math.abs(a.swing) > 0.03 ? 1 : 0;
    moving += (walk - moving) * Math.min(1, dt * 5);
    const biteS = a.t - biteAt;
    const hitS = a.t - hitAt;
    const lunge = dead ? 0 : biteS >= 0 && biteS < BITE_OVER ? along(BITE, biteS) : 0;
    const flinch = dead ? 0 : hitS >= 0 && hitS < HIT_OVER ? along(HURT, hitS) : 0;
    const reach = Math.max(0, lunge);
    const coil = Math.max(0, -lunge);
    // Quicker as it goes, quickest over water, and a little as it is hurt. The clock is only ever added to: the wave's
    // speed is never what changes, which would throw the whole body along it at once, further the longer it has lived.
    wc += dt * (1.4 + moving * (3.4 + (a.afloat ? 2 : 0)) + Math.abs(flinch) * 0.7);
    // Out to whoever it bites, and up to them; with nobody told (the figure lab), a plain lunge along the ground.
    const out = a.aim ? Math.min(13, Math.max(4.2, a.aim.across * a.scale - HEAD.ahead - HEAD.short)) : 4.2;
    const rise = a.aim ? Math.min(7, Math.max(2.5, a.aim.up * a.scale * 0.6)) - HEAD.high : -1.4;

    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const front = ease(u, 0.55, 0.95);
      let x: number;
      let y: number;
      let z = Z0 + u * LEN;
      if (dead) {
        // Limp: a loose S on the ground, its front laid down.
        x = Math.sin(u * 8 + 0.6) * 1.7 * (0.4 + 0.6 * ease(u, 0, 0.3));
        y = girth(u) * 0.8;
        z -= front * 1.5;
      } else {
        // Coils lying wide along the ground, narrowing and straightening as it rears and when it strikes.
        const amp = (1.7 + moving * 0.9 + Math.abs(flinch) * 1.1) * (1 - 0.8 * front) * (1 - 0.7 * reach * ease(u, 0.3, 1)) + front * 0.35;
        x = travelling(u, wc, 3.2, 1.35) * amp * (0.35 + 0.65 * ease(u, 0, 0.25));
        // Head sways over the coils.
        x += front * Math.sin(a.t * 1.3) * 0.7;
        y = girth(u) * 0.85 + 3.3 * front + Math.sin(a.t * 1.1 + u * 3) * 0.06 * front;
        // The coil draws it back and up; the lunge throws it forward and down; a hit jerks it back.
        // (The lunge is paid out all along its body, its tail dragged after it, so no one stretch of it is drawn thin.)
        z += (0.2 + 0.8 * ease(u, 0, 0.95)) * reach * out - front * (coil * 2.1 + flinch * 1.8);
        y += front * (coil * 1.5 + reach * rise + Math.abs(flinch) * 0.6) + Math.abs(Math.sin(wc * 2 + u * 6)) * moving * 0.1 * (1 - front);
        // Over water it rides low.
        if (a.afloat) y -= 0.25;
      }
      pts[i][0] = x;
      pts[i][1] = y;
      pts[i][2] = z;
    }
    const lens = chainAlong(joints, pts);
    segs.forEach((s, i) => s.seg.skin.scale.z = lens[i] * 1.14);
    const end = spineEnd(pts);
    head.joint.position.set(...pts[N]);
    head.joint.rotation.order = "YXZ";
    if (dead) {
      head.joint.position.y = 0.75;
      head.joint.rotation.set(0, end.yaw, HALF_PI);
      jaw.joint.rotation.x = 0.35;
      tongue.joint.scale.z = 0.001;
      venom.forEach((v) => v.joint.scale.setScalar(0.001));
      return;
    }
    // Its head tips to look down on what it strikes.
    head.joint.rotation.set(-end.pitch * 0.4 + 0.25 + reach * 0.35 - coil * 0.25 - flinch * 0.3, end.yaw + Math.sin(a.t * 1.7) * 0.08 * (1 - reach), flinch * 0.2);
    // Jaws: shut but for a flick, wide as it bites, gaping as it is struck.
    const gape = reach * 1.0 + coil * 0.2 + Math.abs(flinch) * 0.6;
    jaw.joint.rotation.x = 0.05 + gape;
    // The tongue flicks now and then, and is in as it bites.
    const flick = Math.max(0, Math.sin(a.t * 2.3 + 1)) ** 10;
    tongue.joint.scale.z = Math.max(0.001, (0.1 + flick * (0.9 + 0.3 * Math.sin(a.t * 40))) * (1 - Math.min(1, reach * 2 + gape)));
    const glint = Math.min(1, reach * 1.2 + Math.abs(flinch) * 0.2) ** 1;
    venom.forEach((v) => v.joint.scale.setScalar(Math.max(0.001, glint * (1 + 0.15 * Math.sin(a.t * 30)))));
  };
  return { parts: [...segs.map((s) => s.seg), paddle, head, jaw, ...venom, tongue], animate, ownFall: 0, strikeLands: BITE_LANDS };
}
/**
 * A Warlock's sea monster (Summon Sea Monster), facing +z, heaving up out of a patch of dark water that spreads over
 * all three hexes it stands on: a lumpen, barnacled heap of wet green flesh studded with eyes of every size that glow
 * a sickly green, blink and swivel each on its own, a small toothed mouth low at its front, and a ring of tentacles
 * of every length writhing out over the water, their tips curling and some dripping. Foam and ripples run round the
 * waterline. It heaves as it breathes, lumbers when it moves (it is slow), and to strike two of the tentacles at its
 * front rear back and whip out; struck, it flinches, its eyes screwed shut. Eyes and tentacles are posed by tentacle.ts.
 */
export function seaMonster(top: THREE.Group): Rig {
  const deep = "#0f2a2e";
  const flesh = "#1b4744";
  const rise = "#2f6f62";
  const bright = "#78c4a0";
  const dark = "#0b1a1d";
  const pale = "#a9cdb4";
  const glow = "#c3ff5c";
  const foam = "#dcf1ec";
  const sheen = "#cdeee6";
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  /** How far its water spreads from the middle: the three hexes it stands on. */
  const FOOT = 18;
  /** A direction `axis` is turned to face, as the rotation to draw a piece in. */
  const facing = (axis: Pt, n: Pt): Rot => {
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(...axis), new THREE.Vector3(...n).normalize()));
    return [e.x, e.y, e.z];
  };

  // The water: a slab of dark sea over its whole footprint, its edge ragged with swells, foam in its rim.
  const water = part(top, 0, 0, 0);
  water.loft(deep, [[0, FOOT, FOOT], [1, FOOT, FOOT], [1.25, FOOT * 0.97, FOOT * 0.97]], 18);
  for (let i = 0; i < 11; i++) {
    const a = i * 0.571 + 0.3;
    const r = FOOT * (0.94 + (i % 3) * 0.03);
    water.ball(i % 2 ? deep : "#143638", 3.4 + (i % 4) * 0.7, Math.sin(a) * r, 0.7, Math.cos(a) * r, 1, [1, 0.28, 1]);
    water.ball(foam, 0.9 + (i % 3) * 0.3, Math.sin(a + 0.15) * (r + 1.8), 1.2, Math.cos(a + 0.15) * (r + 1.8), 0, [1.5, 0.35, 1]);
  }
  water.ring(foam, 11.5, 0.35, 0, 1.3, 0, [HALF_PI, 0, 0]);
  // Ripples running out from it, each rising out of the water, spreading, and sinking back (see animate).
  const ripples = [0, 1, 2].map(() => {
    const p = part(top, 0, 0, 0);
    p.ring(foam, FOOT * 0.95, 0.3, 0, 0, 0, [HALF_PI, 0, 0]);
    return p;
  });

  // The body: a lumpy heap, broad at the water and heaped up into a rounded crown.
  const body = part(top, 0, 0.8, 0);
  const SHAPE: readonly Ring[] = [[0, 9.8, 9.2], [2.5, 10.6, 10], [6, 9.6, 8.8], [9.5, 7, 6.6], [12.5, 4.2, 4], [14.2, 1.8, 1.7], [14.8, 0.3, 0.3]];
  body.loft(flesh, SHAPE, 13);
  /** How wide the body is at height `y`, and how steeply it narrows there. */
  const girth = (y: number): [number, number] => {
    for (let i = 1; i < SHAPE.length; i++) {
      if (y <= SHAPE[i][0] || i === SHAPE.length - 1) {
        const [y0, r0] = SHAPE[i - 1];
        const [y1, r1] = SHAPE[i];
        const k = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
        return [(r0 + (r1 - r0) * k) * 0.95, (r0 - r1) / (y1 - y0)];
      }
    }
    return [0, 0];
  };
  /** The point on the body at angle `az` (0 straight ahead) and height `y`, and the way it faces. */
  const onBody = (az: number, y: number): { at: Pt; n: Pt } => {
    const [r, slope] = girth(y);
    return { at: [Math.sin(az) * r, y, Math.cos(az) * r], n: [Math.sin(az), slope, Math.cos(az)] };
  };
  // Lesser swellings heaped on it; the three on its crown breathe on their own (see animate).
  for (const [r, x, y, z] of [[4.6, -6, 3, -3], [4.2, 6.2, 3.4, -4], [3.8, -5.4, 3, 5.2], [3.9, 5.6, 3.1, 5], [3.6, 0.5, 5, -7.4]] as const) body.ball(flesh, r, x, y, z, 1, [1, 0.8, 1]);
  const swells = ([[3.4, 0.5, 11.2, -1.2], [3, -3.2, 9, 3], [3.1, 3.6, 8.6, 2.2]] as const).map(([r, x, y, z], i) => {
    const s = part(body.joint, x, y, z);
    s.ball(i % 2 ? rise : flesh, r, 0, 0, 0, 1, [1, 0.85, 1]);
    return s;
  });
  // The wet shine along its crown, and darker mottling lower down.
  for (let i = 0; i < 9; i++) {
    const { at, n } = onBody(i * 2.3, 8 + (i % 3) * 1.4);
    spot(body, sheen, 1.4 - (i % 3) * 0.3, 0.32, 0.3, at[0] * 1.02, at[1], at[2] * 1.02, facing([0, 0, 1], n));
  }
  for (let i = 0; i < 9; i++) {
    const { at, n } = onBody(i * 2.7 + 0.5, 2 + (i % 4) * 1.5);
    spot(body, dark, 1.6 - (i % 3) * 0.3, 1, 0.4, at[0], at[1], at[2], facing([0, 0, 1], n));
  }
  // Barnacles clustered over it: little pale cones, in threes.
  for (let i = 0; i < 12; i++) {
    const az = i * 2.399 + 0.4;
    const y = 1.5 + ((i * 7) % 11);
    for (let k = 0; k < 3; k++) {
      const { at, n } = onBody(az + k * 0.13, y + (k % 2) * 0.7);
      body.cone(k === 0 ? bright : pale, 0.5 + k * 0.1, 0.7 + (k === 1 ? 0.5 : 0.1), at[0], at[1], at[2], 5, facing([0, 1, 0], n));
    }
  }

  // The mouth: small and low at its front, two lips parting on a dark throat ringed with needle teeth.
  const MOUTH = { y: 3, z: girth(3)[0] - 0.6 };
  const lips: Part[] = [];
  for (const side of [-1, 1]) {
    const lip = part(body.joint, side * 0.4, MOUTH.y, MOUTH.z);
    lip.ball(bright, 1, 0, 0, 0, 1, [0.5, 1.7, 0.7]);
    for (let k = 0; k < 4; k++) lip.cone(GEAR.bone, 0.16, 0.8, -side * 0.4, -1.2 + k * 0.8, 0.2, 3, [0, 0, side * HALF_PI]);
    lips.push(lip);
  }
  body.ball("#05090b", 1.1, 0, MOUTH.y, MOUTH.z - 0.5, 1, [0.8, 1.9, 0.5]);

  // Its eyes: many, of every size, each in its own dark socket, a glowing ball with a slit of a pupil, blinking and
  // looking about on its own (see gaze). [size, angle round, height]
  const EYES: readonly (readonly [number, number, number])[] = [
    [2.1, 0.2, 7.6], [1.4, -0.75, 5.6], [1.2, 0.95, 5.4], [0.9, -0.2, 10.4], [1, 0.7, 9.6], [0.8, -1.3, 8.4], [0.7, 1.6, 7.2], [1.3, 2.2, 6.2],
    [1, -2.1, 7], [0.9, 3, 8.2], [1.5, -2.9, 5.2], [0.6, 2.6, 3.8], [0.7, -1.7, 3.6], [0.55, 1.25, 3.2], [0.5, 0.55, 11.4],
  ];
  const eyes = EYES.map(([r, az, y], i) => {
    const { at, n } = onBody(az, y);
    body.ball("#143634", r * 1.3, at[0] + n[0] * r * 0.1, at[1], at[2] + n[2] * r * 0.1, 1, [1, 1, 0.8]);
    const eye = part(body.joint, at[0] + n[0] * r * 0.4, at[1] + n[1] * r * 0.4, at[2] + n[2] * r * 0.4);
    // Looking out from the heap, the way its surface faces.
    eye.joint.rotation.order = "YXZ";
    eye.joint.rotation.set(-Math.asin(Math.max(-1, Math.min(1, n[1] / Math.hypot(...n)))), Math.atan2(n[0], n[2]), 0);
    // The look and the lid go on a part below it, so they turn and close about the eye's own middle.
    const ball = part(eye.joint, 0, 0, 0);
    ball.glowBall(glow, r);
    ball.ball(OUTLINE, r * 0.6, 0, 0, r * 0.62, 1, [0.24, 1, 0.4]);
    return { ball, phase: i * 1.37 + 0.4, rate: 0.14 + (i % 5) * 0.045, wander: 0.35 + (i % 3) * 0.12 };
  });

  // The tentacles: a ring of them out of the heap's foot, long and short, high and sprawling, each a chain thick at the
  // root and fine at its curling tip, dark at the root and bright at the tip, with suckers down the inside of the curl.
  // The first two, at its front, are the ones it lashes with.
  const ARMS = [
    { a: 0.2, y: 1.8, L: 16, root: 2.1, lean: 1.0, curl: 1.8, speed: 1.4 },
    { a: -0.55, y: 1.8, L: 15, root: 2, lean: 1.05, curl: 1.6, speed: 1.2 },
    { a: 0.95, y: 1.6, L: 13, root: 1.8, lean: 1.2, curl: 2.2, speed: 1.7 },
    { a: -1.4, y: 1.6, L: 14, root: 1.9, lean: 0.65, curl: 2.5, speed: 1.3 },
    { a: 1.8, y: 1.8, L: 12, root: 1.7, lean: 0.55, curl: 2.1, speed: 1.6 },
    { a: -2.1, y: 1.6, L: 17, root: 2, lean: 1.15, curl: 1.4, speed: 1.1 },
    { a: 2.5, y: 1.8, L: 15, root: 1.9, lean: 0.9, curl: 2, speed: 1.5 },
    { a: 3.05, y: 1.8, L: 14, root: 2, lean: 0.5, curl: 2.8, speed: 1.2 },
    { a: -2.8, y: 1.6, L: 13, root: 1.8, lean: 0.85, curl: 1.9, speed: 1.8 },
    { a: 0.55, y: 5.5, L: 9, root: 1.3, lean: 0.4, curl: 2.8, speed: 1.9 },
    { a: -1, y: 6, L: 8, root: 1.2, lean: 0.35, curl: 3, speed: 1.6 },
    { a: 2.1, y: 6.5, L: 10, root: 1.3, lean: 0.4, curl: 2.6, speed: 2 },
    { a: -2.45, y: 5.5, L: 8, root: 1.1, lean: 0.3, curl: 3.2, speed: 1.7 },
  ];
  const N_SEG = 7;
  const arms = ARMS.map((arm, i) => {
    const holder = new THREE.Group();
    // Out of the body at its foot, its own +z pointing out from the middle (a = 0 straight ahead).
    const out = girth(arm.y)[0] * 0.9;
    holder.position.set(Math.sin(arm.a) * out, arm.y + 0.8, Math.cos(arm.a) * out);
    holder.rotation.y = arm.a;
    top.add(holder);
    const len = arm.L / N_SEG;
    const widths = taper(N_SEG, arm.root, 0.28);
    const segs: Part[] = [];
    let parent: THREE.Object3D = holder;
    for (let j = 0; j < N_SEG; j++) {
      const seg = part(parent, 0, j === 0 ? 0 : len, 0);
      const [r0, r1] = widths[j];
      strut(seg, tint(flesh, bright, (j / (N_SEG - 1)) ** 1.3), [0, 0, 0], [0, len * 1.1, 0], r0, r1, 7);
      if (j >= 1) {
        // Suckers on the inside of the curl, and a wet shine on its outer side.
        seg.ball(pale, r0 * 0.32, 0, len * 0.35, -r0 * 0.8, 0, [1, 0.7, 0.6]);
        seg.ball(pale, r0 * 0.26, 0, len * 0.8, -r0 * 0.75, 0, [1, 0.7, 0.6]);
        if (j % 2) seg.ball(sheen, r0 * 0.2, r0 * 0.6, len * 0.5, r0 * 0.55, 0, [0.5, 1.6, 0.5]);
      }
      segs.push(seg);
      parent = seg.joint;
    }
    // Some of them drip from near the tip: a bead that swells, falls, and is gone (see animate).
    const drip = i % 3 === 1 || i === 0 ? part(top, 0, 0, 0) : null;
    drip?.ball("#a6dce6", 0.32, 0, 0, 0, 0, [0.7, 1.3, 0.7]);
    return { ...arm, segs, drip, phase: i * 1.9, front: i < 2 };
  });
  const joints = arms.map((arm) => arm.segs.map((s) => s.joint));

  // Ease in and out of the lash: back first, then out fast and slow home, as a fraction of a lean out to the mark.
  const LASH: Keys = [[0, 0], [0.11, -0.4], [0.27, 1], [0.6, 0.9], [1.1, 0]];
  const LASH_OVER = 1.1;
  const HIT_OVER = 0.6;

  /** The tentacle clock: it runs faster as it moves, and never jumps. */
  let wc = 0;
  /** How far it is lumbering along now, 0 to 1. */
  let moving = 0;
  let was = -1;
  /** How far it has sunk into the ground, dead: 0 as it dies, 1 gone. */
  let sinking = 0;
  let prevStrike = 0;
  let lashAt = -9;
  let hitAt = -9;
  const v = new THREE.Vector3();
  const animate = (a: Anim) => {
    const dt = was < 0 ? 0 : Math.min(0.1, Math.max(0, a.t - was));
    was = a.t;
    // A blow it deals begins with the full pulse; one it takes with half (see Figure.strike, Figure.hit).
    if (a.strike > prevStrike + 0.25 && prevStrike < 0.3) {
      if (a.strike > 0.65) lashAt = a.t;
      else hitAt = a.t;
    }
    prevStrike = a.strike;
    if (a.lying) {
      // Slumped flat, eyes shut, its tentacles limp on the water; dead, it settles down into it over a few seconds.
      sinking = a.down ? Math.min(1, sinking + dt / 3) : 0;
      top.scale.set(1.1, 0.55 * (1 - sinking * 0.9), 1.1);
      top.position.set(0, -sinking * 2, 0);
      body.joint.scale.set(1, 1, 1);
      body.joint.rotation.set(0, 0, 0);
      joints.forEach((js) => js.forEach((j, k) => j.rotation.set(k === 0 ? 1.3 : 0.06, 0, 0)));
      for (const e of eyes) e.ball.skin.scale.set(1, 0.06, 1);
      for (const lip of lips) lip.joint.position.x = Math.sign(lip.joint.position.x) * 0.4;
      for (const arm of arms) if (arm.drip) arm.drip.joint.scale.setScalar(0.001);
      ripples.forEach((r) => r.joint.position.y = -2);
      return;
    }
    sinking = 0;
    const walk = Math.abs(a.swing) > 0.03 ? 1 : 0;
    moving += (walk - moving) * Math.min(1, dt * 4);
    wc += dt * (1 + moving * 0.9);

    // How far each blow is along.
    const lashS = a.t - lashAt;
    const hitS = a.t - hitAt;
    const lashK = (delay: number) => (lashS - delay >= 0 && lashS - delay < LASH_OVER ? along(LASH, lashS - delay) : 0);
    const flinch = hitS >= 0 && hitS < HIT_OVER ? rebound(hitS, 5, 15) : 0;
    const lunge = lashK(0);

    // It heaves as it breathes, its crown swellings each in their own time; lumbering, it rolls from side to side and bobs.
    const b = a.breath;
    body.joint.scale.set(1 + b * 0.025 + flinch * 0.06, 1 - b * 0.035 - Math.max(0, flinch) * 0.16 + Math.max(0, lunge) * 0.05, 1 + b * 0.025 + flinch * 0.06);
    body.joint.rotation.set(0, 0, a.swing * 0.05 * moving);
    top.scale.set(1, 1, 1);
    top.position.set(0, Math.abs(a.swing) * 0.9 * moving, Math.max(0, lunge) * 1.6 + flinch * 1.2);
    swells.forEach((s, i) => {
      const k = Math.sin(a.t * 0.9 + i * 2.1);
      s.joint.scale.set(1 + k * 0.07, 1 + k * 0.12, 1 + k * 0.07);
    });

    // Tentacles: each writhes on its own; two at its front rear back and whip out to strike; a hit curls them all in.
    arms.forEach((arm, i) => {
      const whip = arm.front ? lashK(i * 0.07) : lashK(0) * 0.22;
      writhe(joints[i], {
        t: wc, phase: arm.phase, lean: arm.lean + moving * 0.22 * Math.sin(wc * 2 + arm.phase), curl: arm.curl, speed: arm.speed, whip, reach: arm.front ? 1.0 : arm.lean + 0.25,
        kick: -0.55 * flinch,
      });
    });

    // Drips from their tips: a bead swells, falls and is gone, each on its own beat.
    for (const arm of arms) {
      if (!arm.drip) continue;
      arm.segs[N_SEG - 2].joint.getWorldPosition(v);
      top.worldToLocal(v);
      const k = (a.t * 0.45 + arm.phase * 0.3) % 1;
      const fall = k * k * 9;
      const s = v.y - fall < 1.4 ? 0.001 : Math.min(1, k / 0.15) * Math.min(1, (1 - k) / 0.08 + 0.2);
      arm.drip.joint.position.set(v.x, v.y - fall - 1, v.z);
      arm.drip.joint.scale.setScalar(Math.max(0.001, s));
    }

    // Ripples spreading from it, and the rim of foam breathing.
    ripples.forEach((r, i) => {
      const k = (a.t * 0.3 + i / 3 + Math.max(0, lunge) * 0.1) % 1;
      const rad = 0.55 + k * 0.45;
      r.joint.position.y = 0.3 + 1.2 * Math.sqrt(Math.sin(k * Math.PI));
      r.joint.scale.set(rad, 1, rad);
    });
    water.joint.scale.set(1 + b * 0.01, 1, 1 + b * 0.01);

    // Its eyes blink and look about, each its own way; striking, they narrow and fix on the front; struck, they screw shut.
    eyes.forEach((e) => {
      const g = gaze(a.t, e.phase, e.rate, e.wander);
      const fix = Math.max(0, lunge);
      const lid = Math.max(g.lid, fix * 0.5, hitS >= 0 && hitS < 0.5 ? Math.exp(-hitS * 4) : 0);
      e.ball.joint.rotation.set(g.pitch * (1 - fix), g.yaw * (1 - fix), 0);
      e.ball.skin.scale.set(1, 1 - 0.94 * Math.min(1, lid), 1);
    });
    // Its mouth works as it waits, gapes as it strikes.
    const gape = 0.4 + Math.max(0, lunge) * 0.8 + Math.max(0, Math.sin(a.t * 1.7)) ** 6 * 0.25;
    for (const lip of lips) lip.joint.position.x = Math.sign(lip.joint.position.x) * gape;
  };
  // It slumps and sinks in its own way (`animate`, lying), never thrown about as a ragdoll.
  return { parts, animate, clean: true, ownFall: 0 };
}
/**
 * A spitting squid, up out of the water beside a ship: a tall mantle with fins at its tip, two great eyes at the
 * waterline, and arms curled out round its foot. In the water it rides the swell; aboard, it stands on its arms on
 * the deck (Anim.afloat). It rears back to spit.
 */
export function squid(top: THREE.Group): Rig {
  const skin = "#b8485a";
  const dark = "#7d2a3c";
  const pale = "#e7a2a8";
  const body = new Part(top, 0, 0, 0);
  // The mantle, standing up out of the water and narrowing to a point.
  body.loft(skin, [[0, 3.1, 3.1], [3, 3.6, 3.5], [7.5, 3.2, 3.1], [11.5, 2.2, 2.1], [14.5, 1.1, 1.05], [16, 0.25, 0.25]], 10);
  // Fins at the tip, and dark spots down its back.
  for (const s of [-1, 1]) body.shape(dark, [[0, 11, 0], [s * 3.4, 13.6, 0], [s * 2.6, 15.2, 0], [0, 15.6, 0]], 0, 0, -0.2);
  for (let i = 0; i < 4; i++) spot(body, dark, 0.7 - i * 0.08, 0.2, 0.4, (i % 2 ? 1 : -1) * 0.9, 4.5 + i * 2.4, -2.9);
  // Two great eyes, low on the mantle where it meets the water, and a pale mouth between them.
  for (const s of [-1, 1]) {
    body.ball("#f3ead8", 0.95, s * 1.8, 3, 2.75, 1, [1, 1, 0.6]);
    body.ball(OUTLINE, 0.55, s * 1.85, 3, 3.25, 1, [1, 1, 0.5]);
  }
  body.ball(pale, 0.7, 0, 1.4, 3.1, 1, [1.2, 0.6, 0.6]);
  // Arms curled out round its foot, at the waterline, and two longer tentacles reaching up.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    strut(body, skin, [x * 2.6, 0.6, z * 2.6], [x * 5.6, 0.2, z * 5.6], 0.55);
    strut(body, skin, [x * 5.6, 0.2, z * 5.6], [x * 6.8, 1.4, z * 6.8], 0.4);
  }
  for (const s of [-1, 1]) {
    strut(body, skin, [s * 3, 1.2, 1.4], [s * 6, 7, 2.4], 0.45);
    strut(body, skin, [s * 6, 7, 2.4], [s * 5.2, 9.6, 3.2], 0.35);
    body.ball(pale, 0.7, s * 5.2, 9.6, 3.2, 1, [1, 1.3, 1]);
  }
  const animate = (a: Anim) => {
    if (a.lying) {
      top.rotation.set(0, 0, HALF_PI * 0.9);
      top.position.set(0, -2, 0);
      return;
    }
    // In the water it rides the swell, sunk to its eyes. Come aboard, it stands up on its curled arms on the deck and
    // sways where it stands. Either way it rears back as it spits.
    if (a.afloat) {
      top.rotation.set(-a.strike * 0.35 + Math.sin(a.t * 1.3) * 0.04, 0, Math.sin(a.t * 0.9) * 0.06);
      top.position.set(0, Math.sin(a.t * 1.6) * 0.5 - 1, 0);
    } else {
      top.rotation.set(-a.strike * 0.35 + Math.sin(a.t * 1.1) * 0.03, 0, Math.sin(a.t * 0.8) * 0.05);
      top.position.set(0, Math.abs(Math.sin(a.t * 1.4)) * 0.15, 0);
    }
  };
  return { parts: [body], animate, clean: true };
}
