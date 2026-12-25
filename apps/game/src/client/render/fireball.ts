// A fireball: anything that goes up (a powder keg adrift, and whatever blows up after it). A white-hot flash and a
// light thrown all round, a ball of fire swelling and rolling up, going from yellow to orange to a dull red as it
// burns out, embers and bits thrown out and falling, and a column of black smoke left climbing after it.
//
// One call makes one, at a size (`scale`: 1 is a powder keg's); the caller adds its group to the scene and steps it
// once a frame until `step` says it is done. Its light is one the caller keeps in the scene all along (at nothing
// while there is no fire): a light added and taken away again would have every lit thing's shader built anew. Shapes are shared; each fireball's materials are its own, as each fades
// on its own, and are freed when it is done.

import * as THREE from "three";
import { PaintedTexture, penFor } from "./paintedTexture";

/**
 * How a fireball goes, at scale 1. TUNING VALUES.
 * - `fire`: puffs of flame, how far they swell (world units) and how long they burn (s).
 * - `embers`: bits thrown out, how fast.
 * - `smoke`: puffs of black smoke after, how high they climb in their life, how long they last.
 * - `light`: the flash's light, how bright and how far, and how soon it is gone.
 */
export const FIREBALL = {
  fire: { puffs: 22, swell: 2, burn: 1.3 },
  embers: { count: 22, speed: 5.5 },
  smoke: { puffs: 12, climb: 3.2, life: 3.6 },
  light: { power: 40, reach: 12, gone: 0.7 },
  flash: { size: 5, gone: 0.22 },
};

const PUFF = new THREE.IcosahedronGeometry(1, 1);
const EMBER = new THREE.BoxGeometry(0.06, 0.06, 0.14);
/** Fire from hottest to burnt out. */
const HOT = new THREE.Color("#fff4c2");
const BURNING = new THREE.Color("#ff8a1e");
const EMBERED = new THREE.Color("#8a2a0c");

/** A soft round glow, white to orange to nothing, for the flash. Made once. */
let glowTexture: THREE.Texture | null = null;
function glowMap(): THREE.Texture {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = penFor(canvas);
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,252,235,1)");
  grad.addColorStop(0.3, "rgba(255,200,110,0.9)");
  grad.addColorStop(0.65, "rgba(255,110,30,0.4)");
  grad.addColorStop(1, "rgba(255,60,10,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTexture = new PaintedTexture(canvas);
  return glowTexture;
}

interface Bit {
  mesh: THREE.Mesh;
  v: THREE.Vector3;
  life: number;
  size: number;
}

/** A light kept in the scene for fireballs to throw (see above): orange, at nothing until one goes up. */
export function fireLight(): THREE.PointLight {
  return new THREE.PointLight("#ffa84a", 0, FIREBALL.light.reach, 2);
}

