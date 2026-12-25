// Aiming a gun by hand: the guns your hero stands at follow the pointer, a harpoon is drawn back while the press is
// held and loosed as it is let go, a cannon fires as it is pressed. These listen before the map does, so a press on the
// water by a gun is neither a walk nor a pan.

import * as THREE from "three";
import { STATIONS, framePage, hullOf, shipFrame, type Station } from "@heylets/world";
import { AimArc } from "../../render/aimArc";
import type { Cannons } from "./cannons";
import type { Harpoons } from "./harpoons";
import { DECK_TOP, FIRED_HOLD_MS, SEA_TOP, SQRT3, deckTop } from "./measures";
import type { Sea } from "./sea";

/** How far round a harpoon gun turns from straight out over the rail (radians). */
const SWIVEL_MAX = 1.35;
/** Where whoever mans a harpoon gun stands, behind its handle (in the swivel's own frame, outboard being +x). */
const MAN_AT = -1.0;
/** Where whoever mans a cannon stands, inboard of its breech (world units from its turntable's middle). */
const CANNON_MAN_AT = 0.85;

/** How long a harpoon takes to draw to its full reach, held down (ms): let go sooner and it flies that share of the way. */
const DRAW_MS = 1100;
/** The least share of the way a harpoon flies, however quickly it is let go. */
const DRAW_MIN = 0.12;

/** The guns your hero mans, and the hands on them. */
export class GunAim {
  constructor(
    private readonly sea: Sea,
    private readonly cannons: Cannons,
    private readonly harpoons: Harpoons,
  ) {
    sea.group.add(this.aim.group);
    this.power.innerHTML = "<span></span>";
    this.power.hidden = true;
    sea.renderer.canvas.parentElement?.appendChild(this.power);
    // Before the map's own handlers (the canvas's): a press on the water by a gun is the gun's, not a walk or a pan.
    addEventListener("pointermove", this.onMove, true);
    addEventListener("pointerdown", this.onDown, true);
    addEventListener("pointerup", this.onUp, true);
    addEventListener("pointercancel", this.onUp, true);
  }

  dispose() {
    removeEventListener("pointermove", this.onMove, true);
    removeEventListener("pointerdown", this.onDown, true);
    removeEventListener("pointerup", this.onUp, true);
    removeEventListener("pointercancel", this.onUp, true);
    this.power.remove();
    if (this.manned) this.sea.renderer.setManning(this.manned, null);
  }

  /**
   * Aiming a harpoon by hand: the guns your hero stands at (with whether each is ready and how to loose it), the arc
   * and reticle drawn for it, where the pointer is over the water, and a shot being drawn (held down).
   */
  private guns: { station: Station; ready: boolean }[] = [];
  private fire: ((station: Station, aim: { x: number; y: number }) => void) | null = null;
  private readonly aim = new AimArc();
  private pointer: { x: number; y: number; client: { x: number; y: number } } | null = null;
  private drawing: { station: Station; since: number; pointerId: number } | null = null;
  /** Whose hero is at a gun and working it (WorldRenderer.setManning), and which way the gun points (world, a unit). */
  private manned: string | null = null;
  private pointing = new THREE.Vector3();
  private camera: THREE.PerspectiveCamera | null = null;
  private readonly ray = new THREE.Raycaster();
  private readonly water = new THREE.Plane(new THREE.Vector3(0, 1, 0), -SEA_TOP);
  private readonly power: HTMLDivElement = Object.assign(document.createElement("div"), { className: "harpoon-power" });

  /** The guns your hero stands at, and how to loose one (zone/actions.ts `harpoon`): told by the view each time it draws. */
  setGuns(guns: { station: Station; ready: boolean }[], fire: (station: Station, aim: { x: number; y: number }) => void, self?: string) {
    // Leaving the gun: whoever manned it lets go and goes back to their hex.
    if (this.manned && (guns.length === 0 || this.manned !== self)) {
      this.sea.renderer.setManning(this.manned, null);
      this.manned = null;
    }
    if (guns.length > 0 && self) this.manned = self;
    // A cannon nobody mans now swings back square.
    for (const id of [...this.cannons.cannonAims.keys()]) if (!guns.some((g) => g.station.id === id)) this.cannons.cannonAims.delete(id);
    this.guns = guns;
    this.fire = fire;
    if (this.drawing && !guns.some((g) => g.station.id === this.drawing!.station.id)) this.drawing = null;
  }

