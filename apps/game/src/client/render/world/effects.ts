// The small things thrown up and gone again: effect sprites in flight, waves over the ground, the puffs a foot kicks
// up, afterimages and glows of a figure, and a sleeper's z's. A part of WorldRenderer (see "The renderer's parts" in
// the README): blows, words and figures' motion draw through it.
import * as THREE from "three";
import type { MovingFigure } from "./motion";
import type { RenderState } from "../WorldRenderer";
import type { HexPos } from "@heylets/core";
import { sleepZTexture, type FxKind, fxTexture } from "../sprites";
import { worldToHex, stepGround, PUFFS, type PuffLook } from "../footsteps";
import { tileAt, HEX_DIRS } from "@heylets/world";
import { fancy } from "../fancy";
import { addWaterRipple } from "../water";
import { hexToWorld } from "../places/placing";
import { sounds } from "../../audio/gameSounds";

/** How much larger than a unit its body glow's shell is (bodyGlow): a rim round it, not a coat over it. */
const BODY_GLOW_GROW = 1.07;

/** A walker in Phase Treads leaves an afterimage this often (seconds), in this colour. */
const PHASE_TRAIL_EVERY = 0.22;
const PHASE_TRAIL_COLOR = "#b98cff";
/** The faint afterimages a hurried walk (walkUnit `gait`) leaves, a dusty brown, and how often. */
const HURRY_TRAIL_COLOR = "#a89a82";
const HURRY_TRAIL_EVERY = 0.07;

/** A z rising from a sleeper: drifts up and sideways, grows, and fades. */
interface SleepZ {
  sprite: THREE.Sprite;
  age: number;
  x: number;
  z: number;
  y: number;
  size: number;
  sway: number;
}

const Z_LIFE = 2.6;

/**
 * One piece of the puff a footfall kicks up: a little low-poly solid that is thrown out from the foot, tumbles,
 * and shrinks away to nothing (like the lumps of the chimneys' smoke, it is never see-through). Dust swells
 * first and floats; chips of grass and drops are thrown up and fall back. Pooled, so walking makes no garbage.
 */
interface Puff {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  kind: "dust" | "fleck" | "splash";
  age: number;
  life: number;
  /** The ground it was kicked up from: nothing falls below it. */
  floor: number;
  vx: number;
  vy: number;
  vz: number;
  /** How fast it tumbles, about each axis. */
  spin: THREE.Vector3;
  size: number;
}

/** The pieces' shapes, made once: a squat lump of dust, a chip of a grass blade, a drop. Each about 1 across. */
let puffShapes: Record<Puff["kind"], THREE.BufferGeometry> | null = null;
function puffShape(kind: Puff["kind"]): THREE.BufferGeometry {
  if (!puffShapes) {
    const dust = new THREE.IcosahedronGeometry(1, 0);
    dust.scale(1, 0.8, 1);
    const fleck = new THREE.TetrahedronGeometry(1, 0);
    fleck.scale(0.45, 1.5, 0.16);
    const splash = new THREE.OctahedronGeometry(1, 0);
    splash.scale(0.75, 1.15, 0.75);
    puffShapes = { dust, fleck, splash };
  }
  return puffShapes[kind];
}

/** No more puffs than this are ever out at once; past it the oldest is reused. */
const PUFF_POOL = 60;

/** A short-lived effect sprite: a swipe, a projectile in flight, a burst. */
interface Fx {
  sprite: THREE.Sprite;
  age: number;
  life: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  /** Start and end size, in world units. */
  size: [number, number];
  /** Total rotation over its life, in radians. */
  spin: number;
  /** Its rotation to begin with, in radians (the spin is added to it). */
  turn?: number;
  fade: boolean;
  /** How high it rises over the middle of its flight, in world units: a lob. */
  arc?: number;
  onEnd?: () => void;
}
/** What of a figure this part keeps: when it next leaves an afterimage or breathes out a z. */
export interface TrailingFigure extends MovingFigure {
  /** Wearing Phase Treads (shown): it leaves a faint afterimage trail as it walks. */
  phase?: boolean;
  /** When the render clock next lets a walker in Phase Treads leave an afterimage. */
  nextGhost?: number;
  /** Lying down asleep; `nextZ` is when its next z rises, on the render clock. */
  asleep: boolean;
  nextZ: number;
  zCount: number;
}

