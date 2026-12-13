// The rings of the chest and the placing of things on it.

import { Pt, Ring } from "./geometry";
import { ringAt } from "./head";
import { GEAR } from "./palette";
import { Part } from "./part";
import { m } from "./state";
import { around, thighReach } from "./torso";

/**
 * A chest over a narrow waist with the neck above it: the torso's own girth is its part's scale, and `sh` is
 * how much broader (or narrower) than that the shoulders are. `belt` is drawn at the waist if given.
 */
export function lowChest(torso: Part, skin: string, cloth: string, sh: number, belt?: string): Ring[] {
  const rings = chestRings(sh);
  torso.cyl(skin, 1, 1.15, 1.6, 0, 6.6, 0, 6);
  torso.loft(cloth, rings);
  if (belt) torso.loft(belt, [around(rings, 0.85, 0.1, 0.02), around(rings, 1.75, 0.1, 0.05)]);
  return rings;
}
/**
 * The low-poly chest's rings, hips to neck, for shoulders `sh` as broad as the girth (see lowChest). A female
 * body's chest is fuller: its front comes forward from just above the waist to a bust and back to the usual
 * below the collarbone, the back as it was. Everything worn on the chest is built over these rings, so it fits.
 */
export function chestRings(sh: number): Ring[] {
  const hip = m.hips;
  // Down at the hips the clothes come out over the tops of the thighs, so the legs don't poke through at the sides.
  const rings: Ring[] = [[-0.6, Math.max(2.85 * hip, thighReach(-0.6)), 1.95 + (hip - 1) * 0.6, 0], [0.4, Math.max(2.6 * hip, thighReach(0.4)), 1.8 + (hip - 1) * 0.5, 0], [1.6, 2.45 * (1 + hip) * 0.5, 1.7, 0.05], [3.6, 3.3 * (1 + sh) * 0.5, 2.05, 0.15], [5.3, 4.05 * sh, 2, 0.05], [6.1, 3.1 * sh, 1.6, -0.05], [6.5, 1.4, 1.2, 0]];
  if (!m.bust) return rings;
  // Brought forward by `by` at `y`: half on its depth and half on its middle, so its back stays where it was.
  const fuller = (y: number, by: number): Ring => {
    const r = ringAt(rings, y);
    return [y, r.rx, r.rz + by / 2, r.dz + by / 2];
  };
  const bust = 0.65 * m.bust;
  return [...rings.slice(0, 4), fuller(4.15, bust), fuller(4.75, bust * 0.55), ...rings.slice(4)];
}
/**
 * A point on the front of the low-poly chest (`rings`) at `x` across and `y` up, `out` further out along the
 * surface, and which way the surface faces there (radians about y, 0 straight ahead): where to lay a chain or
 * pin a badge so it lies on the chest, not in it.
 */
export function onChest(rings: readonly Ring[], x: number, y: number, out: number): { at: Pt; yaw: number } {
  const r = ringAt(rings, y);
  const u = Math.min(0.95, Math.abs(x) / r.rx);
  const z = r.rz * Math.sqrt(1 - u * u);
  // The ellipse's outward normal at (x, z): (x / rx², z / rz²).
  const nx = x / (r.rx * r.rx);
  const nz = z / (r.rz * r.rz);
  const n = Math.hypot(nx, nz);
  return { at: [x + (nx / n) * out, y, z + r.dz + (nz / n) * out], yaw: Math.atan2(nx, nz) };
}
/**
 * An amulet worn over the low-poly chest, big enough to read on a figure across the harbour: a chain from the
 * shoulders down the front to a pendant at mid-chest, below the chin (and a hood's mantle), or a badge pinned
 * over the heart. `over` is how far whatever is worn stands out past the chest (a hauberk's plates, a
 * greatcoat's buttons), so it lies on top of them. A long beard down the chest would hide it, so with one the
 * pendant hangs (or the badge is pinned) on the front of the beard and swings with it. The stone glows in the
 * item's rarity colour.
 */
/** What hangs from an amulet's chain (see AMULET_LOOKS). */
export type Pendant = "stone" | "key" | "rock" | "anchor" | "shell" | "wood" | "locket" | "bolt" | "compass" | "tooth" | "whistle" | "medallion";
/** How an amulet is worn, by its ref: a badge pinned on, or a pendant on a chain or cord. */
type AmuletLook = { badge: true } | { pendant: Pendant; chain: string; cord?: boolean; beads?: string };
export const AMULET_LOOKS: Record<string, AmuletLook> = {
  badge: { badge: true },
  lighthouse_key: { pendant: "key", chain: GEAR.gold },
  lanyard: { pendant: "stone", chain: GEAR.gold },
  ballast_pendant: { pendant: "rock", chain: GEAR.leather, cord: true },
  anchor_pendant: { pendant: "anchor", chain: GEAR.iron },
  shell_necklace: { pendant: "shell", chain: GEAR.paper, cord: true, beads: "#f2b8a8" },
  driftwood_charm: { pendant: "wood", chain: GEAR.leather, cord: true },
  star_locket: { pendant: "locket", chain: GEAR.gold },
  storm_pendant: { pendant: "bolt", chain: GEAR.iron },
  compass: { pendant: "compass", chain: GEAR.gold },
  scrimshaw: { pendant: "tooth", chain: GEAR.leather, cord: true },
  tin_whistle: { pendant: "whistle", chain: GEAR.leather, cord: true },
  medallion: { pendant: "medallion", chain: GEAR.gold },
};
