// Lash (Warlock, the summoned sea monster's attack): its tentacles lash up to two enemies together. From the monster a
// kelp-green ribbon of water flings out to each target along a curling arc (a spray of droplets trails along the lash),
// and they are struck together as it lands: a burst of droplets, a ripple ring on the ground and a spray of streaks.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const KELP = "#6f9a86";
const FOAM = "#e6fbf4";
const DEEP = "#2f5d4f";

const WIND = 0.12; // the tentacles draw back
const LANDS = 0.34; // the lash reaches them
const LIFE = 0.85;
const SEGS = 18;

export const move = defineMove({
  gesture: "blow",
  strikes: "manual",
  lasts: 1.4,
  play(ctx) {
    const from = ctx.caster.hand.clone();
    const up = new THREE.Vector3(0, 1, 0);
    const reaches = ctx.targets.length ? ctx.targets.map((t) => ({ to: t.chest.clone(), floor: t.ground.clone(), miss: t.outcome === "missed" || t.outcome === "saved" })) : ctx.aimedGround ? [{ to: ctx.aimedGround.clone().setY(ctx.aimedGround.y + 0.8), floor: ctx.aimedGround.clone(), miss: false }] : [];

    const mats: THREE.Material[] = [];
    const geos: THREE.BufferGeometry[] = [];
    const lashes = reaches.map((r, n) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array((SEGS + 1) * 2 * 3), 3));
      const idx: number[] = [];
      for (let i = 0; i < SEGS; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      geo.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ color: n % 2 ? DEEP : KELP, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      ctx.add(mesh);
      geos.push(geo);
      mats.push(mat);
      const dir = r.to.clone().sub(from).setY(0);
      const side = new THREE.Vector3(dir.z, 0, -dir.x).normalize().multiplyScalar(n % 2 ? -1 : 1);
      return { ...r, geo, mat, mesh, side, tip: from.clone() };
    });

    const place = (age: number) => {
      const reach = Math.min(1, Math.max(0, (age - WIND) / (LANDS - WIND)));
      const eased = 1 - (1 - reach) * (1 - reach);
      const fade = age < LANDS ? 1 : Math.max(0, 1 - (age - LANDS) / (LIFE - LANDS));
      for (const l of lashes) {
        const pos = l.geo.attributes.position as THREE.BufferAttribute;
        const p = new THREE.Vector3();
        for (let i = 0; i <= SEGS; i++) {
          const s = (i / SEGS) * eased;
          // Along the path from the monster to the target, bowed out to the side, arching up and curling at the tip.
          p.lerpVectors(from, l.to, s);
          const bow = Math.sin(s * Math.PI) * 0.9 * (1 - 0.6 * (age > LANDS ? 1 : 0));
          p.addScaledVector(l.side, bow + Math.sin(s * 14 - age * 30) * 0.08 * s);
          p.y += Math.sin(s * Math.PI) * 0.6 + Math.sin(Math.max(0, s - 0.7) * 10) * 0.2;
          const w = 0.14 * (1 - (i / SEGS) * 0.8) + 0.02;
          pos.setXYZ(i * 2, p.x, p.y + w, p.z);
          pos.setXYZ(i * 2 + 1, p.x, p.y - w, p.z);
          if (i === SEGS) l.tip.copy(p);
        }
        pos.needsUpdate = true;
        l.mat.opacity = 0.8 * fade * Math.min(1, age / 0.04);
      }
    };

    ctx.sound("crack", from);
    ctx.particles.emit({ shape: { kind: "point", at: from }, texture: "droplet", rate: 60, duration: WIND, direction: up.clone(), spread: Math.PI, speed: [0.6, 1.6], gravity: 4, lifetime: [0.2, 0.35], size: [0.16, 0.05], color: [FOAM, KELP] });

    let landed = false;
    ctx.every((dt, age) => {
      place(age);
      if (age >= WIND && age < LANDS) {
        for (const l of lashes) ctx.particles.emit({ shape: { kind: "point", at: l.tip.clone() }, texture: "droplet", burst: Math.ceil(dt * 90), direction: up.clone(), spread: 1.2, speed: [1, 3], outward: [0.3, 1.5], gravity: 10, lifetime: [0.25, 0.45], size: [0.2, 0.05], color: [FOAM, KELP] });
      }
      if (!landed && age >= LANDS) {
        landed = true;
        ctx.sound("slap", ctx.areaCentre);
        ctx.strikeAll();
        for (const l of lashes) {
          const at = l.miss ? l.floor.clone().setY(l.floor.y + 0.3) : l.to.clone();
          ctx.particles.emit({ shape: { kind: "point", at }, texture: "droplet", burst: l.miss ? 12 : 30, direction: up.clone(), spread: Math.PI * 0.6, speed: [2.5, 6], gravity: 11, lifetime: [0.3, 0.6], size: [0.28, 0.06], color: [FOAM, KELP, DEEP] });
          ctx.particles.emit({ shape: { kind: "point", at }, texture: "streak", burst: l.miss ? 4 : 10, direction: up.clone(), spread: Math.PI, speed: [3, 6], lifetime: [0.12, 0.25], size: [0.8, 0.1], color: [FOAM, KELP], opacity: [0.9, 0] });
          // The ripple on the ground at the impact.
          ctx.fx.ring(l.floor.clone().setY(l.floor.y + 0.08), 1.1, KELP, 0.45);
          ctx.fx.ring(l.floor.clone().setY(l.floor.y + 0.08), 0.6, FOAM, 0.3);
          if (!l.miss) ctx.fx.flash(at, KELP, 1.1);
        }
      }
      return age < LIFE;
    });

    return () => {
      for (const l of lashes) ctx.remove(l.mesh);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The swing: a whip-crack through water.
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 500, freqTo: 2200, q: 0.9, attack: 0.1, decay: 0.15, gain: 0.3 });
      k.tone(0.04, { type: "sine", freq: 110, freqTo: 220, attack: 0.1, decay: 0.15, gain: 0.1 });
    },
    play: { gainDb: -5 },
  },
  // A heavy wet slap with a splash.
  impact: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 900 * k.wobble(0.1), freqTo: 250, decay: 0.22, gain: 0.55 });
      k.noise(0, { filter: "bandpass", freq: 2200, q: 0.7, decay: 0.18, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 150, freqTo: 55, decay: 0.2, gain: 0.3 });
      for (let i = 0; i < 5; i++) k.noise(0.1 + i * 0.05 + k.rnd() * 0.03, { filter: "bandpass", freq: 2500 + k.rnd() * 2500, q: 2, decay: 0.06, gain: 0.08 });
    },
    play: { reverb: 0.3 },
  },
  // A swish and a splash.
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1600, freqTo: 600, q: 1, decay: 0.2, gain: 0.25 });
      k.noise(0.12, { filter: "bandpass", freq: 2800, q: 1.5, decay: 0.12, gain: 0.12 });
    },
  },
  cues: {
    // The whip-crack as the tentacles fling out.
    crack: {
      length: 0.4,
      render: (k) => {
        k.noise(0.1, { filter: "highpass", freq: 3000, decay: 0.07, gain: 0.45 });
        k.noise(0.1, { filter: "bandpass", freq: 3800 * k.wobble(0.08), q: 1.5, decay: 0.12, gain: 0.3 });
      },
      play: { gainDb: -3 },
    },
    // The slap landing on everything at once.
    slap: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 1800, freqTo: 350, decay: 0.25, gain: 0.3 });
      },
      play: { reverb: 0.25 },
    },
  },
});
