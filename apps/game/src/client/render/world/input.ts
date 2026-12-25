// The player's hands on a map: the pointer and touches (pointing, tapping, holding, dragging, turning, pinching), the
// wheel and the keys. What each means for the camera is told to the CameraRig, and what is tapped or pointed at is told to
// the view through its callbacks. A part of WorldRenderer (see "The renderer's parts" in the README): it is given what it
// needs of the renderer as an InputHost, and the renderer keeps the public methods.
//
// Pointer handling covers mouse and touch. One pointer pans (or taps a hex if it barely moves); two pointers pinch to zoom
// and pan together.
import * as THREE from "three";
import type { CameraRig } from "./cameraRig";
import type { Picker } from "./picker";
import type { RendererCallbacks, RenderState, WorldMinigame, PlaceTarget } from "../WorldRenderer";
import type { HexPos } from "@heylets/core";
import { type FingerPress, SEEN_MS } from "../../holdTap";
import { key } from "./hexes";
import { PINCH_PAN_SLACK } from "../cameraFollow";
import { SQRT3 } from "../places/placing";

/** Below 1 makes a pinch zoom less than the fingers move. */
const PINCH_DAMPING = 0.55;
/** With hold-to-confirm on (setFingerPress "hold"), how long a finger stays still on a hex for that to count as a tap. */
const TAP_HOLD_MS = 400;
/** How far a finger may wander, in pixels, and still have tapped (a mouse: 6). As a drag of a thing allows (dragDrop.ts). */
const TOUCH_SLOP = 10;
/** Keys that slide the view, as [right, forward]. */
const PAN_KEYS: Record<string, [number, number]> = {
  w: [0, 1], s: [0, -1], a: [-1, 0], d: [1, 0],
  arrowup: [0, 1], arrowdown: [0, -1], arrowleft: [-1, 0], arrowright: [1, 0],
};

/** What the player's hands need of the renderer. */
export interface InputHost {
  readonly canvas: HTMLCanvasElement;
  readonly camera: THREE.PerspectiveCamera;
  readonly rig: CameraRig;
  readonly picker: Picker;
  readonly callbacks: RendererCallbacks;
  /** The render clock, in seconds. */
  clock(): number;
  state(): RenderState | null;
  /** A game played in the world, which has the pointer and the keys while it is on. */
  game(): WorldMinigame | null;
  /** Another hex is pointed at, or none. */
  hoverMoved(): void;
  /** The prop under the pointer, if any. */
  propUnder(): string | number | null;
  /** Where the pointer would set the carried piece down, or null if it is off the room. */
  aim(): PlaceTarget | null;
  /** Stand the ghost of the carried piece where the pointer is. */
  placeGhost(): void;
  /** Dev server only: the finishing pass off, or on again. */
  togglePost(): void;
}

export class Input {
  private readonly rig: CameraRig;
  private readonly picker: Picker;
  private readonly callbacks: RendererCallbacks;

