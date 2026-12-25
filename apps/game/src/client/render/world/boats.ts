// The boat under anyone afloat: the barrel or rowboat itself, how it carries them, their hands on its oars, and the wake it
// leaves. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it needs of the renderer as a
// BoatsHost. How a figure gets from place to place is motion.ts's.
import * as THREE from "three";
import { BoatWake, WAKE_STEP } from "../wake";
import { rowboatModel, ROWER_SEAT, BOAT_SCALE, shipOar, OARLOCKS, aimOar } from "../rowboat";
import { type Figure, SITTING_DROP } from "../figures";

/** How much bigger the floating barrel is drawn than its model is built: a barrel a hero can sit down in. */
const BARREL_SCALE = 1.6;
/** How far a hero sinks into it, sat down: to the chest, the rim about their middle. */
const BARREL_SIT = 0.3;

/** What a figure carries for its boat. */
export interface BoatedFigure {
  root: THREE.Group;
  figure: Figure;
  size: number;
  /** Which way it faces, about the vertical. */
  turn: number;
  /** How high it is off the ground this frame, of its step or its hop. */
  bob: number;
  lying: boolean;
  /** The rest of the way it is going. */
  path: THREE.Vector3[];
  /** Afloat: the boat under them, which kind it is, and how far it sits them down. */
  boat?: THREE.Group | null;
  boatKind?: "barrel" | "rowboat";
  sunk?: number;
  /** Holding a fishing rod: in a rowboat, the oars are shipped and the hands left for the rod. */
  rod?: boolean;
  /** At the oars: how far round the stroke is (radians), and where it has the hands, 0 (forward) to 1 (pulled in). */
  oarPhase?: number;
  oarPull?: number;
  /** Afloat: where its boat last left foam behind it (see BoatWake). */
  wakeAt?: { x: number; z: number };
}

/** What the boats need of the renderer. */
export interface BoatsHost {
  /** The render clock, in seconds. */
  clock(): number;
  /** What the ground is at a point of the world, and how high; null off the map. */
  groundAt(x: number, z: number): { biome: string; top: number } | null;
  /** What the boats are added to. */
  readonly group: THREE.Group;
}

export class Boats {
  constructor(private readonly host: BoatsHost) {}

  /** The foam left behind boats on the water. */
  readonly wake = new BoatWake();

