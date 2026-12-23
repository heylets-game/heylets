// A particle system for the fight's effects: many small things (sparks, flakes, drops, smoke, embers, leaves) drawn
// cheaply as instanced quads, each batch one draw call, and driven by data. An effect makes an emitter from a plain
// description (where particles are born, how fast and which way, what pulls on them, how they grow and fade) and
// lets it go; the system does the rest: it is ticked by the renderer's own frame loop, as SpellFx is, and every
// batch has a fixed budget, so a hundred emitters can never cost more than that.
//
//   const particles = new ParticleFx(renderer);
//   const e = particles.emit({ shape: { kind: "disc", at, radius: 1.5 }, texture: "ember", burst: 24, speed: [1, 3],
//     gravity: -4, lifetime: [0.5, 1], size: [0.18, 0.04], color: ["#fff1c9", "#ff8a3a", "#5a2a1a"] });
//
// Light (additive) particles add to what is behind them, so the finishing pass blooms them when Fancy graphics is on,
// as it does SpellFx's glows. Normal ones (smoke, leaves, chips) lie over it. It knows nothing of the rules.

import * as THREE from "three";
import type { WorldRenderer } from "../WorldRenderer";
import { onFootprint, type WorldAnchors } from "./anchors";
import { particleTexture, type ParticleTextureName } from "./particleTextures";

export type { ParticleTextureName } from "./particleTextures";

/** A low and a high, or one number for both. */
export type Range = readonly [low: number, high: number] | number;
/** A value over a particle's life: one number throughout, or several spread evenly from birth to death. */
export type Ramp<T> = T | readonly T[];

/** The radius of a hex, corner to corner, in world units (a hex's middle is `hexToWorld`; its width is √3 of this). */
export const HEX_RADIUS = 1;

/** Where particles are born. Points are in the world; a shape is fixed where it was made (see `follow` to carry it). */
export type ParticleShape =
  /** All from one point. */
  | { kind: "point"; at: THREE.Vector3 }
  /** Within a ball (or, with `shell`, on its surface). */
  | { kind: "sphere"; at: THREE.Vector3; radius: number; shell?: boolean }
  /** Over a flat disc on the ground (a hole in the middle with `inner`). */
  | { kind: "disc"; at: THREE.Vector3; radius: number; inner?: number }
  /** Round the edge of a flat ring on the ground, `width` thick. */
  | { kind: "ring"; at: THREE.Vector3; radius: number; width?: number }
  /** Along a line segment. */
  | { kind: "line"; from: THREE.Vector3; to: THREE.Vector3 }
  /**
   * Over every one of a list of hexes, evenly: each hex gets the same number of particles (`burst` and `rate` are
   * counted for each hex), spread over the hex's whole face. `centres` are the hexes' middles on the ground, as
   * `ctx.area` gives them; `size` is how much of a hex's face is used (1: all of it).
   */
  | { kind: "hexes"; centres: readonly THREE.Vector3[]; size?: number; height?: Range }
  /** Round a figure's body from its feet to its head, on a cylinder (or within it). */
  | { kind: "body"; feet: THREE.Vector3; height?: number; radius?: number; shell?: boolean }
  /**
   * Over a creature's body spots (anchors.ts: along a snake, over a beast's back and flanks, a flier's wings), each
   * particle at one spot and a little round it (`spread` of the body's radius, default 0.5). It is read from the
   * creature's anchors as it is now, so it rides the figure by itself (a `follow` is ignored): give `anchors` from
   * `ctx.anchors`. It ends when the anchors do (the creature is gone).
   */
  | { kind: "spots"; anchors: () => WorldAnchors | null; spread?: number }
  /** Over a creature's footprint on the ground (an ellipse, long for a snake, wide for a mass), `scale` of its reach, a hole in the middle with `inner` (0 to 1). Rides the figure like `spots`. */
  | { kind: "footprint"; anchors: () => WorldAnchors | null; scale?: number; inner?: number }
  /** Within a ball (or on its surface) round a point read live each time (a creature's head or core off `ctx.anchors`): rides it by itself, a `follow` is ignored. Ends when `at` gives null. */
  | { kind: "around"; at: () => THREE.Vector3 | null; radius?: number; shell?: boolean };

