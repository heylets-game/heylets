// The harpoons: loosed from a gun, striking, hauling in what they struck or holding it on a line, and the ring over
// each gun while its line comes in.

import * as THREE from "three";
import { STATIONS, stationsOn, type Station } from "@heylets/world";
import { audio } from "../../audio/engine";
import { sounds } from "../../audio/gameSounds";
import type { Adrift } from "./adrift";
import { splash } from "./bursts";
import { BOLT, SEA_TOP, worldOf } from "./measures";
import type { Sea } from "./sea";

/** How fast a harpoon flies, world units a second: how long after the gun's clack its splash is heard. */
const HARPOON_SPEED = 18;
/** A harpoon in flight: how long it takes, at least and for each world unit it flies; how long the catch takes hauling in. */
const FLIGHT = { base: 0.2, perUnit: 0.035 };
/** The least a catch takes hauling in, however late the bolt strikes: otherwise it comes in as long as the gun takes to load again. */
const HAUL_MIN_S = 0.6;
/** How long a line holds in something that wants another before it is let go, and an empty line takes coming back. */
const HOLD_S = 0.5;
const BACK_S = 0.5;
/** How long a shot waits at the end of its flight for the server to say what it struck, before it is taken as a miss. */
const WAIT_S = 0.8;
/** How many points a held line is drawn through, sagging between the gun and what it holds. */
const TETHER_POINTS = 12;
const BOLT_TIP = new THREE.MeshLambertMaterial({ color: "#c9c2b4" });

/**
 * A harpoon loosed, on screen: it flies the arc from the gun's muzzle (`fly`), strikes what it struck with a thwack
 * and hauls it in to the gun over a second (`haul`), or holds in something that wants another line a moment (`hold`),
 * or splashes into the water; and an empty line comes back (`back`). What it struck is the server's to say
 * (`result`, from the `harpooned` event); until it is known the bolt flies on to where it was aimed.
 */
interface HarpoonShot {
  station: Station;
  /** Yours: told what it struck by your own shot's event. Another's is made from theirs, its result already known. */
  mine: boolean;
  from: THREE.Vector3;
  to: THREE.Vector3;
  flight: number;
  t: number;
  phase: "fly" | "wait" | "haul" | "hold" | "back";
  /** When the gun is loaded again (voyage time, ms): the line is in at that moment, haul or no haul. */
  readyAt: number;
  /** How long the line coming in (`haul` or `back`) takes, worked out from `readyAt` as it starts. */
  span: number;
  result?: { n?: number; haul: boolean };
  /** What it struck, as drawn: hauled in with it. */
  catch?: THREE.Object3D;
  /** Where the bolt was when this phase began. */
  at: THREE.Vector3;
  bolt: THREE.Group;
  rope: THREE.Line;
}
const ROPE = new THREE.LineBasicMaterial({ color: "#e8dcc0" });

/** The harpoon guns' shots and lines. */
export class Harpoons {
  constructor(private readonly sea: Sea, private readonly drift: Adrift) {}

  private readonly lines: { line: THREE.Line; until: number }[] = [];
  /**
   * Over each harpoon gun while its line is hauled in: a ring filling round as it comes in, gone once the gun is ready
   * again, facing the camera.
   */
  private reloads = new Map<string, { group: THREE.Group; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> }>();
  /** Harpoons loosed and on their way, by gun (one each: a gun is not loosed again until its line is in). */
  shots = new Map<string, HarpoonShot>();

