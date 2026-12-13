// The head: its ring profiles, face, hair, side locks and wizard's beard, and the shape helpers for what sits on it.

import * as THREE from "three";
import { eyePatchOf } from "@heylets/world";
import type { Look } from "../looks";
import { aimDown, hang, plait } from "./braids";
import { EYE_SIZE, inlayPoints, lowEars, lowEyes } from "./eyes";
import { FacePt, faceZ, lowFacePatch, lowFacialHair, lowNose } from "./facial";
import { Ring } from "./geometry";
import { inkPart, section, tattooPart } from "./ink";
import { BIG_HEAD } from "./measures";
import { HALF_PI, OUTLINE, tone } from "./palette";
import { Part } from "./part";
import { castEyes, chosen, extraParts, face, lids, m, mouths, setBeardFront, talkFace } from "./state";

// ---------- low-poly people (see BLOCKY_KEY) ----------

/** The head's outline, ring by ring from the chin up, for each head shape: all about as wide at the top, so hats fit. */
export const HEAD_RINGS: Record<string, Ring[]> = {
  round: [[0.45, 1.6, 1.5, 0.55], [1.5, 2.8, 2.6, 0.25], [3.2, 3.35, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  long: [[-0.35, 1.45, 1.4, 0.6], [1.1, 2.7, 2.55, 0.3], [3.2, 3.3, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  squat: [[1, 2, 1.85, 0.45], [1.8, 3.05, 2.75, 0.2], [3.25, 3.45, 3.1, 0], [4.9, 3.3, 3.02, -0.05], [5.85, 2.45, 2.3, -0.1], [6.3, 1.05, 1.05, -0.1]],
  pointed: [[0.05, 0.55, 0.6, 0.75], [1.3, 2.2, 2.2, 0.4], [3.2, 3.35, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  square: [[0.35, 2.65, 2.15, 0.35], [1.45, 3.2, 2.75, 0.2], [3.2, 3.35, 3.05, 0], [4.9, 3.25, 3, -0.05], [6, 2.4, 2.25, -0.1], [6.45, 1, 1, -0.1]],
  pear: [[0.35, 2.55, 2.2, 0.4], [1.6, 3.6, 2.95, 0.15], [3.2, 3.45, 3.1, 0], [4.9, 2.95, 2.85, -0.05], [6, 2.15, 2.05, -0.1], [6.45, 0.9, 0.9, -0.1]],
};
/** Where the mouth sits for each head shape (a long face has it lower, a squat one higher). */
export const MOUTH_Y: Record<string, number> = { long: 1.15, squat: 1.7 };
/**
 * How far (in radians) what a hand holds leans out from the body: a little for anyone, and more when the head,
 * with its ears and hair, is wider than the shoulders, so a staff held upright passes beside it, not through it.
 */
export function heldLean(shoulderX: number): number {
  const rings = HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
  const k = BIG_HEAD * m.head;
  const half = (Math.max(...rings.map((r) => r[1])) + 0.5) * k;
  // From the hand (about half a unit above the hips) up to the widest of the head.
  const rise = 6 + headLift() + 3.2 * k - 0.5;
  const out = Math.max(0, half + 0.8 - shoulderX);
  return 0.06 + Math.atan2(out, rise);
}
/** How far a head of the chosen shape sits above the usual, on its neck, in the torso's units. */
export function headLift(): number {
  return (chosen ?? face)?.headShape === "long" ? 0.45 : (chosen ?? face)?.headShape === "squat" ? -0.35 : 0;
}
/** A head's half-width, half-depth and forward offset at height `y`, from its rings. */
export function ringAt(rings: readonly Ring[], y: number): { rx: number; rz: number; dz: number } {
  const at = (r: Ring) => ({ rx: r[1], rz: r[2], dz: r[3] ?? 0 });
  if (y <= rings[0][0]) return at(rings[0]);
  for (let i = 0; i + 1 < rings.length; i++) {
    const [y0] = rings[i];
    const [y1] = rings[i + 1];
    if (y <= y1) {
      const t = (y - y0) / (y1 - y0);
      const a = at(rings[i]);
      const b = at(rings[i + 1]);
      return { rx: a.rx + (b.rx - a.rx) * t, rz: a.rz + (b.rz - a.rz) * t, dz: a.dz + (b.dz - a.dz) * t };
    }
  }
  return at(rings[rings.length - 1]);
}
/** How far forward the face is at height `y`: the flat front face of the head's rings. */
export const faceAt = (rings: readonly Ring[], y: number) => {
  const r = ringAt(rings, y);
  return r.rz * Math.cos(Math.PI / 8) + r.dz;
};
/**
 * A low-poly head, in the head's space before its scale: the chosen head shape, eyes, nose and facial hair
 * (or the usual round face, for a stock figure), ears and a cap of hair.
 */
export function lowHead(head: Part, look: Look, asleep: boolean, covered = false) {
  const skin = look.skin;
  const shape = (chosen ?? face)?.headShape ?? "round";
  const rings = HEAD_RINGS[shape] ?? HEAD_RINGS.round;
  head.loft(skin, rings);
  const chinY = rings[0][0];
  const mouthY = MOUTH_Y[shape] ?? 1.45;
  const earX = ringAt(rings, 3).rx * 0.97;
  lowEars(head, tone(skin, -0.05), (chosen ?? face)?.ears ?? "round", earX, covered);
  {
    // The nose on a part of its own, so it can be sized about where it meets the face (it grows out from the face,
    // not off it) and set higher or lower, as the hero chose.
    const k = chosen?.noseSize ?? 1;
    const lift = chosen?.noseLift ?? 0;
    const base = faceAt(rings, 2.3 + lift);
    const nose = new Part(head.joint, 0, 2.3 * (1 - k) + lift, base * (1 - k));
    nose.joint.scale.setScalar(k);
    lowNose(nose, tone(skin, -0.05), chosen?.nose ?? look.nose ?? face?.nose ?? "pointy", base);
    extraParts.push(nose);
  }
  const eyes = chosen?.eyes ?? look.eyes ?? face?.eyes ?? "round";
  if (talkFace && !asleep) {
    // A townsperson's mouth and eyelids move as they talk to you: each is a part of its own on the head.
    const mouth = new Part(head.joint, 0, mouthY, faceAt(rings, mouthY) + 0.03);
    mouth.box(tone(skin, -0.25), 1, 0.24, 0.3);
    extraParts.push(mouth);
    mouths.push(mouth.joint);
    const [rx, ry] = EYE_SIZE[eyes] ?? EYE_SIZE.round;
    for (const s of [-1, 1]) {
      // Laid on the face like the eye itself (an inlay, no outline), just over it and a little larger: skin, with
      // the shut eye's lash line across it, as a sleeper's.
      const x = s * (eyes === "beady" ? 1.05 : 1.15);
      const y = 3.05 + (eyes === "big" ? 0.05 : 0);
      const lid = new Part(head.joint);
      lid.inlay(skin, inlayPoints(rings, x, y, rx + 0.09, ry + 0.09, 0.13));
      lid.inlay(OUTLINE, inlayPoints(rings, x, y - 0.1, 0.5, 0.09, 0.15, (px, py) => py + 0.16 * ((px - x) / 0.5) ** 2));
      lid.joint.visible = false;
      extraParts.push(lid);
      lids.push(lid.joint);
    }
  } else head.box(tone(skin, -0.25), 1, 0.24, 0.3, 0, mouthY, faceAt(rings, mouthY) + 0.03);
  lowEyes(head, look.hair, eyes, asleep, rings, chosen?.hairStyle === "bald", chosen?.eyeColor, skin, chosen?.brows, eyePatchOf(chosen));
  if (look.glowEyes && !asleep) {
    // Alight over the eyes the face has: a glow in each (not under a patch). For a look whose eyes light only with
    // a spell, each is a part of its own, swelled and shrunk as the spell is cast (see castEyes).
    const patch = eyePatchOf(chosen);
    for (const s of [-1, 1]) {
      if ((patch === "right" && s < 0) || (patch === "left" && s > 0)) continue;
      const x = s * 1.15;
      const z = faceZ(rings, x, 3.05) + 0.12;
      if (look.glowOnCast) {
        const eye = new Part(head.joint, x, 3.05, z);
        eye.glowBall(look.glowEyes, 0.36);
        extraParts.push(eye);
        castEyes.push(eye.joint);
      } else head.glowBall(look.glowEyes, 0.36, x, 3.05, z);
    }
  }
  if (look.mask) {
    // A scarf pulled up over the mouth and the nose, a little loose, gathered under the chin.
    const r = (y: number, by: number): Ring => {
      const at = ringAt(rings, y);
      return [y, at.rx + by, at.rz + by, at.dz + by * 0.6];
    };
    head.loft(look.mask, [r(chinY + 0.15, 0.1), r(1.2, 0.13), r(2, 0.24), r(2.5, 0.14)], 10);
    head.loft(tone(look.mask, -0.12), [r(2.4, 0.16), r(2.56, 0.16)], 10);
  }
  lowHair(head, look.hair, chosen?.hairStyle ?? look.hairStyle ?? face?.hairStyle ?? "short", rings, covered);
  if (look.bandana) {
    // A cloth band round the brow, knotted behind with two short tails.
    head.loft(look.bandana, fitted([[3.85, 3.86, 3.56], [4.5, 3.89, 3.59]]), 10);
    const d = headDelta(4.2);
    const back = d.dz - d.rz;
    head.ball(tone(look.bandana, -0.1), 0.45, 0, 4.15, -3.6 + back, 0);
    for (const s of [-1, 1]) head.shape(look.bandana, [[s * 0.1, 4.2, -3.6 + back], [s * 0.45, 4.2, -3.7 + back], [s * 1.1, 2.7, -3.85 + back], [s * 1.5, 2.85, -3.85 + back]]);
  }
  if (look.loupe) {
    // A jeweller's loupe: a leather band round the brow, and hung from it over one eye a short brass tube, wider at
    // the eye than at its end, with a glass in it.
    const band = "#4a3426";
    head.loft(band, fitted([[3.95, 3.86, 3.56], [4.4, 3.89, 3.59]]), 10);
    const x = 1.15;
    const z = faceZ(rings, x, 3.05);
    head.box(band, 0.3, 1.1, 0.25, x, 3.65, z + 0.12);
    head.cyl(look.loupe, 0.5, 0.62, 1.1, x, 3.05, z + 0.55, 8, [HALF_PI, 0, 0]);
    head.cyl(tone(look.loupe, -0.14), 0.66, 0.66, 0.2, x, 3.05, z + 0.12, 8, [HALF_PI, 0, 0]);
    head.cyl("#cfeaff", 0.4, 0.4, 0.08, x, 3.05, z + 1.1, 8, [HALF_PI, 0, 0]);
  }
  if (chosen?.ink) inkPart(head, "head", chosen.ink);
  else if (look.tattoos) tattooPart(head, "head", look.tattoos, face);
  if (chosen) lowFacialHair(head, chosen.beard, chosen.mustache, skin, look.hair, rings, chinY, mouthY);
  // A stock figure's own (the galley's cook, the fishmonger): just what its look names.
  else if (face || look.mustache || look.beard) lowFacialHair(head, look.beard ?? face?.beard ?? "none", look.mustache ?? face?.mustache ?? "none", skin, look.hair, rings, chinY, mouthY);
}
/**
 * Hair of each style, just outside a head of these rings: a cap down to the brow and a fall at the back,
 * longer or tied up or braided, or none. `covered` is a hat or helmet on top, which hides a bun.
 */
/** The cap of hair over a head of these rings, from the brow up: what a helm or a hat goes over (see fitted). */
function hairCap(rings: readonly Ring[]): Ring[] {
  const cap = (y: number, by: number) => ringAt(rings, y).rx + by;
  const capZ = (y: number, by: number) => ringAt(rings, y).rz + by;
  return [[4.35, cap(4, 0.2), capZ(4, 0.21), -0.05], [5.3, cap(4.9, 0.22), capZ(4.9, 0.22), -0.1], [6.3, cap(6, 0.35), capZ(6, 0.35), -0.15], [6.95, 1.25, 1.25, -0.15]];
}
/** How far down the face (the height its end reaches) each hair style's locks in front of the ears hang. */
const SIDE_LOCK_END: Record<string, number> = { short: 3.3, ponytail: 2.9, bun: 2.9, braids: 2.6, frontBraids: 2.6, long: 1.85 };
/**
 * A lock of hair down each side of the face, from under the hair over the temple down to `end`, over the front
 * of the ear: lying on the head's own facets (see surfaceAt), narrowing to its end, in short pieces. However
 * long, it narrows in the same way.
 */
function lowSideLocks(head: Part, hair: string, rings: readonly Ring[], end: number) {
  // Over the top of the ear the lock reaches back under the fall of hair behind it (see FALL_ARC), so no skin shows
  // between them there; from there down, as a share of the rest of its length, it is in front of the ear. Each
  // row: its height, its front and back edges (from +z toward the ear, degrees), and how far it stands off the head.
  const over = 3.85;
  const rows: [number, number, number, number][] = [
    [4.6, 64, 98, 0.24],
    [over, 66, 97, 0.28],
    ...([
      [0.3, 67, 85, 0.3],
      [0.65, 69, 83, 0.28],
      [1, 73, 79, 0.2],
    ] as const).map(([t, front, back, lift]): [number, number, number, number] => [over - t * (over - end), front, back, lift]),
  ];
  const grid = rows.map(([y, front, back, lift]): FacePt[] => [[y, front, lift], [y, (front + back) / 2, lift + 0.03], [y, back, lift]]);
  for (const s of [-1, 1]) lowFacePatch(head, hair, rings, s, 0.2, grid);
}
/** How far round the head the fall of hair at the back reaches from the middle of the back, either side: to behind the ears. */
const FALL_ARC = (85 / 180) * Math.PI;
function lowHair(head: Part, hair: string, style: string, rings: readonly Ring[], covered: boolean) {
  if (style === "bald") return;
  const cap = (y: number, by: number) => ringAt(rings, y).rx + by;
  const capZ = (y: number, by: number) => ringAt(rings, y).rz + by;
  head.loft(hair, hairCap(rings));
  // The fall down the back: the back of a loft that comes out of the cap just under the crown and lies close over
  // it down the back of the head, so the two are one head of hair with no ledge between them, then on to the
  // nape, or (long) on down between the shoulders, narrowing. Built as the front of a loft (its middles' forward
  // offsets turned round with it) and turned half about.
  const nape = ringAt(rings, 1.9);
  const fall: Ring[] = [
    [6.95, 1.1, 1.1, 0.15],
    [6.3, cap(6, 0.39), capZ(6, 0.39), 0.15],
    [5.3, cap(4.9, 0.27), capZ(4.9, 0.27), 0.1],
    [4.35, cap(4, 0.25), capZ(4, 0.26), 0.05],
    [1.9, nape.rx + 0.36, nape.rz + 0.36, 0.15],
  ];
  const arcs = fall.map(() => FALL_ARC);
  if (style === "long") {
    fall.push([-0.6, nape.rx + 0.15, nape.rz + 0.2, 0.15], [-2.7, nape.rx - 0.45, nape.rz - 0.15, 0.15]);
    arcs.push((70 / 180) * Math.PI, (55 / 180) * Math.PI);
  }
  head.frontLoft(hair, fall, arcs, 8, [0, Math.PI, 0]);
  if (!covered) lowSideLocks(head, hair, rings, SIDE_LOCK_END[style] ?? SIDE_LOCK_END.short);
  const back = -capZ(4.5, 0.3);
  const tie = tone(hair, -0.18);
  if (style === "ponytail") {
    // Tied high at the back and hanging a little away from the neck, in two pieces that swing (see swingBraids).
    head.loft(tie, [[4.2, 0.62, 0.62], [4.75, 0.62, 0.62]], 6, 0, 0, back - 0.25);
    const root = new Part(head.joint, 0, 4.45, back - 0.35);
    root.loft(hair, [[0.15, 0.55, 0.55, 0], [-1.1, 0.78, 0.74, -0.35], [-1.9, 0.8, 0.75, -0.5], [-2.45, 0.72, 0.7, -0.58]]);
    const end = new Part(root.joint, 0, -2.1, -0.55);
    end.loft(hair, [[0.25, 0.74, 0.72, 0], [-1.2, 0.62, 0.6, -0.12], [-2.5, 0.42, 0.4, 0.02], [-3.4, 0.2, 0.2, 0.15]]);
    hang(root, end, 0);
  } else if (style === "bun" && !covered) {
    head.ball(hair, 1.45, 0, 5.9, back + 0.1, 1);
    // The band round its foot, where it meets the head.
    head.ball(tie, 1, 0, 5.05, back + 0.35, 0, [1.05, 0.45, 0.8]);
  } else if (style === "braids" || style === "frontBraids") {
    // Two braids from behind the ears, banded at the ends: down the back (braids), or forward over the
    // shoulders and down the chest (front braids). Each hangs in two pieces, jointed at the root and over
    // the shoulder, so it can swing (see swingBraids). They are laid out in the torso's units, not the
    // head's, so they clear the jaw, the shoulder and the arm whatever the head size, the shoulders and the
    // build: from behind the ear (outside the widest of the jaw), to a point above the shoulder and clear of
    // the top of the arm, then down the chest or the back, inside the arm.
    const front = style === "frontBraids";
    const k = BIG_HEAD * m.head;
    const neckY = 6 + headLift();
    let jaw = ringAt(rings, 3).rx - 0.15;
    for (let y = 0.6; y <= 2.6; y += 0.4) jaw = Math.max(jaw, ringAt(rings, y).rx + 0.05);
    const shoulderX = 4.05 * m.shoulders + 0.45;
    const armIn = shoulderX - 1.32 * ((1 + m.girth) / 2);
    for (const s of [-1, 1]) {
      const from = new THREE.Vector3(s * jaw * k, neckY + 2.6 * k, -1.1 * k);
      const inside = Math.min(3.2, Math.max(2.1, armIn - 0.75));
      const over = front
        ? new THREE.Vector3(s * Math.min(from.x * s - 0.2, shoulderX), 7.1, 1.6 * m.girth + 0.75)
        : new THREE.Vector3(s * Math.min(from.x * s - 0.3, inside + 0.3), 6.9, -(1.6 * m.girth + 0.8));
      const down = front
        ? new THREE.Vector3(s * inside, 7.1 - 3.9, 2.25 * m.girth + 0.65)
        : new THREE.Vector3(s * inside, 6.9 - 3.9, -(2.05 * m.girth + 0.65));
      const root = new Part(head.joint, from.x / k, (from.y - neckY) / k, from.z / k);
      root.joint.scale.setScalar(1 / k);
      const upper = over.clone().sub(from);
      aimDown(root.skin, upper);
      root.loft(hair, plait(0.35, -upper.length() - 0.3, 0, 0, 0.6));
      const end = new Part(root.joint, upper.x, upper.y, upper.z);
      const lower = down.clone().sub(over);
      const len = lower.length();
      aimDown(end.skin, lower);
      end.loft(hair, plait(0.3, -len, 0, 0, 0.55, 0.42));
      end.loft(tie, [[-len + 0.35, 0.52, 0.52], [-len + 0.7, 0.52, 0.52]]);
      hang(root, end, s, front ? 1 : -1);
    }
  }
}
/**
 * A long wizard's beard from under the chin down the chest, laid out like the braids in the torso's units so it
 * clears the chest however stout the hero: forward, then down, in two pieces that swing (see swingBraids), wide
 * and flat, tapering to a point. Its top is inside the jaw's beard (`w` wide across the cheeks, in the head's
 * units), which carries on down past the chin to meet it, so it grows out of that with no edge showing.
 */
export function lowWizardBeard(head: Part, c: string, rings: readonly Ring[], chinY: number, w: number) {
  const k = BIG_HEAD * m.head;
  const neckY = 6 + headLift();
  const g = m.girth;
  const chin = ringAt(rings, chinY);
  const from = new THREE.Vector3(0, neckY + (chinY - 0.35) * k, (chin.dz + 0.35) * k);
  const mid = new THREE.Vector3(0, Math.min(from.y - 2.6, 4.6), 2.15 * g + 1.25);
  const tip = new THREE.Vector3(0, mid.y - 3.4, 2.25 * g + 1.1);
  const root = new Part(head.joint, 0, (from.y - neckY) / k, from.z / k);
  root.joint.scale.setScalar(1 / k);
  const upper = mid.clone().sub(from);
  aimDown(root.skin, upper);
  const a = upper.length();
  // As wide at the top as the jaw's beard where it meets it (in the body's units, not the head's), narrowing to the point.
  const wb = w * k;
  root.loft(c, [[0.4, wb * 0.8, 0.95], [-a * 0.35, wb * 0.85, 1.0], [-a * 0.7, wb * 0.75, 0.95], [-a - 0.3, wb * 0.62, 0.85]], 8);
  // An amulet is worn over it, where it would otherwise be hidden (see lowAmulet).
  setBeardFront({ part: root, at: [0, -a * 0.5, 1.0] });
  const end = new Part(root.joint, upper.x, upper.y, upper.z);
  const lower = tip.clone().sub(mid);
  aimDown(end.skin, lower);
  const b = lower.length();
  end.loft(c, [[0.3, wb * 0.62, 0.85], [-b * 0.35, wb * 0.5, 0.75], [-b * 0.7, wb * 0.3, 0.55], [-b, 0.15, 0.15, 0.25]], 8);
  hang(root, end, 0, 1);
}
/** Rings just over the hair, from the brow to the crown: what a close helm or cap is built on. */
export const OVER_HAIR: Ring[] = [[3.95, 3.72, 3.42], [5.4, 3.66, 3.38, -0.05], [6.7, 2.95, 2.75, -0.1], [7.5, 1.65, 1.55, -0.1], [7.8, 0.35, 0.35, -0.1]];
/** Rings made `by` larger all round. */
export const grown = (rings: readonly Ring[], by: number): Ring[] => rings.map(([y, rx, rz, dz = 0]) => [y, rx + by, rz + by, dz]);
/** The rings of the head being dressed: its chosen shape, or the usual round one. */
export const headRings = (): readonly Ring[] => HEAD_RINGS[(chosen ?? face)?.headShape ?? "round"] ?? HEAD_RINGS.round;
/** A head of these rings as headgear meets it: the face and jaw, and the cap of hair from the brow up. */
export const crownOf = (rings: readonly Ring[]): Ring[] => [...rings.filter((r) => r[0] < 4), ...hairCap(rings)];
const ROUND_CROWN = crownOf(HEAD_RINGS.round);
/** How much wider, deeper and further forward the head being dressed (with its hair) is than the round head, at height `y`. */
export function headDelta(y: number): { rx: number; rz: number; dz: number } {
  const a = ringAt(crownOf(headRings()), y);
  const b = ringAt(ROUND_CROWN, y);
  return { rx: a.rx - b.rx, rz: a.rz - b.rz, dz: a.dz - b.dz };
}
/**
 * Rings drawn round the usual round head (a helm, a hat's crown), fitted to the head being dressed: at each
 * height moved out or in by as much as it (with its hair) is wider or narrower there, so a helm sits as close on
 * a pear head's narrow crown or a square jaw as on a round one. Long spans are cut into shorter ones first, so
 * the fit holds between the rings too (a squat head's crown falls away faster than a round one's).
 */
export function fitted(rings: readonly Ring[]): Ring[] {
  if (headRings() === HEAD_RINGS.round) return rings.slice();
  const fine: Ring[] = [];
  rings.forEach((r, i) => {
    const next = rings[i + 1];
    fine.push(r);
    if (!next) return;
    const steps = Math.ceil(Math.abs(next[0] - r[0]) / 0.45);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      fine.push([r[0] + (next[0] - r[0]) * t, r[1] + (next[1] - r[1]) * t, r[2] + (next[2] - r[2]) * t, (r[3] ?? 0) + ((next[3] ?? 0) - (r[3] ?? 0)) * t]);
    }
  });
  const out: Ring[] = fine.map(([y, rx, rz, dz = 0]) => {
    const d = headDelta(y);
    return [y, rx + d.rx, rz + d.rz, dz + d.dz];
  });
  // Rigid: it curves over a dip in the head (a squat head's crown falling away), never in after it.
  const rx = rounded(out.map((r) => [r[0], r[1]]));
  const rz = rounded(out.map((r) => [r[0], r[2]]));
  return out.map((r, i) => [r[0], rx[i], rz[i], r[3] ?? 0]);
}
/** The heights of a profile ([y, r] in order of y) lifted to the least that bows only outward: its upper hull. */
function rounded(profile: [number, number][]): number[] {
  const hull: [number, number][] = [];
  for (const p of profile) {
    while (hull.length >= 2) {
      const [a, b] = [hull[hull.length - 2], hull[hull.length - 1]];
      // Drop b if it lies on or under the line from a to p.
      if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0) hull.pop();
      else break;
    }
    hull.push(p);
  }
  return profile.map(([y, r]) => {
    for (let i = 0; i + 1 < hull.length; i++) {
      const [y0, r0] = hull[i];
      const [y1, r1] = hull[i + 1];
      if (y >= y0 && y <= y1) return Math.max(r, y1 === y0 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (y - y0)) / (y1 - y0));
    }
    return r;
  });
}
/**
 * A plate over each cheek, from the brow band down to the jaw: hugging the side of the head being dressed,
 * its foot a little in from its top as the face narrows to the chin.
 */
export function cheekGuards(head: Part, c: string, top = 4.2, foot = 1.8) {
  const at = (y: number, out: number) => ringAt(headRings(), y).rx + out;
  for (const s of [-1, 1]) {
    head.shape(c, [
      [s * at(top, 0.2), top, 1.6], [s * at(top, 0.2), top, -1], [s * at(top, 0.62), top, 1.4], [s * at(top, 0.62), top, -0.8],
      [s * at(foot, 0.16), foot, 1.15], [s * at(foot, 0.16), foot + 0.3, -0.6], [s * at(foot, 0.55), foot + 0.2, 0.9],
    ]);
  }
}
/**
 * The middle of one face of a loft (`sides` sides, see loftGeometry) at height `y`: the `k`th round from the
 * front (negative toward -x), and the turn about y that faces something along it. For laying plates, slits
 * and studs flat on a rounded helm.
 */
export function facet(rings: readonly Ring[], sides: number, y: number, k: number, out = 0.12): { x: number; z: number; turn: number } {
  const pts = section(rings, sides, y);
  const j = (((k - 1) % sides) + sides) % sides;
  const [ax, az] = pts[j];
  const [bx, bz] = pts[(j + 1) % sides];
  const turn = (k * 2 * Math.PI) / sides;
  return { x: (ax + bx) / 2 + Math.sin(turn) * out, z: (az + bz) / 2 + Math.cos(turn) * out, turn };
}
