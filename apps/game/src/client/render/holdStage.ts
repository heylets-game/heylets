// Below deck: a ship's hold, as a stage in the world (WorldRenderer.startMinigame). Going down the hatch, the view
// drops into it: planked floor, curved sides on their ribs, beams overhead, crates and casks stowed, a lantern swinging, and the
// bilge water on the floor rising as she takes it on. Each leak in her hull is a split in the planking with the sea
// spurting through; pointing at one lights it, and a click patches it (whoever drew the stage says what that does:
// `onPatch`, the hold's wood spent in the rules). A patch is nailed over it with a few hammer blows.
//
// It is drawn from the ship's breadth and the length of hold to show, so any ship has one.

import * as THREE from "three";
import type { WorldMinigame } from "./WorldRenderer";
import { audio } from "../audio/engine";
import { crateBox } from "./caveProps";

/** A leak as the stage draws it (voyage.ts Leak): which side, how far along (-1 aft to 1 forward), how low (0 to 1). */
export interface HoldLeak {
  id: number;
  side: -1 | 1;
  along: number;
  low: number;
}

export interface HoldHooks {
  onPatch(id: number): void;
  onLeave(): void;
  /** The pointer is over a leak (a click would patch it), or not: for the cursor to say so. */
  onPointing?(on: boolean): void;
}

/** The hold's size: half its breadth, half its length, its depth below the deck; and the camera's place and view. */
const HOLD = { half: 1.9, long: 3.2, deep: 1.45, eyeAft: 2.9, eyeUp: 0.42, fov: 80 };
/** The lantern's light and how far it reaches; and how much the hold rolls (side to side) and lifts as she rides the sea. */
const LANTERN = { light: 1.6, reach: 9 };
/** How bright the ladder glows (warm), at rest and with the pointer on it. */
const LADDER_GLOW = { idle: 0.08, hover: 0.45 };
const ROLL = { side: 0.05, lift: 0.04 };
/** How far under the water's surface the hold's ceiling is (world units): clear of the deck's hexes, which stand down to it. */
const HOLD_TOP = 0.12;
/** Drops in each leak's spurt at once, and how fast they come in. */
const SPURT = { drops: 30, speed: 2.6 };

