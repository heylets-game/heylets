// The training dummy.

import * as THREE from "three";
import { Anim } from "./acts";
import { spot, strut } from "./beastKit";
import { sym } from "./geometry";
import { GEAR, HALF_PI, OUTLINE } from "./palette";
import { Part } from "./part";
import { Rig } from "./rig";

/** The sparring ring's training dummy: a straw sack on a post, with a target painted on its chest. */
export function dummy(top: THREE.Group): Rig {
  const straw = "#d9b662";
  const shade = "#b08d3e";
  const body = new Part(top, 0, 0, 0);
  // A post on two crossed feet.
  body.loft(GEAR.wood, [[0, 0.95, 0.95], [6.6, 0.75, 0.75]], 6);
  for (const turn of [0, HALF_PI]) body.shape(GEAR.wood, [...sym([[4, 0, 0.75], [4, 0, -0.75], [4, 0.55, 0.6], [4, 0.55, -0.6]]), [0, 0.95, 0.85], [0, 0.95, -0.85]], 0, 0, 0, [0, turn, 0]);
  // The sack, tied at the bottom, with a target painted on its chest.
  body.loft(straw, [[6.1, 3.15, 2.95], [7.3, 3.5, 3.25], [9.6, 3.75, 3.45], [11.8, 3.75, 3.45], [12.9, 3.3, 3.05], [13.4, 2.4, 2.3]], 8);
  body.loft(shade, [[6, 3.3, 3.1], [6.75, 3.44, 3.22]], 8);
  body.loft("#f4efe2", [[0, 2.1, 2.1], [0.35, 2.1, 2.1]], 10, 0, 9.6, 3.1, [HALF_PI, 0, 0]);
  body.loft("#c8433d", [[0.3, 1, 1], [0.55, 1, 1]], 10, 0, 9.6, 3.1, [HALF_PI, 0, 0]);
  // A crossbar for arms, straw spilling from each end.
  strut(body, GEAR.wood, [-7.3, 11.2, 0], [7.3, 11.2, 0], 0.62);
  for (const s of [-1, 1]) body.loft(shade, [[9.3, 0.75, 0.95], [10.2, 0.92, 1.08], [12, 0.72, 0.88], [12.7, 0.36, 0.42]], 6, s * 6.8, 0, 0);
  // A sack of a head on a leather tie: two button eyes, a stitched mouth, a tuft on top.
  body.loft(GEAR.leather, [[13, 2.55, 2.45], [13.9, 2.45, 2.35]], 8);
  body.loft(straw, [[13.4, 1.6, 1.6], [14.1, 2.75, 2.65], [16, 3.15, 3.05], [17.8, 2.65, 2.55], [18.8, 1.3, 1.3], [19.1, 0.35, 0.35]], 8);
  body.loft(shade, [[18.6, 0.7, 0.7], [19.5, 0.5, 0.5], [20, 0.9, 0.85]], 5);
  for (const s of [-1, 1]) body.ball(OUTLINE, 0.5, s * 1.2, 16.6, 2.82, 1, [1, 1, 0.55]);
  spot(body, shade, 1, 0.22, 0.4, 0, 15, 2.85);
  const animate = (a: Anim) => {
    if (a.lying) {
      top.rotation.set(-HALF_PI, 0, 0);
      top.position.set(0, 3.6, 9);
    } else {
      top.rotation.set(-a.strike * 0.2, 0, Math.sin(a.t * 1.1) * 0.01);
      top.position.set(0, 0, 0);
    }
  };
  return { parts: [body], animate };
}
