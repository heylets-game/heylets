// A spinning funnel of wind any effect can reuse (a Hurricane's lingering funnel, a Whirlwind's swirls): open rings of
// pale wind stacked up a column, narrow at the foot and wide at the top, each a part-circle tipped a little its own
// way, spinning round faster low down and wobbling off the middle so the column looks alive.
import * as THREE from "three";

export interface WindRingsOptions {
  /** How many rings, foot to top. */
  count: number;
  /** Radius of the lowest ring and of the highest. */
  foot: number;
  top: number;
  /** Height of the lowest ring above the group's origin, and of the highest. */
  low: number;
  high: number;
  /** Thickness of the band at the foot and at the top. */
  thickFoot?: number;
  thickTop?: number;
  color: THREE.ColorRepresentation;
  opacity: number;
  /** Turns a second of the lowest ring and of the highest (negative spins the other way). */
  spinFoot?: number;
  spinTop?: number;
  /** How far a ring wanders off the middle. */
  wobble?: number;
  /** Added on (glowing) rather than laid over. */
  additive?: boolean;
  renderOrder?: number;
}

export class WindRings {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshBasicMaterial;
  private readonly rings: THREE.Mesh[] = [];
  private readonly wobble: number;

  constructor(o: WindRingsOptions) {
    this.wobble = o.wobble ?? 0.08;
    this.material = new THREE.MeshBasicMaterial({
      color: o.color, transparent: true, opacity: o.opacity, depthWrite: false,
      ...(o.additive ? { blending: THREE.AdditiveBlending } : {}),
    });
    const thickFoot = o.thickFoot ?? 0.03;
    const thickTop = o.thickTop ?? 0.055;
    const spinFoot = o.spinFoot ?? 4.5;
    const spinTop = o.spinTop ?? 2.5;
    for (let i = 0; i < o.count; i++) {
      const h = o.count > 1 ? i / (o.count - 1) : 0;
      const arc = Math.PI * (1.4 + Math.random() * 0.5);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(o.foot + h * (o.top - o.foot), thickFoot + h * (thickTop - thickFoot), 4, 28, arc), this.material);
      ring.position.y = o.low + h * (o.high - o.low);
      ring.rotation.set(Math.PI / 2 + (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, Math.random() * Math.PI * 2);
      ring.userData.spin = spinFoot + h * (spinTop - spinFoot);
      ring.userData.phase = ring.rotation.z;
      ring.renderOrder = o.renderOrder ?? 3;
      this.group.add(ring);
      this.rings.push(ring);
    }
  }

  /** Spins and wobbles every ring as it is at `clock` seconds. */
  tick(clock: number) {
    for (const ring of this.rings) {
      ring.rotation.z = (ring.userData.phase as number) + clock * (ring.userData.spin as number);
      ring.position.x = Math.sin(clock * 1.3 + ring.position.y * 2) * this.wobble;
      ring.position.z = Math.cos(clock * 1.1 + ring.position.y * 2) * this.wobble;
    }
  }

  dispose() {
    for (const ring of this.rings) ring.geometry.dispose();
    this.material.dispose();
  }
}
