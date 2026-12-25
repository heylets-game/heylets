// Lighthouse Beam (Paladin): a lantern-like lamp kindles before the Paladin (a white-gold core ringed by turning lens
// bands), a broad warm beam swings round onto the line and locks, and holds along the whole line at once: a wide
// additive shaft with a soft edge, dust glittering in it, every hex of the line lit gold underneath. At the lock
// everyone in the line is struck together and those that fail ignite in embers (Burning's lasting look is
// conditions/burning.ts). Then the beam narrows and fades in a heat shimmer.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";
import { PaintedTexture, penFor } from "../paintedTexture";

const GOLD = "#ffd27a";
const WHITE = "#fff6dc";
const AMBER = "#ff9a3a";
const KINDLE = 0.45; // the lamp kindles
const LOCK = 0.75; // the beam has swung onto the line: everyone is struck
const FADE = 1.55; // the beam begins to narrow
const END = 1.95;
const SWING = 1.1; // radians it swings in from

/** A soft-edged band: bright in the middle, clear at both edges across, fading in along its length. */
function beamTexture(): PaintedTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = penFor(c);
  // across the beam (y): a bright core inside a soft edge
  const v = g.createLinearGradient(0, 0, 0, 64);
  v.addColorStop(0, "rgba(255,255,255,0)");
  v.addColorStop(0.3, "rgba(255,255,255,0.45)");
  v.addColorStop(0.5, "rgba(255,255,255,1)");
  v.addColorStop(0.7, "rgba(255,255,255,0.45)");
  v.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = v;
  g.fillRect(0, 0, 64, 64);
  // along the beam (x): fades toward its far end, bright at the lamp
  g.globalCompositeOperation = "destination-in";
  const u = g.createLinearGradient(0, 0, 64, 0);
  u.addColorStop(0, "rgba(0,0,0,1)");
  u.addColorStop(0.75, "rgba(0,0,0,0.85)");
  u.addColorStop(1, "rgba(0,0,0,0.25)");
  g.fillStyle = u;
  g.fillRect(0, 0, 64, 64);
  const t = new PaintedTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: END + 0.3,
  play(ctx) {
    const hand = ctx.caster.hand.clone();
    const ground = ctx.caster.ground;
    const f = ctx.facing.clone().setY(0).normalize();
    if (f.lengthSq() < 0.5) f.set(1, 0, 0);
    // The lamp stands a little out in front of the Paladin; the beam runs from it to past the farthest hex.
    const lamp = hand.clone().addScaledVector(f, 0.5);
    let far = 2;
    for (const p of ctx.area) far = Math.max(far, p.clone().sub(ground).dot(f));
    const length = far + 0.6 - 0.5;
    const yaw = Math.atan2(-f.z, f.x);
    const lampDrop = lamp.y - ground.y;

    // ---- the lamp: a white-gold core and a ring of turning lens bands
    const lampGroup = new THREE.Group();
    lampGroup.position.copy(lamp);
    lampGroup.rotation.y = yaw;
    ctx.add(lampGroup);
    const addMat = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const coreMat = addMat(WHITE, 0);
    const bandMat = addMat(GOLD, 0);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), coreMat);
    const bandGeo = new THREE.TorusGeometry(0.32, 0.03, 6, 28);
    const bands: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const b = new THREE.Mesh(bandGeo, bandMat);
      b.rotation.x = Math.PI / 2;
      b.position.y = (i - 1.5) * 0.11;
      b.scale.setScalar(1 - Math.abs(i - 1.5) * 0.18);
      bands.push(b);
      lampGroup.add(b);
    }
    lampGroup.add(core);

    // ---- the beam: a fan of crossed soft planes (a shaft from every side) and a lit strip on the ground
    const tex = beamTexture();
    const shaftMat = new THREE.MeshBasicMaterial({ map: tex, color: GOLD, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const coreBeamMat = new THREE.MeshBasicMaterial({ map: tex, color: WHITE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const planeGeo = new THREE.PlaneGeometry(length, 1);
    planeGeo.translate(length / 2, 0, 0);
    const beam = new THREE.Group(); // pivots at the lamp
    beam.position.copy(lamp);
    ctx.add(beam);
    const shaft = new THREE.Group();
    beam.add(shaft);
    const inner = new THREE.Group();
    beam.add(inner);
    for (let i = 0; i < 3; i++) {
      const a = new THREE.Mesh(planeGeo, shaftMat);
      a.rotation.x = (i / 3) * Math.PI;
      shaft.add(a);
      const b = new THREE.Mesh(planeGeo, coreBeamMat);
      b.rotation.x = (i / 3) * Math.PI;
      inner.add(b);
    }
    const strip = new THREE.Mesh(planeGeo, shaftMat);
    strip.rotation.x = -Math.PI / 2;
    strip.position.y = -lampDrop + 0.04;
    beam.add(strip);
    beam.visible = false;

    // ---- timeline
    ctx.sound("hum", lamp);
    ctx.fx.flash(lamp.clone(), WHITE, 0.9);
    ctx.particles.emit({ shape: { kind: "sphere", at: lamp.clone(), radius: 0.7 }, texture: "glow", burst: 12, speed: [-1, -1.8], lifetime: [0.25, 0.45], size: [0.22, 0.04], color: [WHITE, GOLD] });
    ctx.particles.emit({ shape: { kind: "ring", at: lamp.clone(), radius: 0.4 }, texture: "sparkle", rate: 30, duration: KINDLE, swirl: { speed: 6, pull: 0 }, lifetime: [0.3, 0.5], size: [0.12, 0.02], color: [WHITE, GOLD] });
    ctx.after(KINDLE + 0.1, () => ctx.sound("horn", lamp));

    let locked = false;
    let motes: { stop(): void } | null = null;
    ctx.every((_dt, age) => {
      // lamp: swells in, bands spin, then settles smaller once the beam is out
      const lampIn = Math.min(1, age / KINDLE);
      const lampOut = age > FADE ? Math.max(0, 1 - (age - FADE) / (END - FADE)) : 1;
      coreMat.opacity = lampIn * lampOut * (0.9 + 0.1 * Math.sin(age * 40));
      bandMat.opacity = lampIn * lampOut * 0.8;
      core.scale.setScalar(0.4 + lampIn * 0.9 + (age > KINDLE ? 0.2 : 0));
      bands.forEach((b, i) => (b.rotation.z = age * (7 + i * 1.5) * (i % 2 ? 1 : -1)));
      lampGroup.scale.setScalar(lampIn * (age > FADE ? lampOut : 1));

      // beam: swings round and locks, holds, narrows
      if (age >= KINDLE - 0.1) {
        beam.visible = true;
        const s = Math.min(1, (age - (KINDLE - 0.1)) / (LOCK - (KINDLE - 0.1)));
        const e = 1 - (1 - s) * (1 - s) * (1 - s);
        const swing = (1 - e) * SWING;
        beam.rotation.y = yaw + swing;
        const fade = age > FADE ? Math.max(0, 1 - (age - FADE) / (END - FADE)) : 1;
        const width = (0.35 + 0.65 * e) * 1.5 * (age > FADE ? 0.2 + 0.8 * fade : 1) * (1 + 0.04 * Math.sin(age * 30));
        shaft.scale.set(1, width, width);
        inner.scale.set(1, width * 0.35, width * 0.35);
        strip.scale.set(1, 1, width * 1.1);
        shaftMat.opacity = (0.15 + 0.4 * e) * fade;
        coreBeamMat.opacity = (0.1 + 0.55 * e) * fade;
      }
      if (!locked && age >= LOCK) {
        locked = true;
        ctx.sound("ignite", lamp.clone().addScaledVector(f, length * 0.5));
        ctx.strikeAll();
        ctx.fx.flash(lamp.clone().addScaledVector(f, length * 0.5), WHITE, 1.2);
        ctx.fx.ring(ground, 1.4, GOLD, 0.45);
        // Dust glittering inside the shaft, and the ground lit gold under every hex, for the whole hold.
        const hold = FADE - LOCK + 0.2;
        const from = lamp.clone();
        const to = lamp.clone().addScaledVector(f, length);
        motes = ctx.particles.emit({ shape: { kind: "line", from, to }, texture: "speck", rate: 70, duration: hold, spread: Math.PI, speed: [0.05, 0.3], turbulence: 0.8, rise: 0.15, lifetime: [0.6, 1.1], size: [0.07, 0.03], color: [WHITE, GOLD] });
        ctx.particles.emit({ shape: { kind: "line", from, to }, texture: "sparkle", rate: 20, duration: hold, speed: [0, 0.2], lifetime: [0.3, 0.6], size: [0.14, 0.02], color: [WHITE, GOLD] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, size: 0.9, height: [0.04, 0.06] }, texture: "glow", flat: true, rate: 3, duration: hold, lifetime: [0.5, 0.8], size: [0.9, 1.1, 0.9], color: [GOLD, AMBER], opacity: [0, 0.5, 0] });
        // Embers off every enemy that failed, and heat rising along the line.
        for (const t of ctx.targets) {
          if (t.outcome === "saved" || t.outcome === "missed" || t.outcome === "healed") continue;
          ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.35 }, texture: "ember", burst: 18, speed: [0.5, 1.6], rise: 2.2, gravity: -0.5, drag: 0.8, lifetime: [0.5, 1], size: [0.2, 0.04], color: [WHITE, "#ffb347", AMBER], follow: t.feet });
        }
      }
      if (age > LOCK + 0.1 && age < FADE + 0.2) {
        // heat shimmer: faint smoke wisps lifting off the line
        if (Math.random() < 0.25 && age > FADE - 0.2) ctx.particles.emit({ shape: { kind: "line", from: lamp.clone(), to: lamp.clone().addScaledVector(f, length) }, texture: "smoke", burst: 3, speed: [0.1, 0.4], rise: 0.8, lifetime: [0.5, 0.9], size: [0.2, 0.5], color: ["#fff0c8", "#ffd27a"], opacity: [0, 0.12, 0], blend: "add" });
      }
      return age < END;
    });
    return () => {
      motes?.stop();
      tex.dispose();
      shaftMat.dispose();
      coreBeamMat.dispose();
      planeGeo.dispose();
      coreMat.dispose();
      bandMat.dispose();
      bandGeo.dispose();
      core.geometry.dispose();
    };
  },
});

