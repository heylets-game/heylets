// Whirlpool (Druid, in Water Elemental Form): a bright whirlpool churned up round the elemental. The rig spins
// (gesture "burst"); the water over the whole area spins up into a sunken spiral of dark-to-light blue with white foam
// arms racing round and a hollow at the middle round the elemental, spray flung off the rim and foam and debris
// swirling in. At the peak every enemy is struck together, each spun with a twist of spray round their feet; then it
// slows, flattens and fades into ripples. Bright, fast and centred on the caster, so it reads apart from Pull of the
// Deep (dark, dragging down at a distance) and Low Tide (water rushing in, no spin). About 2 seconds.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const SEA = "#2f9fd8";
const DEEP = "#14628f";
const PALE = "#a9e2ff";
const FOAM = "#ffffff";
const SPIN_UP = 0.5; // the water gathers and speeds up
const PEAK = 0.5; // everyone is struck
const FAST_END = 1.2; // after this it slows and flattens
const LIFE = 2;

/** Paints the whirlpool's surface: `foam` gives white spiral arms, else banded dark-to-light blue water. Hollow at the middle, soft at the rim. */
function paint(foam: boolean): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  if (!g) return tex;
  const img = g.createImageData(size, size);
  const half = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      const i = (y * size + x) * 4;
      if (r > 1) continue;
      // A logarithmic spiral: the phase runs round with the angle and out with the radius.
      const phase = a * 3 + r * 9;
      const wave = 0.5 + 0.5 * Math.sin(phase);
      const hollow = Math.min(1, Math.max(0, (r - 0.1) / 0.14)); // the eye
      const rim = Math.min(1, (1 - r) / 0.18);
      let col: [number, number, number];
      let alpha: number;
      if (foam) {
        const arm = Math.pow(wave, 5);
        col = [255, 255, 255];
        alpha = arm * hollow * rim * (0.35 + 0.65 * r) * 0.95;
      } else {
        // Dark in the sunken middle, lighter toward the rim, banded by the spiral.
        const k = Math.min(1, r * 0.8 + wave * 0.3);
        col = [20 + 110 * k, 98 + 110 * k, 143 + 100 * k];
        alpha = hollow * rim * 0.8;
      }
      img.data[i] = col[0];
      img.data[i + 1] = col[1];
      img.data[i + 2] = col[2];
      img.data[i + 3] = Math.round(alpha * 255);
    }
  }
  g.putImageData(img, 0, 0);
  tex.needsUpdate = true;
  return tex;
}

