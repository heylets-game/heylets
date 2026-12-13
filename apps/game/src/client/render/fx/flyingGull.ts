// A light, low-poly seagull for effects: a white body and head, a yellow beak and grey wings with black tips, a few
// flat-shaded meshes, wings posed by birdKit's `beatWings`. For a move that flies a gull (or any winged thing) across
// the scene without the cost of a full figure. It faces +z, so `lookAt` along its flight steers it. About `span` wide.
import * as THREE from "three";
import { beatWings, type Wing } from "../birdKit";

export interface FlyingGull {
  group: THREE.Group;
  wings: Wing[];
  /** Free the geometry and materials once it is taken out of the scene. */
  dispose(): void;
}

/** A flat quad strip from points (x, z) at one height, two-sided. */
function flat(pts: [number, number][], material: THREE.Material, geos: THREE.BufferGeometry[]): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  const v: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0]!, pts[i]!, pts[i + 1]!]) v.push(p[0], 0, p[1]);
  g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  geos.push(g);
  return new THREE.Mesh(g, material);
}

export function createFlyingGull(span = 1.5, colors: { white?: string; grey?: string; black?: string; beak?: string } = {}): FlyingGull {
  const mat = (c: string) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, toneMapped: false });
  const white = mat(colors.white ?? "#f6f4ec");
  const grey = mat(colors.grey ?? "#9aa3ad");
  const black = mat(colors.black ?? "#2f3238");
  const beak = mat(colors.beak ?? "#eab52f");
  const geos: THREE.BufferGeometry[] = [];
  const group = new THREE.Group();
  const s = span / 8.8; // the figure's own units
  const rig = new THREE.Group();
  rig.scale.setScalar(s);
  group.add(rig);

  const ball = (r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => {
    const g = new THREE.IcosahedronGeometry(r, 0);
    geos.push(g);
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.scale.set(sx, sy, sz);
    rig.add(mesh);
    return mesh;
  };
  ball(1.4, white, 0, 0, 0, 0.9, 0.85, 1.9);
  ball(1.1, white, 0, 1.2, 2.9);
  const cone = new THREE.ConeGeometry(0.4, 1.6, 4);
  geos.push(cone);
  const b = new THREE.Mesh(cone, beak);
  b.rotation.x = Math.PI / 2;
  b.position.set(0, 1.0, 4.4);
  rig.add(b);
  const tail = flat([[-0.6, -2.8], [0.6, -2.8], [1.5, -5.4], [-1.5, -5.4]], white, geos);
  rig.add(tail);

  const wings = ([-1, 1] as const).map((side): Wing => {
    const arm = new THREE.Group();
    arm.position.set(side * 1.1, 0.7, 0.3);
    arm.add(flat([[0, 1.4], [side * 4.4, 0.95], [side * 4.4, -0.9], [0, -1.8]], grey, geos));
    const hand = new THREE.Group();
    hand.position.set(side * 4.4, 0, 0);
    hand.add(flat([[0, 0.95], [side * 2.4, 0.2], [side * 2.5, -1.2], [0, -0.9]], grey, geos));
    hand.add(flat([[side * 2.4, 0.2], [side * 5.1, -1.5], [side * 2.6, -1.3]], black, geos));
    arm.add(hand);
    rig.add(arm);
    return { arm: { joint: arm }, hand: { joint: hand }, side };
  });
  return {
    group,
    wings,
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of [white, grey, black, beak]) m.dispose();
    },
  };
}

export { beatWings };
