// Flame tongues standing on a figure's body, for any look that sets a body alight (burning, a fire shield...). Built
// from the torch's soft tongues (torchFlame.ts), each rooted at one of the figure's body spots (fx/anchors.ts), so a
// snake burns along its length, a mass across its heap and a gull on its body up in the air, and flickered each frame.
// Call `grow(n)` to change how many are lit, `update` every frame with the figure's anchors; `dispose()` when the look ends.

import * as THREE from "three";
import { bodySize, type WorldAnchors } from "./anchors";
import { flickerFlame, torchFlame } from "../torchFlame";

export interface FigureFlames {
  group: THREE.Group;
  /** Light `count` tongues (the rest are hidden), each `size` times its usual height. */
  grow(count: number, size?: number): void;
  /**
   * Flicker, and set each tongue on its spot of the figure as it is now (`anchors`; `origin` is where `group`'s own
   * space begins: the look's group, at the figure's feet). With no anchors the figure is off the map and nothing moves.
   */
  update(clock: number, anchors: WorldAnchors | null, origin: THREE.Vector3): void;
  dispose(): void;
}

/** `max` tongues spread over the body's spots. */
export function figureFlames(max: number): FigureFlames {
  const group = new THREE.Group();
  const flames: THREE.Group[] = [];
  // Where each tongue stands: which spot (taken in a scattered order, so the first few are spread, not bunched), and a
  // fixed offset round it (the golden angle fills the spread evenly whatever the count).
  const slots: { spot: number; angle: number; reach: number; lift: number }[] = [];
  let size = 1;
  for (let i = 0; i < max; i++) {
    const f = torchFlame(1);
    f.visible = false;
    group.add(f);
    flames.push(f);
    slots.push({ spot: i * 3 + (i >= 4 ? 1 : 0), angle: i * 2.39996, reach: 0.15 + 0.85 * ((i * 0.37) % 1), lift: ((i * 0.618) % 1) * 0.5 });
  }
  let lit = 0;
  return {
    group,
    grow(count, s = 1) {
      lit = Math.min(max, Math.max(0, Math.round(count)));
      size = s;
      flames.forEach((f, i) => (f.visible = i < lit));
    },
    update(clock, a, origin) {
      if (!a) return;
      const n = a.spots.length;
      const body = bodySize(a);
      const k = Math.max(0.01, 0.17 * size * body);
      for (let i = 0; i < lit; i++) {
        const f = flames[i];
        const slot = slots[i];
        flickerFlame(f, clock + i * 0.37);
        f.scale.setScalar(k);
        const spot = n > 0 ? a.spots[slot.spot % n] : a.core;
        const r = a.bodyRadius * 0.5 * slot.reach;
        f.position.set(spot.x - origin.x + Math.cos(slot.angle) * r, spot.y - origin.y + slot.lift * a.bodyRadius * 0.4, spot.z - origin.z + Math.sin(slot.angle) * r);
      }
    },
    dispose() {
      group.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry.dispose();
          (m.material as THREE.Material).dispose();
        }
      });
      group.removeFromParent();
    },
  };
}
