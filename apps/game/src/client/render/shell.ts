/**
 * Pieces a domed shell and a paddling creature can share (a sea turtle's, a tortoise's or a crab's later): where plates
 * sit on a dome, and how a row of flippers beats. Nothing is drawn here; a creature builds its own shapes (see figures.ts)
 * at the places these give, and poses its flippers with these each frame.
 */
import * as THREE from "three";

/** A dome's profile from its rim up to its crown: each ring's height, then half-width (x) and half-length (z). */
export type DomeRing = readonly [y: number, rx: number, rz: number];

/** A row of plates on a dome: `n` of them round it at `f` of the way up the profile (0 rim, 1 crown), `size` across each. */
export interface ScuteRow {
  f: number;
  n: number;
  size: number;
  /** Turn the row this far round, radians, so rows do not line up. */
  turn?: number;
}

export interface Scute {
  x: number;
  y: number;
  z: number;
  /** Euler angles that turn a flat piece facing +z to lie on the dome. */
  rot: [number, number, number];
  size: number;
  /** How far up the profile it is, 0 to 1. */
  f: number;
}

/** The dome's ring at `f` of the way up (heights and widths blended between the profile's rings). */
function ringAt(profile: readonly DomeRing[], f: number): { y: number; rx: number; rz: number; slope: number } {
  const k = Math.min(1, Math.max(0, f)) * (profile.length - 1);
  const i = Math.min(profile.length - 2, Math.floor(k));
  const u = k - i;
  const [y0, x0, z0] = profile[i];
  const [y1, x1, z1] = profile[i + 1];
  const rise = Math.max(0.001, y1 - y0);
  return { y: y0 + (y1 - y0) * u, rx: x0 + (x1 - x0) * u, rz: z0 + (z1 - z0) * u, slope: -((x1 + z1) - (x0 + z0)) / 2 / rise };
}

/**
 * Lay plates over a dome: rows of them round it, a single one at the crown if a row has n = 1. Each sits just off the
 * surface (`lift`), turned to face out along it.
 */
export function scutesOn(profile: readonly DomeRing[], rows: readonly ScuteRow[], lift = 0.12): Scute[] {
  const up = new THREE.Vector3(0, 0, 1);
  const out: Scute[] = [];
  for (const row of rows) {
    const r = ringAt(profile, row.f);
    for (let i = 0; i < row.n; i++) {
      const a = row.n === 1 ? 0 : (i / row.n) * Math.PI * 2 + (row.turn ?? 0);
      const ring = row.n === 1 ? 0 : 1;
      const n = new THREE.Vector3(Math.sin(a) * ring, ring ? r.slope : 1, Math.cos(a) * ring).normalize();
      const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, n));
      out.push({
        x: Math.sin(a) * (r.rx * ring + n.x * lift),
        y: r.y + n.y * lift,
        z: Math.cos(a) * (r.rz * ring + n.z * lift),
        rot: [e.x, e.y, e.z],
        size: row.size,
        f: row.f,
      });
    }
  }
  return out;
}

/** One flipper's pose: how far it sweeps back (radians, + is back), and how far it is lifted. */
export interface Stroke {
  back: number;
  lift: number;
}

/**
 * How a flipper beats at `phase` (radians). Over land a pair walks in turns, the beat sharp and a flipper dragging on
 * its back stroke; afloat the beat is a long smooth sweep, back and forward, the flipper feathered on its way forward.
 * `reach` is how far it goes.
 */
export function flipperStroke(phase: number, afloat: boolean, reach: number): Stroke {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  if (afloat) return { back: s * reach, lift: Math.max(0, -c) * 0.25 + (s < 0 ? 0.15 : 0) };
  // On land: lifted and swung forward quickly, pushed back flat and slowly.
  return { back: s * reach, lift: Math.max(0, c * (s < 0 ? 1 : 0.2)) * 0.5 };
}
