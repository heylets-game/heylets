// A spirit sea-siren made of seawater, built entirely from lofts (fx/loft.ts) in spirit-water (fx/spiritWater.ts): a
// shaped torso and shoulders under a shell-and-kelp bodice, a head with a face, long flowing locks of hair, two slender
// arms with fingered hands (one beckoning), and a long tapering fish tail curling in an S to a fanned fin, with frills.
// Local space: the waist is the origin, y up, she faces +z; the tail hangs to about y = -1.6, the crown is at about 0.95.
// `update` poses it for a moment: `song` (0 to 1) is how much she is singing, `opacity` how much of her shows.
import * as THREE from "three";
import { Loft, profile, type LoftRadius } from "./loft";
import { flowSpirit, spiritWaterMaterial } from "./spiritWater";

const V = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());
const Y = new THREE.Vector3(0, 1, 0);

export interface SirenFigure {
  group: THREE.Group;
  update(t: number, song: number, opacity: number): void;
  /** Local points that drift as she moves, to let spray and motes off: the ends of her hair and her tail's fin. */
  hairTips: THREE.Vector3[];
  tailTip: THREE.Vector3;
  dispose(): void;
}

export function buildSiren(): SirenFigure {
  const group = new THREE.Group();
  const water = spiritWaterMaterial({ core: "#62c8da", rim: "#effffe", solid: 0.55, fadeY: -1.7, body: 0.4 });
  const hairM = spiritWaterMaterial({ core: "#2f9bbd", rim: "#b9f4ff", solid: 0.2, fadeY: -0.9, body: 0.5 });
  const kelpM = spiritWaterMaterial({ core: "#2c9a82", rim: "#b8ffd0", solid: -2, fadeY: -3, body: 0.62 });
  const pearlM = spiritWaterMaterial({ core: "#b9f1f0", rim: "#ffffff", solid: -2, fadeY: -3, body: 0.7 });
  const finM = spiritWaterMaterial({ core: "#74d2e0", rim: "#f4ffff", solid: 0.4, fadeY: -1.9, body: 0.3 });
  const faceM = new THREE.MeshBasicMaterial({ color: "#14586f", transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
  const mats: THREE.ShaderMaterial[] = [water, hairM, kelpM, pearlM, finM];
  const lofts: Loft[] = [];
  const make = (rings: number, sides: number, m: THREE.Material) => {
    const l = new Loft(rings, sides, m);
    lofts.push(l);
    group.add(l.mesh);
    return l;
  };

  // The tail: 16 rings, hip to fin, with an S that travels down it.
  const tail = make(16, 8, water);
  const tailSpine = V(16);
  const tailR = profile([[0, 0.15], [0.12, 0.17], [0.4, 0.125], [0.75, 0.065], [1, 0.03]], 0.8);
  // A flat leaf (fin lobe, frill, shell, fingertip blade): thin in z, drawn from `from` along (dx, dy).
  const leaf = (l: Loft, spine: THREE.Vector3[], from: THREE.Vector3, dx: number, dy: number, len: number, bend: number) => {
    const n = spine.length;
    const d = Math.hypot(dx, dy) || 1;
    for (let j = 0; j < n; j++) {
      const u = j / (n - 1);
      spine[j]!.set(from.x + (dx / d) * len * u + (-dy / d) * bend * u * u, from.y + (dy / d) * len * u + (dx / d) * bend * u * u, from.z);
    }
    return l;
  };
  const leafR = (w: number, flat = 0.12): LoftRadius => profile([[0, w * 0.1], [0.3, w], [0.7, w * 0.85], [1, 0]], flat);
  const finLobes = [-1, 1, 0].map((s) => ({ l: make(7, 4, finM), sp: V(7), s }));
  const frills = [0.1, 0.34, 0.58].flatMap((k) => [-1, 1].map((s) => ({ l: make(5, 4, finM), sp: V(5), s, k })));

  // The torso (waist to shoulders) and the bodice over it.
  const torso = make(7, 8, water);
  const torsoSpine = V(7);
  const torsoR = profile([[0, 0.14], [0.2, 0.13], [0.5, 0.15], [0.82, 0.19], [0.95, 0.12], [1, 0.05]], 0.68);
  const bodice = make(5, 8, kelpM);
  const bodiceSpine = V(5);
  const shells = [-1, 1].map((s) => ({ l: make(5, 4, pearlM), sp: V(5), s }));
  const kelp = [-0.1, 0.02, 0.11].map((x, i) => ({ l: make(6, 4, kelpM), sp: V(6), x, i }));

  // Neck and head: one egg-shaped loft, with a face of a few darker leaves.
  const head = make(8, 8, water);
  const headSpine = V(8);
  const headR = profile([[0, 0.04], [0.16, 0.048], [0.3, 0.065], [0.5, 0.088], [0.72, 0.085], [0.92, 0.05], [1, 0]], 0.95);
  const eyes = [-1, 1].map((s) => ({ l: make(3, 3, faceM), sp: V(3), s }));
  const mouth = make(3, 3, faceM);
  const mouthSpine = V(3);
  const brow = [-1, 1].map((s) => ({ l: make(3, 3, faceM), sp: V(3), s }));

  // Hair: nine ribbons from the crown.
  const hair = Array.from({ length: 9 }, (_, i) => ({ l: make(9, 4, hairM), sp: V(9), a: 0.3 * Math.PI + (i / 8) * 1.4 * Math.PI, len: 0.85 + ((i * 37) % 10) / 10 * 0.45, i }));
  const hairR = profile([[0, 0.025], [0.25, 0.05], [0.65, 0.04], [1, 0]], 0.35);
  const hairTips = hair.map(() => new THREE.Vector3());

  // Arms and hands.
  const arms = [1, -1].map((s) => ({ l: make(7, 6, water), sp: V(7), s, fingers: [0, 1, 2].map(() => ({ l: make(3, 3, water), sp: V(3) })), palm: { l: make(3, 4, water), sp: V(3) } }));
  const armR = profile([[0, 0.05], [0.4, 0.035], [0.8, 0.028], [1, 0.022]], 1);
  const palmR = profile([[0, 0.025], [0.5, 0.034], [1, 0.02]], 0.35);
  const fingerR = profile([[0, 0.011], [0.6, 0.009], [1, 0]], 1);
  const arc = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);
  const tmp = new THREE.Vector3();
  const along = new THREE.Vector3();
  const side = new THREE.Vector3();
  const tailTip = new THREE.Vector3();

  const update = (t: number, song: number, opacity: number) => {
    for (const m of mats) flowSpirit(m, t, opacity);
    faceM.opacity = 0.7 * opacity;

    // Tail: an S curl that travels down it, more as she sings.
    const swing = 0.9 + song * 0.5;
    for (let j = 0; j < 16; j++) {
      const s = j / 15;
      tailSpine[j]!.set(0.16 * Math.sin(s * 2.6) * s + Math.sin(s * 5.2 - t * 3.1) * 0.15 * s ** 1.2 * swing, -s * 1.55 + 0.05 * Math.sin(s * 3), Math.sin(s * 3.4 - t * 2.3) * 0.09 * s + 0.1 * s * s);
    }
    tail.update(tailSpine, tailR);
    const tip = tailSpine[15]!;
    tailTip.copy(tip);
    along.subVectors(tip, tailSpine[13]!);
    const tipAngle = Math.atan2(along.x, -along.y);
    // The fin: three lobes fanned from the tail's tip, beating with its swing.
    for (const f of finLobes) {
      const beat = Math.sin(t * 3.1 - 1.6) * 0.25;
      const a = tipAngle + f.s * (f.s === 0 ? 0 : 0.85 + beat * f.s);
      leaf(f.l, f.sp, tip, Math.sin(a), -Math.cos(a), f.s === 0 ? 0.5 : 0.62, f.s * 0.12 + Math.sin(t * 3.1 - 2) * 0.08);
      f.l.update(f.sp, leafR(f.s === 0 ? 0.11 : 0.19, 0.1));
    }
    // Frills at the hips and down the tail.
    for (const f of frills) {
      const at = tailSpine[Math.round(f.k * 15)]!;
      const flare = 1 - f.k * 0.8;
      leaf(f.l, f.sp, at, f.s * 1, -0.55 - Math.sin(t * 3 - f.k * 4) * 0.2, 0.3 * flare + 0.1, f.s * 0.06);
      f.l.update(f.sp, leafR(0.07 * flare + 0.02, 0.15));
    }

    // Torso, leaning a little with the song.
    const lean = Math.sin(t * 1.3) * 0.02 + song * 0.04;
    for (let j = 0; j < 7; j++) {
      const k = j / 6;
      torsoSpine[j]!.set(Math.sin(t * 1.1) * 0.015 * k, k * 0.62, lean * k * k * 3 + 0.02 * Math.sin(k * 2));
    }
    torso.update(torsoSpine, torsoR);
    const at = (k: number, out: THREE.Vector3) => {
      const f = k * 6;
      const i = Math.min(5, Math.floor(f));
      return out.lerpVectors(torsoSpine[i]!, torsoSpine[i + 1]!, f - i);
    };
    for (let j = 0; j < 5; j++) at(0.3 + (j / 4) * 0.42, bodiceSpine[j]!);
    bodice.update(bodiceSpine, (k) => {
      const [a, b] = torsoR(0.3 + k * 0.42);
      const e = 1 - (2 * k - 1) ** 6 * 0.1;
      return [a * 1.12 * e, b * 1.14 * e];
    });
    for (const sh of shells) {
      tmp.set(sh.s * 0.07, 0.38, 0.12 + lean);
      leaf(sh.l, sh.sp, tmp, sh.s * 0.45, 0.9, 0.2, sh.s * -0.04);
      sh.l.update(sh.sp, leafR(0.085, 0.3));
    }
    for (const kp of kelp) {
      tmp.set(kp.x, 0.26, 0.115 + lean * 0.5);
      for (let j = 0; j < 6; j++) {
        const u = j / 5;
        kelp[kp.i]!.sp[j]!.set(tmp.x + Math.sin(t * 2.4 - u * 3 + kp.i * 2) * 0.05 * u, tmp.y - u * (0.34 + kp.i * 0.05), tmp.z + 0.04 * u + Math.sin(t * 1.9 + kp.i) * 0.02 * u);
      }
      kp.l.update(kp.sp, profile([[0, 0.012], [0.3, 0.032], [0.8, 0.02], [1, 0]], 0.3));
    }

    // Neck and head, tipped back a touch as she sings.
    const neck = torsoSpine[6]!;
    const tilt = 0.015 - song * 0.025;
    for (let j = 0; j < 8; j++) {
      const k = j / 7;
      headSpine[j]!.set(neck.x, neck.y - 0.05 + k * 0.42, neck.z + tilt * k * 3 + 0.015 * k);
    }
    head.update(headSpine, headR);
    const hz = headSpine[4]!.z + 0.082;
    const hy = headSpine[4]!.y;
    for (const e of eyes) {
      tmp.set(e.s * 0.01 + neck.x, hy + 0.045 + e.s * 0.0, hz - 0.004);
      tmp.x += e.s * 0.018;
      leaf(e.l, e.sp, tmp, e.s * 0.9, 0.12 - song * 0.1, 0.034, e.s * -0.008);
      e.l.update(e.sp, leafR(0.007, 0.5));
    }
    for (const b of brow) {
      tmp.set(neck.x + b.s * 0.015, hy + 0.075, hz - 0.008);
      leaf(b.l, b.sp, tmp, b.s * 0.9, 0.25, 0.04, b.s * -0.01);
      b.l.update(b.sp, leafR(0.004, 0.5));
    }
    tmp.set(neck.x, hy - 0.025, hz - 0.002);
    for (let j = 0; j < 3; j++) mouthSpine[j]!.set(tmp.x, tmp.y - (j / 2) * (0.014 + song * 0.022), tmp.z);
    mouth.update(mouthSpine, profile([[0, 0.002], [0.5, 0.013], [1, 0.002]], 0.5), Y);

    // Hair: flowing locks that stream down her back and sides, each swaying at its own beat.
    const crown = headSpine[5]!;
    for (const h of hair) {
      const ca = Math.sin(h.a);
      const co = Math.cos(h.a);
      const bx = crown.x + ca * 0.074;
      const bz = crown.z + co * 0.07 - 0.015;
      const by = crown.y - 0.01 - Math.abs(co) * 0.0;
      const spread = ca * 0.1 + (h.i % 3 - 1) * 0.03;
      for (let j = 0; j < 9; j++) {
        const u = j / 8;
        const flow = Math.sin(t * 2.1 - u * 3.2 + h.i * 1.3) * 0.075 * u ** 1.1 + Math.sin(t * 0.9 + h.i) * 0.03 * u;
        h.sp[j]!.set(bx + spread * u * 1.6 + flow, by - u * h.len + 0.06 * Math.sin(u * Math.PI), bz - 0.04 * u - Math.max(0, co) * 0.0 + Math.cos(t * 1.7 - u * 2.5 + h.i) * 0.04 * u - 0.06 * Math.max(0, -co) * u);
      }
      h.l.update(h.sp, hairR);
      hairTips[h.i]!.copy(h.sp[8]!);
    }

    // Arms: the right one beckons toward whoever she sings to, the left one sweeps open with the song.
    for (const arm of arms) {
      const s = arm.s;
      const sh = torsoSpine[5]!;
      const w = Math.sin(t * 4.4);
      const beck = s === 1;
      const e0 = beck ? tmp.set(0.31, 0.5 + 0.03 * w, 0.2) : tmp.set(-0.34, 0.46, 0.08);
      const pts = arc.points;
      pts[0]!.set(s * 0.18 + sh.x, sh.y - 0.04, sh.z);
      pts[1]!.copy(e0);
      if (beck) pts[2]!.set(0.22 + 0.04 * w, 0.66 + 0.09 * Math.sin(t * 2.2) + song * 0.1, 0.62 + 0.08 * w);
      else pts[2]!.set(-0.52, 0.7 + 0.07 * Math.sin(t * 1.7 + 1), 0.28 + 0.05 * song);
      for (let j = 0; j < 7; j++) arc.getPoint(j / 6, arm.sp[j]!);
      arm.l.update(arm.sp, armR, Y);
      const wr = arm.sp[6]!;
      along.subVectors(wr, arm.sp[5]!).normalize();
      side.crossVectors(Y, along).normalize();
      // Palm: a flat blade along the arm; three fingers fanned from its end, curling in time with the song.
      for (let j = 0; j < 3; j++) arm.palm.sp[j]!.copy(wr).addScaledVector(along, (j / 2) * 0.07);
      arm.palm.l.update(arm.palm.sp, palmR, Y);
      const curl = beck ? 0.3 + 0.4 * Math.sin(t * 4.4 - 0.8) : 0.15 + 0.15 * Math.sin(t * 1.7);
      arm.fingers.forEach((f, fi) => {
        const base = tmp.copy(wr).addScaledVector(along, 0.07).addScaledVector(side, (fi - 1) * 0.02 * s).clone();
        for (let j = 0; j < 3; j++) {
          const u = j / 2;
          f.sp[j]!.copy(base).addScaledVector(along, u * 0.075 * (1 - curl * 0.35)).addScaledVector(side, (fi - 1) * u * 0.02 * s).addScaledVector(Y, -curl * u * u * 0.09);
        }
        f.l.update(f.sp, fingerR, Y);
      });
    }
  };

  // Hair is drawn after the body so it lies over the shoulders.
  hair.forEach((h) => (h.l.mesh.renderOrder = 2));
  update(0, 0, 1);
  return {
    group,
    update,
    hairTips,
    tailTip,
    dispose() {
      for (const l of lofts) l.dispose();
      for (const m of mats) m.dispose();
      faceM.dispose();
    },
  };
}
