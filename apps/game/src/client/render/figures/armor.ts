// Mail, greatcoats, capes and the diving plate.

import { spot, strut } from "./beastKit";
import { lowChest, onChest } from "./chest";
import { HemRing, Pt, Ring } from "./geometry";
import { ringAt } from "./head";
import { DIVE_BRASS, DIVE_IRON, GEAR, HALF_PI, ROPE, tone } from "./palette";
import { Part } from "./part";
import { m } from "./state";
import { around, placket } from "./torso";

/** How mail is drawn: iron, and the darker line of each course of rings across it. */
const MAIL_COURSE = tone(GEAR.iron, -0.2);
/**
 * Courses of mail on a loft through `rings`, from `y0` down to `y1`: a thin darker band round it every `step`,
 * standing `by` proud of it, so the iron reads as rows of rings rather than a plate.
 */
export function mailCourses(part: Part, rings: readonly Ring[], y0: number, y1: number, by: number, step = 0.42, sides = 8) {
  for (let y = y0; y > y1; y -= step) part.loft(MAIL_COURSE, [around(rings, y - 0.07, by), around(rings, y + 0.07, by)], sides);
}
/**
 * The Hauberk of Calm Seas over the chest, low-poly: a mail shirt in courses of rings down to a mail skirt over the
 * hips, rounded steel breast and back plates over it with a ridge down the middle and rivets along the top, a gold
 * belt, and on the breastplate a roundel in the trim's colour with a calm sea across it. Returns how far forward
 * its front is (for an amulet over it).
 */
export function lowHauberk(torso: Part, skin: string, sh: number, trim: string): number {
  const rings = lowChest(torso, skin, GEAR.iron, sh, GEAR.gold);
  const hip = ringAt(rings, -0.6);
  const skirt: Ring[] = [around(rings, 0.55, 0.1), [-1.5, hip.rx + 0.35, hip.rz + 0.3, hip.dz]];
  torso.loft(tone(GEAR.iron, -0.06), skirt, 8);
  // The mail: courses of rings round the skirt and the waist, and its hem a darker roll.
  mailCourses(torso, [...skirt].reverse(), 0.2, -1.4, 0.05);
  mailCourses(torso, rings, 2.3, 1.8, 0.03);
  torso.loft(MAIL_COURSE, [[-1.62, hip.rx + 0.4, hip.rz + 0.35, hip.dz], [-1.3, hip.rx + 0.37, hip.rz + 0.32, hip.dz]], 8);
  for (const back of [false, true]) {
    const pts: Pt[] = [];
    for (const y of [2.3, 3.5, 4.15, 4.75, 5.45]) {
      const r = ringAt(rings, y);
      for (const deg of [-64, -32, 0, 32, 64]) {
        const a = (deg / 180) * Math.PI;
        // A ridge down the middle: the plate comes a little further forward there.
        const z = Math.cos(a) * (r.rz + 0.24 + (deg === 0 ? 0.14 : 0));
        pts.push([Math.sin(a) * (r.rx + 0.24), y, back ? -z + r.dz : z + r.dz]);
      }
    }
    torso.shape(GEAR.steel, pts);
    // Rivets along its top edge.
    for (const deg of [-50, -25, 0, 25, 50]) {
      const a = (deg / 180) * Math.PI;
      const r = ringAt(rings, 5.25);
      const z = Math.cos(a) * (r.rz + 0.34 + (deg === 0 ? 0.1 : 0));
      torso.ball(GEAR.shine, 0.13, Math.sin(a) * (r.rx + 0.3), 5.25, back ? -z + r.dz : z + r.dz);
    }
  }
  const front = ringAt(rings, 4.2).rz + ringAt(rings, 4.2).dz + 0.4;
  // The roundel: a gold rim round a disc of the trim, and a calm sea across it, a low swell in gold.
  spot(torso, GEAR.gold, 0.85, 0.85, 0.3, 0, 4.1, front - 0.02);
  spot(torso, trim, 0.68, 0.68, 0.3, 0, 4.1, front + 0.06);
  for (const [x0, x1, y0, y1] of [[-0.5, -0.12, 3.92, 4.06], [-0.12, 0.25, 4.06, 3.92], [0.25, 0.55, 3.92, 4.04]]) strut(torso, GEAR.gold, [x0, y0, front + 0.2], [x1, y1, front + 0.2], 0.07);
  return front;
}
/**
 * An oilskin greatcoat over the chest, low-poly (the skirts are coat panels, drawn with the other long coats, and
 * the cape over the shoulders is drawn with the head: see lowCape): a stand-up collar, double-breasted, its front
 * buttoned over to one side in two rows of gold buttons with its edge in the trim, and a dark belt with a buckle in
 * the trim's colour. Returns how far forward its front is.
 */
export function lowGreatcoat(torso: Part, skin: string, oilskin: string, sh: number, trim: string): number {
  const rings = lowChest(torso, skin, oilskin, sh, GEAR.dark);
  torso.loft(tone(oilskin, -0.1), [around(rings, 5.55, 0.18, -0.05), [6.55, 1.95, 1.75, -0.3]], 8);
  const front = (y: number) => ringAt(rings, y).rz * Math.cos(Math.PI / 8) + ringAt(rings, y).dz;
  // The front buttoned over: a wide flap from the waist to the collar, its edge on the wearer's left in the trim.
  placket(torso, tone(oilskin, 0.06), rings, 1.15, 1.9, 5.55, 0.1);
  for (let i = 0; i < 4; i++) {
    const [y0, y1] = [1.9 + (3.65 * i) / 4, 1.9 + (3.65 * (i + 1)) / 4];
    strut(torso, trim, onChest(rings, 1.15, y0, 0.14).at, onChest(rings, 1.15, y1, 0.14).at, 0.11);
  }
  for (const y of [2.5, 3.5, 4.5]) for (const x of [-0.7, 0.7]) torso.ball(GEAR.gold, 0.24, ...onChest(rings, x, y, 0.3).at, 0);
  torso.box(trim, 1.2, 1.1, 0.4, 0, 1.3, front(1.3) + 0.12);
  return front(4.5) + 0.1;
}
/**
 * The greatcoat's cape, low-poly: a short cape of oilskin over the shoulders and the tops of the arms, all round,
 * hemmed in a darker band, under the collar. `over` is how far the coat stands out past the chest.
 */
