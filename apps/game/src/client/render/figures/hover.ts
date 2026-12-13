// The little cloud Cloudstep Boots float on.

import * as THREE from "three";
import { CLOUD } from "./palette";
import { Part } from "./part";
import { extraParts, puffs } from "./state";

/** A puff of cloud on `parent` at (x, y, z), on a joint of its own so it can drift (see puffs). */
export function puff(parent: Part, color: string, r: number, x: number, y: number, z: number) {
  const p = new Part(parent.joint, x, y, z);
  p.ball(color, r, 0, 0, 0, 1, [1, 0.7, 1]);
  extraParts.push(p);
  puffs.push({ joint: p.joint, at: new THREE.Vector3(x, y, z), phase: puffs.length * 2.39 });
}
/** Each puff wandering a short way round its spot, and swelling and easing a little, out of step with the others. */
export function drift(list: typeof puffs, t: number) {
  for (const p of list) {
    const k = p.phase;
    p.joint.position.set(p.at.x + 0.2 * Math.sin(t * 0.8 + k), p.at.y + 0.08 * Math.sin(t * 1.27 + k * 1.7), p.at.z + 0.2 * Math.cos(t * 0.63 + k * 0.6));
    p.joint.scale.setScalar(1 + 0.09 * Math.sin(t * 1.05 + k * 2.3));
  }
}
/**
 * Cloudstep Boots: how high the wearer floats over the ground, and how far up and down they bob on it and how fast
 * (radians a second: about once every 1.8 seconds), in the figure's own units (22 to its height).
 */
export const HOVER = 1.6;
export const HOVER_BOB = 0.6;
export const HOVER_RATE = (Math.PI * 2) / 1.8;
/** The little cloud under a hero floating on Cloudstep Boots, below the feet in the figure's top's space. */
export function hoverCloud(top: THREE.Group): Part {
  const cloud = new Part(top, 0, 0, 0);
  extraParts.push(cloud);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const r = i % 3 === 0 ? 2.6 : 1.7;
    puff(cloud, i % 2 ? CLOUD : "#e4eefa", 0.75 + 0.2 * (i % 3), Math.sin(a) * r * 1.2, -0.7 - 0.12 * (i % 2), Math.cos(a) * r + 0.4);
  }
  return cloud;
}
