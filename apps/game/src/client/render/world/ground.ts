// The ground of a map as it is drawn: its hexes, how they are painted, and what grows and stands on them (the Harbor's
// dressing, the woods, a cave's moss and spikes, a zone's walls and ladders). A part of WorldRenderer (see "The renderer's
// parts" in the README): it is given what it needs of the renderer as a GroundHost, and the renderer keeps the public
// methods. A room's walls are walls.ts's; the places on it (a hut, a well) are the renderer's.
import * as THREE from "three";
import { type Clime, type Biome, type Tile, HEX_DIRS, tileAt } from "@heylets/world";
import { GROUND_KIND, addFancyWater, setGroundFine, waterAttribute, shoreSide } from "../water";
import type { RenderState } from "../WorldRenderer";
import type { BackdropKind } from "../backdrop";
import { Walls } from "./walls";
import { Ambience, tallGrass, meadowAt, dryPatch } from "../ambience";
import { NightLife } from "../nightlife";
import { Gulls, type GullSpot } from "../gulls";
import { flamesIn } from "../torchFlame";
import { Woods } from "../woods";
import { ZoneScenery, CAVE_FLOOR } from "../zoneScenery";
import { type TownDressing, buildTownDressing } from "../townDressing";
import { hexToWorld, placeOf } from "../places/placing";
import { hexColumn, GROUND_FLOOR, tileTop, noise, key } from "./hexes";
import { hexDistance } from "@heylets/core";
import { planting } from "./planting";
import { fancyGrass } from "../fancy";
import { buildCaveDressing } from "../caveDressing";

/** And how much finer its painted ground and water are drawn than a map a hero walks on. */
const FAR_FINE = 2.6;
const BIOME_COLOR: Record<string, string> = { plains: "#7cb856", forest: "#4c9a52", undergrowth: "#4a8a42", hills: "#a39672", water: "#3f86dc", dock: "#9a7748", cobble: "#6f7279", mud: "#5f5140", rampart: "#6c6f55", floor: "#b08a5c", wall: "#6e5a48", cave: "#4a4552", rock: "#2a2730", gate: "#4a4552", fog: "#2b3140", sand: "#e2d09a", paved: "#8b8f98" };
/**
 * How the ground is painted in each climate that is not the greenwood (Tile.clime): the same kinds of ground,
 * in that climate's own colours. Snowfields and blue ice in the frost; sand, scrub and red rock in the dunes;
 * moss, mud and dark water in the mire; cinders and black rock in the ashlands.
 */
const CLIME_COLOR: Record<Exclude<Clime, "greenwood">, Partial<Record<Biome, string>>> = {
  frost: { plains: "#e6edf4", forest: "#cfdbe6", undergrowth: "#cfdbe6", hills: "#a3afbf", sand: "#b9dcec", water: "#2b5a8a", rock: "#8793a4", paved: "#9aa6b8" },
  dunes: { plains: "#d9aa66", forest: "#c2965a", undergrowth: "#c2965a", hills: "#ad5c38", sand: "#ead29a", water: "#2f9ea4", rock: "#874830", paved: "#cdab7c" },
  mire: { plains: "#586a3a", forest: "#3f5238", undergrowth: "#3f5238", hills: "#625d4c", sand: "#66553a", water: "#3b5a44", rock: "#3a372e", paved: "#69725f" },
  ash: { plains: "#58525d", forest: "#443d46", undergrowth: "#443d46", hills: "#36303a", sand: "#29232b", water: "#3b3340", rock: "#221e26", paved: "#4d4751" },
};
/** The ashlands' lowest ground is molten: far brighter than anything lit can be, so it glows where there is glow to be had. */
const MOLTEN = new THREE.Color(1.5, 0.4, 0.07);
const MOLTEN_DEEP = new THREE.Color(0.7, 0.11, 0.03);
/** Such a hex is molten (and not the cooled crust beside it) when it lies this low. */
const MOLTEN_BELOW = 0.09;
/** On a map of the world the greenwood is painted a little deeper than underfoot: seen whole, the brighter greens are too much. */
const FAR_COLOR: Partial<Record<Biome, string>> = { plains: "#6c9c4b", forest: "#3f7b47", hills: "#93886b", sand: "#d8c58f", water: "#2c72c0" };
/** Which painted detail a hex of ground gets on top (see GROUND_KIND), by its climate: a snowfield has no flowers in it. */
const groundKind = (t: Tile): number => {
  // Laid stone is laid stone in every climate.
  if (t.biome === "paved") return GROUND_KIND.paved;
  if (!t.clime) return GROUND_KIND[t.biome] ?? 0;
  if (t.biome === "water") return 0;
  if (t.clime === "ash" && t.biome === "sand" && t.h < MOLTEN_BELOW) return 0;
  return t.clime === "mire" && (t.biome === "plains" || t.biome === "forest" || t.biome === "undergrowth") ? 2 : 3;
};
/** How the water of a climate is told to the shader (see water.ts): 0 the sea as it is, 1 cold, 2 dark and still, 3 clear and green. */
const WATER_KIND: Partial<Record<Clime, number>> = { frost: 1, mire: 2, dunes: 3 };

