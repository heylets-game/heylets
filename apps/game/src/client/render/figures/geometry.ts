// Shared shapes: lofts through rings, arcs, sheets, hems, bevelled boxes, and the cuts and inflations of a geometry.

import * as THREE from "three";
import { ConvexGeometry } from "three/examples/jsm/geometries/ConvexGeometry.js";

/** One ring of a loft: its height, its half-width (x) and half-depth (z), and how far forward its middle is. */
export type Ring = readonly [y: number, rx: number, rz: number, dz?: number];
export type Pt = [number, number, number];
/**
 * A faceted tube through elliptical rings stacked up y, capped at both ends: a limb, a torso, a head. Its
 * sides are turned half a step so a flat face, not an edge, looks along +z.
 */
/** How a loft is closed: `open` leaves off the cap at its first ring (or both ends); `inward` faces it inward, to be seen from inside. */
export interface LoftShape {
  open?: "start" | "both";
  inward?: boolean;
  /**
   * Draw each ring up to a point at its +z side (a hood's peak, when the loft is laid on its side): for each ring,
   * lowest first, how far past its half-depth the point reaches, as a share of it. Its sides then put a corner,
   * not a face, at +z, so the point is a point.
   */
  apex?: readonly number[];
  /**
   * Only the front of each ring, this far (in radians) either side of +z: a beard round the jaw, not the neck.
   * The rings keep the corners a whole loft's would have, so the piece lies evenly over a loft of the same
   * sides, and are cut where they reach the arc; each cut end is closed to the rings' middles, a wedge. A list
   * gives each ring its own (in the order the rings are given): the first is the widest, and the corners of a
   * narrower ring are drawn in toward +z in proportion, so every ring has the same corners.
   */
  arc?: number | readonly number[];
}
export function loftGeometry(rings: readonly Ring[], sides: number, shape: LoftShape = {}): THREE.BufferGeometry {
  if (shape.arc !== undefined) return arcGeometry(rings, sides, shape.arc);
  const sorted = [...rings].sort((p, q) => p[0] - q[0]);
  const loops = sorted.map(([y, rx, rz, dz = 0], i) =>
    Array.from({ length: sides }, (_, k) => {
      const a = ((k + (shape.apex ? 0 : 0.5)) / sides) * Math.PI * 2;
      // Drawn up to a point at +z: the corner there all the way, its neighbours a little, the rest not at all.
      const lift = shape.apex ? 1 + (shape.apex[i] ?? 0) * Math.max(0, Math.cos(a)) ** 10 : 1;
      return new THREE.Vector3(Math.sin(a) * rx, y, Math.cos(a) * rz * lift + dz);
    }),
  );
  const out: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) =>
    shape.inward ? out.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z) : out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  for (let i = 0; i + 1 < loops.length; i++) {
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      tri(loops[i][k], loops[i][n], loops[i + 1][n]);
      tri(loops[i][k], loops[i + 1][n], loops[i + 1][k]);
    }
  }
  const cap = (i: number, up: boolean) => {
    const [y, , , dz = 0] = sorted[i];
    const c = new THREE.Vector3(0, y, dz);
    for (let k = 0; k < sides; k++) {
      const n = (k + 1) % sides;
      if (up) tri(c, loops[i][k], loops[i][n]);
      else tri(c, loops[i][n], loops[i][k]);
    }
  };
  if (!shape.open) cap(0, false);
  if (shape.open !== "both") cap(loops.length - 1, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
/** The front of a loft, `arc` either side of +z, closed to its middle at both cut ends and at top and bottom (see LoftShape). */
function arcGeometry(rings: readonly Ring[], sides: number, arcs: number | readonly number[]): THREE.BufferGeometry {
  const each = rings.map((r, i) => ({ r, arc: typeof arcs === "number" ? arcs : (arcs[i] ?? arcs[0]) }));
  const arc = each[0].arc;
  each.sort((p, q) => p.r[0] - q.r[0]);
  const sorted = each.map((e) => e.r);
  const step = (Math.PI * 2) / sides;
  // The corners' angles from -arc to arc through +z: the cut ends, and between them each corner a whole loft has.
  const angles = [-arc];
  for (let k = 0; k < sides; k++) {
    const a = (k + 0.5) * step - Math.PI;
    if (a > -arc && a < arc) angles.push(a);
  }
  angles.push(arc);
  const loops = sorted.map(([y, rx, rz, dz = 0], i) => {
    const corner = (a: number) => new THREE.Vector3(Math.sin(a) * rx, y, Math.cos(a) * rz + dz);
    const narrow = each[i].arc / arc;
    if (narrow !== 1) return angles.map((a) => corner(a * narrow));
    return angles.map((a) => {
      // A cut end lies on the side between the two corners either side of it, as the whole loft's would.
      const k = Math.floor(a / step + sides / 2 - 0.5);
      const a0 = (k + 0.5) * step - Math.PI;
      return corner(a0).lerp(corner(a0 + step), (a - a0) / step);
    });
  });
  const middles = sorted.map(([y, , , dz = 0]) => new THREE.Vector3(0, y, dz));
  const out: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  const last = angles.length - 1;
  for (let i = 0; i + 1 < loops.length; i++) {
    const [lo, hi, m0, m1] = [loops[i], loops[i + 1], middles[i], middles[i + 1]];
    for (let k = 0; k < last; k++) {
      tri(lo[k], lo[k + 1], hi[k + 1]);
      tri(lo[k], hi[k + 1], hi[k]);
    }
    // The two cut ends, each facing away from the other.
    tri(lo[0], m1, m0);
    tri(lo[0], hi[0], m1);
    tri(lo[last], m0, m1);
    tri(lo[last], m1, hi[last]);
  }
  for (let k = 0; k < last; k++) {
    tri(middles[0], loops[0][k + 1], loops[0][k]);
    const top = loops.length - 1;
    tri(middles[top], loops[top][k], loops[top][k + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
/**
 * A thick sheet between two grids of points the same shape (rows of the same length): its outside `outer`, its
 * inside `inner`, closed round its four edges, one solid. Each face looks away from the middle of its cell.
 */
export function sheetGeometry(outer: readonly (readonly Pt[])[], inner: readonly (readonly Pt[])[]): THREE.BufferGeometry {
  const out: number[] = [];
  const v = (p: Pt) => new THREE.Vector3(...p);
  const quad = (mid: THREE.Vector3, ps: Pt[]) => {
    const [a, b, c, d] = ps.map(v);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const away = n.dot(a.clone().add(c).multiplyScalar(0.5).sub(mid)) >= 0;
    for (const [p, q, r] of [[a, b, c], [a, c, d]]) (away ? [p, q, r] : [p, r, q]).forEach((w) => out.push(w.x, w.y, w.z));
  };
  const rows = outer.length;
  const cols = outer[0].length;
  for (let i = 0; i + 1 < rows; i++) {
    for (let j = 0; j + 1 < cols; j++) {
      const o = [outer[i][j], outer[i][j + 1], outer[i + 1][j + 1], outer[i + 1][j]];
      const n = [inner[i][j], inner[i][j + 1], inner[i + 1][j + 1], inner[i + 1][j]];
      const mid = [...o, ...n].map(v).reduce((m, p) => m.add(p), new THREE.Vector3()).multiplyScalar(1 / 8);
      quad(mid, o);
      quad(mid, n);
      // The edges of the sheet, where this cell is on one.
      if (i === 0) quad(mid, [o[0], o[1], n[1], n[0]]);
      if (i + 2 === rows) quad(mid, [o[3], o[2], n[2], n[3]]);
      if (j === 0) quad(mid, [o[0], o[3], n[3], n[0]]);
      if (j + 2 === cols) quad(mid, [o[1], o[2], n[2], n[1]]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
/** A ring of a hanging loft (see hemmedGeometry): a Ring, and how much of the hem's fall it takes (0 to 1). */
/**
 * A ring of a hanging loft (see hemmedGeometry): a Ring, how much of the hem's fall it takes (0 to 1), and how far
 * either side of the middle it is parted at the front (0, or left out, closed).
 */
export type HemRing = readonly [y: number, rx: number, rz: number, dz: number, fall: number, open?: number];
/**
 * Cloth hung in rings stacked up y, open at the bottom and closed at the top: a mantle. Unlike loftGeometry,
 * a corner looks straight along +z (and so one straight back), so the hem can come to a point there; each
 * ring is let down by its `fall` share of `hem(a)`, `a` in radians from +z toward +x. Between rings both
 * parted at the front the cloth is cut there, its two edges each that far from the middle: an opening up the
 * front, closed where a ring is not parted. The cloth is `thick` through, its inside face set in that far and
 * closed to the outside along the hem and the cut, so its edges are a solid's and are outlined like one.
 */
export function hemmedGeometry(rings: readonly HemRing[], sides: number, hem: (a: number) => number, thick = 0.14): THREE.BufferGeometry {
  const sorted = [...rings].sort((p, q) => p[0] - q[0]);
  // Each ring runs from its front edge on the +x side round the back to the one on the -x side: on a closed
  // ring the two are the same corner, straight ahead.
  const loopsAt = (inset: number) =>
    sorted.map(([y, rx, rz, dz, fall, open = 0]) => {
      const cut = Math.asin(Math.min(0.9, open / rx));
      return Array.from({ length: sides + 1 }, (_, k) => {
        const a = k === 0 ? cut : k === sides ? Math.PI * 2 - cut : (k / sides) * Math.PI * 2;
        return new THREE.Vector3(Math.sin(a) * (rx - inset), y - fall * hem(a), Math.cos(a) * (rz - inset) + dz);
      });
    });
  const outer = loopsAt(0);
  const inner = loopsAt(thick);
  const out: number[] = [];
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    if (!a.equals(b) && !b.equals(c) && !c.equals(a)) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  // A four-cornered face, `a` to `b` along and `d` to `c` beside them, facing along (b - a) × (d - a).
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const last = sorted.length - 1;
  for (let i = 0; i < last; i++) {
    const [lo, hi, inLo, inHi] = [outer[i], outer[i + 1], inner[i], inner[i + 1]];
    for (let k = 0; k < sides; k++) {
      quad(lo[k], lo[k + 1], hi[k + 1], hi[k]);
      quad(inLo[k], inHi[k], inHi[k + 1], inLo[k + 1]);
    }
    if (!sorted[i][5] !== !sorted[i + 1][5]) {
      // Across the front where a parted ring meets a closed one: the top of the opening.
      quad(lo[sides], lo[0], hi[0], hi[sides]);
      quad(inLo[sides], inHi[sides], inHi[0], inLo[0]);
    } else if (sorted[i][5]) {
      // The two edges of the cut, each facing into the opening.
      quad(lo[0], hi[0], inHi[0], inLo[0]);
      quad(lo[sides], inLo[sides], inHi[sides], hi[sides]);
    }
  }
  // The hem, facing down, from the outside face to the inside one.
  for (let k = 0; k < sides; k++) quad(outer[0][k], inner[0][k], inner[0][k + 1], outer[0][k + 1]);
  // The top, closed outside and in.
  const [y, , , dz] = sorted[last];
  const c = new THREE.Vector3(0, y, dz);
  for (let k = 0; k < sides; k++) {
    tri(c, outer[last][k], outer[last][k + 1]);
    tri(c, inner[last][k + 1], inner[last][k]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}
/** A box `w` by `h` by `d` about its middle with every corner cut off: the hull of points set back from each corner along its three edges. */
export function bevelledBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const b = Math.min(w, h, d) * 0.24;
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const pts: THREE.Vector3[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        pts.push(new THREE.Vector3(sx * (x - b), sy * y, sz * z), new THREE.Vector3(sx * x, sy * (y - b), sz * z), new THREE.Vector3(sx * x, sy * y, sz * (z - b)));
      }
    }
  }
  return new ConvexGeometry(pts);
}
/** Points given for one side (+x) and mirrored to the other; any on the middle line kept once. */
export const sym = (pts: Pt[]): Pt[] => pts.flatMap(([x, y, z]): Pt[] => (x ? [[x, y, z], [-x, y, z]] : [[x, y, z]]));
/**
 * The outline's shell for a rounded shape: every corner pushed out `by` along the faces that meet there,
 * so the dark edge is the same width all round (a box's shell is simply scaled; a tapered limb's would not be).
 */
export function inflate(g: THREE.BufferGeometry, by: number): THREE.BufferGeometry {
  const pos = g.getAttribute("position");
  const key = (i: number) => `${Math.round(pos.getX(i) * 1000)},${Math.round(pos.getY(i) * 1000)},${Math.round(pos.getZ(i) * 1000)}`;
  const sums = new Map<string, THREE.Vector3>();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let f = 0; f < pos.count; f += 3) {
    a.fromBufferAttribute(pos, f);
    b.fromBufferAttribute(pos, f + 1);
    c.fromBufferAttribute(pos, f + 2);
    const n = b.sub(a).cross(c.sub(a));
    if (n.lengthSq() < 1e-12) continue;
    n.normalize();
    for (let i = f; i < f + 3; i++) {
      const k = key(i);
      let sum = sums.get(k);
      if (!sum) sums.set(k, (sum = new THREE.Vector3()));
      sum.add(n);
    }
  }
  const shell = g.clone();
  shell.deleteAttribute("normal");
  const out = shell.getAttribute("position");
  for (let i = 0; i < out.count; i++) {
    const sum = sums.get(key(i));
    if (!sum || sum.lengthSq() === 0) continue;
    a.copy(sum).normalize().multiplyScalar(by);
    out.setXYZ(i, out.getX(i) + a.x, out.getY(i) + a.y, out.getZ(i) + a.z);
  }
  return shell;
}
/**
 * Cut a piece (three corners a face, with its normals) in two at height `y`: what lies above, what lies below,
 * and how far the cut reaches across (x) and through (z) about its middle. Faces that cross the cut are split
 * along it, their normals carried over, so the two halves still shade as one piece where they meet.
 */
export function cutAt(g: THREE.BufferGeometry, y: number): { above: THREE.BufferGeometry; below: THREE.BufferGeometry; span: { x: number; z: number; rx: number; rz: number } | null } {
  const pos = g.getAttribute("position");
  const nor = g.getAttribute("normal") as THREE.BufferAttribute | undefined;
  type V = [number, number, number, number, number, number];
  const sides: [number[], number[]] = [[], []];
  const normals: [number[], number[]] = [[], []];
  let [x0, x1, z0, z1] = [Infinity, -Infinity, Infinity, -Infinity];
  const put = (side: 0 | 1, poly: V[]) => {
    for (let i = 1; i + 1 < poly.length; i++) {
      for (const v of [poly[0], poly[i], poly[i + 1]]) {
        sides[side].push(v[0], v[1], v[2]);
        normals[side].push(v[3], v[4], v[5]);
      }
    }
  };
  for (let f = 0; f < pos.count; f += 3) {
    const tri: V[] = [0, 1, 2].map((k) => [pos.getX(f + k), pos.getY(f + k), pos.getZ(f + k), nor ? nor.getX(f + k) : 0, nor ? nor.getY(f + k) : 0, nor ? nor.getZ(f + k) : 0]);
    const over = tri.map((v) => v[1] >= y);
    if (over.every(Boolean)) put(0, tri);
    else if (!over.some(Boolean)) put(1, tri);
    else {
      const up: V[] = [];
      const down: V[] = [];
      for (let k = 0; k < 3; k++) {
        const a = tri[k];
        const b = tri[(k + 1) % 3];
        (over[k] ? up : down).push(a);
        if (over[k] === over[(k + 1) % 3]) continue;
        const t = (y - a[1]) / (b[1] - a[1]);
        const c = a.map((v, i) => v + (b[i] - v) * t) as V;
        c[1] = y;
        up.push(c);
        down.push(c);
        x0 = Math.min(x0, c[0]);
        x1 = Math.max(x1, c[0]);
        z0 = Math.min(z0, c[2]);
        z1 = Math.max(z1, c[2]);
      }
      put(0, up);
      put(1, down);
    }
  }
  const make = (side: 0 | 1) => {
    const out = new THREE.BufferGeometry();
    out.setAttribute("position", new THREE.Float32BufferAttribute(sides[side], 3));
    if (nor) out.setAttribute("normal", new THREE.Float32BufferAttribute(normals[side], 3));
    return out;
  };
  return { above: make(0), below: make(1), span: x1 >= x0 ? { x: (x0 + x1) / 2, z: (z0 + z1) / 2, rx: (x1 - x0) / 2, rz: (z1 - z0) / 2 } : null };
}
