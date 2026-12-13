// Bite (Druid, the summoned sea snake's attack): the snake's own lunge is played (a "blow"), and this lays the bite over
// it as it lands: a short green streak out from the snake along the strike, a sharp flash at the fangs on the bitten spot
// with two small fang glints and a ring of venom-green sparks, then a few drips of venom falling from the wound. The drips
// fall in the same green as the Poisoned look, so a poisoned target's own look takes over from them. A bite that misses or
// is saved snaps shut on air: the streak and a thin flash short of the target, with no drips. Under a second.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const TEAL = "#3fb8a0";
const PALE = "#d9fff3";
const VENOM = "#7bdc5a";

const LUNGE = 0.16; // the streak runs out to the target (the blow's own strike lands about here)

export const move = defineMove({
  gesture: "blow",
  play(ctx) {
    const from = ctx.caster.anchors()?.head?.clone() ?? ctx.caster.hand.clone();
    const first = ctx.targets[0];
    const aim = first ? first.chest.clone() : (ctx.aimedGround ?? ctx.areaCentre).clone().add(new THREE.Vector3(0, 0.4, 0));
    const landed = ctx.targets.filter((t) => t.outcome === "hit" || t.outcome === "crit" || t.outcome === "weak");
    const whiffed = landed.length === 0;
    const dir = aim.clone().sub(from);
    const len = Math.max(0.3, dir.length());
    dir.normalize();

    ctx.sound("hiss", from);

    // The strike streak: a few fast teal streaks along the lunge.
    ctx.particles.emit({ shape: { kind: "line", from, to: aim }, texture: "streak", burst: 5, direction: dir, spread: 0.12, speed: [len / LUNGE * 0.5, len / LUNGE], lifetime: [0.1, 0.18], size: [0.28, 0.05], color: [PALE, TEAL] });

    ctx.after(LUNGE, () => {
      if (whiffed) {
        // Snaps shut on air, a little short of where it was aimed.
        const air = from.clone().lerp(aim, 0.85);
        ctx.sound("snap", air);
        ctx.fx.flash(air, TEAL, 0.5);
        ctx.particles.emit({ shape: { kind: "point", at: air }, texture: "sparkle", burst: 5, direction: dir, spread: 0.9, speed: [0.5, 1.6], lifetime: [0.12, 0.25], size: [0.18, 0.04], color: [PALE, TEAL] });
        return;
      }
      ctx.sound("chomp", aim);
      ctx.after(0.22, () => ctx.sound("drip", aim.clone().add(new THREE.Vector3(0, -0.3, 0))));
      for (const t of landed) {
        const at = t.chest.clone();
        const big = t.outcome === "crit" ? 1.4 : t.outcome === "weak" ? 0.7 : 1;
        ctx.fx.flash(at, TEAL, 1.3 * big);
        ctx.fx.ring(t.ground.clone().setY(t.ground.y + 0.08), 0.6 * big, TEAL, 0.25);
        // Two fang glints, a hand's width apart across the bite.
        const side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(0.09);
        for (const s of [1, -1]) {
          ctx.particles.emit({ shape: { kind: "point", at: at.clone().addScaledVector(side, s) }, texture: "sparkle", burst: 1, speed: [0, 0.1], lifetime: [0.14, 0.2], size: [0.45, 0.2], color: [PALE, TEAL], opacity: [1, 0] });
        }
        ctx.particles.emit({ shape: { kind: "spots", anchors: t.anchors }, texture: "sparkle", burst: 3, direction: new THREE.Vector3(0, 1, 0), spread: Math.PI, speed: [0.8, 2.4], gravity: 3, lifetime: [0.2, 0.45], size: [0.22, 0.04], color: [PALE, TEAL, VENOM] });
        // Venom drips from the bitten spot: fall, drag off the sideways push, and fade.
        ctx.particles.emit({ shape: { kind: "point", at: at.clone().add(new THREE.Vector3(0, -0.05, 0)) }, texture: "droplet", burst: 4, delay: 0.05, direction: new THREE.Vector3(0, -1, 0), spread: 0.6, speed: [0.1, 0.7], gravity: 7, drag: 0.3, lifetime: [0.4, 0.7], size: [0.1, 0.07, 0.03], color: [VENOM, TEAL], opacity: [0.95, 0.9, 0] });
      }
    });
  },
});

export const sounds = defineSounds({
  // The strike itself: a quick hiss and a sharp whip of air.
  attack: {
    length: 0.35,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 4500, freqTo: 7000, attack: 0.04, decay: 0.16, gain: 0.2 });
      k.noise(0.08, { filter: "bandpass", freq: 1200, freqTo: 3200, q: 1.2, attack: 0.02, decay: 0.1, gain: 0.25 });
    },
  },
  // The bite lands: a sharp snap (it adds a small wet cue as it drips).
  impact: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 2500, decay: 0.05, gain: 0.5 });
      k.tone(0, { type: "square", freq: 1800 * k.wobble(0.1), freqTo: 500, decay: 0.07, gain: 0.12 });
      k.noise(0.02, { filter: "bandpass", freq: 700, q: 1.5, decay: 0.1, gain: 0.3 });
    },
  },
  // On air: the hiss and a thinner snap.
  miss: {
    length: 0.35,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 5000, decay: 0.14, gain: 0.14 });
      k.noise(0.03, { filter: "bandpass", freq: 2600, q: 2, decay: 0.04, gain: 0.2 });
      k.tone(0.03, { type: "square", freq: 1500, freqTo: 600, decay: 0.05, gain: 0.06 });
    },
  },
  cues: {
    hiss: {
      length: 0.3,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 5500, freqTo: 8000, attack: 0.05, decay: 0.2, gain: 0.16 });
      },
      play: { gainDb: -6 },
    },
    snap: {
      length: 0.15,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2800, q: 2.5, decay: 0.04, gain: 0.3 });
      },
    },
    chomp: {
      length: 0.15,
      render: (k) => {
        k.noise(0, { filter: "highpass", freq: 3000, decay: 0.03, gain: 0.25 });
      },
      play: { gainDb: -8 },
    },
    drip: {
      length: 0.4,
      render: (k) => {
        for (let i = 0; i < 3; i++) k.tone(i * 0.09 + k.rnd() * 0.03, { type: "sine", freq: 900 + k.rnd() * 500, freqTo: 350 + k.rnd() * 150, decay: 0.07, gain: 0.1 });
      },
      play: { gainDb: -6 },
    },
  },
});
