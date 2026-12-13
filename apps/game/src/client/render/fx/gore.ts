// A gore: a thin curved shell that covers one wedge of a round form, like a segment of a peeled orange. Strands of hair
// that together make up a head, petals, a fan of feathers or a ribbed shell are all gores. Each row is a slice of the
// form (a centre, a radius, a thickness and the angles the wedge spans), so a wedge can narrow to a point at a pole,
// widen as the form does, and carry on past it as a free-hanging lock. Rows are rebuilt in place each frame like Loft.
// The cross-section is closed (outer arc out, inner arc back), so edges keep a little thickness seen edge-on.
import * as THREE from "three";

/** One slice of a gore. The outer arc sits at `radius` from (x, z) and the inner arc `thick` inside it. */
export interface GoreRow {
  /** Centre of the slice (the form's axis at this height). */
  x: number;
  y: number;
  z: number;
  /** Outer radius, and how far inside it the inner face sits (0 pinches the slice to its outer arc). */
  radius: number;
  thick: number;
  /** The wedge's two edges, as angles from +z towards +x (radians). Equal angles pinch it to a line. */
  a0: number;
  a1: number;
  /** z stretch of the slice (a head is a little shallower front to back than it is wide). */
  zr: number;
  /** Outward direction of the skin as (radial, up) so shading follows the form; (0, 1) at a pole. */
  nr: number;
  ny: number;
}

export class Gore {
  readonly geometry = new THREE.BufferGeometry();
  readonly mesh: THREE.Mesh;
  readonly rows: GoreRow[];
  private readonly pos: Float32Array;
  private readonly nor: Float32Array;
  private readonly per: number;

  /** `rows` slices from the start to the end of the gore, `across` segments over the wedge's arc. */
  constructor(rowCount: number, readonly across: number, material: THREE.Material) {
    this.per = (across + 1) * 2;
    this.rows = Array.from({ length: rowCount }, () => ({ x: 0, y: 0, z: 0, radius: 0, thick: 0, a0: 0, a1: 0, zr: 1, nr: 1, ny: 0 }));
    this.pos = new Float32Array(rowCount * this.per * 3);
    this.nor = new Float32Array(rowCount * this.per * 3);
    const idx: number[] = [];
    for (let r = 0; r < rowCount - 1; r++) {
      for (let i = 0; i < this.per; i++) {
        const a = r * this.per + i;
        const b = r * this.per + ((i + 1) % this.per);
        idx.push(a, b, a + this.per, b, b + this.per, a + this.per);
      }
    }
    this.geometry.setIndex(idx);
    this.geometry.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geometry.setAttribute("normal", new THREE.BufferAttribute(this.nor, 3));
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }

  /** Rebuild the shell from `rows`. */
  update(): void {
    const M = this.across;
    for (let r = 0; r < this.rows.length; r++) {
      const w = this.rows[r]!;
      for (let v = 0; v < this.per; v++) {
        const outer = v <= M;
        const m = outer ? v : 2 * M + 1 - v;
        const a = w.a0 + (w.a1 - w.a0) * (m / M);
        const s = Math.sin(a);
        const c = Math.cos(a);
        const rad = outer ? w.radius : Math.max(0, w.radius - w.thick);
        const o = (r * this.per + v) * 3;
        this.pos[o] = w.x + s * rad;
        this.pos[o + 1] = w.y;
        this.pos[o + 2] = w.z + c * rad * w.zr;
        const q = outer ? 1 : -1;
        const nx = s * w.nr * q;
        const nz = c * w.nr * q;
        const ny = w.ny * q;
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
