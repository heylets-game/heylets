// What stands on the atlas's water: a buoy on every sea passage that has
// something in it, and the crew's own ship.
//
// A passage's buoy rides where its route is crossed, halfway between the two
// places, bobbing and leaning with the swell. How it is painted, how its
// light burns and what floats round it come from its passage's kind
// (`SEA_MARKS`): salvage waters have a red and white buoy with wreckage
// adrift round it. A kind of passage still to come (a kraken's, raiders')
// is one more entry there. Once the crew has beaten a passage its buoy is
// green, its light low and steady, and the wreckage is gone.
//
// While her hull is holed through, the crew's ferry (render/ferry.ts) lies beside her, a launch half her length with
// its boatman at the tiller; a trip by ferry sails the ferry out in place of the ship.
//
// The crew's ship lies off the Harbor with her sails set, the same model the
// Harbor moors at its pier (render/ship.ts) at the chart's scale, and the
// best ship the crew owns. When a party sets out she sails the way there
// (`sail`), along the routes the atlas has laid, and the map opens once she
// is in. On a silent run (a pilot's soundings slip her past waters nobody
// has cleared) her lantern is out: the view darkens the chart round her
// (AtlasView.tsx).
//
// Like AtlasLayer, it draws through the renderer's public hooks and knows
// nothing of the rules: the view says what stands where.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { ShipDef } from "@heylets/world";
import { hexToWorld, type WorldRenderer } from "../render/WorldRenderer";
import { FERRY_SCALE, ferryModel, type FerryModel } from "../render/ferry";
import { shipModel, type ShipModel } from "../render/ship";
import { sway } from "../render/shipHull";
import { PaintedTexture, penFor } from "../render/paintedTexture";

/** How a passage's buoy is painted, how its light burns, and how much floats round it. One entry for each kind of passage. */
export interface SeaMarkLook {
  /** The buoy's body, and the band painted round it. */
  body: string;
  band: string;
  /** Its light, on top: how bright, and how fast it blinks (0: steady). */
  light: string;
  bright: number;
  blink: number;
  /** How many pieces of wreckage drift round it. */
  wreckage: number;
}
export const SEA_MARKS: Record<string, SeaMarkLook> = {
  salvage: { body: "#c8372d", band: "#f1ead8", light: "#ffd27a", bright: 1, blink: 1.6, wreckage: 4 },
};
/** A passage the crew has beaten, whatever its kind: green, its light low and steady, nothing adrift. */
const BEATEN: SeaMarkLook = { body: "#3f9a5c", band: "#e9f2e4", light: "#9ff0b5", bright: 0.45, blink: 0, wreckage: 0 };
/** A buoy whose waters some of the crew are sailing now: its light is gold, and quick. */
const BUSY_LIGHT = "#ffcf5a";

export interface SeaMark {
  id: string;
  hex: HexPos;
  /** Its passage's kind: what `SEA_MARKS` it is drawn by. */
  kind: string;
  beaten: boolean;
  busy?: boolean;
}

/** How big a buoy is drawn: big enough to be found at a glance among the islands. */
const BUOY_SCALE = 2.8;
/** How big the crew's ship is drawn on the chart, against the Harbor's own scale. */
const SHIP_SCALE = 0.55;
/** How big the ferry is drawn on the chart (on top of its own scale): a launch about half the Sloop's length. */
const FERRY_SCALE_ON_CHART = 0.38 / FERRY_SCALE;
/** How fast she sails the chart (world units a second), and the least and most a sailing takes (seconds). */
const SHIP_SPEED = 9;
const SAIL_MIN_S = 1.6;
const SAIL_MAX_S = 4.2;
/** How high over the water's own surface a buoy and the ship ride (the ink lies on the water: AtlasInk.ts). */
const AFLOAT = 0.02;

/** A number from 0 to 1 out of a string, the same every time. */
function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 100000) / 100000;
}

/** A soft round glow, for a buoy's light and the ship's lantern. */
function glowTexture(): PaintedTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = penFor(c);
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "rgba(255,255,255,1)");
  fade.addColorStop(0.3, "rgba(255,255,255,0.5)");
  fade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new PaintedTexture(c);
}

interface Buoy {
  mark: SeaMark;
  look: SeaMarkLook;
  group: THREE.Group;
  glow: THREE.Sprite;
  lamp: THREE.MeshBasicMaterial;
  wreckage: { mesh: THREE.Object3D; a: number; r: number; spin: number }[];
  x: number;
  y: number;
  z: number;
  phase: number;
}

/** Which boat is sailing: the crew's ship, or the ferry in her place. */
export type Sailor = "ship" | "ferry";

