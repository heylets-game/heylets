// The mark on the hex under the pointer, and the small lights along the way to it. A part of WorldRenderer (see "The
// renderer's parts" in the README): it is given what it needs of the renderer as a MarkerHost.
import * as THREE from "three";
import { PaintedTexture, penFor } from "../paintedTexture";
import type { RenderState } from "../WorldRenderer";
import type { HexPos } from "@heylets/core";
import { key } from "./hexes";

/** How high the hover marker's column of light rises, in world units. */
const HOVER_BEAM = 1.5;

/** A small square texture filled with a gradient: for soft light that fades away (the hover marker's glow, column and motes). */
function gradientTexture(fill: (ctx: CanvasRenderingContext2D, size: number) => CanvasGradient): PaintedTexture {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = penFor(canvas);
  ctx.fillStyle = fill(ctx, size);
  ctx.fillRect(0, 0, size, size);
  const tex = new PaintedTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** What the marker needs of the renderer. */
export interface MarkerHost {
  state(): RenderState | null;
  /** The render clock, in seconds. */
  clock(): number;
  /** The middle of a hex's top, in the world. */
  standAt(pos: HexPos): THREE.Vector3;
  /** The hex pointed at, or last pointed at. */
  hovered(): HexPos | null;
  /** The hexes your hero can walk to, each with the one before it on the way. */
  reach(): ReadonlyMap<string, { cost: number; prev: string | null; pos: HexPos; way?: HexPos[] }>;
}

export class HexMarker {
  constructor(private readonly host: MarkerHost) {
    this.ring = this.build();
    this.ring.visible = false;
  }

  /** The lights along the way. */
  readonly path = new THREE.Group();
  /** The shape and the light of one dot of the way to the hovered hex, shared by every dot: freed in dispose. */
  private dot = {
    geometry: new THREE.SphereGeometry(0.09, 8, 6),
    material: new THREE.MeshBasicMaterial({ color: "#eaf6ff", transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  };
  /** The marker on the hex under the pointer: a fine bright outline, a soft glow inside it, a column of light rising off it and a few motes drifting up. */
  readonly ring: THREE.Group;
  private parts!: { line: THREE.MeshBasicMaterial; glow: THREE.MeshBasicMaterial; beam: THREE.MeshBasicMaterial; motes: THREE.Points; seeds: Float32Array };
  /** When the marker last moved to a new hex, so it can bloom up there rather than snap. */
  private born = 0;
  /** Whether the hex under the pointer can be walked to: lit and alive if so, a dim outline if not. */
  private live = false;

  /**
   * The hover marker's parts. All of it is light: drawn additively and never written to the depth buffer, so
   * it lies over the ground and glows through whatever stands on the hex.
   */
  private build(): THREE.Group {
    const group = new THREE.Group();
    const light = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide } as const;
    const flat = (mesh: THREE.Mesh) => {
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = Math.PI / 6;
      return mesh;
    };
    // The outline: a fine line just inside the hex's edge.
    const line = new THREE.MeshBasicMaterial({ color: "#f4fbff", ...light });
    group.add(flat(new THREE.Mesh(new THREE.RingGeometry(0.9, 0.955, 6), line)));
    // The glow: brightest against the outline, thinning to nothing toward the middle.
    const glowTex = gradientTexture((ctx, n) => {
      const g = ctx.createRadialGradient(n / 2, n / 2, n * 0.12, n / 2, n / 2, n / 2);
      g.addColorStop(0, "rgba(255, 255, 255, 0)");
      g.addColorStop(0.7, "rgba(255, 255, 255, 0.16)");
      g.addColorStop(1, "rgba(255, 255, 255, 0.85)");
      return g;
    });
    const glow = new THREE.MeshBasicMaterial({ color: "#bfe6ff", map: glowTex, ...light });
    group.add(flat(new THREE.Mesh(new THREE.CircleGeometry(0.9, 6), glow)));
    // The column: the hex's own outline drawn up into the air, bright at the ground and gone a little way up.
    const beamTex = gradientTexture((ctx, n) => {
      const g = ctx.createLinearGradient(0, n, 0, 0);
      g.addColorStop(0, "rgba(255, 255, 255, 0.7)");
      g.addColorStop(0.35, "rgba(255, 255, 255, 0.2)");
      g.addColorStop(1, "rgba(255, 255, 255, 0)");
      return g;
    });
    const beam = new THREE.MeshBasicMaterial({ color: "#a9dcff", map: beamTex, ...light });
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, HOVER_BEAM, 6, 1, true), beam);
    column.position.y = HOVER_BEAM / 2;
    group.add(column);
    // Motes: a few specks of light drifting up through the column, each at its own pace.
    const count = 14;
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const turn = Math.random() * Math.PI * 2;
      const out = 0.15 + Math.random() * 0.6;
      seeds.set([Math.cos(turn) * out, Math.sin(turn) * out, Math.random(), 0.25 + Math.random() * 0.4], i * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    const moteTex = gradientTexture((ctx, n) => {
      const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
      g.addColorStop(0, "rgba(255, 255, 255, 1)");
      g.addColorStop(0.4, "rgba(255, 255, 255, 0.45)");
      g.addColorStop(1, "rgba(255, 255, 255, 0)");
      return g;
    });
    const motes = new THREE.Points(geo, new THREE.PointsMaterial({ color: "#eaf6ff", map: moteTex, size: 0.16, sizeAttenuation: true, ...light }));
    motes.frustumCulled = false;
    group.add(motes);
    this.parts = { line, glow, beam, motes, seeds };
    return group;
  }

  /** Each frame: the marker blooms up where it lands, breathes slowly while it rests, and its motes climb. */
  step() {
    if (!this.ring.visible) return;
    const { line, glow, beam, motes, seeds } = this.parts;
    // Up from nothing over a fifth of a second on a new hex.
    const arrive = Math.min(1, (this.host.clock() - this.born) / 0.2);
    const bloom = arrive * arrive * (3 - 2 * arrive);
    const breath = 0.5 + 0.5 * Math.sin(this.host.clock() * 2.1);
    const live = this.live;
    line.color.set(live ? "#f4fbff" : "#5a6788");
    line.opacity = bloom * (live ? 0.5 + 0.18 * breath : 0.45);
    glow.opacity = bloom * (live ? 0.26 + 0.14 * breath : 0.1);
    beam.opacity = live ? bloom * (0.22 + 0.1 * breath) : 0;
    this.ring.scale.setScalar(0.94 + 0.06 * bloom);
    motes.visible = live;
    if (!live) return;
    const at = motes.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const rise = (seeds[i * 4 + 2] + this.host.clock() * seeds[i * 4 + 3] * 0.35) % 1;
      // A slow sway as it climbs.
      const sway = Math.sin(this.host.clock() * 1.3 + i * 2.4) * 0.05;
      at.setXYZ(i, seeds[i * 4] + sway, 0.05 + rise * HOVER_BEAM * 0.9, seeds[i * 4 + 1] + sway);
    }
    at.needsUpdate = true;
    (motes.material as THREE.PointsMaterial).opacity = bloom * (0.4 + 0.25 * breath);
  }

  dispose() {
    this.dot.geometry.dispose();
    this.dot.material.dispose();
    const { line, glow, beam, motes } = this.parts;
    this.ring.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of [line, glow, beam, motes.material as THREE.PointsMaterial]) {
      m.map?.dispose();
      m.dispose();
    }
  }

  /** The pointer is over another hex, or what can be walked to has changed: the marker moves there, and the way there is drawn. */
  show() {
    this.path.clear();
    const state = this.host.state();
    const hovered = this.host.hovered();
    this.ring.visible = false;
    // While carrying a piece the ghost shows where it would go; no walking route.
    if (!state || !hovered || state.holding) return;
    const at = this.host.standAt(hovered);
    if (this.ring.position.distanceToSquared(new THREE.Vector3(at.x, at.y + 0.04, at.z)) > 1e-6) this.born = this.host.clock();
    this.ring.position.set(at.x, at.y + 0.04, at.z);
    this.ring.visible = true;
    const reach = this.host.reach().get(key(hovered));
    const me = state.heroes.find((h) => h.id === state.you);
    this.live = !!reach && reach.cost > 0;
    if (!reach || reach.cost === 0 || !me || (!state.freeRoam && !state.reach)) return;
    // The reach carries its own way back to the start, whether it was handed in or found over the terrain.
    // Reckoned with a course charted (Chart a Course), the way is carried whole: the hexes before may be best reached another way.
    const steps: HexPos[] = reach.way ? [...reach.way] : [];
    if (!reach.way) for (let at: typeof reach | undefined = reach; at && at.prev !== null; at = this.host.reach().get(at.prev)) steps.unshift(at.pos);
    for (const step of steps) {
      // The way there: small lights, glowing rather than solid.
      const dot = new THREE.Mesh(this.dot.geometry, this.dot.material);
      const p = this.host.standAt(step);
      dot.position.set(p.x, p.y + 0.2, p.z);
      this.path.add(dot);
    }
  }
}
