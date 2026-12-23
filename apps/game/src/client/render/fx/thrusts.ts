// A knife driven into a target, drawn the same for any blade that stabs: a long thin line of steel shot straight in
// from the attacker's side, a small flash where the point lands, a crossed glint, and a few sparks. A move (a
// Cutthroat's Stab, its Shadowstep) calls it with its own colours and adds what is its own around it.

import * as THREE from "three";
import type { MoveStage } from "../signatureMoves";

/** What a thrust is drawn in: the blade's line, its flash, and the crossed glint at the point. */
export interface ThrustLook {
  /** The line of the blade as it goes in. */
  line: string;
  /** A second, broader line under it (a dark trail, a shadow): none, and only the one line. */
  trail?: string;
  /** The small flash where the point lands. */
  flash: string;
  /** The little cross of light at the point. */
  glint: string;
}

const offset = (p: THREE.Vector3, x: number, y: number, z: number) => p.clone().set(p.x + x, p.y + y, p.z + z);

/**
 * Draw a knife thrust at `hitAt`, from the side `dir` says the attacker is NOT on (`dir` is the way from the attacker
 * to the target as the viewer sees it, 1 right, -1 left): the point comes in along that way, level with the chest.
 * It does not jolt the target or tell the blow: the move does that when this is done.
 */
export function knifeThrust(stage: MoveStage, hitAt: THREE.Vector3, dir: 1 | -1, look: ThrustLook) {
  const flip = dir < 0;
  const chest = hitAt.clone().setY(hitAt.y + 0.05);
  const tail = offset(chest, -dir * 1.1, 0, 0.02);
  const tip = offset(chest, dir * 0.12, 0, 0.02);
  // The broad trail first, so the thin line of steel is drawn over it.
  if (look.trail) stage.spawnFx("streak", look.trail, flip, { from: offset(tail, -dir * 0.3, 0.03, 0), to: tip, life: 0.2, size: [0.7, 2.2], spin: 0, fade: true });
  stage.spawnFx("streak", look.line, flip, { from: tail, to: tip, life: 0.12, size: [0.3, 2], spin: 0, fade: false });
  stage.spawnFx("burst", look.flash, false, { from: chest, to: chest, life: 0.16, size: [0.3, 1], spin: 0.5, fade: true });
  // A crossed glint at the point: two short lines laid across each other.
  for (const turn of [Math.PI / 4, -Math.PI / 4]) stage.spawnFx("streak", look.glint, flip, { from: chest, to: chest, life: 0.14, size: [0.25, 1.1], turn, spin: 0, fade: true });
  // Sparks off the point, flung back the way the blade came.
  for (let i = 0; i < 3; i++) {
    const to = offset(chest, -dir * (0.3 + Math.random() * 0.4), (Math.random() - 0.3) * 0.5, 0);
    stage.spawnFx("spark", look.glint, flip, { from: chest, to, life: 0.22, size: [0.3, 0.15], spin: 2, fade: true, arc: 0.2 });
  }
}
