// The sea round a map: the sheets its surface is drawn on, how the open sea runs (its swell, its flow past a ship and what
// strikes her bow) and the decks laid over it. A part of WorldRenderer (see "The renderer's parts" in the README): it is given
// what it needs of the renderer as a SeaHost, and the renderer keeps the public methods. How water is shaded is water.ts's.
import * as THREE from "three";
import { type Ground, NIGHT_SEA } from "./ground";
import type { Ambience } from "../ambience";
import type { RenderState } from "../WorldRenderer";
import { addFancyWater, waterSmooth, SEA_TROUGH, addSeaLift, setOpenSea } from "../water";
import { seaState, type SeaState, seaFromSky, roughen, easeSea, roughness } from "../seaState";
import type { HexPos } from "@heylets/core";
import { tileTop } from "./hexes";
import { worldToHex } from "../footsteps";
import { tileAt } from "@heylets/world";
import { fancy } from "../fancy";
import { audio } from "../../audio/engine";
import { sounds } from "../../audio/gameSounds";

/** Where the sea's surface lies. */
export const SEA_Y = 0.1;
/** On a map of the world (RenderState.far): what lies under everything the map does not hold. */
const FAR_FLOOR = new THREE.Color("#4d5568");
/** The fine sheet of it laid round the view on the open sea: world units across, cells each way. */
const SEA_GRID = { size: 96, cells: 192 };
/** How high over the water any deck a view lays over it may stand (setDecked), and how finely a ray is marched through that band to find it. */
const DECKED_ABOVE = 2.2;
const DECKED_STEPS = 48;
/**
 * The open sea's two long swells, as the water's shader has them (`seaHeight` in water.ts: keep the two alike):
 * the way each runs (dx, dz), how tight (k), how fast on the waves' clock (w), and where it starts.
 */
const SEA_SWELLS = [
  { dx: 0.12, dz: 0.99, k: 0.9, w: 1.2, shift: 0 },
  { dx: -0.42, dz: 0.91, k: 1.37, w: 1.45, shift: 1.3 },
];

/** What the sea needs of the renderer. */
export interface SeaHost {
  readonly scene: THREE.Scene;
  readonly ground: Ground;
  ambience(): Ambience;
  state(): RenderState | null;
  /** The player asked for less motion. */
  still(): boolean;
  /** It is a backdrop for another view, which is not heard. */
  silent(): boolean;
}