/** What the effects need of the renderer. */
export interface EffectsHost {
  unit(id: string): TrailingFigure | undefined;
  units(): Iterable<TrailingFigure>;
  /** The render clock, seconds. */
  now(): number;
  state(): RenderState | null;
  standAt(pos: HexPos): THREE.Vector3;
  /** The player asked for less motion: footsteps are still heard, but kick up no puffs. */
  readonly still: boolean;
  readonly scene: THREE.Scene;
  readonly camera: THREE.Camera;
  addTicker(fn: (dt: number) => void): () => void;
}

export class Effects {
  constructor(private readonly host: EffectsHost) {}

  readonly fxGroup = new THREE.Group();
  private sleepZs: SleepZ[] = [];
  /** Footfall puffs, made as needed up to PUFF_POOL and then reused; `nextPuff` is the one to reuse next. */
  private puffs: Puff[] = [];
  private nextPuff = 0;
  private fx: Fx[] = [];
  /** Waves spreading over the ground (signatureMoves.ts groundWave), each stepped every frame until it is over. */
  waves: ((dt: number) => boolean)[] = [];

  /**
   * A blink through Phase Treads leaves a trail: faint copies of the unit, as it stands now, strung out along the way
   * to `to` in one flat glowing colour, each fading a beat after the one before it, the first where it set off. Call
   * it before blinkUnit, while the unit is still where it was.
   */
  afterimages(id: string, to: HexPos, color: string, count = 4) {
    const unit = this.host.unit(id);
    if (!unit) return;
    const from = unit.root.position.clone();
    const end = this.host.standAt(to).add(new THREE.Vector3(0, 0, 0.25));
    // The nearer it is to where they set off, the sooner it fades: the trail runs out toward where they land.
    for (let i = 0; i < count; i++) this.ghostOf(unit, new THREE.Vector3().lerpVectors(from, end, i / count), color, 0.45, 0.7, i * 0.07);
  }

