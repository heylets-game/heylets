// A room's walls: cut straight where they face it, cut down for the camera to see over, dressed inside, with windows onto
// the backdrop outside, and where on them a thing hangs. A part of WorldRenderer (see "The renderer's parts" in the
// README): it is given what it needs of the renderer as a WallsHost, and the renderer keeps the public methods.
import * as THREE from "three";
import type { PaintedTexture } from "../paintedTexture";
import type { RenderState, PlaceTarget } from "../WorldRenderer";
import { type Tile, type WallCut, wallOutline, wallFaces, squaredWalls, wallFace, HEX_DIRS, hexAt, onFloorPart, WALL_FACE_HALF, wallSheets, tileAt, WALL_ITEM_BOTTOM, WALL_ITEM_TOP } from "@heylets/world";
import { Ambience, TILE_RADIUS, TILE_FILLET } from "../ambience";
import { TILE_DEPTH, key, GROUND_FLOOR, tileTop, FLOOR_TOP, round } from "./hexes";
import { hidingMaterial, HIDES } from "../silhouette";
import { hexToWorld } from "../places/placing";
import type { HexPos } from "@heylets/core";
import { wallpaperTexture, panelTexture, smithyWallTexture, apothecaryWallTexture, galleyWallTexture, chartmakerWallTexture } from "../groundArt";
import type { WallDressing, FinishWalls, FloorDressing } from "../WorldRenderer";

/** The hexes that stand up as walls: whoever is behind one is shown through it (see silhouette.ts). */
const WALLS: ReadonlySet<string> = new Set(["wall", "rock", "rampart"]);
/** How many windows wide the view through a room's windows is: they show one picture between them, side by side. */
const OUTLOOK_PANES = 4;
/** A window's size on the wall, and how far up the wall its middle is. */
const PANE = { w: 0.78, h: 0.62, y: 1.12 };
const WALL_DRESSINGS: Record<WallDressing, () => PaintedTexture> = { pub: panelTexture, smithy: smithyWallTexture, apothecary: apothecaryWallTexture, galley: galleyWallTexture, chartmaker: chartmakerWallTexture };
/** A name for a way of dressing walls or floor, to tell when it has changed (and to keep one material for each). */
export const dressingKey = (d: WallDressing | FinishWalls | FloorDressing | null | undefined) => (d == null ? "" : typeof d === "string" ? d : `finish:${d.id}`);

/** The view seen through a room's windows: drawn off screen, a frame each time it is asked. */
export interface Outlook {
  readonly canvas: HTMLCanvasElement;
  /** Draw one frame, as of `now` on the page's clock, lit by the room's own storm (`flash`). */
  step(now: number, flash: number): void;
}

/** What the walls need of the renderer. */
export interface WallsHost {
  state(): RenderState | null;
  /** The ground as it is drawn, a hex of it for each of `tiles`. */
  terrain(): THREE.InstancedMesh | null;
  tiles(): readonly Tile[];
  /** The middle of the map, and which way the camera looks at it from. */
  middle(): THREE.Vector3;
  yaw(): number;
  /** The furniture as it stands: what hangs on a wall says which (`userData.wallKey`). */
  furniture(): Iterable<THREE.Object3D>;
  /** Whether a figure behind a wall is shown through it (silhouette.ts). */
  seeThrough(): boolean;
  ambience(): Ambience;
  /** The ray from the eye through the pointer. */
  readonly raycaster: THREE.Raycaster;
  readonly scene: THREE.Scene;
}

export class Walls {
  constructor(private readonly host: WallsHost) {}

