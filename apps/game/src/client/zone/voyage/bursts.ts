// Short-lived bursts on the water and off her side: a splash, splinters, spray, a cannonball's plunge.

import * as THREE from "three";
import { DARK_WOOD, SEA_TOP, STONE, WOOD } from "./measures";

/** Something thrown up for a moment: stepped each frame until it says it is spent (false). */
export interface Burst {
  group: THREE.Group;
  step(dt: number): boolean;
}
/** A cannonball's plunge into the sea: drops in its spout, drops in its splash, and how fast the spout goes up. */
const PLUNGE = { spout: 26, out: 18, up: 7.5 };
/** Each drop's shape, made once. */
const SPRAY_DROP = new THREE.IcosahedronGeometry(0.045, 0);
/** Spray lit as the sea is (not glowing of itself): grey-white in the dark. */
const SPRAY_LIT = new THREE.MeshLambertMaterial({ color: "#dfe9ee", transparent: true, opacity: 0.85 });
const SPRAY = new THREE.MeshBasicMaterial({ color: "#f2fbff" });

/** A splash where something met her hull: a ring of foam spreading and fading, and spray (chips of rock, for a rock). */
export function splash(at: THREE.Vector3, rock: boolean): Burst {
  const group = new THREE.Group();
  group.position.copy(at);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.6, 0.85, 24), new THREE.MeshBasicMaterial({ color: "#f2fbff", transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  group.add(ring);
  const bits: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  for (let i = 0; i < (rock ? 7 : 10); i++) {
    const mesh = new THREE.Mesh(rock ? new THREE.TetrahedronGeometry(0.12 + Math.random() * 0.08) : new THREE.SphereGeometry(0.07, 4, 3), rock ? STONE : SPRAY);
    const a = Math.random() * Math.PI * 2;
    bits.push({ mesh, v: new THREE.Vector3(Math.cos(a) * (1 + Math.random()), 2.4 + Math.random() * 1.6, Math.sin(a) * (1 + Math.random())) });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    const k = Math.min(1, age / 0.9);
    ring.scale.setScalar(1 + k * 2.2);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.85 * (1 - k);
    for (const b of bits) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.visible = b.mesh.position.y > -0.1;
    }
    return age < 1.1;
  };
  return { group, step };
}

/**
 * Planks and splinters knocked off her side where something struck it: `at` is the spot on her hull, `out` the way
 * out from it (a unit vector across the water). They fly out and up, tumbling, and fall into the sea.
 */
export function splinters(at: THREE.Vector3, out: THREE.Vector3): Burst {
  const group = new THREE.Group();
  group.position.copy(at);
  const bits: { mesh: THREE.Mesh; v: THREE.Vector3; spin: THREE.Vector3 }[] = [];
  for (let i = 0; i < 16; i++) {
    const long = i < 4 ? 0.35 + Math.random() * 0.25 : 0.08 + Math.random() * 0.16;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.04 + Math.random() * 0.04, 0.025, long), i % 3 === 0 ? DARK_WOOD : WOOD);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    // Mostly outward, spread along her side, and up.
    const along = (Math.random() - 0.5) * 3;
    const speed = 1.6 + Math.random() * 2.6;
    const v = new THREE.Vector3(out.x * speed - out.z * along, 2 + Math.random() * 2.8, out.z * speed + out.x * along);
    bits.push({ mesh, v, spin: new THREE.Vector3(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7) });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    for (const b of bits) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.rotation.x += b.spin.x * dt;
      b.mesh.rotation.y += b.spin.y * dt;
      b.mesh.rotation.z += b.spin.z * dt;
      // Into the sea (the group stands at the hull, over the water).
      b.mesh.visible = group.position.y + b.mesh.position.y > SEA_TOP - 0.05;
    }
    return age < 1.6;
  };
  return { group, step };
}

/**
 * Spray off a ship's side where a sea strikes it: drops and a sheet of white water thrown up her side and out,
 * some of it over the rail, falling back. `strength` 0 to 1: how heavy the sea (a calm throws almost none).
 */
export function hullSpray(at: THREE.Vector3, out: THREE.Vector3, strength: number): Burst {
  const group = new THREE.Group();
  group.position.copy(at);
  const bits: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  const count = Math.round(6 + 18 * strength);
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(SPRAY_DROP, SPRAY_LIT);
    mesh.scale.setScalar(0.6 + Math.random() * (0.5 + 0.5 * strength));
    // Up her side, mostly; some thrown out over the water, some inboard over the rail; spread along her.
    const up = (2.2 + Math.random() * 2.8) * (0.6 + strength);
    const v = out.clone().multiplyScalar((Math.random() * 1.6 - 0.35) * (0.7 + strength)).add(new THREE.Vector3(0, up, (Math.random() - 0.5) * 2.2));
    mesh.position.set(0, Math.random() * 0.3, (Math.random() - 0.5) * 0.8);
    bits.push({ mesh, v });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    for (const b of bits) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.visible = group.position.y + b.mesh.position.y > SEA_TOP - 0.3;
      b.mesh.scale.multiplyScalar(1 + dt * 0.3);
    }
    return age < 1.4;
  };
  return { group, step };
}

/**
 * A cannonball going into the sea: a tall spout of white water thrown straight up and falling back, a wide ring of
 * spray thrown out from it, and a ring of foam spreading on the water.
 */
export function plunge(at: THREE.Vector3): Burst {
  const group = new THREE.Group();
  group.position.copy(at);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 0.7, 28), new THREE.MeshBasicMaterial({ color: "#eef6f8", transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  group.add(ring);
  const drops: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = [];
  // The spout: tight, fast and straight up.
  for (let i = 0; i < PLUNGE.spout; i++) {
    const mesh = new THREE.Mesh(SPRAY_DROP, SPRAY_LIT);
    mesh.scale.setScalar(1.4 + Math.random() * 1.6);
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 0.35;
    drops.push({ mesh, v: new THREE.Vector3(Math.cos(a) * r, PLUNGE.up * (0.55 + Math.random() * 0.45), Math.sin(a) * r) });
    group.add(mesh);
  }
  // The splash: out all round, low.
  for (let i = 0; i < PLUNGE.out; i++) {
    const mesh = new THREE.Mesh(SPRAY_DROP, SPRAY_LIT);
    mesh.scale.setScalar(1 + Math.random() * 1.2);
    const a = (i / PLUNGE.out) * Math.PI * 2 + Math.random() * 0.3;
    const speed = 2.2 + Math.random() * 2;
    drops.push({ mesh, v: new THREE.Vector3(Math.cos(a) * speed, 1.6 + Math.random() * 2, Math.sin(a) * speed) });
    group.add(mesh);
  }
  let age = 0;
  const step = (dt: number) => {
    age += dt;
    const k = Math.min(1, age / 1.6);
    ring.scale.setScalar(1 + k * 3.2);
    (ring.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    for (const d of drops) {
      d.v.y -= 9 * dt;
      d.mesh.position.addScaledVector(d.v, dt);
      d.mesh.visible = d.mesh.position.y > -0.15;
    }
    return age < 2;
  };
  return { group, step };
}
