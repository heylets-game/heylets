// Curse of Restlessness (Warlock): the Warlock flicks twitching fingers and a jittery, zig-zagging bolt of violet light darts
// to the enemy in sharp jerks, leaving a crackly trail. At its feet a sigil of restless arrows pointing every which way
// flares and spins in jerky ticks while spectral footprints scatter outward and fade. (The curse's lasting look is
// render/conditions/restless.ts.)
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { arrowTexture, footprintTexture } from "../fx/footprintTexture";
import { defineMove } from "./types";

const VIOLET = "#9b7ad8";
const PALE = "#d8c8ff";

const TWITCH = 0.2; // the fingers flick before the bolt leaves
const DART = 0.4; // the bolt's flight
const SPIN = 0.7; // how long the sigil spins after it lands

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 1.8,
  play(ctx) {
    const hand = ctx.caster.hand.clone();
    const target = ctx.targets[0];
    const to = (target ? target.chest : (ctx.aimedGround ?? ctx.caster.ground).clone().add(new THREE.Vector3(0, 0.9, 0))).clone();
    const feet = (target ? target.ground : (ctx.aimedGround ?? ctx.caster.ground)).clone();
    const arrows = arrowTexture();
    const prints = footprintTexture();

    // 1. Twitching fingers: small jittery sparks at the hand.
    ctx.sound("zap", hand);
    ctx.particles.emit({ shape: { kind: "sphere", at: hand.clone(), radius: 0.3 }, texture: "sparkle", burst: 0, rate: 50, duration: TWITCH, speed: [0.5, 2], spread: Math.PI, turbulence: 3, lifetime: [0.1, 0.25], size: [0.05, 0.14, 0], color: [PALE, VIOLET], opacity: [0, 1, 0] });
    ctx.fx.flash(hand.clone(), VIOLET, 0.6);

    // 2. The bolt: a short bright head that jerks to a new heading each few frames, with a zig-zag line behind it.
    const pts = 18;
    const lineGeo = new THREE.BufferGeometry();
    const posArr = new Float32Array(pts * 3);
    lineGeo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    const lineMat = new THREE.LineBasicMaterial({ color: PALE, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(lineGeo, lineMat);
    line.frustumCulled = false;
    line.visible = false;
    ctx.add(line);
    const head = new THREE.Vector3();
    const kinks: THREE.Vector3[] = [];
    for (let i = 0; i <= pts; i++) kinks.push(new THREE.Vector3((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.9));
    let landed = false;
    let trail: { stop(): void } | null = null;
    const place = (u: number, jerk: number) => {
      // A point along the flight, thrown sideways by this kink; the jerk fades to nothing at both ends.
      const k = kinks[Math.min(pts, Math.round(u * pts))];
      const arch = Math.sin(Math.PI * u);
      return head.copy(hand).lerp(to, u).addScaledVector(k, arch * jerk);
    };
    ctx.after(TWITCH, () => {
      line.visible = true;
      trail = ctx.particles.emit({ shape: { kind: "point", at: hand.clone() }, texture: "sparkle", burst: 0, rate: 90, duration: DART, speed: [0.2, 1], spread: Math.PI, lifetime: [0.2, 0.4], size: [0.05, 0.12, 0], color: [PALE, VIOLET], opacity: [1, 0.6, 0] });
    });
    let lastKink = 0;
    ctx.every((_dt, age) => {
      const t = age - TWITCH;
      if (t < 0 || landed) return !landed;
      const u = Math.min(1, t / DART);
      // Re-throw the kinks in steps, so the bolt changes direction in sharp jerks rather than wobbling smoothly.
      if (t - lastKink > 0.05) {
        lastKink = t;
        for (const k of kinks) k.set((Math.random() - 0.5) * 1.1, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.1);
      }
      for (let i = 0; i < pts; i++) {
        const v = Math.max(0, u - (1 - i / (pts - 1)) * 0.35);
        const p = place(v, 1);
        posArr[i * 3] = p.x;
        posArr[i * 3 + 1] = p.y;
        posArr[i * 3 + 2] = p.z;
      }
      lineGeo.attributes.position.needsUpdate = true;
      const p = place(u, 1);
      ctx.particles.emit({ shape: { kind: "point", at: p.clone() }, texture: "glow", burst: 1, lifetime: 0.12, speed: 0, size: [0.35, 0.1], color: [PALE, VIOLET], opacity: [1, 0] });
      if (u >= 1) {
        landed = true;
        trail?.stop();
        line.visible = false;
        land();
      }
      return !landed;
    });

    // 3. It lands: the sigil of restless arrows flares and ticks round, footprints scatter away.
    const sigil = new THREE.Group();
    const arrowMat = new THREE.MeshBasicMaterial({ map: arrows, color: PALE, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const arrowGeo = new THREE.PlaneGeometry(0.5, 0.5);
    arrowGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ringGeo = new THREE.RingGeometry(0.86, 0.94, 36);
    ringGeo.rotateX(-Math.PI / 2);
    sigil.add(new THREE.Mesh(ringGeo, ringMat));
    const tiles: { mesh: THREE.Mesh; turn: number }[] = [];
    for (let i = 0; i < 7; i++) {
      const m = new THREE.Mesh(arrowGeo, arrowMat);
      const a = (i / 7) * Math.PI * 2;
      m.position.set(Math.cos(a) * 0.62, 0, Math.sin(a) * 0.62);
      m.rotation.y = Math.random() * Math.PI * 2;
      sigil.add(m);
      tiles.push({ mesh: m, turn: Math.random() * Math.PI * 2 });
    }
    sigil.position.copy(feet).add(new THREE.Vector3(0, 0.08, 0));
    sigil.visible = false;
    ctx.add(sigil);

    let landedAt = Infinity;
    function land() {
      landedAt = -1; // set below from the clock of the sigil's own every
      ctx.strikeAll();
      ctx.sound("tick", feet);
      ctx.after(0.1, () => ctx.sound("hiss", feet));
      sigil.visible = true;
      ctx.fx.flash(to.clone(), PALE, 1.6);
      ctx.fx.ring(feet, 1.6, VIOLET, 0.45);
      ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "streak", burst: 14, speed: [2, 5], spread: Math.PI, turbulence: 2, lifetime: [0.15, 0.35], size: [0.3, 0.03], color: [PALE, VIOLET] });
      // Footprints scatter outward every which way, lying on the ground, and fade.
      ctx.particles.emit({ shape: { kind: "disc", at: feet.clone().add(new THREE.Vector3(0, 0.06, 0)), radius: 0.3 }, texture: prints, flat: true, burst: 9, outward: [0.8, 2.2], drag: 1.6, lifetime: [0.7, 1.1], size: [0.28, 0.24], spin: 0, angle: 0, color: [PALE, VIOLET], opacity: [0, 0.9, 0] });
      ctx.particles.emit({ shape: { kind: "disc", at: feet.clone().add(new THREE.Vector3(0, 0.1, 0)), radius: 0.9 }, texture: arrows, flat: true, burst: 8, speed: 0, lifetime: [0.5, 0.9], size: [0.34, 0.3], spin: [-4, 4], color: [PALE, VIOLET], opacity: [0, 1, 0] });
    }
    let ticked = -1;
    ctx.every((_dt, age) => {
      if (!landed) return true;
      if (landedAt < 0) landedAt = age;
      const t = age - landedAt;
      const fade = Math.min(1, t / 0.08) * Math.max(0, 1 - Math.max(0, t - SPIN * 0.6) / (SPIN * 0.4));
      arrowMat.opacity = fade;
      ringMat.opacity = fade * 0.8;
      // Spins in jerky ticks: every 0.07 s each arrow snaps to a new heading.
      const step = Math.floor(t / 0.07);
      if (step !== ticked) {
        ticked = step;
        for (const tile of tiles) tile.mesh.rotation.y += (Math.random() - 0.3) * 1.6;
        sigil.rotation.y += 0.35;
      }
      sigil.scale.setScalar(0.6 + 0.4 * Math.min(1, t / 0.12));
      return t < SPIN;
    });

    return () => {
      ctx.remove(line);
      ctx.remove(sigil);
      lineGeo.dispose();
      lineMat.dispose();
      arrowGeo.dispose();
      arrowMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.4,
    render: (k) => {
      for (let i = 0; i < 4; i++) k.noise(i * 0.05, { filter: "bandpass", freq: 2600 * k.wobble(0.2), q: 2, decay: 0.03, gain: 0.2 });
    },
    play: { gainDb: -8 },
  },
  impact: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sawtooth", freq: 300 * k.wobble(0.05), freqTo: 160, decay: 0.2, gain: 0.12, cut: 1800 });
      k.noise(0, { filter: "bandpass", freq: 1500, decay: 0.12, gain: 0.25 });
    },
    play: { reverb: 0.3 },
  },
  miss: {
    length: 0.4,
    render: (k) => {
      k.noise(0, { filter: "highpass", freq: 3000, decay: 0.2, gain: 0.1 });
    },
  },
  cues: {
    // A jittery crackling zap: stuttering noise bursts that climb.
    zap: {
      length: 0.7,
      render: (k) => {
        for (let i = 0; i < 9; i++) {
          const at = 0.2 + i * 0.045 + k.rnd() * 0.02;
          k.noise(at, { filter: "bandpass", freq: (1800 + k.rnd() * 2600) * k.wobble(0.1), q: 3, decay: 0.03 + k.rnd() * 0.02, gain: 0.2 });
          k.tone(at, { type: "square", freq: 500 + k.rnd() * 900, freqTo: 300 + k.rnd() * 600, decay: 0.03, gain: 0.05 });
        }
      },
      play: { reverb: 0.2, gainDb: -3 },
    },
    // A nervous, clock-like rattle of ticks.
    tick: {
      length: 0.9,
      render: (k) => {
        const f = 1900 * k.wobble(0.04);
        for (let i = 0; i < 9; i++) {
          k.tone(i * 0.075, { type: "square", freq: f * (i % 2 ? 1 : 0.8), decay: 0.015, gain: 0.07, cut: 4000 });
          k.noise(i * 0.075, { filter: "bandpass", freq: 3200, q: 4, decay: 0.02, gain: 0.12 });
        }
      },
      play: { reverb: 0.2 },
    },
    // A whispery, unsettling hiss.
    hiss: {
      length: 1.0,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 5000, freqTo: 3200, q: 1.2, attack: 0.25, decay: 0.6, gain: 0.14 });
        k.tone(0, { type: "sine", freq: 380 * k.wobble(0.03), freqTo: 330, attack: 0.2, decay: 0.6, gain: 0.04 });
      },
      play: { reverb: 0.5, gainDb: -4 },
    },
  },
});
