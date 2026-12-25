// A gun's smoke: when a cannon (or anything that fires powder) goes off, a bright flash at the muzzle for a frame
// or two, and a dense white-grey cloud blown out the way it fired, that swells, thins and drifts off on the wind
// and astern as the ship sails, lingering a few seconds; and a small puff from the touch-hole on top.
//
// Cheap enough for a phone: one geometry for every puff, a pool of puffs reused (at most PUFFS at once: the oldest
// gives way), one flash sprite and one light reused for every shot.

import * as THREE from "three";
import { PaintedTexture, penFor } from "./paintedTexture";

/** The most puffs alive at once, over every shot: past it, the oldest is taken for the newest. */
const PUFFS = 64;
/** Puffs to a shot's cloud, and from its touch-hole. */
const CLOUD = 20;
const TOUCH = 3;
/** How long a puff lingers (seconds, a little either way each), and how long the flash shows. */
const LIFE = 3.4;
const FLASH_S = 0.09;
/** How long a wisp of a trail lingers (seconds). */
const TRAIL_LIFE = 0.9;

const GEOMETRY = new THREE.IcosahedronGeometry(1, 1);

interface Puff {
  mesh: THREE.Mesh<THREE.IcosahedronGeometry, THREE.MeshLambertMaterial>;
  v: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  /** How hard the wind takes it (a touch-hole puff is small and goes at once). */
  carried: number;
}

/** A soft round glow, white in the middle to orange at the edge, for the flash. Made once. */
let flashTexture: THREE.Texture | null = null;
function flashMap(): THREE.Texture {
  if (flashTexture) return flashTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = penFor(canvas);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,240,1)");
  grad.addColorStop(0.35, "rgba(255,210,120,0.95)");
  grad.addColorStop(0.7, "rgba(255,120,40,0.45)");
  grad.addColorStop(1, "rgba(255,80,20,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  flashTexture = new PaintedTexture(canvas);
  return flashTexture;
}

export class GunSmoke {
  readonly group = new THREE.Group();
  private puffs: Puff[] = [];
  private readonly flash: THREE.Sprite;
  private readonly light = new THREE.PointLight("#ffb35a", 0, 7, 2);
  private flashLeft = 0;

  constructor() {
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashMap(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.visible = false;
    this.flash.renderOrder = 5;
    this.group.add(this.flash, this.light);
  }

  /**
   * A gun fired at `muzzle`, pointing `out` (a unit vector, level): its flash, and its cloud blown out that way.
   * `touch` is where its touch-hole is, for the little puff from the top of it.
   */
  fire(muzzle: THREE.Vector3, out: THREE.Vector3, touch?: THREE.Vector3) {
    this.flash.position.copy(muzzle).addScaledVector(out, 0.25);
    this.flash.scale.setScalar(1.6);
    this.flash.visible = true;
    this.light.position.copy(this.flash.position);
    this.light.intensity = 14;
    this.flashLeft = FLASH_S;
    const side = new THREE.Vector3(-out.z, 0, out.x);
    for (let i = 0; i < CLOUD; i++) {
      // Most of it thrown well out over the water, the rest rolling back along her side, some lifting.
      const speed = 1.5 + Math.random() * 6;
      const v = out.clone().multiplyScalar(speed).addScaledVector(side, (Math.random() - 0.5) * 3.2).add(new THREE.Vector3(0, 0.1 + Math.random() * 1.3, 0));
      this.puff(muzzle.clone().addScaledVector(out, 0.15), v, 0.16 + Math.random() * 0.2, 1);
    }
    if (touch) for (let i = 0; i < TOUCH; i++) this.puff(touch.clone(), new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.9 + Math.random() * 0.6, (Math.random() - 0.5) * 0.3), 0.12 + Math.random() * 0.06, 1.4);
  }

  /** A wisp of smoke left behind something flying (a cannonball's trail): small, slow, gone soon. */
  trail(at: THREE.Vector3) {
    this.puff(at.clone(), new THREE.Vector3((Math.random() - 0.5) * 0.2, 0.15, (Math.random() - 0.5) * 0.2), 0.05 + Math.random() * 0.03, 0.6, TRAIL_LIFE);
  }

  private puff(at: THREE.Vector3, v: THREE.Vector3, size: number, carried: number, life = LIFE) {
    let p: Puff;
    if (this.puffs.length >= PUFFS) {
      // The oldest gives way.
      p = this.puffs.reduce((a, b) => (a.age / a.life > b.age / b.life ? a : b));
    } else {
      const tone = 0.82 + Math.random() * 0.14;
      p = { mesh: new THREE.Mesh(GEOMETRY, new THREE.MeshLambertMaterial({ color: new THREE.Color(tone, tone, tone * 0.97), transparent: true, depthWrite: false, flatShading: true })), v, age: 0, life: 0, size: 0, carried: 0 };
      this.puffs.push(p);
      this.group.add(p.mesh);
    }
    p.mesh.position.copy(at);
    p.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    p.v.copy(v);
    p.age = 0;
    p.life = life * (0.8 + Math.random() * 0.4);
    p.size = size;
    p.carried = carried;
    p.mesh.visible = true;
  }

  /** Once a frame. `drift` is how the air carries smoke off (world units a second): the wind, and astern as she sails. */
  tick(dt: number, drift: THREE.Vector3) {
    if (this.flashLeft > 0) {
      this.flashLeft -= dt;
      const k = Math.max(0, this.flashLeft / FLASH_S);
      this.flash.material.opacity = k;
      this.flash.scale.setScalar(1.6 + (1 - k) * 0.8);
      this.light.intensity = 14 * k * k;
      if (this.flashLeft <= 0) {
        this.flash.visible = false;
        this.light.intensity = 0;
      }
    }
    for (const p of this.puffs) {
      if (!p.mesh.visible) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const k = p.age / p.life;
      // Thrown out hard, the air soon stops it; then it rises a little and goes where the air takes it.
      p.v.multiplyScalar(Math.exp(-dt * 2.1));
      p.v.y += dt * 0.25;
      p.mesh.position.addScaledVector(p.v, dt).addScaledVector(drift, dt * p.carried * Math.min(1, p.age * 1.5));
      p.mesh.scale.setScalar(p.size * (1 + 2.2 * (1 - (1 - k) * (1 - k))));
      p.mesh.material.opacity = 0.8 * (k < 0.2 ? 1 : 1 - (k - 0.2) / 0.8);
    }
  }

  dispose() {
    for (const p of this.puffs) p.mesh.material.dispose();
    this.flash.material.dispose();
    this.puffs = [];
  }
}
