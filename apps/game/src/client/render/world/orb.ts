// What stands on the map for someone who is down with no body to show (a hero gone into deep water, lava or the void):
// a small glowing orb over the hex they still count as on, and the flash they come back in when they are got up.

import * as THREE from "three";
import { PaintedTexture, penFor } from "../paintedTexture";

/** How big it is across, how far over the ground it hangs, how far it bobs, and how fast (radians a second). */
const ORB = { size: 0.2, lift: 0.5, bob: 0.06, speed: 2.2, color: "#a8e6ff" };
/** The flash as the body comes back: how long, in seconds, and how far across it swells. */
const FLASH = { s: 0.45, size: 2.2 };

/** A soft round light, brightest in the middle: shared by every glow, never disposed of. */
let glowMap: PaintedTexture | null = null;
function glowTex(): PaintedTexture {
  if (glowMap) return glowMap;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = penFor(canvas);
  const light = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.2, 0.7], [0.5, 0.2], [1, 0]]) light.addColorStop(at, `rgba(255,255,255,${a})`);
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, 64, 64);
  return (glowMap = new PaintedTexture(canvas));
}

/** (`own`: laid over the ground in its own colour, not added to the ground's, which over grass would come out green.) */
const glow = (color: string, opacity: number, own = false) =>
  new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, opacity, transparent: true, depthWrite: false, blending: own ? THREE.NormalBlending : THREE.AdditiveBlending }));

export interface Orb {
  readonly root: THREE.Group;
  /** Each frame: over the ground at `at`, `time` on the render clock. */
  step(at: THREE.Vector3, time: number): void;
  dispose(): void;
}

export function makeOrb(): Orb {
  const root = new THREE.Group();
  // Solid at its heart, so it shows on pale sand, where light added to light would not.
  const core = new THREE.Mesh(new THREE.SphereGeometry(ORB.size / 2, 16, 12), new THREE.MeshBasicMaterial({ color: "#f2fcff" }));
  const halo = glow(ORB.color, 0.95, true);
  root.add(core, halo);
  return {
    root,
    step(at, time) {
      const beat = Math.sin(time * ORB.speed);
      root.position.set(at.x, at.y + ORB.lift + ORB.bob * beat, at.z);
      halo.scale.setScalar(ORB.size * (4.4 + 0.6 * beat));
    },
    dispose() {
      root.removeFromParent();
      core.geometry.dispose();
      core.material.dispose();
      halo.material.dispose();
    },
  };
}

/** The flash at `at` as a body comes back, put into `group`. Step it every frame with the seconds gone by: false once it is over. */
export function bodyBack(group: THREE.Group, at: THREE.Vector3): (dt: number) => boolean {
  const lights = [glow(ORB.color, 1), glow("#ffffff", 1)];
  for (const s of lights) {
    s.position.copy(at).y += ORB.lift;
    group.add(s);
  }
  let age = 0;
  return (dt) => {
    age += dt;
    const k = Math.min(1, age / FLASH.s);
    const swell = 1 - (1 - k) ** 3;
    lights.forEach((s, i) => {
      s.scale.setScalar(FLASH.size * (i ? 0.5 : 1) * (0.25 + 0.75 * swell));
      s.material.opacity = (1 - k) ** 1.5;
    });
    if (k < 1) return true;
    for (const s of lights) {
      s.removeFromParent();
      s.material.dispose();
    }
    return false;
  };
}
