// Ogre, sea imp, troll and golem.

import * as THREE from "three";
import { Anim, BIPED_GET_UP } from "./acts";
import { strut } from "./beastKit";
import { Biped, ELBOW, biped } from "./biped";
import { Ring, sym } from "./geometry";
import { lowLeg } from "./limbs";
import { GEAR, HALF_PI, OUTLINE, tone } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";
import { Measures, USUAL, edge, setEdge, setM } from "./state";
import { around } from "./torso";

// ---------- giants ----------

/**
 * A big two-legged figure: built on a person's joints with the proportions `measures` (see biped), then
 * the whole of it grown by `grow`. The outline is thinned to match, so it is as fine as anyone else's.
 */
export function giant(top: THREE.Group, parts: Part[], measures: Measures, grow: number, elbow = ELBOW): Biped {
  setM(measures);
  setEdge(edge / grow);
  top.scale.setScalar(grow);
  return biped(top, parts, elbow);
}
/**
 * Stoop a biped forward by `lean` radians at the hips, its head lifted back to look ahead and its arms hanging
 * `reach` further forward than they would: a hulking carriage. Down, it lies flat like anyone.
 */
export function stooped(b: Biped, lean: number, reach: number): (a: Anim) => void {
  return (a) => {
    b.animate(a);
    if (a.lying || a.getUp) {
      b.torso.joint.rotation.x = 0;
      return;
    }
    const k = lean * (1 - a.sitting);
    b.torso.joint.rotation.x += k;
    b.head.joint.rotation.x -= k * 0.9;
    for (const arm of [b.armR, b.armL]) arm.joint.rotation.x -= k + reach;
  };
}
/** A great bare foot, flat on the ground, with three blunt toes (or claws). */
function giantFoot(foot: Part, skin: string, nail: string, w: number, long: number, claws = false) {
  foot.shape(skin, sym([[w, 0, -1.3], [w * 1.1, 0, long * 0.55], [w * 0.8, 0, long], [0, 0, long * 1.08], [w * 0.85, 1.5, -1.05], [w * 0.85, 1.15, long * 0.45], [0, 0.95, long * 0.95], [0, 1.75, -0.85]]));
  for (const x of [-w * 0.55, 0, w * 0.55]) {
    if (claws) foot.shape(nail, [[x - 0.28, 0, long * 0.95], [x + 0.28, 0, long * 0.95], [x, 0.45, long * 0.95], [x, 0, long * 1.35]]);
    else foot.ball(tone(skin, -0.06), 0.42, x, 0.35, long * 0.98, 0, [1, 0.8, 1]);
  }
}
/**
 * An ogre: half again as broad as a brute and a head taller, with a great hanging belly, a small bald head
 * sunk between the shoulders under a heavy brow, tusks up from an underbite, a fur kilt, and an iron-banded
 * club the length of a man.
 */