export const sounds = defineSounds({
  impact: {
    // A searing hiss and crackle as it burns.
    length: 0.6,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 3500 * k.wobble(0.1), decay: 0.5, gain: 0.28 });
      for (let i = 0; i < 5; i++) k.noise(0.04 + i * 0.07 * k.rnd(), { filter: "bandpass", freq: 2500 + k.rnd() * 3500, q: 3, decay: 0.03, gain: 0.3 });
    },
    play: { reverb: 0.2 },
  },
  miss: {
    length: 0.5,
    render: (k) => k.noise(0, { filter: "bandpass", freq: 1400, freqTo: 600, attack: 0.05, decay: 0.35, gain: 0.18 }),
  },
  cues: {
    // A low resonant hum building like a great lamp turning up.
    hum: {
      length: 1.3,
      render: (k) => {
        const f = 92 * k.wobble(0.01);
        k.tone(0, { type: "sine", freq: f * 0.9, freqTo: f * 1.15, attack: 0.5, decay: 0.7, gain: 0.26 });
        k.tone(0, { type: "triangle", freq: f * 2.01, freqTo: f * 2.4, attack: 0.5, decay: 0.6, gain: 0.1 });
        k.tone(0.1, { type: "sine", freq: f * 4, freqTo: f * 6, attack: 0.35, decay: 0.5, gain: 0.05 });
        k.noise(0, { filter: "bandpass", freq: 300, freqTo: 900, q: 2, attack: 0.5, decay: 0.5, gain: 0.07 });
      },
      play: { reverb: 0.5 },
    },
    // A deep foghorn swell as the beam locks.
    horn: {
      length: 1.6,
      render: (k) => {
        const f = 110 * k.wobble(0.01);
        k.tone(0, { type: "sawtooth", freq: f, freqTo: f * 0.97, attack: 0.3, decay: 1.0, gain: 0.16 });
        k.tone(0, { type: "sine", freq: f / 2, attack: 0.3, decay: 1.1, gain: 0.3 });
        k.tone(0, { type: "square", freq: f * 1.5, attack: 0.35, decay: 0.8, gain: 0.04 });
        k.noise(0, { filter: "lowpass", freq: 500, attack: 0.3, decay: 0.9, gain: 0.1 });
      },
      play: { reverb: 0.6, gainDb: -1 },
    },
    // The searing hiss and crackle of ignition.
    ignite: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3000, freqTo: 6500, attack: 0.03, decay: 0.7, gain: 0.22 });
        k.noise(0, { filter: "bandpass", freq: 900, freqTo: 300, q: 1, decay: 0.5, gain: 0.2 });
        for (let i = 0; i < 8; i++) k.noise(0.05 + i * 0.09 * (0.6 + k.rnd() * 0.8), { filter: "bandpass", freq: 2000 + k.rnd() * 4000, q: 4, decay: 0.025, gain: 0.28 });
      },
      play: { reverb: 0.3 },
    },
  },
});