  /** A room's windows: the backdrop seen through them, its picture as a texture, and the panes on the wall. */
  private outlook: Outlook | null = null;
  private outlookMap: THREE.CanvasTexture | null = null;
  readonly panes = new THREE.Group();
  /** The pub's walls inside: oak boards to waist height, plaster above (see buildWallPanels). One mesh per wall hex. */
  readonly wallPanels = new THREE.Group();
  /**
   * The hexes that stand up as walls (WALLS), once more: depth and no colour, drawn first, so a figure behind
   * one can be shown through it (see silhouette.ts). `wallTiles` is which of `tiles` each one is.
   */
  private wallMarks: THREE.InstancedMesh | null = null;
  private wallTiles: number[] = [];
  /** The camera turn the indoor walls were last cut for. */
  private wallTurn = NaN;
  /** Indoors, the walls cut down to a kerb so the camera can see in, by hex key. Things hung on them are hidden. */
  private lowered = new Set<string>();
  /** Indoors, the wall sides things can hang on, by hex key: which sides of that hex. */
  private hangable = new Map<string, number[]>();
  /** How high the last wall piece was aimed, for when the pointer is on top of a wall. */
  private wallY = 1.1;

  /**
   * Indoors, the wall hexes that stand in the notches of a room's floor (ambience.ts `sideNotches`, `endNotches`),
   * by key: down its sides (`side`), or along its back or front (`end`), and which way the room lies from each
   * (`room`: 1 is toward +x for a side, toward +z for an end). Each is drawn cut straight where it faces the room
   * (`cutWalls`): a side wall as half a column, an end wall with its point taken off. The floor is laid under what
   * it gave up, so a room's walls run straight. The rules know nothing of it: a thing hung on such a wall is
   * still on one of its hex's sides, and is only shown on the straight face (`wallSide`).
   */
  readonly squared = new Map<string, WallCut>();
  private halfWalls = new THREE.Group();
  private halfWallMeshes = new Map<string, THREE.Mesh>();
  private static readonly HALF_WALL = new THREE.MeshLambertMaterial({ color: "#3a2b20", side: THREE.DoubleSide });