/** Where a point is along a sailing, and which way she heads there. */
interface Leg {
  x: number;
  y: number;
  z: number;
  along: number;
}

export class AtlasSea {
  private group = new THREE.Group();
  private glowTex = glowTexture();
  private geo = {
    body: new THREE.CylinderGeometry(0.11, 0.17, 0.3, 10).translate(0, 0.15, 0),
    band: new THREE.CylinderGeometry(0.125, 0.135, 0.08, 10).translate(0, 0.2, 0),
    cap: new THREE.ConeGeometry(0.1, 0.16, 10).translate(0, 0.38, 0),
    lamp: new THREE.SphereGeometry(0.05, 8, 6).translate(0, 0.48, 0),
    plank: new THREE.BoxGeometry(0.42, 0.05, 0.11),
    crate: new THREE.BoxGeometry(0.18, 0.15, 0.18),
  };
  private mat = {
    wood: new THREE.MeshLambertMaterial({ color: "#7a5733" }),
    dark: new THREE.MeshLambertMaterial({ color: "#4e3a26" }),
  };
  private buoys: Buoy[] = [];
  private ship: ShipModel | null = null;
  private shipDef: ShipDef | null = null;
  private lantern: THREE.Sprite;
  /** Where she lies when she is not sailing, and which way she heads there. */
  private moor: { x: number; y: number; z: number; yaw: number } | null = null;
  private ferry: FerryModel | null = null;
  private ferryLantern: THREE.Sprite;
  private ferryMoor: { x: number; y: number; z: number; yaw: number } | null = null;
  private voyage: { legs: Leg[]; length: number; t: number; time: number; by: Sailor; done: () => void } | null = null;
  private dark = false;
  private stop: () => void;

  constructor(private renderer: WorldRenderer) {
    this.lantern = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: "#ffcf7a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    this.lantern.scale.setScalar(0.5);
    this.ferryLantern = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: "#ffcf7a", transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
    this.ferryLantern.scale.setScalar(0.5);
    renderer.addObject(this.group);
    this.stop = renderer.addTicker((dt, _camera, clock) => this.tick(dt, clock));
  }

  dispose() {
    this.stop();
    this.clearBuoys();
    this.dropShip();
    this.dropFerry();
    for (const g of Object.values(this.geo)) g.dispose();
    for (const m of Object.values(this.mat)) m.dispose();
    (this.lantern.material as THREE.Material).dispose();
    (this.ferryLantern.material as THREE.Material).dispose();
    this.glowTex.dispose();
    this.renderer.removeObject(this.group);
  }

