// The camera over a map: where it looks, from how far, which way and how steeply; whoever it follows and any shot it
// frames; and the lens, which a game in the world borrows. A part of WorldRenderer (see "The renderer's parts" in the
// README): it is given what it needs of the renderer as a CameraHost, and the renderer keeps the public methods. The
// player's hands on it (dragging, pinching, keys) are input.ts's.
import * as THREE from "three";
import type { RenderState, WorldMinigame } from "../WorldRenderer";
import type { HexPos } from "@heylets/core";
import { CameraButtons } from "./cameraButtons";
import { readFollow, writeFollow } from "../cameraFollow";
import { CombatView, type CutSpot } from "../cutaway";
import { FightCamera, type Box, SHOT_BOX, type ShotEnd, FLOOR_RANGE, type Lens } from "../fightCamera";
import { worldToHex } from "../footsteps";
import { hexToWorld } from "../places/placing";
import { nearFor } from "../apart";

/** Nearest and farthest the camera may sit from what it looks at. */
export const MIN_ZOOM = 7;
const MAX_ZOOM = 40;
/** On a map of the world (RenderState.far): how far back the camera may pull, and where it starts. */
const FAR_MAX_ZOOM = 66;
const FAR_ZOOM = 40;
/** The angle equal to `to` (mod a full turn) that is closest to `from`, so easing takes the short way round. */
function nearestTurn(from: number, to: number): number {
  const full = Math.PI * 2;
  return to + Math.round((from - to) / full) * full;
}
/** The camera's usual tilt (about 47° above the horizon) and how far it may be tipped. */
const DEFAULT_PITCH = Math.atan2(0.78, 0.72);
/** A room is looked into from lower down than a map under the open sky (the player can still tip it either way). */
const INDOOR_PITCH = 0.58;
const MIN_PITCH = 0.42;
const MAX_PITCH = 1.25;
/** In a fight, with the combat view on, the camera looks down this much more steeply than the player has it (see `pitchWanted`). */
const COMBAT_LIFT = 0.15;
/** Camera distance per unit of zoom, kept from when the tilt was fixed. */
const CAMERA_REACH = Math.hypot(0.72, 0.78);

/** What the camera needs of a figure it follows, frames or keeps clear. */
export interface FollowedFigure {
  root: THREE.Object3D;
  /** Where it stands, in the world. */
  feet: THREE.Vector3;
  /** How high its head is over its feet. */
  head: number;
  /** The rest of the way it is walking. */
  path: readonly unknown[];
}

/** What the camera needs of the renderer. */
export interface CameraHost {
  readonly camera: THREE.PerspectiveCamera;
  /** What the view is drawn in. */
  container(): HTMLElement;
  /** The render clock, in seconds. */
  clock(): number;
  /** The player asked for less motion. */
  still(): boolean;
  state(): RenderState | null;
  unit(id: string): FollowedFigure | undefined;
  /** The middle of a hex's top, in the world. */
  standAt(pos: HexPos): THREE.Vector3;
  /** The hexes your hero can walk to. */
  reach(): ReadonlyMap<string, { pos: HexPos }>;
  /** The hex under the pointer, while the pointer is over the map. */
  pointedHex(): HexPos | null;
  /** Whether the map has been shown yet. */
  revealed(): boolean;
}

export class CameraRig {
  constructor(private readonly host: CameraHost) {
    this.buttons = new CameraButtons(this.combat, () => this.toggleFollow());
    this.showFollow();
  }

