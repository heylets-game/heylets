// Revitalizing Shanty (Bard): a warm, restorative shanty. Green-gold notes spiral out from the Bard and settle into a
// slowly turning ring of notes and soft light that fills the whole reach (a faint glowing disc with leaf-like motes
// drifting up across it), and every ally inside has green motes drift up off them with a small warm glow. While the song
// lasts the Bard keeps notes bobbing up round them and a faint ring at the edge of the reach. The song is told of what
// follows (ctx.onEvent): as each ally regenerates at the start of their turn, green motes and a warm glow drift up off
// them; and as an ally joins, the song widens a hex, a ring going out from the Bard and light drawn in from the joiner.
import * as THREE from "three";
import { defineSounds, type SynthKit } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GREEN = "#7dff9a";
const GOLD = "#ffd27a";
const PALE = "#eaffd9";

export const move = defineMove({
  gesture: "burst",
  strikes: "manual",
  lasts: 1.9,
  play(ctx) {
    const at = ctx.caster.ground;
    const caster = ctx.caster.id;
    const R = Math.max(3.4, ctx.areaRadius + 0.8);
    const up = new THREE.Vector3(0, 1, 0);

    ctx.sound("phrase", at);
    // The phrase: notes and light spiral out from the Bard.
    ctx.particles.emit({ shape: { kind: "disc", at: at.clone().add(new THREE.Vector3(0, 0.6, 0)), radius: 0.3 }, texture: "sparkle", burst: 0, rate: 55, duration: 0.7, swirl: { speed: 4.5, pull: 0 }, outward: [1.2, 3.4], rise: 0.6, lifetime: [0.6, 1], size: [0.2, 0.06], color: [PALE, GREEN, GOLD], follow: ctx.caster.feet });
    ctx.fx.chime(at.clone().setY(at.y + 0.9), GREEN, "warm");
    ctx.after(0.25, () => ctx.fx.chime(at.clone().setY(at.y + 1.1), GOLD, "warm"));

    // The ring settles: a faint glowing disc with a slowly turning rim.
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uT: { value: 0 }, uFade: { value: 0 }, uA: { value: new THREE.Color(GREEN) }, uB: { value: new THREE.Color(GOLD) } },
      vertexShader: "varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
      fragmentShader: `varying vec2 vP; uniform float uT; uniform float uFade; uniform vec3 uA; uniform vec3 uB;
        void main(){ float r = length(vP); float ang = atan(vP.y, vP.x);
          float rim = smoothstep(0.84, 0.96, r) * (1.0 - smoothstep(0.96, 1.0, r));
          float dots = pow(0.5 + 0.5 * sin(ang * 14.0 - uT * 1.4), 6.0) * rim;
          float soft = 0.18 + 0.1 * sin(r * 9.0 - uT * 2.0);
          vec3 c = mix(uA, uB, r) * soft + uB * dots * 1.6 + uA * rim * 0.7;
          float a = (soft * (1.0 - r * 0.5) + rim * 0.7 + dots) * uFade; gl_FragColor = vec4(c, a); }`,
    });
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 56), mat);
    disc.rotation.x = -Math.PI / 2;
    disc.position.copy(at).add(new THREE.Vector3(0, 0.06, 0));
    disc.scale.setScalar(0.01);
    disc.visible = false;
    ctx.add(disc);

    const SETTLE = 0.55;
    ctx.after(SETTLE, () => {
      ctx.sound("swell", at);
      disc.visible = true;
      ctx.strikeAll();
      ctx.fx.ring(at, R, GREEN, 0.7);
      ctx.fx.ring(at, R * 0.6, GOLD, 0.8);
      ctx.fx.flash(at.clone().add(new THREE.Vector3(0, 0.6, 0)), PALE, 1.4);
      // Leaf-like motes drift up across the whole disc, with soft light.
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.3] }, texture: "leaf", blend: "normal", burst: 2, rise: 0.9, speed: [0.1, 0.5], turbulence: 0.8, lifetime: [1, 1.7], size: [0.14, 0.1, 0.02], color: [GREEN, "#a8ffb8"], spin: [-2, 2] });
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.4] }, texture: "glow", burst: 1, rise: 0.5, lifetime: [0.8, 1.4], size: [0.3, 0.7], color: [GOLD, GREEN], opacity: [0, 0.5, 0] });
      // The ring of notes: sparkles turning round the edge of the reach.
      ctx.particles.emit({ shape: { kind: "ring", at: at.clone(), radius: R * 0.9, width: 0.3 }, texture: "sparkle", burst: 0, rate: 40, duration: 0.9, swirl: { speed: 0.8, pull: 0 }, rise: 0.9, lifetime: [0.6, 1], size: [0.18, 0.04], color: [GOLD, GREEN] });
      // Every ally in the song: green motes drift up, and a small warm glow.
      for (const t of ctx.targets) {
        ctx.fx.flash(t.chest, GOLD, 0.8);
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.4, radius: 0.35 }, texture: "sparkle", burst: 10, direction: up, spread: 0.4, speed: [0.4, 1.1], rise: 0.8, lifetime: [0.8, 1.3], size: [0.16, 0.03], color: [PALE, GREEN], follow: t.feet });
        ctx.particles.emit({ shape: { kind: "body", feet: t.ground, height: 1.2, radius: 0.3 }, texture: "glow", burst: 3, rise: 0.6, lifetime: [0.7, 1.1], size: [0.3, 0.6], color: [GOLD, GREEN], opacity: [0, 0.5, 0], follow: t.feet });
      }
    });

    // While the song lasts: notes bobbing up round the Bard and the faint ring at the edge of the reach.
    ctx.lasting(() => ctx.holds(caster, "revitalizing_shanty"), () => {
      const ring = ctx.particles.emit({ shape: { kind: "ring", at: ctx.caster.ground, radius: R * 0.95, width: 0.2 }, texture: "glow", rate: 8, rise: 0.3, lifetime: [0.9, 1.4], size: [0.22, 0.05], color: [GREEN, GOLD], opacity: [0, 0.5, 0], follow: ctx.caster.feet });
      const notes = ctx.particles.emit({ shape: { kind: "disc", at: ctx.caster.ground, radius: 0.6 }, texture: "sparkle", rate: 6, rise: 1, speed: [0.1, 0.4], turbulence: 0.7, lifetime: [1, 1.5], size: [0.16, 0.04], color: [GOLD, GREEN], follow: ctx.caster.feet });
      let next = 0.6;
      let age = 0;
      // What the song does as the turns go by (heard while it lasts; what it draws belongs to the effects, not this move's run).
      ctx.onEvent((ev) => {
        if (ev.t === "heal" && ev.regen && ev.what === "revitalizing_shanty" && ev.actor === caster) {
          // An ally regenerates: motes drift up off them with a small warm glow.
          const a = ctx.renderer.unitAnchors(ev.target);
          if (!a) return;
          ctx.fx.flash(a.core.clone(), GOLD, 0.6);
          ctx.particles.emit({ shape: { kind: "body", feet: a.feet.clone(), height: Math.max(1, a.height), radius: 0.35 }, texture: "sparkle", burst: 8, direction: up, spread: 0.4, speed: [0.3, 0.9], rise: 0.8, lifetime: [0.7, 1.1], size: [0.15, 0.03], color: [PALE, GREEN], follow: () => ctx.renderer.unitFeet(ev.target) });
          ctx.particles.emit({ shape: { kind: "body", feet: a.feet.clone(), height: Math.max(1, a.height), radius: 0.3 }, texture: "leaf", blend: "normal", burst: 3, rise: 0.8, speed: [0.1, 0.4], turbulence: 0.8, lifetime: [0.9, 1.4], size: [0.12, 0.08, 0.02], color: [GREEN, "#a8ffb8"], spin: [-2, 2], follow: () => ctx.renderer.unitFeet(ev.target) });
        } else if (ev.t === "used" && ev.what === "join" && ev.target === caster) {
          // An ally joins: light is drawn in from them to the Bard, and the ring of the song widens a hex.
          const joiner = ctx.renderer.unitAnchors(ev.id);
          const bard = ctx.caster.feet() ?? at;
          if (joiner) {
            ctx.fx.chime(joiner.core.clone(), GOLD, "warm");
            ctx.particles.emit({ shape: { kind: "point", at: joiner.core.clone() }, texture: "sparkle", burst: 10, speed: [0.5, 1.6], spread: Math.PI, lifetime: [0.4, 0.8], size: [0.18, 0.03], color: [PALE, GOLD] });
          }
          ctx.fx.ring(bard.clone(), R + 1.7, GREEN, 0.6);
          ctx.fx.ring(bard.clone(), R + 0.9, GOLD, 0.7);
        }
      }, () => age < 2.5 || ctx.holds(caster, "revitalizing_shanty"));
      ctx.every((dt) => {
        age += dt;
        if (age >= next) {
          next = age + 0.9 + Math.random() * 0.6;
          const f = ctx.caster.feet();
          if (f) ctx.fx.chime(f.clone().setY(f.y + 0.7), Math.random() < 0.5 ? GREEN : GOLD, "warm");
        }
        return ctx.holds(caster, "revitalizing_shanty") || age < 2.5;
      });
      return () => {
        ring.stop();
        notes.stop();
      };
    });

    ctx.every((_dt, age) => {
      const t = age - SETTLE;
      if (t < 0) return true;
      const k = Math.min(1, t / 0.6);
      const out = Math.max(0, Math.min(1, (t - 1) / 0.5));
      disc.scale.setScalar(Math.max(0.01, R * (1 - (1 - k) * (1 - k))));
      mat.uniforms.uT!.value = t;
      mat.uniforms.uFade!.value = k * (1 - out);
      return t < 1.5;
    });
    return () => {
      ctx.remove(disc);
      disc.geometry.dispose();
      mat.dispose();
    };
  },
});

