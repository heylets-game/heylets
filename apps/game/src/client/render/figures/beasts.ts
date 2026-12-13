// Wolves and bears.

import * as THREE from "three";
import { BEAST_GET_UP } from "./acts";
import { Span, domed, fourLegs, jitter, lengthwise, pawOf, pelt, tuft } from "./beastKit";
import { Pt, Ring, sym } from "./geometry";
import { ringAt } from "./head";
import { GEAR, HALF_PI, OUTLINE, tone } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";
import { onHide } from "./spider";

/**
 * What years of fighting have done to a beast's coat and hide (any four-legged beast could take them, as the wolf does).
 * Each is optional and they go together or apart.
 */
interface BeastMarks {
  /** Its coat is matted: ragged clumps of fur hang off its flanks, belly and haunches, and the hackles are patchy. */
  matted?: boolean;
  /** The colour of old scars: pale slashes across its flank and haunch and over the bridge of its snout. */
  scars?: string;
  /** One ear torn: a stump of it, and the rest of it hanging in a ragged shred beside. */
  tornEar?: boolean;
}
/**
 * A wolf, nose toward +z. `ember` is the fire in an Ember Hound: it shows through cracks down its back and lights
 * its mouth. `mangy` is the Pack Leader's: a heavier build, most of all in the chest and shoulders, with thicker
 * legs and a broader head, a mane of spikes round the neck and taller hackles the length of its back. `marks` are
 * the Scarred Wolf's: a matted coat, scars and a torn ear (BeastMarks).
 */
