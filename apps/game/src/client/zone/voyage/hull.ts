// Her hull, rig and stations round the map's deck: built once, then kept under way (foam, wake, canvas, whoever has the
// wheel), and holed when something strikes her.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { DECK_MARGIN, onDeck, onQuarterdeck, shipFrame, stationsOn, type VoyageOptions } from "@heylets/world";
import { buildShip, hullSpec, sway } from "../../render/shipHull";
import { BoatWake } from "../../render/wake";
import { BOAT_PAINT, beam } from "../../render/rowboat";
import { BowWave } from "../../render/bowWave";
import { warmHold } from "../../render/holdStage";
import { audio } from "../../audio/engine";
import { hullSpray, splinters } from "./bursts";
import { DECK_TOP, HEADING, REDUCED_MOTION, ROCK_JOLT, SEA_TOP, SQRT3, WAY, deckTop, worldOf } from "./measures";
import type { Sea } from "./sea";
import { stationModel } from "./stations";

/** How often her wake is laid, in seconds. */
const WAKE_EVERY = 0.09;
/** A sail between the camera and a figure on deck is faded to this, and how fast it fades (a share a second). */
const SAIL_SEE_THROUGH = 0.22;
const SAIL_FADE_RATE = 5;
/**
 * How near the camera comes to her nearest mast before her rig (masts, spars, rigging) and all her canvas begin to
 * fade, and how near before they are as faded as they go: close in, they stand between the camera and the deck.
 */
const RIG_FADE_FROM = 17;
const RIG_FADE_TO = 10;
/** How see-through her rig goes, close in. */
const RIG_SEE_THROUGH = 0.2;
/** Where whoever takes the helm stands, aft of the wheel (world units). */
const HELM_STAND = 0.5;
/** How heavy a sea (a slap's strength, 0 to 1) throws spray up her sides. */
const SPRAY_FROM = 0.3;
/** How far out from her side, over the water, raiders spring from to come over her rail. */
const BOARD_FROM = 0.45;
/** How much further out than usual the view stays sharp and clear at sea (WorldRenderer.setViewDepth). TUNING. */
const SEA_VIEW_DEPTH = 3;
/** How far the wheel spins for each radian she turns. */
const HELM_SPIN = 6;

/** The ship herself. */
export class Hull {
  constructor(private readonly sea: Sea) {
    sea.group.add(this.wake.group);
  }

  private bow: BowWave | null = null;
  private readonly lantern = new THREE.PointLight("#ffc46b", 0, 9, 1.6);
  private readonly wake = new BoatWake();
  private laid = -Infinity;
  /** How see-through her rig is now, easing toward what the camera's distance asks. */
  private rigAlpha = 1;
  private readonly corner = new THREE.Vector3();
  private readonly box = new THREE.Box2();

