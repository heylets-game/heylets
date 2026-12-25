// Her cannons: loaded (a lit match at the touch-hole), trained round, fired, and the ball on its way.

import * as THREE from "three";
import { stationsOn, type Station } from "@heylets/world";
import { WIND_DIR } from "../../render/wind";
import { GunSmoke } from "../../render/gunSmoke";
import { Recoils, type RecoilSpec } from "../../render/recoil";
import { PaintedTexture, penFor } from "../../render/paintedTexture";
import { sounds } from "../../audio/gameSounds";
import { BOLT, FIRED_HOLD_MS, REDUCED_MOTION, WAY } from "./measures";
import type { Sea } from "./sea";

/** Where a cannon's muzzle is, from its model's place (outboard, up). */
const CANNON_MUZZLE = { x: 0.72, y: 0.43 };
/**
 * A cannonball in flight (fireCannon): how big, how long it takes (at least, and for each world unit it goes), how
 * high it arcs (at least, and for each unit), and how often it leaves a wisp of smoke behind it (seconds).
 */
const BALL = { size: 0.13, flight: 0.45, perUnit: 0.07, rise: 0.5, risePerUnit: 0.1, wisp: 0.025 };
/** How far a cannon's turntable turns either way from square out over the rail (radians). */
const CANNON_TRAIN = 1.35;
/** A loaded cannon's lit match (fuseTick): sparks a second off it, its glow's size and a spark's, the most at once, and a reload's burst. */
const SPARKS = { rate: 7, ember: 0.22, size: 0.07, max: 60, burst: 14 };
/** A spark's look and the match's glow: a small soft orange light, one texture for all. */
const GLOW_MAP = (() => {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = penFor(c);
  const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  r.addColorStop(0, "rgba(255,250,220,1)");
  r.addColorStop(0.35, "rgba(255,190,80,0.9)");
  r.addColorStop(1, "rgba(255,90,20,0)");
  g.fillStyle = r;
  g.fillRect(0, 0, 32, 32);
  return new PaintedTexture(c);
})();
const SPARK_LOOK = new THREE.SpriteMaterial({ map: GLOW_MAP, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
const EMBER_LOOK = new THREE.SpriteMaterial({ map: GLOW_MAP, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, color: "#ffb060" });
/** How a ship's cannon recoils (render/recoil.ts): thrown back about a third of a hex, its muzzle up, and run out again. */
const CANNON_RECOIL: RecoilSpec = { distance: 0.55, kick: 0.22, back: 0.08, home: 1.0 };

/** How hard the wind carries gun smoke off (world units a second), and how much of her way through the water it goes astern with. */
const SMOKE_WIND = 0.35;
const SMOKE_ASTERN = 0.7;

/** The cannons on her deck, whoever fires them and at whatever. */
export class Cannons {
  constructor(private readonly sea: Sea) {
    sea.group.add(this.smoke.group);
  }

  /**
   * A loaded cannon shows it: a lit match glowing at its touch-hole, sparks spitting off it, and a burst of them the
   * moment it is loaded again. Told by the view which are loaded (setLoaded); the layer also sees one fire at once
   * (fireCannon), before the view hears it was.
   */
  loaded = new Set<string>();
  private sparks: { mesh: THREE.Sprite; v: THREE.Vector3; age: number; life: number }[] = [];
  private embers = new Map<string, THREE.Sprite>();
  private sparkDue = 0;
  firedAt = new Map<string, number>();
  setLoaded(ids: string[]) {
    // (One fired just now is not loaded, whatever the view says before it has heard.)
    const now = new Set(ids.filter((id) => performance.now() - (this.firedAt.get(id) ?? -Infinity) > FIRED_HOLD_MS));
    // Loaded again: a burst of sparks as the match is put to it.
    for (const id of now) if (!this.loaded.has(id)) this.sparkBurst(id, SPARKS.burst);
    this.loaded = now;
  }
  /** Where a cannon's touch-hole is in the world, if it has one. */
  private touchHole(id: string): THREE.Vector3 | null {
    const model = this.sea.models.get(id);
    const bore = model?.userData.bore as THREE.Object3D | undefined;
    const touch = model?.userData.touch as THREE.Vector3 | undefined;
    return bore && touch ? bore.localToWorld(touch.clone()).add(new THREE.Vector3(0, 0.03, 0)) : null;
  }
  private sparkBurst(id: string, count: number) {
    const at = this.touchHole(id);
    if (!at || REDUCED_MOTION) return;
    for (let i = 0; i < count; i++) this.spark(at, 1.6);
  }
  private spark(at: THREE.Vector3, speed: number) {
    if (this.sparks.length >= SPARKS.max) return;
    const mesh = new THREE.Sprite(SPARK_LOOK);
    mesh.scale.setScalar(SPARKS.size * (0.6 + Math.random() * 0.8));
    mesh.position.copy(at);
    this.sea.group.add(mesh);
    const a = Math.random() * Math.PI * 2;
    const out = Math.random() * speed;
    this.sparks.push({ mesh, v: new THREE.Vector3(Math.cos(a) * out, 0.8 + Math.random() * speed * 1.2, Math.sin(a) * out), age: 0, life: 0.35 + Math.random() * 0.35 });
  }
  /** What each cannon is trained on (a world point), told by the view for the gun your hero mans; the rest lie square. */
  cannonAims = new Map<string, { x: number; z: number }>();
  /** How far round a cannon's turntable goes to bear on `to` (radians), as far as it turns. */
  private trainFor(station: Station, model: THREE.Object3D, to: { x: number; z: number }): number {
    const [dx, dz] = [to.x - model.position.x, to.z - model.position.z];
    const s = station.side;
    return Math.max(-CANNON_TRAIN, Math.min(CANNON_TRAIN, Math.atan2(-dz * s, dx * s)));
  }
  private trainCannons(dt: number) {
    if (!this.sea.v) return;
    for (const station of stationsOn(this.sea.v)) {
      if (station.kind !== "cannon") continue;
      const model = this.sea.models.get(station.id);
      const pivot = model?.userData.pivot as THREE.Object3D | undefined;
      if (!model || !pivot) continue;
      const aim = this.cannonAims.get(station.id);
      const goal = aim ? this.trainFor(station, model, aim) : 0;
      pivot.rotation.y += (goal - pivot.rotation.y) * Math.min(1, dt * 4);
    }
  }

  private fuseTick(dt: number, clock: number) {
    // The match glowing on each loaded gun, breathing; out on the others.
    for (const [id] of this.sea.models) {
      if (!id.startsWith("cannon")) continue;
      const lit = this.loaded.has(id);
      let ember = this.embers.get(id);
      if (!ember && lit) {
        ember = new THREE.Sprite(EMBER_LOOK);
        this.sea.group.add(ember);
        this.embers.set(id, ember);
      }
      if (!ember) continue;
      ember.visible = lit;
      const at = lit ? this.touchHole(id) : null;
      if (!at) continue;
      ember.position.copy(at);
      ember.scale.setScalar(SPARKS.ember * (0.85 + 0.25 * Math.sin(clock * 9 + id.length) + 0.1 * Math.random()));
    }
    // A spark now and then off each lit match.
    this.sparkDue -= dt;
    if (this.sparkDue <= 0 && !REDUCED_MOTION) {
      this.sparkDue = 1 / SPARKS.rate;
      for (const id of this.loaded) {
        const at = this.touchHole(id);
        if (at) this.spark(at, 0.6);
      }
    }
    this.sparks = this.sparks.filter((s) => {
      s.age += dt;
      s.v.y -= 3.5 * dt;
      s.mesh.position.addScaledVector(s.v, dt);
      s.mesh.material.opacity = 1;
      s.mesh.scale.multiplyScalar(1 - dt * 1.8);
      if (s.age < s.life) return true;
      this.sea.group.remove(s.mesh);
      return false;
    });
  }

  /**
   * A cannon fired from `station` at `to` (a world point): smoke and a kick at the muzzle, a boom, and the ball out on
   * a shallow arc; `hit` when it gets there. Any cannon shot, in a fight or at something coming down on her.
   */
  readonly smoke = new GunSmoke();
  private readonly recoils = new Recoils();
  private balls: { mesh: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; flight: number; hit?: () => void; wisp: number }[] = [];
  private readonly smokeDrift = new THREE.Vector3();
  fireCannon(station: Station, to: THREE.Vector3, hit?: () => void) {
    const model = this.sea.models.get(station.id);
    if (!model) return hit?.();
    // Trained on what it fires at (as far as it turns), the ball leaving its own muzzle that way.
    const pivot = model.userData.pivot as THREE.Object3D | undefined;
    if (pivot) {
      pivot.rotation.y = this.trainFor(station, model, to);
      model.updateMatrixWorld(true);
    }
    const turn = pivot?.rotation.y ?? 0;
    const out = new THREE.Vector3(station.side * Math.cos(turn), 0, -station.side * Math.sin(turn));
    const bore = model.userData.bore as THREE.Object3D | undefined;
    const from = bore && model.userData.muzzle ? bore.localToWorld((model.userData.muzzle as THREE.Vector3).clone()) : model.position.clone().add(new THREE.Vector3(station.side * CANNON_MUZZLE.x, CANNON_MUZZLE.y, 0));
    sounds.sea("cannon", { x: from.x, z: from.z });
    // Fired: its match is out until it is loaded again.
    this.loaded.delete(station.id);
    this.firedAt.set(station.id, performance.now());
    // The boom, the flash, the kick and the smoke, all on the one frame.
    const touch = bore && model.userData.touch ? bore.localToWorld((model.userData.touch as THREE.Vector3).clone()) : undefined;
    this.smoke.fire(from, out, touch);
    this.recoils.fire(model, CANNON_RECOIL);
    this.sea.renderer.shake(0.12, 0.3);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(BALL.size, 10, 8), BOLT);
    // Hot from the gun: a dull red glow on it, so it is seen against a dark sea.
    const glow = new THREE.Sprite(EMBER_LOOK);
    glow.scale.setScalar(BALL.size * 5);
    mesh.add(glow);
    mesh.position.copy(from);
    this.sea.group.add(mesh);
    this.balls.push({ mesh, from, to: to.clone(), t: 0, flight: BALL.flight + from.distanceTo(to) * BALL.perUnit, hit, wisp: 0 });
  }
  private ballsTick(dt: number) {
    this.balls = this.balls.filter((b) => {
      b.t += dt;
      const k = Math.min(1, b.t / b.flight);
      b.mesh.position.copy(b.from).lerp(b.to, k);
      b.mesh.position.y += Math.sin(Math.PI * k) * (BALL.rise + b.from.distanceTo(b.to) * BALL.risePerUnit);
      // A thin trail of smoke behind it.
      b.wisp -= dt;
      if (b.wisp <= 0) {
        b.wisp = BALL.wisp;
        this.smoke.trail(b.mesh.position);
      }
      if (k < 1) return true;
      this.sea.group.remove(b.mesh);
      b.hit?.();
      return false;
    });
  }

  /** Each frame: the balls on their way, the guns run back out and trained round, the matches, and the smoke. */
  tick(dt: number, clock: number) {
    this.ballsTick(dt);
    this.recoils.tick(dt);
    this.trainCannons(dt);
    this.fuseTick(dt, clock);
    // Smoke goes off on the wind, and astern as fast as the air goes by her while she has way on.
    this.smokeDrift.set(WIND_DIR.x * SMOKE_WIND, 0, WIND_DIR.z * SMOKE_WIND + WAY * this.sea.way * SMOKE_ASTERN);
    this.smoke.tick(dt, this.smokeDrift);
  }
}
