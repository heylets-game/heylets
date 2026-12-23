// Spiders.

import * as THREE from "three";
import { Anim, FANG, WEB, along } from "./acts";
import { Span, lengthwise, strut } from "./beastKit";
import { Pt, Ring } from "./geometry";
import { ringAt } from "./head";
import { GEAR, tone } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/** A point on a lengthwise loft: `z` along it, `a` radians round it from straight up (toward +x), `by` outside it. */
export function onHide(spans: readonly Span[], z: number, a: number, by = 0): Pt {
  const r = ringAt(spans as readonly Ring[], z);
  return [Math.sin(a) * (r.rx + by), r.dz + Math.cos(a) * (r.rz + by), z];
}
/**
 * A hide over part of a lengthwise loft of `sides` sides (an even number) that swells and narrows along its
 * length, where pelt's one flat-sided piece would let the body show through: between `z0` and `z1`, round it
 * from angle `a0` to `a1` (radians from straight up, toward +x), `by` outside it, a piece to each stretch of
 * the loft and a face to each of its faces. Each piece goes a little way into the body, so a narrow one is still a solid.
 */
function hide(part: Part, color: string, spans: readonly Span[], sides: number, z0: number, z1: number, a0: number, a1: number, by = 0.12) {
  const along = [z0, ...spans.map((s) => s[0]).filter((z) => z > z0 && z < z1), z1];
  const step = (Math.PI * 2) / sides;
  const round = [a0];
  for (let a = (Math.floor(a0 / step) + 0.5) * step; a < a1; a += step) if (a > a0) round.push(a);
  round.push(a1);
  for (let i = 0; i + 1 < along.length; i++) part.shape(color, [along[i], along[i + 1]].flatMap((z) => round.flatMap((a) => [onHide(spans, z, a, by), onHide(spans, z, a, by - 0.4)])));
}
/**
 * A two-boned leg with its knee held high, as a spider's is: how far above level the thigh points and then the
 * shin (radians), for a foot `out` from the hip along the ground and `up` above it (below it: under 0). A foot
 * out of reach is brought in along the same line.
 */
function kneeHigh(out: number, up: number, thigh: number, shin: number): [number, number] {
  const d = Math.min(thigh + shin - 0.01, Math.max(Math.abs(thigh - shin) + 0.01, Math.hypot(out, up)));
  const toFoot = Math.atan2(up, out);
  const e1 = toFoot + Math.acos((thigh * thigh + d * d - shin * shin) / (2 * thigh * d));
  return [e1, Math.atan2(Math.sin(toFoot) * d - Math.sin(e1) * thigh, Math.cos(toFoot) * d - Math.cos(e1) * thigh)];
}
/**
 * A spider's four legs a side, front to back: where the hip is along the body (z, from its middle) and out from
 * it (x), which way the leg points (radians round from straight ahead), how far out its foot stands, and how
 * long it is beside the others. The first and last pairs are the longest.
 */
