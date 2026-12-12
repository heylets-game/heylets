// A lofted shape any model can reuse: a skin of elliptical rings strung along a spine (a hair lock, a fish tail, an arm,
// a fin, a frond), rebuilt in place each frame so it can sway. Smooth and low-poly, never a raw sphere or capsule.
// A fin or a ribbon is the same thing with one radius much smaller than the other.
import * as THREE from "three";

/** How wide a ring is at `k` (0 at the start of the spine, 1 at its end): [along its side axis, along its other axis]. */
export type LoftRadius = (k: number) => [number, number];

const _t = new THREE.Vector3();
const _s = new THREE.Vector3();
const _o = new THREE.Vector3();

export class Loft {
  readonly geometry = new THREE.BufferGeometry();
  readonly mesh: THREE.Mesh;
  private readonly pos: Float32Array;
  private readonly nor: Float32Array;
  private readonly cos: number[];
  private readonly sin: number[];

  /** `rings` points along the spine, `sides` round each ring (3 to 4 for a thin lock, 8 for a body). */
  constructor(readonly rings: number, readonly sides: number, material: THREE.Material) {
    this.pos = new Float32Array(rings * sides * 3);
    this.nor = new Float32Array(rings * sides * 3);
    this.cos = Array.from({ length: sides }, (_, i) => Math.cos((i / sides) * Math.PI * 2));
    this.sin = Array.from({ length: sides }, (_, i) => Math.sin((i / sides) * Math.PI * 2));
    const idx: number[] = [];
    for (let r = 0; r < rings - 1; r++) {
      for (let i = 0; i < sides; i++) {
        const a = r * sides + i;
        const b = r * sides + ((i + 1) % sides);
        idx.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    this.geometry.setIndex(idx);
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3));
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  /**
   * Lay the rings along `spine` (one point per ring). `ref` picks which way the "side" axis faces: the side axis is
   * `ref` crossed with the spine's direction, so a fin whose wide side should face the viewer gets a `ref` along its
   * thin way. Rings of radius 0 close the ends.
   */
  update(spine: readonly THREE.Vector3[], radius: LoftRadius, ref: THREE.Vector3 = Z): void {
    const n = this.rings;
    for (let r = 0; r < n; r++) {
      const p = spine[r]!;
      const a = spine[Math.max(0, r - 1)]!;
      const b = spine[Math.min(n - 1, r + 1)]!;
      _t.subVectors(b, a).normalize();
      _s.crossVectors(ref, _t);
      if (_s.lengthSq() < 1e-6) _s.crossVectors(X, _t);
      _s.normalize();
      _o.crossVectors(_t, _s).normalize();
      const [ra, rb] = radius(n > 1 ? r / (n - 1) : 0);
      for (let i = 0; i < this.sides; i++) {
        const c = this.cos[i]!;
        const s = this.sin[i]!;
        const o = (r * this.sides + i) * 3;
        this.pos[o] = p.x + _s.x * c * ra + _o.x * s * rb;
        this.pos[o + 1] = p.y + _s.y * c * ra + _o.y * s * rb;
        this.pos[o + 2] = p.z + _s.z * c * ra + _o.z * s * rb;
        // The skin's outward direction, close enough for rim light.
        const nx = _s.x * c * (rb + 1e-4) + _o.x * s * (ra + 1e-4);
        const ny = _s.y * c * (rb + 1e-4) + _o.y * s * (ra + 1e-4);
        const nz = _s.z * c * (rb + 1e-4) + _o.z * s * (ra + 1e-4);
        const l = Math.hypot(nx, ny, nz) || 1;
        this.nor[o] = nx / l;
        this.nor[o + 1] = ny / l;
        this.nor[o + 2] = nz / l;
      }
    }
    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.normal as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.geometry.dispose();
  }
}

const Z = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

/** A radius profile from a few [k, radius] stops, eased between them: `profile([[0, .2], [.5, .12], [1, 0]], .8)` is a tapering tail. */
export function profile(stops: readonly [number, number][], flat = 1): LoftRadius {
  return (k) => {
    let i = 0;
    while (i < stops.length - 2 && k > stops[i + 1]![0]) i++;
    const [k0, r0] = stops[i]!;
    const [k1, r1] = stops[i + 1]!;
    const f = Math.min(1, Math.max(0, (k - k0) / Math.max(1e-6, k1 - k0)));
    const e = f * f * (3 - 2 * f);
    const r = r0 + (r1 - r0) * e;
    return [r, r * flat];
  };
}
