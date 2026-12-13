// Drawing a figure's head, hat, hood, torch and shield.

import * as THREE from "three";
import type { Look } from "../looks";
import { torchFlame } from "../torchFlame";
import { Pt } from "./geometry";
import { HOLD, ON_ARM, gear } from "./hold";
import { GEAR, HALF_PI, OUTLINE, tone } from "./palette";
import { Part } from "./part";
import { lowPoly } from "./state";

/** A head: skin, ears, hair, and a face. */
export function drawHead(head: Part, look: Look, asleep: boolean) {
  const skin = look.skin;
  head.box(skin, 6.4, 5.8, 5.8, 0, 3.2, 0);
  for (const s of [-1, 1]) head.box(tone(skin, -0.05), 0.7, 1.5, 1.3, s * 3.4, 2.8, 0);
  head.box(look.hair, 6.8, 1.6, 6.2, 0, 5.5, -0.1);
  head.box(look.hair, 6.8, 4.2, 1.4, 0, 3.9, -2.6);
  for (const s of [-1, 1]) head.box(look.hair, 0.6, 2.6, 3.2, s * 3.3, 4.2, -0.6);
  head.box(look.hair, 6.6, 0.9, 0.6, 0, 4.6, 2.9);
  for (const s of [-1, 1]) {
    if (asleep) head.box(OUTLINE, 1.5, 0.4, 0.3, s * 1.5, 2.7, 2.95);
    else if (look.eyes === "beady") head.box(OUTLINE, 0.7, 0.7, 0.3, s * 1.4, 3, 2.95);
    else {
      head.box(OUTLINE, 1.1, 1.5, 0.3, s * 1.5, 2.9, 2.95);
      head.box("#ffffff", 0.45, 0.5, 0.3, s * 1.5 + 0.3, 3.35, 3.0);
    }
  }
  if (look.nose === "bulbous") head.box("#" + new THREE.Color(skin).lerp(new THREE.Color("#b8493f"), 0.38).getHexString(), 1.6, 1.4, 1, 0, 2.2, 3.2);
  else head.box(tone(skin, -0.07), 0.9, 0.8, 0.5, 0, 2.05, 3.05);
  head.box(tone(skin, -0.22), 1.6, 0.35, 0.3, 0, 1.1, 2.95);
  if (look.mustache) {
    // A bar under the nose, and for the heavier ones its ends hanging past the mouth.
    head.box(look.hair, look.mustache === "pencil" ? 2.2 : 3, look.mustache === "pencil" ? 0.35 : 0.7, 0.4, 0, 1.55, 3.05);
    if (look.mustache !== "pencil") for (const s of [-1, 1]) head.box(look.hair, 0.6, 1, 0.4, s * 1.3, look.mustache === "handlebar" ? 1.85 : 1.1, 3.05);
  }
  if (look.loupe) {
    // A jeweller's loupe over one eye, on a leather band round the brow.
    head.box("#4a3426", 6.9, 0.5, 6.3, 0, 4.25, -0.05);
    head.box(look.loupe, 1.5, 1.5, 1.1, 1.5, 2.95, 3.5);
    head.box("#cfeaff", 0.9, 0.9, 0.2, 1.5, 2.95, 4.1);
  }
}
/** The headgear a class or enemy has by default. */
export function drawHat(head: Part, look: Look) {
  const hat = look.hat;
  if (hat === "helm") {
    const c = "#aeb6c2";
    head.box(c, 7, 2.8, 6.6, 0, 5.3, 0);
    head.box(tone(c, 0.06), 5.4, 0.7, 5, 0, 7, 0);
    for (const s of [-1, 1]) head.box(c, 0.7, 2.6, 3.2, s * 3.45, 2.9, 0.4);
    head.box(look.accent, 1, 1.5, 3.6, 0, 7.9, -0.2);
  } else if (hat === "wizard") {
    const c = look.hatColor ?? look.body;
    head.cyl(look.hatColor ? tone(c, 0.04) : look.accent, 5.3, 5.3, 0.6, 0, 6.2, 0, 10);
    head.cyl(c, 2.1, 3.4, 3, 0, 8, 0, 8);
    head.cone(c, 2.1, 4.2, 0, 11.4, -0.5, 8, [-0.25, 0, 0]);
    head.box(look.accent, 1, 1, 0.5, 0, 7.6, 3.1);
  } else if (hat === "hood") {
    drawHood(head, look.hatColor ?? look.body);
  } else if (hat === "leaves") {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      head.box(i % 2 ? look.accent : tone(look.accent, -0.1), 1.9, i % 2 ? 2 : 1.4, 0.7, Math.sin(a) * 3.3, i % 2 ? 6.3 : 6, Math.cos(a) * 3.1, [0, a, 0]);
    }
    head.ball("#c8433d", 0.6, 1.4, 6.3, 3.3);
  } else if (hat === "feather") {
    head.box(look.body, 7.2, 1.5, 6.8, 0, 6, 0);
    head.box(look.body, 2.6, 1.1, 4.6, 3.8, 5.5, -0.2, [0, 0, -0.25]);
    head.box(tone(look.body, -0.08), 7.3, 0.5, 6.9, 0, 5.3, 0);
    head.box(look.accent, 0.5, 4, 1.5, -2.6, 8.2, -1, [-0.35, 0, 0.15]);
  } else if (hat === "tricorn") {
    const c = look.hatColor ?? look.body;
    head.cyl(c, 3.4, 3.7, 1.6, 0, 6, 0, 8);
    head.cyl(look.accent, 3.8, 3.8, 0.5, 0, 5.4, 0, 8);
    head.box(tone(c, 0.05), 10, 0.5, 10, 0, 5, 0);
    for (const s of [-1, 1]) head.box(c, 0.7, 1.6, 8, s * 5, 5.6, 0, [0, 0, -s * 0.4]);
    head.box(c, 9.5, 2, 0.7, 0, 5.9, -4.8, [-0.25, 0, 0]);
  } else if (hat === "circlet") {
    head.box(look.accent, 7.1, 0.7, 6.6, 0, 4.9, -0.1);
    head.glowBox("#7fe3ff", 1.2, 1.2, 0.5, 0, 5.2, 3.3);
  } else if (hat === "brim") {
    const c = look.hatColor ?? look.body;
    head.cyl(c, 5.7, 5.7, 0.5, 0, 6, 0, 10);
    head.cyl(c, 3, 3.3, 2.6, 0, 7.5, 0, 8);
    head.cyl(look.accent, 3.4, 3.4, 0.7, 0, 6.6, 0, 8);
  } else if (hat === "turban") {
    const c = look.hatColor ?? look.accent;
    head.ball(c, 4.2, 0, 6.2, -0.1, 1, [1, 0.6, 1]);
    head.box(tone(c, -0.08), 7.2, 1.2, 6.6, 0, 5, -0.1);
    head.ball(c, 1.4, 0.8, 8.4, 0);
    head.box(look.accent, 1.1, 1.1, 0.6, 0, 5.8, 3.6);
  } else if (hat === "watchcap") {
    const c = look.hatColor ?? look.accent;
    head.box(c, 7, 2.6, 6.5, 0, 6.2, -0.1);
    head.box(c, 5.6, 0.9, 5.2, 0, 7.9, -0.1);
    head.box(tone(c, -0.08), 7.5, 1.3, 7, 0, 4.7, -0.1);
  } else if (hat === "kerchief") {
    const c = look.hatColor ?? look.accent;
    head.box(c, 7, 1.9, 6.5, 0, 5.5, -0.1);
    head.box(c, 1.2, 2.8, 0.8, 1.6, 3.4, -3.6, [0, 0, 0.2]);
    head.box(tone(c, -0.08), 1, 2.2, 0.8, -0.4, 3.7, -3.7, [0, 0, -0.15]);
  } else if (hat === "lamphelm") {
    head.box("#aeb6c2", 7, 2.8, 6.6, 0, 5.3, 0);
    head.box(GEAR.gold, 7.2, 0.6, 6.8, 0, 4.2, 0);
    head.glowBox("#ffd27a", 1.6, 1.6, 1.6, 0, 7.6, 0);
    head.box(look.accent, 2, 0.8, 2, 0, 8.8, 0);
  } else if (hat === "coral") {
    head.box("#3d6b2e", 7.2, 0.9, 6.8, 0, 4.6, 0);
    for (const x of [-2.4, -0.8, 0.8, 2.4]) head.box(look.hatColor ?? look.accent, 0.6, 2.4, 0.6, x, 6, 3);
  } else if (hat === "diver") {
    const c = look.hatColor ?? "#c2893a";
    head.box(c, 8, 8.4, 7.8, 0, 3.6, 0);
    head.box("#1d3a44", 3.2, 3, 0.4, 0, 3.3, 3.9);
    head.box(tone(c, -0.2), 3.8, 0.45, 0.45, 0, 4.9, 3.95);
    head.box(tone(c, -0.2), 8.3, 0.8, 8.1, 0, -0.4, 0);
  } else if (hat === "greathelm") {
    const c = look.hatColor ?? "#8b95a5";
    head.box(c, 7.4, 6.6, 6.8, 0, 3.6, 0);
    head.box(tone(c, 0.06), 6, 0.8, 5.6, 0, 7.2, 0);
    head.box(tone(c, -0.1), 7.6, 0.8, 7, 0, 0.6, 0);
    head.box(OUTLINE, 5.6, 0.9, 0.4, 0, 3.3, 3.3);
    head.box(OUTLINE, 0.8, 1.8, 0.4, 0, 2, 3.3);
    head.box(look.accent, 1.4, 1.5, 4.8, 0, 8.2, 0);
  } else if (hat === "horns") {
    head.box(look.accent, 7, 0.8, 6.5, 0, 5, -0.1);
    for (const s of [-1, 1]) head.cone(look.accent, 0.9, 3.2, s * 3.1, 7.4, 0, 5, [0, 0, -s * 0.4]);
  }
}
/** A hood: over the crown, down the back and the sides of the head, onto the shoulders. */
export function drawHood(head: Part, c: string, trim?: string) {
  head.box(c, 7.5, 2.2, 7, 0, 5.7, -0.2);
  head.box(c, 7.5, 5.6, 1.6, 0, 3.4, -2.95);
  for (const s of [-1, 1]) head.box(c, 0.9, 5.2, 5.4, s * 3.55, 3.3, -0.4);
  head.box(tone(c, -0.07), 2.2, 1.1, 2.4, 0, 7, -1.6);
  head.box(tone(c, -0.07), 8, 1, 5.4, 0, 0.5, -0.8);
  if (trim) head.box(trim, 7.6, 0.6, 0.5, 0, 4.9, 3.1);
}
/**
 * A spike standing out of `part`: a thin cone with its foot at `at`, pointing along `dir` (any length, it is turned to one),
 * `len` long and `wid` wide at its foot. What a look's `spikes` studs its armour with (shoulders, helm, shield rim).
 */