const SPIDER_LEGS: readonly (readonly [z: number, x: number, yaw: number, reach: number, long: number])[] = [
  [1.9, 1.65, 0.5, 7.4, 1],
  [0.8, 2.1, 1.15, 7, 0.94],
  [-0.3, 2.1, 1.9, 6.6, 0.9],
  [-1.3, 1.7, 2.5, 7.6, 1.04],
];
/** A spider's walk: how far each foot goes fore and aft of where it stands, and how high it is lifted on the way forward. */
const SCUTTLE = { stride: 1.9, lift: 2.2 };
/**
 * A giant hunting spider, eyes toward +z: a low head-and-chest with a cluster of lit eyes, two fangs and two
 * feelers under them, a fat abdomen behind with a marking down its back, and eight legs, each jointed at a knee
 * held high over its body. The legs walk in two sets of four, turn about; each foot is put where it should
 * stand and the leg bent to reach it (see kneeHigh), so the body can sink, sway and lunge over planted feet.
 * `look`: a Giant Spider (`hunter`, three pale diamonds down its back); the Broodmother (`brood`), a little bigger (a
 * boss is drawn larger besides) and much heavier, spined, and an hourglass for its marking; or one of her Spiderlings
 * (`hatchling`), with no marking at all (it is drawn small: WorldRenderer enemySize); or a Huntsman (`huntsman`): flat and
 * slim-bodied, its legs longer and spread far out and banded, mottled rather than marked, with a row of eyes across its brow;
 * or a Spitting Spider (`spitting`): compact, its head-and-chest swollen up into a high dome (it spits from its fangs), a small
 * abdomen behind it, its legs short and banded, pale tan and spotted dark; or a Tarantula (`tarantula`): bigger and far heavier,
 * thick-legged and furred all over (tufts of bristle on its legs, its chest and its abdomen), a band at each knee and a patch on
 * its back in the `mark` colour; or an Orbweaver (`orbweaver`): a mystic, its abdomen a great glossy round orb ringed and lined with
 * glowing runes in the `glow` colour, slender long legs lit at the knee, and a body of deep violet-blue.
 */
