// What is under a point of the screen: the hex it means, and the figure, the place or the spot of ground that was met
// there. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it needs of the renderer as a
// PickerHost, and the renderer keeps the public methods.
import * as THREE from "three";
import type { RenderState } from "../WorldRenderer";
import type { Ground } from "./ground";
import type { Places } from "./places";
import type { HexPos } from "@heylets/core";
import type { Tile } from "@heylets/world";
import { hexToWorld } from "../places/placing";

/** What picking needs of a figure. */
export interface PickedFigure {
  root: THREE.Object3D;
  /** The plate over its head, which is it as much as its body is. */
  label: THREE.Object3D | null;
  /** Where it stands, or is on its way to. */
  goal: THREE.Vector3;
}

/** What picking needs of the renderer. */
export interface PickerHost {
  readonly camera: THREE.PerspectiveCamera;
  readonly raycaster: THREE.Raycaster;
  canvas(): HTMLCanvasElement;
  state(): RenderState | null;
  units(): Iterable<[string, PickedFigure]>;
  readonly ground: Ground;
  readonly places: Places;
  /** The hex under a deck a view has laid over the water (setDecked), where a ray meets one no further off than `before`. */
  deckedHit(ray: THREE.Ray, before: number): HexPos | null;
}

export class Picker {
  private readonly ground: Ground;
  private readonly raycaster: THREE.Raycaster;

  constructor(private readonly host: PickerHost) {
    this.ground = host.ground;
    this.raycaster = host.raycaster;
  }

  /** The things a view has stood on the map that are worked by standing at them. */
  private stands: { id: string; root: THREE.Object3D; at: HexPos }[] = [];

  /**
   * Things a view stands on the map that are worked by standing at them (a ship's guns and helm): pointing anywhere
   * on one means its hex (`at`), so a click walks there, and it can be lit up under the pointer (`setGlow({ stand })`).
   * Set again to replace them all; none, to clear them.
   */
  setStandPicks(picks: { id: string; root: THREE.Object3D; at: HexPos }[]) {
    this.stands = picks;
  }

  /** One of those, by its id. */
  standOf(id: string): THREE.Object3D | undefined {
    return this.stands.find((p) => p.id === id)?.root;
  }

  /** The nearest of `objects` (and their children) under a point on screen, in client pixels. */
  pickAt(objects: THREE.Object3D[], clientX: number, clientY: number): THREE.Intersection | null {
    const rect = this.host.canvas().getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    this.castFrom(clientX, clientY);
    return this.raycaster.intersectObjects(objects, true)[0] ?? null;
  }

  /** The place whose model the last `pick` landed on, if it landed on one. */
  place: string | null = null;
  /** The figure the last `pick` landed on, if it landed on one. */
  unit: string | null = null;
  /** Where on that figure the pointer met it, in the world. */
  point: THREE.Vector3 | null = null;
  /**
   * Where the last `pick`'s ray met the ground (undefined: nowhere), and the ground it was tried against: null when
   * the pick was settled before the ground was tried. For the frame loop, which wants the same hit for the hero's gaze.
   */
  onGround: THREE.Intersection | undefined;
  private triedOn: THREE.InstancedMesh | null = null;

  /** Where a point of the screen (as a pointer event gives it) is on the canvas, in normalized device coordinates. */
  onCanvas(clientX: number, clientY: number): THREE.Vector2 {
    const rect = this.host.canvas().getBoundingClientRect();
    return new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
  }

  /** Aim the shared ray through a point of the screen. */
  castFrom(clientX: number, clientY: number) {
    this.raycaster.setFromCamera(this.onCanvas(clientX, clientY), this.host.camera);
  }

  /** Where the ray of the last `pick` meets the ground: what it found, if it got as far as trying the ground. */
  groundUnder(): THREE.Intersection | undefined {
    const { terrain } = this.ground;
    if (!terrain) return undefined;
    return this.triedOn === terrain ? this.onGround : this.raycaster.intersectObject(terrain)[0];
  }

