// Man-o'-War's Sting (Warlock): a translucent violet-blue man-o'-war (a gas-filled bell with a crest ridge) bobs out of
// the Warlock's hand in a slow-then-quick glide and hovers over the target. Its long tentacles lash down and wrap round
// them, crackling with violet sparks, a pulse of light at their core is the sting; then the float fades into drifting
// motes. On a save the tentacles flick at them but the sparks are faint. Struck together at the lash.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const VIOLET = "#c084fc";
const BLUE = "#60a5fa";
const PALE = "#f3e8ff";

const GLIDE = 0.6; // out of the hand to over the target
const LASH = 0.28; // tentacles drop and wrap
const STING = GLIDE + LASH;
const LIFE = 1.55;
const TENTACLES = 8;
const SEGS = 16;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    const origin = ctx.caster.hand.clone();
    const first = ctx.targets[0];
    const aim = first ? first.chest.clone() : (ctx.aimedGround ?? ctx.areaCentre).clone().add(new THREE.Vector3(0, 0.9, 0));
    const faint = ctx.targets.length > 0 && ctx.targets.every((t) => t.outcome === "saved" || t.outcome === "missed");
    const hover = aim.clone().add(new THREE.Vector3(0, 1.5, 0));
    const run = hover.clone().sub(origin);
    const runDir = new THREE.Vector3(run.x, 0, run.z).normalize();

    const mats: THREE.Material[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const bell = new THREE.Group();
    const bellMat = new THREE.MeshBasicMaterial({ color: BLUE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const crestMat = new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    mats.push(bellMat, crestMat);
    const domeGeo = new THREE.SphereGeometry(0.28, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.62);
    domeGeo.scale(1.6, 0.8, 0.8); // an elongated dome
    const crestGeo = new THREE.PlaneGeometry(0.5, 0.2);
    geos.push(domeGeo, crestGeo);
    const dome = new THREE.Mesh(domeGeo, bellMat);
    const crest = new THREE.Mesh(crestGeo, crestMat);
    crest.position.y = 0.22;
    crest.rotation.y = 0; // stands up along the bell's length
    bell.add(dome, crest);
    ctx.add(bell);

    const lineMats: THREE.LineBasicMaterial[] = [];
    const tents: { line: THREE.Line; pos: THREE.BufferAttribute; phase: number; ang: number; len: number }[] = [];
    for (let k = 0; k < TENTACLES; k++) {
      const geo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array((SEGS + 1) * 3), 3);
      geo.setAttribute("position", pos);
      const mat = new THREE.LineBasicMaterial({ color: k % 2 ? VIOLET : BLUE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      ctx.add(line);
      geos.push(geo);
      mats.push(mat);
      lineMats.push(mat);
      tents.push({ line, pos, phase: Math.random() * 6, ang: (k / TENTACLES) * Math.PI * 2, len: 1.6 + (k % 3) * 0.35 });
    }

    const root = new THREE.Vector3();
    const p = new THREE.Vector3();
    const wrap = new THREE.Vector3();
    const smooth = (x: number) => x * x * (3 - 2 * x);
    const place = (age: number) => {
      const g = Math.min(1, age / GLIDE);
      const e = g * g * 0.7 + g * g * g * 0.3; // slow, then quick
      root.lerpVectors(origin, hover, e);
      const bob = age < GLIDE ? Math.sin(age * 16) * 0.1 * (1 - g * 0.6) : Math.sin(age * 7) * 0.04;
      root.y += bob;
      bell.position.copy(root);
      bell.rotation.y = Math.atan2(runDir.x, runDir.z) + Math.PI / 2;
      bell.rotation.z = Math.sin(age * 9) * 0.08;
      const swell = age < 0.12 ? age / 0.12 : 1;
      bell.scale.setScalar(swell * (1 + Math.sin(age * 12) * 0.04));
      const fade = age < STING + 0.2 ? 1 : Math.max(0, 1 - (age - STING - 0.2) / (LIFE - STING - 0.2));
      bellMat.opacity = 0.42 * fade * swell;
      crestMat.opacity = 0.55 * fade * swell;
      const lash = Math.min(1, Math.max(0, (age - GLIDE) / LASH));
      const lashE = smooth(lash);
      const trailing = (age < GLIDE ? 1 - g : 0) * 0.9 + 0.15;
      for (const t of tents) {
        const base = root;
        for (let i = 0; i <= SEGS; i++) {
          const s = i / SEGS;
          const wave = Math.sin(s * 9 - age * 14 + t.phase) * 0.12 * s * (age < GLIDE ? 1.3 : 0.8 + (faint ? 0.6 : 0));
          p.set(
            base.x + Math.cos(t.ang) * 0.12 * (1 - s) - runDir.x * trailing * s * 1.1 + Math.cos(t.ang + 1.6) * wave,
            base.y - 0.1 - s * t.len * (age < GLIDE ? 0.75 : 1),
            base.z + Math.sin(t.ang) * 0.12 * (1 - s) - runDir.z * trailing * s * 1.1 + Math.sin(t.ang + 1.6) * wave,
          );
          // Lashing: the lower part spirals round the target's body (a lighter flick on a save).
          const turn = t.ang + s * Math.PI * 2.4 + age * 3;
          const r = faint ? 0.75 : 0.4;
          wrap.set(aim.x + Math.cos(turn) * r, aim.y + 0.55 - s * 1.1, aim.z + Math.sin(turn) * r);
          p.lerp(wrap, lashE * smooth(Math.min(1, s * 1.3)) * (faint ? 0.6 : 1));
          t.pos.setXYZ(i, p.x, p.y, p.z);
        }
        t.pos.needsUpdate = true;
      }
      for (const m of lineMats) m.opacity = 0.85 * fade * swell;
    };

    ctx.sound("drift", origin);
    ctx.particles.emit({ shape: { kind: "point", at: origin }, texture: "bubble", rate: 40, duration: GLIDE * 0.7, direction: new THREE.Vector3(0, 1, 0), spread: Math.PI, speed: [0.3, 1], rise: 0.8, lifetime: [0.3, 0.6], size: [0.14, 0.04], color: [PALE, BLUE] });

    let stung = false;
    let sparkAcc = 0;
    let dissolved = false;
    const sp = new THREE.Vector3();
    ctx.every((dt, age) => {
      place(age);
      // Little crackling sparks run along the tentacles as they lash.
      if (age >= GLIDE + LASH * 0.4 && age < STING + 0.4) {
        sparkAcc += dt * (faint ? 25 : 110);
        const n = Math.floor(sparkAcc);
        sparkAcc -= n;
        for (let i = 0; i < n; i++) {
          const t = tents[Math.floor(Math.random() * tents.length)];
          const j = 4 + Math.floor(Math.random() * (SEGS - 4));
          sp.set(t.pos.getX(j), t.pos.getY(j), t.pos.getZ(j));
          ctx.particles.emit({ shape: { kind: "point", at: sp.clone() }, texture: "sparkle", burst: 1, direction: new THREE.Vector3(0, 1, 0), spread: Math.PI, speed: [0.3, 1.2], lifetime: [0.1, 0.25], size: [0.2, 0.04], color: [PALE, VIOLET], opacity: faint ? [0.5, 0] : [1, 0] });
        }
      }
      if (!stung && age >= STING) {
        stung = true;
        ctx.sound("zap", aim);
        ctx.after(0.18, () => ctx.sound("fizz", aim));
        ctx.strikeAll();
        ctx.fx.flash(aim.clone(), VIOLET, faint ? 0.6 : 1.5);
        ctx.fx.ring(ctx.areaCentre.clone().setY(ctx.areaCentre.y + 0.1), faint ? 0.5 : 0.9, VIOLET, 0.35);
        for (const t of ctx.targets) {
          ctx.particles.emit({ shape: { kind: "spots", anchors: t.anchors }, texture: "sparkle", burst: faint ? 3 : 14, direction: new THREE.Vector3(0, 1, 0), spread: Math.PI, speed: [0.5, 2.5], lifetime: [0.2, 0.5], size: [0.26, 0.05], color: [PALE, VIOLET, BLUE] });
          if (!faint) ctx.particles.emit({ shape: { kind: "point", at: t.chest.clone() }, texture: "glow", burst: 3, speed: [0, 0.3], lifetime: [0.3, 0.45], size: [0.5, 1.6], color: [PALE, VIOLET], opacity: [0.9, 0] });
        }
      }
      if (!dissolved && age >= STING + 0.25) {
        dissolved = true;
        // The float dissolves into drifting motes.
        ctx.particles.emit({ shape: { kind: "sphere", at: root.clone(), radius: 0.35 }, texture: "glow", burst: 26, direction: new THREE.Vector3(0, 1, 0), spread: Math.PI, speed: [0.1, 0.6], rise: 0.6, turbulence: 0.8, lifetime: [0.6, 1.1], size: [0.14, 0.02], color: [BLUE, VIOLET, PALE] });
      }
      return age < LIFE;
    });

    return () => {
      ctx.remove(bell);
      for (const t of tents) ctx.remove(t.line);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    };
  },
});

export const sounds = defineSounds({
  // A soft wet bubbly drift as it floats out.
  attack: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 400, freqTo: 1100, q: 1.2, attack: 0.25, decay: 0.3, gain: 0.18 });
      for (let i = 0; i < 6; i++) k.tone(0.05 + i * 0.08, { type: "sine", freq: 300 + k.rnd() * 500, freqTo: 700 + k.rnd() * 500, decay: 0.07, gain: 0.07 });
    },
    play: { gainDb: -6 },
  },
  // The sting: a sharp electric crackle.
  impact: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 3000, decay: 0.08, gain: 0.5 });
      for (let i = 0; i < 7; i++) k.noise(i * 0.035 + k.rnd() * 0.02, { filter: "bandpass", freq: 3000 + k.rnd() * 4000, q: 3, decay: 0.03, gain: 0.25 });
      k.tone(0, { type: "sawtooth", freq: 1400, freqTo: 300, decay: 0.15, gain: 0.12 });
    },
    play: { reverb: 0.2 },
  },
  // The tentacles flick past and the sparks fizzle.
  miss: {
    length: 0.45,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2200, freqTo: 900, q: 1, decay: 0.18, gain: 0.18 });
      for (let i = 0; i < 3; i++) k.noise(0.04 + i * 0.05, { filter: "bandpass", freq: 3500, q: 3, decay: 0.03, gain: 0.07 });
    },
  },
  cues: {
    drift: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 500, freqTo: 1400, attack: 0.3, decay: 0.3, gain: 0.2 });
        for (let i = 0; i < 5; i++) k.tone(0.08 + i * 0.09, { type: "sine", freq: 350 + k.rnd() * 400, freqTo: 800 + k.rnd() * 300, decay: 0.06, gain: 0.06 });
      },
      play: { gainDb: -6 },
    },
    zap: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 4000, decay: 0.06, gain: 0.45 });
        k.tone(0, { type: "square", freq: 2400, freqTo: 400, decay: 0.12, gain: 0.1 });
        for (let i = 0; i < 6; i++) k.noise(0.03 + i * 0.03, { filter: "bandpass", freq: 3500 + k.rnd() * 3500, q: 4, decay: 0.025, gain: 0.2 });
      },
    },
    fizz: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 5500, freqTo: 3000, q: 1.5, attack: 0.05, decay: 0.4, gain: 0.12 });
        for (let i = 0; i < 8; i++) k.tone(i * 0.06 + k.rnd() * 0.03, { type: "sine", freq: 1800 + k.rnd() * 2200, decay: 0.04, gain: 0.04 });
      },
      play: { gainDb: -4 },
    },
  },
});