/** What an emitter makes: where, how, and how it lives. Every field but `shape` is optional. */
export interface EmitterOptions {
  shape: ParticleShape;
  /** What each particle looks like. Default a soft glow. */
  texture?: ParticleTextureName | THREE.Texture;
  /** "add": light, added to what is behind. "normal": over it, as smoke or a leaf is. Default "add". */
  blend?: "add" | "normal";
  /** Lie flat on the ground rather than face the camera (ripples, scorch, dust rings). */
  flat?: boolean;
  /** How many to let off at once (for a `hexes` shape, each hex). */
  burst?: number;
  /** How many a second to keep letting off (for a `hexes` shape, each hex), until `duration` runs out or `stop()`. */
  rate?: number;
  /** Seconds the rate runs for, from the start. Without it a rate runs till stopped. */
  duration?: number;
  /** Seconds to wait before anything is let off. */
  delay?: number;
  /** Seconds each particle lives. Default 0.8. */
  lifetime?: Range;
  /** How fast it leaves, in world units a second. Default 0. */
  speed?: Range;
  /** Which way it leaves (unit or not). Default straight up. */
  direction?: THREE.Vector3;
  /** How far off `direction` it may go, in radians: a cone's half-angle. Math.PI is every way. Default 0. */
  spread?: number;
  /** Pushed straight out of the shape's middle (horizontally) by this much more; below 0, drawn in. For rings and discs. */
  outward?: Range;
  /** Pulled down by this much a second, every second (negative to float up). Default 0. */
  gravity?: number;
  /** Slowed by this share a second (1: loses most of its speed in a second). Default 0. */
  drag?: number;
  /** A steady push up (or, below 0, down), on top of gravity: smoke and sparks rise. Default 0. */
  rise?: number;
  /** A smooth wandering push in every direction, this strong. Default 0. */
  turbulence?: number;
  /** Carried round `about` (the shape's middle unless given) about `axis` (up unless given) at `speed` radians a second, and drawn in by `pull` units a second. */
  swirl?: { speed: number; about?: THREE.Vector3; axis?: THREE.Vector3; pull?: number };
  /** How big, across, in world units, over its life. Default 0.2. */
  size?: Ramp<number>;
  /** Each particle's size is scaled by a random amount between 1 − this and 1 + this. Default 0.3. */
  sizeJitter?: number;
  /** Its colour over its life (any CSS colour): a few colours blend from one to the next. Default white. */
  color?: Ramp<string>;
  /** Its opacity over its life. Default: full, then fading out at the end. */
  opacity?: Ramp<number>;
  /** How fast it turns, in radians a second. Default 0. */
  spin?: Range;
  /** The way it is turned when born, in radians (0 is upright; a streak points up the screen). Default random when it spins, else 0. */
  angle?: Range;
  /**
   * Carries the whole emitter after something that moves: called each frame for where it is now (null if it is
   * gone: the emitter stops). Particles are born where the shape would have them, shifted by how far this has moved.
   */
  follow?: () => THREE.Vector3 | null;
  /** Called once when the emitter has finished and its last particle has died. */
  onDone?: () => void;
}

/** What an emitter lets you do once it is made. */
export interface Emitter {
  /** Stop making any more; what is alive finishes its life. */
  stop(): void;
  /** Stop and take every particle it made away at once. */
  dispose(): void;
  /** Let off `count` more now (for a `hexes` shape, in each hex). */
  burst(count: number): void;
  /** Change how many a second it lets off (for a `hexes` shape, in each hex). */
  setRate(rate: number): void;
  /** Whether it has stopped making particles (by `stop()`, or because its duration or its follow ran out). */
  readonly stopped: boolean;
}

