// The pieces standing in a room (and the pub's fittings), and the one being carried: its ghost, where it would go, and the
// floor's hexes shown under it. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it
// needs of the renderer as a FurnitureHost. What each piece looks like is props.ts's.
import * as THREE from "three";
import type { RenderState, PlaceTarget, SceneProp } from "../WorldRenderer";
import type { Ground } from "./ground";
import type { Walls } from "./walls";
import type { Picker } from "./picker";
import type { HexPos } from "@heylets/core";
import { type RoomLight, TILE_RADIUS } from "../ambience";
import { type WallSheet, wallSheets, tileAt, hexAt, BIG_REACH } from "@heylets/world";
import { disposeHexGrid, buildHexGrid } from "../hexGrid";
import { key, FLOOR_TOP, tileTop, round } from "./hexes";
import { fishMount } from "../catchArt";
import { propModel, type LightKind, ghostModel, tintGhost } from "../props";
import { yawOf, hexToWorld, SQRT3 } from "../places/placing";

/** A small thing on the floor keeps this close to the middle of its hex. */
const SMALL_REACH = 0.7;

/** What the furniture needs of the renderer. */
export interface FurnitureHost {
  state(): RenderState | null;
  readonly scene: THREE.Scene;
  readonly raycaster: THREE.Raycaster;
  readonly ground: Ground;
  readonly walls: Walls;
  readonly picker: Picker;
  /** Where the pointer is, and whether it is over the room. */
  pointer(): { x: number; y: number; inside: boolean };
  /** The middle of a hex's top, in the world. */
  standAt(pos: HexPos): THREE.Vector3;
  /** Whether the carried piece may go there (its ghost turns red if not). */
  canPlace(target: PlaceTarget): boolean;
  /** The pieces have been built again: the lights in them, and their flames, which flicker. */
  furnished(lights: RoomLight[], flames: THREE.Mesh[]): void;
}

export class Furniture {
  constructor(private readonly host: FurnitureHost) {}

  /** Every piece, as it stands. */
  readonly group = new THREE.Group();
  /** What the pieces standing now were built from: when it is the same, they are left as they are. */
  private builtFrom = "";
  /** Each prop's model, by id, and the unseen sheets over the tops small things can stand on. */
  private models = new Map<string | number, THREE.Group>();
  private surfaces: THREE.Mesh[] = [];
  /** The carried piece, where it would go; and what it was built from. */
  private ghost: THREE.Group | null = null;
  private ghostSig = "";
  /** While a piece is carried, the floor's hexes drawn faintly under it (hexGrid.ts), so the hex it is placed by can be seen. */
  private holdGrid: THREE.LineSegments | null = null;
  private holdGridKey = "";