export const move = defineMove({
  gesture: "burst",
  strikes: "manual",
  lasts: 2.6,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    let R = 2;
    for (const p of ctx.area) R = Math.max(R, Math.hypot(p.x - from.x, p.z - from.z));
    R += 0.4;
    const at = (y: number) => from.clone().setY(from.y + y);
    const up = new THREE.Vector3(0, 1, 0);

    // The water: a dark sunken spiral and, above it, white foam arms turning faster the other way round.
    const water = new THREE.Group();
    water.position.copy(at(0.07));
    const geo = new THREE.CircleGeometry(R, 48);
    geo.rotateX(-Math.PI / 2);
    const baseTex = paint(false);
    const foamTex = paint(true);
    const baseMat = new THREE.MeshBasicMaterial({ map: baseTex, transparent: true, opacity: 0, depthWrite: false });
    const foamMat = new THREE.MeshBasicMaterial({ map: foamTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const base = new THREE.Mesh(geo, baseMat);
    const arms = new THREE.Mesh(geo, foamMat);
    arms.position.y = 0.02;
    water.add(base, arms);
    water.scale.setScalar(0.3);
    ctx.add(water);

    ctx.sound("rise");
    ctx.after(SPIN_UP - 0.05, () => ctx.sound("churn", from));
    ctx.after(SPIN_UP + PEAK - 0.4, () => ctx.sound("churn2", from));
    ctx.after(FAST_END + 0.25, () => ctx.sound("settle", from));

    // Spin and swell: speeds up, holds fast, then slows and flattens.
    let angle = 0;
    ctx.every((dt, age) => {
      const rise = Math.min(1, age / SPIN_UP);
      const ease = rise * rise * (3 - 2 * rise);
      const slow = age < FAST_END ? 1 : Math.max(0, 1 - (age - FAST_END) / (LIFE - FAST_END));
      const speed = (3 + 11 * ease) * (0.15 + 0.85 * slow * slow);
      angle += speed * dt;
      base.rotation.y = angle * 0.6;
      arms.rotation.y = -angle;
      const fade = age < FAST_END ? 1 : slow;
      baseMat.opacity = ease * fade;
      foamMat.opacity = ease * fade * 0.9;
      water.scale.set(0.3 + 0.7 * ease, 1, 0.3 + 0.7 * ease);
      if (age >= FAST_END) water.position.y = from.y + 0.07 - 0.04 * (1 - slow);
      return age < LIFE;
    });

    // The spin-up: foam and spray streaming round the whole disc, debris and bubbles winding inward.
    const winding = ctx.particles.emit({ shape: { kind: "disc", at: at(0.2), radius: R, inner: 0.4 }, texture: "streak", rate: 60, duration: FAST_END, lifetime: [0.35, 0.6], size: [0.5, 0.08], color: [FOAM, PALE, SEA], opacity: [0, 0.8, 0], swirl: { speed: 7, pull: 1.4 }, speed: 0 });
    const debris = ctx.particles.emit({ shape: { kind: "ring", at: at(0.15), radius: R * 0.95, width: 0.4 }, texture: "bubble", rate: 22, duration: FAST_END, lifetime: [0.5, 0.9], size: [0.16, 0.08], color: [PALE, SEA], opacity: [0.9, 0.7, 0], swirl: { speed: 6, pull: 1.8 }, speed: 0 });
    const chips = ctx.particles.emit({ shape: { kind: "ring", at: at(0.12), radius: R * 0.9, width: 0.5 }, texture: "chip", blend: "normal", rate: 10, duration: FAST_END, lifetime: [0.5, 0.9], size: [0.1, 0.05], color: ["#8a7a52", "#5f5a3a"], spin: [-6, 6], swirl: { speed: 6, pull: 1.6 }, speed: 0 });
    // Spray flung off the rim in a ring.
    const rim = ctx.particles.emit({ shape: { kind: "ring", at: at(0.1), radius: R, width: 0.25 }, texture: "droplet", rate: 70, duration: FAST_END, direction: up.clone(), spread: 0.5, speed: [1.5, 3.5], outward: [0.5, 1.8], gravity: 8, lifetime: [0.3, 0.6], size: [0.16, 0.06], color: [FOAM, SEA] });
    // A soft mist round the eye, round the elemental.
    ctx.particles.emit({ shape: { kind: "ring", at: at(0.3), radius: 0.7, width: 0.3 }, texture: "smoke", blend: "normal", rate: 16, duration: FAST_END, lifetime: [0.4, 0.7], size: [0.4, 0.9], color: [FOAM, PALE], opacity: [0, 0.4, 0], swirl: { speed: 9 }, speed: 0 });
    // A ring of water on the ground, spinning out ahead of the whirl.
    ctx.particles.emit({ shape: { kind: "point", at: at(0.06) }, texture: "ring", flat: true, burst: 1, speed: 0, lifetime: SPIN_UP + 0.2, size: [R * 0.7, R * 2.3], opacity: [0, 0.8, 0], color: [PALE, SEA] });

    // Everyone in the whirl is struck together at the peak, each spun with a twist of spray round their feet.
    ctx.after(PEAK, () => {
      ctx.strikeAll();
      ctx.sound("slosh", from);
      ctx.fx.flash(at(0.5), PALE, R * 0.8);
      ctx.fx.ring(from, R * 0.9, FOAM, 0.5);
      for (const t of ctx.targets) {
        const feet = t.ground.clone().setY(t.ground.y + 0.1);
        ctx.particles.emit({ shape: { kind: "ring", at: feet, radius: 0.5, width: 0.2 }, texture: "streak", burst: 20, speed: 0, lifetime: [0.35, 0.6], size: [0.5, 0.08], color: [FOAM, SEA], opacity: [0.9, 0.5, 0], swirl: { speed: 11, about: feet }, rise: 1.5 });
        ctx.particles.emit({ shape: { kind: "ring", at: feet, radius: 0.4, width: 0.2 }, texture: "droplet", burst: 22, direction: up.clone(), spread: 0.5, speed: [2, 4.5], outward: [0.4, 1.2], gravity: 9, lifetime: [0.3, 0.6], size: [0.15, 0.05], color: [FOAM, SEA], swirl: { speed: 8, about: feet } });
        ctx.fx.ring(t.ground, 1, SEA, 0.4);
        if (t.outcome !== "saved" && t.outcome !== "missed") ctx.after(0.12, () => ctx.sound("splash", t.ground));
      }
    });

    // It slows and flattens out into ripples.
    ctx.after(FAST_END, () => {
      winding.stop();
      debris.stop();
      chips.stop();
      rim.stop();
      for (let i = 0; i < 3; i++) {
        ctx.after(i * 0.2, () => {
          ctx.particles.emit({ shape: { kind: "point", at: at(0.07) }, texture: "ring", flat: true, burst: 1, speed: 0, lifetime: 0.8, size: [R * 0.5, R * 2.1], opacity: [0.8, 0.4, 0], color: [FOAM, SEA] });
        });
      }
      ctx.particles.emit({ shape: { kind: "disc", at: at(0.1), radius: R * 0.6 }, texture: "droplet", burst: 24, direction: up.clone(), spread: 0.5, speed: [1, 2.5], gravity: 7, lifetime: [0.4, 0.8], size: [0.14, 0.05], color: [FOAM, SEA] });
    });

    return () => {
      ctx.remove(water);
      geo.dispose();
      baseTex.dispose();
      foamTex.dispose();
      baseMat.dispose();
      foamMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  // The elemental spins: water begins to turn.
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 400, freqTo: 1400, q: 0.8, attack: 0.25, decay: 0.2, gain: 0.3 });
      k.tone(0, { type: "sine", freq: 120, freqTo: 220, attack: 0.25, decay: 0.2, gain: 0.1 });
    },
    play: { gainDb: -6 },
  },
  // Knocked down: a wet slap and spray.
  impact: {
    length: 0.7,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 2000, freqTo: 400, decay: 0.3, gain: 0.45 });
      k.noise(0.02, { filter: "bandpass", freq: 2800 * k.wobble(0.1), q: 0.8, decay: 0.2, gain: 0.25 });
      k.tone(0, { type: "sine", freq: 130, freqTo: 55, decay: 0.3, gain: 0.25 });
    },
    play: { reverb: 0.25 },
  },
  // They stay on their feet: a whoosh of water past.
  miss: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 900, freqTo: 1800, q: 0.7, attack: 0.05, decay: 0.3, gain: 0.25 });
    },
  },
  cues: {
    // A rising rushing swirl as the water spins up.
    rise: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 300, freqTo: 2400, q: 1.2, attack: 0.45, decay: 0.2, gain: 0.4 });
        k.noise(0, { filter: "lowpass", freq: 200, freqTo: 800, attack: 0.4, decay: 0.25, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 90, freqTo: 240, attack: 0.4, decay: 0.25, gain: 0.12 });
      },
    },
    // The churning roar at the peak, with a turning throb.
    churn: {
      length: 1,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 900, freqTo: 700, q: 0.6, attack: 0.1, decay: 0.8, gain: 0.4 });
        k.noise(0, { filter: "lowpass", freq: 400, freqTo: 250, attack: 0.1, decay: 0.85, gain: 0.35 });
        for (let i = 0; i < 6; i++) k.noise(i * 0.14, { filter: "bandpass", freq: 1500, q: 1.5, attack: 0.04, decay: 0.1, gain: 0.15 });
        k.tone(0, { type: "sawtooth", freq: 85, freqTo: 70, attack: 0.1, decay: 0.8, gain: 0.08, cut: 350 });
      },
      play: { reverb: 0.2 },
    },
    churn2: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1200, freqTo: 600, q: 0.8, attack: 0.05, decay: 0.55, gain: 0.3 });
      },
      play: { gainDb: -4 },
    },
    // Splashes as they are knocked down.
    splash: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2200, q: 0.7, decay: 0.15, gain: 0.3 });
        for (let i = 0; i < 5; i++) k.noise(0.05 + i * 0.05 + k.rnd() * 0.03, { filter: "bandpass", freq: 2000 + k.rnd() * 3000, q: 2.5, decay: 0.06, gain: 0.1 });
      },
      play: { cooldown: 0.05 },
    },
    // The hit as it peaks.
    slosh: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 1500, freqTo: 300, decay: 0.3, gain: 0.35 });
        k.tone(0, { type: "sine", freq: 100, freqTo: 50, decay: 0.3, gain: 0.25 });
      },
    },
    // It settles: a slow slosh and gentle ripples.
    settle: {
      length: 1.1,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 700, freqTo: 250, attack: 0.05, decay: 0.7, gain: 0.25 });
        for (const [at, f] of [[0.1, 520], [0.35, 440], [0.62, 380]] as const) k.tone(at, { type: "sine", freq: f * k.wobble(0.03), freqTo: f * 0.8, attack: 0.02, decay: 0.2, gain: 0.07 });
      },
    },
  },
});
