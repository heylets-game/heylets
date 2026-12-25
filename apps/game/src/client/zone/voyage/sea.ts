// The sea a voyage's scene is drawn in, as every piece of it sees it: where she lies, what is adrift and where, how far
// her bow is off her course, and the time at sea. Each piece (layer.ts lists them) is given this one, and keeps what is
// its own to itself.

import * as THREE from "three";
import { leeway, LANE, LANE_MS, type Station, type Unit, type VoyageOptions, type VoyageState } from "@heylets/world";
import type { WorldRenderer } from "../../render/WorldRenderer";
import type { ShipBuild } from "../../render/shipHull";
import type { Burst } from "./bursts";
import { HEADING, REDUCED_MOTION, worldOf } from "./measures";

/** What the pieces of a voyage's scene share. */
export class Sea {
  readonly group = new THREE.Group();
  /** What is adrift, as drawn, by its number (adrift.ts). */
  readonly adrift = new Map<number, THREE.Object3D>();
  v: VoyageOptions | null = null;
  voyage: VoyageState | null = null;
  /** The page's clock when the voyage's time was last told, and whether it is running on (no fight, not over). */
  told = 0;
  running = false;
  /** Her hull and rig round the deck (hull.ts builds them), and where the middle of her deck is. */
  ship: ShipBuild | null = null;
  middle = new THREE.Vector3();
  /** How much way she seems to have on, easing up and down as she stands still for a fight and sails on. */
  way = 0;
  /** Who is about the map (heroes on deck, enemies on it or in the water): a sail in front of one of them, or of anything adrift, is seen through. */
  units: Unit[] = [];
  /** Her stations as they stand on the deck, by id (stations.ts). */
  readonly models = new Map<string, THREE.Object3D>();
  /** Spray where something met her hull, while it lasts. */
  private bursts: Burst[] = [];

  constructor(readonly renderer: WorldRenderer) {
    renderer.addObject(this.group);
  }

  /** Spray, splinters or fire, stepped each frame until it is spent. */
  throwUp(burst: Burst) {
    this.group.add(burst.group);
    this.bursts.push(burst);
  }

  burstsTick(dt: number) {
    this.bursts = this.bursts.filter((b) => b.step(dt) || (this.group.remove(b.group), false));
  }

  /** Time at sea now, as the rules reckon it: what the server last said, and what has run by here since. */
  now(): number {
    if (!this.voyage) return 0;
    return this.voyage.t + (this.running ? performance.now() - this.told : 0);
  }

  /** How far her bow is off her course now (radians, to starboard +): see HEADING. */
  turned = 0;
  /** Her bow brought round toward the way the helm is carrying her. */
  turn(dt: number) {
    this.turned += (this.heading() - this.turned) * Math.min(1, dt * HEADING.EASE);
  }
  private heading(): number {
    if (!this.voyage || REDUCED_MOTION) return 0;
    const at = this.now() + HEADING.LEAD;
    const across = (leeway(this.voyage.steers, at + 60) - leeway(this.voyage.steers, at - 60)) / 0.12;
    // A lane's turn eases in and out (drift.ts leeway): it carries her across fastest halfway, at 1.5 lanes over its time.
    const fastest = (1.5 * LANE) / (LANE_MS / 1000);
    return Math.max(-HEADING.MAX, Math.min(HEADING.MAX, (across / fastest) * HEADING.MAX));
  }
  /** Swing a world point round the middle of her deck by `by` (radians): the sea as it looks with her bow `by` off her course. */
  swing<T extends { x: number; z: number }>(p: T, by: number): T {
    if (by === 0) return p;
    const [dx, dz] = [p.x - this.middle.x, p.z - this.middle.z];
    const [c, s] = [Math.cos(by), Math.sin(by)];
    p.x = this.middle.x + dx * c + dz * s;
    p.z = this.middle.z - dx * s + dz * c;
    return p;
  }
  /** Where a point of the sea (in her frame) is drawn: swung round by her heading. */
  seaAt(at: { x: number; y: number }): { x: number; z: number } {
    return this.swing(worldOf(this.v!, at), this.turned);
  }

  /** Where a point of a gun's swivel is in the world (x outboard along the barrel, y up, from the top of its post). */
  onSwivel(station: Station, x: number, y: number): THREE.Vector3 {
    const swivel = this.models.get(station.id)?.userData.swivel as THREE.Object3D | undefined;
    if (!swivel) return new THREE.Vector3();
    swivel.updateWorldMatrix(true, false);
    return new THREE.Vector3(station.side * x, y, 0).applyMatrix4(swivel.matrixWorld);
  }

  /** Where a gun's muzzle is, in the world: out over the rail along its barrel, at its height. */
  muzzle(station: Station): THREE.Vector3 {
    if (station.kind === "cannon") {
      const model = this.models.get(station.id);
      const bore = model?.userData.bore as THREE.Object3D | undefined;
      if (bore && model?.userData.muzzle) return bore.localToWorld((model.userData.muzzle as THREE.Vector3).clone());
    }
    return this.onSwivel(station, 0.95, 0.16);
  }
}
