// The models of her stations: the harpoon guns, the cannons and the helm, as they stand on her deck.

import * as THREE from "three";
import type { Station } from "@heylets/world";
import { buildLowPoly } from "../../render/gearModels";
import type { RecoilRig } from "../../render/recoil";
import { DARK_WOOD, IRON, WOOD } from "./measures";

/** A mounted harpoon gun: how large the hand weapon's model is built for the deck, and the colour of its trim. */
const GUN_SCALE = 0.07;
const GUN_TRIM = "#c9a24a";
/** How high a harpoon gun's swivel sits on its post. */
const SWIVEL_Y = 0.56;
/** How high a cannon's trunnions stand on its carriage: the barrel kicks up about them. */
const TRUNNION_Y = 0.34;

/** A station as it stands on the deck. */
export function stationModel(station: Station): THREE.Object3D {
  const g = new THREE.Group();
  if (station.kind === "cannon") {
    // A cannon on a wooden carriage, its muzzle out over the rail. The carriage and all on it (`gun`) is thrown back
    // when she fires, and the barrel (`bore`, turned about its trunnions) kicks up: render/recoil.ts, by userData.recoil.
    const gun = new THREE.Group();
    const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.22, 0.5), DARK_WOOD);
    carriage.position.y = 0.16;
    gun.add(carriage);
    for (const z of [-0.2, 0.2]) {
      for (const x of [-0.2, 0.2]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 10), WOOD);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.1, z + Math.sign(z) * 0.04);
        gun.add(wheel);
      }
    }
    const bore = new THREE.Group();
    bore.position.set(0, TRUNNION_Y, 0);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 0.9, 10), IRON);
    barrel.rotation.z = (-station.side * Math.PI) / 2 + station.side * 0.12;
    barrel.position.set(station.side * 0.22, 0.38 - TRUNNION_Y, 0);
    const lip = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 6, 12), IRON);
    lip.rotation.y = Math.PI / 2;
    lip.position.set(station.side * 0.66, 0.43 - TRUNNION_Y, 0);
    bore.add(barrel, lip);
    gun.add(bore);
    // The carriage stands on a turntable (`pivot`): it trains toward what it is aimed at (cannons.ts).
    const pivot = new THREE.Group();
    pivot.add(gun);
    g.add(pivot);
    g.userData.pivot = pivot;
    g.userData.muzzle = new THREE.Vector3(station.side * 0.72, 0.43 - TRUNNION_Y, 0);
    g.userData.recoil = { slide: gun, along: new THREE.Vector3(-station.side, 0, 0), tilt: bore, axis: "z", sign: station.side } satisfies RecoilRig;
    // Where its touch-hole is, on top of the breech (in the bore's frame): a puff of smoke comes from it as she fires.
    g.userData.touch = new THREE.Vector3(-station.side * 0.12, 0.17, 0);
    g.userData.bore = bore;
    g.position.x = station.side * 0.38;
    return g;
  }
  if (station.kind === "hatch") {
    // A hatch in the deck: a raised coaming round a dark opening, the top of a ladder showing in it.
    const coaming = new THREE.Group();
    for (const [w, d, x, z] of [[0.9, 0.08, 0, 0.33], [0.9, 0.08, 0, -0.33], [0.08, 0.74, 0.41, 0], [0.08, 0.74, -0.41, 0]] as const) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), DARK_WOOD);
      side.position.set(x, 0.06, z);
      coaming.add(side);
    }
    const dark = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.02, 0.58), new THREE.MeshBasicMaterial({ color: "#120c08" }));
    dark.position.y = 0.02;
    const rung = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.05), WOOD);
    rung.position.set(0, 0.05, 0.12);
    g.add(coaming, dark, rung);
    return g;
  }
  if (station.kind === "helm") {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.7, 6), DARK_WOOD);
    post.position.y = 0.35;
    // The wheel turns on its hub as the helm is put over (`userData.wheel`, turned in VoyageLayer's `helmTick`).
    const hub = new THREE.Group();
    hub.position.set(0, 0.72, 0.05);
    hub.add(new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 14), WOOD));
    for (let i = 0; i < 4; i++) {
      const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.76, 5), DARK_WOOD);
      spoke.rotation.z = (i * Math.PI) / 4;
      hub.add(spoke);
    }
    g.add(post, hub);
    g.userData.wheel = hub;
    return g;
  }
  // The gun itself is the heroes' own harpoon gun (render/gearModels.ts), built large and laid on a swivel post
  // with its harpoon pointing out over the rail: the same thing a hero carries, as a ship mounts it.
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.55, 6), IRON);
  post.position.y = 0.27;
  g.add(post);
  // The yoke and the gun on it turn on the post (`swivel`, set by aiming.ts to follow the aim).
  const swivel = new THREE.Group();
  swivel.position.y = SWIVEL_Y;
  g.add(swivel);
  g.userData.swivel = swivel;
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.3), IRON);
  swivel.add(yoke);
  // A handle out the back of it for whoever works it, a crossbar to grip with both hands.
  const tiller = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), DARK_WOOD);
  tiller.rotation.z = Math.PI / 2;
  tiller.position.set(-station.side * 0.38, 0.1, 0);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.36, 6), DARK_WOOD);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(-station.side * 0.62, 0.1, 0);
  swivel.add(tiller, grip);
  const built = buildLowPoly("harpoon-gun", GUN_TRIM);
  if (built) {
    const gun = built.model;
    // Its barrel runs up its own height: tipped over to lie level, muzzle outboard, a little above the rail.
    gun.scale.setScalar(GUN_SCALE);
    // Laid over the other way, a gun would lie on its back: the starboard one is first turned half about its own
    // barrel, so both sit right way up (the turn about the barrel is made first, then the lay over: "ZYX").
    gun.rotation.order = "ZYX";
    gun.rotation.y = station.side > 0 ? Math.PI : 0;
    gun.rotation.z = (-station.side * Math.PI) / 2 + station.side * 0.12;
    gun.position.set(station.side * 0.12, 0.7 - SWIVEL_Y, 0);
    swivel.add(gun);
  }
  // Pushed out to the rail.
  g.position.x = station.side * 0.42;
  return g;
}
