// Skeletons and drowned sailors.

import * as THREE from "three";
import { tint } from "../tentacle";
import { SEA_FLOOR, barnacles, coralTuft, dripAt, jawClack, kelpStrand, swayKelp } from "../drownedKit";
import { dropAt, makeSpray, sway, throwSpray } from "../waterBody";
import { Anim, BIPED_GET_UP } from "./acts";
import { strut } from "./beastKit";
import { Biped, KNEE, biped } from "./biped";
import { Pt, Ring, sym } from "./geometry";
import { HALF_PI, OUTLINE } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";
import { bowAcross, stringBow } from "./heldGear";
import { apply } from "./sling";

/**
 * One of the smugglers' dead: a skeleton with a rusted cutlass and a scrap of its old bandana; or, `bow`, a Skeleton Archer in a
 * ragged hood with a quiver on its back and a strung bow it draws and looses as an Archer does (heldGear's bow). `drowned`: one
 * of a Warlock's sunken sailors, called up off the sea floor: the same bones, sea-green, handed on to drownedSailor to dress.
 */
export function skeleton(top: THREE.Group, drowned?: "cutlass" | "pistol", bow = false): Rig {
  const parts: Part[] = [];
  const b = biped(top, parts);
  // A Skeleton Archer's bones are older and greyer than a plain skeleton's.
  const bone = drowned ? SEA_FLOOR.bone : bow ? "#d2ccb6" : "#e8e2d0";
  const dim = drowned ? SEA_FLOOR.hollow : bow ? "#a39d88" : "#c9c1aa";
  const rag = "#8a3b2f";
  for (const [thigh, shin, foot] of [[b.thighR, b.shinR, b.footR], [b.thighL, b.shinL, b.footL]]) {
    // A thigh bone from a round head at the hip, a kneecap, a shin bone, and a long bony foot.
    thigh.loft(bone, [[0.55, 0.5, 0.5], [0.15, 0.72, 0.72], [-0.5, 0.48, 0.48], [-1.9, 0.4, 0.4], [-2.55, 0.62, 0.6]], 6);
    shin.ball(dim, 0.72, 0, -0.05, 0.15);
    shin.loft(bone, [[-0.15, 0.58, 0.56], [-0.8, 0.4, 0.4], [-2, 0.36, 0.36], [-2.45, 0.52, 0.52]], 6);
    foot.shape(bone, sym([[0.6, 0, -0.85], [0.72, 0, 1], [0.45, 0, 2.05], [0, 0, 2.2], [0.48, 0.55, -0.7], [0.42, 0.42, 1], [0, 0.48, 1.9], [0, 0.85, -0.5]]));
  }
  const t = b.torso;
  // The pelvis, a bowl wider at its rim; the spine up the back, a knuckle of bone at each vertebra.
  t.loft(dim, [[-0.3, 1.5, 0.95, 0.05], [0.45, 2.3, 1.25], [1.4, 2.65, 1.35, -0.1]], 8);
  const spine: Ring[] = [];
  for (let i = 0, y = 1.1; y <= 6.9; i++, y += 0.48) spine.push([y, i % 2 ? 0.66 : 0.46, i % 2 ? 0.62 : 0.44]);
  t.loft(bone, spine, 6, 0, 0, -0.6);
  // Three ribs a side, sweeping round from the spine and down to the breastbone.
  ([[2.4, 2.35], [3.6, 2.65], [4.8, 2.75]] as const).forEach(([y, w]) => {
    for (const s of [-1, 1]) {
      const at = (k: number): Pt => {
        const a = Math.PI * (1 - k);
        return [s * Math.sin(a) * w, y - 0.55 * k, Math.cos(a) * 1.35 + 0.2];
      };
      const steps = [0, 0.25, 0.5, 0.75, 0.93];
      for (let i = 0; i + 1 < steps.length; i++) strut(t, dim, at(steps[i]), at(steps[i + 1]), 0.3, 0.3, 5);
    }
  });
  strut(t, bone, [0, 1.75, 1.5], [0, 5.3, 1.6], 0.4, 0.5);
  // Collarbones out to the round of each shoulder.
  strut(t, bone, [-3.9, 5.75, 0.15], [3.9, 5.75, 0.15], 0.42);
  for (const s of [-1, 1]) t.ball(bone, 0.78, s * 4.3, 5.6, 0, 1);
  for (const arm of [b.armR, b.armL]) {
    arm.loft(bone, [[0.4, 0.52, 0.52], [0, 0.58, 0.58], [-0.6, 0.4, 0.4], [-1.9, 0.36, 0.36], [-2.3, 0.52, 0.52]], 6);
    arm.ball(dim, 0.62, 0, -2.35, -0.05);
    arm.loft(bone, [[-2.4, 0.46, 0.46], [-3.2, 0.34, 0.34], [-4.2, 0.38, 0.4], [-4.5, 0.48, 0.48]], 6);
    // A bony hand: a narrow palm and the fingers curled under it.
    arm.shape(bone, sym([[0.5, -4.35, 0.45], [0.5, -4.35, -0.35], [0.62, -5.2, 0.7], [0.55, -5.4, -0.4], [0.3, -5.95, 0.35], [0, -6, 0.85], [0, -5.7, -0.45]]));
  }
  // The skull, round over a narrower jaw, hollow eyes and a nose hole.
  const h = b.head;
  const skull: Ring[] = [[1.5, 2.25, 2.1, 0.55], [2.3, 2.85, 2.65, 0.3], [3.5, 3.1, 2.9, 0], [4.9, 3.05, 2.85, -0.1], [5.8, 2.45, 2.35, -0.15], [6.3, 1, 1, -0.15]];
  h.loft(bone, skull, 10);
  // A drowned one's jaw hangs on a hinge under the skull, so it can clack; a plain skull's is part of it.
  const jaw = drowned ? new Part(h.joint, 0, 1.7, 0) : h;
  if (drowned) parts.push(jaw);
  const jy = drowned ? 1.7 : 0;
  jaw.loft(dim, [[0.05 - jy, 1.45, 1.15, 0.95], [0.55 - jy, 1.9, 1.5, 0.85], [1.65 - jy, 2.15, 1.85, 0.6]], 8);
  for (const s of [-1, 1]) h.ball(OUTLINE, 1, s * 1.3, 3.45, 2.55, 1, [0.82, 0.92, 0.5]);
  h.shape(OUTLINE, sym([[0.42, 2.55, 2.2], [0.42, 2.55, 2.95], [0, 1.75, 2.2], [0, 1.75, 2.95]]));
  for (const x of [-1.2, -0.4, 0.4, 1.2]) jaw.shape(bone, [[x - 0.26, 1.55 - jy, 1.9], [x + 0.26, 1.55 - jy, 1.9], [x - 0.22, 1.55 - jy, 2.45 - Math.abs(x) * 0.18], [x + 0.22, 1.55 - jy, 2.45 - Math.abs(x) * 0.18], [x, 0.75 - jy, 2.25 - Math.abs(x) * 0.18]]);
  // One of the drowned: the same bones, dressed and animated on their own (see drownedSailor).
  if (drowned) return drownedSailor(top, b, parts, drowned, jaw);
  if (bow) return boneArcher(b, parts, bone, dim);
  // The bandana tied over its crown, a tail of it hanging behind.
  h.loft(rag, [[4.55, 3.2, 3, -0.1], [5.1, 3.18, 2.98, -0.11], [5.85, 2.6, 2.5, -0.15], [6.45, 1.15, 1.15, -0.15]], 10);
  h.ball(rag, 0.6, 1.9, 5.05, -2.75, 0);
  h.shape(rag, [[1.55, 5.1, -2.7], [2.35, 5.1, -2.65], [2.65, 2.7, -3.15], [3.3, 2.95, -3], [2.2, 4.3, -3.2]]);
  const w = b.heldR;
  const wood = "#6b4a2b";
  const rust = "#a3896a";
  // A rusted cutlass: a wrapped grip, a knuckle guard, and a broad blade curving forward to its point.
  w.loft(wood, [[-0.7, 0.36, 0.36], [1.1, 0.42, 0.42]], 6);
  w.ball(wood, 0.5, 0, -0.85, 0);
  w.shape(wood, sym([[1.4, 1.15, 0.65], [1.4, 1.5, 0.65], [1.4, 1.15, -0.2], [1.4, 1.5, -0.2], [0.5, 1.0, 0.85], [0.5, 1.65, 0.85], [0.5, 1.0, -0.45], [0.5, 1.65, -0.45]]));
  w.shape(rust, sym([[0.5, 1.5, 0.14], [0.5, 1.5, -0.14], [0.6, 6.3, 0.32], [0.6, 6.3, 0.02]]));
  w.shape(rust, [...sym([[0.6, 6.1, 0.32], [0.6, 6.1, 0.02], [0.42, 8, 0.82], [0.42, 8, 0.52]]), [0, 9.05, 1.35], [0, 9, 1.08]]);
  apply(b, { tilt: 0.55 });
  return { parts, animate: b.animate, acts: true, getUp: BIPED_GET_UP };
}
/**
 * A Skeleton Archer, dressed on the bones skeleton() drew: a ragged hood over its skull with the face looking out of it and a
 * torn mantle over its shoulders, grave-light burning pale green in its sockets, a quiver of arrows slung across its back,
 * and a bow made of bone in its left fist (two long bones lashed at a wrapped grip, knuckles of bone down each limb), strung
 * with sinew and drawn and loosed as an Archer's is (heldGear stringBow, which also hides a knife in the drawing hand).
 */
