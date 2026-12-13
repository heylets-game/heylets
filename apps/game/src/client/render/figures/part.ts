// A Part: one jointed piece of a figure, with the shapes drawn on it, built into one merged mesh with its colours on the vertices.

import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";
import { HemRing, LoftShape, Pt, Ring, bevelledBox, cutAt, hemmedGeometry, inflate, loftGeometry, sheetGeometry } from "./geometry";
import { rand, roundNormals } from "./materials";
import { HALF_PI, ONE, OUTLINE, Rot } from "./palette";
import { edge, lowPoly, tier } from "./state";

/** How far out from a limb's own line a piece may reach and still be part of the limb (a sleeve, a bracer): it is cut at the joint. Anything wider (a shield) is not. */
const LIMB_REACH = 2.3;
export interface Mats {
  body: THREE.MeshLambertMaterial;
  outline: THREE.MeshBasicMaterial;
  glow: THREE.MeshBasicMaterial;
  /** Tattoo ink: lit like the skin, and as see-through as each cell was inked (its vertex colours' alpha). */
  ink: THREE.MeshLambertMaterial;
}
/** One jointed part: primitives gathered in the joint's own space, then merged into a mesh or three. */
export class Part {
  readonly joint = new THREE.Group();
  /** What the part's meshes hang on: scaled for a body's proportions without scaling the joints below it. */
  readonly skin = new THREE.Group();
  private solid: THREE.BufferGeometry[] = [];
  private hull: THREE.BufferGeometry[] = [];
  private lit: THREE.BufferGeometry[] = [];
  private inked: THREE.BufferGeometry[] = [];
  /**
   * A joint part way down this part (an elbow): what is drawn on it below `at` goes to `lower`, which hangs
   * from the joint, and a piece of the limb that crosses the joint is cut in two there (see place).
   */
  private bend: { at: number; lower: Part } | null = null;
  /**
   * Loose fur and the like, riding on the part it hangs from: it falls with that part but is not a body of its own
   * when the figure falls dead (see ragdoll), so spikes standing off a hide do not prop it up on its feet.
   */
  fluff = false;
  /** What its glowing pieces are called, for an effect to find them where they are (Figure.glowAt): a Guardian's "eyes", its "gem". */
  glowTag?: string;

  constructor(parent: THREE.Object3D, x = 0, y = 0, z = 0) {
    this.joint.position.set(x, y, z);
    this.joint.add(this.skin);
    parent.add(this.joint);
  }

  /**
   * Give this part a joint at height `at` (an elbow), with `lower` hanging from it: what is drawn on this part
   * from here on, in its own space as before, is shared out between the two (see place).
   */
  jointAt(at: number, lower: Part): this {
    this.bend = { at, lower };
    return this;
  }