export function spider(top: THREE.Group, shell = "#24332b", dark = "#121a16", back = "#3f7d3c", mark = "#dbe6b4", glow = "#9dff5a", look: "hunter" | "brood" | "hatchling" | "huntsman" | "spitting" | "tarantula" | "orbweaver" = "hunter"): Rig {
  const brood = look === "brood";
  const huntsman = look === "huntsman";
  const spitting = look === "spitting";
  const hairy = look === "tarantula";
  const orb = look === "orbweaver";
  /** Banded legs and a mottled back, which a huntsman and a spitting spider share. */
  const mottled = huntsman || spitting;
  /** How flat its body is drawn (1: a hunter's), how far out its legs are spread, and how much longer they are. */
  const [flat, sprawl, lanky] = huntsman ? [0.62, 1.3, 1.18] : spitting ? [1, 0.9, 0.8] : orb ? [1, 1.12, 1.25] : [1, 1, 1];
  const parts: Part[] = [];
  // Modelled at a hound's size, and drawn `k` times that: each part's meshes are scaled, and its joints set as far apart.
  const k = brood ? 1.08 : hairy || orb ? 1.12 : 1;
  const stout = brood ? 1.22 : hairy ? 1.4 : huntsman ? 0.8 : spitting ? 0.85 : orb ? 0.72 : 1;
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const p = (parts[parts.length] = new Part(parent, x * k, y * k, z * k));
    p.skin.scale.setScalar(k);
    return p;
  };
  /** The middle of the head-and-chest, above the ground and ahead of the figure's own middle. */
  const [cy, cz] = [huntsman ? 3.4 : spitting ? 3.9 : 4.2, 1.6];
  const chest = part(top, 0, cy, cz);
  chest.skin.scale.y *= flat;
  // A spitting spider's head-and-chest is swollen, broader and taller than a hunter's.
  if (spitting) chest.skin.scale.multiply(new THREE.Vector3(1.15, 1.4, 1.05));
  // A low shield, widest behind its middle and blunt in front, its back coloured and the plate under it dark.
  const carapace: Span[] = [[-2.7, 1, 0.85, 0.15], [-1.9, 2.1, 1.5, 0.3], [-0.3, 2.65, 1.9, 0.4], [1.1, 2.45, 1.8, 0.3], [2.2, 1.95, 1.5, 0.15], [2.9, 1.45, 1.15, 0.05], [3.2, 0.75, 0.65, 0]];
  lengthwise(chest, shell, carapace, 10);
  hide(chest, back, carapace, 10, -2.1, 1.5, -0.8, 0.8, 0.1);
  hide(chest, dark, carapace, 10, -2.3, 0.3, -0.1, 0.1, 0.18);
  hide(chest, dark, carapace, 10, -2.2, 2.4, Math.PI - 0.8, Math.PI + 0.8, 0.1);
  // The brow the eyes sit in, and the eyes: two great ones in front, one out to each side of them, four small above.
  chest.ball(shell, 1.3, 0, 0.75, 2.05, 1, [1.2, 0.8, 1]);
  for (const s of [-1, 1]) {
    chest.glowBall(glow, 0.46, s * 0.58, 0.72, 3.12);
    chest.glowBall(glow, 0.32, s * 1.36, 0.86, 2.62);
    chest.glowBall(glow, 0.24, s * 0.5, 1.52, 2.55);
    chest.glowBall(glow, 0.22, s * 1.2, 1.42, 1.95);
  }
  // A spitting spider's dome: a high, round swelling over the brow, in its back colour, with dark spots on it.
  if (spitting) {
    chest.ball(back, 1.9, 0, 1.5, 0.4, 1, [1.15, 1, 1.25]);
    for (const [x, y, z, r] of [[-0.9, 3, 0.5, 0.34], [0.8, 3.1, 0.1, 0.3], [0, 3.4, -0.7, 0.36], [-1.2, 2.4, -0.6, 0.28], [1.25, 2.5, -0.5, 0.3]] as const) chest.ball(dark, r, x, y, z);
  }
  // A huntsman's row of eyes across its brow, small and glinting.
  if (huntsman) for (const x of [-1.05, -0.35, 0.35, 1.05]) chest.glowBall(glow, 0.2, x, 1.5, 2.85);
  // The jaws: a stout dark base hung under the eyes, and a long pale fang curving down and in from it.
  const fangs = [-1, 1].map((s) => {
    const jaw = part(chest.joint, s * 0.66, -0.3, 2.7);
    strut(jaw, dark, [0, 0.35, -0.35], [s * 0.08, -1.15, 0.85], 0.68, 0.52, 6);
    jaw.shape(GEAR.bone, [[s * 0.08 - 0.3, -1.2, 0.85], [s * 0.08 + 0.3, -1.2, 0.85], [s * 0.08, -1.2, 1.25], [s * 0.08, -1.2, 0.5], [-s * 0.3, -2.7, 0.8]]);
    return jaw;
  });
  // A feeler either side of them, held out in front and bent down at its tip.
  const feelers = [-1, 1].map((s) => {
    const p = part(chest.joint, s * 1.35, -0.35, 2.3);
    strut(p, shell, [0, 0, 0], [s * 0.55, 0.45, 1.6], 0.44, 0.38, 6);
    p.ball(dark, 0.44, s * 0.55, 0.45, 1.6);
    strut(p, dark, [s * 0.55, 0.45, 1.6], [s * 0.4, -1.2, 2.5], 0.36, 0.2, 6);
    return p;
  });
  // The abdomen, hung from the waist: far bigger than the chest, highest behind its middle, its back coloured.
  const belly = part(chest.joint, 0, 0.2, -2.5);
  belly.skin.scale.y *= flat;
  // Its abdomen is a small one, tucked in behind the swollen chest.
  if (spitting) belly.skin.scale.multiplyScalar(0.68);
  // An orbweaver's is a round ball: each span's rings follow a circle, so it swells to a sphere (a little taller than it is wide) and closes at both ends.
  const ORB = 4.3;
  const ball: Span[] = [-4.1, -3.4, -2.4, -1.2, 0, 1.2, 2.4, 3.4, 4.1].map((d) => {
    const r = Math.sqrt(ORB * ORB - d * d);
    return [-4.7 + d, r * 0.95, r, 1.9] as Span;
  });
  const sac: Span[] = orb ? ball : [[-8.1, 0.7, 0.65, 0.8], [-7.5, 1.8 * stout, 1.6 * stout, 1], [-6.3, 2.9 * stout, 2.6 * stout, 1.35], [-4.5, 3.5 * stout, 3.1 * stout, 1.5], [-2.5, 3.3 * stout, 2.9 * stout, 1.2], [-0.7, 2.3 * stout, 2 * stout, 0.6], [0.4, 0.9, 0.8, 0.1]];
  lengthwise(belly, shell, sac, 10);
  if (orb) {
    // A glossy skin of the lighter back colour over the whole ball, its underside left dark.
    hide(belly, back, sac, 10, -8.5, -0.9, -2.1, 2.1, 0.1);
    hide(belly, dark, sac, 10, -8.3, -1.1, Math.PI - 0.9, Math.PI + 0.9, 0.1);
  } else {
    hide(belly, back, sac, 10, -7.3, -1, -1, 1, 0.12);
    hide(belly, dark, sac, 10, -7, -1.2, Math.PI - 0.7, Math.PI + 0.7, 0.1);
    for (const s of [-1, 1]) belly.ball(dark, 0.42, s * 0.35, 0.6, -8.15);
  }
  /** A patch on the abdomen's back with its corners at (z, angle round): a marking. */
  const patch = (color: string, corners: [number, number][]) => {
    const z = corners.reduce((sum, c) => sum + c[0], 0) / corners.length;
    belly.shape(color, [...corners.map(([cz, a]) => onHide(sac, cz, a, 0.2)), onHide(sac, z, 0, 0.36), onHide(sac, z, 0, -0.7)]);
  };
  /** A fur colour a shade lighter than the body, so the bristles show against it. */
  const fur = tone(shell, 0.1);
  /**
   * Tufts of bristle standing out from a strut from `a` to `b` (in `p`'s own space), `n` along it, each ring of four
   * going out sideways and up and down across it, `len` long, thin and tapering to a point. A general way to give any
   * limb or body a furred look: a spider with `hairy` set wears it on every leg.
   */
  const bristle = (p: Part, a: readonly number[], b: readonly number[], n: number, len: number, color = fur) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const m = Math.hypot(d[1], d[2]) || 1;
    const across = [-d[2] / m, d[1] / m];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const at = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
      // Swept a little toward the tip, as a pelt lies.
      const sweep = [d[0] * 0.04, d[1] * 0.04, d[2] * 0.04];
      for (const [sx, sy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const out = [sx * len, sy * across[0] * len, sy * across[1] * len];
        strut(p, color, at as [number, number, number], [at[0] + out[0] + sweep[0], at[1] + out[1] + sweep[1], at[2] + out[2] + sweep[2]], 0.2 * stout, 0.03, 3);
      }
    }
  };
  if (orb) {
    // Runes in light across the orb: a line of beads down the middle of its back, a ring of them round it, and short strokes either side.
    for (let z = -2.2; z >= -7.4; z -= 0.65) belly.glowBall(glow, 0.2, ...onHide(sac, z, 0, 0.1));
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) if (Math.abs(a - Math.PI) > 0.2) belly.glowBall(glow, 0.17, ...onHide(sac, -4.7, a, 0.1));
    for (const s of [-1, 1]) for (const [z, a] of [[-3.3, 0.55], [-3.7, 0.9], [-4.1, 1.25], [-5.4, 0.55], [-5.8, 0.9], [-6.2, 1.25]] as const) belly.glowBall(glow, 0.15, ...onHide(sac, z, s * a, 0.1));
    // A pale crescent over the chest.
    for (const s of [-1, 1]) chest.glowBall(mark, 0.2, s * 0.5, 1.6, 0.6);
  } else if (hairy) {
    // Furred over the chest and the abdomen: rows of bristle standing up and out from the hide, thickest on the back.
    for (let z = -2.1; z <= 2.6; z += 0.95) for (const a of [-1.5, -0.8, 0, 0.8, 1.5]) strut(chest, fur, onHide(carapace, z, a, -0.25), onHide(carapace, z - 0.25, a, 0.55), 0.2, 0.03, 3);
    for (let z = -7.6; z <= -1; z += 0.9) for (const a of [-2.4, -1.6, -0.8, 0, 0.8, 1.6, 2.4]) strut(belly, fur, onHide(sac, z, a, -0.25), onHide(sac, z - 0.3, a, 0.8), 0.24, 0.03, 3);
    // The reddish patch on its back.
    patch(mark, [[-2.2, -0.5], [-2.2, 0.5], [-4.6, 0.62], [-6.2, 0], [-4.6, -0.62]]);
  } else if (brood) {
    // An hourglass: two wedges, point to point.
    patch(mark, [[-2.3, -0.4], [-2.3, 0.4], [-4.1, -0.07], [-4.1, 0.07]]);
    patch(mark, [[-6.1, -0.44], [-6.1, 0.44], [-4.3, -0.07], [-4.3, 0.07]]);
    // A row of spines down each side of it.
    for (let i = 0; i < 6; i++) {
      const z = -1.5 - i * 1.05;
      for (const s of [-1, 1]) belly.shape(dark, [onHide(sac, z + 0.4, s * 0.8, -0.1), onHide(sac, z - 0.4, s * 0.8, -0.1), onHide(sac, z, s * 0.98, -0.1), onHide(sac, z, s * 0.62, -0.1), onHide(sac, z - 0.7, s * 0.86, 1.3 - Math.abs(i - 2) * 0.16)]);
    }
  } else if (mottled) {
    // Mottled: blotches of the dark and of the pale scattered over the back, none the same.
    ([[-1.6, 0.5, 0.3, dark], [-2.7, -0.55, 0.36, mark], [-3.6, 0.2, 0.3, dark], [-4.4, -0.45, 0.28, dark], [-5.2, 0.5, 0.32, mark], [-6, -0.2, 0.26, dark]] as const).forEach(([z, a, size, color]) =>
      patch(color, [[z + size, a], [z, a + size * 0.7], [z - size, a], [z, a - size * 0.7]]),
    );
  } else if (look === "hunter") {
    // Three pale diamonds down the back, each smaller than the last, a lit speck either side of each.
    ([[-2.5, 1, 0.34], [-4.6, 0.85, 0.3], [-6.3, 0.6, 0.26]] as const).forEach(([z, half, wide]) => {
      patch(mark, [[z + half, 0], [z, wide], [z - half, 0], [z, -wide]]);
      for (const s of [-1, 1]) belly.glowBall(glow, 0.24, ...onHide(sac, z, s * (wide + 0.34), 0.06));
    });
  }
  // The legs. Each is made as it stands (thigh up and out to the knee, shin out and over to a second bend and
  // down to a point), in its own frame: +z out along the ground the way it points, so it lies in y and z.
  const hipY = cy - 0.45;
  const legs = SPIDER_LEGS.flatMap(([z, x0, yaw, reach0, long0], i) =>
    [1, -1].map((s) => {
      // A huntsman's are longer, and set down further out.
      const [x, reach, long] = [x0 * sprawl, reach0 * sprawl, long0 * lanky];
      const [thigh, shin] = [5.4 * long, 9.4 * long];
      const [e1, e2] = kneeHigh(reach, -hipY, thigh, shin);
      const knee = [Math.sin(e1) * thigh, Math.cos(e1) * thigh];
      const foot = [-hipY - knee[0], reach - knee[1]];
      const bend = [foot[0] * 0.44 + (foot[1] / shin) * 2, foot[1] * 0.44 - (foot[0] / shin) * 2];
      const limb = tone(shell, -0.04);
      const upper = part(top, s * x, hipY, cz + z);
      upper.joint.rotation.order = "YXZ";
      strut(upper, limb, [0, 0, 0], [0, knee[0], knee[1]], 0.68 * stout, 0.5 * stout, 6);
      if (hairy) {
        bristle(upper, [0, 0, 0], [0, knee[0], knee[1]], 6, 0.9);
        // A band of the mark colour at the joint, where the thigh meets the shin.
        strut(upper, mark, [0, knee[0] * 0.86, knee[1] * 0.86], [0, knee[0], knee[1]], 0.54 * stout, 0.5 * stout, 6);
      }
      // Banded: a dark ring part-way along the thigh, and another along the shin below.
      if (mottled) strut(upper, dark, [0, knee[0] * 0.55, knee[1] * 0.55], [0, knee[0] * 0.72, knee[1] * 0.72], 0.6 * stout, 0.56 * stout, 6);
      const lower = part(upper.joint, 0, knee[0], knee[1]);
      if (orb) lower.glowBall(glow, 0.8 * stout, 0, 0, 0);
      else lower.ball(hairy ? mark : dark, 0.66 * stout, 0, 0, 0, 1);
      strut(lower, limb, [0, 0, 0], [0, bend[0], bend[1]], 0.5 * stout, 0.4 * stout, 6);
      if (mottled) strut(lower, dark, [0, bend[0] * 0.3, bend[1] * 0.3], [0, bend[0] * 0.55, bend[1] * 0.55], 0.52 * stout, 0.48 * stout, 6);
      if (hairy) {
        bristle(lower, [0, 0, 0], [0, bend[0], bend[1]], 6, 0.75);
        strut(lower, mark, [0, bend[0] * 0.8, bend[1] * 0.8], [0, bend[0], bend[1]], 0.46 * stout, 0.42 * stout, 6);
      }
      lower.ball(hairy ? mark : dark, 0.5 * stout, 0, bend[0], bend[1], 1);
      strut(lower, dark, [0, bend[0], bend[1]], [0, foot[0], foot[1]], 0.38 * stout, 0.07, 6);
      // Where the foot stands, in the figure's space; which of the two sets of four it walks with.
      const stand = new THREE.Vector3(s * (x + Math.sin(yaw) * reach) * k, 0, (cz + z + Math.cos(yaw) * reach) * k);
      return { upper, lower, thigh: thigh * k, shin: shin * k, e1, e2, yaw: s * yaw, stand, first: (i + (s > 0 ? 0 : 1)) % 2 === 0, front: i === 0, pair: i, side: s };
    }),
  );
  /** Bend a leg so its thigh and shin point `e1` and `e2` above level, the leg turned `yaw` round from straight ahead. */
  const set = (leg: (typeof legs)[number], yaw: number, e1: number, e2: number) => {
    leg.upper.joint.rotation.set(leg.e1 - e1, yaw, 0);
    leg.lower.joint.rotation.set(leg.e2 - e2 - (leg.e1 - e1), 0, 0);
  };
  const inTop = new THREE.Matrix4();
  const at = new THREE.Vector3();
  /** Each spider fidgets on its own beat. */
  const quirk = Math.random() * 20;
  /** Where the walk is in its step, -1 to 1 a quarter turn ahead of the swing: above 0 the first set of feet is in the air. */
  let gait = 0;
  let wasAt = -1;
  let wasSwing = 0;
  const animate = (a: Anim) => {
    const dt = wasAt < 0 ? 0 : Math.max(0, a.t - wasAt);
    if (dt > 0) {
      const rate = (a.swing - wasSwing) / dt;
      const want = Math.sign(rate) * Math.sqrt(Math.max(0, 1 - a.swing * a.swing)) * Math.min(1, Math.abs(rate) / 1.5);
      gait += (want - gait) * Math.min(1, dt * 25);
    }
    wasAt = a.t;
    wasSwing = a.swing;
    if (a.lying) {
      // On its back, tail down, its legs drawn up over it and curled in.
      top.rotation.set(0.12, 0, Math.PI);
      top.position.set(0, (cy + 1.7 + 3.1 * stout) * k, 0);
      chest.joint.rotation.set(0, 0, 0);
      belly.joint.rotation.set(0, 0, 0);
      legs.forEach((leg, i) => set(leg, leg.yaw + (i % 2 ? 0.16 : 0), -0.7 - (i % 3) * 0.08, -2.45 - (i % 2) * 0.14));
      fangs.forEach((jaw) => jaw.joint.rotation.set(0.25, 0, 0));
      feelers.forEach((p) => p.joint.rotation.set(0.5, 0, 0));
      return;
    }
    // Its own moves (FANG, WEB) are posed from their keys; anything else it is leant into, rearing and lunging as it strikes.
    const fang = a.act?.kind === "fang" ? a.act.t : -1;
    const web = a.act?.kind === "web" ? a.act.t : -1;
    const rear = fang >= 0 ? along(FANG.rear, fang) : a.strike;
    const arch = web >= 0 ? along(WEB.arch, web) + Math.sin(web * 70) * along(WEB.shake, web) * 0.06 : 0;
    const pitch = web >= 0 ? along(WEB.pitch, web) : 0;
    const sink = web >= 0 ? along(WEB.sink, web) : 0;
    const brace = web >= 0 ? along(WEB.brace, web) : 0;
    const ahead = fang >= 0 ? along(FANG.reach, fang) * 2.8 : a.strike * 2.6;
    const frontUp = fang >= 0 ? along(FANG.legs, fang) : a.strike;
    // Its fangs: spread wide and lifted as it opens them; below 0, driven down and in.
    const gape = fang >= 0 ? along(FANG.gape, fang) : a.strike;
    // The body over its feet: it rises and sinks as it breathes, rides the walk, and on a strike rears and lunges.
    top.rotation.set(-rear * (fang >= 0 ? 0.42 : 0.24) + pitch, a.swing * 0.04, 0);
    top.position.set(Math.sin(a.t * 0.8 + quirk) * 0.14 * k, ((a.breath + 1) * 0.14 + gait * gait * 0.3 + Math.max(0, rear) * (fang >= 0 ? 1.3 : 0.7) + sink) * k, ahead * k);
    chest.joint.rotation.set(0, 0, 0);
    belly.joint.rotation.set(a.breath * 0.035 + Math.max(0, rear) * 0.14 + arch, -a.swing * 0.07, 0);
    fangs.forEach((jaw, i) => jaw.joint.rotation.set(Math.sin(a.t * 2.3 + i * 2 + quirk) * 0.05 - gape * 1.05, 0, (i ? 1 : -1) * gape * (fang >= 0 ? 0.55 : 0.4)));
    feelers.forEach((p, i) => p.joint.rotation.set(Math.sin(a.t * 3.1 + i * 1.7 + quirk) * 0.14 - a.strike * 0.6, 0, 0));
    top.updateMatrix();
    inTop.copy(top.matrix).invert();
    for (const leg of legs) {
      // Its foot: forward through the air and back along the ground, turn about with the other set.
      const step = leg.first ? 1 : -1;
      const lift = Math.max(0, step * gait);
      at.copy(leg.stand);
      at.z += step * a.swing * SCUTTLE.stride * k;
      at.y += lift * SCUTTLE.lift * k;
      if (leg.front) {
        // The first pair: thrown up and wide on a strike; now and then one taps the ground, standing.
        const tap = Math.max(0, Math.sin(a.t * 0.9 + quirk + leg.side) - 0.9) * 10;
        at.y += (frontUp * 9 + tap * 0.9) * k;
        at.x += leg.side * frontUp * (fang >= 0 ? 2.6 : 2) * k;
        at.z += frontUp * 2.2 * k;
      } else if (leg.pair === 1 && fang >= 0) {
        // The second pair is lifted a little with them as it rears.
        at.y += frontUp * 2.5 * k;
      }
      // Braced to throw silk: every foot set out a little wider.
      at.x += leg.side * brace * 0.9 * k;
      at.applyMatrix4(inTop).sub(leg.upper.joint.position);
      const [e1, e2] = kneeHigh(Math.hypot(at.x, at.z), at.y, leg.thigh, leg.shin);
      set(leg, Math.atan2(at.x, at.z), e1, e2);
    }
  };
  // (No mud: slung this low, all of it would be the colour of the ground.)
  return { parts, animate, clean: true, spins: true };
}