/** The most one batch (one blend, texture and orientation) can hold at once: the past it, new ones are not born. */
const BUDGET = 900;

const lo = (r: Range) => (typeof r === "number" ? r : r[0]);
const hi = (r: Range) => (typeof r === "number" ? r : r[1]);
const between = (r: Range) => lo(r) + Math.random() * (hi(r) - lo(r));
const asList = <T>(r: Ramp<T>): readonly T[] => (Array.isArray(r) ? (r as readonly T[]) : [r as T]);

/** A value `t` (0 to 1) of the way along evenly spread values. */
function along(values: readonly number[], t: number): number {
  if (values.length === 1) return values[0];
  const x = Math.min(1, Math.max(0, t)) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(x));
  return values[i] + (values[i + 1] - values[i]) * (x - i);
}

const FADE_OUT = [1, 1, 0] as const;
const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
const tint = new THREE.Color();

interface Particle {
  e: LiveEmitter;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  scale: number;
  angle: number;
  spin: number;
  seed: number;
}

/** An emitter with the sampled form of its options, so each particle born costs nothing to set up. */
class LiveEmitter implements Emitter {
  stopped = false;
  private waited = 0;
  private ran = 0;
  private owed = 0;
  private extra = 0;
  private rate: number;
  private origin: THREE.Vector3 | null = null;
  readonly sizes: readonly number[];
  readonly colors: readonly THREE.Color[];
  readonly opacities: readonly number[];
  readonly dir: THREE.Vector3;
  readonly mid: THREE.Vector3;
  alive = 0;
  private told = false;
  /** Its shape is read off a creature's anchors each time (spots, footprint): it follows by itself. */
  private live = false;

  readonly o: EmitterOptions;

  constructor(options: EmitterOptions, readonly batch: Batch) {
    // A followed shape is copied as it is now, so it stays where it was made and `follow` alone carries it. Moves
    // often give the one moving point as both the shape's `at` and the `follow`; read live as well, it would be
    // counted twice and the particles would be born past it, by as far again as it had come.
    const o = options.follow ? { ...options, shape: fixedShape(options.shape) } : options;
    this.o = o;
    this.rate = o.rate ?? 0;
    this.sizes = asList(o.size ?? 0.2);
    this.colors = asList(o.color ?? "#ffffff").map((c) => new THREE.Color(c));
    this.opacities = asList(o.opacity ?? (FADE_OUT as readonly number[]));
    this.dir = (o.direction ?? UP).clone().normalize();
    this.mid = centreOf(o.shape);
    this.origin = o.follow?.()?.clone() ?? null;
    this.live = o.shape.kind === "spots" || o.shape.kind === "footprint" || o.shape.kind === "around";
    if (this.live) this.origin = null;
    this.extra = o.burst ?? 0;
    if (o.follow && !this.origin && !this.live) this.stopped = true;
  }

  stop() {
    this.stopped = true;
  }

  dispose() {
    this.stopped = true;
    this.batch.clear(this);
  }

  burst(count: number) {
    this.extra += count;
  }

  setRate(rate: number) {
    this.rate = rate;
  }

  get done() {
    return this.stopped && this.alive === 0 && !this.told;
  }

  finished() {
    this.told = true;
    this.o.onDone?.();
  }

  /** How far the thing this follows has moved since the emitter began, or nothing. */
  private moved(): THREE.Vector3 | null {
    if (!this.o.follow || !this.origin) return null;
    const now = this.o.follow();
    if (!now) {
      this.stopped = true;
      return null;
    }
    return tmp.copy(now).sub(this.origin);
  }