  /** A point on the water under the pointer, in the ship's frame; null off the water or the canvas. */
  private frameAt(client: { x: number; y: number }): { x: number; y: number } | null {
    const canvas = this.sea.renderer.canvas;
    if (!this.camera || !this.sea.v) return null;
    const box = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((client.x - box.left) / box.width) * 2 - 1, -((client.y - box.top) / box.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.ray.intersectPlane(this.water, new THREE.Vector3());
    if (!hit) return null;
    // The sea as drawn is swung round by her heading (`turned`): back to the rules' own frame.
    this.sea.swing(hit, -this.sea.turned);
    const mid = framePage(this.sea.v, { x: 0, y: 0 });
    return { x: hit.x / SQRT3 - mid.x, y: mid.y - hit.z / SQRT3 };
  }

  /** The gun the pointer is on the side of, with where the shot would land: in reach, drawn `share` of the way. */
  private aimed(share = 1): { gun: { station: Station; ready: boolean }; land: { x: number; y: number } } | null {
    if (!this.sea.v || !this.pointer) return null;
    const p = this.pointer;
    // Only out over the water beside her, on the gun's own side.
    if (Math.abs(p.x) <= hullOf(this.sea.v).widthAt(Math.max(-hullOf(this.sea.v).aft, Math.min(hullOf(this.sea.v).fore, p.y)))) return null;
    const gun = this.guns.find((g) => g.station.side * p.x > 0);
    if (!gun) return null;
    const from = shipFrame(this.sea.v, gun.station.pos);
    const [dx, dy] = [p.x - from.x, p.y - from.y];
    const far = Math.hypot(dx, dy);
    if (!(far > 0)) return null;
    const def = STATIONS[gun.station.kind];
    const reach = Math.min(far, def.farReach ?? def.reach ?? far) * share;
    return { gun, land: { x: from.x + (dx / far) * reach, y: from.y + (dy / far) * reach } };
  }

  /**
   * Turn a gun to point along `dx, dz` (world), no further round than it goes; and stand whoever mans it behind its
   * handle, facing down the barrel.
   */
  private train(station: Station, dx: number, dz: number) {
    if (station.kind === "cannon") return this.trainCannon(station, dx, dz);
    const swivel = this.sea.models.get(station.id)?.userData.swivel as THREE.Object3D | undefined;
    if (!swivel) return;
    // Its barrel lies along +x to starboard, -x to port; turned by `turn` about the post it points (side cos, -side sin).
    const s = station.side;
    const turn = Math.max(-SWIVEL_MAX, Math.min(SWIVEL_MAX, Math.atan2(-dz * s, dx * s)));
    swivel.rotation.y += (turn - swivel.rotation.y) * 0.35;
    this.pointing.set(s * Math.cos(swivel.rotation.y), 0, -s * Math.sin(swivel.rotation.y));
    if (!this.manned) return;
    const at = this.sea.onSwivel(station, MAN_AT, 0).setY(this.sea.v ? deckTop(this.sea.v, station.pos) : DECK_TOP);
    this.sea.renderer.setManning(this.manned, { at, face: Math.atan2(this.pointing.x, this.pointing.z) });
  }

  /**
   * A cannon your hero mans, trained to point along `dx, dz` (its turntable eases round: trainCannons); and they stand
   * behind its breech, weapon put away, hands out to it, facing down the barrel.
   */
  private trainCannon(station: Station, dx: number, dz: number) {
    const model = this.sea.models.get(station.id);
    if (!model) return;
    this.cannons.cannonAims.set(station.id, { x: model.position.x + dx, z: model.position.z + dz });
    const pivot = model.userData.pivot as THREE.Object3D | undefined;
    if (!this.manned || !pivot) return;
    pivot.updateWorldMatrix(true, false);
    const at = pivot.localToWorld(new THREE.Vector3(-station.side * CANNON_MAN_AT, 0, 0)).setY(this.sea.v ? deckTop(this.sea.v, station.pos) : DECK_TOP);
    const turn = pivot.rotation.y;
    this.sea.renderer.setManning(this.manned, { at, face: Math.atan2(station.side * Math.cos(turn), -station.side * Math.sin(turn)) });
  }

  /** The share of the way a shot held down since `since` would fly. */
  private drawn(since: number): number {
    return Math.max(DRAW_MIN, Math.min(1, (performance.now() - since) / DRAW_MS));
  }

  tick(clock: number, camera: THREE.PerspectiveCamera) {
    this.camera = camera;
    // (A cannon is not drawn back: it fires where it is aimed.)
    const share = this.drawing && this.drawing.station.kind !== "cannon" ? this.drawn(this.drawing.since) : 1;
    const aimed = this.aimed(share);
    // The gun your hero mans follows the aim (or lies straight out over the rail with nothing aimed at), and they
    // turn with it at its handle.
    const gun = this.drawing ? this.guns.find((g) => g.station.id === this.drawing!.station.id) : (aimed?.gun ?? this.guns[0]);
    if (gun && this.sea.v) {
      const to = aimed && aimed.gun.station.id === gun.station.id ? this.sea.seaAt(aimed.land) : null;
      const from = this.sea.models.get(gun.station.id)?.position;
      if (to && from) this.train(gun.station, to.x - from.x, to.z - from.z);
      else this.train(gun.station, gun.station.side, 0);
    }
    const showing = aimed && (!this.drawing || aimed.gun.station.id === this.drawing.station.id);
    if (!showing || !this.sea.v) {
      this.aim.hide();
      this.power.hidden = true;
      return;
    }
    // The reticle sits where the pointer aims (in reach); the arc out to it shows only while a shot is drawn back,
    // filling from the gun toward it as the power builds (and the shot lands where it has filled to).
    const target = this.aimed(1)?.land ?? aimed.land;
    const land = this.sea.seaAt(target);
    // (A cannon's arc shows whole while it is loaded: there is nothing to draw back.)
    const fill = aimed.gun.station.kind === "cannon" ? (aimed.gun.ready ? 1 : 0) : this.drawing ? share : 0;
    this.aim.set(this.sea.muzzle(aimed.gun.station), new THREE.Vector3(land.x, SEA_TOP, land.z), aimed.gun.ready || !!this.drawing, fill);
    this.aim.update(clock);
    // The power bar, by the pointer, while a shot is drawn.
    this.power.hidden = !this.drawing || this.drawing.station.kind === "cannon";
    if (this.drawing && this.pointer) {
      const box = this.sea.renderer.canvas.getBoundingClientRect();
      this.power.style.left = `${this.pointer.client.x - box.left}px`;
      this.power.style.top = `${this.pointer.client.y - box.top + 26}px`;
      (this.power.firstElementChild as HTMLElement).style.width = `${share * 100}%`;
      this.power.classList.toggle("full", share >= 1);
    }
  }

  private onMove = (e: PointerEvent) => {
    const frame = this.frameAt({ x: e.clientX, y: e.clientY });
    this.pointer = frame ? { ...frame, client: { x: e.clientX, y: e.clientY } } : null;
  };

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0 || e.target !== this.sea.renderer.canvas || this.guns.length === 0) return;
    this.onMove(e);
    const aimed = this.aimed();
    if (!aimed || !aimed.gun.ready) return;
    // The press is the gun's: drawing the harpoon back, not a walk or a pan of the map.
    e.stopPropagation();
    e.preventDefault();
    // A cannon is not drawn back: it fires the moment it is pressed, where it is aimed (and its letting go is swallowed).
    if (aimed.gun.station.kind === "cannon" && this.sea.v) {
      // (Just fired, before the room has said so: not loaded, whatever the view still thinks.)
      if (performance.now() - (this.cannons.firedAt.get(aimed.gun.station.id) ?? -Infinity) < FIRED_HOLD_MS) return;
      this.cannons.firedAt.set(aimed.gun.station.id, performance.now());
      this.cannons.loaded.delete(aimed.gun.station.id);
      const from = shipFrame(this.sea.v, aimed.gun.station.pos);
      this.fire?.(aimed.gun.station, { x: aimed.land.x - from.x, y: aimed.land.y - from.y });
      this.swallowUp = e.pointerId;
      return;
    }
    this.drawing = { station: aimed.gun.station, since: performance.now(), pointerId: e.pointerId };
  };

  private swallowUp: number | null = null;
  private onUp = (e: PointerEvent) => {
    if (this.swallowUp === e.pointerId) {
      this.swallowUp = null;
      e.stopPropagation();
      e.preventDefault();
      return;
    }
    const drawing = this.drawing;
    if (!drawing || e.pointerId !== drawing.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    this.drawing = null;
    if (e.type === "pointercancel" || !this.sea.v) return;
    this.onMove(e);
    const aimed = this.aimed(this.drawn(drawing.since));
    if (!aimed || aimed.gun.station.id !== drawing.station.id) return;
    const from = shipFrame(this.sea.v, drawing.station.pos);
    const land = this.sea.seaAt(aimed.land);
    // A harpoon is seen flying at once (its strike is told after); a cannon's shot is played when the room says it
    // was fired (events), with what it hit.
    if (drawing.station.kind === "harpoon") this.harpoons.shoot(drawing.station, new THREE.Vector3(land.x, SEA_TOP, land.z), true);
    this.fire?.(drawing.station, { x: aimed.land.x - from.x, y: aimed.land.y - from.y });
  };
}
