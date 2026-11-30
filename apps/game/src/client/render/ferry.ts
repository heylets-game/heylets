// The ferry: a small open launch with a boatman at the tiller, room for four to sit. It is what takes a crew to
// the islands while their own ship is holed through (packages/world/src/voyage/ships.ts, FERRY).
//
// Its hull is lofted from a few cross-sections by the rowboat's own builder (rowboat.ts `hullSkin`), beamier and
// longer than a rowboat, painted sea-green with a yellow stripe so it is known at a glance. Two benches take two each
// (`seats` says where they sit, for whoever wants to put riders in); a short mast carries a lugsail and a yellow
// pennant (shipHull.ts `sail` and `flag`, swayed by `sway`); the boatman stands at the stern with a hand on the
// tiller, drawn by the game's own figure builder like any townsman (looks.ts `keeper_ferryman`).
//
// The bow is toward +z and the middle of the boat on its own origin at the waterline. It is modelled in its own
// units and drawn FERRY_SCALE times as big: `seats`, `pilot` and `lantern` are in its own units.

import * as THREE from "three";
import { makeFigure, type Figure } from "./figures";
import { beam, hullSkin, type HullStation } from "./rowboat";
import { flag, sail, sway, type Flag } from "./shipHull";
import { lookFor } from "./sprites";

/** How much bigger than modelled the ferry is drawn: a boatman stands at the stern with room round him. */
export const FERRY_SCALE = 1.2;
/** How tall the boatman is, in the boat's own units (drawn FERRY_SCALE times as big). */
const PILOT_SIZE = 0.8;

/** The ferry's lines, stern to bow: a broad, deep launch, square at the stern and pointed at the bow. */
const STATIONS: HullStation[] = [
  { z: -0.95, half: 0.38, top: 0.3, keel: -0.06 },
  { z: -0.7, half: 0.5, top: 0.28, keel: -0.13 },
  { z: -0.2, half: 0.58, top: 0.27, keel: -0.16 },
  { z: 0.3, half: 0.54, top: 0.28, keel: -0.15 },
  { z: 0.7, half: 0.4, top: 0.31, keel: -0.1 },
  { z: 0.98, half: 0.18, top: 0.36, keel: -0.04 },
  { z: 1.12, half: 0, top: 0.42, keel: 0.04 },
];

const GREEN = new THREE.Color("#2e6b5e");
const YELLOW = new THREE.Color("#e8b73a");
const BOTTOM = new THREE.Color("#4a2f22");
const INSIDE = new THREE.Color("#c9a574");
const TIMBER = "#80593a";

/** The floor, where the boatman's feet are and the benches rest on. */
const FLOOR = -0.08;
/** Where the boatman stands: at the stern, on the floor, facing the bow. */
const PILOT_AT = new THREE.Vector3(0, FLOOR, -0.68);
/** The tops of the benches: two each. Their z, and how far off the middle each rider sits. */
const BENCH = [{ z: -0.14, y: 0.085 }, { z: 0.5, y: 0.095 }] as const;
const SEAT_X = 0.27;

export interface FerryModel {
  group: THREE.Group;
  /** Where each of the four riders sits (the top of the bench under them), in the boat's own units: the bow's pair, then the stern's. */
  seats: readonly THREE.Vector3[];
  /** Where the boatman's feet stand. */
  pilot: THREE.Vector3;
  /** The bow lantern, lit after dark. */
  lantern: THREE.Vector3;
  /** The boatman, to be brought up to date each frame by `update`. */
  figure: Figure;
  /** Her canvas and pennant in the wind at `time` seconds, and the boatman at his tiller. `wind` is 0 to 1: a boat moored has slack flags. */
  update(time: number, wind?: number): void;
  dispose(): void;
}