export function ogre(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.85, girth: 1.4, shoulders: 1.5, hips: 1.3, head: 1 }, 1.3, -2.6);
  const skin = "#b3a46a";
  const dark = tone(skin, -0.12);
  const fur = "#6e4f30";
  const leather = "#5a3d22";
  // Short tree-trunk legs and wide bare feet.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    lowLeg(thigh, shin, skin);
    shin.ball(dark, 0.95, 0, 0.1, 0.55, 0, [1, 0.8, 0.8]);
    giantFoot(foot, skin, GEAR.bone, 1.65, 2.9);
  }
  // The trunk: hips, a belly hanging out in front, a barrel of a chest, shoulders like a yoke and a hump of
  // muscle behind the neck.
  const t = b.torso;
  const trunk: Ring[] = [[-0.8, 4.3, 3.1, 0.2], [0.5, 4.7, 3.7, 0.65], [2, 5, 4, 0.95], [3.5, 5.05, 3.5, 0.55], [4.9, 6.2, 3.1, 0.05], [6, 5.5, 2.8, -0.25], [6.9, 2.9, 2.2, -0.2]];
  t.loft(skin, trunk, 10);
  // A paler belly and a navel.
  t.shape(tone(skin, 0.07), sym([[2.4, 0.6, 4.1], [2.7, 2, 4.6], [2.2, 3.4, 3.9], [0, 0.4, 4.45], [0, 2, 5.05], [0, 3.5, 4.15]]));
  t.ball(dark, 0.32, 0, 1.6, 5.0);
  // The fur kilt, round the hips and over the tops of the thighs, a rawhide belt and a bone toggle.
  t.loft(fur, [[-2.1, 5, 3.9, 0.35], [-0.9, 4.75, 3.75, 0.4], [0.35, 4.85, 3.85, 0.62]], 10);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    const [x, z] = [Math.sin(a) * 5.05, Math.cos(a) * 4.05 + 0.35];
    t.shape(tone(fur, -0.06), [[x * 0.92, -1.9, z * 0.92], [x, -2.1, z], [x * 1.02 + Math.cos(a) * 0.5, -2.75, z * 1.02 - Math.sin(a) * 0.5], [x * 0.94 - Math.cos(a) * 0.5, -2.2, z * 0.94 + Math.sin(a) * 0.5]]);
  }
  t.loft(leather, [around(trunk, 0.3, 0.12, 0.02), around(trunk, 1.0, 0.12, 0.04)], 10);
  t.shape(GEAR.bone, [[-0.9, 0.5, 4.7], [0.9, 0.5, 4.7], [-0.9, 0.9, 4.95], [0.9, 0.9, 4.95], [0, 0.7, 5.25]]);
  // A shaggy pelt slung over one shoulder.
  t.ball(fur, 1.9, 4.9, 5.7, 0, 0, [1.1, 0.65, 1.25]);
  t.ball(tone(fur, 0.06), 1.4, 3.7, 6.3, -0.3, 0, [1.2, 0.5, 1.2]);
  // The head, small for the body, sat low and forward between the shoulders.
  const h = b.head;
  h.joint.position.set(0, 5.7, 1.5);
  const skull: Ring[] = [[0.1, 2.7, 2.45, 0.7], [1.4, 3.05, 2.75, 0.45], [2.9, 2.85, 2.6, 0.1], [4.2, 2.55, 2.4, -0.1], [5, 1.7, 1.65, -0.15], [5.35, 0.6, 0.6, -0.15]];
  h.loft(skin, skull, 8);
  // A heavy brow over little dark eyes, a broad flat nose, and a wide mouth with the lower jaw jutting.
  h.shape(dark, sym([[2.3, 3.3, 2.25], [2.2, 3.85, 2.25], [0.4, 3.45, 2.85], [0.4, 4, 2.75], [1.3, 3.25, 2.95], [0, 3.55, 2.95]]));
  for (const s of [-1, 1]) {
    h.ball(OUTLINE, 0.34, s * 1.0, 2.95, 2.62);
    h.ball("#ffffff", 0.1, s * 1.0 + 0.1, 3.05, 2.9);
  }
  h.shape(dark, sym([[0.8, 1.95, 2.8], [0.45, 2.85, 2.75], [0.7, 2.0, 3.3], [0, 1.95, 3.55], [0, 2.75, 3.15]]));
  h.box(OUTLINE, 2.4, 0.26, 0.3, 0, 1.2, 3.12);
  h.shape(skin, sym([[1.9, 0.15, 2.75], [1.6, 1.05, 3.05], [0, 0.0, 3.25], [0, 1.0, 3.35]]));
  // Tusks up out of the underbite, past the lip.
  for (const s of [-1, 1]) h.shape(GEAR.bone, [[s * 1.0, 0.85, 3.05], [s * 1.45, 0.85, 3.0], [s * 1.2, 0.85, 3.45], [s * 1.35, 2.05, 3.2]]);
  // Small round ears, low on the head, and a topknot tied with a thong.
  for (const s of [-1, 1]) h.ball(tone(skin, -0.05), 0.75, s * 2.85, 2.55, -0.1, 0, [0.5, 1, 0.85]);
  h.ball("#2a1c14", 0.75, 0, 5.4, -0.4, 0, [1, 0.8, 1]);
  h.loft(leather, [[5.85, 0.45, 0.45, -0.4], [6.15, 0.45, 0.45, -0.4]], 6);
  h.shape("#2a1c14", [[-0.35, 6.1, -0.2], [0.35, 6.1, -0.2], [-0.25, 6.1, -0.7], [0.25, 6.1, -0.7], [0, 4.4, -2.3]]);
  // Great arms, a rawhide bracer on each, and fists like buckets.
  for (const arm of [b.armR, b.armL]) {
    arm.loft(skin, [[1, 1.3, 1.3], [0.2, 1.75, 1.75], [-1.3, 1.5, 1.5], [-2.6, 1.2, 1.25], [-3.6, 1.45, 1.45], [-4.7, 1.3, 1.3]], 8);
    arm.loft(leather, [[-4.5, 1.42, 1.42], [-3.4, 1.58, 1.58]], 8);
    arm.ball(skin, 1.35, 0, -5.6, 0.15, 1, [1, 1.05, 1]);
  }
  // A club: a crooked bough, thick at the head, bound with iron and studded.
  const w = b.heldR;
  const wood = "#7a5530";
  w.loft(wood, [[-1.6, 0.5, 0.5], [1.5, 0.6, 0.6], [4.2, 0.95, 0.95, 0.1], [6.8, 1.4, 1.4, 0.2], [8.7, 1.3, 1.3, 0.15], [9.3, 0.7, 0.7, 0.1]], 7);
  w.loft(GEAR.iron, [[6.1, 1.42, 1.42, 0.18], [6.7, 1.5, 1.5, 0.2]], 7);
  for (const [y, a] of [[7.6, 0.4], [7.9, 2.5], [8.1, 4.6], [5.2, 1.5], [5.4, 3.6]] as const) w.cone(GEAR.iron, 0.3, 0.7, Math.sin(a) * 1.35, y, Math.cos(a) * 1.35 + 0.18, 5, [Math.cos(a) * HALF_PI, 0, -Math.sin(a) * HALF_PI]);
  b.rest.armR = -0.1;
  b.rest.bendR = -0.8;
  b.rest.tiltR = 0.75;
  b.rest.armL = -0.15;
  return { parts, animate: stooped(b, 0.18, 0.05), acts: true, getUp: BIPED_GET_UP };
}
/**
 * A Sea Imp (an Acolyte's Call Sea Imp): a small hunched sprite of sea-green skin, a potbelly, big finned ears and a fin
 * down its back, webbed claws and feet, a thin tail ending in a fin that lashes behind it, and wide glowing eyes over a
 * toothy grin. Built on the giant's joints but grown small (it stands about as high as a person's chest, hunched).
 */