  /** A cut wall column, its top at y = 0: what is left of the hex on the far side of its straight face. */
  private static cutColumn(cut: WallCut): THREE.BufferGeometry {
    // The top's outline: the part of the hex away from the room (roomedges.ts `wallOutline`), listed so the fan
    // below fills it though a corner's bends at its first point.
    const top = wallOutline(cut).map(([x, z]) => [x * TILE_RADIUS, z * TILE_RADIUS] as [number, number]);
    const v: number[] = [];
    const tri = (...pts: [number, number, number][]) => pts.forEach((p) => v.push(...p));
    for (let i = 1; i + 1 < top.length; i++) tri([top[0][0], 0, top[0][1]], [top[i][0], 0, top[i][1]], [top[i + 1][0], 0, top[i + 1][1]]);
    for (let i = 0; i < top.length; i++) {
      const [p, q] = [top[i], top[(i + 1) % top.length]];
      tri([p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], -TILE_DEPTH, q[1]]);
      tri([p[0], 0, p[1]], [q[0], -TILE_DEPTH, q[1]], [p[0], -TILE_DEPTH, p[1]]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    geo.computeVertexNormals();
    return geo;
  }

  /** The ground has been laid afresh (a column of it is `geo`): its walls stood on it, whole. */
  raise(state: RenderState, geo: THREE.BufferGeometry) {
    this.wallTurn = NaN;
    this.lowered.clear();
    this.hangable.clear();
    if (state.indoors) for (const f of wallFaces(state.map)) this.hangable.set(key(f.pos), [...(this.hangable.get(key(f.pos)) ?? []), f.side]);
    this.dropMarks();
    this.wallTiles = this.host.tiles().flatMap((t, i) => (WALLS.has(t.biome) ? [i] : []));
    this.squareWalls(state);
    if (this.host.seeThrough() && this.wallTiles.length > 0) {
      this.wallMarks = new THREE.InstancedMesh(geo, hidingMaterial([GROUND_FLOOR]), this.wallTiles.length);
      this.wallMarks.renderOrder = HIDES;
      // Like the trees, never worth culling: its hexes are all over the map.
      this.wallMarks.frustumCulled = false;
      this.host.scene.add(this.wallMarks);
      this.markWalls();
    }
  }

  /** The ground has been painted: the cut walls take their colour from its paint the next time the walls are gone over. */
  repaint() {
    if (this.halfWallMeshes.size > 0) this.wallTurn = NaN;
  }

  dispose() {
    this.outlookMap?.dispose();
    for (const panel of this.wallPanels.children) (panel as THREE.Mesh).geometry.dispose();
    for (const material of this.panelMaterials.values()) material.dispose();
    for (const mesh of this.halfWallMeshes.values()) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.dropMarks();
  }

  private dropMarks() {
    if (!this.wallMarks) return;
    this.host.scene.remove(this.wallMarks);
    (this.wallMarks.material as THREE.Material).dispose();
    this.wallMarks.dispose();
    this.wallMarks = null;
  }

  /** Find the room's notch walls and stand a cut column for each. Called when the ground is built. */
  private squareWalls(state: RenderState) {
    for (const mesh of this.halfWallMeshes.values()) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.halfWalls.clear();
    this.halfWallMeshes.clear();
    this.squared.clear();
    if (!state.indoors || !this.host.ambience().squareEdges) return;
    // Which walls are cut, and how, is the rules' to say (roomedges.ts): furniture is let onto the same halves.
    for (const [k, cut] of squaredWalls({ tiles: [...this.host.tiles()] })) this.squared.set(k, cut);
    for (const [k, cut] of this.squared) {
      const [q, r] = k.split(",").map(Number);
      const mesh = new THREE.Mesh(Walls.cutColumn(cut), Walls.HALF_WALL.clone());
      const { x, z } = hexToWorld({ q, r });
      mesh.position.set(x, tileTop(this.host.tiles().find((t) => t.q === q && t.r === r)), z);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.wallKey = k;
      this.halfWallMeshes.set(k, mesh);
      this.halfWalls.add(mesh);
    }
    if (!this.halfWalls.parent) this.host.scene.add(this.halfWalls);
    // The whole columns are put away, and the cut ones stood at the right height, the next time the walls are cut for the camera.
    this.wallTurn = NaN;
  }

  /**
   * Side `side` of wall hex `pos` as it is drawn (hutroom.ts `wallFace` says where the rules have it). On a
   * squared wall the sides that faced the room are one straight face, and each is given its share of it in
   * order (a third each of a side wall's, half each of an end wall's), so what hangs on them keeps its place
   * along the wall.
   */
  private wallSide(pos: HexPos, side: number): ReturnType<typeof wallFace> {
    const sq = this.squared.get(key(pos));
    if (!sq) return wallFace(pos, side);
    const dir = HEX_DIRS[side];
    const mid = hexToWorld(pos);
    const half = Math.sqrt(3) / 2;
    if (sq.cut === "side") {
      const { room } = sq;
      // The sides toward the room: the one straight across, and the two beside it.
      const toward = room > 0 ? (dir.q === 1 && dir.r <= 0) || (dir.q === 0 && dir.r === 1) : (dir.q === -1 && dir.r >= 0) || (dir.q === 0 && dir.r === -1);
      if (!toward) return wallFace(pos, side);
      const third = 2 / 3;
      return { x: mid.x, z: mid.z + dir.r * third, nx: room, nz: 0, tx: 0, tz: -room * third };
    }
    // An end wall: the two sides either side of the point it lost, on the face across its middle. A corner has
    // only one side toward the floor, and the half of that face the room keeps: the stretch along the back wall.
    const room = sq.cut === "end" ? sq.room : sq.rz;
    if (dir.r !== room) return wallFace(pos, side);
    const east = dir.q + dir.r / 2 > 0 ? 1 : -1;
    if (sq.cut === "corner" && east !== sq.rx) return wallFace(pos, side);
    return { x: mid.x + (east * half) / 2, z: mid.z, nx: 0, nz: room, tx: room * half, tz: 0 };
  }

  /**
   * Where the pointer is on the floor a cut wall gave up (the half hex on the room's side of it), and the floor
   * hex beside it that a piece set down there is anchored on; or null if the pointer is not over such floor.
   */
  cutFloorUnder(): { pos: HexPos; x: number; z: number } | null {
    if (this.squared.size === 0) return null;
    const ray = this.host.raycaster.ray;
    if (Math.abs(ray.direction.y) < 1e-6) return null;
    const far = (FLOOR_TOP - ray.origin.y) / ray.direction.y;
    if (far <= 0) return null;
    const [x, z] = [ray.origin.x + ray.direction.x * far, ray.origin.z + ray.direction.z * far];
    const hex = hexAt(x, z);
    const cut = this.squared.get(key(hex));
    if (!cut || this.lowered.has(key(hex))) return null;
    const mid = hexToWorld(hex);
    if (!onFloorPart(cut, x - mid.x, z - mid.z, 1e-6)) return null;
    // Beside a side wall, the floor hex straight across; beside an end wall, whichever of its two the pointer is
    // nearer; in a corner, the one floor hex it has.
    const diagonal = (east: boolean, room: 1 | -1) => (room > 0 ? (east ? { q: hex.q, r: hex.r + 1 } : { q: hex.q - 1, r: hex.r + 1 }) : east ? { q: hex.q + 1, r: hex.r - 1 } : { q: hex.q, r: hex.r - 1 });
    const isFloor = (p: HexPos) => (this.host.tiles().find((t) => t.q === p.q && t.r === p.r)?.biome as string) === "floor";
    // (By a corner where the row below stops short, one of an end wall's two is itself a cut wall: then the other.)
    const tries = cut.cut === "side" ? [{ q: hex.q + cut.room, r: hex.r }] : cut.cut === "end" ? [diagonal(x >= mid.x, cut.room), diagonal(x < mid.x, cut.room)] : [diagonal(cut.rx > 0, cut.rz)];
    const pos = tries.find(isFloor);
    return pos ? { pos, x, z } : null;
  }

  /**
   * Stand the walls' copies (see wallMarks) where the walls are now. One cut down to a kerb for the camera hides
   * nobody, and has no copy.
   */
  private markWalls() {
    if (!this.host.terrain() || !this.wallMarks) return;
    const m = new THREE.Matrix4();
    this.wallTiles.forEach((tile, i) => {
      if (this.lowered.has(key(this.host.tiles()[tile]))) m.makeScale(0, 0, 0);
      else this.host.terrain()!.getMatrixAt(tile, m);
      this.wallMarks!.setMatrixAt(i, m);
    });
    this.wallMarks.instanceMatrix.needsUpdate = true;
  }

  /**
   * Indoors, the walls between the camera and the room are cut down to a
   * kerb, like a doll's house, so the room can be seen from any side.
   */
  lowerNearWalls() {
    const turn = Math.round(this.host.yaw() * 20);
    const terrain = this.host.terrain();
    if (!terrain || turn === this.wallTurn) return;
    this.wallTurn = turn;
    const m = new THREE.Matrix4();
    const upright = new THREE.Quaternion();
    const kerb = tileTop({ q: 0, r: 0, biome: "wall", h: 0.22 } as Tile);
    // A wall away from the camera stands its full height; the low front wall, seen from behind, comes up a little.
    const raised = tileTop({ q: 0, r: 0, biome: "wall", h: 0.9 } as Tile);
    const was = [...this.lowered].join("|");
    this.lowered.clear();
    this.host.tiles().forEach((t, i) => {
      if ((t.biome as string) !== "wall") return;
      const { x, z } = hexToWorld(t);
      const toward = (x - this.host.middle().x) * Math.sin(this.host.yaw()) + (z - this.host.middle().z) * Math.cos(this.host.yaw());
      if (toward > 0.6) this.lowered.add(key(t));
      const top = toward > 0.6 ? kerb : Math.max(raised, tileTop(t));
      // A squared wall's whole column is put away: its half stands in its place, at the same height.
      const half = this.halfWallMeshes.get(key(t));
      if (half) {
        half.position.y = top;
        // In the colour its whole column was painted, so it stands among the others as one of them.
        if (terrain.instanceColor) terrain.getColorAt(i, (half.material as THREE.MeshLambertMaterial).color);
      }
      m.compose(new THREE.Vector3(x, top, z), upright, half ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(1, 1, 1));
      terrain.setMatrixAt(i, m);
    });
    terrain.instanceMatrix.needsUpdate = true;
    this.markWalls();
    this.hideLoweredWallProps();
    // A wall cut down (or stood back up) and the pieces hung on it change every light's shadows.
    if ([...this.lowered].join("|") !== was) this.host.ambience().stirAll();
  }

  /** Things hung on a wall that has been cut down for the camera would float in the air: hide them until it stands again. */
  hideLoweredWallProps() {
    for (const g of this.host.furniture()) {
      const wall = g.userData.wallKey as string | undefined;
      if (wall) g.visible = !this.lowered.has(wall);
    }
    for (const pane of this.panes.children) pane.visible = !this.lowered.has(pane.userData.wallKey as string);
    for (const panel of this.wallPanels.children) panel.visible = !this.lowered.has(panel.userData.wallKey as string);
  }

  /**
   * Gives a room windows onto another view: `outside` is a backdrop (the Harbor), drawn off screen and
   * shown through panes set into the back wall. Null takes them away.
   */
  setOutlook(outside: Outlook | null) {
    this.outlook = outside;
    this.outlookMap?.dispose();
    this.outlookMap = null;
    if (outside) {
      const map = new THREE.CanvasTexture(outside.canvas);
      map.magFilter = THREE.NearestFilter;
      map.minFilter = THREE.NearestFilter;
      map.generateMipmaps = false;
      map.colorSpace = THREE.SRGBColorSpace;
      this.outlookMap = map;
    }
    this.buildPanes(this.host.state());
  }

  /**
   * The pub's walls dressed inside to go with the inn outside: on every side of a tall wall that faces the floor,
   * a sheet of oak boards to waist height under a rail, cream plaster above, and a timber beam along the top
   * (panelTexture), from the floor up to where the wall's top starts to round over. Each wall hex's sheets are
   * one mesh, hidden with the wall when it is cut down for the camera.
   */
  buildWallPanels(state: RenderState) {
    for (const panel of this.wallPanels.children) (panel as THREE.Mesh).geometry.dispose();
    this.wallPanels.clear();
    const dressing = state.walls ?? (state.kind === "pub" ? "pub" : null);
    if (!dressing) return;
    let material = this.panelMaterials.get(dressingKey(dressing));
    if (!material) {
      material = new THREE.MeshLambertMaterial({ map: typeof dressing === "string" ? WALL_DRESSINGS[dressing]() : wallpaperTexture(dressing.id, dressing.look) });
      this.panelMaterials.set(dressingKey(dressing), material);
    }
    const byWall = new Map<string, number[][]>();
    // Along the wall as it is drawn (hutroom.ts `wallSheets`), straight runs and corners and all. The sheet's
    // pattern is laid by distance along the wall, one sheet to a unit, so it runs on unbroken from hex to hex.
    const repeat = 2 * WALL_FACE_HALF;
    for (const s of wallSheets(state.map, this.squared)) {
      const tile = tileAt(state.map, s.pos);
      if (!tile) continue;
      const top = tileTop(tile) - TILE_FILLET;
      const lift = 0.006;
      const [tx, tz] = [s.nz, -s.nx];
      const corner = (x: number, z: number, y: number, v: number) => [x + s.nx * lift, y, z + s.nz * lift, s.nx, 0, s.nz, (x * tx + z * tz) / repeat, v];
      // Two triangles, left to right as seen from the room, the sheet's foot on the floor.
      const a = corner(s.x0, s.z0, FLOOR_TOP, 0);
      const b = corner(s.x1, s.z1, FLOOR_TOP, 0);
      const c = corner(s.x1, s.z1, top, 1);
      const d = corner(s.x0, s.z0, top, 1);
      const list = byWall.get(key(s.pos)) ?? [];
      list.push(a, b, c, a, c, d);
      byWall.set(key(s.pos), list);
    }
    for (const [wall, verts] of byWall) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(verts.flatMap((v) => v.slice(0, 3)), 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(verts.flatMap((v) => v.slice(3, 6)), 3));
      geometry.setAttribute("uv", new THREE.Float32BufferAttribute(verts.flatMap((v) => v.slice(6, 8)), 2));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.receiveShadow = true;
      mesh.userData.wallKey = wall;
      mesh.visible = !this.lowered.has(wall);
      this.wallPanels.add(mesh);
    }
  }
  /** One material for each way of dressing walls, made the first time it is wanted. */
  private panelMaterials = new Map<string, THREE.MeshLambertMaterial>();