function boneArcher(b: Biped, parts: Part[], bone: string, dim: string): Rig {
  const hood = "#3b4232";
  const hem = "#2a2f24";
  const leather = "#5a3d26";
  const h = b.head;
  const t = b.torso;
  // The hood: round the back and top of the skull, set back so the face looks out of it, a point at the crown.
  h.loft(hood, [[1.4, 2.6, 2.3, -1.1], [2.6, 3.3, 2.85, -0.6], [4, 3.45, 3.1, -0.35], [5.3, 3.2, 2.95, -0.3], [6.3, 2.2, 2.1, -0.4], [7.1, 0.5, 0.5, -0.9]], 10);
  // The mantle hanging off it over the shoulders, its hem torn into points.
  t.loft(hood, [[7.4, 1.9, 1.7, -0.3], [6.4, 4.4, 2.2, -0.3], [5.2, 4.7, 2.3, -0.35]], 10);
  for (const [x, z] of [[-3.8, 0.6], [-2, -1.9], [0, -2.1], [2, -1.9], [3.8, 0.6], [-2.4, 1.6], [2.4, 1.6]] as const) {
    t.shape(hem, [[x - 0.7, 5.25, z], [x + 0.7, 5.25, z], [x, 4.1, z * 1.03]]);
  }
  // A quiver slung across the back, from the right hip up past the left shoulder, the fletching of its arrows standing out of its mouth.
  strut(t, leather, [1.6, 1.6, -1.9], [-1.9, 6.9, -1.9], 0.75, 0.85, 8);
  strut(t, hem, [1.2, 3.4, -1.15], [-3.6, 5.9, 0.2], 0.16);
  for (const [dx, dz] of [[0, 0], [0.45, 0.25], [-0.35, 0.3]] as const) {
    t.ball(bone, 0.32, -2.15 + dx, 7.8, -1.9 + dz, 0, [0.35, 1.6, 0.9]);
    strut(t, dim, [-1.95 + dx, 6.8, -1.9 + dz], [-2.15 + dx, 7.4, -1.9 + dz], 0.08);
  }
  // Grave-light in its sockets.
  for (const s of [-1, 1]) h.glowBall(GRAVE_LIGHT, 0.4, s * 1.3, 3.4, 2.75);
  // The bow: two long bones curving back from a wrapped grip to knobbed tips, knuckles of bone down each.
  const bowPart = bowAcross(b);
  const tip = { x: -2.2, y: 4.8 };
  for (const s of [-1, 1]) {
    const at = (k: number): Pt => [tip.x * k ** 1.7, s * tip.y * k, 0];
    for (let i = 0; i < 6; i++) strut(bowPart, i % 2 ? dim : bone, at(i / 6), at((i + 1) / 6), 0.3 - i * 0.03, 0.27 - i * 0.03, 5);
    for (const k of [0.35, 0.65]) bowPart.ball(dim, 0.26, ...at(k));
    bowPart.ball(bone, 0.3, ...at(1));
  }
  bowPart.cyl(leather, 0.4, 0.4, 1.5, 0, 0, 0, 6);
  apply(b, stringBow(b, bowPart, tip, { string: "#8a7a5c", shaft: bone, head: dim, fletching: hem }));
  return { parts, animate: b.animate, loose: b.loose, acts: true, getUp: BIPED_GET_UP };
}
/** The pale green grave-light a Skeleton Archer's sockets burn with (its Piercing Arrow and Bone Arrow burn with it too). */
const GRAVE_LIGHT = "#b8f08a";
/** Which blows swing the blade (a drowned cutlass flings water off it as it comes round). */
const SAILOR_SWINGS = new Set(["strike", "heavy", "slam", "slices", "pounce", "stab"]);
/**
 * One of a Warlock's sunken sailors, dressed on the bones skeleton() drew: barnacles and coral crusted on sea-green
 * bone, rotted sailor's clothes, kelp over the shoulders, dark empty eyes, and water always running
 * off it (drownedKit.ts). The `cutlass` is a squat brawler in a bandana and a torn striped shirt, a rusted cutlass
 * that flings spray as it swings; the `pistol` a leaner gunner in a long coat and a battered tricorn with a broken
 * feather, a flintlock it aims and fires (kick and smoke are the biped's own, see Biped.armed). Slow swaying as if
 * still under water, a jaw that clacks, a shambling half-floating walk; a hit rattles it and throws drops; down, it
 * falls as any biped does, into its bones and kelp.
 */
