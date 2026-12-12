// Contraband: Poison Flask (Rogue): the same shady deal as the fire bomb (render/fx/smuggle.ts), with a small
// round-bellied glass flask of sloshing luminous green poison. It trails little bubbles, a faint toxic wisp and a
// drip or two as it flies, and is caught in a puff of green vapour and a couple of popping bubbles. Nothing is
// struck; this only hands something over.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { smuggle, smuggleCues } from "../fx/smuggle";
import { defineMove } from "./types";

const GREEN = "#84cc16";
const DARK = "#3f6212";
const PALE = "#d9f99d";

/** A round-bellied glass flask with a cork, a skull-ish blot on its label, and a glowing green liquid inside. */
function buildFlask(): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.13, 1),
    new THREE.MeshLambertMaterial({ color: "#c9f0d0", flatShading: true, transparent: true, opacity: 0.45 }),
  );
  const liquid = new THREE.Mesh(new THREE.IcosahedronGeometry(0.105, 1), new THREE.MeshBasicMaterial({ color: GREEN }));
  liquid.position.y = -0.02;
  liquid.scale.y = 0.85;
  const shade = new THREE.Mesh(new THREE.IcosahedronGeometry(0.1, 0), new THREE.MeshBasicMaterial({ color: DARK, transparent: true, opacity: 0.55 }));
  shade.position.set(0.02, -0.06, 0.01);
  shade.scale.set(1, 0.6, 1);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.09, 8), glass.material);
  neck.position.y = 0.15;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.026, 0.05, 6), new THREE.MeshLambertMaterial({ color: "#b98a52", flatShading: true }));
  cork.position.y = 0.215;
  // The label: a pale patch with a dark skull-ish blot (a round head and two eye dots).
  const label = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.01), new THREE.MeshLambertMaterial({ color: "#f1e6c8", flatShading: true }));
  label.position.set(0, -0.01, 0.125);
  const ink = new THREE.MeshBasicMaterial({ color: "#2a2230" });
  const skull = new THREE.Mesh(new THREE.CircleGeometry(0.026, 8), ink);
  skull.position.set(0, 0.005, 0.131);
  const eyes = new THREE.MeshBasicMaterial({ color: "#f1e6c8" });
  for (const x of [-0.01, 0.01]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.007, 6), eyes);
    eye.position.set(x, 0.008, 0.132);
    g.add(eye);
  }
  g.add(liquid, shade, glass, neck, cork, label, skull);
  return g;
}

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: 1.4,
  play(ctx) {
    const target = ctx.targets[0];
    const self = !target || target.id === ctx.caster.id;
    const from = ctx.caster.hand.clone();
    const to = self ? from.clone() : target!.chest.clone();
    let bubble = 0;
    let wisp = 0;
    let drip = 0;
    const deal = smuggle(ctx, {
      from,
      to,
      color: GREEN,
      build: buildFlask,
      tossCue: "glug",
      tossAt: 0.5,
      flight: self ? 0.45 : 0.55,
      trail(at, dt) {
        bubble -= dt;
        wisp -= dt;
        drip -= dt;
        if (bubble <= 0) {
          bubble = 0.05;
          ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.08 }, texture: "glow", burst: 1, speed: [0.05, 0.3], rise: 0.6, lifetime: [0.35, 0.6], size: [0.07, 0.12], color: [PALE, GREEN], opacity: [0.8, 0.6, 0] });
        }
        if (wisp <= 0) {
          wisp = 0.09;
          ctx.particles.emit({ shape: { kind: "point", at: at.clone().add(new THREE.Vector3(0, 0.22, 0)) }, texture: "smoke", blend: "normal", burst: 1, speed: [0.05, 0.25], rise: 0.4, drag: 1, lifetime: [0.4, 0.7], size: [0.12, 0.3], color: [GREEN, DARK], opacity: [0, 0.35, 0] });
        }
        if (drip <= 0) {
          drip = 0.16;
          ctx.particles.emit({ shape: { kind: "point", at: at.clone().add(new THREE.Vector3(0, -0.1, 0)) }, texture: "speck", burst: 1, spread: 0.4, speed: [0, 0.3], gravity: 4, lifetime: [0.3, 0.5], size: [0.08, 0.04], color: [GREEN, DARK] });
        }
      },
      caught(at) {
        // A small puff of green vapour and a couple of bubbles popping.
        ctx.fx.ring(at.clone().setY(at.y - 0.3), 0.6, GREEN, 0.3);
        ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.12 }, texture: "smoke", blend: "normal", burst: 6, speed: [0.2, 0.7], rise: 0.5, drag: 1, lifetime: [0.4, 0.7], size: [0.2, 0.5], color: [GREEN, DARK], opacity: [0, 0.5, 0] });
        ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.15 }, texture: "glow", burst: 2, speed: [0.1, 0.4], rise: 0.5, lifetime: [0.2, 0.35], size: [0.14, 0.26], color: [PALE, GREEN], opacity: [0.8, 0.7, 0] });
        ctx.sound("pop", at);
      },
    });
    ctx.after(0.5 + (self ? 0.45 : 0.55), () => ctx.strikeAll()); // handed over as it is caught
    return deal.dispose;
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1700 * k.wobble(0.1), q: 0.7, attack: 0.04, decay: 0.15, gain: 0.07 });
    },
  },
  cues: {
    ...smuggleCues,
    // Liquid sloshing in glass as the flask is tossed: a few rising, wobbling glug tones over a soft wash.
    glug: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 4; i++) {
          const f = 380 * k.wobble(0.2) * (1 + i * 0.12);
          k.tone(0.07 * i, { type: "sine", freq: f, freqTo: f * 1.6, attack: 0.008, decay: 0.09, gain: 0.12 });
        }
        k.noise(0, { filter: "bandpass", freq: 1200, freqTo: 700, q: 1.5, attack: 0.05, decay: 0.4, gain: 0.07 });
        k.tone(0.02, { type: "sine", freq: 2400 * k.wobble(0.05), attack: 0.002, decay: 0.12, gain: 0.03 });
      },
    },
    // A faint bubbly pop as it is caught.
    pop: {
      length: 0.35,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 500 * k.wobble(0.1), freqTo: 1100, attack: 0.002, decay: 0.05, gain: 0.1 });
        k.tone(0.1, { type: "sine", freq: 700 * k.wobble(0.1), freqTo: 1500, attack: 0.002, decay: 0.04, gain: 0.07 });
        k.noise(0, { filter: "highpass", freq: 3000, decay: 0.05, gain: 0.04 });
      },
    },
  },
});