  /** `geometry` is centred on its own origin; `glow` draws it unlit, with no outline. */
  private add(geometry: THREE.BufferGeometry, color: string, x: number, y: number, z: number, rot?: Rot, glow = false, rounded = false, outlined = true): this {
    const at = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(rot ?? [0, 0, 0]))), ONE);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    flat.deleteAttribute("uv");
    // A square piece's outline is the same shape a little larger all round, grown about its own middle; a
    // rounded one's is pushed out along its faces, once it is known where the piece goes (see put).
    let shell: THREE.BufferGeometry | null = null;
    if (outlined && !glow && !rounded) {
      flat.computeBoundingBox();
      const size = flat.boundingBox!.getSize(new THREE.Vector3());
      shell = flat.clone();
      shell.deleteAttribute("normal");
      shell.scale((size.x + 2 * edge) / size.x, (size.y + 2 * edge) / size.y, (size.z + 2 * edge) / size.z);
      shell.applyMatrix4(at);
    }
    flat.applyMatrix4(at);
    if (!glow) roundNormals(flat);
    const c = new THREE.Color(color);
    // No two pieces of cloth or plate are quite the same shade. (Not what glows, nor the ink of an eye.)
    if (!glow && color !== OUTLINE && color !== "#ffffff") c.offsetHSL((rand() - 0.5) * 0.02, (rand() - 0.5) * 0.08, (rand() - 0.5) * 0.06);
    this.place(flat, shell, c, glow, outlined && !glow && rounded, tier);
    return this;
  }

  /**
   * Where a piece (already in this part's space) goes. On a part with a joint: above it, here; below it, on the
   * lower part; across it, the limb's own pieces (a sleeve, an arm) are cut in two at the joint, with a round
   * of the same colour set in the joint to fill the gap when it bends, and anything else (too wide to be the
   * limb, or only just over the line) goes whole to the side most of it is on.
   */
  private place(flat: THREE.BufferGeometry, shell: THREE.BufferGeometry | null, c: THREE.Color, glow: boolean, inflated: boolean, layer: number) {
    const bend = this.bend;
    if (!bend) return this.put(flat, shell, c, glow, inflated, layer);
    const down = (g: THREE.BufferGeometry | null) => g?.translate(0, -bend.at, 0) ?? null;
    flat.computeBoundingBox();
    const box = flat.boundingBox!;
    const lower = () => bend.lower.put(down(flat)!, down(shell), c, glow, inflated, layer);
    if (box.max.y <= bend.at) return lower();
    if (box.min.y >= bend.at) return this.put(flat, shell, c, glow, inflated, layer);
    const limb = Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) <= LIMB_REACH && box.max.y - bend.at >= 0.5 && bend.at - box.min.y >= 0.5;
    if (!limb) return (box.max.y + box.min.y) / 2 < bend.at ? lower() : this.put(flat, shell, c, glow, inflated, layer);
    const cut = cutAt(flat, bend.at);
    const cutShell = shell ? cutAt(shell, bend.at) : null;
    flat.dispose();
    shell?.dispose();
    this.put(cut.above, cutShell?.above ?? null, c, glow, inflated, layer);
    bend.lower.put(down(cut.below)!, down(cutShell?.below ?? null), c, glow, inflated, layer);
    if (cut.span && !glow) {
      // The joint: a ball in a round limb, a barrel across a square one, the size of the cut.
      const { x, z, rx, rz } = cut.span;
      const round = inflated ? new THREE.IcosahedronGeometry(1, 1) : new THREE.CylinderGeometry(1, 1, 2, 10).rotateZ(HALF_PI);
      const knuckle = round.index ? round.toNonIndexed() : round;
      knuckle.deleteAttribute("uv");
      if (inflated) knuckle.scale(rx * 0.98, Math.min(rx, rz) * 0.98, rz * 0.98);
      else knuckle.scale(rx * 0.98, rz * 0.98, rz * 0.98);
      knuckle.translate(x, bend.at, z);
      roundNormals(knuckle);
      this.put(knuckle, null, c, false, inflated || !!shell, layer);
    }
  }

  /** Keep a piece on this part: its outline's shell (made here for a rounded piece), and the piece in its colour. */
  private put(flat: THREE.BufferGeometry, shell: THREE.BufferGeometry | null, c: THREE.Color, glow: boolean, inflated: boolean, layer: number) {
    // Its layer on every corner, and on its outline's shell too, so the two stay together in depth.
    const layered = (g: THREE.BufferGeometry) => g.setAttribute("layer", new THREE.BufferAttribute(new Float32Array(g.getAttribute("position").count).fill(layer), 1));
    layered(flat);
    if (inflated) this.hull.push(inflate(flat, edge));
    else if (shell) this.hull.push(layered(shell));
    const n = flat.getAttribute("position").count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    flat.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    (glow ? this.lit : this.solid).push(flat);
  }

  /**
   * A box centred on (x, y, z). On a low-poly figure (gear, props, trim) its corners and edges are cut away
   * into facets, so it reads as a cut gem of a block rather than a cube; a sliver (a slit, a string) stays square.
   */
  box(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, rot?: Rot): this {
    if (lowPoly && Math.min(w, h, d) >= 0.28) return this.add(bevelledBox(w, h, d), color, x, y, z, rot, false, true);
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rot);
  }

  /** An upright cylinder (or tapered post) centred on (x, y, z); rounder on a low-poly figure. */
  cyl(color: string, top: number, bottom: number, h: number, x = 0, y = 0, z = 0, sides = 6, rot?: Rot): this {
    return this.add(new THREE.CylinderGeometry(top, bottom, h, lowPoly ? Math.max(sides, 8) : sides), color, x, y, z, rot, false, lowPoly);
  }

  cone(color: string, radius: number, h: number, x = 0, y = 0, z = 0, sides = 4, rot?: Rot): this {
    return this.add(new THREE.ConeGeometry(radius, h, lowPoly ? Math.max(sides, 6) : sides), color, x, y, z, rot, false, lowPoly);
  }

  /** A faceted ball, optionally squashed along each axis. */
  ball(color: string, radius: number, x = 0, y = 0, z = 0, detail = 0, squash?: Rot): this {
    const g = new THREE.IcosahedronGeometry(radius, detail);
    if (squash) g.scale(...squash);
    return this.add(g, color, x, y, z);
  }

  /** A ring standing upright, facing +z. */
  ring(color: string, radius: number, tube: number, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(new THREE.TorusGeometry(radius, tube, lowPoly ? 6 : 4, lowPoly ? 16 : 10), color, x, y, z, rot, false, lowPoly);
  }

  /** A faceted tube through `rings` (see loftGeometry), in this joint's space offset by (x, y, z). */
  loft(color: string, rings: readonly Ring[], sides = 8, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(loftGeometry(rings, sides), color, x, y, z, rot, false, true);
  }

  /**
   * Only the front of a loft through `rings`, `arc` (radians, or one for each ring) either side of +z: a beard
   * (see LoftShape). Turned by `rot`: half a turn about y and it is the back, a fall of hair.
   */
  frontLoft(color: string, rings: readonly Ring[], arc: number | readonly number[], sides = 8, rot?: Rot): this {
    return this.add(loftGeometry(rings, sides, { arc }), color, 0, 0, 0, rot, false, true);
  }

  /** A thick sheet between two grids of points (see sheetGeometry): hair lying on a face. */
  sheet(color: string, outer: readonly (readonly Pt[])[], inner: readonly (readonly Pt[])[]): this {
    return this.add(sheetGeometry(outer, inner), color, 0, 0, 0, undefined, false, true);
  }

  /**
   * A loft left open at its first ring (or both ends; see LoftShape): a mouth, a hood's opening. Facing inward
   * it is a lining, seen only from inside and drawn with no outline.
   */
  shell(color: string, rings: readonly Ring[], sides: number, shape: LoftShape, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(loftGeometry(rings, sides, shape), color, x, y, z, rot, false, !shape.inward, !shape.inward);
  }

  /** Cloth hung through `rings` with its hem let down by `hem` (see hemmedGeometry): a mantle. */
  hanging(color: string, rings: readonly HemRing[], sides: number, hem: (a: number) => number): this {
    return this.add(hemmedGeometry(rings, sides, hem), color, 0, 0, 0, undefined, false, true);
  }

  /** The smallest solid that holds all of `pts`, with no outline: an eye laid on a face (see inlayPoints). */
  inlay(color: string, pts: Pt[]): this {
    return this.add(new ConvexGeometry(pts.map(([px, py, pz]) => new THREE.Vector3(px, py, pz))), color, 0, 0, 0, undefined, false, false, false);
  }

  /** The smallest solid that holds all of `pts`: a wedge, a blade, a shoe. */
  shape(color: string, pts: Pt[], x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(new ConvexGeometry(pts.map(([px, py, pz]) => new THREE.Vector3(px, py, pz))), color, x, y, z, rot, false, true);
  }

  /**
   * Triangles lying just over a surface (see inkOn): a tattoo's ink, lit, with no outline, an alpha of it laid
   * over what is under it (the skin shows through faint ink).
   */
  inkGeometry(color: string, alpha: number, positions: number[]): this {
    const bend = this.bend;
    if (bend) {
      // Each little face of ink goes with the piece of the limb it lies on.
      const [above, below]: number[][] = [[], []];
      for (let f = 0; f < positions.length; f += 9) {
        const face = positions.slice(f, f + 9);
        if ((face[1] + face[4] + face[7]) / 3 >= bend.at) above.push(...face);
        else below.push(face[0], face[1] - bend.at, face[2], face[3], face[4] - bend.at, face[5], face[6], face[7] - bend.at, face[8]);
      }
      if (below.length > 0) bend.lower.inkGeometry(color, alpha, below);
      if (above.length === 0) return this;
      positions = above;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    g.computeVertexNormals();
    const c = new THREE.Color(color);
    const n = positions.length / 3;
    const rgba = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) rgba.set([c.r, c.g, c.b, alpha], i * 4);
    g.setAttribute("color", new THREE.BufferAttribute(rgba, 4));
    g.setAttribute("layer", new THREE.BufferAttribute(new Float32Array(n).fill(tier), 1));
    this.inked.push(g);
    return this;
  }

  glowBox(color: string, w: number, h: number, d: number, x = 0, y = 0, z = 0, rot?: Rot): this {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rot, true);
  }

  /** A faceted tube through `rings` that glows (unlit, no outline): a lantern's glass. */
  glowLoft(color: string, rings: readonly Ring[], sides = 8, x = 0, y = 0, z = 0): this {
    return this.add(loftGeometry(rings, sides), color, x, y, z, undefined, true);
  }

  /** A ball that glows (unlit, no outline), as `ball`: rounder with `detail`, squashed by `squash`. */
  glowBall(color: string, radius: number, x = 0, y = 0, z = 0, detail = 0, squash?: Rot): this {
    const g = new THREE.IcosahedronGeometry(radius, detail);
    if (squash) g.scale(...squash);
    return this.add(g, color, x, y, z, undefined, true);
  }

  /**
   * A gear model (gearModels.ts) baked into this part, placed by `at`: each of its pieces in its own colour, what
   * glows in the icon glowing here. A piece too fine to take an outline (a string, a finger hole) goes without.
   */
  model(model: THREE.Object3D, at: THREE.Matrix4): this {
    model.updateMatrixWorld(true);
    const size = new THREE.Vector3();
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const source = o.geometry as THREE.BufferGeometry;
      const flat = source.index ? source.toNonIndexed() : source.clone();
      flat.applyMatrix4(new THREE.Matrix4().multiplyMatrices(at, o.matrixWorld));
      const paints = (Array.isArray(o.material) ? o.material : [o.material]) as THREE.MeshLambertMaterial[];
      // A piece of several paints (a log and its cut ends) comes apart into one piece per paint.
      const pieces = paints.length > 1 && flat.groups.length > 0 ? flat.groups.map((g) => ({ g: slice(flat, g.start, g.count), paint: paints[g.materialIndex ?? 0] })) : [{ g: flat, paint: paints[0] }];
      if (pieces[0].g !== flat) flat.dispose();
      for (const { g, paint } of pieces) {
        g.computeBoundingBox();
        const [, middle] = g.boundingBox!.getSize(size).toArray().sort((a, b) => a - b);
        this.add(g, `#${paint.color.getHexString()}`, 0, 0, 0, undefined, !!paint.userData.glow, true, middle >= 3.5 * edge);
      }
    });
    return this;
  }

  get empty(): boolean {
    return this.solid.length === 0 && this.lit.length === 0;
  }

  /** Merge what was gathered into this joint's meshes. */
  build(mats: Mats, made: THREE.BufferGeometry[]) {
    const merged = (list: THREE.BufferGeometry[]) => {
      const g = mergeGeometries(list)!;
      for (const piece of list) piece.dispose();
      made.push(g);
      return g;
    };
    if (this.solid.length > 0) {
      const mesh = new THREE.Mesh(merged(this.solid), mats.body);
      // It takes no shadows (at this size, its own hat's shadow across its face is only noise) and throws
      // none itself: the figure's one still shape does that (see castShape).
      mesh.userData.body = true;
      this.skin.add(mesh);
      // (Gear too fine for an outline has none: see model.)
      if (this.hull.length > 0) this.skin.add(new THREE.Mesh(merged(this.hull), mats.outline));
    }
    if (this.lit.length > 0) {
      const mesh = new THREE.Mesh(merged(this.lit), mats.glow);
      mesh.userData.selfLit = true;
      if (this.glowTag) mesh.userData.glowTag = this.glowTag;
      this.skin.add(mesh);
    }
    if (this.inked.length > 0) {
      // Drawn after the solid body it lies on, so the skin is there to show through.
      const mesh = new THREE.Mesh(merged(this.inked), mats.ink);
      mesh.renderOrder = 1;
      this.skin.add(mesh);
    }
    this.solid = this.hull = this.lit = this.inked = [];
  }
}
/** The vertices `start` to `start + count` of a geometry with no index, as a geometry of their own. */
function slice(g: THREE.BufferGeometry, start: number, count: number): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes) as [string, THREE.BufferAttribute][]) {
    out.setAttribute(name, new THREE.BufferAttribute(attr.array.slice(start * attr.itemSize, (start + count) * attr.itemSize), attr.itemSize, attr.normalized));
  }
  return out;
}