export function wolf(top: THREE.Group, fur = "#7d8793", dark = "#59616c", eye = "#ffd23f", ember?: string, mangy = false, marks: BeastMarks = {}): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // Lean hips, a tucked belly and a deep chest, a ruff of paler fur at the shoulders; dark down the back and under.
  // A mangy one is broader all through, and most of all in the chest and shoulders (from about the middle forward).
  const bulk = (spans: Span[], wide: number, deep: number): Span[] => {
    if (!mangy) return spans;
    const front = (z: number) => Math.min(1, Math.max(0, (z + 1) / 4));
    return spans.map(([z, rx, ry, up]) => [z, rx * (wide + front(z) * 0.18), ry * (deep + front(z) * 0.12), up] as const);
  };
  const trunk = bulk([[-5.1, 1.2, 1.2, 6.9], [-4.4, 1.95, 1.85, 6.6], [-2.6, 2, 1.7, 6.6], [-0.6, 2.1, 1.95, 6.45], [1.6, 2.4, 2.35, 6.4], [3.4, 2.35, 2.3, 6.55], [4.5, 1.5, 1.6, 6.8]], 1.15, 1.08);
  const ruff = bulk([[0.9, 2.3, 2.25, 6.5], [2.3, 2.7, 2.6, 6.6], [3.9, 2.6, 2.5, 6.85], [4.9, 1.8, 1.9, 7.2]], 1.22, 1.15);
  lengthwise(body, fur, trunk);
  lengthwise(body, tone(fur, 0.05), ruff);
  pelt(body, dark, trunk, -4.3, 1.2, -0.7, 0.7, 0.12);
  pelt(body, dark, trunk, -3.2, 1.2, Math.PI - 0.7, Math.PI + 0.7, 0.1);
  // Loose fur rides on its own parts (see Part.fluff), on whatever it grows from.
  const fluff = (on: Part) => {
    const coat = part(on.joint, 0, 0, 0);
    coat.fluff = true;
    return coat;
  };
  if (mangy) {
    const coat = fluff(body);
    // The mane: a collar of spikes round the neck, swept back over the shoulders.
    for (const [z, len, salt] of [[4.5, 1.6, 5], [3.6, 1.9, 6]] as const) {
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI + (i + 0.5 + (salt === 6 ? 0.5 : 0)) * ((Math.PI * 2) / 10);
        // Not under the throat, where it would bury the forelegs.
        if (Math.abs(a) > 2.5) continue;
        const l = len * (0.75 + jitter(i, salt) * 0.5) * (Math.abs(a) < 1.2 ? 1 : 0.8);
        tuft(coat, i % 3 === 1 ? dark : tone(fur, 0.05 + (i % 2) * 0.04), onHide(ruff, z, a), [Math.sin(a), Math.cos(a)], l, 0.5, 1.6 + jitter(i, salt + 10) * 0.5);
      }
    }
  }
  if (marks.matted) {
    // Clumps of matted fur hanging off the flanks and haunches in rows, long and short by turns, dark and dull by turns,
    // none under the belly where the forelegs are, and a few more along the spine.
    const coat = fluff(body);
    for (const [z, rowSalt] of [[-4.2, 1], [-2.7, 2], [-1.1, 3], [0.5, 4], [2, 5], [3.4, 6]] as const) {
      const spans = z > 0.9 ? ruff : trunk;
      for (const s of [-1, 1]) {
        for (const a of [0.85, 1.35, 1.9, 2.35]) {
          const k = jitter(rowSalt * 7 + a * 10, s + 3);
          if (k < 0.2) continue;
          const turn = s * (a + (k - 0.5) * 0.3);
          const long = 1.1 + k * 1.5;
          tuft(coat, k > 0.55 ? dark : tone(fur, -0.08), onHide(spans, z - k * 0.4, turn, -0.15), [Math.sin(turn), Math.cos(turn) - 0.4], long, 0.55 + k * 0.3, 1.2 + k * 1.3);
        }
      }
    }
  }
  // Old scars: three pale slashes slanting across the near flank and one across the far haunch, healed hard and bald.
  if (marks.scars) {
    const slash = (z: number, a: number, run: number, turn: number) => {
      const edge = (by: number): Pt[] => [onHide(trunk, z, a, by), onHide(trunk, z + 0.28, a, by), onHide(trunk, z - run, a + turn, by), onHide(trunk, z - run + 0.28, a + turn, by)];
      body.shape(marks.scars!, [...edge(0.15), ...edge(-0.1)]);
    };
    for (const [i, z] of [-0.2, 0.6, 1.4].entries()) slash(z, 1.15 + i * 0.07, 2.2, 0.8);
    slash(-3.2, -1.3, 1.7, -0.7);
  }
  // The hackles up, a crest of spiky fur from the nape back over the shoulders, tallest at the withers.
  // A mangy one's run the length of its back to the hips, and stand taller.
  for (let i = 0; i < (mangy ? 13 : 9); i++) {
    const z = 4.6 - i * 0.75;
    const r = ringAt((z > 0.9 ? ruff : trunk) as readonly Ring[], z);
    const rise = Math.max(0.7, 2.3 - Math.abs(z - 2.2) * 0.42) * (mangy ? 1.3 : 1);
    for (const s of i % 2 ? [-1, 1] : [0]) {
      const x = s * 0.7;
      const y = r.dz + r.rz - 0.4 - Math.abs(x) * 0.35;
      body.shape(i % 2 ? dark : tone(fur, 0.05), [[x - 0.65, y, z + 0.6], [x + 0.65, y, z + 0.6], [x, y, z - 0.6], [x + s * 0.45, y + rise, z - 0.75]]);
    }
  }
  if (ember) {
    // Cracks in the hide either side of the spine, slanting one way and then the other, and coals at the root of the tail.
    for (let i = 0; i < 7; i++) {
      const z = 4.1 - i * 1.3;
      const spans = z > 0.9 ? ruff : trunk;
      for (const s of [-1, 1]) {
        const a = s * (0.62 + (i % 2) * 0.3);
        body.glowBox(ember, 0.17, 0.5, 1.9 - (i % 3) * 0.3, ...onHide(spans, z, a, 0), [0, s * (i % 2 ? 0.75 : -0.55), -a]);
      }
    }
    for (const s of [-1, 1]) body.glowBall(ember, 0.3, ...onHide(trunk, -4.3, s * 0.5, 0.05));
  }
  // Head down, snarling (see fourLegs' stoop).
  const head = part(top, 0, 7.7, 4.4);
  // A mangy one's is heavier: broader across the skull and jaw.
  if (mangy) head.skin.scale.set(1.15, 1.08, 1.05);
  // A long skull, a dark tapering snout with a black nose, ears pinned back, bright eyes, and bared fangs.
  lengthwise(head, fur, [[-0.6, 1.6, 1.6, 1], [0.5, 2.25, 2.1, 0.95], [1.9, 2.25, 1.95, 0.85], [3, 1.7, 1.5, 0.55], [3.5, 1, 0.95, 0.35]]);
  lengthwise(head, dark, [[2.3, 1.3, 1.1, 0.2], [4, 1.08, 0.9, 0.05], [5.15, 0.8, 0.65, -0.05], [5.5, 0.45, 0.42, -0.05]]);
  head.ball(OUTLINE, 0.5, 0, 0.5, 5.4, 0, [1.15, 0.8, 0.9]);
  for (const s of [-1, 1]) {
    if (marks.tornEar && s === 1) {
      // The torn one: the ear stops at a stump, and a ragged strip of it hangs on beside, its tip bent back.
      head.shape(dark, [[0.6, 2.4, -0.2], [2.2, 2.4, -0.2], [1.4, 2.4, 1], [1.35, 2.6, -0.7], [1.5, 3.3, -0.9]]);
      head.shape(tone(dark, 0.06), [[1.7, 2.4, -0.2], [2.3, 2.4, -0.2], [2, 2.5, 0.6], [2.2, 3.8, -1.2]]);
    } else head.shape(dark, [[s * 0.6, 2.4, -0.2], [s * 2.2, 2.4, -0.2], [s * 1.4, 2.4, 1], [s * 1.35, 2.6, -0.7], [s * 1.7, 4.2, -1.1]]);
    head.glowBall(eye, 0.44, s * 1.25, 1.5, 3.05);
    // Upper fangs over the lip, and the lower ones up from the jaw.
    head.shape(GEAR.paper, [[s * 0.45, -0.5, 4.3], [s * 0.85, -0.5, 4.3], [s * 0.65, -0.5, 4.75], [s * 0.68, -1.5, 4.5]]);
    head.shape(GEAR.paper, [[s * 0.4, -1.3, 3.7], [s * 0.75, -1.3, 3.7], [s * 0.58, -1.3, 4.05], [s * 0.6, -0.65, 3.85]]);
  }
  // The jaw dropped a little, the dark of the mouth showing between.
  lengthwise(head, OUTLINE, [[2.6, 0.85, 0.3, -0.85], [4.7, 0.6, 0.25, -0.9]], 6);
  if (ember) head.glowBox(ember, 1.3, 0.34, 1.9, 0, -0.86, 3.6);
  lengthwise(head, dark, [[2.4, 1, 0.5, -1.15], [4.4, 0.78, 0.38, -1.25], [4.9, 0.5, 0.28, -1.22]], 6);
  // A scar slanting across the bridge of the snout, and another down through the brow over the eye.
  if (marks.scars) {
    const edge = (by: number): Pt[] => [[-0.7, 1.1 + by, 3.1], [-0.35, 1.1 + by, 3.1], [0.7, 0.9 + by, 4.3], [1.05, 0.9 + by, 4.3]];
    head.shape(marks.scars, [...edge(0.12), ...edge(-0.12)]);
    head.shape(marks.scars, [[-1.45, 2.3, 2.3], [-1.15, 2.3, 2.3], [-1.6, 1.4, 3.1], [-1.3, 1.4, 3.1], [-1.2, 2.15, 2.2], [-0.9, 2.15, 2.2], [-1.35, 1.25, 3], [-1.05, 1.25, 3]]);
  }
  // The lip curled back off the teeth: wrinkles over the snout.
  for (const z of [3.2, 3.75]) head.shape(tone(dark, -0.08), sym([[0.85, 0.85, z], [0.85, 0.85, z + 0.22], [0, 1.25, z], [0, 1.25, z + 0.22]]));
  const tail = part(top, 0, 7.6, -4.8);
  // A brush hanging down and back, dark at its tip.
  lengthwise(tail, fur, [[0.6, 0.6, 0.6], [-0.6, 0.85, 0.85], [-2.4, 1.05, 1], [-3.6, 0.9, 0.85]], 6, 0, 0, 0, 0.61);
  lengthwise(tail, dark, [[-3.3, 0.96, 0.9], [-4.6, 0.7, 0.66], [-5.2, 0.2, 0.2]], 6, 0, 0, 0, 0.61);
  const legs = [[-1.5, 3], [1.5, 3], [-1.5, -3.6], [1.5, -3.6]].map(([x, z]) => {
    const fore = z > 0;
    const leg = part(top, x * (mangy ? (fore ? 1.3 : 1.05) : 1), 4.6, z);
    // A mangy one's are thicker, the forelegs most (see bulk).
    if (mangy) leg.skin.scale.set(fore ? 1.35 : 1.15, 1, fore ? 1.25 : 1.15);
    // The hind legs bend back at the hock.
    const rings: Ring[] = z > 0 ? [[1.2, 1.05, 1.2, 0.1], [-0.6, 0.88, 0.98, 0.05], [-2.6, 0.68, 0.72, 0.05], [-3.9, 0.62, 0.68, 0.1]] : [[1.4, 1.2, 1.55, -0.25], [-0.6, 0.98, 1.12, -0.4], [-2.3, 0.66, 0.75, -0.6], [-3.1, 0.58, 0.66, -0.45], [-3.9, 0.62, 0.68, -0.15]];
    leg.loft(dark, domed(rings), 6);
    leg.shape(tone(dark, -0.06), sym([[0.72, -4.6, -0.55], [0.82, -4.6, 0.7], [0.5, -4.6, 1.35], [0, -4.6, 1.5], [0.58, -3.7, -0.5], [0.58, -3.8, 0.4], [0, -4, 1.2]]));
    return leg;
  });
  return { parts, animate: fourLegs(top, legs, head, tail, mangy ? 3.2 : 2.6, 9, 0.3), getUp: BEAST_GET_UP, howls: true, breathes: true, flares: true };
}
/**
 * A tuft of fur lying back over a lengthwise loft (see Span): a short wedge rooted at `z`, `a` round it (radians from
 * straight up, toward +x), its point `long` further back toward -z, raised only a little off the fur.
 */
