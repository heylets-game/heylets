// The chunky stand-ins for clothing, drawn when people are blocky rather than low-poly.

import { KNEE, Limb } from "./biped";
import { puff } from "./hover";
import { APRON, BARNACLE_IRON, CLOG_WOOD, CLOUD, CORK, DIVE_BRASS, GEAR, GHOST, GHOST_SHADE, GHOST_SHIRT, JERKIN, JERSEY, JERSEY_BLUE, LACE, PAD, ROPE, SCORCH, SHELL, SHIRT, SKY, STOCKING, STOKER_SHIRT, VERDIGRIS, tone } from "./palette";
import { Part } from "./part";
import { TOP_CLOTH } from "./tops";

/**
 * A top worn on the body, on the box figure, by its ref (see TOP_CLOTH). Returns how far forward its front is (for an
 * amulet over it), or null for a ref it does not draw.
 */
export function blockyTop(torso: Part, ref: string, trim: string): number | null {
  switch (ref) {
    case "jersey":
      torso.box(JERSEY, 7, 6, 3.8, 0, 3, 0);
      for (const y of [0.5, 1.7, 2.9, 4.1, 5.3]) torso.box(JERSEY_BLUE, 7.1, 0.5, 3.9, 0, y, 0);
      torso.box(trim, 1, 1, 0.3, 1.8, 3.5, 1.95);
      return 2;
    case "jerkin":
      torso.box(SHIRT, 7, 6, 3.8, 0, 3, 0);
      torso.box(JERKIN, 7.2, 5.6, 4.1, 0, 2.8, 0);
      torso.box(tone(JERKIN, -0.38), 0.7, 4.6, 0.2, 0, 3.2, 2.07);
      for (const y of [1.6, 2.7, 3.8, 4.9]) for (const k of [-1, 1]) torso.box(LACE, 1.1, 0.18, 0.2, 0, y, 2.17, [0, 0, k * 0.5]);
      torso.box(GEAR.dark, 7.4, 0.8, 4.3, 0, 1.0, 0);
      torso.box(trim, 1, 0.8, 0.3, 0, 1.0, 2.25);
      return 2.15;
    case "gambeson": {
      const stitch = tone(PAD, -0.2);
      torso.box(PAD, 7.4, 6.2, 4.2, 0, 3, 0);
      torso.box(PAD, 7.6, 1.6, 4.4, 0, -0.4, 0);
      for (const y of [0.6, 1.8, 3.0, 4.2, 5.4]) torso.box(stitch, 7.45, 0.12, 4.25, 0, y, 0);
      for (const x of [-2.4, -0.8, 0.8, 2.4]) torso.box(stitch, 0.12, 7.6, 4.45, x, 2.6, 0);
      for (const y of [1.2, 2.4, 3.6, 4.8]) torso.box(trim, 0.8, 0.3, 0.3, 0, y, 2.2);
      torso.box(tone(PAD, -0.06), 3.4, 0.9, 3.2, 0, 6.3, 0);
      return 2.2;
    }
    case "stoker_apron":
      torso.box(STOKER_SHIRT, 7, 6, 3.8, 0, 3, 0);
      torso.box(GEAR.dark, 7.2, 0.7, 4.05, 0, 1.3, 0);
      torso.box(APRON, 4.4, 3.8, 0.4, 0, 3.6, 2.05);
      for (const s of [-1, 1]) {
        torso.box(tone(APRON, -0.1), 0.55, 1.8, 0.3, s * 1.75, 5.7, 1.72, [-0.6, 0, -s * 0.12]);
        torso.box(trim, 0.6, 0.5, 0.25, s * 1.6, 5.2, 2.3);
        for (const y of [1.9, 5.2]) torso.box(DIVE_BRASS, 0.35, 0.35, 0.2, s * 2, y - (y > 5 ? 0.5 : 0), 2.3);
      }
      torso.box(APRON, 5.8, 5.4, 0.45, 0, -1.2, 2.45, [-0.07, 0, 0]);
      torso.box(SCORCH, 1.2, 0.8, 0.2, -0.8, 3.0, 2.28);
      torso.box(SCORCH, 1.4, 1, 0.2, 1.0, -1.6, 2.72, [-0.07, 0, 0]);
      return 2.3;
    case "barnacle_mail":
      torso.box(BARNACLE_IRON, 7, 6, 3.8, 0, 3, 0);
      torso.box(tone(BARNACLE_IRON, -0.1), 7.3, 1.4, 4.1, 0, 0.1, 0);
      torso.box("#3d5a4a", 7.4, 0.8, 4.2, 0, 1.3, 0);
      for (const [x, y, w] of [[-1.4, 3.2, 1.6], [1.2, 4.6, 1.2], [0.6, 2.2, 1.4]] as const) torso.box(VERDIGRIS, w, 0.9, 0.2, x, y, 1.95);
      for (const [x, y] of [[-2.4, 4.8], [-1.8, 4.3], [1.9, 2.4], [2.4, 2.0], [-0.8, 0.9]] as const) {
        torso.ball(SHELL, 0.45, x, y, 2.0);
        torso.box(tone(SHELL, -0.5), 0.3, 0.3, 0.2, x, y, 2.4);
      }
      torso.glowBox(trim, 0.8, 0.8, 0.3, 0, 1.3, 2.25);
      return 2.2;
    case "ghostsail":
      torso.box(GHOST_SHIRT, 7, 6, 3.8, 0, 3, 0);
      torso.box(GHOST, 7.6, 6.6, 0.7, 0, 3, -1.9);
      for (const s of [-1, 1]) {
        torso.box(GHOST, 1.8, 6.6, 4.4, s * 2.95, 3, 0);
        torso.box(GHOST_SHADE, 0.3, 6.6, 0.3, s * 2.05, 3, 2.1);
      }
      torso.box(GHOST, 8, 1.2, 4.6, 0, 5.7, 0);
      torso.box(GHOST, 4.2, 1.8, 2, 0, 6.2, -2.6);
      torso.glowBox(trim, 0.8, 0.8, 0.4, 0, 5.4, 2.4);
      return 2.1;
  }
  // Any other top (one with no box look of its own): its cloth, with a buckle of the trim.
  if (!(ref in TOP_CLOTH)) return null;
  torso.box(TOP_CLOTH[ref], 7.2, 6, 4, 0, 3, 0);
  torso.box(trim, 1, 0.8, 0.3, 0, 1.0, 2.05);
  return 2.05;
}
/** What is on the arm, on the box figure, for a top drawn by blockyTop (over the sleeve drawn in its TOP_CLOTH). */
export function blockyTopArm(arm: Part, ref: string, s: number, trim: string): boolean {
  switch (ref) {
    case "jersey":
      for (const y of [-0.5, -1.7, -2.9]) arm.box(JERSEY_BLUE, 2.1, 0.5, 2.5, 0, y, 0);
      arm.box(JERSEY_BLUE, 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "jerkin":
      arm.box(tone(SHIRT, -0.1), 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "gambeson":
      arm.box(PAD, 2.7, 1.4, 3, s * 0.1, 0.1, 0);
      for (const y of [-1.2, -2.4]) arm.box(tone(PAD, -0.2), 2.1, 0.12, 2.5, 0, y, 0);
      arm.box(tone(PAD, -0.1), 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "stoker_apron":
      arm.box(APRON, 2.4, 1.8, 2.8, 0, -3.7, 0);
      arm.box(SCORCH, 2.5, 0.3, 2.9, 0, -2.85, 0);
      return true;
    case "barnacle_mail":
      arm.box(tone(BARNACLE_IRON, 0.06), 2.9, 1.5, 3.3, s * 0.2, 0.2, 0);
      for (const [x, z] of [[0.3, 0.6], [0.8, -0.5], [-0.1, -0.2]] as const) arm.ball(SHELL, 0.4, s * x, 1.1, z);
      arm.box(trim, 0.4, 0.4, 0.4, s * 0.6, 1.3, 0.6);
      arm.box(tone(BARNACLE_IRON, -0.15), 2.2, 0.7, 2.6, 0, -4, 0);
      return true;
    case "ghostsail":
      arm.box(GHOST, 2.7, 1.1, 3, 0, -4, 0);
      arm.box(GHOST_SHADE, 0.6, 1, 0.3, s * 0.6, -4.9, 1.2);
      return true;
  }
  if (!(ref in TOP_CLOTH)) return false;
  arm.box(TOP_CLOTH[ref], 2.2, 4.6, 2.6, 0, -2.1, 0);
  return true;
}
/** How far out from the chest each top drawn by lowTop stands, where an amulet lies over it (see amuletOver). */
export const TOP_OVER: Record<string, number> = { jersey: 0.14, jerkin: 0.24, gambeson: 0.3, stoker_apron: 0.3, barnacle_mail: 0.36, brigandine: 0.3, doublet: 0.18 };
/**
 * What is worn on one leg, on the box figure, by its ref (the leg's box runs from the hip at 0 down to the ground at
 * -5; `s` is the side, -1 right, 1 left). False for a ref it does not draw.
 */
export function blockyLegs(leg: Limb, thigh: Part, shin: Part, ref: string, trim: string, skin: string, s: number): boolean {
  switch (ref) {
    case "breeches":
      leg.box("#2f4a6e", 2.7, 3.1, 2.9, 0, -1.5, 0);
      for (const x of [-0.7, 0.7]) leg.box("#e8e0c8", 0.3, 3.1, 2.95, x, -1.5, 0);
      leg.box(trim, 2.8, 0.4, 3, 0, -3.0, 0);
      leg.box(STOCKING, 2.4, 2, 2.6, 0, -4, 0);
      return true;
    case "chaps":
      leg.box("#3a3634", 2.4, 5, 2.6, 0, -2.5, 0);
      leg.box("#8a5a34", 2.7, 4.6, 0.5, 0, -2.4, 1.2);
      leg.box("#8a5a34", 0.5, 4.6, 2.5, s * 1.3, -2.4, 0.1);
      for (let y = -0.6; y > -4.6; y -= 0.8) leg.box(tone("#8a5a34", -0.1), 0.5, 0.15, 0.5, s * 1.7, y, -0.4);
      leg.box(trim, 0.4, 0.4, 0.4, s * 1.6, -1.2, 0.6);
      return true;
    case "kilt":
      leg.box(skin, 2.4, 5, 2.6, 0, -2.5, 0);
      leg.box("#e2d8c0", 2.6, 1.8, 2.8, 0, -4, 0);
      leg.box(trim, 0.3, 0.7, 0.6, s * 1.35, -3.4, 0.2);
      return true;
    case "sea_legs":
      leg.box("#22365a", 2.9, 3.4, 3.1, 0, -1.7, 0);
      leg.box("#22365a", 3.6, 1.8, 3.8, 0, -4.1, 0.2);
      leg.box(trim, 0.2, 5, 0.4, s * 1.5, -2.4, 0);
      return true;
    case "pathfinders":
      leg.box("#5f5a3a", 2.7, 3.1, 2.9, 0, -1.5, 0);
      leg.box(tone("#5f5a3a", -0.1), 0.4, 1.3, 1.4, s * 1.45, -1.6, 0.1);
      leg.box(trim, 0.3, 0.3, 0.3, s * 1.7, -1.1, 0.1);
      for (let i = 0; i < 4; i++) shin.box(i % 2 ? "#8a7a58" : tone("#8a7a58", -0.08), 2.6, 0.45, 2.8, 0, -3.2 - i * 0.45 - KNEE, 0, [0, 0, (i % 2 ? 1 : -1) * 0.12]);
      return true;
    case "windrunners":
      leg.box("#e3e8ef", 2.5, 5, 2.7, 0, -2.5, 0);
      leg.box(trim, 2.6, 0.4, 2.8, 0, -2.5, 0);
      shin.box(trim, 0.2, 0.4, 2.4, s * 1.4, -2.8 - KNEE, -1.6, [0.35, 0, 0]);
      thigh.box(trim, 0.2, 0.4, 2.2, s * 1.4, -0.4, -1.5, [0.35, 0, 0]);
      return true;
  }
  return false;
}
/**
 * Footwear on one leg, on the box figure, by its ref (the ground is at -5). `under` is the ref worn on the legs, or
 * "" for none. False for a ref it does not draw.
 */
export function blockyBoots(leg: Limb, shin: Part, ref: string, trim: string, skin: string, under: string): boolean {
  // In the shin's own space (the knee at 0), for what is not a plain box.
  const lo = (y: number) => y - KNEE;
  switch (ref) {
    case "clogs":
      leg.box(CORK, 3, 0.6, 4.6, 0, -4.7, 0.6);
      leg.box(CLOG_WOOD, 2.9, 1.2, 4.3, 0, -3.85, 0.5);
      shin.box(CLOG_WOOD, 2.2, 0.8, 1, 0, lo(-3.65), 2.5, [-0.4, 0, 0]);
      leg.box(trim, 1.2, 0.2, 0.9, 0, -3.22, 1.4);
      return true;
    case "sandals":
      leg.box(skin, 2.4, 1.2, 3.3, 0, -4.4, 0.4);
      leg.box(ROPE, 2.7, 0.35, 3.8, 0, -4.85, 0.5);
      leg.box(ROPE, 2.6, 0.3, 0.4, 0, -4.1, 1.3);
      for (const y of [-3.6, -3.1]) shin.box(ROPE, 2.6, 0.3, 2.8, 0, lo(y), 0, [0, 0, y < -3.3 ? 0.15 : -0.15]);
      leg.box(trim, 0.4, 0.4, 0.4, 0, -3.0, 1.45);
      return true;
    case "buckled_shoes":
      if (!under) leg.box(STOCKING, 2.5, 1.8, 2.7, 0, -3.1, 0);
      leg.box("#26232b", 2.7, 1.2, 3.6, 0, -4.4, 0.45);
      leg.box(trim, 2.7, 0.5, 1, 0, -4.8, -0.8);
      leg.box(GEAR.gold, 1.3, 0.9, 0.2, 0, -3.95, 2.25);
      return true;
    case "cleats":
      leg.box("#5a3d2a", 2.9, 2.4, 3.2, 0, -3.8, 0.1);
      leg.box("#5a3d2a", 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box("#e6dccb", 3.4, 1, 3.7, 0, -2.5, 0.1);
      leg.box(trim, 3, 0.4, 0.5, 0, -4.2, 2.5);
      for (const x of [-1, 1]) for (const z of [-0.9, 0.8, 2.2]) leg.box(GEAR.iron, 0.3, 0.4, 0.3, x, -5.1, z);
      return true;
    case "springheels":
      leg.box("#7a4a2a", 2.9, 3.1, 3.2, 0, -3.1, 0.1);
      leg.box("#7a4a2a", 2.9, 1.2, 1.3, 0, -4.3, 2);
      leg.box(tone("#7a4a2a", 0.1), 3.2, 0.8, 3.5, 0, -1.6, 0.1);
      leg.box(trim, 3.25, 0.4, 3.55, 0, -2.1, 0.1);
      for (const y of [-4.95, -4.65]) shin.cyl(y < -4.8 ? DIVE_BRASS : tone(DIVE_BRASS, 0.15), 0.65, 0.65, 0.2, 0, lo(y), -0.7, 6);
      return true;
    case "couriers":
      leg.box("#ece6d6", 2.7, 1.1, 3.6, 0, -4.45, 0.45);
      leg.box(trim, 2.8, 0.25, 3.7, 0, -4.95, 0.45);
      for (const x of [-1.4, 1.4]) shin.box(trim, 0.2, 0.7, 1.4, x, lo(-3.7), -0.5, [0.5, 0, 0]);
      return true;
    case "sneaks":
      leg.box("#3a3442", 2.6, 1, 3.6, 0, -4.5, 0.5);
      for (const [i, y] of [-3.8, -3.3, -2.8].entries()) shin.box(tone("#3a3442", i % 2 ? 0.12 : 0.04), 2.6, 0.35, 2.8, 0, lo(y), 0, [0, 0, (i % 2 ? 1 : -1) * 0.15]);
      leg.box(trim, 0.4, 0.4, 0.4, 0.6, -2.7, 1.4);
      return true;
    case "cloudsteps":
      leg.box(SKY, 2.9, 2.7, 3.2, 0, -3.6, 0.1);
      leg.box(CLOUD, 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box(CLOUD, 3.2, 0.8, 3.5, 0, -2.2, 0.1);
      leg.box(GEAR.gold, 3.25, 0.4, 3.55, 0, -2.8, 0.1);
      shin.glowBox(trim, 0.6, 0.6, 0.2, 0, lo(-3.4), 1.75);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        puff(shin, i % 2 ? CLOUD : "#e1edf9", 0.65, Math.sin(a) * 1.5, lo(-4.95), 0.6 + Math.cos(a) * 2.1);
      }
      return true;
    case "phase_treads":
      leg.box("#3b2a55", 2.9, 2.7, 3.2, 0, -3.6, 0.1);
      leg.box("#3b2a55", 2.9, 1.2, 1.3, 0, -4.35, 2);
      leg.box(tone("#3b2a55", 0.12), 3.2, 0.8, 3.5, 0, -2.2, 0.1);
      shin.glowBox(trim, 0.2, 1.8, 0.1, 0, lo(-3.5), 1.72);
      shin.glowBox(trim, 0.8, 0.15, 0.1, 0, lo(-3.2), 1.72, [0, 0, 0.6]);
      shin.glowBox(trim, 0.15, 0.15, 1, 0, lo(-3.8), 2.6);
      return true;
  }
  return false;
}
/** The Kilt on the box figure: tartan round the hips over the tops of the legs, and a sporran. */
export function blockyKilt(torso: Part, trim: string) {
  torso.box("#2e5a3c", 7.6, 3.4, 4.4, 0, -1.3, 0);
  for (const y of [-0.4, -1.8]) torso.box("#1f2f4a", 7.7, 0.35, 4.5, 0, y, 0);
  for (const x of [-2.4, -0.8, 0.8, 2.4]) torso.box("#1f2f4a", 0.3, 3.4, 4.5, x, -1.3, 0);
  torso.box(trim, 7.75, 0.15, 4.55, 0, -1.1, 0);
  torso.box("#5a3a24", 1.6, 1.6, 0.6, 0, -0.9, 2.5);
  torso.box("#ece6d8", 1.1, 1.1, 0.2, 0, -0.9, 2.85);
  torso.box(trim, 0.3, 0.3, 0.3, 0, -1.9, 2.6);
}