  private clearBuoys() {
    for (const b of this.buoys) {
      this.group.remove(b.group);
      b.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material !== this.mat.wood && o.material !== this.mat.dark) (o.material as THREE.Material).dispose();
        if (o instanceof THREE.Sprite) o.material.dispose();
      });
    }
    this.buoys = [];
  }

  /** Stand a buoy on each of these passages, in place of whatever was there. `rise` says how high the water is at a spot. */
  setMarks(marks: readonly SeaMark[], rise: (x: number, z: number) => number) {
    this.clearBuoys();
    for (const mark of marks) {
      const look = mark.beaten ? BEATEN : SEA_MARKS[mark.kind];
      if (!look) continue;
      const { x, z } = hexToWorld(mark.hex);
      const group = new THREE.Group();
      const paint = (color: string) => new THREE.MeshLambertMaterial({ color });
      group.add(new THREE.Mesh(this.geo.body, paint(look.body)), new THREE.Mesh(this.geo.band, paint(look.band)), new THREE.Mesh(this.geo.cap, paint(look.body)));
      const lamp = new THREE.MeshBasicMaterial({ color: mark.busy ? BUSY_LIGHT : look.light, toneMapped: false });
      group.add(new THREE.Mesh(this.geo.lamp, lamp));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: mark.busy ? BUSY_LIGHT : look.light, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, fog: false }));
      glow.position.y = 0.48;
      glow.scale.setScalar(0.9);
      group.add(glow);
      group.scale.setScalar(BUOY_SCALE);
      const phase = hashOf(mark.id) * Math.PI * 2;
      const wreckage: Buoy["wreckage"] = [];
      for (let i = 0; i < look.wreckage; i++) {
        const mesh = new THREE.Mesh(i % 2 ? this.geo.crate : this.geo.plank, i % 3 === 2 ? this.mat.dark : this.mat.wood);
        wreckage.push({ mesh, a: phase + (i / look.wreckage) * Math.PI * 2 + hashOf(`${mark.id}${i}`), r: 1.1 + 0.6 * hashOf(`${mark.id}~${i}`), spin: (hashOf(`${i}${mark.id}`) - 0.5) * 0.6 });
        this.group.add(mesh);
      }
      const y = rise(x, z) + AFLOAT;
      group.position.set(x, y, z);
      this.group.add(group);
      this.buoys.push({ mark, look, group, glow, lamp, wreckage, x, y, z, phase });
    }
  }

  private dropShip() {
    if (!this.ship) return;
    this.group.remove(this.ship.group);
    this.ship.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const m of [o.material].flat()) (m as THREE.Material).dispose();
      }
    });
    this.ship = null;
  }

  /**
   * The crew's ship, lying at `at` (a world point on the water) heading `yaw`. Made anew only when the ship is
   * another one (a new one was built); otherwise she is only moved, and not while she is sailing.
   */
  setShip(def: ShipDef, at: { x: number; y: number; z: number }, yaw: number) {
    this.moor = { x: at.x, y: at.y + AFLOAT, z: at.z, yaw };
    if (this.shipDef?.id !== def.id) {
      this.dropShip();
      this.shipDef = def;
      this.ship = shipModel(def, { sails: "set" });
      this.ship.group.scale.setScalar(SHIP_SCALE);
      this.ship.group.traverse((o) => (o.castShadow = o.receiveShadow = false));
      this.group.add(this.ship.group);
      if (this.ship.lantern) {
        this.lantern.position.copy(this.ship.lantern);
        this.ship.group.add(this.lantern);
      }
    }
    if (!this.voyage && this.ship) {
      this.ship.group.position.set(this.moor.x, this.moor.y, this.moor.z);
      this.ship.group.rotation.y = yaw;
    }
  }

  private dropFerry() {
    if (!this.ferry) return;
    this.group.remove(this.ferry.group);
    this.ferry.dispose();
    this.ferry = null;
  }

  /**
   * The crew's ferry, lying at `at` heading `yaw`; or none, with `null`. It is made once and then only moved, and
   * not while it is sailing. (It waits beside the ship while her hull is holed through.)
   */
  setFerry(at: { x: number; y: number; z: number } | null, yaw: number) {
    if (!at) {
      this.ferryMoor = null;
      this.dropFerry();
      return;
    }
    this.ferryMoor = { x: at.x, y: at.y + AFLOAT, z: at.z, yaw };
    if (!this.ferry) {
      this.ferry = ferryModel();
      this.ferry.group.scale.multiplyScalar(FERRY_SCALE_ON_CHART);
      this.ferry.group.traverse((o) => (o.castShadow = o.receiveShadow = false));
      this.ferry.group.add(this.ferryLantern);
      this.ferryLantern.position.copy(this.ferry.lantern);
      this.group.add(this.ferry.group);
    }
    if (this.voyage?.by !== "ferry" && this.ferry) {
      this.ferry.group.position.set(this.ferryMoor.x, this.ferryMoor.y, this.ferryMoor.z);
      this.ferry.group.rotation.y = yaw;
    }
  }

  /**
   * Sail the ship along `way` (world points, in order, from where she lies to where she is bound), her lantern out
   * if `dark`. Resolves once she is in. Without a ship, or with nowhere to go, it resolves at once.
   */
  sail(way: readonly { x: number; y: number; z: number }[], dark = false, by: Sailor = "ship"): Promise<void> {
    const boat = by === "ferry" ? this.ferry : this.ship;
    const moor = by === "ferry" ? this.ferryMoor : this.moor;
    if (!boat || !moor || way.length === 0) return Promise.resolve();
    // From where she lies, through each point, the length gone at each.
    const legs: Leg[] = [{ x: moor.x, y: moor.y, z: moor.z, along: 0 }];
    for (const p of way) {
      const last = legs[legs.length - 1];
      const step = Math.hypot(p.x - last.x, p.z - last.z);
      if (step < 0.05) continue;
      legs.push({ x: p.x, y: p.y + AFLOAT, z: p.z, along: last.along + step });
    }
    const length = legs[legs.length - 1].along;
    if (length < 0.1) return Promise.resolve();
    this.voyage?.done();
    this.dark = dark;
    return new Promise((done) => {
      this.voyage = { legs, length, t: 0, time: Math.min(SAIL_MAX_S, Math.max(SAIL_MIN_S, length / SHIP_SPEED)), by, done };
    });
  }

  /** Where a boat lies when it is not sailing, on the world; or null if there is none of that boat. */
  moorOf(by: Sailor): { x: number; z: number } | null {
    const moor = by === "ferry" ? this.ferryMoor : this.moor;
    return moor ? { x: moor.x, z: moor.z } : null;
  }

  /** Where the boat that is sailing is now, on the world (the ship, or the ferry in her place; null without one): for a view to follow it. */
  shipAt(): { x: number; z: number } | null {
    const group = this.voyage?.by === "ferry" ? this.ferry?.group : this.ship?.group;
    return group ? { x: group.position.x, z: group.position.z } : null;
  }

  /** Where a sailing is at a share `k` of its length, and its heading there. */
  private at(legs: Leg[], length: number, k: number): { x: number; y: number; z: number; yaw: number } {
    const want = k * length;
    let i = 1;
    while (i < legs.length - 1 && legs[i].along < want) i++;
    const [a, b] = [legs[i - 1], legs[i]];
    const u = b.along > a.along ? Math.min(1, Math.max(0, (want - a.along) / (b.along - a.along))) : 1;
    // Her bow is +z in her own frame.
    return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u, yaw: Math.atan2(b.x - a.x, b.z - a.z) };
  }

  private tick(dt: number, clock: number) {
    for (const b of this.buoys) {
      // A buoy rides the swell: up and down, and leaning one way and the other.
      b.group.position.y = b.y + 0.03 * Math.sin(clock * 1.7 + b.phase);
      b.group.rotation.set(0.12 * Math.sin(clock * 1.3 + b.phase), 0, 0.1 * Math.sin(clock * 1.1 + b.phase * 1.7));
      const on = b.look.blink > 0 ? 0.35 + 0.65 * Math.max(0, Math.sin(clock * b.look.blink * Math.PI + b.phase)) : 1;
      b.glow.material.opacity = b.look.bright * (b.mark.busy ? 1 : on);
      b.lamp.color.set(b.mark.busy ? BUSY_LIGHT : b.look.light).multiplyScalar(0.55 + 0.45 * (b.mark.busy ? 1 : on));
      // What floats round it drifts slowly about it, turning as it goes.
      for (const w of b.wreckage) {
        const a = w.a + clock * 0.06;
        w.mesh.position.set(b.x + Math.sin(a) * w.r, b.y + 0.01 + 0.02 * Math.sin(clock * 1.9 + w.a * 3), b.z + Math.cos(a) * w.r);
        w.mesh.rotation.set(0.15 * Math.sin(clock * 1.4 + w.a), w.a + clock * w.spin, 0.12 * Math.sin(clock * 1.2 + w.a * 2));
      }
    }
    const ship = this.ship;
    const ferry = this.ferry;
    if (!ship && !ferry) return;
    // The boat under way, if one is: the ship or the ferry.
    const going = this.voyage;
    if (ship) {
      const heel = going?.by === "ship" ? this.ride(ship.group, going, dt) : 0;
      if (!going && this.moor) ship.group.position.y = this.moor.y + 0.015 * Math.sin(clock * 1.2);
      ship.group.rotation.z = heel + 0.04 * Math.sin(clock * 0.9);
      ship.group.rotation.x = 0.03 * Math.sin(clock * 1.3);
      sway(ship, clock, going?.by === "ship" ? 1.4 : 0.6);
      this.lantern.visible = !!ship.lantern && !this.dark;
    }
    if (ferry) {
      const heel = going?.by === "ferry" ? this.ride(ferry.group, going, dt) : 0;
      if (going?.by !== "ferry" && this.ferryMoor) ferry.group.position.y = this.ferryMoor.y + 0.015 * Math.sin(clock * 1.2 + 1);
      ferry.group.rotation.z = heel + 0.05 * Math.sin(clock * 1.0 + 1);
      ferry.group.rotation.x = 0.035 * Math.sin(clock * 1.4 + 1);
      ferry.update(clock, going?.by === "ferry" ? 1 : 0.5);
    }
    if (!this.voyage) this.dark = false;
  }

  /** Carry a boat along its sailing a step: she gathers way, runs and comes up into her mooring. Gives how far she heels into the turn. */
  private ride(group: THREE.Group, v: NonNullable<AtlasSea["voyage"]>, dt: number): number {
    v.t += dt;
    const k = Math.min(1, v.t / v.time);
    const eased = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    const p = this.at(v.legs, v.length, eased);
    group.position.set(p.x, p.y, p.z);
    // Turned toward where she is going, smoothly.
    const turn = Math.atan2(Math.sin(p.yaw - group.rotation.y), Math.cos(p.yaw - group.rotation.y));
    group.rotation.y += turn * Math.min(1, dt * 8);
    if (k >= 1) {
      this.voyage = null;
      v.done();
    }
    return Math.max(-0.2, Math.min(0.2, turn * 0.6));
  }
}