  /** A backdrop's fixed point of view (see setVantage). */
  private vantage: { from: THREE.Vector3; to: THREE.Vector3 } | null = null;
  /** The camera's normal field of view, which a minigame may widen. */
  private baseFov = 35;
  /**
   * A minigame's own controls lying over the view (a pub table's dock), and how much of it they cover: a share of
   * the height along the bottom, or of the width down the right side. The game is framed in the rest. `cover` eases
   * toward `coverGoal`, so the view slides rather than jumps as the controls change size.
   */
  private coverEl: HTMLElement | null = null;
  private coverGoal = { bottom: 0, right: 0 };
  private cover = { bottom: 0, right: 0 };
  private coverObserver: ResizeObserver | null = null;
  /** The view offset last set on the camera for the cover, to skip setting it again unchanged. */
  private coverShift = "";
  /**
   * How far up the picture is moved, as a share of its height, so that the middle of it is the middle of what the
   * bars leave clear (setClear); it eases toward `riseGoal`.
   */
  private riseNow = 0;
  private riseGoal = 0;

  /** What the camera looks at, easing toward `targetGoal`. */
  readonly target = new THREE.Vector3();
  private targetGoal = new THREE.Vector3();
  /** How far back it is going (`camDist` eases toward it), and how far back the player has it. */
  private dist = 24;
  userDist = 24;
  /** How far back it is now, as zoom is counted. */
  camDist = 24;
  /** How far back the camera may pull on this map. */
  private maxZoom = MAX_ZOOM;
  /**
   * Which way the camera looks from, as a turn about the vertical axis. 0 is
   * the default view from the south. `yaw` eases toward `yawGoal`; `userYaw`
   * is what the player chose.
   */
  yaw = 0;
  private yawGoal = 0;
  private userYaw = 0;
  /** The turn this map opens at (RenderState.homeYaw), which the turn buttons' sixths are counted from. */
  private homeYaw = 0;
  /** How steeply the camera looks down, in radians above the horizon. Eases toward `pitchGoal`; `userPitch` is the player's choice. */
  pitch = DEFAULT_PITCH;
  private pitchGoal = DEFAULT_PITCH;
  private userPitch = DEFAULT_PITCH;
  /** The camera's own buttons, over the view (cameraButtons.ts). */
  readonly buttons: CameraButtons;
  /**
   * The camera keeps your own hero centred as they walk (see cameraFollow.ts). Panning the map turns it off;
   * the button turns it back on. A fight's framing wins while it lasts.
   */
  private follow = readFollow();
  /** Following is paused because the view was sent somewhere else (lookAt); it picks up when your hero next walks. */
  private followHeld = false;
  /**
   * The combat view (cutaway.ts): on a battle map, what stands in the way of a fight gives way so it can be read.
   * Only a view that says whether a fight is on (`setCombat`) has it.
   */
  readonly combat = new CombatView();
  /** The camera in a fight (fightCamera.ts): whoever's turn it is is followed, and a shot from afar is framed whole. Ahead of following your own hero. */
  readonly fight = new FightCamera();
  /** The camera goes only where the player takes it (setStill): nobody followed, no shot framed, nothing looked at of itself. */
  private cameraStill = false;
  /** Where on screen a framed shot must fit: clear of the fight's panels as they were last measured (see frameShot). */
  private shotBox: Box = SHOT_BOX;
  /** How far this turn's walk reaches from your hero, in world units, and the reach it was measured for (see combatSpots). */
  private combatReach: { of: unknown; far: number } = { of: null, far: 0 };

  private get camera(): THREE.PerspectiveCamera {
    return this.host.camera;
  }

  /** How far back it stands now, in world units. */
  get away(): number {
    return this.camDist * CAMERA_REACH;
  }

  /** Which way the usual view looks from: the camera's bearing about what it looks at (radians, as a unit's turn). */
  viewBearing(): number {
    return this.yaw;
  }

  /** For a backdrop: where it is seen from and what it looks at, and how wide a view that is (degrees, top to bottom). */
  setVantage(from: THREE.Vector3, to: THREE.Vector3, fov: number) {
    this.vantage = { from, to };
    this.baseFov = fov;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }

  /** The hex the camera is looking at: the one under the middle of the view. */
  focus(): HexPos {
    return worldToHex(this.target.x, this.target.z);
  }