function drownedSailor(top: THREE.Group, b: Biped, parts: Part[], kind: "cutlass" | "pistol", jaw: Part): Rig {
  const gunner = kind === "pistol";
  const part = (parent: THREE.Object3D, x: number, y: number, z: number) => {
    const p = new Part(parent, x, y, z);
    parts.push(p);
    return p;
  };
  const t = b.torso;
  const h = b.head;
  const w = b.heldR;
  const cloth = gunner ? "#2f4d5e" : "#bdb79c";
  const stripe = "#2e4660";
  const patch = "#7a6f56";
  const brass = "#a78a3c";
  const iron = "#5d6670";
  const wood = "#6b4a2b";
  const rust = "#8f6a4c";

  // --- Bare bones: barnacles on the bone, coral growing out of it.
  barnacles(t, [[3.9, 5.95, 0.5], [-4.4, 5.3, 0.3], [1.7, 0.6, 1.2], [-0.6, 3.6, -0.75], [-2.4, 2.2, 1.5]], 0.3);
  barnacles(h, [[2.4, 3.1, 1.6], [-2.1, 4.1, 1.5], [0.2, 5.6, 2.2]], 0.3);
  coralTuft(t, [4.5, 6.1, 0], 1.1);
  coralTuft(h, [-2.7, 4.6, 0.3], 0.9, "#d9928a");
  for (const [shin, s] of [[b.shinR, -1], [b.shinL, 1]] as const) {
    barnacles(shin, [[s * 0.3, -1.1, 0.5]], 0.28);
    // The sea's pale sheen where it is wettest.
    shin.ball(SEA_FLOOR.sheen, 0.22, 0, -1.2, 0.58, 0, [0.5, 2.2, 0.4]);
  }
  for (const arm of [b.armR, b.armL]) barnacles(arm, [[0.25, -1.4, 0.35]], 0.26);
  for (const [x, y, z] of [[-1.3, 5.7, 2.05], [1.5, 5.4, 2.15], [-3.9, 6.1, 0.1]] as const) (z > 1 ? h : t).ball(SEA_FLOOR.sheen, 0.3, x, y, z, 0, [1.6, 0.35, 0.6]);

  // --- Clothes, torn.
  const rags = (p: Part, color: string, n: number, rx: number, rz: number, y: number, size: number) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + 0.4;
      p.cone(color, size * (0.8 + (i % 3) * 0.2), size * 2.2 * (0.7 + (i % 2) * 0.6), Math.sin(a) * rx, y, Math.cos(a) * rz, 4, [Math.PI, 0, 0]);
    }
  };
  if (gunner) {
    // A long coat, hanging past the hips in ragged skirts, one lapel turned back and brass buttons down its front.
    t.loft(cloth, [[5.4, 2.95, 1.75], [3.6, 2.85, 1.65], [1.4, 2.8, 1.7], [-0.8, 3.2, 1.95], [-2.6, 3.5, 2.1]], 9);
    t.loft(tint(cloth, "#8fb0b0", 0.25), [[5.5, 3.05, 1.82], [5.1, 3.0, 1.8]], 9);
    rags(t, cloth, 8, 3.3, 2.0, -2.9, 0.6);
    for (const y of [4.6, 3.6, 2.6, 1.6]) t.ball(brass, 0.2, 0, y, 1.82, 0, [1, 1, 0.5]);
    t.shape(tint(cloth, "#8fb0b0", 0.3), [[-0.4, 5.5, 1.7], [-2.2, 5.2, 1.55], [-0.6, 3.3, 1.8], [-2.5, 3.7, 1.6]]);
    // Wrists of torn cuff.
    for (const arm of [b.foreR, b.foreL]) arm.loft(cloth, [[-0.4, 0.7, 0.7], [-1.9, 0.78, 0.78]], 6);
    for (const arm of [b.armR, b.armL]) arm.loft(cloth, [[0.5, 0.88, 0.88], [-1, 0.84, 0.84], [-2.3, 0.9, 0.9]], 6);
  } else {
    // A striped shirt in tatters over the lower ribs (the upper bare), a sash knotted at the hip, tattered breeches.
    t.loft(cloth, [[1.7, 2.75, 1.55], [2.6, 2.8, 1.65], [3.5, 2.6, 1.5]], 9);
    for (const y of [1.95, 2.55, 3.15]) t.loft(stripe, [[y - 0.14, 2.82, 1.7], [y + 0.14, 2.86, 1.72]], 9);
    rags(t, cloth, 7, 2.7, 1.5, 1.5, 0.5);
    t.shape(cloth, [[-3.3, 4.4, 0.4], [-2.2, 3.6, 1.1], [-3.8, 3.4, 0.3], [-3.4, 2.2, 0.6]]);
    t.loft("#8a3340", [[1.0, 2.7, 1.5], [1.9, 2.78, 1.58]], 9);
    t.ball("#8a3340", 0.55, 2.7, 1.5, 1.1);
    t.cone("#8a3340", 0.45, 1.8, 2.9, 0.5, 1.2, 4, [Math.PI, 0, 0.2]);
    t.cone("#6c2530", 0.4, 2.3, 2.3, 0.2, 1.4, 4, [Math.PI, 0, -0.15]);
    // A sleeve rag on one arm, a stripe on it.
    b.armL.loft(cloth, [[0.5, 0.9, 0.9], [-0.9, 0.86, 0.86], [-1.7, 0.95, 0.95]], 6);
    b.armL.loft(stripe, [[-0.5, 0.92, 0.92], [-0.8, 0.9, 0.9]], 6);
    rags(b.armL, cloth, 4, 0.8, 0.8, -1.8, 0.3);
  }
  for (const [thigh, shin, side] of [[b.thighR, b.shinR, -1], [b.thighL, b.shinL, 1]] as const) {
    // Breeches gone to rags above the knee (the gunner's coat hides most of them), a torn cuff on one shin.
    const pants = gunner ? "#33383f" : "#3f4a55";
    thigh.loft(pants, [[0.6, 1.05, 1.05], [-0.8, 1.0, 1.0], [-1.9, 1.15, 1.15]], 7);
    rags(thigh, pants, 5, 0.95, 0.95, -2.05, 0.3);
    if (side > 0 && !gunner) thigh.shape(patch, sym([[0.95, -0.2, 0.7], [0.95, -1.1, 0.7], [1.05, -0.3, 0.1], [1.05, -1.2, 0.1]]));
    if (side < 0) {
      shin.loft(pants, [[-0.1, 0.7, 0.7], [-0.9, 0.68, 0.68]], 6);
      rags(shin, pants, 4, 0.6, 0.6, -0.95, 0.22);
    }
  }

  // --- Headwear.
  if (gunner) {
    // A battered tricorn: a three-cornered brim of sodden felt round a low crown, gold lace along its edge, and a broken feather.
    const felt = "#26303a";
    h.loft(felt, [[5.15, 4.3, 4.3], [5.5, 4.3, 4.3]], 3, 0, 0, -0.15, [0, Math.PI, 0]);
    h.loft(felt, [[5.3, 2.75, 2.6, -0.15], [6.6, 2.5, 2.35, -0.15], [7.1, 1.6, 1.5, -0.15]], 8);
    h.loft(brass, [[5.45, 2.8, 2.65, -0.15], [5.8, 2.75, 2.6, -0.15]], 8);
    h.loft(felt, [[5.1, 4.4, 4.4], [5.2, 4.4, 4.4]], 3, 0, 0, -0.15, [0, Math.PI, 0]);
    // A feather snapped halfway and drooping: the quill up, then the vane hanging off the break.
    strut(h, "#d9dccd", [2.1, 6.2, 0.3], [3.4, 8.4, 0.2], 0.16, 0.12, 4);
    strut(h, "#9fc7c0", [3.4, 8.4, 0.2], [4.6, 7.2, 0.3], 0.34, 0.06, 4);
    barnacles(h, [[2.6, 5.7, 1.5], [-1.4, 6.2, 1.8]], 0.26);
  } else {
    // A sodden kerchief over the crown, its knot behind with two tails, and an old patch over one socket.
    h.loft("#2f5a73", [[4.55, 3.2, 3, -0.1], [5.1, 3.18, 2.98, -0.11], [5.85, 2.6, 2.5, -0.15], [6.45, 1.15, 1.15, -0.15]], 10);
    h.loft("#e1dccb", [[4.9, 3.22, 3.02, -0.1], [5.05, 3.22, 3.02, -0.1]], 10);
    h.ball("#2f5a73", 0.7, 1.9, 5.05, -2.75, 0);
    h.cone("#2f5a73", 0.55, 2.8, 2.2, 3.6, -3.1, 4, [Math.PI - 0.25, 0, 0.1]);
    h.cone("#27475b", 0.5, 2.3, 1.2, 3.8, -3.2, 4, [Math.PI - 0.2, 0, -0.2]);
    h.shape("#1b1830", [[-1.9, 4.2, 2.35], [-0.7, 4.2, 2.5], [-0.8, 2.8, 2.5], [-2, 2.9, 2.35]]);
    h.shape("#1b1830", [[-3, 5.1, 0], [-0.9, 4.4, 2.3], [-2.9, 4.8, 0.2], [-1.2, 4.0, 2.4]]);
  }

  // --- Kelp over the shoulders and from the hips, each strand its own length.
  const spawn = (parent: Part | null, x: number, y: number, z: number) => part((parent ?? t).joint, x, y, z);
  const strands = (
    gunner
      ? [[-3.6, 5.9, 0.4, 3.4], [3.4, 5.9, -0.2, 2.6], [-1.6, 5.9, -1.3, 4.4], [2.4, 1.4, -1.9, 2.9]]
      : [[-3.8, 5.9, 0.5, 3.6], [-1.9, 6, -0.8, 2.4], [3.5, 5.9, 0.1, 3.0], [1.2, 6, -1.3, 4.2], [-2.2, 0.9, 1.6, 2.6]]
  ).map(([x, y, z, len]) => kelpStrand(spawn, [x, y, z], len, 0.55, 2));

  // --- What is carried.
  if (gunner) {
    // A flintlock held out, barrel level and a little up: a curved wooden butt, the lock and its hammer, a belled muzzle.
    strut(w, wood, [0, 0.4, -0.3], [0, -1.7, -1.5], 0.42, 0.5, 6);
    w.ball(brass, 0.5, 0, -1.8, -1.55);
    w.loft(wood, [[0.4, 0.4, 0.4], [3.4, 0.42, 0.42]], 6, 0, 0.55, 0, [HALF_PI, 0, 0]);
    strut(w, iron, [0, 1.33, 0.4], [0, 1.33, 7.1], 0.32, 0.32, 8);
    strut(w, iron, [0, 1.33, 7.1], [0, 1.33, 7.7], 0.5, 0.42, 8);
    w.shape(iron, sym([[0.3, 0.7, 0.2], [0.3, 1.2, 0.2], [0.3, 0.7, 1.8], [0.3, 1.2, 1.8]]));
    strut(w, iron, [0, 1.5, 0.3], [0, 2.2, -0.3], 0.15);
    w.ball(SEA_FLOOR.crust, 0.26, 0.38, 1.55, 3.8);
    w.ball(SEA_FLOOR.weed, 0.22, 0.2, 0.2, 1.2);
    apply(b, { tilt: -0.4 });
    b.armed(false, w.joint, [0, 1.33, 7.7], 1);
  } else {
    // A rusted cutlass: a wrapped grip, a brass knuckle guard, a broad notched blade curving forward to its point, a barnacle on it.
    w.loft(wood, [[-0.7, 0.36, 0.36], [1.1, 0.42, 0.42]], 6);
    w.ball(brass, 0.55, 0, -0.85, 0);
    w.shape(brass, sym([[1.4, 1.15, 0.7], [1.4, 1.55, 0.7], [1.4, 1.15, -0.25], [1.4, 1.55, -0.25], [0.5, 1.0, 0.9], [0.5, 1.7, 0.9], [0.5, 1.0, -0.5], [0.5, 1.7, -0.5]]));
    w.shape(tint("#6e4c38", rust, 0.5), sym([[0.5, 1.5, 0.15], [0.5, 1.5, -0.15], [0.62, 6.3, 0.34], [0.62, 6.3, 0.02]]));
    w.shape(tint(rust, "#d2b28c", 0.8), [...sym([[0.62, 6.1, 0.34], [0.62, 6.1, 0.02], [0.45, 8.1, 0.86], [0.45, 8.1, 0.54]]), [0, 9.2, 1.4], [0, 9.1, 1.1]]);
    w.shape("#1b1830", [[0.62, 3.4, 0.4], [1.0, 3.7, 0.2], [0.62, 4, 0.4]]);
    w.ball(SEA_FLOOR.crust, 0.32, 0.4, 5, 0.3);
    w.ball(SEA_FLOOR.crust, 0.24, 0.55, 5.4, 0.2);
    w.ball(SEA_FLOOR.weed, 0.28, 0.2, 1.7, 0.6, 0, [0.7, 2.2, 0.7]);
    apply(b, { tilt: 0.55 });
  }

  // --- Water always running off it, and a flock of drops for a hit (and for the cutlass's swing).
  const drips = Array.from({ length: 6 }, () => part(top, 0, 0, 0).ball(SEA_FLOOR.drip, 0.3, 0, 0, 0, 0, [0.7, 1.3, 0.7]));
  const sources: [THREE.Object3D, Pt][] = [
    [b.foreR.joint, [0, -3.2, 0.3]], [b.foreL.joint, [0, -3.2, 0.3]], [t.joint, [-2.6, -1.8, 1.4]], [jaw.joint, [0, -0.2, 2.4]], [b.shinL.joint, [0, -1.8, 0.4]], [t.joint, [3, 3.5, 1.2]],
  ];
  const spray = makeSpray(8, gunner ? 5 : 3);
  const flock = spray.drops.map(() => part(top, 0, 0, 0).ball(SEA_FLOOR.drip, 0.4, 0, 0, 0, 0, [0.8, 1.1, 0.8]));
  const was = { hitN: -1, swingN: -1, move: 0, at: new THREE.Vector3(), from: new THREE.Vector3() };
  const crouch = gunner ? 0.12 : 0.4;

  const animate = (a: Anim) => {
    b.animate(a);
    const clock = a.t;
    const stood = !a.lying && !a.getUp && a.sitting === 0 && a.floor === 0 && a.oars < 0 && !a.grip;
    was.move += ((Math.abs(a.swing) > 0.02 ? 1 : 0) - was.move) * 0.12;
    const moving = stood ? was.move : 0;
    const quiet = stood && !a.act ? 1 - moving : 0;
    const hit = a.act?.kind === "hit" ? a.act.t : -1;

    // Jaw: clacks now and then; chattering at a hit; hanging open when down.
    jaw.joint.rotation.x = a.lying ? 0.4 : jawClack(clock, 0.3) + (hit >= 0 && hit < 0.5 ? Math.abs(Math.sin(hit * 40)) * 0.3 : 0);

    if (stood) {
      // Squat or lean: knees bent (cutlass), a hunch forward (gunner).
      const bend = crouch * (1 - a.sitting);
      for (const thigh of [b.thighL, b.thighR]) thigh.joint.rotation.x -= bend * 0.9;
      for (const shin of [b.shinL, b.shinR]) shin.joint.rotation.x += bend * 1.8;
      for (const foot of [b.footL, b.footR]) foot.joint.rotation.x -= bend * 0.9;
      top.position.y -= 2 * -KNEE * (1 - Math.cos(bend * 0.9));
      if (gunner) {
        t.joint.rotation.x += 0.1;
        h.joint.rotation.x -= 0.06;
      }
      // At rest it sways as if still in the current, its head and arms drifting a beat behind.
      const s = quiet;
      t.joint.rotation.z += sway(clock, 0, 0.055, 0.7) * s;
      t.joint.rotation.x += sway(clock, 1, 0.035, 0.55) * s;
      h.joint.rotation.z += sway(clock, 2, 0.07, 0.7) * s;
      h.joint.rotation.x += 0.07 * s;
      b.armL.joint.rotation.z += sway(clock, 3, 0.07, 0.7) * s;
      b.armR.joint.rotation.z -= sway(clock, 3.5, 0.06, 0.7) * s;
      top.position.y += sway(clock, 0, 0.12, 0.6) * s;
      // Walking: shambling, a lean forward, the head lolling, and every step half afloat.
      const k = moving;
      t.joint.rotation.x += 0.1 * k;
      t.joint.rotation.z += a.swing * 0.09 * k;
      h.joint.rotation.z -= a.swing * 0.1 * k;
      h.joint.rotation.x += 0.12 * k;
      top.position.y += (0.3 + 0.3 * Math.sin(clock * 4.6)) * k;
      b.armL.joint.rotation.z += 0.12 * k;
      b.armR.joint.rotation.z -= 0.12 * k;
    }
    // A hit: rattled, the bones chattering.
    if (hit >= 0 && hit < 0.45) {
      const r = (1 - hit / 0.45) * Math.sin(hit * 70);
      t.joint.rotation.z += r * 0.12;
      h.joint.rotation.z -= r * 0.18;
      b.armL.joint.rotation.z += r * 0.2;
      b.armR.joint.rotation.z -= r * 0.2;
    }

    // Kelp, swaying in the slow current (and streaming a little when it walks).
    strands.forEach((strand, i) => swayKelp(strand, clock, i, 0.17 + 0.1 * moving + (hit >= 0 && hit < 0.4 ? 0.3 : 0), 1 + moving));

    // Drips: a bead swells at its source, falls, and is gone at the ground.
    top.updateWorldMatrix(true, false);
    drips.forEach((drip, i) => {
      const [from, at] = sources[i % sources.length];
      was.at.set(...at);
      from.localToWorld(was.at);
      top.worldToLocal(was.at);
      const d = dripAt(clock, i, a.lying ? 0.2 : 0.45);
      const y = was.at.y - d.fall - 0.6;
      drip.joint.position.set(was.at.x, Math.max(y, 0.2), was.at.z);
      drip.joint.scale.setScalar(y < 0.3 || a.down ? 0.001 : Math.max(0.001, d.size));
    });

    // A burst of drops off a hit (from the chest) and off the cutlass's blade as it comes round.
    if (a.act?.kind === "hit" && a.act.n !== was.hitN && hit < 0.15) {
      was.hitN = a.act.n;
      throwSpray(spray, clock, was.from.set(0, 9, 1.5), Math.PI, 1.1, 12);
    } else if (!gunner && a.act && SAILOR_SWINGS.has(a.act.kind) && a.act.n !== was.swingN && a.act.t > 0.12) {
      was.swingN = a.act.n;
      was.at.set(0, 5, 0.4);
      w.joint.localToWorld(was.at);
      top.worldToLocal(was.at);
      throwSpray(spray, clock, was.from.copy(was.at), 0.9, 0.7, 11);
    }
    spray.drops.forEach((d, i) => {
      const at = dropAt(d, clock, 0.7);
      if (!at) return flock[i].joint.scale.setScalar(0.001);
      flock[i].joint.position.set(at.x, at.y, at.z);
      flock[i].joint.scale.setScalar(Math.max(0.001, at.size));
    });
  };
  return { parts, animate, head: b.head.joint, acts: true, fires: gunner, getUp: BIPED_GET_UP };
}
