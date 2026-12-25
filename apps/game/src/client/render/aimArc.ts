// A shot's aim drawn on the map: a dotted arc from where it is loosed to where it will land, and a reticle on the
// ground (or the water) where it lands. For anything aimed by hand: a ship's harpoon gun (zone/voyage/aiming.ts), and
// whatever else comes to be aimed that way.
//
// `ready` colours it: a red reticle that breathes when the shot can be loosed, grey while it cannot (a line being
// hauled in). `fill` is how much of the arc is drawn, out from the source: none while only pointing, filling as a
// shot is drawn back (a power bar laid along its own path), all of it at full power.

import * as THREE from "three";

/** How many dots the arc is drawn with, and how high it rises for each world unit it reaches. */
const DOTS = 22;
const RISE = 0.16;

const READY = new THREE.Color("#ff4a3d");
const WAITING = new THREE.Color("#9aa3ad");

export class AimArc {
  readonly group = new THREE.Group();
  private readonly dots: THREE.InstancedMesh;
  private readonly reticle = new THREE.Group();
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly ticks: THREE.Mesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly dotLook = new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false });
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private ready = true;
  private fill = 1;
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();

  constructor() {
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 6, 4), this.dotLook, DOTS);
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 3;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 28), new THREE.MeshBasicMaterial({ color: READY.clone(), transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.reticle.add(this.ring);
    // Four ticks pointing in at the middle, and a dot there.
    for (let i = 0; i < 4; i++) {
      const tick = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.01, 0.24), this.ring.material);
      const a = (i * Math.PI) / 2;
      tick.position.set(Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5);
      tick.rotation.y = a;
      this.reticle.add(tick);
      this.ticks.push(tick);
    }
    const middle = new THREE.Mesh(new THREE.CircleGeometry(0.06, 10), this.ring.material);
    middle.rotation.x = -Math.PI / 2;
    this.reticle.add(middle);
    this.reticle.renderOrder = 3;
    this.group.add(this.dots, this.reticle);
    this.group.visible = false;
  }

  /** Aim from `from` to `to` (world points: `to` on the ground or the water), `ready` to loose or not, `fill` of the arc drawn (0 to 1). */
  set(from: THREE.Vector3, to: THREE.Vector3, ready: boolean, fill = 1) {
    this.from.copy(from);
    this.to.copy(to);
    this.ready = ready;
    this.fill = Math.max(0, Math.min(1, fill));
    this.group.visible = true;
  }

  hide() {
    this.group.visible = false;
  }

  /** Each frame: the dots laid along the arc (running out from the source), and the reticle placed and breathing. */
  update(clock: number) {
    if (!this.group.visible) return;
    const reach = Math.hypot(this.to.x - this.from.x, this.to.z - this.from.z);
    const high = 0.25 + reach * RISE;
    // Drawn out to `fill` of the way: evenly spaced dots, as many as that much of the arc holds, running out along it.
    const run = this.fill >= 1 ? (clock * 0.9) % 1 : 0;
    for (let i = 0; i < DOTS; i++) {
      const k = (i + run) / DOTS;
      if (k > this.fill) {
        this.m.makeScale(0, 0, 0);
        this.dots.setMatrixAt(i, this.m);
        continue;
      }
      this.p.copy(this.from).lerp(this.to, k);
      this.p.y += high * 4 * k * (1 - k);
      const size = 0.7 + 0.5 * Math.sin(Math.PI * k);
      this.m.makeScale(size, size, size).setPosition(this.p);
      this.dots.setMatrixAt(i, this.m);
    }
    this.dots.instanceMatrix.needsUpdate = true;
    const color = this.ready ? READY : WAITING;
    this.dotLook.color.copy(color).lerp(new THREE.Color("#ffffff"), 0.35);
    this.ring.material.color.copy(color);
    this.reticle.position.copy(this.to).setY(this.to.y + 0.04);
    const breath = this.ready ? 1 + 0.08 * Math.sin(clock * 6) : 0.9;
    this.reticle.scale.setScalar(breath);
    this.reticle.rotation.y = this.ready ? clock * 0.6 : 0;
  }
}