  /** The reload rings over the guns: how far each line is hauled in, from when it was loosed to when it is ready. */
  reloadTick(camera: THREE.Camera) {
    if (!this.sea.v || !this.sea.voyage) return;
    const now = this.sea.now();
    const reload = STATIONS.harpoon.reload;
    for (const station of stationsOn(this.sea.v)) {
      if (station.kind !== "harpoon") continue;
      const left = (this.sea.voyage.ready[station.id] ?? 0) - now;
      let shown = this.reloads.get(station.id);
      if (left <= 0 || this.sea.voyage.outcome) {
        if (shown) shown.group.visible = false;
        continue;
      }
      if (!shown) {
        const group = new THREE.Group();
        const back = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24), new THREE.MeshBasicMaterial({ color: "#1c0d0e", transparent: true, opacity: 0.7, depthWrite: false }));
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.28, 24, 1, 0, 0.01), new THREE.MeshBasicMaterial({ color: "#f6e2a1", transparent: true, opacity: 0.95, depthWrite: false }));
        ring.position.z = 0.001;
        group.add(back, ring);
        group.renderOrder = 4;
        this.sea.group.add(group);
        shown = { group, ring };
        this.reloads.set(station.id, shown);
      }
      const done = Math.max(0, Math.min(1, 1 - left / reload));
      // Filled round from the top, clockwise, as the line comes in.
      shown.ring.geometry.dispose();
      shown.ring.geometry = new THREE.RingGeometry(0.2, 0.28, 24, 1, Math.PI / 2 - done * Math.PI * 2, done * Math.PI * 2);
      shown.group.visible = true;
      const model = this.sea.models.get(station.id);
      if (model) shown.group.position.copy(model.position).add(new THREE.Vector3(0, 1.45, 0));
      shown.group.quaternion.copy(camera.quaternion);
    }
  }

  /** Loose a harpoon from a gun's muzzle toward `to` (a world point on the water). */
  shoot(station: Station, to: THREE.Vector3, mine: boolean): HarpoonShot {
    this.shots.get(station.id) && this.endShot(this.shots.get(station.id)!);
    const from = this.sea.muzzle(station);
    const bolt = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), BOLT);
    shaft.rotation.x = Math.PI / 2;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 5), BOLT_TIP);
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.42;
    for (const s of [-1, 1]) {
      const barb = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.14), BOLT_TIP);
      barb.position.set(s * 0.06, 0, 0.27);
      barb.rotation.y = -s * 0.5;
      bolt.add(barb);
    }
    bolt.add(shaft, tip);
    bolt.position.copy(from);
    const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, from]), ROPE);
    rope.frustumCulled = false;
    this.sea.group.add(bolt, rope);
    const far = Math.hypot(to.x - from.x, to.z - from.z);
    const shot: HarpoonShot = { station, mine, from, to: to.clone(), flight: FLIGHT.base + far * FLIGHT.perUnit, t: 0, phase: "fly", readyAt: this.sea.now() + STATIONS.harpoon.reload, span: BACK_S, at: from.clone(), bolt, rope };
    this.shots.set(station.id, shot);
    sounds.sea("harpoon", { x: from.x, z: from.z });
    return shot;
  }

  /** What a gun's shot struck, from the server: `n` hauled in (`haul`), a line made fast in `n`, or nothing. */
  struck(shot: HarpoonShot, n: number | undefined, haul: boolean) {
    shot.result = { ...(n !== undefined ? { n } : {}), haul };
    const model = n !== undefined ? this.sea.adrift.get(n) : undefined;
    if (!model) return;
    // The bolt goes to it where it is now, and a catch is kept from the sea's drawing until it is aboard.
    shot.catch = model;
    if (haul) this.drift.reeling.add(n!);
  }

  /** Where a bolt is `k` of the way along its flight's arc, and which way it points. */
  private alongArc(shot: HarpoonShot, k: number, out: THREE.Vector3): THREE.Vector3 {
    const reach = Math.hypot(shot.to.x - shot.from.x, shot.to.z - shot.from.z);
    const high = 0.25 + reach * 0.16;
    out.copy(shot.from).lerp(shot.to, k);
    out.y += high * 4 * k * (1 - k);
    return out;
  }

  shotsTick(dt: number) {
    for (const shot of [...this.shots.values()]) {
      shot.t += dt;
      const p = shot.bolt.position;
      const muzzle = this.sea.muzzle(shot.station);
      if (shot.phase === "fly") {
        // Homing on what it struck, once that is known: it is struck where it is.
        if (shot.catch) shot.to.copy(shot.catch.position).setY(SEA_TOP + 0.15);
        const k = Math.min(1, shot.t / shot.flight);
        const ahead = this.alongArc(shot, Math.min(1, k + 0.02), new THREE.Vector3());
        this.alongArc(shot, k, p);
        if (ahead.distanceToSquared(p) > 1e-6) shot.bolt.lookAt(ahead);
        if (k >= 1) this.arrive(shot);
      } else if (shot.phase === "wait") {
        if (shot.result) this.arrive(shot);
        else if (shot.t > WAIT_S) {
          shot.result = { haul: false };
          this.arrive(shot);
        }
      } else if (shot.phase === "haul") {
        // Hauled in to the gun, skimming the water and lifted out of it at the last.
        const k = Math.min(1, shot.t / shot.span);
        const e = k * k * (3 - 2 * k);
        p.copy(shot.at).lerp(muzzle, e);
        p.y += Math.sin(Math.PI * e) * 0.35;
        if (shot.catch) {
          shot.catch.position.copy(p).add(new THREE.Vector3(0, -0.15, 0));
          shot.catch.rotation.y += dt * 4;
          shot.catch.scale.setScalar(1 - 0.5 * Math.max(0, e - 0.7) / 0.3);
        }
        shot.bolt.lookAt(shot.at.x, shot.at.y, shot.at.z);
        if (k >= 1) {
          // Aboard: into the hold.
          sounds.sea("haul", { x: muzzle.x, z: muzzle.z });
          this.endShot(shot);
          continue;
        }
      } else if (shot.phase === "hold") {
        if (shot.catch) p.copy(shot.catch.position).setY(SEA_TOP + 0.15);
        // Made fast in something that wants another line (wreckage): the harpoon stays in it, its line out to the
        // gun (`tetherTick`) until the next one hauls it in. With nothing to stay in, it comes back.
        if (shot.t > HOLD_S) {
          if (shot.catch && this.sea.adrift.has(shot.result?.n ?? -1)) {
            this.stick(shot);
            continue;
          }
          this.backFrom(shot);
        }
      } else {
        const k = Math.min(1, shot.t / shot.span);
        p.copy(shot.at).lerp(muzzle, k);
        p.y += Math.sin(Math.PI * k) * 0.2;
        if (k >= 1) {
          this.endShot(shot);
          continue;
        }
      }
      // The line from the gun to the bolt, made fast at its tail.
      const tail = shot.bolt.localToWorld(new THREE.Vector3(0, 0, -0.35));
      const line = shot.rope.geometry.getAttribute("position") as THREE.BufferAttribute;
      line.setXYZ(0, muzzle.x, muzzle.y, muzzle.z);
      line.setXYZ(1, tail.x, tail.y, tail.z);
      line.needsUpdate = true;
    }
  }

  /** The bolt at the end of its flight: it strikes what it struck (a thwack, a splash of spray), or the water. */
  private arrive(shot: HarpoonShot) {
    if (!shot.result) {
      shot.phase = "wait";
      shot.t = 0;
      return;
    }
    const at = shot.bolt.position;
    const where = { x: at.x, z: at.z };
    const spray = splash(at.clone().setY(SEA_TOP), false);
    this.sea.throwUp(spray);
    // Into a powder keg: it goes up, and the line comes back with nothing on it.
    const n = shot.result.n;
    if (n !== undefined && this.drift.aimedAt.has(n)) {
      this.drift.aimedAt.delete(n);
      const up = this.drift.blowups.get(n);
      if (up) this.drift.blowUp(up);
      this.backFrom(shot);
      return;
    }
    if (shot.result.n !== undefined && shot.catch) {
      // A thwack: it bites, and what it bit jolts.
      audio.play(["impact.ranged"], { at: where });
      sounds.sea("splash", where, -4);
      shot.catch.scale.setScalar(1.25);
      setTimeout(() => shot.catch?.scale.setScalar(1), 120);
      shot.at.copy(at);
      shot.t = 0;
      shot.phase = shot.result.haul ? "haul" : "hold";
      // A catch comes in for as long as the gun takes to load again: it is aboard as the gun is ready.
      if (shot.phase === "haul") shot.span = Math.max(HAUL_MIN_S, this.lineLeft(shot));
      return;
    }
    sounds.sea("splash", where);
    this.backFrom(shot);
  }

  /** Leave a shot's harpoon stuck in what it struck: it rides with it, and the shot is over. */
  private stick(shot: HarpoonShot) {
    shot.catch!.attach(shot.bolt);
    this.sea.group.remove(shot.rope);
    shot.rope.geometry.dispose();
    if (this.shots.get(shot.station.id) === shot) this.shots.delete(shot.station.id);
  }

  /**
   * A line from a harpoon gun out to whatever is held on harpoons and wants more to bring in (voyage `held`), sagging
   * toward the water: so it is plain the first one took, and that another will haul it aboard.
   */
  private tethers = new Map<number, THREE.Line>();
  tetherTick() {
    const [v, voyage] = [this.sea.v, this.sea.voyage];
    const held = voyage?.held ?? {};
    for (const [n, line] of this.tethers) {
      if (held[n] && this.sea.adrift.has(n) && !this.drift.reeling.has(n)) continue;
      this.sea.group.remove(line);
      line.geometry.dispose();
      this.tethers.delete(n);
    }
    if (!v) return;
    for (const [key, lines] of Object.entries(held)) {
      const n = Number(key);
      const model = this.sea.adrift.get(n);
      if (!model || lines <= 0 || this.drift.reeling.has(n) || this.shots.size > 0 && [...this.shots.values()].some((s) => s.result?.n === n && s.phase !== "hold")) continue;
      const side = model.position.x >= this.sea.middle.x ? 1 : -1;
      const gun = stationsOn(v).find((s) => s.kind === "harpoon" && s.side === side);
      if (!gun) continue;
      let line = this.tethers.get(n);
      if (!line) {
        line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(Array.from({ length: TETHER_POINTS }, () => new THREE.Vector3())), ROPE);
        line.frustumCulled = false;
        this.sea.group.add(line);
        this.tethers.set(n, line);
      }
      const [a, b] = [this.sea.muzzle(gun), model.position.clone().setY(SEA_TOP + 0.15)];
      const points = line.geometry.getAttribute("position") as THREE.BufferAttribute;
      for (let i = 0; i < TETHER_POINTS; i++) {
        const k = i / (TETHER_POINTS - 1);
        const at = a.clone().lerp(b, k);
        at.y -= Math.sin(Math.PI * k) * 0.35;
        points.setXYZ(i, at.x, Math.max(SEA_TOP + 0.02, at.y), at.z);
      }
      points.needsUpdate = true;
    }
  }

  private backFrom(shot: HarpoonShot) {
    shot.at.copy(shot.bolt.position);
    shot.t = 0;
    shot.phase = "back";
    shot.span = Math.max(BACK_S * 0.5, this.lineLeft(shot));
  }

  /** How long until a shot's gun is loaded again, in seconds: from the server's word once it has come, else from when it was loosed. */
  private lineLeft(shot: HarpoonShot): number {
    const ready = this.sea.voyage?.ready[shot.station.id];
    const at = ready !== undefined && ready > shot.readyAt - STATIONS.harpoon.reload ? ready : shot.readyAt;
    return Math.max(0, (at - this.sea.now()) / 1000);
  }

  private endShot(shot: HarpoonShot) {
    this.sea.group.remove(shot.bolt, shot.rope);
    shot.rope.geometry.dispose();
    if (shot.result?.haul && shot.result.n !== undefined) {
      this.drift.reeling.delete(shot.result.n);
      const model = this.sea.adrift.get(shot.result.n);
      if (model) {
        this.sea.group.remove(model);
        this.sea.adrift.delete(shot.result.n);
      }
    }
    if (this.shots.get(shot.station.id) === shot) this.shots.delete(shot.station.id);
  }

  /** A harpoon's line, from a gun to a point of the ship's frame: shown for a moment. */
  loose(from: { x: number; y: number }, to: { x: number; y: number }) {
    if (!this.sea.v) return;
    const [a, b] = [worldOf(this.sea.v, from), this.sea.seaAt(to)];
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a.x, 0.9, a.z), new THREE.Vector3(b.x, SEA_TOP + 0.1, b.z)]), ROPE);
    // The gun's clack, and the harpoon going in where it was aimed as it gets there.
    sounds.sea("harpoon", a);
    sounds.sea("splash", b, -3, Math.hypot(b.x - a.x, b.z - a.z) / HARPOON_SPEED);
    this.sea.group.add(line);
    this.lines.push({ line, until: performance.now() + 450 });
  }

  linesTick() {
    const stamp = performance.now();
    for (let i = this.lines.length - 1; i >= 0; i--) {
      if (this.lines[i].until > stamp) continue;
      this.sea.group.remove(this.lines[i].line);
      this.lines[i].line.geometry.dispose();
      this.lines.splice(i, 1);
    }
  }
}
