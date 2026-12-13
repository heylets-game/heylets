// Might Aura (Paladin): the Paladin plants their feet and roars. A gold-red pulse bursts out and fills the whole 2-hex
// reach as a disc of rippling heat-haze light with a bright rim, embers and sparks shoot up off the Paladin and every
// ally inside it, and each flares red-gold for a moment. What stays afterwards is the Mighty condition's own look
// (render/conditions/mighty.ts) on every ally the aura reaches, so this move draws only the cast.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#ffb35c";
const RED = "#d9452b";
const PALE = "#ffe2b0";

export const move = defineMove({
  gesture: "burst",
  strikes: "manual",
  lasts: 1.9,
  play(ctx) {
    const at = ctx.caster.ground;
    const R = Math.max(3.4, ctx.areaRadius + 0.8);
    const PULSE = 0.4; // the roar gathers, then the pulse bursts

    ctx.sound("roar", at);
    // Gather: embers drawn in toward the planted feet, a low glow.
    ctx.particles.emit({ shape: { kind: "ring", at, radius: 1.3, width: 0.3 }, texture: "ember", burst: 0, rate: 60, duration: PULSE, outward: [-3, -2], lifetime: [0.25, 0.4], size: [0.16, 0.04], color: [GOLD, RED] });
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone(), radius: 0.7 }, texture: "glow", burst: 5, lifetime: [0.3, 0.45], size: [0.2, 0.9], color: [RED, GOLD], opacity: [0, 0.8, 0] });

    // The pulse: a filled disc of haze light with a bright rim, swelling to the whole reach.
    const discMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uFade: { value: 0 }, uA: { value: new THREE.Color(GOLD) }, uB: { value: new THREE.Color(RED) } },
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uT; uniform float uFade; uniform vec3 uA; uniform vec3 uB;
        void main(){ float r = length(vP);
          float ripple = 0.5 + 0.5 * sin(r * 22.0 - uT * 9.0 + sin(atan(vP.y, vP.x) * 6.0 + uT * 3.0) * 1.5);
          float rim = smoothstep(0.82, 0.97, r) * (1.0 - smoothstep(0.97, 1.0, r));
          vec3 c = mix(uB, uA, ripple * (1.0 - r * 0.5)) * (0.35 + 0.35 * (1.0 - r)) + uA * rim * 1.6;
          float a = (0.55 * (1.0 - r * 0.6) + rim) * uFade; gl_FragColor = vec4(c, a); }`,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 56), discMat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.copy(at).add(new THREE.Vector3(0, 0.06, 0));
    disc.scale.setScalar(0.01);
    disc.visible = false;
    ctx.add(disc);

    ctx.after(PULSE, () => {
      ctx.sound("whomp", at);
      ctx.sound("embers", at, { delay: 0.1 });
      disc.visible = true;
      ctx.strikeAll();
      ctx.fx.flash(at.clone().add(new THREE.Vector3(0, 0.5, 0)), PALE, 2.2);
      ctx.fx.ring(at, R, GOLD, 0.45);
      ctx.fx.ring(at, R * 0.7, RED, 0.5);
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.3] }, texture: "ember", burst: 4, rise: 2.2, speed: [0.4, 1.4], turbulence: 0.6, lifetime: [0.6, 1.2], size: [0.2, 0.04], color: [PALE, GOLD, RED] });
      ctx.particles.emit({ shape: { kind: "disc", at: at.clone(), radius: 0.4 }, texture: "streak", burst: 16, outward: [3, 6], speed: [0, 1], gravity: 2, lifetime: [0.3, 0.55], size: [0.2, 0.02], color: [PALE, RED] });
      // Every ally in reach sends up embers and sparks and flares.
      for (const t of ctx.targets) {
        ctx.fx.flash(t.chest, GOLD, 1.1);
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.35 }, texture: "ember", burst: 14, direction: new THREE.Vector3(0, 1, 0), spread: 0.5, speed: [1.5, 3.2], gravity: 1, lifetime: [0.5, 0.9], size: [0.17, 0.03], color: [PALE, GOLD, RED], follow: t.feet });
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.35 }, texture: "sparkle", burst: 6, rise: 1.5, lifetime: [0.4, 0.8], size: [0.14, 0.03], color: [PALE, GOLD], follow: t.feet });
      }
    });
    ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: R * 0.8, width: 0.4 }, texture: "ember", burst: 0, rate: 28, duration: 0.7, delay: PULSE, rise: 1.4, lifetime: [0.5, 0.9], size: [0.15, 0.03], color: [GOLD, RED] });

    ctx.every((_dt, age) => {
      const t = age - PULSE;
      if (t < 0) return true;
      const k = Math.min(1, t / 0.35);
      const out = Math.max(0, Math.min(1, (t - 0.7) / 0.6));
      const e = 1 - (1 - k) * (1 - k);
      disc.scale.setScalar(Math.max(0.01, R * e));
      discMat.uniforms.uT!.value = t;
      discMat.uniforms.uFade!.value = Math.min(1, k * 2) * (1 - out);
      return t < 1.4;
    });
    return () => {
      ctx.remove(disc);
      disc.geometry.dispose();
      discMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sawtooth", freq: 90 * k.wobble(0.04), freqTo: 150, attack: 0.3, decay: 0.2, gain: 0.14, cut: 600 });
      k.noise(0, { filter: "lowpass", freq: 300, freqTo: 1600, attack: 0.3, decay: 0.2, gain: 0.25 });
    },
  },
  heal: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 330 * k.wobble(0.03), freqTo: 440, attack: 0.02, decay: 0.4, gain: 0.1 });
      k.noise(0.02, { filter: "bandpass", freq: 3000, decay: 0.25, gain: 0.07 });
    },
  },
  cues: {
    // A deep war-shout swell: low brass and rising noise.
    roar: {
      length: 0.6,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 82 * k.wobble(0.03), freqTo: 123, attack: 0.3, decay: 0.28, gain: 0.16, cut: 700 });
        k.tone(0, { type: "square", freq: 124 * k.wobble(0.03), freqTo: 185, attack: 0.3, decay: 0.28, gain: 0.07, cut: 900 });
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 1800, q: 1.2, attack: 0.32, decay: 0.2, gain: 0.2 });
      },
    },
    // The heavy whomp as the pulse bursts out.
    whomp: {
      length: 0.8,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 130, freqTo: 38, attack: 0.005, decay: 0.55, gain: 0.5 });
        k.noise(0, { filter: "lowpass", freq: 1400, freqTo: 200, attack: 0.005, decay: 0.4, gain: 0.35 });
        k.tone(0.02, { type: "sawtooth", freq: 160, freqTo: 100, decay: 0.4, gain: 0.1, cut: 800 });
      },
    },
    // A crackle of embers.
    embers: {
      length: 0.9,
      render: (k) => {
        for (let i = 0; i < 14; i++) k.noise(0.04 * i + k.rnd() * 0.05, { filter: "highpass", freq: 3000 + k.rnd() * 3000, decay: 0.03 + k.rnd() * 0.04, gain: 0.08 + k.rnd() * 0.08 });
      },
    },
  },
});
