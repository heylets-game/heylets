// A spiral storm cloud as one mesh, as a hurricane looks from above: a clear eye, a raised wall of cloud round it,
// and bands of cloud winding out from that wall, thinning toward the edge. Built as a gently domed disc whose
// height, colour and see-through-ness follow the bands, so it reads as cloud and not as rings of separate puffs.
// Any effect can reuse it (a Hurricane's lasting storm first): it is laid flat about its own middle, so turn it
// (rotation.y) to make it wheel; anticlockwise seen from above suits how its bands trail.
import * as THREE from "three";

export interface SpiralCloudOptions {
  /** How far the cloud reaches from its middle. */
  reach: number;
  /** How far the eyewall stands from the middle (the eye is clear inside it). */
  wall?: number;
  /** How many bands wind out from the wall. */
  arms?: number;
  /** How tightly the bands wind: radians turned each time a band's distance from the middle grows by a factor of e. */
  wind?: number;
  /** The cloud's colour on its thick bands, and in the thin haze between them. */
  crest?: THREE.ColorRepresentation;
  trough?: THREE.ColorRepresentation;
  /** How see-through the haze between the bands is (0 clear, 1 solid), and the bands at their thickest. */
  haze?: number;
  thick?: number;
  /** How high the bands and the eyewall stand off the disc. */
  rise?: number;
  /** How narrow and crisp each band is against the gaps between (1 soft and wide; higher, sharper). */
  sharp?: number;
}

/**
 * The cloud's shape: a disc of rings round the middle, `rings` deep and `around` round, its colours carrying their
 * see-through-ness (rgba), so its material wants vertexColors and transparent on (see spiralCloudMaterial).
 */
export function spiralCloudGeometry(o: SpiralCloudOptions, rings = 44, around = 180): THREE.BufferGeometry {
  const wall = o.wall ?? 0.75;
  const arms = o.arms ?? 3;
  const wind = o.wind ?? 2.2;
  const haze = o.haze ?? 0.25;
  const thick = o.thick ?? 0.85;
  const rise = o.rise ?? 0.4;
  const sharp = o.sharp ?? 1.6;
  const crest = new THREE.Color(o.crest ?? "#8f9cad");
  const trough = new THREE.Color(o.trough ?? "#3c4757");
  const inner = wall * 0.45;
  const reach = Math.max(o.reach, wall + 0.5);
  // A lumpiness that turns with the cloud, so the bands are billowing and not ruled lines.
  const seed = Math.random() * 100;
  const lumps = (a: number, r: number) =>
    0.5 + 0.25 * Math.sin(a * 5 + r * 3.7 + seed) * Math.sin(r * 6.1 - a * 3 + seed * 1.3) + 0.25 * Math.sin(a * 11 - r * 9.3 + seed * 0.7);
  const smooth = (e0: number, e1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const positions: number[] = [];
  const colors: number[] = [];
  const c = new THREE.Color();
  for (let i = 0; i <= rings; i++) {
    const r = inner + (reach - inner) * (i / rings);
    const t = Math.max(0, (r - wall) / (reach - wall));
    // The eyewall, thick and high just round the eye; clear inside it, fading out at the edge.
    const ring = Math.exp(-(((r - wall) / 0.28) ** 2));
    const eye = smooth(inner, wall * 0.95, r);
    const edge = 1 - smooth(0.8, 1, t);
    for (let j = 0; j < around; j++) {
      const a = (j / around) * Math.PI * 2;
      // Seen from above a growing angle round (x, z) goes clockwise: a band trails clockwise as it goes out.
      const band = (0.5 + 0.5 * Math.cos(arms * (a - wind * Math.log(Math.max(r, inner) / wall)))) ** sharp;
      const lump = lumps(a, r);
      const body = Math.max(ring, band * (1 - 0.45 * t)) * (0.85 + 0.3 * lump);
      const density = Math.min(1, haze + (1 - haze) * body) * eye * edge;
      positions.push(Math.cos(a) * r, rise * (0.7 * ring + 0.45 * body * (1 - t)) - 0.12 * t * t, Math.sin(a) * r);
      c.copy(trough).lerp(crest, Math.min(1, body));
      colors.push(c.r, c.g, c.b, density * thick);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * around + j;
      const b = i * around + ((j + 1) % around);
      const d = a + around;
      const e = b + around;
      index.push(a, d, b, b, d, e);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 4));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** A material for a spiral cloud: lit like the figures, with a little cool light of its own, see-through by its colours. */
export function spiralCloudMaterial(emissive: THREE.ColorRepresentation = "#141c2a"): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 1, emissive, side: THREE.DoubleSide, depthWrite: false });
}
