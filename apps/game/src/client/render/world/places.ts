// The places on a map as they are drawn (a hut, a well, a chest, the pub's tables): each one's model stood on its hex, and
// what moves in them (lids, bells, crates rocking, glints, the lanterns over the tables). A part of WorldRenderer (see "The
// renderer's parts" in the README): it is given what it needs of the renderer as a PlacesHost, and the renderer keeps the
// public methods. How each kind's model is made is in render/places.
import * as THREE from "three";
import type { Poi } from "@heylets/world";
import type { RenderState } from "../WorldRenderer";
import type { HexPos } from "@heylets/core";
import { Ground } from "./ground";
import { Ambience, type BuildingGlow } from "../ambience";
import { type LivePart, placeKit } from "../places/kit";
import { TableLamps, LAMP_TABLES } from "../tableLamps";
import { sharedShape, restingLid, LID_OPEN, crateMiddle, chestMouth } from "../caveProps";
import { bedsSig } from "../places/garden";
import { type Standing, setWaterStanding } from "../water";
import { hexToWorld, placeOf, yawOf, UP } from "../places/placing";
import { flamesIn } from "../torchFlame";
import { noise } from "./hexes";
import { PLACE_MODELS } from "../places";
import { inkBuilding } from "../places/ink";
import { WIND_DIR, gustAt } from "../wind";
import { waveFlag } from "../flag";

/** The places that are buildings: inked round with a dark line, like the people, so a hero and the house behind them are drawn alike. */
const BUILDINGS = new Set<Poi["kind"]>(["plot", "pub", "shop", "works", "lighthouse", "apothecary", "smithy", "galley", "chartmaker", "fishing"]);

/** A crew member's plot in the Harbor, at each stage: for sale, a building site, a hut. */
const HUT_KINDS = new Set<Poi["kind"]>(["lot", "site", "plot"]);

/** What the places need of the renderer. */
export interface PlacesHost {
  state(): RenderState | null;
  /** The render clock, in seconds. */
  clock(): number;
  /** The player asked for less motion. */
  still(): boolean;
  /** The middle of a hex's top, in the world. */
  standAt(pos: HexPos): THREE.Vector3;
  readonly ground: Ground;
  ambience(): Ambience;
  /** Every flame on the map, which burns brighter by night. */
  readonly flames: Set<THREE.Object3D>;
}

export class Places {
  constructor(private readonly host: PlacesHost) {}

  readonly group = new THREE.Group();
  /** The parts of the places that move by themselves (the Harbor's fountain, the ship on the swell): each is turned every frame, and put away when the places are rebuilt. */
  private liveParts: LivePart[] = [];
  /** The lanterns over the pub's game tables. Hung in `group`, and rebuilt with it. */
  readonly tableLamps = new TableLamps();
  /** What the places standing now were built from: when it is the same, they are left as they are. */
  private builtFrom = "";
  /** The top middle of each place's model, in the world, measured when first asked for (topOf). */
  private tops = new Map<string, THREE.Vector3>();
  /** Chests being thrown open, by poi id: when the lid began to swing (on the render clock). */
  private lidsSwinging = new Map<string, number>();
  /** Crates rocking from a blow, by poi id: when it landed, and how hard. */
  private shakes = new Map<string, { at: number; by: number }>();
  /** Alarm bells being rung, by poi id: when the ringing began (on the render clock). */
  private bellsRinging = new Map<string, number>();
  /** Glints on the places that twinkle (a chest not yet opened). Gathered as the places are built. */
  private twinkles: THREE.Object3D[] = [];

  /** Move the lantern over a pub game table across to the seated table that takes its place (0 the room's, 1 the seated one). */
  slideTableLamp(id: string, k: number) {
    this.tableLamps.slide(id, k);
  }

  /** Flare the lantern over a pub game table up by `amount` (0.3 a lift, 1 or more a blaze), settling over about `fade` seconds. */
  flareTableLamp(id: string, amount: number, fade = 1) {
    this.tableLamps.flare(id, amount, fade);
  }

  /** A point of interest's model, by id: for a title hung over it, a glow round it, or a game that hides it and stands its own there (a pub table). */
  object(id: string): THREE.Object3D | undefined {
    return this.group.children.find((g) => g.userData.poiId === id);
  }