  /** The hex whose middle is nearest a point in the world. */
  private hexNearest(at: THREE.Vector3): HexPos | null {
    let best: Tile | null = null;
    let bestD = Infinity;
    for (const t of this.ground.tiles) {
      const w = hexToWorld(t);
      const d = (w.x - at.x) ** 2 + (w.z - at.z) ** 2;
      if (d < bestD) [best, bestD] = [t, d];
    }
    return best && { q: best.q, r: best.r };
  }

  /** The hex a point of the screen means, by what is drawn there: someone's figure, a building, the ground. */
  pick(x: number, y: number): HexPos | null {
    this.place = null;
    this.triedOn = null;
    this.onGround = undefined;
    if (!this.ground.terrain) return null;
    this.castFrom(x, y);
    // A figure stands up out of its hex, so a click on it (or on the plate over its head) would
    // otherwise land on the ground behind. Clicking someone (other than yourself) means the hex they stand on.
    {
      this.unit = null;
      this.point = null;
      // Only figures that are shown: a ray meets hidden ones as well (three.js casts past `visible`), and one unseen
      // must not catch a click meant for whoever is drawn there.
      const entries = [...this.host.units()].filter(([id, u]) => id !== this.host.state()?.you && u.root.visible);
      const others = entries.map(([, u]) => u);
      const onFigure = this.raycaster.intersectObjects(others.flatMap((u) => (u.label?.visible ? [u.root, u.label] : [u.root])), true)[0];
      const within = (root: THREE.Object3D, o: THREE.Object3D | null): boolean => !!o && (o === root || within(root, o.parent));
      const unit = onFigure && others.find((u) => u.label === onFigure.object || within(u.root, onFigure.object));
      if (unit) {
        this.unit = entries.find(([, u]) => u === unit)?.[0] ?? null;
        this.point = onFigure.object === unit.label ? null : onFigure.point.clone();
        const best = this.hexNearest(unit.goal);
        if (best) return best;
      }
    }
    const hit = this.raycaster.intersectObject(this.ground.terrain)[0];
    this.triedOn = this.ground.terrain;
    this.onGround = hit;
    // Water decked over (a ship's hull past her deck's tiles): pointing at that deck means the hex under it.
    {
      const over = this.host.deckedHit(this.raycaster.ray, hit?.distance ?? Infinity);
      if (over) return over;
    }
    // A building stands up out of several hexes: pointing at it means its door, not the ground behind its roof.
    {
      const places = this.host.places.group.children.filter((g) => g.userData.door && g.visible);
      const onPlace = this.raycaster.intersectObjects(places, true)[0];
      if (onPlace && (!hit || onPlace.distance < hit.distance)) {
        let o: THREE.Object3D | null = onPlace.object;
        while (o && !o.userData.door) o = o.parent;
        if (o) {
          this.place = (o.userData.poiId as string | undefined) ?? null;
          return { ...(o.userData.door as HexPos) };
        }
      }
    }
    // Something worked by standing at it (a ship's gun or helm, setStandPicks): pointing at it means its hex.
    if (this.stands.length > 0) {
      const onStand = this.raycaster.intersectObjects(this.stands.map((p) => p.root), true)[0];
      if (onStand && (!hit || onStand.distance < hit.distance)) {
        const pick = this.stands.find((p) => {
          let o: THREE.Object3D | null = onStand.object;
          while (o && o !== p.root) o = o.parent;
          return !!o;
        });
        if (pick) return { ...pick.at };
      }
    }
    // The landing on a map (the longboat, a mooring post) stands up off its hex: pointing anywhere on it means that hex, not the
    // ground seen through or behind it (zoneScenery.ts keeps an unseen column for each to be hit).
    if (this.ground.scenery && this.ground.scenery.picks.length > 0) {
      const onGate = this.raycaster.intersectObjects(this.ground.scenery.picks, false)[0];
      if (onGate && (!hit || onGate.distance < hit.distance)) {
        const at = onGate.object.getWorldPosition(new THREE.Vector3());
        const best = this.hexNearest(at);
        if (best) return best;
      }
    }
    if (!hit || hit.instanceId === undefined) return null;
    const t = this.ground.tiles[hit.instanceId];
    return { q: t.q, r: t.r };
  }
}
