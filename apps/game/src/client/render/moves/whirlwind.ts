// Whirlwind (Mage): dry air, not water. A tall funnel of pale, translucent wind bands spins up over the whole 7-hex
// area, narrow where it touches the ground and widening as it climbs until its top spans every hex, twisting fast, with
// rings of wind whipping round it (the same swirls as a Hurricane's lingering funnel). Dust, grass blades and leaves
// are sucked in from the rim and spiral up it while a ring of dust sweeps along the ground. Everyone in it is struck
// together as it peaks (the view then throws up those that fail), a little debris is spat out where each lands, then
// it unwinds and scatters into drifting dust.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { WindRings } from "../fx/windRings";
import { defineMove } from "./types";

const WIND = "#d9f2e6";
const DUST = "#c9a96e";
const DARK_DUST = "#8a7348";
const UP = new THREE.Vector3(0, 1, 0);

const SPIN_UP = 0.65; // seconds until it is at full strength and strikes
const HOLD = 0.35; // full strength
const UNWIND = 0.6;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.2,
  play(ctx) {
    const at = ctx.areaCentre.clone();
    const R = Math.max(2.2, ctx.areaRadius + 0.7); // the top and the dust ring cover every hex
    const H = 4.6;
    const TOTAL = SPIN_UP + HOLD + UNWIND;

    ctx.sound("gather", at);

    // The funnel: an open cone of twisting bands, narrow at the foot, wide at the top, like a tornado.
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uFade: { value: 0 }, uC: { value: new THREE.Color(WIND) } },
      vertexShader: "varying vec3 vP; varying vec2 vUv; void main(){ vP = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec3 vP; varying vec2 vUv; uniform float uT; uniform float uFade; uniform vec3 uC;
        void main(){
          float h = vUv.y; // 0 foot, 1 top
          float ang = atan(vP.z, vP.x);
          float twist = ang * 3.0 + h * 9.0 - uT * 14.0;
          float bands = 0.5 + 0.5 * sin(twist);
          float fine = 0.5 + 0.5 * sin(ang * 8.0 - h * 22.0 - uT * 26.0);
          float body = mix(0.25, 1.0, bands) * mix(0.6, 1.0, fine);
          float edge = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.82, 1.0, h));
          float a = body * edge * (0.5 - 0.22 * h) * uFade;
          gl_FragColor = vec4(uC * (0.7 + 0.5 * bands), a); }`,
    });
    // radiusTop 1 (scaled to R), radiusBottom 0.22; the cylinder's uv.y is 0 at the foot and 1 at the top.
    const geo = new THREE.CylinderGeometry(1, 0.22, H, 56, 1, true);
    const funnel = new THREE.Mesh(geo, mat);
    funnel.position.copy(at).add(new THREE.Vector3(0, H / 2, 0));
    funnel.scale.set(0.01, 0.01, 0.01);
    funnel.visible = false;
    ctx.add(funnel);

    // A second, tighter inner funnel spinning the other way for depth.
    const mat2 = mat.clone();
    mat2.uniforms = { uT: { value: 0 }, uFade: { value: 0 }, uC: { value: new THREE.Color("#ffffff") } };
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.12, H * 0.9, 40, 1, true), mat2);
    inner.position.copy(at).add(new THREE.Vector3(0, H * 0.45, 0));
    inner.visible = false;
    ctx.add(inner);

    // Swirls: open rings of wind whipping round the funnel, faster low down (as in a Hurricane's lingering funnel).
    const swirls = new WindRings({ count: 8, foot: 0.3, top: 1.05, low: 0.25, high: H * 0.92, thickFoot: 0.015, thickTop: 0.025, color: WIND, opacity: 0, spinFoot: 8, spinTop: 4.5, wobble: 0.12 });
    swirls.group.position.copy(at);
    swirls.group.visible = false;
    ctx.add(swirls.group);

    // Spin up: dust, grass and leaves sucked in from the rim and spiralling up; a dust ring races along the ground.
    const ringAt = at.clone();
    ctx.particles.emit({ shape: { kind: "ring", at: ringAt, radius: R, width: 0.5 }, texture: "smoke", blend: "normal", burst: 0, rate: 70, duration: SPIN_UP + HOLD, lifetime: [0.5, 0.9], size: [0.3, 0.8], outward: [-3.5, -2], swirl: { speed: 5, pull: 1.2 }, rise: 2.4, color: [DUST, DARK_DUST], opacity: [0, 0.55, 0] });
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.2] }, texture: "leaf", blend: "normal", burst: 0, rate: 5, duration: SPIN_UP + HOLD, lifetime: [0.7, 1.1], size: [0.2, 0.14], swirl: { speed: 6, pull: 0.8, axis: UP, about: at }, rise: 3.2, turbulence: 0.5, spin: [-8, 8], color: ["#8aa84a", "#b6a05a"] });
    ctx.particles.emit({ shape: { kind: "disc", at: ringAt, radius: R }, texture: "speck", burst: 0, rate: 90, duration: SPIN_UP + HOLD, lifetime: [0.5, 0.9], size: [0.1, 0.04], swirl: { speed: 7, pull: 1.4, axis: UP, about: at }, rise: 3.4, color: [WIND, DUST] });
    ctx.particles.emit({ shape: { kind: "ring", at: ringAt, radius: R, width: 0.2 }, texture: "streak", burst: 0, rate: 40, duration: SPIN_UP + HOLD, lifetime: [0.3, 0.5], size: [0.28, 0.03], swirl: { speed: 9, pull: 0.5, axis: UP, about: at }, rise: 1.2, color: [WIND, "#ffffff"] });

    ctx.after(SPIN_UP, () => {
      ctx.sound("gust", at);
      ctx.strikeAll();
      ctx.fx.ring(at, R, WIND, 0.45);
      ctx.fx.flash(at.clone().add(new THREE.Vector3(0, 1.2, 0)), WIND, 1.4);
      // Dust bursts from every struck foot, and the ground heaves outward in a ring of dust.
      ctx.particles.emit({ shape: { kind: "ring", at: ringAt, radius: 0.6, width: 0.2 }, texture: "smoke", blend: "normal", burst: 22, outward: [3, 5], speed: [0, 0.6], lifetime: [0.5, 0.9], size: [0.4, 1.0], color: [DUST, DARK_DUST], opacity: [0.6, 0.3, 0] });
      for (const t of ctx.targets) {
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.2, radius: 0.35 }, texture: "speck", burst: 14, direction: UP, spread: 0.7, speed: [2, 4], gravity: 3, lifetime: [0.4, 0.8], size: [0.12, 0.03], color: [WIND, DUST] });
      }
      // Those that failed are thrown up; their landing places are not told, so a scatter of debris falls round the area.
      if (ctx.targets.some((t) => t.outcome !== "saved" && t.outcome !== "missed")) {
        ctx.after(0.7, () => {
          ctx.sound("scatter", at);
          ctx.particles.emit({ shape: { kind: "disc", at: ringAt, radius: R + 1.6, inner: 0.3 }, texture: "smoke", blend: "normal", burst: 14, speed: [0.3, 1], rise: 0.8, lifetime: [0.5, 0.9], size: [0.3, 0.8], color: [DUST, DARK_DUST], opacity: [0.5, 0.3, 0] });
          ctx.particles.emit({ shape: { kind: "disc", at: ringAt.clone().setY(ringAt.y + 0.1), radius: R + 1.6 }, texture: "chip", blend: "normal", burst: 10, direction: UP, spread: 0.6, speed: [1.5, 3], gravity: 8, lifetime: [0.4, 0.7], size: [0.1, 0.07], color: [DUST, DARK_DUST] });
        });
      }
    });
    // Unwinding: it scatters into drifting dust and a last few leaves.
    ctx.after(SPIN_UP + HOLD, () => {
      ctx.sound("unwind", at);
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 2.5] }, texture: "smoke", blend: "normal", burst: 2, speed: [0.3, 1], rise: 0.5, turbulence: 1, lifetime: [0.8, 1.4], size: [0.4, 1.1], color: [DUST, DARK_DUST], opacity: [0.4, 0.3, 0] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0.5, 3] }, texture: "leaf", blend: "normal", burst: 1, speed: [0.5, 1.5], gravity: 1.2, drag: 1, turbulence: 1.4, spin: [-4, 4], lifetime: [0.8, 1.3], size: [0.18, 0.12], color: ["#8aa84a", "#b6a05a"] });
    });

    ctx.every((_dt, age) => {
      const up = Math.min(1, age / SPIN_UP);
      const out = Math.max(0, Math.min(1, (age - SPIN_UP - HOLD) / UNWIND));
      const e = 1 - (1 - up) * (1 - up);
      funnel.visible = inner.visible = age > 0.04;
      // Grows tall and wide as it spins up; unwinding narrows it and lets it sag.
      const w = R * (0.25 + 0.75 * e) * (1 - 0.35 * out);
      funnel.scale.set(w, (0.3 + 0.7 * e) * (1 - 0.25 * out), w);
      funnel.position.y = at.y + (H * funnel.scale.y) / 2;
      funnel.rotation.y = age * 3;
      const w2 = R * 0.7 * (0.25 + 0.75 * e) * (1 - 0.35 * out);
      inner.scale.set(w2, (0.3 + 0.7 * e) * (1 - 0.25 * out), w2);
      inner.position.y = at.y + (H * 0.9 * inner.scale.y) / 2;
      inner.rotation.y = -age * 4;
      // The swirls ride the funnel: as wide as it at each height (foot and top in units of R), as tall, as faded.
      swirls.group.visible = funnel.visible;
      swirls.group.scale.set(w, funnel.scale.y, w);
      swirls.tick(age);
      const fade = Math.min(1, up * 1.6) * (1 - out);
      mat.uniforms.uT!.value = age;
      mat.uniforms.uFade!.value = fade;
      mat2.uniforms.uT!.value = age * 1.3 + 2;
      mat2.uniforms.uFade!.value = fade * 0.8;
      swirls.material.opacity = 0.5 * fade;
      return age < TOTAL;
    });
    return () => {
      ctx.remove(funnel);
      ctx.remove(inner);
      ctx.remove(swirls.group);
      swirls.dispose();
      geo.dispose();
      inner.geometry.dispose();
      mat.dispose();
      mat2.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.4,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 500 * k.wobble(0.04), freqTo: 900, attack: 0.1, decay: 0.25, gain: 0.07 });
      k.noise(0, { filter: "bandpass", freq: 900, freqTo: 2200, q: 1.5, attack: 0.15, decay: 0.2, gain: 0.15 });
    },
  },
  impact: {
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1500 * k.wobble(0.15), freqTo: 500, decay: 0.3, gain: 0.35 });
      k.tone(0, { type: "sine", freq: 120, freqTo: 60, decay: 0.25, gain: 0.25 });
    },
  },
  miss: {
    length: 0.4,
    render: (k) => k.noise(0, { filter: "bandpass", freq: 1800 * k.wobble(0.15), freqTo: 700, q: 2, decay: 0.3, gain: 0.2 }),
  },
  cues: {
    // A rising howling roar of wind spinning up.
    gather: {
      length: 0.8,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 300, freqTo: 1400, q: 2.5, attack: 0.55, decay: 0.2, gain: 0.3 });
        k.noise(0, { filter: "bandpass", freq: 700 * k.wobble(0.1), freqTo: 2600, q: 4, attack: 0.55, decay: 0.2, gain: 0.14 });
        k.tone(0, { type: "sawtooth", freq: 110, freqTo: 330, attack: 0.55, decay: 0.2, gain: 0.05, cut: 700 });
      },
    },
    // A whooshing gust as it peaks.
    gust: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 500, freqTo: 3200, attack: 0.08, decay: 0.45, gain: 0.5 });
        k.noise(0, { filter: "bandpass", freq: 1200, freqTo: 400, q: 1.5, attack: 0.05, decay: 0.5, gain: 0.25 });
        k.tone(0, { type: "sine", freq: 150, freqTo: 55, attack: 0.01, decay: 0.45, gain: 0.3 });
      },
    },
    // Patter of dust and grit coming down.
    scatter: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 10; i++) k.noise(0.04 * i + k.rnd() * 0.05, { filter: "bandpass", freq: 1500 + k.rnd() * 2500, q: 1, decay: 0.04 + k.rnd() * 0.05, gain: 0.07 + k.rnd() * 0.06 });
        k.noise(0, { filter: "lowpass", freq: 600, decay: 0.3, gain: 0.15 });
      },
    },
    // A fading whistle as it unwinds.
    unwind: {
      length: 0.9,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 1100 * k.wobble(0.03), freqTo: 450, attack: 0.05, decay: 0.8, gain: 0.07 });
        k.noise(0, { filter: "bandpass", freq: 1600, freqTo: 600, q: 5, attack: 0.05, decay: 0.8, gain: 0.16 });
      },
    },
  },
});