  /** Let off whatever is due after `dt` seconds. */
  step(dt: number) {
    if (this.stopped) return;
    this.waited += dt;
    if (this.waited < (this.o.delay ?? 0)) return;
    const shift = this.live ? null : this.moved()?.clone() ?? null;
    if (this.stopped) return;
    if (this.live) {
      const sh = this.o.shape;
      const at = sh.kind === "around" ? sh.at() : (sh as { anchors: () => WorldAnchors | null }).anchors()?.ground;
      if (!at) {
        this.stopped = true;
        return;
      }
      this.mid.copy(at);
    }
    const per = this.o.shape.kind === "hexes" ? this.o.shape.centres.length : 1;
    let n = this.extra * per;
    this.extra = 0;
    const running = this.o.duration === undefined || this.ran < this.o.duration;
    if (this.rate > 0 && running) this.owed += this.rate * dt * per;
    this.ran += dt;
    n += Math.floor(this.owed);
    this.owed -= Math.floor(this.owed);
    // A burst alone has nothing more to do once it has gone off; a rate goes on till its duration runs out or it is stopped.
    if (this.rate <= 0 || (this.o.duration !== undefined && this.ran >= this.o.duration)) this.stopped = true;
    for (let i = 0; i < n; i++) this.spawn(i, shift);
  }

  /** Born: where, which way, how fast. `i` counts up, so a `hexes` shape gives every hex its turn. */
  private spawn(i: number, shift: THREE.Vector3 | null) {
    const o = this.o;
    const at = sample(o.shape, i);
    if (shift) at.add(shift);
    const life = between(o.lifetime ?? 0.8);
    const speed = between(o.speed ?? 0);
    const v = coneOf(this.dir, o.spread ?? 0).multiplyScalar(speed);
    if (o.outward !== undefined) {
      const out = tmp.copy(at).sub(shift ? this.mid.clone().add(shift) : this.mid).setY(0);
      if (out.lengthSq() > 1e-6) v.addScaledVector(out.normalize(), between(o.outward));
    }
    const p: Particle = {
      e: this,
      x: at.x,
      y: at.y,
      z: at.z,
      vx: v.x,
      vy: v.y,
      vz: v.z,
      age: 0,
      life,
      scale: 1 + (Math.random() * 2 - 1) * (o.sizeJitter ?? 0.3),
      angle: o.angle !== undefined ? between(o.angle) : o.spin === undefined ? 0 : Math.random() * Math.PI * 2,
      spin: between(o.spin ?? 0),
      seed: Math.random() * 100,
    };
    this.batch.add(p);
  }
}

/** A copy of a shape, its points taken as they are now (a shape read off anchors is left live: it rides by itself). */
function fixedShape(s: ParticleShape): ParticleShape {
  switch (s.kind) {
    case "point":
    case "sphere":
    case "disc":
    case "ring":
      return { ...s, at: s.at.clone() };
    case "line":
      return { ...s, from: s.from.clone(), to: s.to.clone() };
    case "hexes":
      return { ...s, centres: s.centres.map((c) => c.clone()) };
    case "body":
      return { ...s, feet: s.feet.clone() };
    default:
      return s;
  }
}

/** The middle of a shape, for pushing particles out from it and swirling them about it. */
function centreOf(s: ParticleShape): THREE.Vector3 {
  if (s.kind === "line") return s.from.clone().lerp(s.to, 0.5);
  if (s.kind === "hexes") return s.centres.reduce((a, c) => a.add(c), new THREE.Vector3()).divideScalar(Math.max(1, s.centres.length));
  if (s.kind === "body") return s.feet.clone();
  if (s.kind === "spots" || s.kind === "footprint") return s.anchors()?.ground.clone() ?? new THREE.Vector3();
  if (s.kind === "around") return s.at()?.clone() ?? new THREE.Vector3();
  return s.at.clone();
}

