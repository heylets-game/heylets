// Flame tongues standing round a figure, for any look that sets a body alight (burning, a fire shield...). Built from
// the torch's soft tongues (torchFlame.ts), set in a ring at different heights up the body and flickered each frame.
// Call `grow(n)` to change how many are lit; call `dispose()` when the look ends.

import * as THREE from "three";
import { flickerFlame, torchFlame } from "../torchFlame";

export interface FigureFlames {
  group: THREE.Group;
  /** Light `count` tongues (the rest are hidden), each `size` times its usual height. */
  grow(count: number, size?: number): void;
  /** Flicker, and follow how tall the figure stands now (`height`, in world units). */
  update(clock: number, height: number): void;
  dispose(): void;
}

/** `max` tongues spread over a ring of `radius` and the height of `height`, root at the group's origin. */
export function figureFlames(max: number, radius: number, height: number): FigureFlames {
  const group = new THREE.Group();
  const flames: THREE.Group[] = [];
  let size = 1;
  for (let i = 0; i < max; i++) {
    const f = torchFlame(1);
    // Spread round and up the body: the golden angle fills the ring evenly whatever the count, a low one first.
    const a = i * 2.39996;
    const lift = ((i * 0.618) % 1) * 0.75;
    f.position.set(Math.cos(a) * radius * (0.5 + 0.5 * ((i * 0.37) % 1)), lift * height, Math.sin(a) * radius * (0.5 + 0.5 * ((i * 0.37) % 1)));
    f.visible = false;
    group.add(f);
    flames.push(f);
  }
  let lit = 0;
  let baseHeight = height;
  return {
    group,
    grow(count, s = 1) {
      lit = Math.min(max, Math.max(0, Math.round(count)));
      size = s;
      flames.forEach((f, i) => (f.visible = i < lit));
    },
    update(clock, h) {
      const k = (h / baseHeight) * 0.17 * size * baseHeight;
      flames.forEach((f, i) => {
        if (!f.visible) return;
        flickerFlame(f, clock + i * 0.37);
        f.scale.setScalar(Math.max(0.01, k));
      });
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