/** What grass and trees are pulled toward under the Harbor's low cloud. */
const DRAB = new THREE.Color("#5d6a5c");
/** What open grass is pulled toward where it has dried out (see dryPatch): straw under dead grass, dusty brown on dry ground. */
const PARCHED = new THREE.Color("#a59a5a");
const DUSTY = new THREE.Color("#9a835a");
/** The open sea at the dead of night. */
export const NIGHT_SEA = new THREE.Color("#0f1a33");
/** And the sea there: cold and grey-green. */
const GREY_SEA = new THREE.Color("#2f4a5f");
/** Still water under a roof or under ground, where there is no sky in it. */
const DARK_WATER = "#16303f";
/** What the ground needs of the renderer. */
export interface GroundHost {
  state(): RenderState | null;
  /** The hexes within reach, which are painted a little lighter. */
  reach(): ReadonlyMap<string, { cost: number }>;
  /** What the map floats in or over. */
  backdrop(): BackdropKind;
  /** It is a backdrop for another view, or its player asked for less motion: no gulls land there. */
  gulless(): boolean;
  walls(): Walls;
  ambience(): Ambience;
  readonly nightLife: NightLife;
  readonly gulls: Gulls;
  /** Every flame on the map, which burns brighter by night. */
  readonly flames: Set<ReturnType<typeof flamesIn>[number]>;
  readonly scene: THREE.Scene;
}

export class Ground {
  constructor(private readonly host: GroundHost) {}

  /** The trees on forest hexes and the boulder heaps on the hills; a minigame may clear some trees for room. */
  woods: Woods | null = null;
  /** The middle of this map's land and how far it reaches, for placing the moon's reflection off its shore. */
  land = { x: 0, z: 0, reach: 6 };

  terrain: THREE.InstancedMesh | null = null;
  tiles: Tile[] = [];
  /** The middle of every water hex, for hearing where the sea is. */
  water: { x: number; z: number }[] = [];
  mapCode = "";
  decor = new THREE.Group();
  /** The caverns' moss, puddles, rocks and spikes, in the decor while underground. */
  private caveDressing: THREE.Group | null = null;
  /** What stands on a zone's hexes (walls, pillars, braziers, ladders: zoneScenery.ts), in the decor while the map has any. */
  scenery: ZoneScenery | null = null;
  /** What dresses the Harbor and is no place (townDressing.ts): its court, lamps, quay, forecourt. In the decor while the map is the Harbor's. */
  townDressing: TownDressing | null = null;
  /** How dark the tiles were last painted for, in steps, so they are only repainted when night moves on. */
  private paintedNight = -1;
  /**
   * What the tiles were last painted from: everything paintTiles reads that can change without the ground being
   * built again. setState paints again only when one of these has changed. Null (a new ground): paint whatever.
   */
  private paintedFrom: { terrain: THREE.InstancedMesh; night: number; far: boolean; roofed: boolean; places: string; reach: ReadonlyMap<string, unknown> | null } | null = null;
  /** The map is a wet, walled port (it has streets): greens are drawn drab. */
  sodden = false;
  /** Water hexes far enough from land that they are not drawn: the open sea shows instead. */
  private deep = new Set<string>();
  /** The middle of the map's ground. Indoors the walls are cut about it, wherever the camera has gone (following a hero, or panned). */
  middle = new THREE.Vector3();

