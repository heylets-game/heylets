/**
 * Pieces any long, limbless body can share (the sea snake's, an eel's or a worm's later): a spine laid out as points,
 * a wave running down it, and the segments of the body posed to follow it. Nothing is drawn here; a creature builds
 * its own segments (see figures.ts) and hands them to these each frame.
 */
import * as THREE from "three";

export type SpinePt = [number, number, number];

/** 0 below `a`, 1 above `b`, eased between. */
export function ease(k: number, a = 0, b = 1): number {
  const x = Math.max(0, Math.min(1, (k - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/**
 * A wave running head to tail, as a swimming or slithering body pushes itself forward: its offset at `u` (0 tail,
 * 1 head) and time `t`, `waves` full cycles along the whole body.
 */
export function travelling(u: number, t: number, speed: number, waves: number, phase = 0): number {
  return Math.sin(t * speed + phase + u * waves * Math.PI * 2);
}

/**
 * Pose `joints` (each a segment lying along its own +z) end to end along `pts` (one more than the joints): each is put
 * at its point and turned to face the next. Returns each segment's length, to stretch the piece to fit.
 */
export function chainAlong(joints: readonly THREE.Object3D[], pts: readonly SpinePt[]): number[] {
  return joints.map((j, i) => {
    const [x, y, z] = pts[i];
    const dx = pts[i + 1][0] - x;
    const dy = pts[i + 1][1] - y;
    const dz = pts[i + 1][2] - z;
    j.position.set(x, y, z);
    j.rotation.order = "YXZ";
    j.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0);
    return Math.hypot(dx, dy, dz);
  });
}

/** Which way the end of a spine faces: its yaw and its pitch (up is positive). */
export function spineEnd(pts: readonly SpinePt[]): { yaw: number; pitch: number } {
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  return { yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), pitch: Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2])) };
}