  /** Send the view to `pos`. `auto`: the game sends it there of itself (a fight starting, a bell rung), not the player: not while still. */
  lookAt(pos: HexPos, auto = false) {
    if (auto && this.cameraStill) return;
    // Sent to look at something else: no longer on whoever's turn it is, or on a shot.
    this.fight.takeOver();
    this.targetGoal.copy(this.host.standAt(pos));
    this.dist = this.userDist;
    if (this.following) {
      this.followHeld = true;
      this.showFollow();
    }
  }

  /**
   * In a fight, keep this unit centred from now on (whoever's turn it has become), wherever it goes; null for
   * nobody (the fight is over). Ahead of following your own hero. A pan, or lookAt, stops it until the unit next
   * sets off on a walk or a jump.
   */
  watch(id: string | null) {
    this.fight.watch(id);
  }

  /**
   * A shot from `from` at the units or hexes in `to`: unless every one of them is already well on screen where
   * the camera is going, the view draws back to take them all in until the function returned is called (it has
   * landed), stays a moment, and goes back. `floor`: how low on the screen they may be shown (-1 the bottom edge,
   * 1 the top), clear of whatever the view's own panels cover along the bottom.
   */
  frameShot(from: string, to: (string | HexPos)[], floor?: number): () => void {
    const ends = (): ShotEnd[] =>
      [from, ...to].flatMap((end): ShotEnd[] => {
        if (typeof end !== "string") return [{ feet: this.host.standAt(end), height: 1.2 }];
        const unit = this.host.unit(end);
        return unit && unit.root.visible ? [{ feet: unit.feet, height: unit.head }] : [];
      });
    // (Measured afresh for each shot, but one box for all shots framed together: the last one's.)
    if (floor !== undefined && Number.isFinite(floor)) this.shotBox = { ...SHOT_BOX, bottom: Math.max(FLOOR_RANGE.min, Math.min(FLOOR_RANGE.max, floor)) };
    return this.fight.shoot(ends, this.host.clock(), this.targetGoal, this.dist, this.lens());
  }

  /** Every shot being framed (frameShot) has landed: what was showing them was cut short. */
  shotsDone() {
    this.fight.landAll();
  }

  /** Open the lens to `fov`, and move the picture left and up by these shares of its width and height. */
  private aimLens(fov: number, left: number, up: number) {
    const shift = left > 0.0005 || up > 0.0005 ? `${left.toFixed(4)},${up.toFixed(4)}` : "";
    if (Math.abs(fov - this.camera.fov) <= 0.01 && shift === this.coverShift) return;
    this.camera.fov = fov;
    // In the view's own pixels: setViewOffset also sets the camera's aspect from them (fullWidth / fullHeight).
    const w = Math.max(1, this.host.container().clientWidth);
    const h = Math.max(1, this.host.container().clientHeight);
    if (shift) this.camera.setViewOffset(w, h, left * w, up * h, w, h);
    else this.camera.clearViewOffset();
    this.coverShift = shift;
    this.camera.updateProjectionMatrix();
  }

  /**
   * What lies over the top and the foot of the view, in screen pixels: whatever is looked at is kept in the middle of
   * the rest. For a phone, where the bars take half the screen and the middle of the whole is hard by their edge.
   */
  setClear(top: number, foot: number) {
    this.riseGoal = Math.max(0, Math.min(0.3, (foot - top) / 2 / Math.max(1, this.host.container().clientHeight)));
  }

  /** How the camera is set to look, apart from where and from how far (for framing a shot). */
  private lens(): Lens {
    return { fov: this.camera.fov, aspect: this.camera.aspect, yaw: this.yawGoal, pitch: this.pitchGoal, reach: CAMERA_REACH, box: this.shotBox, rise: this.riseGoal };
  }