  /**
   * Build her round the map's deck: the hull and rig (drawn for the deck's size, as the Harbor draws her), the foam
   * at her bow, and her stations stood against the rail.
   */
  dress(v: VoyageOptions) {
    // The middle of the deck as the map lays it: its rows staggered half a hex, squared off half a hex past its
    // outermost hexes (roomedges.ts), so halfway between its outermost hexes' middles both ways.
    const [lo, hi] = [new THREE.Vector2(Infinity, Infinity), new THREE.Vector2(-Infinity, -Infinity)];
    for (let r = DECK_MARGIN; r < DECK_MARGIN + v.deck.rows; r++) {
      for (let c = DECK_MARGIN; c < DECK_MARGIN + v.deck.cols; c++) {
        const at = new THREE.Vector2((c - Math.floor(r / 2) + r / 2) * SQRT3, r * 1.5);
        lo.min(at);
        hi.max(at);
      }
    }
    this.sea.middle.set((lo.x + hi.x) / 2, SEA_TOP, (lo.y + hi.y) / 2);
    const spec = hullSpec(v.deck, { plan: 1, freeboard: DECK_TOP - SEA_TOP });
    const ship = buildShip(spec, { open: true, sails: "set" });
    // Her bow is toward the map's first row (-z): she is turned about.
    ship.group.position.copy(this.sea.middle);
    ship.group.rotation.y = Math.PI;
    // Her rig fades when the camera comes close (see `sail`), so its materials are drawn see-through from the start.
    ship.rig.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).transparent = true;
    });
    for (const sail of ship.sails) {
      // Each sail fades on its own: drawn after the deck and the figures on it.
      sail.renderOrder = 2;
      sail.userData.alpha = 1;
      sail.geometry.computeBoundingBox();
    }
    this.bow = new BowWave({ sideAt: (z) => ship.lines.sideAt(z, 0), stem: ship.lines.fore - 0.05, length: (ship.lines.fore - ship.lines.aft) * 0.55, wide: 0.75 });
    ship.group.add(this.bow.group);
    // The foam at her bow and her wake ride the swell, as the sea under them does.
    this.sea.renderer.rideSea(this.bow.group);
    this.sea.renderer.rideSea(this.wake.material);
    this.sea.group.add(ship.group);
    this.sea.ship = ship;
    // Seen in the water under her, with fancy graphics on.
    this.sea.renderer.setMirror([ship.group], SEA_TOP);
    // What comes down on her is seen sharp from far off: a powder keg in her lane, a raft.
    this.sea.renderer.setViewDepth(SEA_VIEW_DEPTH);
    // Her stern lantern casts a warm light round the stern and the helm, brighter as night comes on (see `sail`).
    if (ship.lantern) {
      this.lantern.position.copy(ship.lantern);
      ship.group.add(this.lantern);
    }
    // The water hexes her hull covers (beside the deck, under her bow and stern) are decked over: whatever comes up
    // there (a squid surfacing against her side) is aboard, standing on her deck, not bobbing in the sea.
    // Heavy seas striking her: spray up her bows, both sides, and further aft the heavier it is.
    this.sea.renderer.setSeaSlap((_bow, strength) => {
      if (strength < SPRAY_FROM || REDUCED_MOTION) return;
      for (const side of [-1, 1] as const) {
        if (Math.random() > 0.35 + strength) continue;
        const along = ship.lines.fore * (0.25 + Math.random() * 0.6) - (strength > 0.7 ? Math.random() * ship.lines.fore : 0);
        const at = new THREE.Vector3(this.sea.middle.x + side * (ship.lines.sideAt(along, 0.05) + 0.05), SEA_TOP + 0.15, this.sea.middle.z - along);
        const spray = hullSpray(at, new THREE.Vector3(side, 0, 0), strength);
        this.sea.throwUp(spray);
      }
    });
    this.sea.renderer.setDecked((x, z) => {
      const along = this.sea.middle.z - z;
      if (along < ship.lines.aft || along > ship.lines.fore) return null;
      const station = ship.lines.at(along);
      return Math.abs(x - this.sea.middle.x) <= ship.lines.sideAt(along, station.level) ? SEA_TOP + station.level : null;
    });

    this.quarterRail(v);
    // The hold's look made ready now, out of sight, so going below the first time does not wait on it.
    const warm = warmHold(this.sea.group);
    setTimeout(() => this.sea.group.remove(warm), 4000);

    // Her stations, stood on the deck where their hexes are. A gun is set against her rail on its own side, with its
    // muzzle out over it (wherever on that side its hex lies: the rows are staggered), and the cannon's barrel run
    // out through a port in her side.
    const inboard = spec.deck.half;
    const dark = new THREE.MeshLambertMaterial({ color: "#211b17", flatShading: true });
    // Each station is worked by standing at it: pointing at it lights it up, and a click walks there (ZoneView).
    const stands: { id: string; root: THREE.Object3D; at: HexPos }[] = [];
    for (const station of stationsOn(v)) {
      const model = stationModel(station);
      const at = worldOf(v, shipFrame(v, station.pos));
      // The wheel stands on her centre line (whoever takes it stands on its hex, just to one side of it); a gun is set
      // against the rail on its own side.
      model.position.x = station.side === 0 ? this.sea.middle.x : this.sea.middle.x + station.side * (inboard - (station.kind === "cannon" ? 0.32 : 0.4));
      model.position.z = at.z;
      model.position.y = deckTop(v, station.pos);
      this.sea.group.add(model);
      stands.push({ id: station.id, root: model, at: station.pos });
      this.sea.models.set(station.id, model);
      if (station.kind === "cannon") {
        const z = this.sea.middle.z - at.z;
        const port = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.3, 0.38), dark);
        // (In her own frame, turned about: her starboard is -x there.)
        port.position.set(-station.side * (ship.lines.sideAt(z, DECK_TOP - SEA_TOP + 0.33) + 0.01), DECK_TOP - SEA_TOP + 0.33, z);
        ship.group.add(port);
      }
    }
    this.sea.renderer.setStandPicks(stands);
  }

  /**
   * A rail along the break of her raised deck aft, following the hexes' edges where it stands over the main deck:
   * turned posts and a cap, open in the middle where the step up is.
   */
  private quarterRail(v: VoyageOptions) {
    const timber = new THREE.MeshLambertMaterial({ color: BOAT_PAINT.timber, flatShading: true });
    const pale = new THREE.MeshLambertMaterial({ color: "#d9c59a", flatShading: true });
    const last = DECK_MARGIN + v.deck.rows - 1;
    const top = deckTop(v, { q: DECK_MARGIN - Math.floor(last / 2), r: last });
    const lower = (p: HexPos) => onDeck(v, p) && !onQuarterdeck(v, p);
    // The column the step up is in: the helm's.
    const helm = stationsOn(v).find((s) => s.kind === "helm");
    const gap = helm ? (helm.pos.q + helm.pos.r / 2) * SQRT3 : this.sea.middle.x;
    const rail = new THREE.Group();
    const put = (geo: THREE.BufferGeometry, look: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geo, look);
      mesh.position.set(x, y, z);
      rail.add(mesh);
    };
    for (let r = DECK_MARGIN; r < DECK_MARGIN + v.deck.rows; r++) {
      for (let c = DECK_MARGIN; c < DECK_MARGIN + v.deck.cols; c++) {
        const t = { q: c - Math.floor(r / 2), r };
        if (!onQuarterdeck(v, t)) continue;
        const x = (t.q + t.r / 2) * SQRT3;
        const z = t.r * 1.5;
        if (Math.abs(x - gap) < 0.5) continue;
        // Its two fore edges, toward the rows ahead: from its fore point to each upper corner.
        for (const [dq, sx] of [[0, -1], [1, 1]] as const) {
          if (!lower({ q: t.q + dq, r: t.r - 1 })) continue;
          const a = new THREE.Vector3(x, top, z - 1);
          const b = new THREE.Vector3(x + (sx * SQRT3) / 2, top, z - 0.5);
          for (const p of [a, b]) put(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 6), pale, p.x, top + 0.17, p.z);
          const mid = a.clone().lerp(b, 0.5);
          put(new THREE.CylinderGeometry(0.035, 0.045, 0.34, 6), pale, mid.x, top + 0.17, mid.z);
          rail.add(beam(a.clone().setY(top + 0.36), b.clone().setY(top + 0.36), 0.08, 0.05, timber));
        }
      }
    }
    this.sea.group.add(rail);
  }

  /**
   * Whoever stands at the helm while she sails takes the wheel: their weapon put away, both hands on its spokes,
   * stood behind it facing her bow. The wheel turns with her heading as she comes round into a lane.
   */
  private helmsmen = new Set<string>();
  helmTick() {
    if (!this.sea.v) return;
    const helm = stationsOn(this.sea.v).find((s) => s.kind === "helm");
    const model = helm && this.sea.models.get(helm.id);
    if (!helm || !model) return;
    (model.userData.wheel as THREE.Object3D | undefined)?.rotation.set(0, 0, -this.sea.turned * HELM_SPIN);
    const at = this.sea.running ? this.sea.units.filter((u) => !u.down && u.side === "hero" && u.pos.q === helm.pos.q && u.pos.r === helm.pos.r) : [];
    const now = new Set(at.map((u) => u.id));
    for (const id of this.helmsmen) if (!now.has(id)) this.sea.renderer.setManning(id, null);
    // (Her bow is toward -z: behind the wheel is +z of it.)
    for (const id of now) this.sea.renderer.setManning(id, { at: new THREE.Vector3(model.position.x, model.position.y, model.position.z + HELM_STAND), face: Math.PI });
    this.helmsmen = now;
  }

  /**
   * A rock stove into her side by `at` (where it was in the water): the view jolts, timbers crack, and planks and
   * splinters burst off her hull where it struck.
   */
  holed(at: THREE.Vector3) {
    const ship = this.sea.ship;
    if (!ship) return;
    this.sea.renderer.shake(ROCK_JOLT.by, ROCK_JOLT.seconds);
    const where = { x: at.x, z: at.z };
    audio.play(["zone.crate_break"], { at: where, gainDb: 6 });
    // The spot on her side nearest it (her own frame is turned about: along her is the map's -z from her middle).
    const along = Math.max(ship.lines.aft + 0.3, Math.min(ship.lines.fore - 0.3, this.sea.middle.z - at.z));
    const side = at.x >= this.sea.middle.x ? 1 : -1;
    const high = (DECK_TOP - SEA_TOP) * 0.55;
    const x = this.sea.middle.x + side * ship.lines.sideAt(along, high);
    const hit = new THREE.Vector3(x, SEA_TOP + high, this.sea.middle.z - along);
    const burst = splinters(hit, new THREE.Vector3(side, 0, 0));
    this.sea.throwUp(burst);
  }

  /** Where someone coming aboard to land at `lands` springs from: her side abreast of it, low by the water. */
  overTheRail(lands: THREE.Vector3): THREE.Vector3 {
    const ship = this.sea.ship;
    if (!ship) return lands.clone();
    const along = Math.max(ship.lines.aft + 0.3, Math.min(ship.lines.fore - 0.3, this.sea.middle.z - lands.z));
    const side = lands.x >= this.sea.middle.x ? 1 : -1;
    return new THREE.Vector3(this.sea.middle.x + side * (ship.lines.sideAt(along, 0.05) + BOARD_FROM), SEA_TOP + 0.1, lands.z);
  }

  /**
   * Her canvas, her foam and her wake, each frame. The deck never moves (the map's hexes are picked where they lie),
   * so it is these that say she is under way: sails drawing, foam at the bow, a wake running astern at the pace the
   * sea goes by. In a fight, or once she is through, she has way off her and they ease away.
   */
  sail(clock: number, dt: number, camera: THREE.PerspectiveCamera) {
    const ship = this.sea.ship;
    if (!ship) return;
    const still = REDUCED_MOTION;
    this.sea.way += ((this.sea.running ? 1 : 0) - this.sea.way) * Math.min(1, dt * 1.5);
    // The sea's waves run astern as fast as she goes, and each slaps her bow (astern is +z, so her bow is toward -z).
    // Heeled into the turn (her own frame is turned about: her starboard, the map's +x, is her -x): her masts and
    // canvas only, since her deck boards under the map's tiles would come up through them on the low side.
    const heel = (this.sea.turned / HEADING.MAX) * HEADING.HEEL;
    ship.rig.rotation.z = heel;
    const canvas = ship.sails[0]?.parent;
    if (canvas && canvas !== ship.group) canvas.rotation.z = heel;
    // The sea runs astern of her as she heads: off her quarter while she turns into a lane.
    this.sea.renderer.setSeaFlow(WAY * this.sea.way * Math.sin(this.sea.turned), WAY * this.sea.way * Math.cos(this.sea.turned));
    this.sea.renderer.setSeaBow(this.sea.middle.x, this.sea.middle.z - ship.lines.fore);
    sway(ship, still ? 0 : clock, 0.3 + 0.7 * this.sea.way);
    const night = this.sea.renderer.night;
    this.bow?.setNight(night);
    // A lamp is a little light by day and a lot by night, with a flame's flicker.
    this.lantern.intensity = (0.4 + 3.6 * night) * (0.92 + 0.08 * Math.sin(clock * 11) * Math.sin(clock * 3.7));
    this.bow?.update(still ? 0 : clock, this.sea.way, 0.03);
    this.wake.setNight(night);
    if (this.sea.running && clock - this.laid >= WAKE_EVERY) {
      this.laid = clock;
      const lines = ship.lines;
      const transom = lines.at(lines.aft);
      // From her transom (astern is +z on the map), carried off astern as fast as the sea runs.
      this.wake.lay("stern", this.sea.middle.x, SEA_TOP, this.sea.middle.z - lines.aft + 0.3, Math.PI, 1, clock, { out: transom.half * 0.8, spread: 0.26, life: 4, arm: 0.3, wash: transom.half * 1.1, drift: { x: WAY * Math.sin(this.sea.turned), z: WAY * Math.cos(this.sea.turned) } });
    }
    this.wake.update(clock);

    // A sail between the camera and anyone on the map is seen through, and all of them when the camera is close.
    // Close in, her rig fades as a whole, and every sail with it.
    const close = Math.max(0, Math.min(1, (RIG_FADE_FROM - this.mastDistance(camera.position)) / (RIG_FADE_FROM - RIG_FADE_TO)));
    const rigGoal = 1 - close * (1 - RIG_SEE_THROUGH);
    this.rigAlpha += (rigGoal - this.rigAlpha) * Math.min(1, dt * SAIL_FADE_RATE);
    ship.rig.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshLambertMaterial;
      material.opacity = this.rigAlpha;
      material.depthWrite = this.rigAlpha > 0.98;
    });
    const near = close > 0.5;
    // Everyone on the map, and everything adrift: a harpoon is aimed by sight, so what is in the water must not be hidden.
    const figures = [
      ...this.sea.units.filter((u) => !u.down).map((u) => this.corner.set((u.pos.q + u.pos.r / 2) * SQRT3, DECK_TOP + 0.8, u.pos.r * 1.5).project(camera).clone()),
      ...[...this.sea.adrift.values()].map((m) => m.position.clone().setY(SEA_TOP + 0.3).project(camera)),
    ];
    for (const sail of ship.sails) {
      const box = sail.geometry.boundingBox!;
      this.box.makeEmpty();
      sail.updateWorldMatrix(true, false);
      for (let i = 0; i < 8; i++) {
        this.corner.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).applyMatrix4(sail.matrixWorld).project(camera);
        this.box.expandByPoint(new THREE.Vector2(this.corner.x, this.corner.y));
      }
      this.box.expandByScalar(0.04);
      const hides = near || figures.some((f) => f.z < 1 && this.box.containsPoint(new THREE.Vector2(f.x, f.y)) && f.z > this.depthOf(sail, camera));
      const goal = hides ? SAIL_SEE_THROUGH : 1;
      const alpha = (sail.userData.alpha += (goal - sail.userData.alpha) * Math.min(1, dt * SAIL_FADE_RATE));
      const material = sail.material as THREE.MeshLambertMaterial;
      material.opacity = alpha;
      material.depthWrite = alpha > 0.98;
    }
  }

  /** How far `eye` is from the nearest of her masts, from the deck to the masthead. */
  private mastDistance(eye: THREE.Vector3): number {
    const ship = this.sea.ship;
    if (!ship) return Infinity;
    const spec = ship.lines.spec;
    let best = Infinity;
    for (const z of spec.masts) {
      // (Her own frame is turned about on the map: her +z is the map's -z.)
      const foot = DECK_TOP;
      const y = Math.max(foot, Math.min(foot + spec.tall, eye.y));
      best = Math.min(best, Math.hypot(eye.x - this.sea.middle.x, eye.y - y, eye.z - (this.sea.middle.z - z)));
    }
    return best;
  }

  /** How deep into the view a sail's middle is (as `project` gives it): a figure is hidden by it only from behind it. */
  private depthOf(sail: THREE.Mesh, camera: THREE.Camera): number {
    sail.geometry.boundingBox!.getCenter(this.corner).applyMatrix4(sail.matrixWorld);
    return this.corner.project(camera).z;
  }
}
