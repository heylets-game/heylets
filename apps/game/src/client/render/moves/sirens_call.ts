// Siren's Call (Warlock): a pool of shimmering water spreads on the aimed hex and a ghostly teal siren rises out of it
// (a sculpted figure of spirit water: shaped torso under a shell-and-kelp bodice, a head with a face, flowing hair,
// two arms with hands, one beckoning, and a fish tail curling to a fanned fin). She sings: slow
// rings of teal light ripple out across the whole reach, teal notes drift outward on curling paths to every enemy in
// it at once, and the song washes over them all together (one strikeAll), each with a faint glimmer at the head.
// In a fight she does not sink: the lasting siren (the lure's image, TacticsLayer), held out of sight until now and facing
// the same way, takes her place the frame she is removed, and the pool drains away. In the dev toolbox, where no image is laid,
// she sinks back as the pool drains. About 2.4 s.
import * as THREE from "three";
import { defineSounds, type SynthKit } from "../../audio/moveSounds";
import { noteTexture } from "../fx/noteTexture";
import { buildSiren } from "../fx/sirenFigure";
import { defineMove } from "./types";

const TEAL = "#7fd6e8";
const PALE = "#e0fbff";

const RISE = 0.5;
const SING = 1.5;
const SINK = 0.4;

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  laysImage: true,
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

    // The siren: a sculpted spirit figure of seawater (fx/sirenFigure.ts), turned to face the ones she sings to.
    const fig = buildSiren();
    toDispose.push(fig);
    const siren = fig.group;
    const faceTo = ctx.targets.length ? ctx.targets.reduce((p, t) => p.add(t.chest), new THREE.Vector3()).divideScalar(ctx.targets.length) : ctx.areaCentre;
    const yaw = Math.atan2(faceTo.x - at.x, faceTo.z - at.z);
    siren.position.copy(at);
    siren.scale.setScalar(1.2);
    siren.visible = false;
    ctx.add(siren);
    const world = (p: THREE.Vector3) => siren.localToWorld(p.clone());

    ctx.sound("rise", at);
    ctx.fx.ring(at, 1.2, TEAL, 0.5);
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone().add(new THREE.Vector3(0, 0.08, 0)), radius: 0.9 }, texture: "droplet", burst: 14, speed: [0.8, 2], direction: new THREE.Vector3(0, 1, 0), spread: 0.5, gravity: 5, lifetime: [0.4, 0.8], size: [0.1, 0.04], color: [PALE, TEAL] });
    // Droplets and motes drifting off her hair and the tail's fin as she sings.
    ctx.particles.emit({ shape: { kind: "around", at: () => (siren.visible ? world(fig.hairTips[(Math.random() * fig.hairTips.length) | 0]!) : null), radius: 0.1 }, texture: "droplet", rate: 22, duration: RISE + SING, speed: [0, 0.4], gravity: 2, lifetime: [0.5, 0.9], size: [0.08, 0.03], color: [PALE, TEAL] });
    ctx.particles.emit({ shape: { kind: "around", at: () => (siren.visible ? world(fig.tailTip) : null), radius: 0.25 }, texture: "sparkle", rate: 18, duration: RISE + SING, rise: 0.5, lifetime: [0.6, 1], size: [0.14, 0.03], color: [PALE, TEAL] });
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
    // In a fight she stays: the lasting image takes over from her this frame.
    const stays = ctx.imageHeld;
    let handed = false;
    ctx.after(SINK_AT, () => {
      if (stays) {
        handed = true;
        siren.visible = false;
        ctx.revealImage();
        return;
      }
      ctx.sound("sink", at);
      // She dissolves into spray and foam.
      ctx.particles.emit({ shape: { kind: "around", at: () => mid.clone().add(new THREE.Vector3(0, 0.6, 0)), radius: 0.7 }, texture: "droplet", burst: 26, speed: [0.5, 2], direction: new THREE.Vector3(0, 1, 0), spread: 0.9, gravity: 5, lifetime: [0.4, 0.9], size: [0.12, 0.04], color: [PALE, TEAL] });
      ctx.particles.emit({ shape: { kind: "around", at: () => mid.clone().add(new THREE.Vector3(0, 0.4, 0)), radius: 0.8 }, texture: "glow", burst: 8, rise: 0.4, lifetime: [0.5, 0.9], size: [0.4, 0.9], color: [PALE, TEAL], opacity: [0.5, 0] });
    });

    ctx.every((_dt, age) => {
      const spread = Math.min(1, age / 0.35);
      const drain = Math.max(0, Math.min(1, (age - SINK_AT - SINK * 0.3) / (SINK + 0.3)));
      pool.scale.setScalar(Math.max(0.01, (1.4 * (1 - (1 - spread) ** 2)) * (1 - drain * 0.7)));
      poolMat.uniforms.uT!.value = age;
      poolMat.uniforms.uFade!.value = spread * (1 - drain);
      // Rise out of the pool in a swirl, sink back and dissolve.
      const up = Math.min(1, Math.max(0, (age - 0.15) / RISE));
      const down = stays ? 0 : Math.min(1, Math.max(0, (age - SINK_AT) / SINK));
      const h = (up * up * (3 - 2 * up)) * (1 - down * down);
      // (Once handed over she is gone from here, however the frame would pose her.)
      siren.visible = !handed && h > 0.01;
      siren.position.y = at.y - 0.1 - (1 - h) * 2.2 + 2 * h;
      siren.scale.setScalar(1.2 * (0.6 + 0.4 * Math.min(1, h * 1.5)) * (1 + down * 0.15));
      siren.rotation.y = yaw + (1 - up) * 2.6 + Math.sin(age * 1.5) * 0.12;
      const song = age > RISE && age < SINK_AT ? Math.min(1, (age - RISE) / 0.3) : 0;
      fig.update(age, song, Math.min(1, h * 1.6) * (1 - down * 0.6));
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