export function seaImp(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.7, girth: 1.1, shoulders: 0.9, hips: 0.9, head: 1.15 }, 0.62);
  const skin = "#3fa89a";
  const dark = tone(skin, -0.14);
  const belly = "#a8dcc6";
  const fin = "#2f8f9a";
  const finEdge = "#7fe0d0";
  const claw = "#efe8d2";
  const eye = "#fff27a";
  // Short bowed legs and big webbed feet: three clawed toes with skin between them.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    lowLeg(thigh, shin, skin);
    shin.ball(dark, 0.7, 0, 0.1, 0.4, 0, [1, 0.8, 0.8]);
    giantFoot(foot, skin, claw, 1.2, 2.5, true);
    foot.shape(fin, sym([[1.2, 0.05, 2.3], [0, 0.05, 2.3], [0.6, 0.05, 3.4], [0, 0.05, 3.4]]));
  }
  const t = b.torso;
  // A narrow chest over a round potbelly, hunched.
  const trunk: Ring[] = [[-0.6, 3.2, 2.4, 0.1], [1, 3.9, 3.1, 0.55], [2.6, 3.6, 3, 0.45], [4.4, 3.2, 2.5, 0.1], [6, 2.7, 2.1, -0.1], [6.8, 1.6, 1.4, -0.1]];
  t.loft(skin, trunk, 8);
  t.shape(belly, sym([[2.2, 0.6, 2.9], [2.5, 2.2, 3.4], [1.7, 3.8, 2.8], [0, 0.4, 3.3], [0, 2.2, 3.8], [0, 3.7, 3]]));
  // A fin down its back, a row of spines each shorter than the last, with a pale edge.
  for (const [y, h] of [[6.2, 2.4], [4.6, 2.9], [3, 2.8], [1.4, 2.2]] as const) {
    t.shape(fin, [[-0.25, y, -2.1], [0.25, y, -2.1], [-0.25, y - 1.3, -2.5], [0.25, y - 1.3, -2.5], [0, y + 0.3, -2.1 - h]]);
    t.shape(finEdge, [[-0.12, y + 0.2, -2.15 - h * 0.6], [0.12, y + 0.2, -2.15 - h * 0.6], [0, y + 0.3, -2.1 - h]]);
  }
  // The head, big for the body and pushed forward on a short neck.
  const h = b.head;
  h.joint.position.set(0, 6.2, 1.5);
  h.loft(skin, [[0.1, 2.3, 2.1, 0.7], [1.2, 3.0, 2.7, 0.5], [2.7, 3.1, 2.7, 0.15], [4, 2.5, 2.2, -0.05], [4.8, 1.2, 1.2, -0.1], [5.1, 0.4, 0.4, -0.1]], 8);
  // Great round glowing eyes under a heavy brow, a snub nose, and a wide grin of little teeth.
  for (const s of [-1, 1]) {
    h.shape(dark, [[s * 0.4, 3.9, 2.7], [s * 2.3, 3.5, 2.5], [s * 0.4, 3.45, 2.95], [s * 2.3, 3.0, 2.7]]);
    h.glowBall(eye, 0.7, s * 1.25, 2.95, 2.55);
    h.ball(OUTLINE, 0.26, s * 1.25, 2.95, 3.15);
    h.ball(dark, 0.22, s * 0.35, 1.75, 3.15);
  }
  h.box(OUTLINE, 3, 0.26, 0.3, 0, 1.0, 2.95);
  for (const x of [-1.1, -0.35, 0.4, 1.15]) h.cone(claw, 0.2, 0.55, x, 0.78, 3.02, 4, [Math.PI, 0, 0]);
  // Ears like great fins, out to either side and swept up and back, a pale edge along each, with a crest between.
  for (const s of [-1, 1]) {
    h.shape(fin, [[s * 2.6, 2.1, 0.3], [s * 2.6, 3.7, 0.3], [s * 2.6, 2.1, -0.3], [s * 2.6, 3.7, -0.3], [s * 6.6, 6.2, -0.4], [s * 5.4, 3.0, -0.4]]);
    h.shape(finEdge, [[s * 4.2, 4.6, -0.2], [s * 4.2, 4.8, -0.2], [s * 6.6, 6.2, -0.4], [s * 5.8, 4.6, -0.3]]);
  }
  h.shape(fin, [[-0.25, 4.4, 1.2], [0.25, 4.4, 1.2], [-0.25, 4.6, -1.8], [0.25, 4.6, -1.8], [0, 6.8, -0.5]]);
  // Thin arms to webbed claws, the three fingers spread with skin between.
  for (const arm of [b.armR, b.armL]) {
    arm.loft(skin, [[0.6, 0.95, 0.95], [-1.4, 0.8, 0.8], [-3.2, 0.7, 0.7], [-4.3, 0.85, 0.85]], 6);
    arm.shape(fin, sym([[1.1, -4.2, 0.2], [0, -4.2, 0.2], [1.4, -5.6, 0.9], [0, -5.9, 1.2]]));
    for (const x of [-0.9, 0, 0.9]) strut(arm, claw, [x * 0.5, -4.4, 0.2], [x * 1.1, -6.1, 0.9], 0.28, 0.06, 4);
  }
  // A thin tail with a fin on its end, lashing behind it.
  const tail = new Part(t.joint, 0, 0.4, -2.2);
  parts.push(tail);
  strut(tail, skin, [0, 0, 0], [0, -0.6, -3], 0.8, 0.55);
  strut(tail, skin, [0, -0.6, -3], [0, 0.4, -6], 0.55, 0.3);
  tail.shape(fin, [[-0.2, 0.4, -5.8], [0.2, 0.4, -5.8], [-0.2, -1.4, -7.4], [0.2, -1.4, -7.4], [0, 2.4, -7.6], [-0.2, 0.4, -8.4], [0.2, 0.4, -8.4]]);
  const walk = stooped(b, 0.32, 0.08);
  const animate = (a: Anim) => {
    walk(a);
    // It lashes its tail as it stands, and harder as it goes.
    tail.joint.rotation.set(a.lying ? 0.2 : 0.35 + Math.sin(a.t * 5) * 0.12, a.lying ? 0.4 : Math.sin(a.t * 3.4) * (0.35 + Math.abs(a.swing) * 0.4), 0);
  };
  return { parts, animate, acts: true, getUp: BIPED_GET_UP };
}
/**
 * A troll: tall, gaunt and stooped, its arms hanging to its knees and ending in claws; grey-green hide with
 * moss and stony warts on it, a long drooping nose, small yellow eyes, ears out to the sides and fangs up
 * from the jaw. A ragged hide round its hips and nothing in its hands.
 */