  /**
   * The setting "Camera follows the action", off (cameraFollow.ts cameraStill): the camera never moves of itself. Nobody is followed, your hero or whoever's turn it is, no
   * shot is framed and nothing is looked at for you (lookAt `auto`); it goes only where you pan it, or send it.
   */
  setStill(on: boolean) {
    this.cameraStill = on;
    if (on) this.fight.takeOver();
  }

  /** Keep your hero centred (or stop). Turning it on brings the camera back to them, easing there. */
  setFollow(on: boolean) {
    this.follow = on;
    this.followHeld = false;
    writeFollow(on);
    this.showFollow();
  }

  /** The follow button, or its key: follow if the camera is not (or is held off), stop if it is. */
  toggleFollow() {
    this.setFollow(!this.following);
  }

  /** Your own hero is being kept centred now. */
  private get following(): boolean {
    return this.follow && !this.followHeld;
  }

  /** The camera is keeping someone centred: your own hero, or whoever's turn it is. */
  get onSomeone(): boolean {
    return this.following || this.fight.following;
  }

  private showFollow() {
    this.buttons.showFollow(this.following);
  }

  /** Turn the view freely by an angle. */
  turn(radians: number) {
    this.userYaw += radians;
    this.yaw = this.yawGoal = this.userYaw;
  }

  /** Tip the view up or down by an angle; `ease` glides there instead of jumping. */
  tiltBy(radians: number, ease = false) {
    this.userPitch = Math.max(MIN_PITCH, Math.min(MAX_PITCH, this.userPitch + radians));
    this.pitchGoal = this.pitchWanted();
    if (!ease) this.pitch = this.pitchGoal;
  }

  /**
   * How steeply the camera should look down: as the player has it; and, in a fight with the combat view on, a
   * little more steeply than that (COMBAT_LIFT), so more of the ground shows over what stands on it. The lift is
   * laid on top of the player's own tilt and never set against it: every tip of theirs still moves the view by
   * as much, the lift dwindles to nothing as they bring the camera down toward the horizon, and it is gone with
   * the fight (or the combat view), leaving the camera where they had it. None for whoever asked for less motion.
   */
  private pitchWanted(): number {
    if (!this.combat.enabled || !this.combat.on || !this.combat.fighting || this.host.still()) return this.userPitch;
    const share = Math.max(0, Math.min(1, (this.userPitch - MIN_PITCH) / (DEFAULT_PITCH - MIN_PITCH)));
    return Math.min(MAX_PITCH, this.userPitch + COMBAT_LIFT * share);
  }

  /**
   * For a battle map's view, once it knows and whenever it changes: whether your hero is in a fight, and which
   * map this is. Having been told, the view has the combat view (cutaway.ts): on by itself while a fight lasts,
   * and the player's to switch with its button or V at any time.
   */
  setCombat(fighting: boolean, map: string) {
    this.combat.setFight(fighting, map);
    // Out of the fight, nobody's turn is followed: following your own hero (if on) takes over again.
    if (!fighting) this.fight.watch(null);
  }

  /** How far on the combat view is, 0 to 1, for what a view draws itself and would have give way with the rest. */
  get cutaway(): number {
    return this.combat.shown;
  }

