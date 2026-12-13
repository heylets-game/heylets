// A burning rock falling out of the sky on a slant, trailing fire and smoke: reusable by any move that rains rocks
// (a meteor shower, a comet, a rockfall). The move says where it comes from, where it lands and how long it takes;
// the piece draws the rock, its glow and its trail, and calls `onLand` as it arrives. It is a mesh and a particle
// trail, nothing heavier: a move may drop dozens.

import * as THREE from "three";
import { particleTexture } from "./particleTextures";
import type { ParticleFx } from "./particles";

/** What a falling meteor needs from the move that drops it (a `MoveCtx` has all of these). */
export interface MeteorHost {
  particles: ParticleFx;
  add<T extends THREE.Object3D>(obj: T): T;
  remove(obj: THREE.Object3D): void;
  every(fn: (dt: number, age: number) => boolean | void): void;
}

export interface MeteorOptions {
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Seconds in the air. */
  time: number;
  /** Width of the rock in world units. Default 0.35. */
  size?: number;
  /** Fire colours of the glow and trail, hot to cool. Default orange to red. */
  fire?: readonly [string, string];
  /** Called the moment it reaches `to`. */
  onLand?: () => void;
}

// Shared by every meteor: nothing here changes per rock, so none of it is disposed.
const ROCK = new THREE.IcosahedronGeometry(0.5, 0);
const ROCK_MAT = new THREE.MeshBasicMaterial({ color: "#ffb060" });
const CORE_MAT = new THREE.MeshBasicMaterial({ color: "#fff2c8", transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
let glowMat: THREE.SpriteMaterial | null = null;

/** Drop one meteor. It starts at once; the caller times it with `after`. */
export function fallMeteor(host: MeteorHost, o: MeteorOptions) {
  const size = o.size ?? 0.35;
  const [hot, cool] = o.fire ?? (["#ffd27a", "#ff4a14"] as const);
  glowMat ??= new THREE.SpriteMaterial({ map: particleTexture("glow"), color: "#ff8a2a", transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const group = host.add(new THREE.Group());
  const rock = new THREE.Mesh(ROCK, ROCK_MAT);
  rock.scale.set(size, size * 0.85, size * 1.1);
  const core = new THREE.Mesh(ROCK, CORE_MAT);
  core.scale.setScalar(size * 0.7);
  const glow = new THREE.Sprite(glowMat);
  glow.scale.setScalar(size * 4.5);
  group.add(rock, core, glow);
  group.position.copy(o.from);

  const at = o.from.clone();
  const trail = host.particles.emit({
    shape: { kind: "point", at: o.from.clone() },
    texture: "ember",
    rate: 55,
    lifetime: [0.25, 0.5],
    speed: [0, 0.6],
    spread: Math.PI,
    size: [size * 1.1, size * 0.15],
    color: [hot, cool, "#3a1208"],
    follow: () => at,
  });
  const smoke = host.particles.emit({
    shape: { kind: "point", at: o.from.clone() },
    texture: "smoke",
    blend: "normal",
    rate: 22,
    lifetime: [0.5, 0.9],
    turbulence: 0.4,
    rise: 0.3,
    size: [size * 0.9, size * 2.2],
    color: ["#4a2a18", "#1c1512"],
    opacity: [0, 0.5, 0],
    follow: () => at,
  });

  let done = false;
  host.every((_dt, age) => {
    if (done) return false;
    const k = Math.min(1, age / o.time);
    // It falls faster as it comes: a little ease-in.
    at.lerpVectors(o.from, o.to, k * k * 0.35 + k * 0.65);
    group.position.copy(at);
    rock.rotation.set(age * 7, age * 5, 0);
    glow.material.rotation = 0;
    if (k < 1) return true;
    done = true;
    trail.stop();
    smoke.stop();
    host.remove(group);
    o.onLand?.();
    return false;
  });
}