/** One point of a shape. `i` picks the hex for a `hexes` shape, one after another. */
function sample(s: ParticleShape, i: number): THREE.Vector3 {
  switch (s.kind) {
    case "point":
      return s.at.clone();
    case "sphere": {
      const d = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      while (d.lengthSq() > 1 || d.lengthSq() < 1e-4) d.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      return d.normalize().multiplyScalar(s.shell ? s.radius : s.radius * Math.cbrt(Math.random())).add(s.at);
    }
    case "disc": {
      const inner = s.inner ?? 0;
      const r = Math.sqrt(inner * inner + Math.random() * (s.radius * s.radius - inner * inner));
      const a = Math.random() * Math.PI * 2;
      return new THREE.Vector3(s.at.x + Math.cos(a) * r, s.at.y, s.at.z + Math.sin(a) * r);
    }
    case "ring": {
      const r = s.radius + (Math.random() - 0.5) * (s.width ?? 0.2);
      const a = Math.random() * Math.PI * 2;
      return new THREE.Vector3(s.at.x + Math.cos(a) * r, s.at.y, s.at.z + Math.sin(a) * r);
    }
    case "line":
      return s.from.clone().lerp(s.to, Math.random());
    case "hexes": {
      const c = s.centres[i % Math.max(1, s.centres.length)] ?? new THREE.Vector3();
      const k = (s.size ?? 0.92) * HEX_RADIUS;
      // A point on a pointy-topped hexagon's face, by trying until one lands inside it.
      let x = 0;
      let z = 0;
      for (let tries = 0; tries < 12; tries++) {
        x = (Math.random() * 2 - 1) * k * 0.866;
        z = (Math.random() * 2 - 1) * k;
        if (Math.abs(z) + Math.abs(x) / Math.sqrt(3) <= k) break;
      }
      return new THREE.Vector3(c.x + x, c.y + (s.height ? between(s.height) : 0), c.z + z);
    }
    case "spots": {
      const a = s.anchors();
      if (!a) return new THREE.Vector3(0, -1000, 0);
      const spot = a.spots.length ? a.spots[Math.floor(Math.random() * a.spots.length)] : a.core;
      const r = a.bodyRadius * (s.spread ?? 0.5);
      const d = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      return d.multiplyScalar(r).add(spot);
    }
    case "around": {
      const c = s.at();
      if (!c) return new THREE.Vector3(0, -1000, 0);
      const d = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      while (d.lengthSq() > 1 || d.lengthSq() < 1e-4) d.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1);
      const r = s.radius ?? 0.3;
      return d.normalize().multiplyScalar(s.shell ? r : r * Math.cbrt(Math.random())).add(c);
    }
    case "footprint": {
      const a = s.anchors();
      if (!a) return new THREE.Vector3(0, -1000, 0);
      return onFootprint(a, new THREE.Vector3(), s.scale, s.inner);
    }
    case "body": {
      const a = Math.random() * Math.PI * 2;
      const r = (s.radius ?? 0.35) * (s.shell ? 1 : Math.sqrt(Math.random()));
      return new THREE.Vector3(s.feet.x + Math.cos(a) * r, s.feet.y + Math.random() * (s.height ?? 1.4), s.feet.z + Math.sin(a) * r);
    }
  }
}

/** A direction within `spread` radians of `dir`. */
function coneOf(dir: THREE.Vector3, spread: number): THREE.Vector3 {
  if (spread <= 0) return dir.clone();
  // Uniform over the cap of the sphere: any angle up to `spread`, round the axis.
  const cos = 1 - Math.random() * (1 - Math.cos(Math.min(spread, Math.PI)));
  const sin = Math.sqrt(1 - cos * cos);
  const a = Math.random() * Math.PI * 2;
  const v = new THREE.Vector3(Math.cos(a) * sin, cos, Math.sin(a) * sin);
  return v.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir));
}

const VERTEX = `
  attribute vec3 iPos;
  attribute vec4 iColor;
  attribute vec2 iShape;
  uniform vec3 uRight;
  uniform vec3 uUp;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    float c = cos(iShape.y);
    float s = sin(iShape.y);
    vec2 p = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * iShape.x;
    vec3 world = iPos + uRight * p.x + uUp * p.y;
    vUv = uv;
    vColor = iColor;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const FRAGMENT = `
  uniform sampler2D uMap;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 t = texture2D(uMap, vUv);
    float a = t.a * vColor.a;
    if (a < 0.003) discard;
    gl_FragColor = vec4(t.rgb * vColor.rgb, a);
    #include <colorspace_fragment>
  }