// A cheerful major arpeggio on soft squares and triangles, like an accordion and fiddle.
const arp = (k: SynthKit, base: number, steps: number[], gap: number) => {
  steps.forEach((s, i) => {
    const f = base * 2 ** (s / 12);
    k.tone(i * gap, { type: "square", freq: f, attack: 0.01, decay: 0.28, gain: 0.05, cut: 1800 });
    k.tone(i * gap, { type: "triangle", freq: f * 2, attack: 0.01, decay: 0.3, gain: 0.07 });
  });
};

export const sounds = defineSounds({
  attack: {
    length: 0.5,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 700, freqTo: 1400, q: 1.5, attack: 0.15, decay: 0.2, gain: 0.08 });
    },
  },
  heal: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 660 * k.wobble(0.02), freqTo: 880, attack: 0.02, decay: 0.35, gain: 0.08 });
      k.tone(0.08, { type: "sine", freq: 1320, decay: 0.3, gain: 0.04 });
    },
  },
  cues: {
    // The rising phrase.
    phrase: {
      length: 0.9,
      render: (k) => arp(k, 261.6 * k.wobble(0.01), [0, 4, 7, 12, 16], 0.11),
    },
    // A soft shimmering swell as the ring settles.
    swell: {
      length: 1.3,
      render: (k) => {
        k.tone(0, { type: "triangle", freq: 392, attack: 0.35, decay: 0.8, gain: 0.07 });
        k.tone(0, { type: "triangle", freq: 494, attack: 0.35, decay: 0.8, gain: 0.05 });
        k.noise(0, { filter: "highpass", freq: 4000, attack: 0.4, decay: 0.7, gain: 0.05 });
        for (let i = 0; i < 6; i++) k.tone(0.1 * i + 0.2, { type: "sine", freq: 1568 * 2 ** ((i % 3) / 3), decay: 0.25, gain: 0.03 });
      },
    },
  },
});
