// Contraband: Healing Potion (Rogue): the same shady deal as the Fire Bomb (render/fx/smuggle.ts), with a small
// stoppered vial of glowing ruby-red liquid as the goods. It leaves a soft warm red-gold shimmer in the air, and
// is caught in a gentle red-gold glow with a few warm motes rising. Nothing is struck; this only hands something over.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { smuggle, smuggleCues } from "../fx/smuggle";
import { defineMove } from "./types";

const RUBY = "#e0453a";
const GOLDEN = "#ffcf7a";
const PALE = "#fff0d0";

/** A tall-necked glass vial, wax-sealed cork, tied ribbon, ruby liquid that glows. */
function buildVial(): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.MeshLambertMaterial({ color: "#cfe8ee", flatShading: true, transparent: true, opacity: 0.45 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), glass);
  body.scale.set(1, 0.95, 1);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.14, 7), glass);
  neck.position.y = 0.13;
  const liquid = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), new THREE.MeshBasicMaterial({ color: RUBY }));
  liquid.scale.set(1, 0.9, 1);
  liquid.position.y = -0.01;
  const shine = new THREE.Mesh(new THREE.SphereGeometry(0.02, 5, 4), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
  shine.position.set(-0.04, 0.03, 0.075);
  const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.04, 7), new THREE.MeshLambertMaterial({ color: "#8a1f2a", flatShading: true }));
  wax.position.y = 0.22;
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, 0.05, 7), new THREE.MeshLambertMaterial({ color: "#b98a52", flatShading: true }));
  cork.position.y = 0.255;
  const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.008, 4, 10), new THREE.MeshLambertMaterial({ color: "#f2c14e", flatShading: true }));
  ribbon.rotation.x = Math.PI / 2;
  ribbon.position.y = 0.17;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.07, 0.008), ribbon.material);
  tail.position.set(0.04, 0.14, 0);
  tail.rotation.z = -0.4;
  g.add(body, neck, liquid, shine, wax, cork, ribbon, tail);
  g.scale.setScalar(0.85);
  g.position.y = -0.1; // origin about the middle of the whole vial
  const outer = new THREE.Group();
  outer.add(g);
  return outer;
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
    let shed = 0;
    const flight = self ? 0.45 : 0.55;
    const deal = smuggle(ctx, {
      from,
      to,
      color: RUBY,
      build: buildVial,
      tossCue: "slosh",
      tossAt: 0.5,
      flight,
      trail(at, dt) {
        // A soft warm shimmer, with a few heart-warm sparkles.
        shed -= dt;
        if (shed <= 0) {
          shed = 0.045;
          ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.08 }, texture: "glow", burst: 1, speed: [0, 0.2], rise: 0.2, lifetime: [0.3, 0.5], size: [0.2, 0.05], color: [GOLDEN, RUBY], opacity: [0, 0.5, 0] });
          ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.1 }, texture: "sparkle", burst: 1, speed: [0, 0.4], rise: 0.3, lifetime: [0.3, 0.5], size: [0.12, 0.02], color: [PALE, GOLDEN, "#ff8a7a"] });
        }
      },
      caught(at) {
        // A soft red-gold glow pulse, and a few warm motes rising.
        ctx.fx.flash(at, GOLDEN, 1.1);
        ctx.fx.ring(at.clone().setY(at.y - 0.3), 0.7, RUBY, 0.4);
        ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.25 }, texture: "glow", burst: 5, speed: [0, 0.3], rise: 0.9, lifetime: [0.6, 0.9], size: [0.18, 0.06], color: [GOLDEN, RUBY], opacity: [0, 0.6, 0] });
        ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.25 }, texture: "sparkle", burst: 8, speed: [0.1, 0.5], rise: 1, lifetime: [0.5, 0.9], size: [0.14, 0.03], color: [PALE, GOLDEN] });
      },
    });
    ctx.after(0.5 + flight, () => ctx.strikeAll()); // handed over as it is caught
    return deal.dispose;
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1500 * k.wobble(0.1), q: 0.7, attack: 0.04, decay: 0.15, gain: 0.08 });
    },
  },
  cues: {
    ...smuggleCues,
    // A gentle slosh of liquid in the glass as the vial is tossed.
    slosh: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 4; i++) k.noise(0.08 * i + k.rnd() * 0.02, { filter: "bandpass", freq: 600 + i * 250 + k.rnd() * 200, freqTo: 1200 + i * 200, q: 2.5, attack: 0.02, decay: 0.12, gain: 0.09 });
        k.tone(0.05, { type: "sine", freq: 520 * k.wobble(0.05), freqTo: 900, attack: 0.02, decay: 0.2, gain: 0.04 });
      },
    },
    // The soft thump of the deal, with a warm chime over it.
    catch: {
      length: 0.8,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 150 * k.wobble(0.05), freqTo: 80, attack: 0.004, decay: 0.15, gain: 0.22 });
        k.noise(0, { filter: "lowpass", freq: 900, decay: 0.1, gain: 0.12 });
        const f = 880 * k.wobble(0.02);
        k.tone(0.04, { type: "sine", freq: f, attack: 0.01, decay: 0.6, gain: 0.12 });
        k.tone(0.04, { type: "sine", freq: f * 1.5, attack: 0.01, decay: 0.45, gain: 0.07 });
        k.tone(0.12, { type: "triangle", freq: f * 2, attack: 0.01, decay: 0.4, gain: 0.04 });
      },
    },
  },
});
