// The colours and constants the figures share: the outline, the frame a figure is modelled in, the metal and cloth colours of gear and clothing.

import * as THREE from "three";

export const OUTLINE = "#1b1830";
/** The diving set's riveted iron, its brass trim and its rope (see lowDiverHelm, lowDiverPlate). */
export const DIVE_IRON = "#5d6064";
export const DIVE_BRASS = "#b8893a";
export const ROPE = "#b49a62";
export const GEAR = { steel: "#c9d1dc", shine: "#f1f5fa", iron: "#8b95a5", wood: "#8a5a2b", leather: "#a0683a", gold: "#e0b12e", paper: "#e8dcc0", bone: "#eee6cf", dark: "#2a2740" };
/** The frame a figure is modelled in, in model units: `setSize(1)` makes this one world unit tall. */
export const FRAME = 22;
export type Rot = [number, number, number];
export const ONE = new THREE.Vector3(1, 1, 1);
export const HALF_PI = Math.PI / 2;
/** A colour a little lighter (k > 0) or darker (k < 0). */
/** A colour (#rrggbb) darkened to `k` of itself as it shows on screen, its hue kept. */
export function darker(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift: number) => Math.round(((n >> shift) & 255) * k);
  return ((ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).padStart(6, "0");
}
export function tone(hex: string, k: number): string {
  return `#${new THREE.Color(hex).offsetHSL(0, 0, k).getHexString()}`;
}
/** `a` blended `t` of the way toward `b`, as they are written (in sRGB): a shade between two colours that keeps its hue, which tone, lightening in linear space, does not keep for a dark one. */
export function mix(a: string, b: string, t: number): string {
  const [x, y] = [a, b].map((hex) => new THREE.Color(hex).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace));
  return `#${new THREE.Color().setRGB(x.r + (y.r - x.r) * t, x.g + (y.g - x.g) * t, x.b + (y.b - x.b) * t, THREE.SRGBColorSpace).getHexString()}`;
}
/** What the new tops are made of. */
export const JERSEY = "#f2efe6";
export const JERSEY_BLUE = "#2d4f8a";
export const SHIRT = "#ebe3cf";
export const JERKIN = "#7a5030";
export const LACE = "#d8c39a";
export const PAD = "#dccfa8";
export const STOKER_SHIRT = "#3b3c44";
export const APRON = "#5e3e26";
export const SCORCH = "#2a1c14";
export const BARNACLE_IRON = "#7c8985";
export const VERDIGRIS = "#4f9e88";
export const SHELL = "#d4ccb6";
export const GHOST = "#dde2e8";
export const GHOST_SHADE = "#aeb7c4";
export const GHOST_SHIRT = "#4a4f5c";
/** The tops drawn here by their ref (lowTop, lowTopArm, blockyTop), and the cloth of each one's sleeves. */
export const BRIGANDINE = "#7a2a2a";
export const KEEPER_NAVY = "#2a3550";
export const KELP = "#3f5a34";
export const KELP_DARK = "#2c4224";
export const STAR_ROBE = "#2a2858";
export const STORM_SLATE = "#3a4052";
export const FROCK = "#3a2228";
export const DOUBLET = "#c48a2a";
/** What the new footwear is made of. */
export const CLOG_WOOD = "#dcc08a";
export const CORK = "#8a5a34";
export const STOCKING = "#ece6d8";
export const CLOUD = "#f3f7fc";
export const SKY = "#a9cdf0";