  // ---------- terrain ----------

  build(state: RenderState, recentre = true) {
    this.mapCode = state.code;
    this.sodden = state.map.tiles.some((t) => t.biome === "cobble");
    this.tiles = state.map.tiles;
    this.water = state.map.tiles.filter((t) => t.biome === "water").map(hexToWorld);
    if (this.terrain) {
      this.host.scene.remove(this.terrain);
      this.terrain.geometry.dispose();
      this.terrain.dispose();
    }
    this.decor.clear();
    this.paintedFrom = null;

    const geo = hexColumn();
    // Its normals are its own: flat on the flats, turning smoothly over the fillet. A hex's column is cut off
    // at y = 0, where the old ones ended: a room's walls and floor do not hang down into the dark under it.
    const terrain = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ clippingPlanes: [GROUND_FLOOR], clipShadows: true }), this.tiles.length);
    const m = new THREE.Matrix4();
    // Open sea is left to the sea itself: only water within a couple of hexes of land is drawn as hexes,
    // with a ragged edge, so the map does not end in a straight-sided block of water.
    const land = this.tiles.filter((t) => t.biome !== "water");
    // For the night life: where the grass is, and where the land lies.
    this.host.nightLife.setGrass(
      this.tiles.filter((t) => (t.biome === "plains" || t.biome === "forest" || t.biome === "undergrowth") && !t.built).map((t) => {
        const { x, z } = hexToWorld(t);
        return new THREE.Vector3(x, tileTop(t), z);
      }),
    );
    const spots = (land.length > 0 ? land : this.tiles).map(hexToWorld);
    this.land.x = spots.reduce((n, s) => n + s.x, 0) / Math.max(1, spots.length);
    this.land.z = spots.reduce((n, s) => n + s.z, 0) / Math.max(1, spots.length);
    this.land.reach = Math.max(2, ...spots.map((s) => Math.hypot(s.x - this.land.x, s.z - this.land.z)));
    this.deep = new Set(
      this.tiles
        .filter((t) => {
          // Water with something standing in it (rocks, a wreck) stays, so it can still be pointed at.
          if (t.biome !== "water" || state.map.pois.some((p) => p.pos.q === t.q && p.pos.r === t.r)) return false;
          // A map that is all sea is drawn whole, and so is a map of the world: its seas are part of it, and what
          // lies round it is mist, not water.
          // Nor is any of it left out over a void: there is no sea there to show in its place.
          if (land.length === 0 || state.far || state.openSea || this.host.backdrop() !== "sea") return false;
          // The Harbor's sea is only as wide as a boat can go (HARBOR_SEA_REACH), and all of it is drawn, so its
          // edge is where the rowing stops.
          if (this.mapCode === "harbor") return false;
          const near = Math.min(...land.map((l) => hexDistance(l, t)));
          return near > 2 || (near === 2 && noise(t.q, t.r, 31) < 0.45);
        })
        .map(key),
    );
    // For the fancy water: which hexes are water, how near the shore, and which of their sides touch land.
    addFancyWater(terrain.material as THREE.MeshLambertMaterial, true);
    setGroundFine(terrain.material, state.far ? FAR_FINE : 1);
    const water = waterAttribute(this.tiles.length);
    const byKey = new Map(this.tiles.map((t) => [key(t), t]));
    const isLand = (t: Tile | undefined) => !!t && t.biome !== "water";
    // Under ground the rock is the scenery's to draw, as one mass: its hexes are left out of the ground. So are those of a hall's outer wall.
    const sceneryOpts = { floating: this.host.backdrop() !== "sea" && !this.roofed, roofed: this.roofed };
    this.tiles.forEach((t, i) => {
      const { x, z } = hexToWorld(t);
      const shown = this.deep.has(key(t)) || ZoneScenery.draws(t, sceneryOpts, (q, r) => byKey.get(key({ q, r }))) ? 0 : 1;
      m.compose(new THREE.Vector3(x, tileTop(t), z), new THREE.Quaternion(), new THREE.Vector3(shown, shown ? 1 : 0, shown));
      terrain.setMatrixAt(i, m);
      // (A pool in the ashlands is lava: painted molten, and no water is drawn on it.)
      if (t.biome !== "water" || t.clime === "ash") {
        // (A cave's floor is painted as bare rock is.)
        // (And the Harbor's bare shore is a strand of sand and shingle, banded and mottled as worn rock is, not one flat brown.)
        water.setXYZ(i, 0, 0, (this.roofed && t.biome === "cave") || (this.mapCode === "harbor" && t.biome === "mud") ? GROUND_KIND.hills : groundKind(t));
        return;
      }
      let sides = 0;
      for (const dir of HEX_DIRS) {
        const next = { q: t.q + dir.q, r: t.r + dir.r };
        if (!isLand(byKey.get(key(next)))) continue;
        const to = hexToWorld(next);
        sides |= 1 << shoreSide(to.x - x, to.z - z);
      }
      // (Under a roof no wind reaches it: dark and still, whatever the climate.)
      water.setXYZ(i, 1, sides, this.roofed ? 2 : (t.clime && WATER_KIND[t.clime]) || 0);
    });
    geo.setAttribute("aWater", water);
    terrain.castShadow = true;
    terrain.receiveShadow = true;
    this.terrain = terrain;
    this.host.scene.add(terrain);
    this.host.walls().raise(state, geo);

    // The Harbor's dressing (townDressing.ts): the fountain's court, the lamps, the quay, the caverns' forecourt.
    this.townDressing?.dispose();
    this.townDressing = state.code === "harbor" && !state.far ? buildTownDressing(state.map, (p) => ({ ...hexToWorld(p), y: tileTop(tileAt(state.map, p)) })) : null;
    if (this.townDressing) {
      this.decor.add(this.townDressing.group);
      for (const f of flamesIn(this.townDressing.group)) this.host.flames.add(f);
    }
    const poiKeys = new Set(state.map.pois.map((p) => key(p.pos)));
    const { trees, boulders } = planting(state, { sodden: this.sodden, middle: this.land, fittings: this.townDressing?.spots ?? [] });
    // Where gulls may land: open ground nobody has built on or uses, low enough underfoot to see them on (no
    // meadow or tall grass). The quay and the piers count three times over, being where a gull would rather be.
    // None indoors or underground, on a map with no sea, for a backdrop, or for anyone who asked for less motion.
    const landings: GullSpot[] = [];
    if (!state.indoors && state.kind !== "caverns" && !this.roofed && !this.host.gulless() && this.tiles.some((t) => t.biome === "water")) {
      for (const t of this.tiles) {
        if (poiKeys.has(key(t)) || t.built || t.blocker) continue;
        const { x, z } = hexToWorld(t);
        const shore = t.biome === "mud" || t.biome === "dock";
        const open = t.biome === "cobble" || (t.biome === "plains" && !t.path && !tallGrass(t, x, z) && !meadowAt(x, z));
        if (!shore && !open) continue;
        for (let i = 0; i < (shore ? 3 : 1); i++) landings.push({ x, y: tileTop(t), z });
      }
    }
    this.host.gulls.setGround(landings, this.land, Math.min(6, 2 + Math.floor(landings.length / 70)), recentre);
    this.host.ambience().build(
      // (No wave breaks on a pool under a roof: the ambience is not told of the water there.)
      this.tiles.filter((t) => !this.deep.has(key(t)) && !(this.roofed && t.biome === "water")),
      // Nothing grows or lies about where a place stands, under a building, or in a thicket or a boulder heap.
      // The Harbor's gaps of rubble have their boulders from the woods, not the ambience's hill rocks.
      // (Grass does grow round the foot of a lone oak.)
      (t) => poiKeys.has(key(t)) || !!t.built || !!t.prop || (!!t.blocker && t.blocker !== "oak" && !state.far) || (this.sodden && t.biome === "hills"),
      (t) => ({ ...hexToWorld(t), y: tileTop(t) }),
      !!state.far,
    );
    // Nor does any wind blow there: the ambience's drifting wisps (the one thing of its with that attribute) are put away.
    if (this.roofed) for (const o of this.host.ambience().group.children) if (o instanceof THREE.Mesh && o.geometry.getAttribute("aSide")) o.visible = false;
    // The trees bend in the wind (fancy graphics), and aside as anyone walks through them.
    this.woods?.dispose();
    // The caverns' entrance is cut into the rampart behind its hex (its model stands back into it): none of the
    // rampart's rubble stands in the way in, or just in front of it, where it would block the arch from view.
    const ways = state.map.pois.filter((p) => p.kind === "cave").map((p) => ({ ...hexToWorld(p.pos), back: placeOf(p, state.far).back }));
    const clearOfWays = boulders.filter((b) => !ways.some((w) => Math.abs(b.x - w.x) < 1.4 && b.z - (w.z - w.back) > -0.9 && b.z - (w.z - w.back) < 1.3));
    this.woods = new Woods(trees, clearOfWays, this.sodden, !fancyGrass.get());
    this.decor.add(this.woods.group);
    // The caverns: moss, puddles, loose rocks, stalagmites and stalactites (caveDressing.ts).
    this.caveDressing?.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    this.caveDressing = state.kind === "caverns" ? buildCaveDressing(this.tiles, (t) => ({ ...hexToWorld(t), y: tileTop(t) }), hexToWorld, (p) => poiKeys.has(key(p))) : null;
    if (this.caveDressing) this.decor.add(this.caveDressing);
    // What stands on a zone's hexes, its ladders and the rock of its cliffs (zoneScenery.ts); and, over a void, the rim of the slab.
    this.scenery?.dispose();
    this.scenery = sceneryOpts.floating || sceneryOpts.roofed || this.tiles.some((t) => t.prop || t.ladder) ? new ZoneScenery(this.tiles, (t) => ({ ...hexToWorld(t), y: tileTop(t) }), sceneryOpts) : null;
    if (this.scenery) this.decor.add(this.scenery.group);

    // Start centred on the map. Redrawing the ground of the same map leaves the camera where the player put it.
    if (!recentre) return;
    const xs = this.tiles.map((t) => hexToWorld(t).x);
    const zs = this.tiles.map((t) => hexToWorld(t).z);
    this.middle.set((Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2);
  }

  dispose() {
    this.scenery?.dispose();
    this.townDressing?.dispose();
    this.woods?.dispose();
  }

  /** Under a roof or under ground: no sky over it, and no wind on its water. */
  private get roofed(): boolean {
    return this.host.backdrop() === "dark";
  }

  /** The hexes the places stand on, as keys. */
  private placeKeys(): string[] {
    return this.host.state()?.map.pois.map((p) => key(p.pos)) ?? [];
  }

  /** The reach, as far as the paint depends on it: not at all where you roam freely, or with nothing in reach. */
  private paintReach(): ReadonlyMap<string, unknown> | null {
    return this.host.state()?.freeRoam || this.host.reach().size === 0 ? null : this.host.reach();
  }

  /** Whether anything paintTiles reads has changed since it last painted (see paintedFrom). */
  private paintStale(): boolean {
    const was = this.paintedFrom;
    return !was || was.terrain !== this.terrain || was.night !== this.paintedNight || was.far !== !!this.host.state()?.far || was.roofed !== this.roofed || was.reach !== this.paintReach() || was.places !== this.placeKeys().join(";");
  }

  /** Paint the tiles again, if anything they are painted from has changed. */
  repaint() {
    if (this.paintStale()) this.paintTiles();
  }

  /** Paint them for how much of night it is, in tenths. */
  paintFor(night: number) {
    if (night === this.paintedNight) return;
    this.paintedNight = night;
    this.paintTiles();
  }

  private paintTiles() {
    if (!this.terrain) return;
    const c = new THREE.Color();
    const white = new THREE.Color("#ffffff");
    // A place's hex keeps its green: the ambience lays no dry grass there, so it would be parched for nothing.
    const placeKeys = this.placeKeys();
    const places = new Set(placeKeys);
    this.host.walls().repaint();
    this.paintedFrom = { terrain: this.terrain, night: this.paintedNight, far: !!this.host.state()?.far, roofed: this.roofed, places: placeKeys.join(";"), reach: this.paintReach() };
    this.tiles.forEach((t, i) => {
      c.set((t.clime && t.clime !== "greenwood" && CLIME_COLOR[t.clime][t.biome]) || (this.host.state()?.far && FAR_COLOR[t.biome]) || BIOME_COLOR[t.biome]);
      // Molten, in the ashlands: brighter and darker in slow patches, like a crust breaking up.
      if (t.clime === "ash" && t.biome === "sand" && t.h < MOLTEN_BELOW) c.copy(MOLTEN_DEEP).lerp(MOLTEN, noise(t.q, t.r, 61));
      // And so is whatever would be water there: a pool of it is a pit of lava.
      const lava = t.clime === "ash" && t.biome === "water";
      if (lava) c.copy(MOLTEN_DEEP).lerp(MOLTEN, noise(t.q, t.r, 61));
      // In a wet, walled port the green is tired.
      if (this.sodden && (t.biome === "plains" || t.biome === "forest" || t.biome === "undergrowth")) c.lerp(DRAB, 0.5);
      // The Harbor's shore: damp sand and shingle, paler and warmer than mud, no two hexes quite one shade.
      if (this.mapCode === "harbor" && t.biome === "mud") c.set("#8f7f62").offsetHSL(0, 0, (noise(t.q, t.r, 41) - 0.5) * 0.05);
      // And its piers stand on piles (townDressing.ts): what shows under a deck, between them, is wet shadow, not a block of planks.
      if (this.mapCode === "harbor" && t.biome === "dock") c.set("#2c231c");
      if (t.biome === "plains" && !t.clime && !t.built && !places.has(key(t))) {
        const { x, z } = hexToWorld(t);
        const dry = dryPatch(t, x, z);
        if (dry >= 0) c.lerp(dry === 2 ? DUSTY : PARCHED, dry === 2 ? 0.62 : 0.45);
        // Under tall grass the ground is in its shade.
        else if (tallGrass(t, x, z)) c.multiplyScalar(0.82);
      }
      if (this.roofed && t.biome === "water" && !lava) c.set(DARK_WATER);
      if (this.roofed && t.biome === "cave") c.set(CAVE_FLOOR[t.clime ?? "greenwood"]);
      if (this.sodden && t.biome === "water") c.lerp(GREY_SEA, 0.65);
      if (t.biome === "water" && !lava) c.lerp(NIGHT_SEA, (Math.max(0, this.paintedNight) / 10) * 0.7);
      c.offsetHSL(0, 0, (noise(t.q, t.r, 9) - 0.5) * (t.biome === "rampart" ? 0.1 : 0.06));
      const r = this.host.reach().get(key(t));
      if (r && r.cost > 0 && !this.host.state()?.freeRoam) c.lerp(white, 0.3);
      this.terrain!.setColorAt(i, c);
    });
    if (this.terrain.instanceColor) this.terrain.instanceColor.needsUpdate = true;
  }
}
