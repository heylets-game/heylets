// A spirit sea-siren made of seawater, built entirely from lofts (fx/loft.ts) in spirit-water (fx/spiritWater.ts): a
// shaped torso and shoulders under a shell-and-kelp bodice, a faceless head whose crown is made of the strands of her long flowing hair, two slender
// arms with fingered hands (one beckoning), and a long tapering fish tail curling in an S to a fanned fin, with frills.
// Local space: the waist is the origin, y up, she faces +z; the tail hangs to about y = -1.6, the crown is at about 0.95.
// `update` poses it for a moment: `song` (0 to 1) is how much she is singing, `opacity` how much of her shows.
import * as THREE from "three";
import { Gore } from "./gore";
import { Loft, profile, type LoftRadius } from "./loft";
import { flowSpirit, solidSpiritMaterial, spiritWaterMaterial } from "./spiritWater";

const V = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());
const Y = new THREE.Vector3(0, 1, 0);
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };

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
  // Hair is opaque (so locks never show through each other or the body); it fades by dither, see solidSpiritMaterial.
  const hairM = solidSpiritMaterial({ shade: "#1d7c9c", core: "#3cb0cc", rim: "#d2f9ff" });
  const kelpM = spiritWaterMaterial({ core: "#2c9a82", rim: "#b8ffd0", solid: -2, fadeY: -3, body: 0.62 });
  const pearlM = spiritWaterMaterial({ core: "#b9f1f0", rim: "#ffffff", solid: -2, fadeY: -3, body: 0.7 });
  const finM = spiritWaterMaterial({ core: "#74d2e0", rim: "#f4ffff", solid: 0.4, fadeY: -1.9, body: 0.3 });
  const mats: THREE.ShaderMaterial[] = [water, hairM, kelpM, pearlM, finM];
  const lofts: { dispose(): void }[] = [];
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

  // Neck and head: a rounded loft with no face, wholly covered by hair. The hair has no cap: ten strands (gores, fx/gore.ts)
  // each cover one wedge of the head like the segments of a peeled orange, all meeting at the crown, and below the nape
  // each carries on as a lock that flares over the shoulders, back and chest.
  const head = make(9, 8, water);
  const headSpine = V(9);
  const HEAD_H = 0.33;
  const headR = profile([[0, 0.04], [0.16, 0.055], [0.3, 0.08], [0.5, 0.1], [0.7, 0.108], [0.86, 0.09], [0.95, 0.055], [1, 0.0]], 0.95);
  // The head as drawn is straight between its nine rings, so the hair's scalp follows that, with a rounded dome over the top.
  const ringR = Array.from({ length: 9 }, (_, j) => headR(j / 8)[0]);
  const ringAt = (k: number) => { const f = k * 8; const j = Math.min(7, Math.floor(f)); return ringR[j]! + (ringR[j + 1]! - ringR[j]!) * (f - j); };
  const KM = 0.7; // the head's widest point
  const RM = 0.108;
  const SCALP_K = 0.3; // the last scalp row; the lock takes over below it, at the nape
  const HAIR_H = 0.016; // the hair's thickness over the scalp
  const N = 10;
  const SPAN = (2 * Math.PI) / N;
  const OVERLAP = 0.1;
  // Scalp rows from the crown pole down: first the dome (polar angle 90 to 0 degrees from the pole), then to the nape.
  const scalp = [90, 75, 60, 45, 30, 15, 0].map((deg) => ({ k: KM + (1 - KM) * Math.sin((deg * Math.PI) / 180), ell: RM * Math.cos((deg * Math.PI) / 180), lift: 0.01 * Math.sin((deg * Math.PI) / 180) }))
    .concat([0.5, SCALP_K].map((k) => ({ k, ell: RM, lift: 0 }))); // below the widest point the hair holds that width: no pinch at the nape
  const LOCK_U = [0.2, 0.4, 0.55, 0.7, 0.85, 1];
  const ROWS = scalp.length + LOCK_U.length;
  interface StrandRow { r: number; y: number; kz: number; thick: number; wf: number; u: number; d: number }
  const hair = Array.from({ length: N }, (_, i) => {
    const mid = (i + 0.5) * SPAN; // strand i's centre; the boundary between strands 9 and 0 is at the front
    const front = Math.max(0, Math.cos(mid)) ** 2;
    const len = (0.95 - 0.5 * front) * (0.9 + 0.2 * ((i * 0.618) % 1));
    const extra = (i & 1) * 0.004; // every second strand a hair further out so overlapping edges layer, not fight
    const g = new Gore(ROWS, 6, hairM);
    group.add(g.mesh);
    lofts.push(g);
    const rows: StrandRow[] = [];
    for (const sc of scalp) {
      const base = Math.max(ringAt(sc.k), sc.ell);
      const ramp = Math.min(1, base / 0.03); // nothing is added right at the pole, so every strand ends in the one point
      const h = HAIR_H * ramp;
      rows.push({ r: base + h + extra * ramp, y: sc.k * HEAD_H + sc.lift, kz: sc.k, thick: Math.max(0, h - 0.003) + extra * ramp, wf: 1, u: 0, d: 0 });
    }
    const nape = rows[rows.length - 1]!;
    for (const u of LOCK_U) {
      const d = u * len;
      // Straight down from the head's widest point, then a steady flare (fast over the shoulders, easing out) wide enough that
      // her shoulders, bodice and back stay inside the hair from behind and the sides; the front locks flare less.
      const flare = (0.17 * (1 - (1 - Math.min(1, d / 0.3)) ** 2) + 0.15 * smooth((d - 0.25) / 0.55)) * (1 - 0.35 * front);
      // Narrowing a little down the lock, and rounding off to a tip over its last fifth.
      const tipE = u > 0.8 ? Math.sqrt(Math.max(0, 1 - ((u - 0.8) / 0.2) ** 2)) : 1;
      rows.push({ r: nape.r + flare, y: nape.y - d, kz: SCALP_K, thick: 0.012 * tipE, wf: (1 - 0.22 * smooth(u)) * tipE, u, d });
    }
    const sideShift = Math.sign(Math.sin(mid)) * 0.05 * front; // front locks part to the sides
    // Which way the skin faces at each row, from how the outline runs down the strand.
    const nrm = rows.map((w, j) => {
      const p = rows[Math.max(0, j - 1)]!;
      const q = rows[Math.min(rows.length - 1, j + 1)]!;
      const dr = q.r - p.r;
      const dy = q.y - p.y;
      const l = Math.hypot(dr, dy) || 1;
      return j === 0 ? [0, 1] : [-dy / l, dr / l];
    });
    return { g, i, mid, rows, nrm, sideShift, len, ph: i * 1.3, tip: new THREE.Vector3() };
  });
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
    const hx = neck.x;
    const hy = neck.y - 0.05;
    for (let j = 0; j < 9; j++) {
      const k = j / 8;
      headSpine[j]!.set(neck.x, hy + k * HEAD_H, neck.z + tilt * k * 3 + 0.015 * k);
    }
    head.update(headSpine, headR);

    // Hair: each strand is a wedge of the scalp (glued to the head, no sway) that carries on below the nape as a lock,
    // swaying more the further down it goes, each at its own beat.
    for (const h of hair) {
      const sa = Math.sin(h.mid);
      const co = Math.cos(h.mid);
      const half = SPAN / 2 + OVERLAP;
      h.rows.forEach((w, j) => {
        const row = h.g.rows[j]!;
        const u = w.u;
        const flow = Math.sin(t * 2.1 - u * 3.2 + h.ph) * 0.04 * u ** 1.5 + Math.sin(t * 0.9 + h.ph) * 0.02 * u * u;
        const sway = Math.cos(t * 1.7 - u * 2.5 + h.ph) * 0.022 * u * u;
        const shift = h.sideShift * smooth(w.d / 0.3);
        row.x = hx + shift + flow * co + sway * sa;
        row.y = hy + w.y;
        row.z = neck.z + tilt * w.kz * 3 + 0.015 * w.kz - flow * sa * 0.5 + sway * co;
        row.radius = w.r;
        row.thick = w.thick;
        row.a0 = h.mid - half * w.wf;
        row.a1 = h.mid + half * w.wf;
        row.zr = 0.95;
        row.nr = h.nrm[j]![0]!;
        row.ny = h.nrm[j]![1]!;
      });
      h.g.update();
      const last = h.g.rows[ROWS - 1]!;
      hairTips[h.i]!.set(last.x, last.y, last.z);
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
  update(0, 0, 1);
  return {
    group,
    update,
    hairTips,
    tailTip,
    dispose() {
      for (const l of lofts) l.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