export function troll(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 1.15, girth: 0.9, shoulders: 1.1, hips: 0.95, head: 1 }, 1.18, -3.8);
  const skin = "#7f9474";
  const dark = tone(skin, -0.12);
  const moss = "#4e6a33";
  const wart = "#8d8a7a";
  const hide = "#6b5a3e";
  const nail = "#2f2a24";
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    thigh.loft(skin, [[-2.95, 0.9, 0.95], [-1.4, 1.05, 1.1], [0.2, 1.3, 1.3], [0.85, 0.95, 0.95]], 6);
    // Knobbled knees and stringy shins.
    shin.ball(dark, 0.85, 0, 0, 0.35);
    shin.loft(skin, [[-2.25, 0.75, 0.8], [-1, 0.9, 0.95, -0.1], [0.4, 0.85, 0.9]], 6);
    giantFoot(foot, skin, nail, 1.3, 2.8, true);
  }
  const t = b.torso;
  // A narrow waist, ribs up to a bony chest, and the shoulders high and humped behind.
  const trunk: Ring[] = [[-0.6, 2.75, 1.95], [1, 2.35, 1.7, 0.1], [3, 3.1, 2.2, 0.2], [4.8, 4, 2.4, -0.1], [5.9, 4.7, 2.55, -0.5], [6.7, 3.2, 2.1, -0.45], [7.3, 1.3, 1.2, 0.3]];
  t.loft(skin, trunk, 8);
  for (const y of [2.6, 3.4]) t.shape(dark, sym([[2.4, y, 1.75], [2.4, y + 0.22, 1.8], [1.1, y - 0.35, 2.25], [1.1, y - 0.13, 2.3]]));
  // Moss down its back and over a shoulder, and warts like little stones.
  t.shape(moss, sym([[2.6, 6.4, -2.55], [3.3, 5.5, -2.8], [1.8, 3.2, -2.3], [0, 6.8, -2.6], [0, 3, -2.4], [0, 5, -3.1]]));
  t.ball(moss, 1.2, -3.8, 6.3, -0.3, 0, [1.2, 0.55, 1.4]);
  for (const [x, y, z, r] of [[1.4, 5.6, -2.9, 0.42], [-1.1, 4.4, -2.65, 0.35], [2.2, 4.1, 1.9, 0.3], [-2.9, 5.4, 1.6, 0.34], [0.4, 6.3, -2.8, 0.3]] as const) t.ball(wart, r, x, y, z);
  // A ragged hide about the hips, a flap hanging before and behind.
  t.loft(hide, [[-1.5, 3.05, 2.2, 0.05], [-0.4, 2.95, 2.15], [0.5, 2.7, 2.0, 0.05]], 8);
  for (const s of [-1, 1]) t.shape(tone(hide, -0.05), [[-1.2, -1.2, s * 2.15], [1.2, -1.2, s * 2.15], [-1.1, -1.2, s * 1.9], [1.1, -1.2, s * 1.9], [-0.9, -3.6, s * 2.3], [0.7, -3.9, s * 2.3], [0, -3.4, s * 2.15]]);
  // The head, pushed out ahead on its neck.
  const h = b.head;
  h.joint.position.set(0, 6.7, 1.6);
  const skull: Ring[] = [[0.3, 1.9, 1.8, 0.75], [1.3, 2.55, 2.25, 0.45], [2.9, 2.6, 2.35, 0.05], [4.3, 2.3, 2.2, -0.2], [5.1, 1.45, 1.45, -0.3], [5.45, 0.5, 0.5, -0.3]];
  h.loft(skin, skull, 8);
  // A long nose drooping past the mouth, a ridge of brow, and small yellow eyes under it.
  h.shape(dark, sym([[0.55, 3.35, 2.3], [0.7, 2.4, 2.45], [0.35, 1.6, 3.5], [0, 1.15, 4.35], [0, 3.5, 2.55], [0, 1.9, 4.4]]));
  h.shape(dark, sym([[2.1, 3.65, 1.95], [2.0, 4.05, 1.9], [0.3, 3.75, 2.5], [0.3, 4.15, 2.4], [1.1, 3.55, 2.55]]));
  for (const s of [-1, 1]) h.glowBall("#ffc23a", 0.34, s * 1.05, 3.25, 2.25);
  // A wide slot of a mouth, and fangs up from the jaw.
  h.box(OUTLINE, 2.6, 0.24, 0.3, 0, 0.95, 2.4);
  for (const s of [-1, 1]) h.shape(GEAR.paper, [[s * 0.75, 0.75, 2.35], [s * 1.1, 0.75, 2.3], [s * 0.9, 0.75, 2.7], [s * 0.95, 1.65, 2.45]]);
  // Ears out to the sides and drooping, and a few hanks of mossy hair.
  for (const s of [-1, 1]) h.shape(tone(skin, -0.05), [[s * 2.4, 3.7, 0.2], [s * 2.4, 2.6, 0.2], [s * 2.4, 3.5, -0.6], [s * 4.3, 2.3, -0.9], [s * 4.1, 2.0, -0.7]]);
  for (const [x, z] of [[0, -0.4], [-1.1, -1.2], [1.1, -1.2], [0, -1.9]] as const) h.shape(moss, [[x - 0.45, 5.2, z + 0.3], [x + 0.45, 5.2, z + 0.3], [x, 5.45, z], [x + 0.2 * Math.sign(x || 1), 3.2, z - 1.6]]);
  // Long arms to the knee, knobbed at the elbow, and three-clawed hands.
  for (const arm of [b.armR, b.armL]) {
    arm.loft(skin, [[0.8, 1.05, 1.05], [0.1, 1.2, 1.2], [-1.8, 0.88, 0.92], [-3.4, 0.72, 0.76], [-3.95, 0.9, 0.9], [-5.6, 0.82, 0.84], [-6.7, 0.66, 0.68]], 6);
    arm.ball(wart, 0.32, 0, -3.8, -0.75);
    arm.loft(skin, [[-8.0, 0.65, 0.5, 0.15], [-7.4, 1.05, 0.85, 0.15], [-6.7, 0.75, 0.72]], 6);
    for (const [x, z] of [[-0.55, 0.45], [0, 0.6], [0.55, 0.45]] as const) arm.shape(nail, [[x - 0.2, -7.9, z - 0.2], [x + 0.2, -7.9, z - 0.2], [x, -7.9, z + 0.2], [x, -9.1, z + 0.45]]);
  }
  b.rest.armR = -0.1;
  b.rest.armL = -0.1;
  return { parts, animate: stooped(b, 0.42, 0.1), acts: true, getUp: BIPED_GET_UP };
}
/**
 * A guardian: a golem of sea-worn stone, only roughly a body. A great craggy boulder of a chest, hunched forward,
 * with boulders heaped up over each shoulder; a small blunt block of a head sunk low between them, no face but two
 * slits of cyan light; long arms of stacked stones ending in fists bigger than its head, hanging near the ground;
 * short stumps of legs on slab feet. A seam of cyan light glows out of its chest and along the joins of its stones,
 * and it is crusted with barnacles and patched with weed from the sea.
 */