  /** The shapes that are the models' own: not the lanterns', nor any that are shared. */
  private shapes(): Set<THREE.BufferGeometry> {
    const shapes = new Set<THREE.BufferGeometry>();
    for (const model of this.group.children) {
      if (model === this.tableLamps.group) continue;
      model.traverse((o) => {
        if ((o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points) && !sharedShape(o.geometry)) shapes.add(o.geometry);
      });
    }
    return shapes;
  }

  /** The top middle of a place's model, in the world. Null for a model with nothing in it. */
  topOf(id: string, model: THREE.Object3D): THREE.Vector3 | null {
    let top = this.tops.get(id);
    if (!top) {
      const box = new THREE.Box3().setFromObject(model);
      if (box.isEmpty()) return null;
      top = new THREE.Vector3((box.min.x + box.max.x) / 2, box.max.y, (box.min.z + box.max.z) / 2);
      this.tops.set(id, top);
    }
    return top;
  }

  /** Stand every place on the map, if anything about them has changed. */
  build(state: RenderState) {
    const sig = state.map.pois.map((p) => `${p.id}:${p.cleared}:${p.tier ?? ""}:${p.roof ?? ""}:${p.fill ?? ""}:${p.hp ?? ""}:${p.shut ? 1 : ""}:${bedsSig(p.beds)}`).join("|");
    if (sig === this.builtFrom) return;
    this.builtFrom = sig;
    // The old models' shapes are to go with them: the renderer holds a shape's buffers until told it is done with.
    // Not the lanterns' (put away below), a sprite's (three's own, one for every sprite), or the chests' and crates'
    // shared ones (caveProps.ts). They are let go once the new models stand, less any of them those use again.
    // (Their materials are left to be collected: disposing the last of a kind would have its shader compiled again.)
    const oldShapes = this.shapes();
    this.group.clear();
    for (const part of this.liveParts) part.dispose();
    this.liveParts = [];
    this.tops.clear();
    this.twinkles = [];
    this.tableLamps.clear();
    this.group.add(this.tableLamps.group);
    // What stands in the water, for the fancy sea to foam round. Each model sits a little back from its hex's middle.
    const standing: Standing[] = [];
    for (const poi of state.map.pois) {
      const { x, z } = hexToWorld(poi.pos);
      const { scale, back } = placeOf(poi, state.far);
      /** Something in the model, by where it is modelled: where it stands in the world, and how big. */
      const stands = (mx: number, mz: number, half: number, radius: number) => standing.push({ x: x + mx * scale, z: z + mz * scale - back, half: half * scale, radius: radius * scale });
      if (poi.kind === "rocks") stands(-0.05, 0.08, 0.25, 0.5);
      else if (poi.kind === "wreck") stands(0.2, 0.08, 0.75, 0.45);
    }
    setWaterStanding(standing);
    /** Chimney tops, which the ambience draws smoke from. */
    const stacks: THREE.Vector3[] = [];
    /** A lighthouse's lantern, which the ambience turns a beam from. */
    let beacon: THREE.Vector3 | null = null;
    let beaconScale = 1;
    let shine: THREE.ShaderMaterial | undefined;
    /** Buildings' lit windows and lanterns, and the panes that warm at dusk. */
    const glows: BuildingGlow[] = [];
    const panes: THREE.MeshBasicMaterial[] = [];
    /** Glowing mushrooms in the caverns, which light the rock round them until they are picked. */
    const patches: { id: string; at: THREE.Vector3; on: boolean }[] = [];
    for (const poi of state.map.pois) {
      const g = this.model(poi);
      g.userData.poiId = poi.id;
      // Any real flame in it (a torch by the caverns' entrance) flickers with the rest.
      for (const f of flamesIn(g)) this.host.flames.add(f);
      const at = this.host.standAt(poi.pos);
      const { scale, back, turn = 0 } = placeOf(poi, state.far);
      if (BUILDINGS.has(poi.kind)) inkBuilding(g, scale);
      // A building turned to front a road (see `facing`) is turned about its door: it stands back from the door
      // the way it faces away from it.
      // A hut is not set out with a surveyor's chain: each stands a few degrees askew of its lane, its own way
      // (the same for a plot staked out, its building site and the hut that goes up on it).
      // (In the Harbor the huts stand in a row along one lane, their fences in line: there it is hardly a degree or two.)
      const askew = HUT_KINDS.has(poi.kind) ? (noise(poi.pos.q, poi.pos.r, 77) - 0.5) * (this.host.ground.mapCode === "harbor" ? 0.05 : 0.3) : 0;
      const yaw = yawOf((poi.facing ?? 0) + turn) + askew;
      const behind = new THREE.Vector3(0, 0, -back).applyAxisAngle(UP, yaw);
      g.position.set(at.x + behind.x, at.y, at.z + behind.z);
      g.rotation.y = yaw;
      g.scale.setScalar(scale);
      // A building bigger than its hex is pointed at as a whole: anywhere on it means its door. So is a hut's herb
      // garden once its hut stands (it lies across the corner of the doorstep, and pointing at it means the garden,
      // not the hut nor the ground under it).
      if (scale > 1 || (poi.kind === "garden" && poi.beds)) g.userData.door = poi.pos;
      g.traverse((o) => {
        // A glow is light, not a solid: it neither casts nor takes a shadow.
        if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = !o.userData.glow && !o.userData.ink;
        if (o.userData.twinkle !== undefined) this.twinkles.push(o);
      });
      this.group.add(g);
      // A game table in a room (the pub's): a lantern hung over it.
      if (state.indoors && LAMP_TABLES.has(poi.kind)) this.tableLamps.hang(poi.id, poi.pos, at);
      /** A point in the model, out in the world. */
      const out = (p: THREE.Vector3) => p.clone().multiplyScalar(scale).applyAxisAngle(UP, yaw).add(g.position);
      if (g.userData.smoke) stacks.push(out(g.userData.smoke as THREE.Vector3));
      if (g.userData.beacon) {
        beacon = out(g.userData.beacon as THREE.Vector3);
        beaconScale = scale;
        shine = g.userData.shine as THREE.ShaderMaterial | undefined;
      }
      for (const glow of (g.userData.glows as BuildingGlow[] | undefined) ?? []) glows.push({ ...glow, pos: out(glow.pos), size: glow.size * scale });
      if (g.userData.glowAt) patches.push({ id: poi.id, at: out(g.userData.glowAt as THREE.Vector3), on: !poi.cleared });
      panes.push(...((g.userData.panes as THREE.MeshBasicMaterial[] | undefined) ?? []));
    }
    this.group.traverse((o) => {
      const shape = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
      if (shape) oldShapes.delete(shape);
    });
    for (const shape of oldShapes) shape.dispose();
    // The town's own lamps and fires (townDressing.ts) come up at dusk with the buildings'.
    if (this.host.ground.townDressing) glows.push(...this.host.ground.townDressing.glows);
    this.host.ambience().setTableLamps(this.tableLamps.lights());
    this.host.ambience().setSmoke(stacks);
    this.host.ambience().setBeacon(beacon, beaconScale, shine);
    this.host.ambience().setGlows(glows, panes);
    this.host.ambience().setGlowcaps(patches);
    // The sea breaks around rocks standing out of it, and the wreck on them.
    this.host.ambience().setSeaRocks(state.map.pois.filter((p) => p.kind === "rocks" || p.kind === "wreck").map((p) => this.host.standAt(p.pos)));
  }

