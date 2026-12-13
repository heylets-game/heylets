// Skirts, kilts, aprons, tatters and capes that hang from the hips, and how they follow the legs.

import * as THREE from "three";
import { spot, strut } from "./beastKit";
import { Biped, KNEE } from "./biped";
import { HemRing, Pt } from "./geometry";
import { APRON, DIVE_BRASS, GEAR, GHOST, GHOST_SHADE, SCORCH, tone } from "./palette";
import { Part } from "./part";
import { extraParts, m, skirts } from "./state";
import { coatPanel, thighReach } from "./torso";

/** How high above the hips a long coat's skirts are hinged, in the torso's units: at the hip joints, so each turns with its leg. */
export const SKIRT_PIVOT = 0.15;
/** How much of its leg's swing a long coat's skirt follows: all of it, or the leg strides out through the cloth. */
export const SKIRT_FOLLOW = 1;
/** How far a long coat's skirts stand off the legs, so a bent knee stays inside the cloth. */
export const SKIRT_EASE = 0.18;
/** How much of the knee's bend the lower piece of a long coat's skirt follows: cloth bends less than a leg. */
export const FOLD_FOLLOW = 0.6;
/** How far down a long coat's hem hangs, in the torso's units, for legs of the usual length: a little below the knee. Longer or shorter legs move it with the knee (see coatHem). */
const COAT_HEM = -3.7;
/** The hem of a long coat on the figure being built: as far below its knee as the legs are long, so it always folds at the knee. */
export const coatHem = () => COAT_HEM * m.legs;
/** How far a long coat's upper and lower skirt pieces overlap above and below the knee, so a bend opens no gap. */
export const FOLD_OVERLAP = 0.7;
/**
 * The ring a long coat's skirts are cut from (see coatPanel) at height `y`, `grow` further out: its half-width,
 * half-depth and how far forward its middle is. For putting things on a skirt.
 */
function skirtRing(y: number, grow: number): [number, number, number] {
  const all: [number, number, number, number][] = [
    [1.4, 2.85 * (1 + m.hips) * 0.5, 2, 0.05],
    [0.2, Math.max(3.1 * m.hips, thighReach(0.2) + 0.1), 2.25, 0],
    [coatHem(), Math.max(3.4 * m.hips, thighReach(0.2) + 0.25), 2.6, -0.15],
  ];
  const i = y >= all[1][0] ? 0 : 1;
  const [p, q] = [all[i], all[i + 1]];
  const t = Math.max(0, Math.min(1, (p[0] - y) / (p[0] - q[0])));
  return [p[1] + (q[1] - p[1]) * t + grow, p[2] + (q[2] - p[2]) * t + grow, p[3] + (q[3] - p[3]) * t];
}
/** A point on a skirt (see skirtRing) on side `s`, `a` radians round from the front, at height `y`. */
function onSkirt(s: number, y: number, a: number, grow: number): Pt {
  const [rx, rz, dz] = skirtRing(y, grow);
  return [s * Math.sin(a) * rx, y, Math.cos(a) * rz + dz];
}
/**
 * A pair of skirts hung from the hips, one each side, each on a joint of its own that turns with the thigh on that
 * side (as a long coat's do: see the skirts in person): `draw` dresses each one, in the torso's units.
 */
export function hipSkirts(b: Biped, draw: (skirt: Part, s: number) => void) {
  for (const s of [-1, 1]) {
    const skirt = new Part(b.torso.joint, 0, SKIRT_PIVOT, 0);
    skirt.skin.position.y = -SKIRT_PIVOT;
    skirt.skin.scale.set(m.girth, 1, m.girth);
    draw(skirt, s);
    extraParts.push(skirt);
    // Nothing below the knee to fold: a loose joint stands in for the lower piece.
    skirts.push({ joint: skirt.joint, thigh: (s > 0 ? b.thighL : b.thighR).joint, fold: new THREE.Group(), shin: (s > 0 ? b.shinL : b.shinR).joint });
  }
}
/**
 * Tatters hanging from the hem of a long coat's lower skirt (see coatPanel), on side `s` from `a0` to `a1`: `n`
 * ragged strips of the cloth, each a different length.
 */
export function tatters(part: Part, color: string, s: number, a0: number, a1: number, grow: number, n: number) {
  const y = coatHem();
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5)) / n;
    const w = ((a1 - a0) / n) * 0.42;
    const len = 0.5 + 0.35 * ((i * 7 + (s > 0 ? 1 : 0)) % 3);
    part.shape(i % 2 ? color : tone(color, -0.08), [onSkirt(s, y + 0.3, a - w, grow), onSkirt(s, y + 0.3, a + w, grow), onSkirt(s, y + 0.3, a - w, grow - 0.14), onSkirt(s, y + 0.3, a + w, grow - 0.14), onSkirt(s, y - len, a, grow - 0.05)]);
  }
}
/**
 * The Kilt's kilt, low-poly: tartan of green crossed with navy and lines of the trim, round the hips to above the
 * knee, its apron lapped over the front and held with a pin; it hangs as a long coat's skirts do, so the legs stride
 * under it. And a sporran on the front, of leather with a face of pale fur and tassels.
 */