export function golem(top: THREE.Group): Rig {
  const parts: Part[] = [];
  const b = giant(top, parts, { ...USUAL, legs: 0.8, girth: 1.5, shoulders: 1.7, hips: 1.3, head: 1 }, 1.3, -3.0);
  const stone = "#8b9097";
  const pale = tone(stone, 0.1);
  const dark = tone(stone, -0.14);
  const weed = "#4f6b34";
  const shell = "#e2dccb";
  const glow = "#7fe3ff";
  // Stumps of legs: a block of a thigh, a boulder of a knee, a pillar of a shin, and a slab of a foot.
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]] as const) {
    thigh.loft(stone, [[-2.8, 1.55, 1.6], [-1.2, 1.85, 1.9, 0.1], [0.7, 1.7, 1.75]], 5);
    shin.ball(dark, 1.25, 0, 0.1, 0.35, 0, [1, 0.85, 0.9]);
    shin.loft(stone, [[-2.4, 1.75, 1.8], [-1, 1.55, 1.6], [0.2, 1.3, 1.35]], 5);
    foot.box(dark, 3.6, 1.3, 4.4, 0, 0.6, 0.9);
    foot.box(stone, 3.2, 0.7, 1.6, 0, 1.35, 1.9, [0.25, 0, 0]);
  }
  // The trunk: a craggy boulder, broad and deep, its front pushed out like a cliff.
  const t = b.torso;
  t.loft(stone, [[-0.9, 3.8, 3.0, 0.1], [1, 4.6, 3.5, 0.35], [3.3, 5.6, 3.9, 0.55], [5.3, 6.0, 3.6, 0.2], [6.7, 4.6, 3.0, -0.3], [7.5, 2.4, 2.0, -0.5]], 6);
  // Stones set into it: slabs over the chest and the belly, a great one over the back.
  t.box(pale, 3.6, 2.6, 1.2, -1.6, 4.6, 3.75, [0.1, -0.25, 0.08]);
  t.box(pale, 3.4, 2.4, 1.1, 1.8, 4.4, 3.8, [0.05, 0.3, -0.1]);
  t.box(dark, 4.2, 2.2, 1.0, 0, 1.2, 3.4, [-0.15, 0, 0.05]);
  t.box(dark, 6.4, 4.6, 1.4, 0, 4.5, -3.4, [-0.15, 0, 0.04]);
  // Boulders heaped over each shoulder, and one more across the top of the back.
  for (const s of [-1, 1]) {
    t.ball(stone, 2.5, s * 4.7, 6.6, -0.2, 0, [1, 0.85, 1]);
    t.ball(pale, 1.5, s * 3.4, 7.7, -1.3, 0, [1.1, 0.8, 1]);
  }
  t.ball(dark, 2.0, 0, 7.4, -1.8, 0, [1.4, 0.7, 1]);
  // The seam of light: a core glowing out of a crack in the chest, and thin lines of it along the joins.
  // The core is a piece of its own, riding on the chest, so an effect can find it apart from the seams (Figure.glowAt).
  const gem = new Part(t.skin);
  gem.fluff = true;
  gem.glowTag = "gem";
  parts.push(gem);
  gem.glowBall(glow, 0.85, 0, 4.4, 4.15);
  t.glowBox(glow, 0.22, 2.4, 0.2, 0.05, 3.1, 4.05, [0, 0, 0.25]);
  t.glowBox(glow, 1.8, 0.16, 0.2, -1.3, 4.0, 4.05, [0, 0, -0.35]);
  t.glowBox(glow, 1.5, 0.16, 0.2, 1.3, 5.0, 4.0, [0, 0, 0.3]);
  // From the sea: barnacles crusted over a shoulder and the back, and weed hanging off the other.
  for (const [x, y, z, r] of [[4.2, 7.9, 1.2, 0.42], [5.1, 7.4, 1.6, 0.34], [3.6, 7.0, 2.0, 0.3], [-1.6, 6.2, -3.9, 0.36], [-0.6, 5.4, -4.0, 0.3], [1.4, 3.2, -4.0, 0.32], [-2.8, 1.6, 3.4, 0.3]] as const) {
    t.cone(shell, r, r * 1.1, x, y, z, 6);
  }
  t.ball(weed, 1.4, -4.6, 7.7, 0.3, 0, [1.3, 0.4, 1.3]);
  for (const [x, z] of [[-5.6, 1.2], [-4.8, 1.9], [-3.7, 1.6]] as const) t.shape(weed, [[x - 0.3, 7.6, z], [x + 0.3, 7.6, z], [x, 7.6, z - 0.4], [x + 0.2, 4.6, z + 0.5]]);
  // The head: a small blunt block of stone sunk low and forward between the shoulders, a ledge of brow over two
  // slits of light, and no more face than that.
  const h = b.head;
  h.joint.position.set(0, 6.4, 2.2);
  h.loft(stone, [[0, 1.9, 1.7, 0.2], [1.3, 2.2, 1.9, 0.15], [2.5, 1.9, 1.7, 0], [3.1, 1.1, 1.1, -0.1]], 5);
  h.shape(dark, sym([[2.0, 2.05, 1.5], [2.1, 2.55, 1.4], [0, 2.15, 2.25], [0, 2.7, 2.1], [1.0, 1.9, 2.15]]));
  h.glowTag = "eyes";
  for (const s of [-1, 1]) h.glowBox(glow, 0.8, 0.24, 0.2, s * 0.85, 1.6, 1.98, [0, 0, s * -0.12]);
  // Long arms of stacked stones, the elbows boulders, ending in fists bigger than its head.
  for (const arm of [b.armR, b.armL]) {
    arm.ball(stone, 1.6, 0, -0.4, 0, 0, [1, 1.1, 1]);
    arm.loft(dark, [[-0.6, 1.2, 1.2], [-2.4, 1.0, 1.05]], 5);
    arm.ball(stone, 1.25, 0, -3.0, 0.1, 0, [1, 0.9, 1]);
    arm.loft(stone, [[-3.6, 1.25, 1.3], [-4.6, 1.5, 1.5], [-5.6, 1.3, 1.35]], 5);
    arm.glowBox(glow, 0.15, 0.16, 2.2, 0, -3.0, 0, [0, 0, 0]);
    arm.box(stone, 2.7, 2.6, 2.7, 0, -6.9, 0.25, [0.12, 0.25, 0.05]);
    arm.box(pale, 2.0, 0.9, 1.0, 0, -6.4, 1.6, [0.12, 0.25, 0.05]);
  }
  b.rest.armR = -0.15;
  b.rest.armL = -0.15;
  return { parts, animate: stooped(b, 0.32, 0.12), acts: true, getUp: BIPED_GET_UP };
}