  /**
   * A point out in the world, in the space of `poi`'s model (as the loop over places sets each model down: moved
   * back, turned to face, and scaled).
   */
  private inModel(poi: Poi, x: number, z: number): THREE.Vector2 {
    const { scale, back, turn = 0 } = placeOf(poi, this.host.state()?.far);
    const yaw = yawOf((poi.facing ?? 0) + turn);
    const at = hexToWorld(poi.pos);
    const behind = new THREE.Vector3(0, 0, -back).applyAxisAngle(UP, yaw);
    const p = new THREE.Vector3(x - at.x - behind.x, 0, z - at.z - behind.z).applyAxisAngle(UP, -yaw).divideScalar(scale);
    return new THREE.Vector2(p.x, p.z);
  }

  /**
   * A place's model. Each kind's is built by its own function in render/places (index.ts there lists them, and
   * says how to add one), with a kit of what it may ask of the renderer. A kind with no model is an empty group.
   */
  private model(poi: Poi): THREE.Group {
    const g = new THREE.Group();
    const kit = placeKit(g, {
      sceneKind: this.host.state()?.kind,
      mapCode: this.host.ground.mapCode,
      map: this.host.state()?.map,
      lidNow: (chest) => this.lidNow(chest),
      inModel: (place, x, z) => this.inModel(place, x, z),
      townLidAt: this.chestLid.at,
      townLidThrown: Places.TOWN_LID,
      groundAt: (place, pos) => {
        const at = hexToWorld(pos);
        const flat = this.inModel(place, at.x, at.z);
        return new THREE.Vector3(flat.x, (this.host.standAt(pos).y - this.host.standAt(place.pos).y) / placeOf(place, this.host.state()?.far).scale, flat.y);
      },
      live: this.liveParts,
    });
    PLACE_MODELS.get(poi.kind)?.(poi, kit);
    return g;
  }

