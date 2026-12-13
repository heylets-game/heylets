// A hook thrown on a chain, drawn the same for anything that hauls: a row of iron links paid out through the air to a
// hook that bites at the far end, held taut a moment, then reeled back in to the thrower's hand, shortening as it
// comes. A move (a Dark Knight's Binding Chains) lays it with its own iron and glow. It does not jolt the target or
// tell the blow, and it does not move the target: whoever is hauled is carried by the fight's own forced move, which
// this is timed to run alongside.

import * as THREE from "three";

/** What a hooked chain is made of and how long each part of it takes. */
export interface HookChainOpts {
  /** Where the thrower's hand is now (asked each frame, so the chain stays in it as it moves). */
  hand: () => THREE.Vector3;
  /** Where the hook bites. */
  to: THREE.Vector3;
  /** Seconds to wait before it is thrown. */
  after: number;
  /** Seconds the hook is in the air, seconds it is held taut once it has bitten, and seconds it takes to reel in. */
  fly: number;
  hold: number;
  reel: number;
  /** How many links it is made of. */
  links: number;
  /** The iron of the chain and hook, and the faint glow it gives off. */
  iron: string;
  glow: string;
  /** How far the chain sags in the middle while it flies, in world units. */
  sag?: number;
}

/**
 * The step to give a stage's `lay`: lays the chain in the group it is given, and takes it away again when it has reeled
 * all the way in. Every frame it is paid out, drawn taut or reeled (by how far through each the time has got), the links
 * turned alternately side-on and edge-on along it, and the hook at its end pointing the way it travels.
 */
export function hookChain(o: HookChainOpts): (group: THREE.Object3D) => (dt: number) => boolean {
  return (group) => {
    const iron = new THREE.MeshLambertMaterial({ color: o.iron, emissive: o.glow, emissiveIntensity: 0.18 });
    const linkShape = new THREE.TorusGeometry(0.075, 0.024, 5, 8);
    // The hook: a short shank with a barbed point, one piece.
    const hookShape = new THREE.ConeGeometry(0.1, 0.42, 5);
    const links = Array.from({ length: o.links }, () => new THREE.Mesh(linkShape, iron));
    const hook = new THREE.Mesh(hookShape, iron);
    for (const m of [...links, hook]) {
      m.visible = false;
      group.add(m);
    }
    let age = 0;
    return (dt) => {
      age += dt;
      const t = age - o.after;
      const total = o.fly + o.hold + o.reel;
      if (t >= total) {
        for (const m of [...links, hook]) group.remove(m);
        linkShape.dispose();
        hookShape.dispose();
        iron.dispose();
        return false;
      }
      if (t < 0) return true;
      const from = o.hand();
      // How far out the end has got: thrown, held, then drawn back to the hand.
      const out = t < o.fly ? t / o.fly : t < o.fly + o.hold ? 1 : 1 - (t - o.fly - o.hold) / o.reel;
      const tip = from.clone().lerp(o.to, out);
      const way = tip.clone().sub(from);
      // Slack in the air while it flies, pulled straight once the hook has bitten.
      const slack = (o.sag ?? 0.35) * (t < o.fly ? 1 : Math.max(0, 1 - (t - o.fly) / 0.12));
      links.forEach((m, i) => {
        const k = (i + 0.5) / links.length;
        m.visible = true;
        m.position.copy(from).addScaledVector(way, k);
        m.position.y -= slack * 4 * k * (1 - k) * Math.min(1, out * 1.5);
        m.lookAt(m.position.clone().add(way));
        if (i % 2) m.rotateX(Math.PI / 2);
      });
      hook.visible = true;
      hook.position.copy(tip);
      // Its point leads while it flies, and trails behind it as it is reeled in.
      hook.lookAt(tip.clone().add(way));
      hook.rotateX(Math.PI / 2);
      return true;
    };
  };
}