const PLANK = new THREE.MeshLambertMaterial({ color: "#6a4a2e", flatShading: true });
const PLANK_DARK = new THREE.MeshLambertMaterial({ color: "#4e3520", flatShading: true });
const RIB = new THREE.MeshLambertMaterial({ color: "#3d2816", flatShading: true });
const PATCH = new THREE.MeshLambertMaterial({ color: "#b48a56", flatShading: true });
const HOLE = new THREE.MeshBasicMaterial({ color: "#0d1418" });
const DROP = new THREE.MeshBasicMaterial({ color: "#a9c2c9", transparent: true, opacity: 0.75, depthWrite: false });
const STAIN = new THREE.MeshLambertMaterial({ color: "#2a1f16", transparent: true, opacity: 0.8, depthWrite: false });
// Murky, and lit only a little: dark water in a dark hold, not a bright sheet under the lantern.
const BILGE = new THREE.MeshLambertMaterial({ color: "#0e2229", emissive: "#06141a", transparent: true, opacity: 0.78, depthWrite: false });
/** A ring on the bilge: each ring has its own copy, as each fades on its own; `opacity` is where it starts. */
const RIPPLE = new THREE.MeshBasicMaterial({ color: "#6f8f99", transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide });
const RIPPLE_SHAPE = new THREE.RingGeometry(0.05, 0.065, 18);
const GLOW = new THREE.MeshBasicMaterial({ color: "#ffd27a", transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
const DROP_SHAPE = new THREE.SphereGeometry(0.035, 5, 4);

interface Spot {
  leak: HoldLeak;
  group: THREE.Group;
  pick: THREE.Mesh;
  ring: THREE.Mesh;
  drops: { mesh: THREE.Mesh; v: THREE.Vector3; age: number }[];
  /** Being patched: blows struck so far, and when the next comes. */
  patching?: { blows: number; next: number };
}

/**
 * Build a hold once out of sight (far below the map) and take it down a moment later: its materials are compiled
 * then, so going down the hatch the first time does not wait on them. Returns the group to remove.
 */
export function warmHold(parent: THREE.Object3D): THREE.Group {
  const warm = new THREE.Group();
  warm.position.y = -60;
  parent.add(warm);
  new HoldStage(warm, { onPatch: () => {}, onLeave: () => {} }).setLeaks([{ id: 1, side: 1, along: 0, low: 0.5 }]);
  return warm;
}

export class HoldStage implements WorldMinigame {
  /** Played below the waterline: the sea's surface is not drawn through the floor. */
  readonly underwater = true;
  private readonly room = new THREE.Group();
  private readonly spots = new Map<number, Spot>();
  private readonly bilge: THREE.Mesh;
  private readonly lantern = new THREE.Group();
  private readonly light = new THREE.PointLight("#ffc46b", LANTERN.light, LANTERN.reach, 1.4);
  /** Rings spreading on the bilge where each leak's jet falls into it. */
  private ripples: { mesh: THREE.Mesh; age: number }[] = [];
  private rippleDue = 0;
  private readonly ray = new THREE.Raycaster();
  private hovered: number | "ladder" | null = null;
  /** The ladder up (its rails and rungs, and the box it is picked by), lit while the pointer is on it. */
  private readonly ladder = new THREE.Group();
  private ladderLook: THREE.MeshLambertMaterial[] = [];
  private ladderPick!: THREE.Mesh;
  private clock = 0;
  private wet = 0;

  constructor(private readonly group: THREE.Group, private readonly hooks: HoldHooks) {
    // The hold lies under the hatch, wholly below the water (the deck's own hexes stand down to it), its length along
    // the ship (her bow is toward -z): its ceiling just under the waterline.
    this.room.position.y = -group.position.y - HOLD.deep - HOLD_TOP;
    group.add(this.room);
    this.build();
    this.bilge = new THREE.Mesh(new THREE.PlaneGeometry(HOLD.half * 1.7, HOLD.long * 2).rotateX(-Math.PI / 2), BILGE);
    this.bilge.position.y = 0.04;
    this.room.add(this.bilge);
    this.lantern.position.set(0.35, HOLD.deep - 0.18, -0.6);
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.14), new THREE.MeshBasicMaterial({ color: "#ffcf7a" }));
    box.position.y = -0.22;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.2, 4), RIB);
    cord.position.y = -0.1;
    this.lantern.add(box, cord);
    this.light.position.y = -0.24;
    this.lantern.add(this.light);
    this.room.add(this.lantern);
  }

  /** The planking, ribs, beams, ladder and cargo: built once. */
  private build() {
    const put = (geo: THREE.BufferGeometry, look: THREE.Material, x: number, y: number, z: number, rz = 0) => {
      const m = new THREE.Mesh(geo, look);
      m.position.set(x, y, z);
      m.rotation.z = rz;
      this.room.add(m);
      return m;
    };
    const L = HOLD.long * 2;
    // The floor, plank by plank along her.
    for (let x = -HOLD.half * 0.85; x <= HOLD.half * 0.85; x += 0.3) put(new THREE.BoxGeometry(0.28, 0.06, L), Math.round(x * 10) % 2 ? PLANK : PLANK_DARK, x, 0, 0);
    // Her sides, curving out from the floor to the deck: strakes laid along her on each side.
    for (const s of [-1, 1]) {
      for (let k = 0; k < 7; k++) {
        const t = k / 6;
        const y = 0.1 + t * (HOLD.deep - 0.15);
        const x = s * HOLD.half * (0.82 + 0.18 * Math.sin((t * Math.PI) / 2));
        put(new THREE.BoxGeometry(0.06, 0.24, L), k % 2 ? PLANK : PLANK_DARK, x, y, 0, -s * (1 - t) * 0.5);
      }
      // Ribs every so often, from floor to deck.
      for (let z = -HOLD.long; z <= HOLD.long; z += 0.7) {
        for (let k = 0; k < 6; k++) {
          const t = (k + 0.5) / 6;
          const y = 0.1 + t * (HOLD.deep - 0.15);
          const x = s * (HOLD.half * (0.82 + 0.18 * Math.sin((t * Math.PI) / 2)) - 0.05);
          put(new THREE.BoxGeometry(0.08, HOLD.deep / 5.5, 0.08), RIB, x, y, z, -s * (1 - t) * 0.5);
        }
      }
    }
    // The deck overhead, on its beams: planked over, but for the hatch above the ladder.
    for (let z = -HOLD.long; z <= HOLD.long; z += 0.7) put(new THREE.BoxGeometry(HOLD.half * 2, 0.1, 0.12), RIB, 0, HOLD.deep - 0.05, z);
    for (let x = -HOLD.half; x < HOLD.half; x += 0.3) {
      const hatch = Math.abs(x + 0.15) < 0.4;
      if (!hatch) put(new THREE.BoxGeometry(0.29, 0.05, L), PLANK_DARK, x + 0.15, HOLD.deep + 0.02, 0);
      else for (const z of [-HOLD.long / 2 - 0.3, HOLD.long / 2 + 0.3]) put(new THREE.BoxGeometry(0.29, 0.05, HOLD.long - 0.6), PLANK_DARK, x + 0.15, HOLD.deep + 0.02, z);
    }
    for (const z of [-HOLD.long, HOLD.long]) put(new THREE.BoxGeometry(HOLD.half * 2.1, HOLD.deep + 0.1, 0.08), PLANK_DARK, 0, HOLD.deep / 2, z);
    // A ladder up to the hatch: the way out (a click on it climbs up), with looks of its own to light up.
    this.ladderLook = [RIB.clone(), PLANK.clone()];
    for (const x of [-0.22, 0.22]) this.ladder.add(put(new THREE.BoxGeometry(0.05, HOLD.deep, 0.05), this.ladderLook[0], x, HOLD.deep / 2, 0.15, 0)).children.at(-1)!.rotation.x = -0.25;
    for (let y = 0.2; y < HOLD.deep; y += 0.25) this.ladder.add(put(new THREE.BoxGeometry(0.44, 0.03, 0.05), this.ladderLook[1], 0, y, 0.15 + (HOLD.deep / 2 - y) * 0.25));
    // What a press finds it by: a box round the whole of it, unseen.
    this.ladderPick = new THREE.Mesh(new THREE.BoxGeometry(0.7, HOLD.deep, 0.5), new THREE.MeshBasicMaterial({ visible: false }));
    this.ladderPick.position.set(0, HOLD.deep / 2, 0.15);
    this.ladder.add(this.ladderPick);
    this.room.add(this.ladder);
    // Cargo stowed along her sides: crates and casks.
    // (Each crate: where it stands, its size, how it is turned, and a smaller one lashed on top of it, if any.)
    const CRATES: [x: number, z: number, size: number, turn: number, top?: number][] = [
      [-1.25, -2.2, 0.5, 0.08, 0.32],
      [-1.2, -1.5, 0.4, -0.12],
      [1.25, -2.4, 0.45, 0.1],
      [1.2, 1.6, 0.5, -0.06, 0.34],
      [-1.25, 2.2, 0.42, 0.15],
    ];
    for (const [x, z, size, turn, top] of CRATES) {
      const crate = new THREE.Group();
      crate.position.set(x, 0.03, z);
      crate.rotation.y = turn;
      crateBox(crate, size, 0);
      if (top) {
        const upper = new THREE.Group();
        upper.position.set(0, size, 0);
        upper.rotation.y = -turn * 3;
        crateBox(upper, top, 0);
        crate.add(upper);
      }
      this.room.add(crate);
    }
    for (const [x, z] of [[1.25, -1.6], [-1.3, 1.4], [1.3, 2.4]]) put(new THREE.CylinderGeometry(0.2, 0.2, 0.46, 10), PLANK, x, 0.26, z);
  }

  /** The hold's leaks as they are now: new ones open, patched ones are nailed over (with the blows heard). */
  setLeaks(leaks: readonly HoldLeak[]) {
    const now = new Set(leaks.map((l) => l.id));
    for (const [id, spot] of this.spots) if (!now.has(id) && !spot.patching) spot.patching = { blows: 0, next: this.clock };
    for (const leak of leaks) if (!this.spots.has(leak.id)) this.open(leak);
    this.wet = Math.min(1, leaks.length / 4);
  }

  /** Where a leak is in the hold (its own frame). */
  private placeOf(leak: HoldLeak): THREE.Vector3 {
    const t = 0.15 + (1 - leak.low) * 0.7;
    const y = 0.1 + t * (HOLD.deep - 0.15);
    // (Forward of her middle, as far as the hold runs; aft of it, no further than the middle of the view: the eye is
    // at its after end, and what lies beside it would not be seen.)
    const z = leak.along >= 0 ? -leak.along * (HOLD.long - 0.4) : -leak.along * (HOLD.eyeAft - 1.9);
    return new THREE.Vector3(leak.side * (HOLD.half * (0.82 + 0.18 * Math.sin((t * Math.PI) / 2)) - 0.06), y, z);
  }

  private open(leak: HoldLeak) {
    const group = new THREE.Group();
    group.position.copy(this.placeOf(leak));
    const hole = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.14, 0.34), HOLE);
    hole.rotation.x = 0.25;
    // The wet stain below it, where the sea runs down the planking.
    const stain = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.6), STAIN);
    stain.rotation.y = (-leak.side * Math.PI) / 2;
    stain.position.set(-leak.side * 0.035, -0.28, 0);
    group.add(stain);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.26, 20), GLOW);
    ring.rotation.y = (leak.side * Math.PI) / 2;
    ring.visible = false;
    // An unseen ball round it to point at.
    const pick = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
    pick.userData.leak = leak.id;
    group.add(hole, ring, pick);
    this.room.add(group);
    this.spots.set(leak.id, { leak, group, pick, ring, drops: [] });
  }

  frame(dt: number, now: number, aspect: number) {
    this.clock += dt;
    // The lantern swinging as she rolls.
    this.lantern.rotation.z = Math.sin(this.clock * 1.3) * 0.16;
    // The ladder: a faint glow on it all the while, so the way out is found; bright under the pointer.
    const lit = this.hovered === "ladder" ? LADDER_GLOW.hover : LADDER_GLOW.idle * (0.6 + 0.4 * Math.sin(this.clock * 2.4));
    for (const m of this.ladderLook) m.emissive.setRGB(lit, lit * 0.72, lit * 0.35);
    this.light.intensity = LANTERN.light * (1 + Math.sin(this.clock * 11) * 0.05 + Math.random() * 0.03);
    // Rings where the jets fall into the bilge.
    this.rippleDue -= dt;
    if (this.rippleDue <= 0) {
      this.rippleDue = 0.22;
      for (const spot of this.spots.values()) {
        if (spot.patching) continue;
        const ring = new THREE.Mesh(RIPPLE_SHAPE, RIPPLE.clone());
        ring.rotation.x = -Math.PI / 2;
        ring.position.copy(spot.group.position).add(new THREE.Vector3(-spot.leak.side * (0.55 + Math.random() * 0.25), 0, (Math.random() - 0.5) * 0.3));
        ring.position.y = this.bilge.position.y + 0.01;
        this.room.add(ring);
        this.ripples.push({ mesh: ring, age: 0 });
      }
    }
    this.ripples = this.ripples.filter((r) => {
      r.age += dt;
      r.mesh.scale.setScalar(1 + r.age * 4);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = RIPPLE.opacity * Math.max(0, 1 - r.age / 0.9);
      if (r.age < 0.9) return true;
      this.room.remove(r.mesh);
      (r.mesh.material as THREE.Material).dispose();
      return false;
    });
    // The bilge rising as she takes on water.
    this.bilge.position.y += (0.04 + this.wet * 0.18 - this.bilge.position.y) * Math.min(1, dt * 0.8);
    this.bilge.position.y += Math.sin(this.clock * 1.7) * 0.0015;
    for (const [id, spot] of this.spots) {
      spot.ring.visible = this.hovered === id && !spot.patching;
      // The sea spurting in, inboard and down.
      if (!spot.patching) {
        while (spot.drops.length < SPURT.drops) {
          const mesh = new THREE.Mesh(DROP_SHAPE, DROP);
          spot.group.add(mesh);
          spot.drops.push({ mesh, v: new THREE.Vector3(), age: 1 });
        }
      }
      for (const d of spot.drops) {
        d.age += dt;
        if (d.age > 0.55 && !spot.patching) {
          d.age = Math.random() * 0.1;
          d.mesh.position.set(0, (Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.2);
          d.v.set(-spot.leak.side * SPURT.speed * (0.7 + Math.random() * 0.5), 0.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.5);
        }
        d.v.y -= 9 * dt;
        d.mesh.position.addScaledVector(d.v, dt);
        d.mesh.visible = !spot.patching || d.age < 0.55;
      }
      // Being patched: a board laid over it and nailed, a blow at a time, then gone from the list.
      if (spot.patching && this.clock >= spot.patching.next) {
        if (spot.patching.blows === 0) {
          const board = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.42), PATCH);
          board.position.x = -spot.leak.side * 0.02;
          spot.group.add(board);
        }
        spot.patching.blows++;
        audio.play(["zone.crate_hit"], { gainDb: -2 });
        spot.patching.next = this.clock + 0.28;
        if (spot.patching.blows >= 3) {
          for (const d of spot.drops) spot.group.remove(d.mesh);
          spot.drops = [];
          spot.group.remove(spot.pick);
          this.spots.delete(id);
          // The board stays, nailed: a patch.
          spot.patching = undefined;
        }
      }
    }
    void now;
    void aspect;
    // She rolls and lifts a little on the sea, and the hold with her.
    const roll = Math.sin(this.clock * 0.9) * ROLL.side;
    const lift = Math.sin(this.clock * 0.7 + 1) * ROLL.lift;
    const eye = this.room.localToWorld(new THREE.Vector3(0, HOLD.deep * HOLD.eyeUp + 0.35 + lift, HOLD.eyeAft));
    const look = this.room.localToWorld(new THREE.Vector3(roll * 4, 0.45 + lift * 0.5, -HOLD.long));
    return { eye, look, blend: 1, fov: HOLD.fov };
  }

  ownHero(): boolean {
    return false;
  }

  /** What is under the pointer: a leak to patch (its id), the ladder up, or nothing. */
  private under(ndc: THREE.Vector2, camera: THREE.Camera): number | "ladder" | null {
    this.ray.setFromCamera(ndc, camera);
    const hit = this.ray.intersectObjects([...[...this.spots.values()].filter((s) => !s.patching).map((s) => s.pick), this.ladderPick], false)[0];
    if (!hit) return null;
    return hit.object === this.ladderPick ? "ladder" : (hit.object.userData.leak as number);
  }

  hover(ndc: THREE.Vector2, camera: THREE.Camera) {
    const was = this.hovered;
    this.hovered = this.under(ndc, camera);
    if ((was === null) !== (this.hovered === null)) this.hooks.onPointing?.(this.hovered !== null);
  }

  press(ndc: THREE.Vector2, camera: THREE.Camera) {
    const what = this.under(ndc, camera);
    if (what === "ladder") this.hooks.onLeave();
    else if (what !== null) this.hooks.onPatch(what);
  }

  key(e: KeyboardEvent): boolean {
    if (e.key !== "Escape") return false;
    this.hooks.onLeave();
    return true;
  }
}