  // ---------- chests and crates moving ----------

  /** How long a chest's lid takes to swing open, in seconds. */
  private static readonly LID_SWING = 0.5;
  /** How far back the town chest's lid is thrown when it is open, in radians about its hinges. */
  private static readonly TOWN_LID = -1.9;
  /** The town chest's lid: whether it is meant to be open, how far open it is now (0 shut, 1 thrown back), and how fast it is swinging. */
  private chestLid = { open: false, at: 0, speed: 0, seen: 0 };
  /** Scratch: where the town chest's pennant is, for the gust on it. */
  private flagAt = new THREE.Vector3();
  private flagTurn = new THREE.Quaternion();

  /** Open the town chest's lid, or shut it: it swings on a spring, a little past where it is going and back. */
  setChestOpen(open: boolean) {
    this.chestLid.open = open;
  }

  /** A chest's lid now: swinging open (eased, with a little bounce as it hits the end of its hinge), or at rest. */
  private lidNow(poi: Poi): number {
    const start = this.lidsSwinging.get(poi.id);
    if (start === undefined) return restingLid(poi);
    const t = Math.min(1, Math.max(0, (this.host.clock() - start) / Places.LID_SWING));
    // Ease out with an overshoot: it is flung back, knocks against its stop and settles.
    const c = 2.2;
    const k = 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
    const from = restingLid({ ...poi, cleared: false });
    return from + (LID_OPEN - from) * k;
  }

  /** A chest is opened: its lid swings back over half a second. */
  openChest(poiId: string) {
    this.lidsSwinging.set(poiId, this.host.clock());
  }

  /** How long an alarm bell swings once rung, in seconds. */
  static readonly BELL_SWING = 2;

  /** An alarm bell is rung: it swings hard back and forth, dying away to hang askew. */
  ringBell(poiId: string) {
    this.bellsRinging.set(poiId, this.host.clock());
  }

  /** A crate takes a blow: it rocks and jolts, `by` hard (1 a good hit). */
  shake(poiId: string, by = 1) {
    this.shakes.set(poiId, { at: this.host.clock(), by });
  }

  /** A point in a place's model (caveProps' chestMouth, crateMiddle), out in the world. Null if it is not drawn. */
  point(poiId: string, local: THREE.Vector3): THREE.Vector3 | null {
    const g = this.object(poiId);
    if (!g) return null;
    g.updateWorldMatrix(true, false);
    return g.localToWorld(local.clone());
  }

  /** Where the middle of a chest's opening or a crate is, in the world: for what spills or flies out of it. */
  spot(poi: Poi): THREE.Vector3 | null {
    return this.point(poi.id, poi.kind === "crate" ? crateMiddle(poi) : chestMouth(poi));
  }

  /** Build every model again when next asked to, though the places on the map are the same. */
  stale() {
    this.builtFrom = "";
  }

  /** Let go of the models, their moving parts and the lanterns. */
  dispose() {
    for (const shape of this.shapes()) shape.dispose();
    for (const part of this.liveParts) part.dispose();
    this.liveParts = [];
    this.tableLamps.clear();
    this.group.clear();
  }