  /**
   * The places the combat view keeps clear, the most important first: whoever's turn it is and your own hero,
   * widely; the hex under the pointer; then everyone else in the fight (out of one, the rest of the party),
   * nearest the middle of the view first.
   */
  private combatSpots(): CutSpot[] {
    const state = this.host.state();
    if (!state) return [];
    const first: CutSpot[] = [];
    const rest: CutSpot[] = [];
    const add = (id: string, wide: boolean) => {
      const unit = this.host.unit(id);
      if (!unit || !unit.root.visible) return;
      // On your own turn in a fight, as far round your hero as this turn's walk reaches: every hex they could go to is seen.
      let r = wide ? 3.4 : 2;
      if (id === state.you && !state.freeRoam && this.host.reach().size > 1) {
        if (this.combatReach.of !== this.host.reach()) {
          let far = 0;
          for (const step of this.host.reach().values()) {
            const at = hexToWorld(step.pos);
            far = Math.max(far, Math.hypot(at.x - unit.feet.x, at.z - unit.feet.z));
          }
          this.combatReach = { of: this.host.reach(), far };
        }
        r = Math.max(r, Math.min(7.5, this.combatReach.far + 0.9));
      }
      (wide ? first : rest).push({ id, x: unit.feet.x, y: unit.feet.y, z: unit.feet.z, r });
    };
    for (const h of state.heroes) if (!h.down) add(h.id, h.id === state.you || !!h.active);
    for (const u of state.units ?? []) if (u.hostile && !u.down) add(u.id, !!u.active);
    const hovered = this.host.pointedHex();
    if (hovered) {
      const at = this.host.standAt(hovered);
      first.push({ id: "hover", x: at.x, y: at.y, z: at.z, r: 1.7 });
    }
    const far = (s: CutSpot) => (s.x - this.target.x) ** 2 + (s.z - this.target.z) ** 2;
    return [...first, ...rest.sort((a, b) => far(a) - far(b))];
  }

  /** Turn the view by whole hex sides (60°), easing there. */
  rotateBy(steps: number) {
    const step = Math.PI / 3;
    // Snap to the nearest side first (counted from the turn the map opened at), so repeated presses land on
    // clean angles and six of them come back to where the view began.
    this.userYaw = (Math.round((this.userYaw - this.homeYaw) / step) + steps) * step + this.homeYaw;
    this.yawGoal = this.userYaw;
  }

  /** A new map opens at its own turn, from as far off and as high up as suits it. */
  open(state: RenderState) {
    this.homeYaw = state.homeYaw ?? 0;
    this.userYaw = this.yaw = this.yawGoal = this.homeYaw;
    // A room is framed whole: closer for a hut, further back for the pub.
    if (state.indoors) this.userDist = this.camDist = state.map.grid.cols > 10 ? 21 : 15;
    // And from lower down than the open air is, so you look across the room at its far wall more than down on its floor.
    if (state.indoors) this.userPitch = this.pitch = this.pitchGoal = INDOOR_PITCH;
    else if (state.lowView) this.userPitch = this.pitch = this.pitchGoal = MIN_PITCH;
    // A map of the world is looked at from a long way up, and by one unchanging light: it is there to be read.
    this.maxZoom = state.far ? FAR_MAX_ZOOM : MAX_ZOOM;
    if (state.far) this.userDist = this.camDist = FAR_ZOOM;
  }

  /** The map is drawn anew: back to where the player has the camera. `me`: where your own hero is; `first`: the map has only just opened. */
  settle(me: THREE.Vector3 | null, first: boolean, indoors: boolean) {
    this.dist = this.userDist;
    this.yawGoal = nearestTurn(this.yaw, this.userYaw);
    this.pitchGoal = this.userPitch;
    // A room is small enough to see whole, so indoors the camera stays on its middle.
    // Following, the camera starts on your hero indoors too.
    if (first && me && (this.follow || !indoors)) this.target.copy(me);
    if (first && me && !indoors) this.targetGoal.copy(me);
  }

  /** Look straight at a point, at once. */
  centre(at: { x: number; y: number; z: number }) {
    this.target.copy(at);
    this.targetGoal.copy(this.target);
  }

  /** Glide to look at a point. */
  glideTo(x: number, y: number, z: number) {
    this.targetGoal.set(x, y, z);
  }

  /** Stand this far off at once, as zoom is counted: for a picture of something, framed by whoever takes it (dev/scenes). */
  standOff(dist: number) {
    this.camDist = this.userDist = dist;
  }

  /** The player's own zoom: how far back the camera stands, as far as this map allows. */
  zoomTo(dist: number) {
    this.userDist = Math.max(MIN_ZOOM, Math.min(this.maxZoom, dist));
    this.dist = this.userDist;
  }