export function spike(part: Part, color: string, at: Pt, dir: Pt, len: number, wid: number) {
  const d = new THREE.Vector3(...dir).normalize();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
  part.cone(color, wid, len, at[0] + d.x * len / 2, at[1] + d.y * len / 2, at[2] + d.z * len / 2, 4, [e.x, e.y, e.z]);
}
/** A shield on the left forearm, held across the front. */
/** A lit torch in the fist: a stick, pitch-soaked rag bound round its head, and a live flame on it (torchFlame.ts). */
export function drawTorch(fist: Part) {
  fist.cyl("#6b4a2b", 0.4, 0.48, 9.5, 0, 2.4, 0, 6);
  fist.cyl("#2a1d14", 0.82, 0.82, 0.45, 0, 6.6, 0, 7);
  fist.cyl("#3a2a1e", 1.05, 0.72, 2.4, 0, 7.9, 0, 7);
  // A torch's fire, not a candle's: broad at the rag and licking well up past the head.
  const flame = torchFlame(2.5);
  flame.position.set(0, 8.6, 0);
  fist.joint.add(flame);
}
export function drawShield(arm: Part, ref: string, icon: string, trim: string) {
  // Low-poly, it is its icon's model.
  if (lowPoly && HOLD[icon] && gear(arm, icon, trim, HOLD[icon])) return;
  const turn = ON_ARM;
  if (ref === "buckler" || icon === "round-shield") {
    // A barrel lid: planks, an iron hoop and a boss.
    arm.cyl("#9a7448", 2.7, 2.7, 0.6, 0.5, -3.4, 1.9, 10, [HALF_PI, 0, 0.35]);
    arm.ring(GEAR.iron, 2.7, 0.36, 0.5, -3.4, 1.9, turn);
    arm.box("#6f5030", 0.3, 5, 0.2, 0.6, -3.4, 2.25, turn);
    arm.ball(trim, 0.85, 0.65, -3.4, 2.4);
    return;
  }
  // A tall shield, pointed at the foot.
  arm.box(GEAR.iron, 4.6, 5.2, 0.6, 0.5, -2.6, 1.9, turn);
  arm.box(GEAR.iron, 3.4, 1.2, 0.6, 0.5, -5.8, 1.9, turn);
  arm.box(GEAR.iron, 1.8, 1, 0.6, 0.5, -6.9, 1.9, turn);
  arm.box(GEAR.steel, 4.8, 0.8, 0.7, 0.5, -0.3, 1.9, turn);
  arm.box(trim, 3.2, 3.6, 0.3, 0.62, -2.7, 2.25, turn);
  arm.box(GEAR.gold, 1, 1, 0.3, 0.7, -2.5, 2.45, turn);
}