  /** Each frame: lids swinging, crates rocking, glints twinkling, the town chest's pennant flying. */
  step() {
    for (const part of this.liveParts) part.update(this.host.clock(), this.host.ambience().night);
    const flag = this.object("townchest")?.userData.flag as THREE.Mesh | undefined;
    if (flag) {
      // Streamed out downwind, the way the wisps go, however the chest is turned: the wind brought into the
      // chest's own frame, and the cloth (which runs out along -x) turned about the pole to point along it.
      flag.parent!.getWorldQuaternion(this.flagTurn).invert();
      const way = this.flagAt.set(WIND_DIR.x, 0, WIND_DIR.z).applyQuaternion(this.flagTurn);
      flag.rotation.y = Math.atan2(way.z, -way.x);
    }
    if (flag && !this.host.still()) {
      flag.getWorldPosition(this.flagAt);
      // Always a breeze off the sea, and harder as a gust goes by (when the wind is drawn at all).
      waveFlag(flag.geometry, this.host.clock(), 0.45 + gustAt(this.flagAt.x, this.flagAt.z));
    }
    {
      // The town chest's lid, sprung toward open or shut. Opening it is flung; shutting it is let fall and thuds home.
      const lid = this.chestLid;
      const dt = Math.min(0.05, Math.max(0, this.host.clock() - lid.seen));
      lid.seen = this.host.clock();
      const goal = lid.open ? 1 : 0;
      if (lid.at !== goal || lid.speed !== 0) {
        lid.speed += ((goal - lid.at) * (lid.open ? 150 : 90) - lid.speed * (lid.open ? 13 : 9)) * dt;
        lid.at += lid.speed * dt;
        // It cannot swing down through the chest: it lands on the rim and stops.
        if (lid.at < 0) [lid.at, lid.speed] = [0, 0];
        if (Math.abs(goal - lid.at) < 0.001 && Math.abs(lid.speed) < 0.01) [lid.at, lid.speed] = [goal, 0];
        const model = this.object("townchest")?.userData.townLid as THREE.Object3D | undefined;
        if (model) model.rotation.x = Places.TOWN_LID * lid.at;
        // What is in it lights the air over it as the lid goes back.
        const shine = this.object("townchest")?.userData.townShine as THREE.MeshBasicMaterial | undefined;
        if (shine) shine.opacity = 0.5 * Math.max(0, Math.min(1, lid.at));
      }
    }
    for (const [id, start] of this.lidsSwinging) {
      const lid = this.object(id)?.userData.lid as THREE.Object3D | undefined;
      const poi = this.host.state()?.map.pois.find((p) => p.id === id);
      if (lid && poi) lid.rotation.x = this.lidNow({ ...poi, cleared: true });
      if (this.host.clock() - start > Places.LID_SWING) this.lidsSwinging.delete(id);
    }
    for (const [id, shake] of this.shakes) {
      const body = this.object(id)?.userData.body as THREE.Object3D | undefined;
      const t = (this.host.clock() - shake.at) / 0.35;
      if (body) {
        // A jolt that dies away: rocked side to side and lifted off the ground a moment.
        const k = t < 1 ? (1 - t) ** 2 * shake.by : 0;
        body.rotation.x = Math.sin(t * 22) * 0.09 * k;
        body.rotation.z = (body.userData.lean ??= body.rotation.z) + Math.sin(t * 17 + 1) * 0.12 * k;
        body.position.y = Math.abs(Math.sin(t * 9)) * 0.06 * k;
      }
      if (t >= 1) this.shakes.delete(id);
    }
    for (const [id, start] of this.bellsRinging) {
      const hung = this.object(id)?.userData.hung as THREE.Object3D | undefined;
      const age = this.host.clock() - start;
      const k = Math.min(1, age / Places.BELL_SWING);
      // A wide swing that dies away, back to hanging straight down; set exactly there as it ends.
      if (hung) hung.rotation.z = k >= 1 ? 0 : 1.1 * (1 - k) ** 1.4 * Math.sin(age * 11);
      if (k >= 1) this.bellsRinging.delete(id);
    }
    for (const o of this.twinkles) {
      const phase = o.userData.twinkle as number;
      // Mostly a faint point, flaring now and then, each on its own beat.
      const beat = Math.sin(this.host.clock() * 2.3 + phase);
      const flare = Math.max(0, beat) ** 6;
      o.scale.setScalar((o.userData.size as number) * (0.35 + flare * 1.6));
      o.rotation.y = this.host.clock() * 1.5 + phase;
    }
  }
}