function furTuft(part: Part, color: string, spans: readonly Span[], z: number, a: number, long: number) {
  const on = (turn: number, by: number, along: number): Pt => {
    const r = ringAt(spans as readonly Ring[], along);
    return [Math.sin(turn) * (r.rx + by), r.dz + Math.cos(turn) * (r.rz + by), along];
  };
  part.shape(color, [on(a - 0.14, -0.1, z), on(a + 0.14, -0.1, z), on(a, 0.3, z - long * 0.35), on(a, 0.1, z - long)]);
}
/**
 * A bear on all fours: heavier than the wolf, with a hump at the shoulders, round ears, a pale muzzle and
 * thick clawed legs. `mane` is the Great Bear's: tufts of slightly darker fur lying back along its body from the shoulders over the rump. `claw` is the colour of its claws (a Snow Bear's are dark against its white).
 */
export function bear(top: THREE.Group, fur = "#7a5232", dark = "#4f3420", muzzle = "#b98a5a", eye = "#f2a33a", mane?: string, claw: string = GEAR.paper): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // A barrel of a body rising to the hump over the shoulders, darker underneath, and a stub of a tail.
  const trunk: Span[] = [[-6, 1.7, 1.7, 7.9], [-5.1, 3, 2.95, 7.7], [-2.8, 3.6, 3.35, 7.6], [-0.2, 3.65, 3.55, 7.85], [1.6, 3.55, 4.1, 8.5], [3.4, 3.25, 3.7, 8.3], [4.7, 2.5, 2.6, 8.6]];
  lengthwise(body, fur, trunk);
  pelt(body, dark, trunk, -4.6, 3.2, Math.PI - 0.75, Math.PI + 0.75, 0.12);
  body.ball(dark, 1, 0, 8.8, -6, 0);
  // The mane: rows of tufts from the front of the shoulders all the way back over the rump, over the top and down
  // the sides; none on the very back of it, where it rounds off to the tail.
  if (mane) {
    for (let row = 0; row < 10; row++) {
      const z = 4.4 - row * 0.9;
      for (let i = 0; i < 9; i++) furTuft(body, mane, trunk, z, -1.75 + (3.5 * (i + (row % 2) * 0.5)) / 9, 1.1 + ((i + row) % 3) * 0.2);
    }
  }
  const head = part(top, 0, 9.4, 4.2);
  const skull: Span[] = [[-0.6, 2.5, 2.45, 0.8], [0.5, 3.1, 2.9, 0.75], [2.2, 3.05, 2.75, 0.6], [3.5, 2.4, 2.1, 0.25], [4.1, 1.45, 1.3, 0]];
  lengthwise(head, fur, skull);
  lengthwise(head, muzzle, [[3, 1.55, 1.35, -0.55], [5, 1.45, 1.2, -0.55], [5.95, 1.05, 0.85, -0.45], [6.2, 0.5, 0.45, -0.4]]);
  head.ball(OUTLINE, 0.62, 0, 0.35, 6, 0, [1.2, 0.75, 0.8]);
  for (const s of [-1, 1]) {
    head.ball(dark, 1.1, s * 2.4, 3.7, 1.1, 0, [1, 1, 0.7]);
    head.glowBall(eye, 0.44, s * 1.6, 1.6, 3.4);
  }
  const legs = [[-2.3, 3.2], [2.3, 3.2], [-2.3, -4], [2.3, -4]].map(([x, z]) => {
    const leg = part(top, x, 4.8, z);
    const rings: Ring[] = z > 0 ? [[1.5, 1.55, 1.75], [-0.8, 1.35, 1.55, 0.1], [-3, 1.25, 1.45, 0.2], [-4.2, 1.35, 1.6, 0.35]] : [[1.8, 1.75, 2.2, -0.3], [-0.6, 1.45, 1.7, -0.3], [-2.8, 1.25, 1.45, -0.05], [-4.2, 1.35, 1.6, 0.25]];
    leg.loft(dark, domed(rings), 8);
    leg.shape(tone(dark, -0.05), sym([[1.4, -4.8, -1.25], [1.5, -4.8, 1], [1.1, -4.8, 1.85], [0, -4.8, 2.05], [1.35, -3.9, -1.15], [1.4, -3.9, 0.9], [0, -3.9, 1.7]]));
    for (const cx of [-0.8, 0, 0.8]) leg.shape(claw, [[cx - 0.25, -4.8, 1.55], [cx + 0.25, -4.8, 1.55], [cx, -4.25, 1.6], [cx, -4.75, 2.55]]);
    return leg;
  });
  // It swipes with its forepaws, right then left: the middle claw's tip leads each swoosh.
  const paws = [legs[0], legs[1]].map((leg) => pawOf(leg, new THREE.Vector3(0, -4.75, 2.55)));
  return { parts, animate: fourLegs(top, legs, head, null, 3.6, 12, 0, paws), getUp: BEAST_GET_UP, claws: true, breathes: true, flares: true };
}
/**
 * A Giant Wolverine on all fours, as long and low as a mustelid (a weasel, a badger, a wolverine) is: a stocky body
 * on short thick legs with its back arched, highest over the hips, and the broad blunt head carried low, under the
 * line of the back. Chestnut fur over dark legs, chest and belly, a pale band down each flank from the shoulder to
 * the base of the tail, a dark mask over a tan face, small round ears set wide, a long shaggy tail dark at its
 * tip, and broad paws with long, curved, pale claws. `fur` is the coat, `dark` the legs, belly and mask, `band` the
 * flank stripe and the face. The shape is built from the numbers in `trunk`, `skull` and `legs`, so another long-bodied
 * beast can borrow them.
 */