export class Sea {
  constructor(private readonly host: SeaHost) {
    // Far bigger than anything the camera can see the end of: it is kept under the camera (see keepUnder), and its far
    // reaches are lost in the mist.
    // (Laid flat in its geometry, so its own "up" is the world's: the open sea's swell lifts it along that, water.ts.)
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: "#3577cf" }));
    addFancyWater(sea.material);
    sea.position.y = SEA_Y;
    sea.receiveShadow = true;
    host.scene.add(sea);
    this.sea = sea;
    // Round the view, out on the open sea with fancy graphics: a fine sheet of the same water, so its swell can lift
    // and drop the surface itself (water.ts SEA_LIFT). The flat sea is laid under its deepest trough meanwhile.
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(SEA_GRID.size, SEA_GRID.size, SEA_GRID.cells, SEA_GRID.cells).rotateX(-Math.PI / 2), sea.material);
    this.grid.position.y = SEA_Y;
    this.grid.receiveShadow = true;
    this.grid.visible = false;
    this.grid.frustumCulled = false;
    host.scene.add(this.grid);
  }

  private readonly sea: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private readonly grid: THREE.Mesh;
  /** The sea's daytime colour for this map; night deepens it toward navy. */
  private base = new THREE.Color("#3577cf");
  /**
   * The open sea on a map played at sea (RenderState.openSea): how it is running now, eased toward what the
   * weather and any push make it (seaState.ts); how fast it runs past (world units a second, set by whoever
   * sails the ship); and how far it has run since the map was drawn, which its waves ride on.
   */
  private now = seaState();
  private goal = seaState();
  private push: { push: Partial<SeaState>; weight: number } | null = null;
  private flow = { x: 0, z: 0 };
  private run = { x: 0, z: 0 };
  /** The waves' own clock: it runs at the sea's pace, so a change of pace speeds them up and never jumps them. */
  private clock = 0;
  /** This map's sea has not been worked out yet: it starts as it is, with nothing eased. */
  private isFresh = true;
  /** Where a hull meets the sea (a ship's bow), for the slap of each wave on it; and which crest of each swell last went by. */
  private bow: { x: number; z: number } | null = null;
  private crests = [NaN, NaN];

  /**
   * Water a view has decked over with something of its own (a ship's hull built round a map's deck): the height of
   * the deck at a point, or null where there is none. Whoever stands on such water stands on that deck, and a
   * creature of the sea there is out of the water. Null for none.
   */
  private decked: ((x: number, z: number) => number | null) | null = null;
  setDecked(deck: ((x: number, z: number) => number | null) | null) {
    this.decked = deck;
  }

  /**
   * Where the pointer's ray first meets water a view has decked over, nearer than `before` along it: that deck is
   * what is seen there, so pointing at it means the water hex under it (whoever stands there stands on it). Marched
   * through the band of heights a deck can have, which is short.
   */
  deckedHit(ray: THREE.Ray, before: number): HexPos | null {
    const map = this.host.state()?.map;
    if (!this.decked || !map || Math.abs(ray.direction.y) < 1e-4) return null;
    const along = (y: number) => (y - ray.origin.y) / ray.direction.y;
    const [from, to] = [Math.max(0, along(DECKED_ABOVE)), Math.min(before, along(tileTop({ q: 0, r: 0, biome: "water", h: 0 })))];
    if (!(to > from)) return null;
    const p = new THREE.Vector3();
    for (let i = 0; i <= DECKED_STEPS; i++) {
      ray.at(from + ((to - from) * i) / DECKED_STEPS, p);
      const top = this.decked(p.x, p.z);
      if (top === null || p.y > top) continue;
      const hex = worldToHex(p.x, p.z);
      return tileAt(map, hex)?.biome === "water" ? hex : null;
    }
    return null;
  }

  /** A map's sea starts afresh. `far`: a map of the world, with no sea round it. */
  fresh(far: boolean) {
    // Round a map of the world there is only more fog: what lies past its edge is the fog's own grey.
    if (far) this.base.copy(FAR_FLOOR);
    else this.base.set(this.host.ground.sodden ? "#2b4558" : "#3577cf");
    this.sea.material.color.copy(this.base);
    this.run.x = this.run.z = 0;
    this.isFresh = true;
    this.bow = null;
  }

  /** Show the sea round the map, or not: under a roof, underground and over a void there is none. */
  show(on: boolean) {
    this.sea.visible = on;
  }

  /** Its color now. */
  get color(): THREE.Color {
    return this.sea.material.color;
  }

  /** The sheets its surface is drawn on. */
  get sheets(): THREE.Mesh[] {
    return [this.sea, this.grid];
  }

  /** Night reaches the open sea too: `night`, 0 to 1. */
  darken(night: number) {
    this.sea.material.color.copy(this.base).lerp(NIGHT_SEA, night * 0.8);
  }

  /** Keep the sea under what the camera looks at. */
  keepUnder(at: THREE.Vector3) {
    this.sea.position.x = Math.round(at.x);
    this.sea.position.z = Math.round(at.z);
    // Its swell lifting the surface itself round the view (moved a whole cell at a time, so the waves stay put on it).
    const lifting = !!this.host.state()?.openSea && fancy.get() && waterSmooth();
    this.grid.visible = lifting;
    this.sea.position.y = lifting ? SEA_Y - SEA_TROUGH : SEA_Y;
    if (lifting) {
      const cell = SEA_GRID.size / SEA_GRID.cells;
      this.grid.position.x = Math.round(at.x / cell) * cell;
      this.grid.position.z = Math.round(at.z / cell) * cell;
    }
  }

  /** How high a deck laid over the water is at a point of the world (setDecked), or null for none there. */
  deckAt(x: number, z: number): number | null {
    return this.decked?.(x, z) ?? null;
  }

  dispose() {
    this.sea.geometry.dispose();
    this.grid.geometry.dispose();
    this.sea.material.dispose();
  }

  /**
   * How fast the open sea runs past, world units a second (a ship that stands still on the map while the sea goes
   * by): its waves ride on it. Call it every frame or once; it holds until changed. Nothing on still water.
   */
  setSeaFlow(x: number, z: number) {
    this.flow.x = x;
    this.flow.z = z;
  }

  /**
   * Told each time a swell's crest strikes the hull (slapHull): where (her bow), and how hard, 0 to about 1. Whoever
   * drew the hull shows it (spray up her side). Null for none.
   */
  private slap: ((bow: { x: number; z: number }, strength: number) => void) | null = null;
  setSeaSlap(fn: ((bow: { x: number; z: number }, strength: number) => void) | null) {
    this.slap = fn;
  }

  /**
   * Have everything drawn under `what` (or that material) ride this view's open sea: lifted and dropped with its swell where it lies
   * (foam at a ship's bow, her wake). Each material is taught once; anything added under it later is not.
   */
  rideSea(what: THREE.Object3D | THREE.Material) {
    const sea = this.sea.material;
    const teach = (m: THREE.Material) => {
      if (m.userData.ridesSea) return;
      m.userData.ridesSea = true;
      addSeaLift(m, sea);
    };
    if (what instanceof THREE.Material) return teach(what);
    what.traverse((o) => {
      const look = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const m of Array.isArray(look) ? look : look ? [look] : []) teach(m);
    });
  }

  /** Where a hull meets the open sea (a ship's bow): each swell is heard slapping her there as it runs past. Null for none. */
  setSeaBow(x: number | null, z = 0) {
    if (x === null) this.bow = null;
    else {
      this.bow ??= { x, z };
      this.bow.x = x;
      this.bow.z = z;
    }
  }

  /**
   * Make the open sea rougher than the weather has it, `weight` (0 to 1) of the way toward `push` (a squall, a
   * kraken's churn), or let it go back to the weather's with null. The change is eased in over a few seconds.
   */
  pushSea(push: Partial<SeaState> | null, weight = 1) {
    this.push = push ? { push, weight } : null;
  }

  /** How the open sea is running right now (read only): nothing to say on still water. */
  get openSea(): Readonly<SeaState> {
    return this.now;
  }

  /** The open sea, each frame: its state follows the weather and any push, and its waves are carried past. */
  step(dt: number) {
    const open = this.host.state()?.openSea ? 1 : 0;
    if (open) {
      const a = this.host.ambience();
      seaFromSky(this.goal, a.overcast, a.raining, a.storming);
      if (this.push) roughen(this.goal, this.push.push, this.push.weight);
      // A new map starts with its sea as it is: only changes after that are eased.
      easeSea(this.now, this.goal, this.isFresh ? 1 : dt, 4);
      this.isFresh = false;
      if (!this.host.still()) {
        this.run.x += this.flow.x * dt;
        this.run.z += this.flow.z * dt;
        this.clock += this.now.pace * dt;
      }
      // The sound of the sea follows it too (audio/manifest.ts, the "sea" parameter). A backdrop is never at sea.
      if (!this.host.silent()) {
        audio.setParam("sea", roughness(this.now));
        this.slapHull();
      }
    }
    setOpenSea(this.sea.material, open, this.now, this.clock, this.run.x, this.run.z);
    if (this.host.ground.terrain) setOpenSea(this.host.ground.terrain.material as THREE.Material, open, this.now, this.clock, this.run.x, this.run.z);
  }

  /**
   * Each crest of the two long swells, as it runs past the bow, is heard against her hull; in a rough sea now
   * and then one breaks beside her. The swells are the shader's own (`seaHeight` in water.ts), so a slap is heard
   * as a wave is seen to reach her.
   */
  private slapHull() {
    const bow = this.bow;
    if (!bow) return;
    const sx = bow.x - this.run.x;
    const sz = bow.z - this.run.z;
    SEA_SWELLS.forEach((w, i) => {
      const phase = (sx * w.dx + sz * w.dz) * w.k - this.clock * w.w + w.shift;
      const crest = Math.floor((phase - Math.PI / 2) / (Math.PI * 2));
      const was = this.crests[i];
      this.crests[i] = crest;
      if (Number.isNaN(was) || crest === was) return;
      const sea = this.now;
      // A calm sea's slaps are soft; the second swell is the smaller.
      sounds.sea("slap", bow, -14 + 14 * sea.swell - i * 4);
      // And seen: whoever drew the hull throws spray off it (setSeaSlap), the heavier the sea the more.
      this.slap?.(bow, Math.max(0, sea.swell - i * 0.3) * (0.5 + 0.5 * sea.whitecaps));
      if (Math.random() < sea.whitecaps * 0.5) sounds.sea("crash", { x: bow.x + (Math.random() < 0.5 ? -1 : 1) * (2 + Math.random() * 3), z: bow.z + Math.random() * 6 }, -10 + 10 * sea.whitecaps);
    });
  }
}
