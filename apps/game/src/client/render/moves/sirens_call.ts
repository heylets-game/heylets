// Siren's Call (Warlock): a pool of shimmering water spreads on the aimed hex and a ghostly teal siren rises out of it
// (a few low-poly translucent shapes: hair, torso, raised arms, a fish tail curling into the pool). She sings: slow
// rings of teal light ripple out across the whole reach, teal notes drift outward on curling paths to every enemy in
// it at once, and the song washes over them all together (one strikeAll), each with a faint glimmer at the head.
// Then she sinks back and the pool drains away. About 2.4 s.
import * as THREE from "three";
import { defineSounds, type SynthKit } from "../../audio/moveSounds";
import { noteTexture } from "../fx/noteTexture";
import { defineMove } from "./types";

const TEAL = "#7fd6e8";
const PALE = "#e0fbff";

const RISE = 0.5;
const SING = 1.5;
const SINK = 0.4;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 3.2,
  play(ctx) {
    const at = (ctx.aimedGround ?? ctx.areaCentre).clone();
    const R = Math.max(3, ctx.areaRadius);
    const mid = at.clone().add(new THREE.Vector3(0, 0.9, 0));
    const toDispose: { dispose(): void }[] = [];

    // The pool: a glowing disc of water with ripple rings, spreading then draining.
    const poolMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uFade: { value: 0 }, uA: { value: new THREE.Color(TEAL) }, uB: { value: new THREE.Color(PALE) } },
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uT; uniform float uFade; uniform vec3 uA; uniform vec3 uB;
        void main(){ float r = length(vP);
          float edge = smoothstep(1.0, 0.8, r);
          float rip = pow(0.5 + 0.5 * sin(r * 22.0 - uT * 5.0), 4.0);
          vec3 c = mix(uA, uB, rip) * (0.35 + 0.6 * rip);
          gl_FragColor = vec4(c, edge * (0.3 + 0.4 * rip) * uFade); }`,
    });
    const pool = new THREE.Mesh(new THREE.CircleGeometry(1, 40), poolMat);
    pool.rotation.x = -Math.PI / 2;
    pool.position.copy(at).add(new THREE.Vector3(0, 0.05, 0));
    pool.scale.setScalar(0.01);
    ctx.add(pool);
    toDispose.push(pool.geometry, poolMat);

    // The siren: translucent additive shapes in a group that rises from the pool.
    const glowMat = new THREE.MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const hairMat = new THREE.MeshBasicMaterial({ color: "#4fb8d4", transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const coreMat = new THREE.MeshBasicMaterial({ color: PALE, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    toDispose.push(glowMat, hairMat, coreMat);
    const siren = new THREE.Group();
    const part = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
      toDispose.push(geo);
      const m = new THREE.Mesh(geo, mat);
      siren.add(m);
      return m;
    };
    // Torso: a tapering low-poly body, from the waist (0) up to the shoulders.
    part(new THREE.CylinderGeometry(0.2, 0.13, 0.7, 6), glowMat).position.y = 0.55;
    // Head and a crest of flowing hair.
    part(new THREE.SphereGeometry(0.12, 6, 5), coreMat).position.y = 1.05;
    const hair = part(new THREE.ConeGeometry(0.26, 0.9, 5, 1, true), hairMat);
    hair.position.set(0, 0.8, -0.1);
    hair.rotation.x = Math.PI + 0.15;
    // Arms raised in a V.
    for (const s of [-1, 1]) {
      const arm = part(new THREE.CylinderGeometry(0.035, 0.05, 0.65, 4), glowMat);
      arm.position.set(s * 0.3, 0.98, 0);
      arm.rotation.z = -s * 0.55;
    }
    // The tail: a curling tube of segments tapering down into the pool, ending in a fin.
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0.08, -0.15, 0.1), new THREE.Vector3(-0.12, -0.5, 0.25), new THREE.Vector3(0.1, -0.8, 0.2), new THREE.Vector3(0.28, -1.0, 0.05),
    ]);
    part(new THREE.TubeGeometry(curve, 10, 0.1, 5, false), glowMat);
    const fin = part(new THREE.ConeGeometry(0.22, 0.4, 3), hairMat);
    fin.position.set(0.36, -1.1, 0.0);
    fin.rotation.z = Math.PI / 2 + 0.4;
    siren.position.copy(at);
    siren.scale.setScalar(1.5);
    siren.visible = false;
    ctx.add(siren);

    ctx.sound("rise", at);
    ctx.fx.ring(at, 1.2, TEAL, 0.5);
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone().add(new THREE.Vector3(0, 0.08, 0)), radius: 0.9 }, texture: "droplet", burst: 14, speed: [0.8, 2], direction: new THREE.Vector3(0, 1, 0), spread: 0.5, gravity: 5, lifetime: [0.4, 0.8], size: [0.1, 0.04], color: [PALE, TEAL] });
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone().add(new THREE.Vector3(0, 0.1, 0)), radius: 1 }, texture: "sparkle", rate: 24, duration: RISE + SING, rise: 0.8, lifetime: [0.6, 1], size: [0.16, 0.03], color: [PALE, TEAL] });

    // She sings: rings out across the whole reach, notes to every enemy.
    ctx.after(RISE, () => {
      ctx.sound("song", at);
      ctx.fx.flash(mid, PALE, 1.2);
      for (let i = 0; i < 4; i++) ctx.after(i * 0.28, () => ctx.fx.ring(at, R * (1 + i * 0.05), i % 2 ? PALE : TEAL, 0.9));
      // Soft light filling the whole reach.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.4] }, texture: "glow", burst: 1, rise: 0.4, lifetime: [0.9, 1.4], size: [0.4, 0.8], color: [TEAL, PALE], opacity: [0, 0.4, 0] });
      // Notes drifting outward on curling paths across the whole reach.
      ctx.particles.emit({ shape: { kind: "disc", at: mid, radius: 0.3 }, texture: noteTexture("single"), burst: 0, rate: 22, duration: 1.1, outward: [1.8, 3.4], rise: 0.5, swirl: { speed: 1.4, pull: 0 }, turbulence: 0.9, lifetime: [0.9, 1.4], size: [0.32, 0.26, 0.08], color: [PALE, TEAL], spin: [-1, 1] });
      ctx.particles.emit({ shape: { kind: "disc", at: mid, radius: 0.3 }, texture: noteTexture("pair"), burst: 0, rate: 8, duration: 1.1, outward: [1.4, 3], rise: 0.7, swirl: { speed: -1.2, pull: 0 }, turbulence: 0.8, lifetime: [1, 1.5], size: [0.36, 0.3, 0.08], color: [TEAL, PALE] });
      // And a stream of notes along the way to each enemy, all at once.
      for (const t of ctx.targets) {
        ctx.particles.emit({ shape: { kind: "line", from: mid, to: t.chest }, texture: noteTexture("single"), burst: 0, rate: 16, duration: 0.7, turbulence: 1.2, rise: 0.3, lifetime: [0.5, 0.8], size: [0.26, 0.2, 0.05], color: [PALE, TEAL] });
      }
      // The song washes over them together.
      ctx.after(0.7, () => {
        ctx.strikeAll();
        ctx.sound("wash", at);
        for (const t of ctx.targets) {
          ctx.fx.flash(t.head() ?? t.chest, TEAL, 0.8);
          ctx.particles.emit({ shape: { kind: "around", at: () => t.head(), radius: 0.35 }, texture: "glow", burst: 4, rise: 0.4, lifetime: [0.5, 0.9], size: [0.3, 0.08], color: [PALE, TEAL], opacity: [0.7, 0] });
          ctx.particles.emit({ shape: { kind: "around", at: () => t.head(), radius: 0.4 }, texture: noteTexture("single"), burst: 3, rise: 0.9, swirl: { speed: 3, pull: 0 }, lifetime: [0.7, 1.1], size: [0.2, 0.05], color: [PALE, TEAL] });
        }
      });
    });

    // She sinks back, the pool drains.
    const SINK_AT = RISE + SING;
    ctx.after(SINK_AT, () => ctx.sound("sink", at));

    ctx.every((_dt, age) => {
      const spread = Math.min(1, age / 0.35);
      const drain = Math.max(0, Math.min(1, (age - SINK_AT - SINK * 0.3) / (SINK + 0.3)));
      pool.scale.setScalar(Math.max(0.01, (1.4 * (1 - (1 - spread) ** 2)) * (1 - drain * 0.7)));
      poolMat.uniforms.uT!.value = age;
      poolMat.uniforms.uFade!.value = spread * (1 - drain);
      // Rise and sink.
      const up = Math.min(1, Math.max(0, (age - 0.15) / RISE));
      const down = Math.min(1, Math.max(0, (age - SINK_AT) / SINK));
      const h = (up * up * (3 - 2 * up)) * (1 - down * down);
      siren.visible = h > 0.01;
      siren.position.y = at.y + 0.1 - (1 - h) * 1.8 + 1.3 * h;
      siren.scale.setScalar(Math.max(0.01, 1.5 * Math.min(1, h * 2)));
      siren.rotation.y = Math.sin(age * 1.5) * 0.3;
      const sway = Math.sin(age * 3) * 0.06;
      hair.rotation.z = sway * 2;
      fin.position.x = 0.36 + sway;
      const pulse = age > RISE && age < SINK_AT ? 0.45 + 0.15 * Math.sin(age * 9) : 0.35;
      glowMat.opacity = pulse * (0.4 + 0.6 * h);
      return age < SINK_AT + SINK + 0.9;
    });
    return () => {
      ctx.remove(pool);
      ctx.remove(siren);
      for (const d of toDispose) d.dispose();
    };
  },
});

// One sung note: a pure voice with a shimmer partner, gliding in from the note before.
const voice = (k: SynthKit, at: number, from: number, to: number, len: number, gain: number) => {
  k.tone(at, { type: "sine", freq: from, freqTo: to, attack: 0.18, decay: len, gain });
  k.tone(at, { type: "triangle", freq: from * 1.006, freqTo: to * 1.006, attack: 0.25, decay: len, gain: gain * 0.5 });
  k.tone(at, { type: "sine", freq: from * 2, freqTo: to * 2, attack: 0.3, decay: len * 0.8, gain: gain * 0.25 });
};
const shimmer = (k: SynthKit, at: number, n: number, gain: number) => {
  for (let i = 0; i < n; i++) k.tone(at + i * 0.07, { type: "sine", freq: 1800 * 2 ** ((i % 4) / 5) * k.wobble(0.02), decay: 0.22, gain });
};

export const sounds = defineSounds({
  attack: {
    length: 0.6,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 520, freqTo: 780, attack: 0.1, decay: 0.45, gain: 0.07 });
      shimmer(k, 0.05, 4, 0.025);
    },
  },
  impact: {
    length: 0.8,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 988, freqTo: 880, attack: 0.05, decay: 0.6, gain: 0.07 });
      k.tone(0, { type: "triangle", freq: 1480, decay: 0.5, gain: 0.03 });
    },
  },
  miss: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 700, freqTo: 520, attack: 0.03, decay: 0.35, gain: 0.04 });
    },
  },
  cues: {
    // Water shimmer as she rises.
    rise: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 900, freqTo: 3200, q: 2, attack: 0.3, decay: 0.5, gain: 0.07 });
        shimmer(k, 0.1, 6, 0.03);
      },
    },
    // The wordless melody: four notes sliding into each other, a long tail.
    song: {
      length: 2.4,
      render: (k) => {
        const d = k.wobble(0.01);
        voice(k, 0, 523 * d, 659 * d, 0.7, 0.07);
        voice(k, 0.55, 659 * d, 784 * d, 0.7, 0.07);
        voice(k, 1.05, 784 * d, 698 * d, 0.7, 0.065);
        voice(k, 1.5, 698 * d, 587 * d, 0.9, 0.06);
        k.noise(0, { filter: "highpass", freq: 5000, attack: 0.5, decay: 1.6, gain: 0.025 });
      },
    },
    // The song washes over them.
    wash: {
      length: 0.8,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 1200, freqTo: 3500, q: 1.2, attack: 0.1, decay: 0.5, gain: 0.06 });
        shimmer(k, 0, 5, 0.03);
      },
    },
    // She sinks back, the pool draining away.
    sink: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 2400, freqTo: 300, attack: 0.05, decay: 0.7, gain: 0.08 });
        k.tone(0, { type: "sine", freq: 880, freqTo: 330, attack: 0.05, decay: 0.6, gain: 0.04 });
      },
    },
  },
});