  /** Give a unit its boat (made once), or take it away. */
  sync(unit: BoatedFigure, kind: "barrel" | "rowboat" | undefined) {
    if (unit.boatKind === kind) return;
    if (unit.boat) {
      this.host.group.remove(unit.boat);
      unit.boat.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      unit.boat = null;
    }
    unit.boatKind = kind;
    if (!kind) return;
    const g = new THREE.Group();
    if (kind === "barrel") {
      const wood = new THREE.MeshLambertMaterial({ color: "#7a5a3a" });
      const dark = new THREE.MeshLambertMaterial({ color: "#4a3322" });
      const iron = new THREE.MeshLambertMaterial({ color: "#5a5e66" });
      // Built at the size it was first drawn, then grown (BARREL_SCALE): big enough to sit down in.
      const barrel = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.34, 12), wood);
      body.position.y = 0.05;
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.01, 12), dark);
      top.position.y = 0.215;
      barrel.add(body, top);
      for (const y of [-0.04, 0.16]) {
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.012, 4, 16), iron);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = y;
        barrel.add(hoop);
      }
      barrel.scale.setScalar(BARREL_SCALE);
      g.add(barrel);
    } else {
      // A proper little rowboat (see rowboat.ts): its oars are put in the rower's hands by rideBoat.
      const boat = rowboatModel();
      g.add(boat.group);
      g.userData.oars = boat.oars;
    }
    g.visible = false;
    this.host.group.add(g);
    unit.boat = g;
  }

  /**
   * Whether a unit is sat at the oars of a rowboat afloat (a person, without a rod in hand), and so is to be
   * posed rowing: where its stroke is, 0 (reached forward) to 1 (pulled back), or undefined if not.
   */
  rowing(unit: BoatedFigure, p: THREE.Vector3, dt: number): number | undefined {
    if (unit.boatKind !== "rowboat" || unit.rod || unit.lying || this.host.groundAt(p.x, p.z)?.biome !== "water") return undefined;
    const moving = unit.path.length > 0;
    // Rowing, the stroke goes round steadily; at rest, the hands settle about half way and the oars lie still.
    if (moving) unit.oarPhase = ((unit.oarPhase ?? 0) + dt * 6.2) % (Math.PI * 2);
    const want = moving ? 0.5 - 0.5 * Math.cos(unit.oarPhase ?? 0) : 0.55;
    unit.oarPull = moving ? want : (unit.oarPull ?? want) + (want - (unit.oarPull ?? want)) * Math.min(1, dt * 4);
    return unit.oarPull;
  }

  /**
   * Afloat on a water hex: the boat bobs under the unit, sitting it down in it. A rowboat is turned the way its
   * rower faces, whichever way that is (walking, or looking toward the pointer), with its rowing seat under them;
   * each oar's handle is put in their fist and laid through its oarlock.
   */
  ride(id: string, unit: BoatedFigure, p: THREE.Vector3, dt: number) {
    const boat = unit.boat;
    if (!boat) return;
    const ground = this.host.groundAt(p.x, p.z);
    const afloat = ground?.biome === "water";
    boat.visible = afloat && unit.root.visible;
    if (!afloat) {
      unit.wakeAt = undefined;
      return;
    }
    const swell = Math.sin(this.host.clock() * 1.4 + p.x) * 0.025;
    if (unit.boatKind === "barrel") {
      boat.position.set(p.x, ground!.top + swell, p.z - 0.1);
      const moving = unit.path.length > 0;
      if (moving) {
        const to = unit.path[0];
        boat.rotation.y = Math.atan2(to.x - p.x, to.z - p.z);
      }
      boat.rotation.z = Math.sin(this.host.clock() * 1.1 + p.z) * 0.06;
      this.churnWake(id, unit, p.x, ground!.top, p.z, boat.rotation.y, 0.3 * BARREL_SCALE, 0.55 * BARREL_SCALE);
      // Sat down in it, to the chest.
      unit.sunk = BARREL_SIT - swell;
      p.y -= unit.sunk;
      return;
    }
    // A rowboat: turned with its rower, its seat under them.
    const turn = unit.turn;
    const sin = Math.sin(turn), cos = Math.cos(turn);
    const seatZ = ROWER_SEAT.z * BOAT_SCALE;
    boat.position.set(p.x - sin * seatZ, ground!.top + swell, p.z - cos * seatZ);
    boat.rotation.set(0, turn, Math.sin(this.host.clock() * 1.1 + p.z) * 0.05);
    this.churnWake(id, unit, boat.position.x, ground!.top, boat.position.z, turn, 0.62 * BOAT_SCALE, 1);
    // Seated on the thwart: the figure's origin as far below the seat as a seated figure's is.
    unit.sunk = SITTING_DROP * unit.size - ROWER_SEAT.y * BOAT_SCALE - swell;
    p.y -= unit.sunk;
    // No hop in a boat.
    unit.bob = 0;
    const oars = boat.userData.oars as [THREE.Group, THREE.Group] | undefined;
    if (!oars) return;
    const hands = unit.oarPull !== undefined && !unit.rod && !unit.lying ? unit.figure.hands() : null;
    if (!hands) {
      oars.forEach((oar, i) => shipOar(oar, OARLOCKS[i]));
      return;
    }
    // Where the fists are now, in the boat model's own units: the figure and the boat brought up to date first.
    unit.root.updateMatrixWorld(true);
    boat.updateMatrixWorld(true);
    const fist = new THREE.Vector3();
    // The left hand takes the left oar (hands are right then left; the oarlocks left then right).
    [hands[1], hands[0]].forEach((hand, i) => {
      hand.getWorldPosition(fist);
      oars[i].parent!.worldToLocal(fist);
      aimOar(oars[i], fist, OARLOCKS[i]);
    });
  }

  /**
   * A boat moving on the water lays its wake at its stern, `back` behind the point `x, z` it turns about, each
   * time it has gone another WAKE_STEP. A boat sitting still lays none, and what it left behind narrows away.
   */
  private churnWake(id: string, unit: BoatedFigure, x: number, top: number, z: number, yaw: number, back: number, size: number) {
    const last = unit.wakeAt;
    if (!last) {
      unit.wakeAt = { x, z };
      return;
    }
    if (Math.hypot(x - last.x, z - last.z) < WAKE_STEP * size) return;
    unit.wakeAt = { x, z };
    if (!unit.root.visible) return;
    this.wake.lay(id, x - Math.sin(yaw) * back, top, z - Math.cos(yaw) * back, yaw, size, this.host.clock());
  }
}
