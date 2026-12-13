// Gush (Druid, in Water Elemental Form): a pressurised jet of water from the elemental's fists. A thick corkscrewing
// stream (a tapered core and two helix ribbons, turning about the jet's axis, with white streaks running along it and
// spray shed off its sides) blasts out to the target and presses there a moment. On a hit it bursts against them in a
// fan of spray and foam thrown on in the push direction, with a foam ring at their feet; on a miss it sprays past
// and splashes the ground beyond.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#4fc3f7";
const FOAM = "#ffffff";
const PALE = "#c8efff";
const DEEP = "#1a6a95";

const SHOOT = 0.14; // the jet reaches out
const HOLD = 0.4; // and presses
const LIFE = 0.85;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 1.6,
  play(ctx) {
    const target = ctx.targets[0];
    const hit = !target || (target.outcome !== "missed" && target.outcome !== "saved");
    const from = ctx.caster.hand.clone();
    const aimed = (target?.chest ?? ctx.aimedGround ?? ctx.caster.ground).clone();
    const dir = aimed.clone().sub(from);
    const flat = dir.clone().setY(0);
    if (flat.lengthSq() < 1e-4) flat.set(1, 0, 0);
    flat.normalize();
    // A miss goes on past the target and splashes the ground beyond.
    const end = hit ? aimed : aimed.clone().add(flat.clone().multiplyScalar(1.2)).setY(Math.max(0.15, (target?.ground.y ?? 0) + 0.15));
    const axis = end.clone().sub(from);
    const len = Math.max(0.5, axis.length());
    const unit = axis.clone().normalize();
    const floor = (p: THREE.Vector3, y = 0.07) => new THREE.Vector3(p.x, (target?.ground.y ?? ctx.caster.ground.y) + y, p.z);
    const splashAt = hit ? floor(target?.ground ?? end) : floor(end);

    // The jet is built along +z, 1 long, and scaled to length: a tapered core and two helix ribbons that turn.
    const group = new THREE.Group();
    group.position.copy(from);
    group.lookAt(end);
    ctx.add(group);
    const geos: THREE.BufferGeometry[] = [];
    const mats: THREE.Material[] = [];
    const mk = (geo: THREE.BufferGeometry, color: string, opacity: number) => {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
      geos.push(geo);
      mats.push(mat);
      return { mesh: new THREE.Mesh(geo, mat), mat };
    };
    const body = new THREE.Group();
    group.add(body);
    const coreGeo = new THREE.CylinderGeometry(0.2, 0.09, 1, 12, 1, true);
    coreGeo.rotateX(Math.PI / 2);
    coreGeo.translate(0, 0, 0.5);
    const core = mk(coreGeo, SEA, 0.5);
    body.add(core.mesh);
    const hot = mk(coreGeo.clone(), FOAM, 0.35);
    hot.mesh.scale.set(0.45, 0.45, 1);
    body.add(hot.mesh);
    const helices: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial }[] = [];
    for (let h = 0; h < 2; h++) {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 28; i++) {
        const t = i / 28;
        const a = t * Math.PI * 7 + h * Math.PI;
        const r = 0.17 * (1 - 0.5 * t);
        pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, t));
      }
      const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.028, 5, false);
      const m = mk(geo, h ? PALE : FOAM, 0.75);
      body.add(m.mesh);
      helices.push(m);
    }
    body.scale.set(1, 1, 0.001);

    ctx.sound("jet", from);
    // Spray shed off the sides of the jet, and droplets falling under it.
    const line = { kind: "line" as const, from, to: end };
    ctx.after(0.04, () => {
      ctx.particles.emit({ shape: line, texture: "streak", rate: 220, duration: SHOOT + HOLD, direction: unit.clone(), speed: [8, 14], spread: 0.08, lifetime: [0.08, 0.16], size: [0.8, 0.12], color: [FOAM, SEA], opacity: [0.9, 0] });
      ctx.particles.emit({ shape: line, texture: "droplet", rate: 130, duration: SHOOT + HOLD, direction: unit.clone(), spread: 1.4, speed: [0.6, 2.4], gravity: 9, lifetime: [0.3, 0.6], size: [0.16, 0.05], color: [PALE, SEA], opacity: [1, 0.7, 0] });
      ctx.particles.emit({ shape: { kind: "point", at: from }, texture: "glow", burst: 5, speed: [0.5, 2], spread: Math.PI, lifetime: 0.2, size: [0.4, 0.05], color: [FOAM, SEA] });
    });

    const reach = () => ctx.after(SHOOT, () => {
      ctx.sound("splash", splashAt);
      ctx.strikeAll();
      const up = new THREE.Vector3(0, 1, 0);
      const spray = hit ? 1 : 0.7;
      // Spray and foam fanned out behind the target, the way the push goes.
      const push = flat.clone().multiplyScalar(1).setY(0.35).normalize();
      ctx.particles.emit({ shape: { kind: "sphere", at: end, radius: 0.15 }, texture: "droplet", burst: Math.round(42 * spray), direction: push, spread: 0.8, speed: [3, 8], gravity: 11, lifetime: [0.4, 0.8], size: [0.3, 0.07], color: [FOAM, SEA, DEEP] });
      ctx.particles.emit({ shape: { kind: "sphere", at: end, radius: 0.15 }, texture: "streak", burst: Math.round(22 * spray), direction: push, spread: 0.7, speed: [4, 9], gravity: 7, lifetime: [0.2, 0.45], size: [0.9, 0.1], color: [FOAM, PALE], opacity: [0.9, 0.5, 0] });
      ctx.particles.emit({ shape: { kind: "sphere", at: end, radius: 0.25 }, texture: "smoke", blend: "normal", burst: 7, direction: push, spread: 0.9, speed: [0.8, 2.2], rise: 0.4, lifetime: [0.5, 0.9], size: [0.4, 1.3], color: ["#eaf8ff", PALE], opacity: [0, 0.45, 0] });
      // Foam ring at their feet, and a splash on the ground.
      ctx.particles.emit({ shape: { kind: "disc", at: splashAt, radius: 0.2 }, texture: "ring", flat: true, burst: 4, speed: 0, outward: [1.5, 3.5], drag: 0.5, lifetime: [0.4, 0.7], size: [0.4, 1.8 * spray], color: [FOAM, SEA], opacity: [0.9, 0.5, 0] });
      ctx.particles.emit({ shape: { kind: "ring", at: splashAt, radius: 0.3, width: 0.2 }, texture: "bubble", burst: Math.round(14 * spray), direction: up, spread: 0.7, speed: [2, 5], outward: [0.5, 2], gravity: 12, lifetime: [0.4, 0.7], size: [0.26, 0.14], color: [PALE, SEA], opacity: [1, 1, 0.3] });
      ctx.fx.ring(splashAt, 1.2 * spray, FOAM, 0.45);
      ctx.fx.flash(end, PALE, 1.6 * spray);
    });
    reach();

    // While it presses, spray keeps boiling off the end.
    ctx.after(SHOOT + 0.06, () => {
      ctx.particles.emit({ shape: { kind: "point", at: end }, texture: "droplet", rate: 90, duration: HOLD - 0.1, direction: flat.clone().setY(0.4).normalize(), spread: 0.9, speed: [2, 5], gravity: 10, lifetime: [0.3, 0.55], size: [0.2, 0.05], color: [FOAM, SEA] });
    });

    ctx.every((_dt, age) => {
      const out = Math.min(1, age / SHOOT);
      const fade = age < SHOOT + HOLD ? 1 : Math.max(0, 1 - (age - SHOOT - HOLD) / (LIFE - SHOOT - HOLD));
      const thin = age < SHOOT + HOLD ? 1 : 0.4 + 0.6 * fade; // thins as it lets go
      body.scale.set(thin, thin, Math.max(0.001, len * out));
      body.rotation.z = age * 22; // the corkscrew
      const pulse = 0.85 + 0.15 * Math.sin(age * 60);
      core.mat.opacity = 0.5 * fade * pulse;
      hot.mat.opacity = 0.35 * fade;
      for (const h of helices) h.mat.opacity = 0.75 * fade;
      return age < LIFE;
    });

    return () => {
      ctx.remove(group);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The jet leaves the fists: a hissing high-pressure roar, rising.
  attack: {
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1800, freqTo: 5200, q: 0.7, attack: 0.08, decay: 0.4, gain: 0.35 });
      k.noise(0, { filter: "lowpass", freq: 500, freqTo: 1400, attack: 0.1, decay: 0.35, gain: 0.25 });
      k.tone(0, { type: "sine", freq: 130, freqTo: 220, attack: 0.1, decay: 0.3, gain: 0.08 });
    },
    play: { gainDb: -6 },
  },
  // A forceful splash, then foam fizzing.
  impact: {
    length: 0.9,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 2600, freqTo: 400, decay: 0.3, gain: 0.5 });
      k.noise(0.01, { filter: "bandpass", freq: 3200 * k.wobble(0.1), q: 0.7, decay: 0.2, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 110, freqTo: 50, decay: 0.25, gain: 0.3 });
      for (let i = 0; i < 9; i++) k.noise(0.1 + i * 0.05 + k.rnd() * 0.03, { filter: "highpass", freq: 5000 + k.rnd() * 2500, decay: 0.05, gain: 0.07 * (1 - i / 12) });
    },
    play: { reverb: 0.25 },
  },
  // It sprays past and splashes the ground beyond.
  miss: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 2800, freqTo: 1200, q: 0.8, decay: 0.3, gain: 0.3 });
      for (let i = 0; i < 5; i++) k.noise(0.05 + i * 0.06 + k.rnd() * 0.03, { filter: "bandpass", freq: 2500 + k.rnd() * 2500, q: 2, decay: 0.06, gain: 0.08 });
    },
    play: { reverb: 0.25 },
  },
  cues: {
    // The sustained hiss of the jet as it presses.
    jet: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3000, freqTo: 6500, attack: 0.1, decay: 0.45, gain: 0.22 });
        k.noise(0, { filter: "bandpass", freq: 1200, freqTo: 3000, q: 1, attack: 0.1, decay: 0.4, gain: 0.2 });
      },
    },
    // The splash where it lands.
    splash: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 2000, freqTo: 500, decay: 0.25, gain: 0.3 });
      },
      play: { gainDb: -6 },
    },
  },
});
