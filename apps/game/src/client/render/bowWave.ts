// The foam a hull pushes up as she goes: a band of white along her waterline
// each side, heaped up just abaft the stem and thinning out along her sides,
// its outer edge scalloped and running aft. Drawn in the same flat foam as
// the wakes (wake.ts), for any hull that can say how far out her side is at
// the waterline (shipHull.ts `Lines.sideAt`).
//
// It lies in the hull's own frame (bow toward +z, waterline at y = 0), so it
// goes wherever the hull is put. The hull need not move: `update` runs the
// scallops aft at the speed she is meant to be making, so a ship that stands
// still on a map still looks to be under way.

import * as THREE from "three";

const FOAM = new THREE.Color("#f2fbff");
const NIGHT_FOAM = new THREE.Color("#8fa3c4");
/** Points along each band. */
const N = 26;

export interface BowWaveShape {
  /** How far out her side is at the waterline, at z. */
  sideAt(z: number): number;
  /** Her stem, and how far aft along her the foam runs. */
  stem: number;
  length: number;
  /** How wide the foam heaps up at its widest. */
  wide: number;
}

export class BowWave {
  readonly group = new THREE.Group();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly sides: number[];
  private readonly pos: Float32Array;

  constructor(private readonly shape: BowWaveShape) {
    // How far out the hull is at each point, worked out once.
    this.sides = Array.from({ length: N }, (_, i) => shape.sideAt(shape.stem - (shape.length * i) / (N - 1)));
    this.pos = new Float32Array(2 * N * 2 * 3);
    const index: number[] = [];
    for (let s = 0; s < 2; s++) for (let i = 0; i < N - 1; i++) {
      const a = s * N * 2 + i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    geometry.setIndex(index);
    const material = new THREE.MeshBasicMaterial({ color: FOAM.clone(), transparent: true, opacity: 0.62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.update(0, 1, 0);
  }

  /** How far into the night it is, 0 (day) to 1. */
  setNight(night: number) {
    this.mesh.material.color.copy(FOAM).lerp(NIGHT_FOAM, night);
  }

  /**
   * Draw the foam at `time` (seconds), `way` (0 to 1) being how much way she has on (0: lying still, no foam),
   * at the water's height `y` in her frame.
   */
  update(time: number, way: number, y = 0.02) {
    const { stem, length, wide } = this.shape;
    for (let s = 0; s < 2; s++) {
      const side = s === 0 ? 1 : -1;
      for (let i = 0; i < N; i++) {
        const f = i / (N - 1);
        const z = stem - length * f;
        // Heaped up a little abaft the stem, thinning out to nothing along her side.
        const heap = Math.sin(Math.PI * Math.min(1, Math.pow(f, 0.55))) * (1 - f * 0.35);
        const scallop = 1 + 0.32 * Math.sin(z * 2.6 + time * 4.2 + side) + 0.14 * Math.sin(z * 6.1 + time * 7.3);
        const out = Math.max(0, wide * heap * scallop * way);
        const x = this.sides[i] * 0.98;
        const k = (s * N + i) * 6;
        this.pos.set([side * x, y, z, side * (x + out), y, z - out * 0.4], k);
      }
    }
    this.mesh.geometry.getAttribute("position").needsUpdate = true;
    this.mesh.visible = way > 0.01;
  }
}
