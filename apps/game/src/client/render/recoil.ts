// A gun's recoil: on firing, what it is mounted on is thrown back along its axis, fast, its muzzle kicking up; then
// it is run out again, slowly, as a crew hauls it back to its port. Any gun or launcher (a ship's cannon, a harpoon
// gun, a ballista) does it from data: how far, how much kick, how long each way. Its model says which parts move
// (`RecoilRig`, kept in the model's userData.recoil by whoever builds it).

import * as THREE from "three";

/** How a gun recoils: `distance` it is thrown back (world units), `kick` its muzzle lifts (radians), and how long the throw and the run-out take (seconds). */
export interface RecoilSpec {
  distance: number;
  kick: number;
  back: number;
  home: number;
}

/**
 * The parts of a model a recoil moves: `slide`, thrown back along `along` (a unit vector in its parent's frame: the
 * way it goes back, away from the muzzle); and `tilt`, the barrel, turned about its own `axis` by the kick, `sign`
 * saying which way is muzzle up.
 */
export interface RecoilRig {
  slide: THREE.Object3D;
  along: THREE.Vector3;
  tilt?: THREE.Object3D;
  axis?: "x" | "z";
  sign?: number;
}

interface Live {
  rig: RecoilRig;
  spec: RecoilSpec;
  age: number;
  /** Where the parts rest (taken at the first shot, kept on the rig so a second shot mid-recoil does not drift). */
  home: THREE.Vector3;
  tiltHome: number;
}

const rests = new WeakMap<RecoilRig, { at: THREE.Vector3; tilt: number }>();

/** Every gun recoiling now: started by `fire`, moved by `tick` once a frame. */
export class Recoils {
  private live: Live[] = [];

  /** Fire `model`'s gun: its rig (userData.recoil) recoils as `spec` says. A model with no rig does nothing. */
  fire(model: THREE.Object3D, spec: RecoilSpec) {
    const rig = model.userData.recoil as RecoilRig | undefined;
    if (!rig) return;
    let rest = rests.get(rig);
    if (!rest) {
      rest = { at: rig.slide.position.clone(), tilt: rig.tilt ? rig.tilt.rotation[rig.axis ?? "z"] : 0 };
      rests.set(rig, rest);
    }
    this.live = this.live.filter((l) => l.rig !== rig);
    this.live.push({ rig, spec, age: 0, home: rest.at, tiltHome: rest.tilt });
  }

  tick(dt: number) {
    this.live = this.live.filter((l) => {
      l.age += dt;
      const { back, home, distance, kick } = l.spec;
      // Out to the full throw, sharply (easing out), then home again slowly (easing in and out).
      let k: number;
      if (l.age < back) {
        const u = l.age / back;
        k = 1 - (1 - u) * (1 - u);
      } else {
        const u = Math.min(1, (l.age - back) / home);
        k = 1 - u * u * (3 - 2 * u);
      }
      l.rig.slide.position.copy(l.home).addScaledVector(l.rig.along, distance * k);
      // The muzzle kicks up at once and settles before the gun is run out.
      if (l.rig.tilt) {
        const lift = l.age < back ? k : Math.max(0, 1 - (l.age - back) / (home * 0.5));
        l.rig.tilt.rotation[l.rig.axis ?? "z"] = l.tiltHome + (l.rig.sign ?? 1) * kick * lift;
      }
      return l.age < back + home;
    });
  }
}