  /**
   * A copy of a unit as it stands this moment, at `at`, in one flat glowing colour that shows through nothing: it
   * comes up to `peak` after `delay` seconds and is gone `life` seconds after that. An afterimage.
   */
  private ghostOf(unit: MovingFigure, at: THREE.Vector3, color: string, peak: number, life: number, delay = 0) {
    const mats: THREE.MeshBasicMaterial[] = [];
    const ghost = unit.root.clone(true);
    ghost.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        // Written to depth, so only its outermost surface shows: a flat tinted shape, not its parts glowing through each other.
        const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: true });
        (o as THREE.Mesh).material = m;
        mats.push(m);
      } else if ((o as THREE.Light).isLight || (o as THREE.Sprite).isSprite) o.visible = false;
    });
    ghost.position.copy(at);
    this.host.scene.add(ghost);
    let age = -delay;
    const stop = this.host.addTicker((dt) => {
      age += dt;
      const t = age / life;
      const left = t < 0 || t >= 1 ? 0 : t < 0.15 ? (t / 0.15) * peak : peak * (1 - (t - 0.15) / 0.85);
      for (const m of mats) m.opacity = left;
      if (t < 1) return;
      stop();
      this.host.scene.remove(ghost);
      for (const m of mats) m.dispose();
    });
  }

  /**
   * A glow round a unit's whole body, in one colour, pulsing up `pulses` times over `life` seconds and gone: a shell of
   * its shape as it stands now, a little larger than it and drawn from the inside out, so only a rim of light shows
   * round it, following it while it lasts. Something taking hold of it (a Frenzy).
   */
  bodyGlow(id: string, color: string, life = 1.3, pulses = 2) {
    const unit = this.host.unit(id);
    if (!unit) return;
    const mats: THREE.MeshBasicMaterial[] = [];
    const shell = unit.root.clone(true);
    shell.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.BackSide, depthWrite: false, blending: THREE.AdditiveBlending });
        (o as THREE.Mesh).material = m;
        mats.push(m);
      } else if ((o as THREE.Light).isLight || (o as THREE.Sprite).isSprite) o.visible = false;
    });
    const grow = BODY_GLOW_GROW;
    this.host.scene.add(shell);
    let age = 0;
    const stop = this.host.addTicker((dt) => {
      age += dt;
      const t = Math.min(1, age / life);
      // Each pulse swells and falls away; the whole of it fades out toward the end.
      const pulse = Math.sin(Math.PI * ((t * pulses) % 1));
      for (const m of mats) m.opacity = 0.85 * pulse * (1 - t * 0.5);
      shell.position.copy(unit.root.position);
      shell.quaternion.copy(unit.root.quaternion);
      shell.scale.copy(unit.root.scale).multiplyScalar(grow + 0.04 * pulse);
      if (t < 1) return;
      stop();
      this.host.scene.remove(shell);
      for (const m of mats) m.dispose();
    });
  }

  /** Once a frame, after the figures have been moved: everything in flight goes on, and what is over is taken away. */
  step(dt: number) {
    this.waves = this.waves.filter((step) => step(dt));

    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.age += dt;
      const t = Math.min(1, f.age / f.life);
      f.sprite.position.lerpVectors(f.from, f.to, t);
      if (f.arc) f.sprite.position.y += f.arc * 4 * t * (1 - t);
      const size = f.size[0] + (f.size[1] - f.size[0]) * t;
      f.sprite.scale.set(size, size, 1);
      f.sprite.material.rotation = (f.turn ?? 0) + f.spin * t;
      if (f.fade) f.sprite.material.opacity = 1 - t * t;
      if (t >= 1) {
        this.fxGroup.remove(f.sprite);
        f.sprite.material.dispose();
        this.fx.splice(i, 1);
        f.onEnd?.();
      }
    }

    for (const puff of this.puffs) {
      if (!puff.mesh.visible) continue;
      puff.age += dt;
      const t = puff.age / puff.life;
      if (t >= 1) {
        puff.mesh.visible = false;
        continue;
      }
      const at = puff.mesh.position;
      at.x += puff.vx * dt;
      at.y += puff.vy * dt;
      at.z += puff.vz * dt;
      let s: number;
      if (puff.kind === "dust") {
        // Slowing as it spreads; swelling as it thins, then gone.
        puff.vx *= Math.exp(-dt * 5);
        puff.vz *= Math.exp(-dt * 5);
        puff.vy *= Math.exp(-dt * 3);
        s = puff.size * (0.55 + t * 1.1) * Math.min(1, t * 9) * (1 - t * t * t);
      } else {
        // Falling: thrown up, and down again to the ground it came from, where it stays.
        puff.vy -= 9 * dt;
        if (at.y < puff.floor + puff.size * 0.3) {
          at.y = puff.floor + puff.size * 0.3;
          puff.vx *= Math.exp(-dt * 14);
          puff.vz *= Math.exp(-dt * 14);
        }
        s = puff.size * Math.min(1, t * 12) * (1 - t * t * t);
      }
      puff.mesh.rotation.x += puff.spin.x * dt;
      puff.mesh.rotation.y += puff.spin.y * dt;
      puff.mesh.rotation.z += puff.spin.z * dt;
      puff.mesh.scale.setScalar(Math.max(s, 1e-4));
    }

    // Phase Treads leave a faint afterimage behind a walker every few strides, fading where they stepped.
    for (const unit of this.host.units()) {
      if (!(unit.phase || unit.hurry) || unit.path.length === 0 || unit.lying || !unit.root.visible || this.host.now() < (unit.nextGhost ?? 0)) continue;
      unit.nextGhost = this.host.now() + (unit.hurry ? HURRY_TRAIL_EVERY : PHASE_TRAIL_EVERY);
      this.ghostOf(unit, unit.root.position.clone(), unit.hurry ? HURRY_TRAIL_COLOR : PHASE_TRAIL_COLOR, 0.22, 0.4);
    }

    // Sleepers breathe out a z now and then: small, small, then a big one.
    for (const unit of this.host.units()) {
      if (!unit.asleep || this.host.now() < unit.nextZ) continue;
      unit.nextZ = this.host.now() + 0.85;
      unit.zCount += 1;
      const big = unit.zCount % 3 === 0;
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: sleepZTexture(), transparent: true, depthTest: false }));
      sprite.renderOrder = 10;
      const p = unit.root.position;
      this.fxGroup.add(sprite);
      this.sleepZs.push({ sprite, age: 0, x: p.x - 0.35, z: p.z, y: p.y + 0.25, size: big ? 0.42 : 0.26, sway: unit.zCount * 1.7 });
    }
    for (let i = this.sleepZs.length - 1; i >= 0; i--) {
      const z = this.sleepZs[i];
      z.age += dt;
      const t = z.age / Z_LIFE;
      z.sprite.position.set(z.x + t * 0.5 + Math.sin(z.sway + z.age * 2.4) * 0.12, z.y + t * 1.3, z.z);
      const s = z.size * (0.7 + t * 0.6);
      z.sprite.scale.set(s, s, 1);
      z.sprite.material.opacity = Math.min(1, z.age / 0.25) * (1 - Math.max(0, (t - 0.6) / 0.4));
      if (t >= 1) {
        this.fxGroup.remove(z.sprite);
        z.sprite.material.dispose();
        this.sleepZs.splice(i, 1);
      }
    }
  }

  /** Dust thrown up either side of a unit's feet: a heavy landing, a rock breaking, the ground shaking under it. */
  dustAt(unit: MovingFigure, crit = false) {
    const feet = unit.goal.clone().add(new THREE.Vector3(0, 0.15, 0.1));
    for (const side of [-1, 1]) {
      this.spawnFx("dust", crit ? "#e8d27a" : "#c9b994", side > 0, { from: feet, to: feet.clone().add(new THREE.Vector3(side * 0.55, 0.3, 0)), life: 0.4, size: [0.6, 1.1], spin: 0, fade: true });
    }
  }

  /** The ground shaken by a stomp: a ring of dust rolling out from the unit's feet. */
  quakeRing(unit: MovingFigure) {
    const feet = unit.goal.clone().add(new THREE.Vector3(0, 0.12, 0));
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const out = new THREE.Vector3(Math.cos(a) * 1.9, 0.12, Math.sin(a) * 1.3);
      this.spawnFx("dust", "#c9b994", Math.cos(a) > 0, { from: feet.clone().add(out.clone().multiplyScalar(0.2)), to: feet.clone().add(out), life: 0.5, size: [0.7, 1.3], spin: 0, fade: true });
    }
  }

  sparkle(unitId: string, color: string) {
    const unit = this.host.unit(unitId);
    if (!unit) return;
    const from = unit.goal.clone().add(new THREE.Vector3(0, unit.size * 0.4, 0.05));
    this.spawnFx("spark", color, false, { from, to: from.clone().add(new THREE.Vector3(0, 0.9, 0)), life: 0.6, size: [1.2, 1.5], spin: 0, fade: true });
  }

  spawnFx(kind: FxKind, color: string, flip: boolean, opts: Omit<Fx, "sprite" | "age">) {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTexture(kind, color, flip), transparent: true, depthTest: false }));
    sprite.renderOrder = 4;
    sprite.position.copy(opts.from);
    sprite.scale.set(opts.size[0], opts.size[0], 1);
    sprite.material.rotation = opts.turn ?? 0;
    sprite.renderOrder = 9;
    this.fxGroup.add(sprite);
    this.fx.push({ sprite, age: 0, ...opts });
  }

  /**
   * A walking hero's hop has just touched the ground: a step sounds, by what they stepped on, and a little
   * puff is kicked up at their feet. Only heroes out of a fight, awake, and in view.
   */
  footfall(id: string, unit: TrailingFigure) {
    const state = this.host.state();
    if (!state || unit.asleep) return;
    const hero = state.heroes.find((h) => h.id === id);
    if (!hero || hero.asleep) return;
    const feet = unit.feet;
    // Nothing off screen is heard or drawn.
    const seen = feet.clone().project(this.host.camera);
    if (seen.z > 1 || Math.abs(seen.x) > 1.05 || Math.abs(seen.y) > 1.05) return;
    // Heroes stand a quarter hex toward the camera from the middle of their hex (see syncUnits).
    const under = worldToHex(feet.x, feet.z - 0.25);
    const biome = tileAt(state.map, under)?.biome;
    // On the water a hero is in a boat: there is no foot to land, so no step is heard, and each stroke only sets
    // a ring going on the sea.
    if (biome === "water") {
      if (fancy.get()) addWaterRipple(feet.x, feet.z);
      return;
    }
    // At the water's edge the step sets a ring going on the sea beside it.
    if (fancy.get() && biome) {
      const here = hexToWorld(under);
      let nearest: { x: number; z: number } | null = null;
      let best = Infinity;
      for (const dir of HEX_DIRS) {
        const next = { q: under.q + dir.q, r: under.r + dir.r };
        if (tileAt(state.map, next)?.biome !== "water") continue;
        const there = hexToWorld(next);
        const d = Math.hypot(there.x - feet.x, there.z - feet.z);
        if (d < best) {
          best = d;
          nearest = there;
        }
      }
      // Just over the shared edge, a little along it either way so the rings are not all in one spot.
      if (nearest) {
        const along = (Math.random() - 0.5) * 0.5;
        const dx = nearest.x - here.x;
        const dz = nearest.z - here.z;
        addWaterRipple(here.x + dx * 0.6 - dz * along * 0.5, here.z + dz * 0.6 + dx * along * 0.5);
      }
    }
    const ground = stepGround(biome, !!tileAt(state.map, under)?.path);
    if (!ground || !biome) return;
    // The audio engine plays it, placed where the foot lands and falling off with distance from you.
    sounds.footstep(biome, { x: feet.x, z: feet.z }, id === state.you);
    if (!this.host.still) this.puff(ground, feet);
  }

  /** A unit has come down from a jump (see leapUnit): what it landed on is thrown up round its feet, twice a step's worth. */
  touchdown(unit: MovingFigure) {
    const state = this.host.state();
    if (!state || this.host.still) return;
    const feet = unit.feet;
    // Everyone stands a quarter hex toward the camera from the middle of their hex (see syncUnits).
    const tile = tileAt(state.map, worldToHex(feet.x, feet.z - 0.25));
    const ground = stepGround(tile?.biome, !!tile?.path);
    if (!ground) return;
    this.puff(ground, feet);
    this.puff(ground, feet);
  }

  private puff(ground: keyof typeof PUFFS, at: THREE.Vector3) {
    for (const look of PUFFS[ground]) this.kick(look, at);
  }

  /** Throw up the pieces of one kind of puff from a foot. */
  private kick(look: PuffLook, at: THREE.Vector3) {
    for (let i = 0; i < look.count; i++) {
      let puff = this.puffs.find((p) => !p.mesh.visible);
      if (!puff && this.puffs.length < PUFF_POOL) {
        const mesh = new THREE.Mesh(puffShape(look.kind), new THREE.MeshLambertMaterial({ flatShading: true }));
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        this.fxGroup.add(mesh);
        puff = { mesh, kind: look.kind, age: 0, life: 0, floor: 0, vx: 0, vy: 0, vz: 0, spin: new THREE.Vector3(), size: 0 };
        this.puffs.push(puff);
      }
      if (!puff) puff = this.puffs[(this.nextPuff = (this.nextPuff + 1) % this.puffs.length)];
      // Kicked out to either side of the foot and a little fore or aft, each piece its own way.
      const side = (i % 2 ? 1 : -1) * (0.5 + Math.random() * 0.5);
      const fore = (Math.random() - 0.5) * 0.9;
      puff.kind = look.kind;
      puff.mesh.geometry = puffShape(look.kind);
      puff.mesh.material.color.set(look.colors[(Math.random() * look.colors.length) | 0]);
      puff.mesh.visible = true;
      puff.age = 0;
      puff.floor = at.y;
      puff.size = look.size * (0.8 + Math.random() * 0.45);
      puff.mesh.position.set(at.x + side * 0.14, at.y + puff.size * 0.6, at.z + fore * 0.1);
      puff.mesh.rotation.set(Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3);
      puff.mesh.scale.setScalar(1e-4);
      if (look.kind === "dust") {
        // Dust rolls out low and slow, and hangs.
        puff.life = 0.42 + Math.random() * 0.2;
        puff.vx = side * 0.75;
        puff.vy = 0.22 + Math.random() * 0.14;
        puff.vz = fore * 0.5;
        puff.spin.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4, (Math.random() - 0.5) * 2.4);
      } else {
        // Chips of grass and drops are thrown up and come down again, turning over as they go.
        const drop = look.kind === "splash";
        puff.life = 0.34 + Math.random() * 0.16;
        puff.vx = side * (drop ? 0.8 : 1.0);
        puff.vy = (drop ? 1.7 : 1.35) + Math.random() * 0.5;
        puff.vz = fore * 0.9;
        puff.spin.set((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16);
      }
    }
  }
}