  constructor(private readonly host: InputHost) {
    this.rig = host.rig;
    this.picker = host.picker;
    this.callbacks = host.callbacks;
    this.holdRing = document.createElement("div");
    this.holdRing.className = "hold-ring";
    this.holdRing.style.setProperty("--hold-ms", `${TAP_HOLD_MS}ms`);
    this.holdRing.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="track" cx="20" cy="20" r="17"/><circle class="fill" cx="20" cy="20" r="17" pathLength="1"/></svg>';
    const { canvas } = host;
    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("pointerleave", this.onPointerLeave);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });
    canvas.addEventListener("contextmenu", this.onContextMenu);
  }

  /** The point on the ground under the pointer, when it was last over the map. */
  gaze: THREE.Vector3 | null = null;
  /** The prop under the pointer, for its tooltip. */
  private hoverProp: string | number | null = null;
  /** The place whose model is under the pointer, as last told to `onHoverPlace`. */
  private hoveredPlace: string | null = null;
  /** The hex pointed at, or that a finger last touched. */
  hovered: HexPos | null = null;
  /** Active pointers on the canvas, by id. Two of them make a pinch. */
  private touches = new Map<number, { x: number; y: number }>();
  private pinch: { dist: number; x: number; y: number; zoom: number; angle: number } | null = null;
  /** The current drag turns the camera instead of panning it. */
  private rotating = false;
  /** Movement keys held down right now (W A S D and the arrows), for sliding the view. */
  private heldKeys = new Set<string>();
  /**
   * While following, where a pinch started (its midpoint), or where the finger left down after one is: touches
   * near it only zoom and turn. Once they wander PINCH_PAN_SLACK away it is a pan, and following stops.
   */
  private panFrom: { x: number; y: number } | null = null;
  /** `button`: which mouse button the press began with (0 the main one, as a finger or pen always is). */
  readonly pointer = { x: 0, y: 0, downX: 0, downY: 0, down: false, dragged: false, dirty: false, inside: false, button: 0 };
  /** How a finger's press on the map acts (setFingerPress). */
  private fingerPress: FingerPress = "tap";
  /** When the press now down began, by the browser's own stamp: a slow frame between down and up does not lengthen a tap. */
  private pressedAt = 0;
  /**
   * What the press now down will do on letting go: "tap" acts as ever; "hold" (a finger, with hold-to-confirm on)
   * only shows the hex unless it is held long enough, when it acts there and then and becomes "held"; "release" (a
   * finger, aiming in a fight) acts on letting go if it was down long enough to see what it would do.
   */
  private press: FingerPress | "held" = "tap";
  private holdTimer = 0;
  /** The ring that fills round a held finger. */
  readonly holdRing: HTMLDivElement;
  /** The last figure clicked, where on it, and when: a blow of yours at it lands where you clicked (see `strikePoint`). */
  clickedOn: { unit: string; at: THREE.Vector3; clock: number } | null = null;

  /** A game played in the world, which has the pointer and the keys while it is on. */
  private get game(): WorldMinigame | null {
    return this.host.game();
  }

  /** Hear the keys: while this view has the screen. */
  listen() {
    addEventListener("keydown", this.onKeyDown);
    addEventListener("keyup", this.onKeyUp);
    addEventListener("blur", this.onBlur);
  }

  /** Stop hearing them. */
  unlisten() {
    removeEventListener("keydown", this.onKeyDown);
    removeEventListener("keyup", this.onKeyUp);
    removeEventListener("blur", this.onBlur);
  }

  /** Put away: nothing is held down any more, and the pointer is not over it. */
  letGo() {
    this.dropKeys();
    this.pointer.down = this.pointer.inside = false;
  }

  /** Stop sliding by the keys held down now. */
  dropKeys() {
    this.heldKeys.clear();
  }

  dispose() {
    const { canvas } = this.host;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerUp);
    canvas.removeEventListener("pointerleave", this.onPointerLeave);
    canvas.removeEventListener("wheel", this.onWheel);
    canvas.removeEventListener("contextmenu", this.onContextMenu);
    this.unlisten();
    this.cancelHold();
    this.holdRing.remove();
  }

  /** Each frame: what the pointer is over now, if it has moved since the last. */
  lookUnder() {
    if (this.pointer.dirty && this.pointer.inside && !this.game) {
      this.pointer.dirty = false;
      this.setHovered(this.picker.pick(this.pointer.x, this.pointer.y));
      this.setHoveredPlace(this.picker.place);
      // Where on the ground the pointer is, for your hero to look toward.
      const ground = this.picker.groundUnder();
      if (ground) this.gaze = (this.gaze ?? new THREE.Vector3()).copy(ground.point);
      this.tellSpot(ground);
      if (this.host.state()?.holding) this.host.placeGhost();
      if (this.callbacks.onPropHover) {
        const prop = this.host.propUnder();
        if (prop !== this.hoverProp) this.callbacks.onPropHover((this.hoverProp = prop));
      }
    }
  }

  /** Each frame: held movement keys slide the view. */
  slideByKeys(dt: number) {
    if (this.heldKeys.size > 0) {
      let x = 0;
      let y = 0;
      for (const key of this.heldKeys) {
        x += PAN_KEYS[key]?.[0] ?? 0;
        y += PAN_KEYS[key]?.[1] ?? 0;
      }
      this.rig.slide(x, y, dt);
    }
  }

  private onPointerDown = (e: PointerEvent) => {
    const { canvas } = this.host;
    if (this.game) {
      e.preventDefault();
      this.game.press?.(this.picker.onCanvas(e.clientX, e.clientY), this.host.camera);
      return;
    }
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Capture is a nicety (keeps a drag alive off the canvas); carry on without it.
    }
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    // A tap on a touch screen comes with no move before it, so the press itself says the pointer is over the canvas.
    // Without this, placing a carried piece by tapping (aim() needs it) did nothing on a phone.
    this.pointer.inside = true;
    if (this.touches.size === 1) {
      // Right button, or Shift or Alt with the left, turns the view instead of sliding it.
      this.rotating = e.button === 2 || e.shiftKey || e.altKey;
      this.pointer.down = true;
      this.pointer.dragged = false;
      this.pointer.button = e.button;
      this.pointer.downX = this.pointer.x = e.clientX;
      this.pointer.downY = this.pointer.y = e.clientY;
      // A finger has no hover before it: the hex it comes down on is worked out now, as a pointer's move would have it.
      if (e.pointerType === "touch") this.pointer.dirty = true;
      this.press = e.pointerType === "touch" && !this.rotating ? this.fingerPress : "tap";
      this.pressedAt = e.timeStamp;
      if (this.press === "hold") this.armHold(e.clientX, e.clientY);
      else if (this.press === "release") this.showPressed();
    } else if (this.touches.size === 2) {
      // A second finger: this is a pinch, never a tap.
      this.cancelHold();
      this.pointer.dragged = true;
      this.rotating = false;
      this.pinch = { ...this.pinchState(), zoom: this.rig.userDist };
      this.panFrom = { x: this.pinch.x, y: this.pinch.y };
    }
  };

  /** Distance between the two touches, their midpoint, and the angle of the line between them. */
  private pinchState(): { dist: number; x: number; y: number; angle: number } {
    const [a, b] = [...this.touches.values()];
    return { dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  }

  /** The hex under the pointer, while the pointer is over the map. */
  get hex(): HexPos | null {
    return this.pointer.inside ? this.hovered : null;
  }

  private onContextMenu = (e: Event) => e.preventDefault();

  private onKeyDown = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement | null;
    if (e.metaKey || e.ctrlKey || e.altKey || (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
    if (this.game) {
      if (this.game.key?.(e)) e.preventDefault();
      return;
    }
    if (e.key === "q" || e.key === "Q") this.rig.rotateBy(-1);
    else if (e.key === "e" || e.key === "E") this.rig.rotateBy(1);
    else if (e.key === "r" || e.key === "R") this.rig.tiltBy(0.18, true);
    else if (e.key === "f" || e.key === "F") this.rig.tiltBy(-0.18, true);
    else if (e.key === "c" || e.key === "C") this.rig.toggleFollow();
    else if ((e.key === "v" || e.key === "V") && this.rig.combat.enabled && !e.repeat) this.rig.combat.toggle();
    else if (import.meta.env.DEV && (e.key === "o" || e.key === "O")) this.host.togglePost();
    else if (PAN_KEYS[e.key.toLowerCase()]) {
      this.heldKeys.add(e.key.toLowerCase());
      // Arrow keys would otherwise scroll whatever panel has focus.
      if (e.key.startsWith("Arrow")) e.preventDefault();
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.key.toLowerCase());
  };

  /** A key released while the window is elsewhere never sends keyup; do not keep sliding. */
  private onBlur = () => this.heldKeys.clear();

  /** True while a touch is still within the slack of where a pinch began (see `panFrom`): it does not pan. */
  private holdPan(x: number, y: number): boolean {
    if (!this.panFrom) return false;
    if (this.rig.onSomeone && Math.hypot(x - this.panFrom.x, y - this.panFrom.y) < PINCH_PAN_SLACK) return true;
    this.panFrom = null;
    return false;
  }

  private onPointerMove = (e: PointerEvent) => {
    if (this.game) {
      this.game.hover?.(this.picker.onCanvas(e.clientX, e.clientY), this.host.camera);
      return;
    }
    const touch = this.touches.get(e.pointerId);
    if (touch) {
      touch.x = e.clientX;
      touch.y = e.clientY;
    }
    if (this.pinch && this.touches.size >= 2) {
      const now = this.pinchState();
      // Fingers apart zooms in: the camera distance shrinks as the spread grows.
      // Damped: doubling the spread zooms by about a half, not by two.
      this.rig.zoomTo(this.pinch.zoom * Math.pow(this.pinch.dist / now.dist, PINCH_DAMPING));
      // While following, a pinch only zooms: the little drift of spreading fingers is not a pan.
      if (!this.holdPan(now.x, now.y)) this.rig.panBy(now.x - this.pinch.x, now.y - this.pinch.y);
      // Twisting the two fingers turns the view with them.
      let twist = now.angle - this.pinch.angle;
      if (twist > Math.PI) twist -= 2 * Math.PI;
      if (twist < -Math.PI) twist += 2 * Math.PI;
      this.rig.turn(-twist);
      this.pinch.x = now.x;
      this.pinch.y = now.y;
      this.pinch.angle = now.angle;
      return;
    }
    const dx = e.clientX - this.pointer.x;
    const dy = e.clientY - this.pointer.y;
    this.pointer.x = e.clientX;
    this.pointer.y = e.clientY;
    this.pointer.inside = true;
    if (this.pointer.down) {
      // (A finger rolls a little as it presses: a tap may wander further than a click before it is a drag.)
      if (Math.hypot(e.clientX - this.pointer.downX, e.clientY - this.pointer.downY) > (e.pointerType === "touch" ? TOUCH_SLOP : 6)) {
        this.pointer.dragged = true;
        this.cancelHold();
      }
      if (this.pointer.dragged) {
        if (this.rotating) {
          this.rig.turn(-dx * 0.008);
          // Dragging down lifts the camera to look more steeply; up drops it toward the horizon.
          this.rig.tiltBy(dy * 0.006);
        }
        else if (!this.holdPan(e.clientX, e.clientY)) this.rig.panBy(dx, dy);
      }
    } else {
      this.pointer.dirty = true;
    }
  };

  private onPointerUp = (e: PointerEvent) => {
    const { canvas } = this.host;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (this.game) {
      this.touches.delete(e.pointerId);
      return;
    }
    this.touches.delete(e.pointerId);
    if (this.touches.size >= 1) {
      // One finger of a pinch lifted: carry on panning with the other, without a jump.
      this.pinch = null;
      const [rest] = [...this.touches.values()];
      this.pointer.x = rest.x;
      this.pointer.y = rest.y;
      if (this.panFrom) this.panFrom = { x: rest.x, y: rest.y };
      return;
    }
    this.pinch = null;
    this.panFrom = null;
    // A right-click, or a Shift/Alt click, is the start of a turn, not an order to walk; a middle click only pans.
    // Only the main button (or a finger) gives an order: to walk, strike, aim or place.
    const wasClick = this.pointer.down && !this.pointer.dragged && !this.rotating && this.pointer.button === 0 && e.type === "pointerup";
    const wasRightClick = this.pointer.down && !this.pointer.dragged && this.pointer.button === 2 && e.type === "pointerup";
    this.pointer.down = false;
    if (wasRightClick) this.callbacks.onRightClick?.();
    const press = this.press;
    this.press = "tap";
    this.cancelHold();
    // Held long enough, it has already acted; let go too soon, it only showed the hex (see armHold).
    if (!wasClick || press === "hold" || press === "held") return;
    if (press === "release") {
      if (e.timeStamp - this.pressedAt < SEEN_MS) return;
      // On the hex it came down on, which is the one shown, however the fingertip rolled since.
      this.pointer.x = this.pointer.downX;
      this.pointer.y = this.pointer.downY;
    }
    this.tap();
  };

  /**
   * With hold-to-confirm on, a finger has come down on the map: the hex under it shows (its path, its highlight)
   * and a ring fills round the finger. Still there and unmoved when it is full, the press is a tap on that hex.
   */
  private armHold(x: number, y: number) {
    this.cancelHold();
    this.showPressed();
    const rect = this.host.canvas.getBoundingClientRect();
    const ring = this.holdRing;
    ring.style.left = `${x - rect.left}px`;
    ring.style.top = `${y - rect.top}px`;
    // Off and on again, with a layout between, so the fill starts over from empty.
    ring.classList.remove("on");
    void ring.offsetWidth;
    ring.classList.add("on");
    this.holdTimer = window.setTimeout(() => {
      this.holdTimer = 0;
      ring.classList.remove("on");
      if (this.press !== "hold" || !this.pointer.down || this.pointer.dragged || this.touches.size !== 1) return;
      this.press = "held";
      try {
        navigator.vibrate?.(12);
      } catch {
        // No buzz on this device; the ring said enough.
      }
      this.tap();
    }, TAP_HOLD_MS);
  }

  /** The hex a finger has just come down on shows at once: its path, or what is aimed there. */
  private showPressed() {
    this.setHovered(this.picker.pick(this.pointer.x, this.pointer.y));
    this.tellSpot(this.picker.onGround);
  }

  private cancelHold() {
    if (this.holdTimer) clearTimeout(this.holdTimer);
    this.holdTimer = 0;
    this.holdRing?.classList.remove("on");
  }

  /**
   * How a finger's press on the map acts (see holdTap.ts). In a fight, one that is held or let go of to act only shows
   * the hex on a quick tap, so a finger can drag the view about without spending anything.
   */
  setFingerPress(how: FingerPress) {
    if (how === this.fingerPress) return;
    this.fingerPress = how;
    if (how !== "hold") {
      // The press now down began as a hold: it goes on as one that shows, never as a tap that acts unseen.
      if (this.press === "hold") this.press = "release";
      this.cancelHold();
    }
  }

  /** A tap (or click) on the map, where the pointer is: placing what is carried, a prop, or a hex. */
  private tap() {
    if (this.host.state()?.holding && this.callbacks.onPlace) {
      const target = this.host.aim();
      if (target) this.callbacks.onPlace(target);
      return;
    }
    if (this.callbacks.onPropClick) {
      const prop = this.host.propUnder();
      if (prop !== null && this.callbacks.onPropClick(prop)) return;
    }
    const pos = this.picker.pick(this.pointer.x, this.pointer.y);
    if (pos && this.picker.unit && this.picker.point) this.clickedOn = { unit: this.picker.unit, at: this.picker.point.clone(), clock: this.host.clock() };
    if (pos) this.callbacks.onHexClick(pos, this.picker.place ?? undefined, this.picker.unit ?? undefined);
  }

  private onPointerLeave = (e: PointerEvent) => {
    // A lifted finger leaves the canvas too: the hex it touched stays shown until the next (with hold-to-confirm, the one
    // it would act on; and what the map's panel on what is there, opened by the magnifier on a phone, is about).
    if (this.touches.size > 0 || e.pointerType === "touch") return;
    this.pointer.inside = false;
    this.setHovered(null);
    this.setHoveredPlace(null);
    if (this.hoverProp !== null) this.callbacks.onPropHover?.((this.hoverProp = null));
  };

  private onWheel = (e: WheelEvent) => {
    e.preventDefault();
    if (this.game) return;
    // Shift and the wheel turn whatever is being carried: a notch at a time, or (snapping off) as far as the wheel moves.
    if (e.shiftKey && this.host.state()?.holding && this.callbacks.onTurnHeld) {
      const delta = e.deltaY || e.deltaX;
      if (delta !== 0) this.callbacks.onTurnHeld(delta > 0 ? 1 : -1, Math.min(1, Math.abs(delta) / 100), e.altKey);
      return;
    }
    // Proportional to how far the wheel moved, capped so one notch is about 6%.
    // A trackpad sends many small deltas and a mouse wheel a few big ones; both end up gentle.
    const step = Math.max(-50, Math.min(50, e.deltaY)) * 0.0012;
    this.rig.zoomTo(this.rig.userDist * Math.exp(step));
  };

  /** Tells onHoverSpot where on the ground the pointer is (the inverse of hexToWorld, not rounded). */
  private tellSpot(ground: THREE.Intersection | undefined) {
    if (!this.callbacks.onHoverSpot) return;
    if (!ground) return this.callbacks.onHoverSpot(null);
    const r = ground.point.z / 1.5;
    this.callbacks.onHoverSpot({ q: ground.point.x / SQRT3 - r / 2, r });
  }

  private setHovered(pos: HexPos | null) {
    if ((pos && this.hovered && key(pos) === key(this.hovered)) || (!pos && !this.hovered)) return;
    this.hovered = pos;
    this.host.hoverMoved();
    this.callbacks.onHover(pos);
  }

  /** Point at a hex from outside the map (a face in the turn order, tapped): it shows as the one a finger last touched. */
  pointAt(pos: HexPos) {
    this.pointer.inside = true;
    this.setHovered(pos);
  }

  private setHoveredPlace(place: string | null) {
    if (place === this.hoveredPlace) return;
    this.hoveredPlace = place;
    this.callbacks.onHoverPlace?.(place);
  }
}
