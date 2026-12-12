// One broad shaft of light poured down out of the sky over a whole area, and the pool of light it leaves on the ground,
// that any effect can reuse (Moonlight's moonbeam): a soft-edged column, brightest near the ground and fading out
// above, sized to cover every hex at once rather than a shaft on each.
import * as THREE from "three";

export interface LightShaftOptions {
  /** Radius of the shaft where it meets the ground, and at its top (a little wider spreads it like a beam from far off). */
  foot: number;
  top?: number;
  /** How high the shaft reaches above the ground. */
  height: number;
  color: THREE.ColorRepresentation;
}

/** A column open at both ends, its vertex colours dimming toward the top (with additive blending that reads as fading). */
function columnGeometry(foot: number, top: number, height: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(top, foot, height, 40, 8, true);
  g.translate(0, height / 2, 0);
  const pos = g.getAttribute("position");
  const col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const t = pos.getY(i) / height; // 0 at the ground, 1 at the top
    const v = (1 - t) ** 1.6 * Math.min(1, t * 12 + 0.55);
    col.push(v, v, v);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A flat disc bright in the middle and fading to nothing at the rim. */
function poolGeometry(radius: number): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(radius, 48, 0, Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  const pos = g.getAttribute("position");
  const col: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i)) / radius;
    const v = Math.max(0, 1 - r * r) ** 0.8;
    col.push(v, v, v);
  }
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return g;
}

export class LightShaft {
  /** Place it at the middle of the area, on the ground. */
  readonly group = new THREE.Group();
  private readonly column: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly inner: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly pool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly height: number;

  constructor(o: LightShaftOptions) {
    this.height = o.height;
    const material = () => new THREE.MeshBasicMaterial({ color: o.color, vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const top = o.top ?? o.foot * 1.15;
    this.column = new THREE.Mesh(columnGeometry(o.foot, top, o.height), material());
    // A narrower, brighter heart inside the shaft.
    this.inner = new THREE.Mesh(columnGeometry(o.foot * 0.55, top * 0.55, o.height), material());
    this.pool = new THREE.Mesh(poolGeometry(o.foot * 1.25), material());
    this.pool.position.y = 0.06;
    this.group.add(this.column, this.inner, this.pool);
  }

  /**
   * Draw it: `reach` how far down the shaft has come (0 nothing yet, 1 to the ground), `brightness` 0 to 1 for
   * the whole of it, and `pool` how much of the ground pool shows (it spreads out from the middle).
   */
  set(reach: number, brightness: number, pool = reach >= 1 ? 1 : 0) {
    const r = Math.max(0.001, Math.min(1, reach));
    // Coming down from above: scale from the top, so its foot drops toward the ground.
    for (const m of [this.column, this.inner]) {
      m.scale.y = r;
      m.position.y = this.height * (1 - r);
    }
    this.column.material.opacity = 0.55 * brightness;
    this.inner.material.opacity = 0.7 * brightness;
    const p = Math.max(0, Math.min(1, pool));
    this.pool.scale.setScalar(0.3 + 0.7 * (1 - (1 - p) ** 3));
    this.pool.material.opacity = 0.8 * brightness * p;
  }

  dispose() {
    for (const m of [this.column, this.inner, this.pool]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