  /** The windows themselves: a few panes along the back wall, each showing its own slice of the one picture. */
  buildPanes(state: RenderState | null) {
    for (const pane of this.panes.children) {
      pane.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
    }
    this.panes.clear();
    if (!this.outlookMap || !state?.indoors) return;
    // The back wall is the row furthest from the door. Its faces, left to right as seen from the room.
    const back = wallFaces(state.map)
      .filter((f) => f.pos.r === 0)
      .map((f) => ({ ...f, at: this.wallSide(f.pos, f.side) }))
      .sort((a, b) => a.at.x - b.at.x);
    if (back.length === 0) return;
    const count = Math.min(OUTLOOK_PANES, back.length);
    const frame = new THREE.MeshLambertMaterial({ color: "#4a3520", flatShading: true });
    for (let i = 0; i < count; i++) {
      // Spread evenly along the wall, leaving its ends clear.
      const face = back[Math.round(((i + 0.5) / count) * (back.length - 1))];
      const spot = this.wallSpot(face.pos, face.side, 0, PANE.y);
      const pane = new THREE.Group();
      pane.position.copy(spot.at).addScaledVector(new THREE.Vector3(face.at.nx, 0, face.at.nz), 0.03);
      pane.rotation.y = spot.yaw;
      pane.userData.wallKey = key(face.pos);
      // The glass: this pane's slice of the picture, lit from outside and not by the room.
      const glass = new THREE.PlaneGeometry(PANE.w, PANE.h);
      const uv = glass.getAttribute("uv") as THREE.BufferAttribute;
      for (let v = 0; v < uv.count; v++) uv.setX(v, (i + uv.getX(v)) / count);
      const view = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: this.outlookMap, toneMapped: false }));
      view.userData.glow = true;
      pane.add(view);
      // A wooden frame round it, and a bar down and across the middle.
      const bar = (w: number, h: number, x: number, y: number) => {
        const piece = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), frame);
        piece.position.set(x, y, 0.01);
        pane.add(piece);
      };
      bar(PANE.w + 0.1, 0.06, 0, PANE.h / 2 + 0.02);
      bar(PANE.w + 0.1, 0.06, 0, -PANE.h / 2 - 0.02);
      bar(0.06, PANE.h + 0.1, -PANE.w / 2 - 0.02, 0);
      bar(0.06, PANE.h + 0.1, PANE.w / 2 + 0.02, 0);
      bar(0.03, PANE.h, 0, 0);
      bar(PANE.w, 0.03, 0, 0);
      this.panes.add(pane);
    }
    this.hideLoweredWallProps();
  }

  /** Once a frame: has the backdrop draw itself, every other frame, and takes its new picture. */
  showOutlook(frame: number, now: number, flash: number) {
    if (!this.outlook || !this.outlookMap || this.panes.children.length === 0) return;
    if (frame % 2 !== 0) return;
    this.outlook.step(now, flash);
    this.outlookMap.needsUpdate = true;
  }

  /** Where a wall piece hangs: on side `side` of wall hex `pos`, `x` along it and `y` up from the floor; and which way it faces. */
  wallSpot(pos: HexPos, side: number, x: number, y: number): { at: THREE.Vector3; yaw: number } {
    const f = this.wallSide(pos, side);
    return { at: new THREE.Vector3(f.x + f.tx * x, FLOOR_TOP + y, f.z + f.tz * x), yaw: Math.atan2(f.nx, f.nz) };
  }

  /**
   * Where the pointer would hang a wall piece `mount` big: on the side of a
   * back or side wall it is over (or, over the floor, the nearest such side
   * beside it), as far along and as high as it points, kept on that side.
   */
  aimAtWall(mount: { w: number; h: number }): PlaceTarget | null {
    const ground = this.host.raycaster.intersectObject(this.host.terrain()!)[0];
    // A squared wall is its half column, not a hex of the ground: the pointer is on it if that is what it meets first.
    const half = this.host.raycaster.intersectObjects(this.halfWalls.children)[0];
    const hit = half && (!ground || half.distance <= ground.distance) ? half : ground;
    if (!hit) return null;
    const t = hit === half ? this.host.tiles().find((tile) => key(tile) === (half.object.userData.wallKey as string)) : hit.instanceId === undefined ? undefined : this.host.tiles()[hit.instanceId];
    if (!t) return null;
    const point = hit.point;
    let pos: HexPos;
    let side: number;
    let y = this.wallY;
    if (t.biome === "wall") {
      if (this.lowered.has(key(t))) return null;
      pos = { q: t.q, r: t.r };
      const mid = hexToWorld(pos);
      const sides = this.hangable.get(key(t));
      if (!sides?.length) return null;
      // The side the pointer is nearest, of those that face the room.
      const score = (s: number) => {
        const f = this.wallSide(pos, s);
        return f.nx * (point.x - mid.x) + f.nz * (point.z - mid.z);
      };
      // (On a squared wall the sides that face the room lie along one straight face: the one whose stretch of it the pointer is nearest.)
      const near = (s: number) => {
        const f = this.wallSide(pos, s);
        return Math.hypot(point.x - f.x, point.z - f.z);
      };
      side = this.squared.has(key(t)) ? sides.reduce((a, b) => (near(b) < near(a) ? b : a)) : sides.reduce((a, b) => (score(b) > score(a) ? b : a));
      // On the face of the wall (not its top), the height is where the pointer is.
      if (hit.face && Math.abs(hit.face.normal.y) < 0.5) y = point.y - FLOOR_TOP;
    } else if (t.biome === "floor") {
      // Over the floor beside a wall: the nearest side facing it, at the last height used.
      let best: { pos: HexPos; side: number; d: number } | null = null;
      HEX_DIRS.forEach((dir) => {
        const w = { q: t.q + dir.q, r: t.r + dir.r };
        if (this.lowered.has(key(w))) return;
        const back = HEX_DIRS.findIndex((o) => o.q === -dir.q && o.r === -dir.r);
        if (!this.hangable.get(key(w))?.includes(back)) return;
        const f = this.wallSide(w, back);
        const d = Math.hypot(point.x - f.x, point.z - f.z);
        if (d < 0.6 && (!best || d < best.d)) best = { pos: w, side: back, d };
      });
      if (!best) return null;
      ({ pos, side } = best);
    } else return null;
    const f = this.wallSide(pos, side);
    const along = Math.max(0, WALL_FACE_HALF - mount.w / 2);
    // (A squared wall's sides are each a third of its straight face: `tx,tz` is that much shorter than a unit.)
    const x = Math.max(-along, Math.min(along, ((point.x - f.x) * f.tx + (point.z - f.z) * f.tz) / (f.tx * f.tx + f.tz * f.tz)));
    y = Math.max(WALL_ITEM_BOTTOM + mount.h / 2, Math.min(WALL_ITEM_TOP - mount.h / 2, y));
    this.wallY = y;
    return { pos, x: round(x), z: 0, wall: { side, y: round(y) } };
  }
}