export function lowKilt(b: Biped, torso: Part, trim: string) {
  const tartan = "#2e5a3c";
  const dark = "#1f2f4a";
  // Its hem a little above the knee, so the knees show over a tall boot.
  const hem = KNEE * m.legs + 0.8;
  const span: [number, number] = [1.0, hem];
  hipSkirts(b, (skirt, s) => {
    coatPanel(skirt, tartan, s, 0, Math.PI, 0.06, span);
    for (const a of [0.3, 0.95, 1.6, 2.25, 2.9]) coatPanel(skirt, dark, s, a, a + 0.12, 0.08, span);
    for (const y of [0.4, -0.6, -1.6]) coatPanel(skirt, dark, s, 0, Math.PI, 0.09, [y, y - 0.22]);
    for (const y of [-0.1, -1.1]) coatPanel(skirt, trim, s, 0, Math.PI, 0.1, [y, y - 0.08]);
    if (s < 0) return;
    // The apron, from the left over the front, and its pin.
    coatPanel(skirt, tartan, s, -0.45, 0.55, 0.14, span);
    for (const y of [0.4, -0.6, -1.6]) coatPanel(skirt, dark, s, -0.45, 0.55, 0.16, [y, y - 0.22]);
    for (const y of [-0.1, -1.1]) coatPanel(skirt, trim, s, -0.45, 0.55, 0.17, [y, y - 0.08]);
    coatPanel(skirt, dark, s, 0.05, 0.17, 0.16, span);
    const pin = onSkirt(s, hem + 0.7, -0.3, 0.2);
    strut(skirt, GEAR.steel, [pin[0], pin[1] - 0.45, pin[2]], [pin[0], pin[1] + 0.45, pin[2]], 0.07);
    skirt.ball(trim, 0.18, pin[0], pin[1] + 0.45, pin[2], 0);
  });
  // The sporran, on the torso over the front of the kilt, hung from a chain round the hips.
  const z = skirtRing(-0.5, 0.2)[1] + skirtRing(-0.5, 0.2)[2];
  torso.shape("#5a3a24", [[-0.75, 0.15, z], [0.75, 0.15, z], [-0.85, -1.4, z + 0.2], [0.85, -1.4, z + 0.2], [-0.6, 0.15, z + 0.4], [0.6, 0.15, z + 0.4], [-0.75, -1.35, z + 0.65], [0.75, -1.35, z + 0.65]]);
  spot(torso, "#ece6d8", 0.62, 0.62, 0.2, 0, -0.75, z + 0.58, [0.12, 0, 0]);
  torso.box(GEAR.gold, 1.5, 0.25, 0.3, 0, 0.05, z + 0.3);
  for (const x of [-0.35, 0, 0.35]) {
    strut(torso, GEAR.dark, [x, -0.6, z + 0.75], [x, -1.5, z + 0.82], 0.06);
    torso.ball(trim, 0.13, x, -1.55, z + 0.82, 0);
  }
}
/** The Stoker's Apron's skirt, on one of the skirts hung from the hips (see hipSkirts): leather to the knee, riveted and scorched. */
export function lowApronSkirt(skirt: Part, s: number) {
  const hem = KNEE * m.legs - 0.25;
  // The two halves lap a little at the middle, the left over the right.
  const grow = s > 0 ? 0.27 : 0.24;
  coatPanel(skirt, APRON, s, -0.04, 0.95, grow, [1.2, hem]);
  for (const y of [hem + 0.25, 0.9]) skirt.ball(DIVE_BRASS, 0.14, ...onSkirt(s, y, 0.85, grow + 0.06), 0);
  const p = onSkirt(s, -1.1, 0.45, grow + 0.04);
  spot(skirt, SCORCH, 0.5, 0.38, 0.1, ...p, [0, s * 0.45, s * 0.6]);
}
/**
 * The Ghostsail Cloak's cape and hood, low-poly, drawn with the head as the greatcoat's cape is (see lowCape): pale
 * cloth over the shoulders and the tops of the arms, its hem ragged all round; and its hood, down, a soft fold lying
 * over the back of the shoulders below the neck, shadowed inside (`hoodDown`: under a diving helm there is no room).
 */
export function lowGhostCape(torso: Part, over: number, hoodDown: boolean, trim: string) {
  const arm = (4.05 * m.shoulders + 0.45) / m.girth;
  const [widest, top] = [1.32 / m.girth, 0.75 / m.girth];
  const t = over + 0.18;
  const hem = (a: number) => 0.35 + 0.3 * Math.abs(Math.cos(a)) + (Math.cos(a) < 0 ? 0.55 : 0) + 0.32 * Math.abs(Math.sin(a * 5));
  const rings: HemRing[] = [
    [4.95, arm + widest + t + 0.12, 2.4 + t, 0.1, 1],
    [5.75, arm + top + t + 0.22, 2.28 + t, 0.08, 0.1],
    [6.35, 3.2 + t, 2.1 + t, 0.02, 0],
    [6.75, 2.45 + t, 1.9 + t, 0, 0],
    [6.95, 2, 1.75, 0, 0],
  ];
  torso.hanging(GHOST, rings, 20, hem);
  // Its clasp at the front, glowing in the trim, on a little chain either side.
  const clasp: Pt = [0, 5.25, 2.35 + t + 0.28];
  for (const s of [-1, 1]) strut(torso, GEAR.steel, clasp, [s * 0.9, 5.45, clasp[2] - 0.12], 0.07);
  torso.ring(GEAR.steel, 0.42, 0.1, ...clasp);
  torso.glowBall(trim, 0.34, ...clasp);
  if (!hoodDown) return;
  torso.ball(GHOST, 1.7, 0, 6.05, -(2.1 + t), 1, [1.35, 0.7, 0.75]);
  torso.ball(GHOST_SHADE, 1.05, 0, 6.6, -(1.6 + t), 1, [1.25, 0.42, 0.55]);
}
