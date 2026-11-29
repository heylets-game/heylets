// A reflection in the water, with "Fancy graphics" on: whatever a view hands it (a ship's hull and rig, at sea) is
// drawn upside down from a camera mirrored under the water's surface, into a texture the fancy water (water.ts)
// lays over itself where it lies, wobbled by the waves and stronger where the water is seen at a slant.
//
// Only what it is given is drawn into it (on a layer of its own), with the lights that light it, so it costs little.
// Anything else that ought to be seen in the water is one more root handed to it.

import * as THREE from "three";
import { setWaterMirror } from "./water";

/** The layer what is mirrored is put on (as well as its own), and the lights with it. */
const MIRROR_LAYER = 5;
/** How fine the mirror is drawn, as a share of the screen's own size. */
const MIRROR_SCALE = 0.5;
/** How often the scene is looked through for lights to bring onto the mirror's layer (seconds). */
const LIGHTS_EVERY = 2;

export class WaterMirror {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly matrix = new THREE.Matrix4();
  /** Below the surface is cut away: a hull's bottom is not seen in the water over it. */
  private readonly clip = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly roots = new Set<THREE.Object3D>();
  private level = 0;
  private lightsAt = -Infinity;
  private readonly p = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly clear = new THREE.Color();

  constructor() {
    this.eye.layers.set(MIRROR_LAYER);
  }

  /** Mirror `roots` in water standing at `level` (world y); none to stop. */
  set(roots: THREE.Object3D[], level: number) {
    for (const r of this.roots) r.traverse((o) => o.layers.disable(MIRROR_LAYER));
    this.roots.clear();
    for (const r of roots) this.roots.add(r);
    this.level = level;
    this.lightsAt = -Infinity;
    if (roots.length === 0) setWaterMirror(null, this.matrix);
  }

  get on(): boolean {
    return this.roots.size > 0;
  }

  /** Draw the mirror for this frame, from `camera`: before the scene itself is drawn. Off (`show` false) it is cleared from the water. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, clock: number, show: boolean) {
    if (!show || this.roots.size === 0) {
      setWaterMirror(null, this.matrix);
      return;
    }
    // (Anything added to a root since, a sail or a lantern, is brought onto the layer too: a cheap walk.)
    for (const r of this.roots) r.traverse((o) => o.layers.enable(MIRROR_LAYER));
    if (clock - this.lightsAt > LIGHTS_EVERY) {
      this.lightsAt = clock;
      scene.traverse((o) => {
        if ((o as THREE.Light).isLight) o.layers.enable(MIRROR_LAYER);
      });
    }
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const [w, h] = [Math.max(1, Math.round(size.x * MIRROR_SCALE)), Math.max(1, Math.round(size.y * MIRROR_SCALE))];
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);

    // The camera mirrored in the plane y = level: its place, where it looks, and its up.
    camera.updateMatrixWorld();
    const y = this.level;
    camera.getWorldPosition(this.p);
    camera.getWorldDirection(this.ahead).add(this.p);
    this.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    this.eye.position.set(this.p.x, 2 * y - this.p.y, this.p.z);
    this.eye.up.set(this.up.x, -this.up.y, this.up.z);
    this.eye.lookAt(this.ahead.x, 2 * y - this.ahead.y, this.ahead.z);
    this.eye.projectionMatrix.copy(camera.projectionMatrix);
    this.eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    this.eye.updateMatrixWorld();
    // From the water's world point to the mirror's texture.
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(this.eye.projectionMatrix).multiply(this.eye.matrixWorldInverse);

    this.clip.constant = -y;
    const was = {
      target: renderer.getRenderTarget(),
      background: scene.background,
      clip: renderer.clippingPlanes,
      alpha: renderer.getClearAlpha(),
      shadows: renderer.shadowMap.autoUpdate,
    };
    renderer.getClearColor(this.clear);
    scene.background = null;
    renderer.clippingPlanes = [this.clip];
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, this.eye);
    renderer.setRenderTarget(was.target);
    renderer.setClearColor(this.clear, was.alpha);
    renderer.clippingPlanes = was.clip;
    renderer.shadowMap.autoUpdate = was.shadows;
    scene.background = was.background;
    setWaterMirror(this.target.texture, this.matrix);
  }

  dispose() {
    this.set([], 0);
    this.target.dispose();
  }
}
