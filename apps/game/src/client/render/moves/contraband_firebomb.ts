// Contraband: Fire Bomb (Rogue): a shady back-alley deal (render/fx/smuggle.ts: smoke, a flipped coin, a gloved hand
// slipping the goods out, a sly spinning toss to the ally or into the Rogue's own hand). The goods here are a small
// round black iron bomb with a lit fuse that spits sparks and sheds embers as it flies, and an orange flare as it is
// caught. Nothing is struck; this only hands something over.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { smuggle, smuggleCues } from "../fx/smuggle";
import { defineMove } from "./types";

const ORANGE = "#ff8a3a";
const PALE = "#fff1c9";

/** A small round black iron bomb with a stubby fuse. */
function buildBomb(): THREE.Group {
  const g = new THREE.Group();
  const iron = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), new THREE.MeshLambertMaterial({ color: "#2a2730", flatShading: true }));
  const ink = new THREE.Mesh(iron.geometry.clone(), new THREE.MeshBasicMaterial({ color: "#0c0a10", side: THREE.BackSide }));
  ink.scale.setScalar(1.12);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.014, 5, 12), new THREE.MeshLambertMaterial({ color: "#4a4650", flatShading: true }));
  band.rotation.x = Math.PI / 2;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.05, 6), new THREE.MeshLambertMaterial({ color: "#4a4650", flatShading: true }));
  cap.position.y = 0.14;
  const fuse = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, 0.02), new THREE.MeshLambertMaterial({ color: "#c9a46a", flatShading: true }));
  fuse.position.y = 0.2;
  fuse.rotation.z = 0.35;
  const tip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035, 0), new THREE.MeshBasicMaterial({ color: "#ffd27a" }));
  tip.position.set(-0.03, 0.25, 0);
  g.add(iron, ink, band, cap, fuse, tip);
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
    let shed = 0;
    const deal = smuggle(ctx, {
      from,
      to,
      color: ORANGE,
      build: buildBomb,
      tossCue: "fuse",
      tossAt: 0.5,
      flight: self ? 0.45 : 0.55,
      trail(at, dt) {
        // The fuse spits sparks, and a thin trail of embers is left in the air.
        const tip = at.clone().add(new THREE.Vector3(0, 0.25, 0));
        shed -= dt;
        ctx.particles.emit({ shape: { kind: "point", at: tip }, texture: "sparkle", burst: 1, spread: Math.PI, speed: [0.6, 1.6], gravity: 2, lifetime: [0.15, 0.3], size: [0.14, 0.02], color: [PALE, ORANGE] });
        if (shed <= 0) {
          shed = 0.04;
          ctx.particles.emit({ shape: { kind: "point", at: tip }, texture: "ember", burst: 1, speed: [0.1, 0.4], gravity: 1, lifetime: [0.35, 0.6], size: [0.13, 0.02], color: [PALE, ORANGE, "#5a2a1a"] });
        }
      },
      caught(at) {
        // A brief orange flare as it is caught, the fuse hissing out to a puff.
        ctx.fx.flash(at, ORANGE, 1.3);
        ctx.fx.ring(at.clone().setY(at.y - 0.3), 0.7, ORANGE, 0.3);
        ctx.particles.emit({ shape: { kind: "point", at: at.clone() }, texture: "ember", burst: 10, spread: Math.PI, speed: [0.8, 2], gravity: 1.5, lifetime: [0.3, 0.6], size: [0.16, 0.03], color: [PALE, ORANGE] });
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
      k.noise(0, { filter: "bandpass", freq: 1500 * k.wobble(0.1), q: 0.7, attack: 0.04, decay: 0.15, gain: 0.08 });
    },
  },
  cues: {
    ...smuggleCues,
    // The fizzing, hissing fuse as the bomb is tossed.
    fuse: {
      length: 0.7,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3500, freqTo: 5500, attack: 0.03, decay: 0.55, gain: 0.14 });
        for (let i = 0; i < 12; i++) k.noise(0.04 * i + k.rnd() * 0.03, { filter: "bandpass", freq: 4500 + k.rnd() * 3000, q: 3, decay: 0.03, gain: 0.08 + k.rnd() * 0.06 });
        k.noise(0, { filter: "lowpass", freq: 700, freqTo: 1500, attack: 0.1, decay: 0.3, gain: 0.08 });
      },
    },
  },
});