`;

/** Every particle of one blend, texture and orientation: one draw call, up to BUDGET at a time. */
class Batch {
  readonly mesh: THREE.Mesh;
  private list: Particle[] = [];
  private pos = new Float32Array(BUDGET * 3);
  private col = new Float32Array(BUDGET * 4);
  private shape = new Float32Array(BUDGET * 2);
  private geo = new THREE.InstancedBufferGeometry();
  private attrs: THREE.InstancedBufferAttribute[];
  private mat: THREE.ShaderMaterial;

  constructor(texture: THREE.Texture, private additive: boolean, private flat: boolean) {
    const quad = new THREE.PlaneGeometry(1, 1);
    this.geo.index = quad.index;
    this.geo.setAttribute("position", quad.getAttribute("position"));
    this.geo.setAttribute("uv", quad.getAttribute("uv"));
    this.attrs = [new THREE.InstancedBufferAttribute(this.pos, 3), new THREE.InstancedBufferAttribute(this.col, 4), new THREE.InstancedBufferAttribute(this.shape, 2)];
    for (const a of this.attrs) a.setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute("iPos", this.attrs[0]);
    this.geo.setAttribute("iColor", this.attrs[1]);
    this.geo.setAttribute("iShape", this.attrs[2]);
    this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uMap: { value: texture }, uRight: { value: new THREE.Vector3(1, 0, 0) }, uUp: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 7 : 6;
    this.mesh.visible = false;
  }

  get count() {
    return this.list.length;
  }

  add(p: Particle) {
    if (this.list.length >= BUDGET) return;
    this.list.push(p);
    p.e.alive++;
  }

  /** Take every particle of one emitter away. */
  clear(e: LiveEmitter) {
    this.list = this.list.filter((p) => p.e !== e);
    e.alive = 0;
  }

  /** Move everything on by `dt`, drop what has died, and write what is left for the card to draw. */
  step(dt: number, right: THREE.Vector3, up: THREE.Vector3) {
    const keep: Particle[] = [];
    for (const p of this.list) {
      p.age += dt;
      if (p.age >= p.life) {
        p.e.alive--;
        continue;
      }
      const o = p.e.o;
      // Forces: gravity, a steady rise, a wandering turbulence, then drag on all of it.
      let ax = 0;
      let ay = -(o.gravity ?? 0) + (o.rise ?? 0);
      let az = 0;
      if (o.turbulence) {
        const t = p.age * 2.6 + p.seed;
        ax += Math.sin(t * 1.3 + p.seed) * o.turbulence;
        ay += Math.sin(t * 1.9 + p.seed * 1.7) * o.turbulence * 0.5;
        az += Math.cos(t * 1.1 + p.seed * 0.6) * o.turbulence;
      }
      p.vx += ax * dt;
      p.vy += ay * dt;
      p.vz += az * dt;
      if (o.drag) {
        const k = Math.max(0, 1 - o.drag * dt);
        p.vx *= k;
        p.vy *= k;
        p.vz *= k;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (o.swirl) {
        const about = o.swirl.about ?? p.e.mid;
        const axis = o.swirl.axis ?? UP;
        tmp.set(p.x - about.x, p.y - about.y, p.z - about.z);
        // Pulled in along the way, so a swirl can wind into its middle; spun about the axis, as a whole.
        if (o.swirl.pull) {
          const flat = Math.hypot(tmp.x, tmp.z);
          if (flat > 1e-4) {
            const inward = Math.min(flat, o.swirl.pull * dt) / flat;
            tmp.x -= tmp.x * inward;
            tmp.z -= tmp.z * inward;
          }
        }
        tmp.applyAxisAngle(axis, o.swirl.speed * dt);
        p.x = about.x + tmp.x;
        p.y = about.y + tmp.y;
        p.z = about.z + tmp.z;
      }
      p.angle += p.spin * dt;
      keep.push(p);
    }
    this.list = keep;
    const n = Math.min(BUDGET, keep.length);
    for (let i = 0; i < n; i++) {
      const p = keep[i];
      const e = p.e;
      const k = p.age / p.life;
      this.pos[i * 3] = p.x;
      this.pos[i * 3 + 1] = p.y;
      this.pos[i * 3 + 2] = p.z;
      // The colour gradient: between the two colours either side of how old it is.
      const colors = e.colors;
      if (colors.length === 1) tint.copy(colors[0]);
      else {
        const x = k * (colors.length - 1);
        const j = Math.min(colors.length - 2, Math.floor(x));
        tint.copy(colors[j]).lerp(colors[j + 1], x - j);
      }
      this.col[i * 4] = tint.r;
      this.col[i * 4 + 1] = tint.g;
      this.col[i * 4 + 2] = tint.b;
      this.col[i * 4 + 3] = along(e.opacities, k);
      this.shape[i * 2] = along(e.sizes, k) * p.scale;
      this.shape[i * 2 + 1] = p.angle;
    }
    this.geo.instanceCount = n;
    for (const a of this.attrs) a.needsUpdate = true;
    this.mesh.visible = n > 0;
    this.mat.uniforms.uRight.value.copy(this.flat ? tmp.set(1, 0, 0) : right);
    this.mat.uniforms.uUp.value.copy(this.flat ? tmp.set(0, 0, -1) : up);
  }

  dispose() {
    this.geo.dispose();
    this.mat.dispose();
  }
}

export class ParticleFx {
  private group = new THREE.Group();
  private batches = new Map<string, Batch>();
  private emitters = new Set<LiveEmitter>();
  private stopTicker: () => void;
  private right = new THREE.Vector3();
  private up = new THREE.Vector3();
  /** Dev server only: how fast the particles run (0.1 to watch them in slow motion). */
  speed = 1;

  constructor(private renderer: WorldRenderer) {
    renderer.addObject(this.group);
    this.stopTicker = renderer.addTicker((dt, camera) => {
      if (this.emitters.size === 0 && ![...this.batches.values()].some((b) => b.count > 0)) return;
      const step = Math.min(dt, 0.05) * this.speed;
      const m = camera.matrixWorld.elements;
      this.right.set(m[0], m[1], m[2]);
      this.up.set(m[4], m[5], m[6]);
      for (const e of this.emitters) e.step(step);
      for (const b of this.batches.values()) b.step(step, this.right, this.up);
      for (const e of this.emitters) {
        if (e.done) {
          this.emitters.delete(e);
          e.finished();
        }
      }
    });
  }

  /** Make an emitter and start it. It runs itself out; keep the handle to stop it early, ride it along, or take it away. */
  emit(options: EmitterOptions): Emitter {
    const blend = options.blend ?? "add";
    const texture = options.texture ?? "glow";
    const key = `${blend}|${typeof texture === "string" ? texture : texture.uuid}|${options.flat ? "flat" : "face"}`;
    let batch = this.batches.get(key);
    if (!batch) {
      batch = new Batch(typeof texture === "string" ? particleTexture(texture) : texture, blend === "add", !!options.flat);
      this.batches.set(key, batch);
      this.group.add(batch.mesh);
    }
    const e = new LiveEmitter(options, batch);
    this.emitters.add(e);
    return e;
  }

  /** How many particles are alive, for a quick look at the budget. */
  get alive(): number {
    let n = 0;
    for (const b of this.batches.values()) n += b.count;
    return n;
  }

  /** Stop every emitter and take every particle away at once (a fight over, a view left). */
  clear() {
    for (const e of [...this.emitters]) e.dispose();
    this.emitters.clear();
  }

  dispose() {
    this.stopTicker();
    this.clear();
    for (const b of this.batches.values()) b.dispose();
    this.batches.clear();
    this.renderer.removeObject(this.group);
  }
}
