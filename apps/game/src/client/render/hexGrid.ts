// The outlines of a set of hexes, drawn as one thin line on the ground. For a floor whose hexes are not drawn (a room's
// floor is laid as one: no seams) when something has to be placed by them: shown only for as long as it is wanted.

import * as THREE from "three";
import type { HexPos } from "@gantt-quest/core";
import { hexToWorld } from "./places/placing";

/**
 * A faint line round every one of `hexes`, where a hex's edge is shared by two it is drawn once (a doubled line would
 * show brighter). `top(hex)` is how high that hex's floor is. The caller owns it: add it to the scene, and `disposeHexGrid`
 * it when it is done with.
 */
export function buildHexGrid(hexes: readonly HexPos[], top: (hex: HexPos) => number, opts: { color?: string; opacity?: number; lift?: number } = {}): THREE.LineSegments {
  const { color = "#f4fbff", opacity = 0.3, lift = 0.012 } = opts;
  const points: number[] = [];
  const drawn = new Set<string>();
  // Hexes are pointed up and down: a corner every sixth of a turn, the first a twelfth round from the x axis.
  const corner = (k: number) => [Math.cos(Math.PI / 6 + (k * Math.PI) / 3), Math.sin(Math.PI / 6 + (k * Math.PI) / 3)] as const;
  const round = (n: number) => Math.round(n * 1000);
  for (const hex of hexes) {
    const mid = hexToWorld(hex);
    const y = top(hex) + lift;
    for (let k = 0; k < 6; k++) {
      const [ax, az] = corner(k);
      const [bx, bz] = corner((k + 1) % 6);
      const a = [mid.x + ax, mid.z + az];
      const b = [mid.x + bx, mid.z + bz];
      // The same edge from the hex beside it comes out as the same two points, in either order.
      const id = [`${round(a[0])},${round(a[1])}`, `${round(b[0])},${round(b[1])}`].sort().join("|");
      if (drawn.has(id)) continue;
      drawn.add(id);
      points.push(a[0], y, a[1], b[0], y, b[1]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  const lines = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  // Never the thing that gets picked: the pointer goes through it to the floor.
  lines.raycast = () => {};
  lines.renderOrder = 2;
  return lines;
}

/** Take a grid out of its scene and free what it held. */
export function disposeHexGrid(grid: THREE.LineSegments | null): void {
  if (!grid) return;
  grid.parent?.remove(grid);
  grid.geometry.dispose();
  (grid.material as THREE.Material).dispose();
}