  /**
   * Slide a piece standing on the floor back against the walls behind it: toward each straight wall (`sheets`,
   * hutroom.ts `wallSheets`) that runs behind the piece within a row's step (1.5 hex radii) of it, until its model
   * touches. The rooms' fittings are set in the middle of their hexes, but a room's walls are cut straight (roomedges.ts), so a row
   * that stops short, or the row along the back, leaves a strip of floor behind what stands there. Measured from
   * the model itself, so any piece in any room stands flush. Only square-on walls (along x or z) push: a slanted
   * face of a whole hex would shove a piece sideways along the wall it stands against.
   */
  private pushFlush(g: THREE.Object3D, sheets: readonly WallSheet[]) {
    // As far as a straight wall can lie behind the middle of the hex next to it, and no further: a piece out in
    // the room is left where it is.
    const REACH = 1.5 * TILE_RADIUS;
    const CLEAR = 0.02;
    g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g, true);
    if (box.isEmpty()) return;
    // The nearest wall behind the piece each way (-x, +x, -z, +z), by how far it is from the piece's back.
    const gaps = new Map<string, { gap: number; nx: number; nz: number }>();
    for (const s of sheets) {
      if (Math.abs(s.nx) < 0.99 && Math.abs(s.nz) < 0.99) continue;
      const [nx, nz] = [Math.round(s.nx), Math.round(s.nz)];
      // The piece's side toward the wall, and the stretch of wall it would meet.
      const back = nx > 0 ? box.min.x - s.x0 : nx < 0 ? s.x0 - box.max.x : nz > 0 ? box.min.z - s.z0 : s.z0 - box.max.z;
      const [lo, hi] = nx !== 0 ? [Math.min(s.z0, s.z1), Math.max(s.z0, s.z1)] : [Math.min(s.x0, s.x1), Math.max(s.x0, s.x1)];
      const [plo, phi] = nx !== 0 ? [box.min.z, box.max.z] : [box.min.x, box.max.x];
      if (Math.min(hi, phi) - Math.max(lo, plo) < 0.05 || back < -0.05 || back > REACH) continue;
      const way = `${nx},${nz}`;
      if (!gaps.has(way) || back < gaps.get(way)!.gap) gaps.set(way, { gap: back, nx, nz });
    }
    for (const { gap, nx, nz } of gaps.values()) {
      if (gap <= CLEAR) continue;
      g.position.x -= nx * (gap - CLEAR);
      g.position.z -= nz * (gap - CLEAR);
    }
  }

  /** Take every piece down. */
  private clear() {
    this.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      (mesh.material as THREE.Material | undefined)?.dispose();
    });
    this.group.clear();
    this.models.clear();
    this.surfaces = [];
  }

  dispose() {
    this.clear();
    this.dropGhost();
    disposeHexGrid(this.holdGrid);
    this.holdGrid = null;
  }

  /** Furniture: rebuilt whenever a piece is added, moved, turned or selected. */
  build(state: RenderState) {
    const props = state.props ?? [];
    const sig = props.map((p) => `${p.id}:${p.model}:${key(p.pos)}:${p.facing}:${p.selected ? 1 : 0}:${p.x ?? 0}:${p.z ?? 0}:${p.y ?? 0}:${p.angle ?? 0}:${p.on ?? ""}:${p.flush ? 1 : 0}`).join("|");
    if (sig === this.builtFrom) return;
    this.builtFrom = sig;
    this.clear();
    /** The flames the ambience flickers. */
    const flames: THREE.Mesh[] = [];
    // Pieces on the floor first, then the small things standing on them, which are hung on their support so they turn and move with it.
    const ordered = [...props.filter((p) => p.on === undefined), ...props.filter((p) => p.on !== undefined)];
    /** The room's walls as they are drawn, for the pieces that stand back against them: found once, when first wanted. */
    let sheets: WallSheet[] | undefined;
    for (const prop of ordered) {
      const g = prop.fish ? fishMount(prop.fish) : propModel(prop.model);
      const base = prop.on !== undefined ? this.models.get(prop.on) : undefined;
      if (prop.on !== undefined && !base) continue;
      if (base) {
        const top = (base.userData.surface as SceneProp["surface"]) ?? { y: 0, w: 0, d: 0 };
        g.position.set(prop.x ?? 0, top.y, prop.z ?? 0);
        g.rotation.y = -(prop.angle ?? 0);
        base.add(g);
      } else if (prop.mount) {
        const { at, yaw } = this.host.walls.wallSpot(prop.pos, prop.facing, prop.x ?? 0, prop.y ?? 0);
        g.position.copy(at);
        g.rotation.y = yaw;
        g.userData.wallKey = key(prop.pos);
        this.group.add(g);
      } else {
        const at = this.host.standAt(prop.pos);
        g.position.set(at.x + (prop.x ?? 0), at.y, at.z + (prop.z ?? 0));
        g.rotation.y = yawOf(prop.facing, prop.angle);
        this.group.add(g);
        if (prop.flush) this.pushFlush(g, (sheets ??= state.indoors ? wallSheets(state.map, this.host.walls.squared) : []));
      }
      g.userData.surface = prop.surface;
      this.models.set(prop.id, g);
      // A lamp or candle holds its light inside its own frame (a lantern's cage, a candle's wick),
      // so its parts would shadow their own light: it casts none. A fire's light sits in front of
      // the hearth, so a hearth or fireplace still casts shadows from the other lights in the room.
      let lamplike = false;
      g.traverse((o) => {
        if (o.userData.light && o.userData.light !== "fire") lamplike = true;
      });
      g.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.userData.propId = prop.id;
        // Flames and glowing panes give light rather than block it; glass lets it through.
        if (o.userData.flame !== undefined) flames.push(o);
        else if (o.userData.selfLit || o.userData.glass) return;
        else {
          o.castShadow = !lamplike;
          o.receiveShadow = true;
        }
      });
      if (prop.surface) {
        // An unseen sheet over its top, which a carried small thing is aimed at.
        const t = prop.surface;
        const sheet = new THREE.Mesh(new THREE.PlaneGeometry(t.w, t.d), new THREE.MeshBasicMaterial({ visible: false }));
        sheet.rotation.x = -Math.PI / 2;
        sheet.position.set(t.x ?? 0, t.y + 0.002, t.z ?? 0);
        sheet.userData.sheetOf = prop.id;
        g.add(sheet);
        this.surfaces.push(sheet);
      }
    }
    this.group.updateMatrixWorld(true);
    // Rings for the piece being handled, and lights wherever a model asks for one.
    const lights: RoomLight[] = [];
    for (const prop of ordered) {
      const g = this.models.get(prop.id);
      if (!g) continue;
      g.traverse((o) => {
        if (o.userData.light) lights.push({ pos: o.getWorldPosition(new THREE.Vector3()), kind: o.userData.light as LightKind, main: !!o.userData.main });
      });
      if (prop.selected && !prop.mount && (prop.covers?.length ?? 0) > 1) {
        // A piece reaching across hexes: outline every hex it covers, as one shape.
        this.group.add(this.coverOutline(prop.covers!));
      } else if (prop.selected) {
        const outer = prop.small ? 0.24 : prop.ring ?? 0.95;
        const inner = prop.small ? 0.18 : outer - 0.13;
        const ring = new THREE.Mesh(new THREE.RingGeometry(inner, outer, prop.mount ? 16 : 6), new THREE.MeshBasicMaterial({ color: "#ffd23f", side: THREE.DoubleSide, depthTest: !prop.small && !prop.mount }));
        if (prop.mount) {
          // Flat on the wall, just in front of the piece, and hidden with it.
          ring.position.set(0, 0, 0.02);
          g.add(ring);
        } else {
          ring.rotation.x = -Math.PI / 2;
          ring.rotation.z = Math.PI / 6;
          ring.position.copy(g.getWorldPosition(new THREE.Vector3())).setY(g.getWorldPosition(new THREE.Vector3()).y + 0.03);
          this.group.add(ring);
        }
        ring.renderOrder = 2;
      }
    }
    this.host.walls.hideLoweredWallProps();
    this.host.furnished(lights, flames);
  }

  /** A flat gold band just inside the outer edges of a group of hexes, on the floor: the selection ring of a piece covering more than one. */
  private coverOutline(hexes: HexPos[]): THREE.Mesh {
    const inside = new Set(hexes.map(key));
    const points: number[] = [];
    const y = FLOOR_TOP + 0.03;
    for (const h of hexes) {
      const { x, z } = hexToWorld(h);
      for (let i = 0; i < 6; i++) {
        // Edge i runs between corners i and i+1; the neighbour across it lies along the bisector.
        const [a, b] = [(i * Math.PI) / 3, ((i + 1) * Math.PI) / 3];
        const mid = (a + b) / 2;
        const nr = Math.round((z + Math.cos(mid) * SQRT3) / 1.5);
        const nq = Math.round((x + Math.sin(mid) * SQRT3) / SQRT3 - nr / 2);
        if (inside.has(key({ q: nq, r: nr }))) continue;
        const corner = (t: number, k: number) => [x + Math.sin(t) * k, y, z + Math.cos(t) * k];
        const [ao, bo, bi, ai] = [corner(a, 0.97), corner(b, 0.97), corner(b, 0.84), corner(a, 0.84)];
        points.push(...ao, ...bo, ...bi, ...ao, ...bi, ...ai);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    const band = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: "#ffd23f", side: THREE.DoubleSide }));
    band.renderOrder = 2;
    return band;
  }

  // ---------- carrying a piece: the ghost that follows the pointer ----------

  /** Show the floor's hex outlines while something is carried (a floor piece or a small thing), gone when it is put down. */
  private showHexes(on: boolean) {
    const state = this.host.state();
    const floor = on && state ? state.map.tiles.filter((t) => t.biome === "floor") : [];
    const id = floor.length ? `${state!.code}:${floor.length}` : "";
    if (id === this.holdGridKey) return;
    this.holdGridKey = id;
    disposeHexGrid(this.holdGrid);
    this.holdGrid = null;
    if (!state || !floor.length) return;
    this.holdGrid = buildHexGrid(floor, (hex) => tileTop(tileAt(state.map, hex)));
    this.host.scene.add(this.holdGrid);
  }

  private dropGhost() {
    if (!this.ghost) return;
    this.host.scene.remove(this.ghost);
    this.ghost.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      (mesh.material as THREE.Material | undefined)?.dispose();
    });
    this.ghost = null;
  }

  /** The ghost of whatever is being carried, rebuilt when that changes. */
  carry() {
    const holding = this.host.state()?.holding ?? null;
    this.showHexes(!!holding);
    const sig = holding ? `${holding.model}:${JSON.stringify(holding.footprint ?? null)}` : "";
    if (sig !== this.ghostSig) {
      this.ghostSig = sig;
      this.dropGhost();
      // A new piece in hand has been aimed nowhere yet.
      this.ghostAt = null;
      if (holding) {
        this.ghost = ghostModel(holding.model);
        const fp = holding.footprint;
        if (fp) {
          // What it will cover, laid on the floor under it: tinted with the ghost, red where it does not fit.
          const plate = new THREE.Mesh(
            fp.round ? new THREE.CircleGeometry(fp.w / 2, 32) : new THREE.PlaneGeometry(fp.w, fp.d),
            new THREE.MeshBasicMaterial({ color: "#bfe8ff", transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }),
          );
          plate.rotation.x = -Math.PI / 2;
          plate.position.set(fp.x ?? 0, 0.015, fp.z ?? 0);
          this.ghost.add(plate);
        }
        this.ghost.visible = false;
        this.host.scene.add(this.ghost);
      }
    }
    this.place();
  }

  /** Where the pointer would set the carried piece down, or null if it is off the room. */
  aim(): PlaceTarget | null {
    const holding = this.host.state()?.holding;
    if (!holding || !this.host.ground.terrain || !this.host.pointer().inside) return null;
    this.host.picker.castFrom(this.host.pointer().x, this.host.pointer().y);
    if (holding.mount) return this.host.walls.aimAtWall(holding.mount);
    if (holding.small) {
      // A top first: aimed at, the thing stands on it, kept inside its edges. Not one hidden with its wall.
      const top = this.host.raycaster.intersectObjects(this.surfaces, false).find((h) => this.models.get(h.object.userData.sheetOf as string | number)?.visible !== false);
      if (top) {
        const id = top.object.userData.sheetOf as string | number;
        const base = this.models.get(id)!;
        const t = base.userData.surface as NonNullable<SceneProp["surface"]>;
        const local = base.worldToLocal(top.point.clone());
        const x = Math.max((t.x ?? 0) - t.w / 2, Math.min((t.x ?? 0) + t.w / 2, local.x));
        const z = Math.max((t.z ?? 0) - t.d / 2, Math.min((t.z ?? 0) + t.d / 2, local.z));
        const prop = this.host.state()?.props?.find((p) => p.id === id);
        return { pos: prop?.pos ?? { q: 0, r: 0 }, x: round(x), z: round(z), on: id };
      }
    }
    // Over the half hex of floor a cut wall gave up: the piece is anchored on the floor hex beside it, pushed that way.
    const strip = this.host.walls.cutFloorUnder();
    const hit = strip ? undefined : this.host.raycaster.intersectObject(this.host.ground.terrain)[0];
    if (!strip && (!hit || hit.instanceId === undefined)) return null;
    let pos = strip ? strip.pos : { q: this.host.ground.tiles[hit!.instanceId!].q, r: this.host.ground.tiles[hit!.instanceId!].r };
    let [px, pz] = strip ? [strip.x, strip.z] : [hit!.point.x, hit!.point.z];
    const fp = holding.footprint;
    if (!strip && !holding.small && fp && Math.hypot(fp.x ?? 0, fp.z ?? 0) > 0.3) {
      // A long piece is held by its middle: the hex it is anchored on is back along it from the pointer.
      const turn = -yawOf(holding.facing, holding.angle);
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const [fx, fz] = [fp.x ?? 0, fp.z ?? 0];
      [px, pz] = [px - (fx * c - fz * s), pz - (fx * s + fz * c)];
      pos = hexAt(px, pz);
    }
    const mid = hexToWorld(pos);
    let x = px - mid.x;
    let z = pz - mid.z;
    const d = Math.hypot(x, z);
    // Wherever the pointer is is where it goes: nothing pulls it to the middle of a hex (the floor shows no hexes).
    const reach = holding.small ? SMALL_REACH : BIG_REACH;
    if (d > reach) [x, z] = [(x / d) * reach, (z / d) * reach];
    return { pos, x: round(x), z: round(z) };
  }

  /**
   * Where the carried piece was last aimed while the pointer was over the room. With the pointer off the canvas (on
   * the buttons that turn it, say), the ghost stays there rather than vanishing, so a turn can be seen as it is made.
   */
  private ghostAt: PlaceTarget | null = null;

  place() {
    const ghost = this.ghost;
    const holding = this.host.state()?.holding;
    if (!ghost || !holding) return;
    if (this.host.pointer().inside) this.ghostAt = this.aim();
    const target = this.ghostAt;
    ghost.visible = !!target;
    if (!target) return;
    const base = target.on !== undefined ? this.models.get(target.on) : undefined;
    if (target.wall) {
      const { at, yaw } = this.host.walls.wallSpot(target.pos, target.wall.side, target.x, target.wall.y);
      ghost.position.copy(at);
      ghost.rotation.y = yaw;
    } else if (base) {
      const t = base.userData.surface as NonNullable<SceneProp["surface"]>;
      ghost.position.copy(base.localToWorld(new THREE.Vector3(target.x, t.y + 0.004, target.z)));
      // Props only ever turn about the vertical, so the support's yaw is all there is to add.
      ghost.rotation.y = new THREE.Euler().setFromQuaternion(base.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y - holding.angle;
    } else {
      const at = this.host.standAt(target.pos);
      // Anchored off the floor (a long piece held near a wall): drawn at floor height all the same, and red.
      const map = this.host.state()?.map;
      const y = map && tileAt(map, target.pos)?.biome === "floor" ? at.y : FLOOR_TOP;
      ghost.position.set(at.x + target.x, y + 0.004, at.z + target.z);
      ghost.rotation.y = yawOf(holding.facing, holding.angle);
    }
    tintGhost(ghost, this.host.canPlace(target));
  }

  /** A prop's model, by its id. */
  object(id: string | number): THREE.Object3D | undefined {
    return this.models.get(id);
  }

  /** Every prop's model. */
  standing(): Iterable<THREE.Object3D> {
    return this.models.values();
  }

  /** The prop under the pointer, if any. */
  under(): string | number | null {
    this.host.picker.castFrom(this.host.pointer().x, this.host.pointer().y);
    const hit = this.host.raycaster.intersectObject(this.group, true).find((h) => h.object.userData.propId !== undefined && !h.object.userData.sheetOf);
    return hit ? (hit.object.userData.propId as string | number) : null;
  }
}