export function ferryModel(): FerryModel {
  const group = new THREE.Group();
  const lambert = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true });
  const skin = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const lines = { stations: STATIONS, bands: [YELLOW, GREEN, BOTTOM, BOTTOM, GREEN, YELLOW], inside: INSIDE, thick: 0.03, stripe: 0.055 };
  const outside = new THREE.Mesh(hullSkin(false, lines), skin);
  const inside = new THREE.Mesh(hullSkin(true, lines), skin);
  outside.castShadow = true;
  group.add(outside, inside);

  const timber = lambert(TIMBER);
  const iron = lambert("#3d3a38");
  const rope = lambert("#c9b383");
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // Floorboards down the middle, from the stern sheets to the bow.
  // (The outer boards stop sooner: the hull narrows toward the bow.)
  for (const [x, bow] of [[-0.2, 0.55], [-0.1, 0.78], [0, 0.9], [0.1, 0.78], [0.2, 0.55]] as const) group.add(beam(v(x, FLOOR + 0.03, -0.88), v(x, FLOOR + 0.03, bow), 0.09, 0.016, lambert(x === 0 ? "#c8a06a" : "#b8905e")));
  // The gunwale rail round from the transom to the stem, and capping the transom.
  for (const side of [1, -1]) {
    for (let i = 0; i < STATIONS.length - 1; i++) {
      const a = STATIONS[i], b = STATIONS[i + 1];
      group.add(beam(v(side * a.half, a.top + 0.01, a.z), v(side * b.half, b.top + 0.01, b.z), 0.04, 0.035, timber));
    }
  }
  group.add(beam(v(-STATIONS[0].half, STATIONS[0].top + 0.01, STATIONS[0].z - 0.005), v(STATIONS[0].half, STATIONS[0].top + 0.01, STATIONS[0].z - 0.005), 0.04, 0.035, timber));
  // The stem post, standing proud of the bow.
  group.add(beam(v(0, -0.02, 1.1), v(0, 0.5, 1.15), 0.05, 0.05, timber));

  // Two benches, two to a bench, each held on a knee at both ends. The mast is stepped through the fore one.
  const seats: THREE.Vector3[] = [];
  for (const b of BENCH) {
    group.add(beam(v(-0.5, b.y - 0.018, b.z), v(0.5, b.y - 0.018, b.z), 0.27, 0.036, timber));
    for (const s of [-1, 1]) group.add(beam(v(s * 0.5, FLOOR + 0.03, b.z), v(s * 0.5, b.y - 0.036, b.z), 0.05, 0.05, timber));
    for (const s of [-1, 1]) seats.push(v(s * SEAT_X, b.y, b.z));
  }
  // The bow's pair first.
  seats.sort((a, b) => b.z - a.z);

  // The rudder's post at the transom and the tiller laid forward from its head.
  const post = STATIONS[0];
  group.add(beam(v(0, -0.04, post.z - 0.03), v(0, post.top + 0.1, post.z - 0.03), 0.05, 0.05, iron));
  group.add(beam(v(0, post.top + 0.1, post.z - 0.03), v(0, post.top + 0.1, -0.58), 0.045, 0.04, timber));

  // The mast through the fore bench, a lugsail on a yard and a boom, and a pennant at the head.
  const mastFoot = v(0, FLOOR + 0.03, BENCH[1].z);
  const mastHead = v(0, 1.75, BENCH[1].z);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.036, mastHead.y - mastFoot.y, 7), timber);
  mast.position.copy(mastFoot).add(mastHead).multiplyScalar(0.5);
  group.add(mast);
  const sailCloth = new THREE.MeshLambertMaterial({ color: "#eadfc0", side: THREE.DoubleSide, flatShading: true });
  const corners = [v(0.045, 1.66, 0.5), v(0.045, 1.48, -0.52), v(0.045, 0.56, -0.62), v(0.045, 0.62, 0.5)];
  const canvas = sail(corners, "x", sailCloth, 0.1);
  group.add(canvas);
  group.add(beam(corners[0], corners[1], 0.03, 0.03, timber));
  group.add(beam(corners[3], corners[2], 0.035, 0.035, timber));
  const pennant: Flag = flag(0.55, 0.15, "#e8b73a", true);
  pennant.mesh.position.set(0, 1.76, BENCH[1].z);
  // Streaming astern.
  pennant.mesh.rotation.y = Math.PI;
  group.add(pennant.mesh);

  // A lantern on a crook at the bow, and a fender hung over each side, and a coil of line in the bow.
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.14, 0.11), new THREE.MeshBasicMaterial({ color: "#ffd77a" }));
  lamp.position.set(0, 0.66, 1.06);
  lamp.userData.glow = true;
  group.add(beam(v(0, 0.42, 1.12), v(0, 0.6, 1.06), 0.035, 0.035, iron), lamp);
  const lantern = v(0, 0.66, 1.06);
  for (const s of [-1, 1]) {
    const fender = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 7), rope);
    fender.position.set(s * 0.605, 0.12, 0.05);
    group.add(fender);
  }
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.02, 4, 9), rope);
  coil.rotation.x = Math.PI / 2;
  coil.position.set(0.14, FLOOR + 0.05, 0.78);
  group.add(coil);

  // The boatman: a townsman of the game's own making, standing at the stern with a hand on the tiller.
  const figure = makeFigure("keeper_ferryman", lookFor("keeper_ferryman"), undefined, { face: "keeper:ferryman" });
  figure.setSize(PILOT_SIZE);
  figure.root.position.copy(PILOT_AT);
  group.add(figure.root);

  group.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  group.scale.setScalar(FERRY_SCALE);

  const sailing = { sails: [canvas], flags: [pennant] };
  return {
    group,
    seats,
    pilot: PILOT_AT.clone(),
    lantern,
    figure,
    update(time, wind = 0.6) {
      sway(sailing, time, wind);
      figure.update({ time, stride: 0, walking: false, lean: 0, lying: false, afloat: true, grip: true });
    },
    dispose() {
      figure.dispose();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh && !figure.root.getObjectById(o.id)) {
          o.geometry.dispose();
          for (const m of [o.material].flat()) (m as THREE.Material).dispose();
        }
      });
    },
  };
}
