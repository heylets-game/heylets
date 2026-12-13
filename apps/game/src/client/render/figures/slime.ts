// The slime.

import * as THREE from "three";
import { Anim, ENGULF, MELT, MELT_INTO, SPIT, along } from "./acts";
import { spot } from "./beastKit";
import { HALF_PI } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/** A cave slime: a green blob with a shine on it, two dark eyes, and a drip. Dead, it melts into a puddle (MELT). */
export function slime(top: THREE.Group): Rig {
  const green = "#6fcf5a";
  const deep = "#3f8f36";
  const body = new Part(top, 0, 0, 0);
  // A gumdrop, its foot spread wide and darker where it sits in its own ooze.
  body.loft(green, [[1.4, 5.6, 5.6], [2.4, 5.85, 5.85], [4, 6, 6], [5.6, 5.6, 5.6], [7, 4.75, 4.75], [8.1, 3.3, 3.3], [8.7, 1.6, 1.6], [8.85, 0.4, 0.4]], 12);
  body.loft(deep, [[0, 5.7, 5.7], [0.6, 6.05, 6.05], [1.9, 6.05, 6.05]], 12);
  body.ball(green, 1.1, -5.9, 0.7, 1.4, 1);
  spot(body, "#c9f5b8", 1, 0.42, 0.6, -2, 7.35, 3.7, [-0.9, -0.4, 0]);
  spot(body, "#c9f5b8", 0.36, 0.72, 0.6, -3.6, 5.6, 4.3, [-0.45, -0.65, 0]);
  // Its eyes, each on a joint of its own, with where it ends up on the puddle: one further off than the other.
  const eyes = [-1, 1].map((s) => {
    const part = new Part(top, s * 1.9, 4.6, 5.45);
    part.ball("#14301a", 1, 0, 0, 0, 1, [0.78, 0.95, 0.45]);
    return { part, from: part.joint.position.clone(), to: new THREE.Vector3(s < 0 ? -2.6 : 3.7, 0.95, s < 0 ? 5.9 : 4.3) };
  });
  // What it melts into, out of sight in life: a broad flat pool, lobes run out of it every way, and drops flung clear.
  const puddle = new Part(top, 0, 0, 0);
  const pool = (color: string, r: number, h: number, x: number, z: number, long = 1) => puddle.loft(color, [[0, r, r * long], [h * 0.6, r * 0.97, r * long * 0.97], [h, r * 0.82, r * long * 0.82]], 12, x, 0, z);
  pool(deep, 8, 0.5, 0, 0);
  for (const [r, h, x, z, long] of [[3.6, 0.42, 6.4, 3.2, 0.8], [3.2, 0.38, -6.6, 2.4, 1.1], [3.8, 0.45, -3.6, -6, 0.85], [3, 0.36, 4.6, -5.8, 1], [3.3, 0.4, 1.2, 7, 0.9], [1, 0.4, 10.8, -1.6, 0.8], [0.8, 0.35, -9.6, -3.6, 1]] as const) pool(deep, r, h, x, z, long);
  pool(green, 6.9, 0.75, 0.2, 0.2, 0.94);
  spot(puddle, "#c9f5b8", 1.5, 0.45, 0.2, -4.2, 0.75, -2.6, [HALF_PI, 0, 0.6]);
  /** Its height and breadth when last drawn alive, as shares of its own: what it melts from. */
  const living = { tall: 1, wide: 1 };
  const melt = (fell: number) => {
    const into = Math.min(1, fell / MELT_INTO);
    const tall = along(MELT.tall, fell) * (living.tall + (1 - living.tall) * into);
    const wide = along(MELT.wide, fell) * (living.wide + (1 - living.wide) * into);
    const slid = along(MELT.eyes, fell);
    const spread = along(MELT.puddle, fell);
    top.scale.set(1, 1, 1);
    top.position.set(0, 0, 0);
    top.rotation.x = 0;
    body.joint.scale.set(wide, tall, wide);
    puddle.joint.scale.set(spread, Math.min(1, spread), spread);
    for (const { part, from, to } of eyes) {
      // Carried on its front as that sags, and off it to where it is left, turned over to lie on its back.
      part.joint.position.set(from.x * wide, from.y * tall, from.z * wide).lerp(to, slid);
      part.joint.rotation.x = -HALF_PI * slid;
    }
  };
  const animate = (a: Anim) => {
    if (a.lying && a.down) return melt(a.fell);
    body.joint.scale.set(1, 1, 1);
    // Next to nothing, under its foot (a scale of 0 cannot be undone, as a fall or a shadow needs).
    puddle.joint.scale.setScalar(0.01);
    for (const { part, from } of eyes) {
      part.joint.position.copy(from);
      part.joint.rotation.x = 0;
    }
    shape(a);
    living.tall = top.scale.y;
    living.wide = top.scale.x;
  };
  /** In life: stretched and squashed, all of it at once. */
  const shape = (a: Anim) => {
    const act = a.act?.kind === "engulf" || a.act?.kind === "spit" ? a.act : null;
    if (act && !a.lying) {
      // Its own moves (ENGULF, SPIT): stretched and squashed as their keys say, and churning as it holds what it engulfs.
      const t = act.t;
      const engulf = act.kind === "engulf";
      const churn = engulf ? along(ENGULF.churn, t) * Math.sin(t * 30) * 0.07 : 0;
      const tall = along(engulf ? ENGULF.tall : SPIT.tall, t) + churn;
      const wide = along(engulf ? ENGULF.wide : SPIT.wide, t) - churn * 0.5;
      top.scale.set(wide, tall, wide);
      top.position.set(0, 0, engulf ? along(ENGULF.reach, t) * a.scale : 0);
      top.rotation.x = engulf ? 0 : along(SPIT.tip, t);
      return;
    }
    const squash = a.lying ? -0.6 : a.breath * 0.05 + Math.abs(a.swing) * 0.18 - a.strike * 0.25;
    top.scale.set(1 - squash * 0.5, 1 + squash, 1 - squash * 0.5);
    top.position.set(0, 0, a.strike * 1.5);
    top.rotation.x = 0;
  };
  // (Its own pieces throw its shadow: the one shape at rest would stand over the puddle.)
  return { parts: [body, puddle, ...eyes.map((e) => e.part)], animate, clean: true, oozes: true, reshapes: true, ownFall: MELT.down };
}