export function lowCape(torso: Part, oilskin: string, over: number) {
  const arm = (4.05 * m.shoulders + 0.45) / m.girth;
  const [widest, top] = [1.32 / m.girth, 0.75 / m.girth];
  const t = over + 0.18;
  // Longest at the back, shortest at the sides where it lies over the arms.
  const hem = (a: number) => 0.2 + 0.25 * Math.abs(Math.cos(a)) + (Math.cos(a) < 0 ? 0.3 : 0);
  const rings: HemRing[] = [
    [4.95, arm + widest + t + 0.12, 2.4 + t, 0.1, 1],
    [5.75, arm + top + t + 0.22, 2.28 + t, 0.08, 0.1],
    [6.35, 3.2 + t, 2.1 + t, 0.02, 0],
    [6.75, 2.45 + t, 1.9 + t, 0, 0],
    [6.95, 2, 1.75, 0, 0],
  ];
  torso.hanging(oilskin, rings, 16, hem);
  const [y, rx, rz, dz] = rings[0];
  torso.hanging(tone(oilskin, -0.14), [[y - 0.03, rx + 0.07, rz + 0.07, dz, 1], [y + 0.28, rx + 0.07, rz + 0.07, dz, 1]], 16, hem);
}
/**
 * Diver's Plate over the chest, low-poly: riveted iron plate over a dark canvas suit, a brass corselet on the
 * shoulders bolted round, a length of chain slung from one shoulder across the chest, and rope wound round the
 * waist and knotted, its end hanging. The trim's colour on the corselet's front plate. Returns how far forward
 * its front is.
 */
export function lowDiverPlate(torso: Part, skin: string, sh: number, trim: string): number {
  const rings = lowChest(torso, skin, DIVE_IRON, sh);
  const hip = ringAt(rings, -0.6);
  torso.loft(tone(DIVE_IRON, -0.12), [around(rings, 0.55, 0.1), [-1.5, hip.rx + 0.32, hip.rz + 0.28, hip.dz]], 8);
  // Rivets down the front and across the chest.
  for (const y of [1.9, 2.9, 3.9]) {
    for (const x of [-1.5, 1.5]) {
      const p = onChest(rings, x, y, 0.08);
      torso.ball(tone(DIVE_IRON, 0.2), 0.17, ...p.at, 0);
    }
  }
  // The corselet: brass over the shoulders, up to a collar, bolted round, with a plate of the trim at its front.
  torso.loft(DIVE_BRASS, [around(rings, 3.9, 0.12, 0.02), around(rings, 4.8, 0.28, 0.02), around(rings, 5.7, 0.3, 0), [6.45, 2.1, 1.85, 0], [6.9, 1.75, 1.6, 0]]);
  torso.loft(tone(DIVE_BRASS, -0.22), [around(rings, 3.75, 0.16, 0.02), around(rings, 4.05, 0.16, 0.02)]);
  const at = ringAt(rings, 4.85);
  for (let i = 0; i < 10; i++) {
    const a = ((i + 0.5) / 10) * Math.PI * 2;
    torso.ball(tone(DIVE_BRASS, 0.14), 0.22, Math.sin(a) * (at.rx + 0.38), 4.85, Math.cos(a) * (at.rz + 0.38) + at.dz, 0);
  }
  const plate = onChest(rings, 0, 4.75, 0.42);
  torso.box(trim, 1.2, 0.6, 0.25, ...plate.at);
  // A chain from the right shoulder down across the chest to the left hip: links turned by turns.
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = -2.3 + 4.4 * t;
    const y = 4.4 - 3.3 * t;
    const p = onChest(rings, x, y, 0.22);
    torso.ring(GEAR.dark, 0.32, 0.1, ...p.at, [0, p.yaw + (i % 2 ? HALF_PI : 0), -0.64]);
  }
  // Rope round the waist, wound twice and knotted at the front, its end hanging.
  torso.loft(ROPE, [around(rings, 0.55, 0.2, 0.02), around(rings, 0.95, 0.22, 0.02)]);
  torso.loft(tone(ROPE, -0.1), [around(rings, 1.05, 0.2, 0.03), around(rings, 1.45, 0.2, 0.03)]);
  const knot = onChest(rings, -0.9, 0.9, 0.3);
  torso.ball(ROPE, 0.45, ...knot.at, 0);
  strut(torso, ROPE, knot.at, [knot.at[0] - 0.25, knot.at[1] - 2.3, knot.at[2] + 0.15], 0.17, 0.15);
  return ringAt(rings, 4.2).rz + ringAt(rings, 4.2).dz + 0.3;
}
/**
 * Bands of `color` round a loft through `rings`, from `y0` down to `y1`, one every `step`, `half` either side of its
 * line and standing `by` proud of it: mail's courses of rings, a quilt's stitching, a jersey's stripes.
 */
export function bands(part: Part, color: string, rings: readonly Ring[], y0: number, y1: number, by: number, step = 0.42, sides = 8, half = 0.07) {
  for (let y = y0; y > y1; y -= step) part.loft(color, [around(rings, y - half, by), around(rings, y + half, by)], sides);
}