export function wolverine(top: THREE.Group, fur = "#5b3a25", dark = "#241610", band = "#c8a56a", eye = "#e8a23a", claw: string = GEAR.paper): Rig {
  const parts: Part[] = [];
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => (parts[parts.length] = new Part(parent, x, y, z));
  const body = part(top, 0, 0, 0);
  // A long, stocky barrel slung low: deepest at the chest, the back rising to an arch over the hips and sloping
  // down to the shoulders, the rump rounding off to the tail.
  const trunk: Span[] = [[-6, 2.1, 2.1, 5.3], [-5.1, 3.1, 2.9, 6.2], [-3, 3.6, 3.2, 6.6], [-0.6, 3.7, 3.3, 6.2], [1.6, 3.9, 3.5, 5.7], [3.5, 3.7, 3.4, 5.4], [4.8, 2.8, 2.8, 5.1]];
  lengthwise(body, fur, trunk);
  // Dark underneath, and the chest and shoulders dark too.
  pelt(body, dark, trunk, -4.6, 4.4, Math.PI - 0.95, Math.PI + 0.95, 0.12);
  pelt(body, dark, trunk, 2, 4.9, Math.PI - 1.7, Math.PI + 1.7, 0.1);
  // The signature stripe: a pale band along each flank from the shoulder back over the haunch, widening toward
  // the rump and running on into the root of the tail.
  for (const s of [-1, 1]) {
    pelt(body, band, trunk, -5.7, 1.2, s * (HALF_PI - 0.75), s * (HALF_PI + 0.25), 0.1);
    pelt(body, tone(band, 0.06), trunk, -5.8, -2.6, s * (HALF_PI - 0.9), s * (HALF_PI + 0.1), 0.14);
  }
  // Shaggy fur lying back over the shoulders, back and flanks in rows, the flank rows pale where the band is, and a
  // ragged dark fringe hanging off the belly and the chest.
  for (let row = 0; row < 11; row++) {
    const z = 4.4 - row * 0.95;
    for (let i = 0; i < 9; i++) {
      const a = -1.9 + (3.8 * (i + (row % 2) * 0.5)) / 9;
      const pale = z < 1.2 && Math.abs(a) > 0.95 && Math.abs(a) < 1.9;
      furTuft(body, pale ? tone(band, row % 2 ? -0.05 : 0.04) : row % 2 ? dark : tone(fur, 0.05), trunk, z, a, 1.2 + ((i + row) % 3) * 0.3);
    }
    for (const s of [-1, 1]) for (const a of [2.1, 2.5]) furTuft(body, dark, trunk, z + 0.3, s * a, 1.4 + ((row + (a > 2.3 ? 1 : 0)) % 3) * 0.35);
  }
  // The head, carried low and forward on a thick neck, about level with the shoulders. It is built from flat faces and
  // hard edges, not rounds: a low, flat-topped skull, wide across the brow, and a wedge of a muzzle tapering from it.
  const head = part(top, 0, 6.3, 5.2);
  const crown = tone(fur, 0.04);
  const face = tone(band, -0.28);
  // The neck, thick, running back into the shoulders.
  head.box(fur, 5.4, 4, 3.4, 0, -0.5, -2.6);
  head.box(dark, 4.6, 1.4, 3, 0, -1.9, -2.4);
  // The skull: a flat-topped block, the crown in the coat's colour, a paler band across the brow, and tan down the sides to the cheeks.
  head.box(crown, 6.2, 3.4, 4.2, 0, 0, 0.6);
  head.box(band, 6.3, 0.3, 1.5, 0, 1.6, 1.7);
  for (const s of [-1, 1]) head.box(face, 0.3, 2.9, 3.6, s * 3.1, -0.1, 0.4);
  // The mask: one wedge of dark from the brow down to the nose, narrowing from the full width of the skull to a blunt tip. The nose is black.
  head.shape(dark, [[-3.15, 1.5, 1.7], [3.15, 1.5, 1.7], [-3.15, -1.75, 1.7], [3.15, -1.75, 1.7], [-1.5, 0.8, 5.3], [1.5, 0.8, 5.3], [-1.4, -1, 5.3], [1.4, -1, 5.3]]);
  head.box(OUTLINE, 1.7, 1, 0.5, 0, 0.1, 5.4);
  // The jaw: a dark wedge under the muzzle, a line of shadow between.
  head.shape(OUTLINE, [[-2.6, -1.7, 1.2], [2.6, -1.7, 1.2], [-1.2, -1.3, 5], [1.2, -1.3, 5], [-1.1, -1.9, 5], [1.1, -1.9, 5], [-2.4, -2.3, 1.4], [2.4, -2.3, 1.4]]);
  for (const s of [-1, 1]) {
    // Small round ears set low and wide on the sides of the skull, pale at the rim.
    head.ball(dark, 0.9, s * 3.1, 1.2, -0.6, 0, [0.6, 1, 0.9]);
    head.ball(tone(band, -0.15), 0.55, s * 3.3, 1.2, -0.45, 0, [0.5, 1, 0.8]);
    // Small eyes set toward the front, in the mask.
    head.glowBall(eye, 0.3, s * 2.1, 0.6, 2.1);
    // Short fangs showing at the corner of the lip.
    head.shape(GEAR.paper, [[s * 0.9, -1.2, 4.7], [s * 1.3, -1.2, 4.7], [s * 1.1, -2.1, 4.85]]);
  }
  // A long, bushy tail trailing back and down from the hips, pale where it leaves the stripe, dark and ragged toward its tip.
  const tail = part(top, 0, 8.4, -5.6);
  lengthwise(tail, fur, [[0.5, 1, 1], [-0.8, 1.6, 1.6], [-3, 1.9, 1.8], [-5.2, 1.6, 1.5], [-6.6, 1.1, 1]], 7, 0, 0, 0, 0.5);
  lengthwise(tail, band, [[0.3, 1.1, 1.1], [-0.8, 1.7, 1.7], [-2.2, 2, 1.9], [-3, 2, 1.85]], 7, 0, 0, 0, 0.5);
  lengthwise(tail, dark, [[-4.6, 1.7, 1.6], [-6.4, 1.3, 1.2], [-7.6, 0.8, 0.7], [-8.2, 0.2, 0.2]], 6, 0, 0, 0, 0.5);
  // Short, thick legs: the forelegs stouter, and each ending in a broad paw (the soles are 3.6 down from the hip).
  const legs = [[-2.6, 3.3], [2.6, 3.3], [-2.5, -3.8], [2.5, -3.8]].map(([x, z]) => {
    const leg = part(top, x, 3.6, z);
    const rings: Ring[] = z > 0 ? [[1.6, 1.8, 2.1, -0.1], [-0.4, 1.55, 1.75, 0.1], [-2.2, 1.4, 1.6, 0.25], [-3.3, 1.8, 2.15, 0.5]] : [[1.8, 1.9, 2.3, -0.3], [-0.3, 1.55, 1.85, -0.3], [-2, 1.35, 1.6, -0.1], [-3.3, 1.7, 2, 0.35]];
    leg.loft(dark, domed(rings), 8);
    leg.shape(tone(dark, -0.05), sym([[1.55, -3.6, -1.2], [1.65, -3.6, 1.2], [1.25, -3.6, 2.3], [0, -3.6, 2.6], [1.5, -2.8, -1.1], [1.55, -2.8, 1.2], [0, -2.8, 2.2]]));
    // Five long claws fanned across the paw, each curving down at its tip.
    for (const cx of [-1.1, -0.55, 0, 0.55, 1.1]) leg.shape(claw, [[cx - 0.22, -3.2, 2.2], [cx + 0.22, -3.2, 2.2], [cx * 1.1, -3.1, 3], [cx * 1.2, -3.75, 3.65]]);
    return leg;
  });
  const paws = [legs[0], legs[1]].map((leg) => pawOf(leg, new THREE.Vector3(0, -3.75, 3.65)));
  // The head stooped a little more than a bear's, to keep it low.
  return { parts, animate: fourLegs(top, legs, head, tail, 3.8, 9.8, 0.25, paws), getUp: BEAST_GET_UP, claws: true, breathes: true, flares: true };
}