/** A fireball at `at` (world), `scale` times a powder keg's, throwing `light` (a fireLight) round it while it flashes. */
export function fireball(at: THREE.Vector3, scale = 1, light?: THREE.PointLight): { group: THREE.Group; step: (dt: number) => boolean } {
  const group = new THREE.Group();
  group.position.copy(at);
  const mats: THREE.Material[] = [];
  const own = <M extends THREE.Material>(m: M): M => (mats.push(m), m);

  const flash = new THREE.Sprite(own(new THREE.SpriteMaterial({ map: glowMap(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })));
  flash.scale.setScalar(FIREBALL.flash.size * scale);
  flash.position.y = 0.5 * scale;
  flash.renderOrder = 6;
  light?.position.copy(at).add(new THREE.Vector3(0, 0.8 * scale, 0));
  if (light) light.distance = FIREBALL.light.reach * scale;
  group.add(flash);

  // The fire: puffs thrown out from the middle, the inner ones hotter, smaller and drawn over the outer, each a little
  // lighter or darker than the next so the ball has some body to it.
  const fire: (Bit & { heat: number; inner: number })[] = [];
  for (let i = 0; i < FIREBALL.fire.puffs; i++) {
    const inner = i / FIREBALL.fire.puffs;
    const mesh = new THREE.Mesh(PUFF, own(new THREE.MeshBasicMaterial({ color: HOT.clone(), transparent: true, depthWrite: false })));
    const a = Math.random() * Math.PI * 2;
    const out = (1 - inner * 0.6) * (0.4 + Math.random() * 0.6);
    // Out all round, and up more than out: the fire rolls up off the water.
    const v = new THREE.Vector3(Math.cos(a) * out * 2.6, 1.4 + Math.random() * 2.8, Math.sin(a) * out * 2.6).multiplyScalar(scale);
    mesh.position.set(0, 0.25 * scale, 0);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    mesh.renderOrder = 4 + Math.round(inner * 4);
    fire.push({ mesh, v, life: FIREBALL.fire.burn * (0.6 + Math.random() * 0.6) * (1 - inner * 0.3), size: (0.4 + Math.random() * 0.45) * (1 - inner * 0.35) * FIREBALL.fire.swell * scale, heat: 0.85 + Math.random() * 0.3, inner });
    group.add(mesh);
  }

  const emberLook = own(new THREE.MeshBasicMaterial({ color: "#ffb347" }));
  const embers: Bit[] = [];
  for (let i = 0; i < FIREBALL.embers.count; i++) {
    const mesh = new THREE.Mesh(EMBER, emberLook);
    const a = Math.random() * Math.PI * 2;
    const speed = FIREBALL.embers.speed * (0.4 + Math.random() * 0.8) * scale;
    const v = new THREE.Vector3(Math.cos(a) * speed, speed * (0.5 + Math.random() * 0.9), Math.sin(a) * speed);
    mesh.position.y = 0.3 * scale;
    embers.push({ mesh, v, life: 1.2 + Math.random() * 0.8, size: 1 });
    group.add(mesh);
  }

  const smoke: Bit[] = [];
  for (let i = 0; i < FIREBALL.smoke.puffs; i++) {
    const tone = 0.12 + Math.random() * 0.1;
    const mesh = new THREE.Mesh(PUFF, own(new THREE.MeshLambertMaterial({ color: new THREE.Color(tone, tone * 0.95, tone * 0.9), transparent: true, opacity: 0, depthWrite: false, flatShading: true })));
    const a = Math.random() * Math.PI * 2;
    mesh.position.set(Math.cos(a) * 0.4 * scale, 0.6 * scale, Math.sin(a) * 0.4 * scale);
    mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    mesh.visible = false;
    // Each puff a little later than the last, so the column is fed from below as the fire dies.
    const v = new THREE.Vector3((Math.random() - 0.5) * 0.5, (FIREBALL.smoke.climb / FIREBALL.smoke.life) * (0.7 + Math.random() * 0.6), (Math.random() - 0.5) * 0.5).multiplyScalar(scale);
    smoke.push({ mesh, v, life: -(0.15 + i * 0.06), size: (0.45 + Math.random() * 0.35) * scale });
    group.add(mesh);
  }

  let age = 0;
  const step = (dt: number): boolean => {
    age += dt;
    const f = Math.max(0, 1 - age / FIREBALL.flash.gone);
    flash.visible = f > 0;
    (flash.material as THREE.SpriteMaterial).opacity = f;
    flash.scale.setScalar(FIREBALL.flash.size * scale * (1 + (1 - f) * 0.6));
    const l = Math.max(0, 1 - age / FIREBALL.light.gone);
    if (light && age < FIREBALL.light.gone + dt) light.intensity = FIREBALL.light.power * scale * l * l;
    for (const b of fire) {
      const k = Math.min(1, age / b.life);
      b.v.multiplyScalar(Math.exp(-dt * 3));
      b.mesh.position.addScaledVector(b.v, dt);
      // Swells fast, then holds as it burns out.
      b.mesh.scale.setScalar(b.size * (0.3 + 0.9 * (1 - (1 - k) * (1 - k) * (1 - k))));
      const m = b.mesh.material as THREE.MeshBasicMaterial;
      // (The heart of it stays white-hot longer than its edges.)
      const c = k * (1 - b.inner * 0.55);
      if (c < 0.35) m.color.copy(HOT).lerp(BURNING, c / 0.35);
      else m.color.copy(BURNING).lerp(EMBERED, (c - 0.35) / 0.65);
      m.color.multiplyScalar(b.heat);
      m.opacity = k < 0.6 ? 1 : Math.max(0, 1 - (k - 0.6) / 0.4);
      b.mesh.visible = k < 1;
    }
    for (const b of embers) {
      b.v.y -= 9 * dt;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.lookAt(b.mesh.position.x + b.v.x, b.mesh.position.y + b.v.y, b.mesh.position.z + b.v.z);
      b.mesh.visible = age < b.life && b.mesh.position.y > -0.1;
    }
    for (const b of smoke) {
      b.life += dt;
      if (b.life <= 0) continue;
      const k = Math.min(1, b.life / FIREBALL.smoke.life);
      b.mesh.visible = k < 1;
      b.mesh.position.addScaledVector(b.v, dt);
      b.mesh.scale.setScalar(b.size * (1 + 2 * k));
      (b.mesh.material as THREE.MeshLambertMaterial).opacity = 0.75 * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
    }
    const done = age > FIREBALL.smoke.life + FIREBALL.smoke.puffs * 0.06 + 0.3;
    if (done) for (const m of mats) m.dispose();
    return !done;
  };
  return { group, step };
}