  /** Slide the view right and up, at a speed that covers the screen in about a second and a half. */
  slide(x: number, y: number, dt: number) {
    const speed = this.host.container().clientHeight * 0.7 * dt;
    // panBy takes a drag: dragging left moves the view right, so the signs are flipped.
    if (x || y) this.panBy(-x * speed, y * speed);
  }

  /** A game in the world is over: the lens is the map's own again, whatever the game's controls covered. */
  leaveGame() {
    this.cover = { bottom: 0, right: 0 };
    if (this.camera.fov !== this.baseFov || this.coverShift) {
      this.camera.fov = this.baseFov;
      this.camera.clearViewOffset();
      this.coverShift = "";
      this.camera.updateProjectionMatrix();
    }
  }

  /** The view is this many pixels now. */
  fitTo(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // A view offset for a minigame's cover is set again next frame, in the new size.
    if (this.coverShift) this.coverShift = "resized";
  }

  dispose() {
    this.coverObserver?.disconnect();
    this.buttons.root.remove();
  }

  /**
   * Move the camera on: to whoever it follows or a shot being framed, shaken, or to a backdrop's fixed spot. The answer
   * is how far off what it looks at is. `playing`: a game in the world has the lens (see frameGame).
   */
  step(dt: number, playing: boolean): number {
    const ease = 1 - Math.exp(-dt * 6);
    // In a fight, a shot from afar is framed whole, from the one who lets it go to wherever it lands; then the
    // camera goes back to where it was going.
    const shot = this.cameraStill ? null : this.fight.aim(this.host.clock(), this.lens(), this.userDist, this.maxZoom);
    if (shot) {
      this.targetGoal.copy(shot.at);
      this.dist = shot.dist;
    }
    // Following: the camera's goal is the feet (the middle of the hex they stand on) of whoever's turn it is in a
    // fight, or else your own hero's, wherever they have got to.
    const watched = !this.cameraStill && this.fight.following && this.fight.watched ? this.host.unit(this.fight.watched) : undefined;
    const you = this.host.state()?.you;
    const mine = !this.cameraStill && !watched && this.follow && you ? this.host.unit(you) : undefined;
    if (mine) {
      if (this.followHeld && mine.path.length > 0) {
        this.followHeld = false;
        this.showFollow();
      }
    }
    const followed = watched ?? (mine && !this.followHeld ? mine : undefined);
    if (followed && !this.fight.framing) this.targetGoal.set(followed.feet.x, followed.feet.y, followed.feet.z - 0.25);

    this.target.lerp(this.targetGoal, ease);
    // Coming in from an opening view (see swoop), the camera takes its time coming down and round, and does not
    // start until the map is there to be seen.
    const settle = this.swooping > 0 ? (this.host.revealed() ? 1 - Math.exp(-dt * 1.7) : 0) : ease;
    if (this.host.revealed()) this.swooping = Math.max(0, this.swooping - dt);
    // (On a battle map the combat view may have the camera a little steeper while a fight lasts: see pitchWanted.)
    if (this.combat.enabled) this.pitchGoal = this.pitchWanted();
    this.camDist += (this.dist - this.camDist) * settle;
    this.yaw += (this.yawGoal - this.yaw) * settle;
    this.pitch += (this.pitchGoal - this.pitch) * settle;
    const reach = this.away;
    const flat = reach * Math.cos(this.pitch);
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * flat,
      this.target.y + reach * Math.sin(this.pitch),
      this.target.z + Math.cos(this.yaw) * flat,
    );
    this.camera.lookAt(this.target);
    // Shaken (see shake): rocked about where it should be, less and less, and back.
    if (this.shakeLeft > 0) {
      this.shakeLeft = Math.max(0, this.shakeLeft - dt);
      const k = this.shakeBy * (this.shakeLeft / this.shakeFor) ** 2;
      this.camera.position.x += Math.sin(this.host.clock() * 57) * k;
      this.camera.position.y += Math.sin(this.host.clock() * 43 + 1.3) * k * 0.6;
      this.camera.position.z += Math.sin(this.host.clock() * 51 + 2.1) * k;
    }
    // A backdrop is seen from one fixed spot, as through a window, not from the roving camera.
    if (this.vantage) {
      this.camera.position.copy(this.vantage.from);
      this.camera.lookAt(this.vantage.to);
      this.target.copy(this.vantage.to);
    }
    const focus = this.camera.position.distanceTo(this.target);
    // The picture, moved up clear of the bars over its foot (setClear); a game, below, frames itself in its own way.
    this.riseNow = Math.abs(this.riseGoal - this.riseNow) < 0.0005 ? this.riseGoal : this.riseNow + (this.riseGoal - this.riseNow) * (1 - Math.exp(-dt * 6));
    if (!playing) this.aimLens(this.baseFov, 0, this.riseNow);
    return focus;
  }

  /** How wide for its height the part of the view is that a game's controls leave clear, easing as they change size. */
  gameAspect(dt: number): number {
    // The game's controls cover part of the view: it is framed in the rest, as if that were the whole window.
    const ease = 1 - Math.exp(-dt * 6);
    this.cover.bottom += (this.coverGoal.bottom - this.cover.bottom) * ease;
    this.cover.right += (this.coverGoal.right - this.cover.right) * ease;
    return (this.camera.aspect * (1 - this.cover.right)) / (1 - this.cover.bottom);
  }

  /**
   * Swing the camera from the usual view round and down into a game's own: the bearing, distance and height about the
   * game's look point all ease over together, so it orbits in rather than sliding. The answer is how far off what it
   * looks at is, or null while the usual view still has it.
   */
  frameGame(v: ReturnType<WorldMinigame["frame"]>): number | null {
    const b = Math.max(0, Math.min(1, v.blend));
    let focus: number | null = null;
    if (b > 0) {
      const rel0 = this.camera.position.clone().sub(v.look);
      const rel1 = v.eye.clone().sub(v.look);
      const a0 = Math.atan2(rel0.x, rel0.z);
      let turn = Math.atan2(rel1.x, rel1.z) - a0;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      const bearing = a0 + turn * b;
      const flat = THREE.MathUtils.lerp(Math.hypot(rel0.x, rel0.z), Math.hypot(rel1.x, rel1.z), b);
      const look = this.target.clone().lerp(v.look, b);
      this.camera.position.set(v.look.x + Math.sin(bearing) * flat, v.look.y + THREE.MathUtils.lerp(rel0.y, rel1.y, b), v.look.z + Math.cos(bearing) * flat);
      this.camera.lookAt(look);
      focus = this.camera.position.distanceTo(look);
    }
    // The lens is opened so the game's own field of view spans the clear part of the height, and the view is
    // shifted so the look point sits in the middle of that part (up from a dock along the bottom, left of one on the right).
    const lb = this.cover.bottom * b;
    const lr = this.cover.right * b;
    const want = THREE.MathUtils.lerp(this.baseFov, v.fov ?? this.baseFov, b);
    const fov = lb > 0.001 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(want) / 2) / (1 - lb))) : want;
    this.aimLens(fov, lr / 2, lb / 2 + this.riseNow * (1 - b));
    return focus;
  }

  /** `close`: a game in the world, with things close up to the eye. */
  setNear(close: boolean) {
    // How finely depth is told apart goes by how far out the near plane is: as far as this view allows (apart.ts).
    // A game in the world has things close up to the eye, and keeps it right by the camera.
    const near = close ? nearFor(0) : nearFor(this.camera.position.distanceTo(this.target));
    if (near !== this.camera.near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  /** Tell the scenery's shaders what the combat view keeps clear, for this frame (cutaway.ts). */
  keepClear(dt: number) {
    if (this.combat.enabled) this.combat.frame(dt, this.camera.position, this.combat.on || this.combat.shown > 0 ? this.combatSpots() : []);
  }

  /** Drag the ground along with a finger or the mouse, by this many screen pixels. */
  panBy(dx: number, dy: number) {
    if (dx === 0 && dy === 0) return;
    // Looking around is the player taking the camera: stop following until they ask again (in a fight, whoever's
    // turn it is until they next set off), and let go of any shot being framed, from where the view is now.
    if (this.follow) this.setFollow(false);
    if (this.fight.framing) {
      this.targetGoal.copy(this.target);
      this.userDist = this.dist = this.camDist;
    }
    this.fight.takeOver();
    const k = (this.dist / this.host.container().clientHeight) * 0.75;
    // Slide along the screen's own right and up, whichever way the camera is turned.
    const cos = Math.cos(this.yaw);
    const sin = Math.sin(this.yaw);
    // The ground is foreshortened by the tilt, so a drag up or down covers more of it the lower the camera is.
    const deep = Math.min(2.4, 0.96 / Math.sin(this.pitch));
    this.targetGoal.x -= dx * k * cos + dy * k * deep * sin;
    this.targetGoal.z -= -dx * k * sin + dy * k * deep * cos;
    this.target.copy(this.targetGoal);
  }

  /**
   * The element a minigame keeps its controls in, over the view (null when there is none): the camera frames the
   * game in what it leaves clear, above it when it lies along the bottom, or left of it down the right side.
   */
  setCover(el: HTMLElement | null) {
    if (el === this.coverEl) return;
    if (this.coverEl) this.coverObserver?.unobserve(this.coverEl);
    this.coverEl = el;
    if (el) {
      this.coverObserver ??= new ResizeObserver(() => this.measureCover());
      this.coverObserver.observe(el);
    }
    this.measureCover();
  }

  /** How much of the view a game's controls cover now. */
  measureCover() {
    const el = this.coverEl;
    const box = this.host.container().getBoundingClientRect();
    const r = el?.isConnected ? el.getBoundingClientRect() : null;
    if (!r || !r.width || !r.height || !box.width || !box.height) {
      this.coverGoal = { bottom: 0, right: 0 };
      return;
    }
    // Whichever way round leaves more of the view clear: a dock along the bottom, or one down the right side.
    const bottom = Math.max(0, (box.bottom - r.top) / box.height);
    const right = Math.max(0, (box.right - r.left) / box.width);
    this.coverGoal = bottom <= right ? { bottom: Math.min(bottom, 0.6), right: 0 } : { bottom: 0, right: Math.min(right, 0.6) };
  }

  /** Jolt the camera, `by` world units at first and dying away over `seconds`: a thunderclap, a great blow. Not with reduced motion. */
  shake(by: number, seconds: number) {
    // A stronger jolt still running is not cut short by a smaller one.
    if (this.host.still() || this.shakeBy * (this.shakeLeft / this.shakeFor) ** 2 > by) return;
    this.shakeBy = by;
    this.shakeFor = this.shakeLeft = seconds;
  }
  private shakeBy = 0;
  private shakeFor = 1;
  private shakeLeft = 0;

  /** Seconds left of coming in from an opening view (see swoop). */
  private swooping = 0;

  /**
   * Open on the map from somewhere else and come slowly in to the usual view: from `dist` away (as zoom is
   * counted), tipped to `pitch` (radians above the horizon) and turned `turn` off the map's own bearing.
   * Not for anyone who asked for less motion.
   */
  swoop(dist: number, pitch: number, turn = 0, seconds = 4) {
    if (this.host.still()) return;
    this.camDist = dist;
    this.pitch = Math.max(MIN_PITCH, Math.min(1.5, pitch));
    this.yaw = this.yawGoal + turn;
    this.swooping = seconds;
  }
}
