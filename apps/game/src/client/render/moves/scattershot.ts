// Scattershot (Blunderbuss): the gun is levelled and fired by the figure itself (the cast gesture fires whatever gun is
// carried, with its own kick, flash and smoke), and this is the blast that leaves it: a great flare at the bell of the
// muzzle, and a whole load of shot fanned out over every hex of the cone, some of it into each one it catches. All of it
// lands in one frame, everyone struck together: sparks and chips off whoever is hit, dirt and dust kicked up over the
// rest of the ground, while the powder smoke rolls out over the cone and thins. One who gets clear has the shot spatter
// round their feet. About a second and a half, most of it smoke.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { GUN_SHOT, muzzleAhead, pelletSpray } from "../fx/gunShot";
import { defineMove } from "./types";

const FLY = 0.14; // the shot's time in the air, near or far
const PER_HEX = 6; // pellets into the ground of each hex
const PER_FOE = 5; // and into each one hit
const HEX_R = 0.8; // how much of a hex they are strewn over
const LEAD = "#b9b2a6";
const DUST = ["#d8c9a6", "#a8997c"];
const SMOKE = ["#efe9dc", "#c9c4ba", "#a9a49b"];

/** Somewhere within `r` of `at`, evenly over the disc. */
const strewn = (at: THREE.Vector3, r: number) => {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random()) * r;
  return at.clone().add(new THREE.Vector3(Math.cos(a) * d, 0, Math.sin(a) * d));
};

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: 1,
  play(ctx) {
    const ahead = ctx.facing;
    const muzzle = muzzleAhead(ctx.caster, ahead);
    const ground = ctx.area.length ? ctx.area : [ctx.areaCentre];
    const reach = Math.max(1.7, ...ground.map((g) => g.distanceTo(ctx.caster.ground)));
    const hit = ctx.targets.filter((t) => t.outcome !== "missed" && t.outcome !== "saved");

    // 1. It goes off: the flare, burning powder thrown out of the bell, and the smoke rolling out after the shot.
    ctx.sound("blast", muzzle);
    ctx.fx.flash(muzzle, GUN_SHOT.glow, 2.4);
    ctx.fx.flash(muzzle.clone().addScaledVector(ahead, 0.35), GUN_SHOT.flash, 1.4);
    ctx.particles.emit({ shape: { kind: "point", at: muzzle }, texture: "ember", burst: 22, direction: ahead, spread: 0.5, speed: [3, 9], drag: 3, gravity: 3, lifetime: [0.15, 0.4], size: [0.2, 0.04], color: [GUN_SHOT.flash, GUN_SHOT.glow, "#ff6a2a"] });
    ctx.particles.emit({ shape: { kind: "sphere", at: muzzle, radius: 0.15 }, texture: "smoke", blend: "normal", burst: 16, direction: ahead, spread: 0.5, speed: [1.5, reach * 1.8], drag: 2.6, rise: 0.35, turbulence: 0.4, lifetime: [0.7, 1.4], size: [0.3, 1, 1.4], color: SMOKE, opacity: [0.65, 0.4, 0], spin: [-0.8, 0.8] });

    // 2. The shot: fanned over every hex of the cone, and into the body of everyone it hits.
    const marks = [
      ...ground.flatMap((g) => Array.from({ length: PER_HEX }, () => strewn(g, HEX_R))),
      ...hit.flatMap((t) => {
        const body = (t.anchors()?.bodyRadius ?? 0.35) * 0.8;
        return Array.from({ length: PER_FOE }, () => strewn(t.chest, body).add(new THREE.Vector3(0, (Math.random() - 0.5) * body * 1.6, 0)));
      }),
    ];
    return pelletSpray(ctx, {
      from: muzzle,
      marks,
      over: FLY,
      onLand: () => {
        // 3. All of it lands at once.
        ctx.strikeAll();
        ctx.sound("patter", ctx.areaCentre);
        const up = new THREE.Vector3(0, 1, 0);
        ctx.particles.emit({ shape: { kind: "hexes", centres: ground, size: 0.9 }, texture: "chip", blend: "normal", burst: 5, direction: up, spread: 0.7, speed: [1.2, 3], gravity: 9, lifetime: [0.3, 0.55], size: [0.09, 0.04], color: [LEAD, "#7d705a"], spin: [-9, 9] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ground, size: 0.9 }, texture: "sparkle", burst: 3, direction: up, spread: 1.1, speed: [0.8, 2.2], gravity: 5, lifetime: [0.12, 0.28], size: [0.18, 0.03], color: [GUN_SHOT.flash, GUN_SHOT.glow] });
        ctx.particles.emit({ shape: { kind: "hexes", centres: ground, size: 0.9 }, texture: "smoke", blend: "normal", burst: 3, direction: ahead.clone().addScaledVector(up, 0.8), spread: 0.5, speed: [0.3, 1.1], drag: 1.5, lifetime: [0.5, 1], size: [0.2, 0.75], color: DUST, opacity: [0.55, 0.3, 0] });
        for (const t of hit) {
          const big = t.crit ? 1.5 : t.outcome === "weak" ? 0.6 : 1;
          ctx.fx.flash(t.chest, t.crit ? "#ffd23f" : GUN_SHOT.flash, 1.2 * big);
          ctx.particles.emit({ shape: { kind: "spots", anchors: t.anchors }, texture: "sparkle", burst: Math.round(12 * big), direction: ahead.clone().negate().addScaledVector(up, 0.6), spread: 1.1, speed: [1.2, 3.6], gravity: 5, lifetime: [0.18, 0.4], size: [0.24, 0.04], color: [GUN_SHOT.flash, GUN_SHOT.glow] });
          ctx.particles.emit({ shape: { kind: "point", at: t.chest }, texture: "smoke", blend: "normal", burst: Math.round(4 * big), direction: ahead, spread: 1, speed: [0.4, 1.4], drag: 1.5, lifetime: [0.35, 0.7], size: [0.25, 0.8], color: DUST, opacity: [0.5, 0.25, 0] });
        }
      },
    });
  },
});

export const sounds = defineSounds({
  // The gun coming up: stock and brass knocking, and the lock drawn back.
  attack: {
    length: 0.35,
    render: (k) => {
      k.noise(0, { filter: "lowpass", freq: 600, decay: 0.06, gain: 0.3 });
      k.noise(0.14, { filter: "bandpass", freq: 2400 * k.wobble(0.1), q: 3, decay: 0.03, gain: 0.35 });
      k.tone(0.15, { type: "square", freq: 1300 * k.wobble(0.06), freqTo: 800, decay: 0.03, gain: 0.06 });
    },
    play: { gainDb: -4 },
  },
  // A handful of shot thudding home.
  impact: {
    length: 0.3,
    render: (k) => {
      for (let i = 0; i < 4; i++) k.noise(i * 0.016 + k.rnd() * 0.01, { filter: "lowpass", freq: 1500 * k.wobble(0.25), q: 1.2, decay: 0.05, gain: 0.4 });
      k.tone(0, { type: "sine", freq: 170 * k.wobble(0.1), freqTo: 70, decay: 0.12, gain: 0.4 });
    },
  },
  // Shot whistling by and into the dirt.
  miss: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 4200, freqTo: 1800, q: 2.5, attack: 0.02, decay: 0.14, gain: 0.2 });
      for (let i = 0; i < 3; i++) k.noise(0.05 + i * 0.03 + k.rnd() * 0.01, { filter: "bandpass", freq: 900 * k.wobble(0.3), q: 1, decay: 0.03, gain: 0.22 });
    },
  },
  cues: {
    // The blast: a flat crack of powder, a deep boom under it, and the report rolling off.
    blast: {
      length: 1.3,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2000 * k.wobble(0.06), freqTo: 700, q: 0.7, decay: 0.11, gain: 0.9 });
        k.tone(0, { type: "sine", freq: 115 * k.wobble(0.05), freqTo: 38, attack: 0.002, decay: 0.3, gain: 0.85 });
        k.tone(0, { type: "triangle", freq: 260, freqTo: 90, decay: 0.09, gain: 0.25, cut: 1000 });
        k.noise(0.03, { filter: "lowpass", freq: 800, freqTo: 160, q: 0.6, attack: 0.02, decay: 0.75, gain: 0.4 });
      },
      play: { pitch: [-1, 1], reverb: -6 },
    },
    // The load rattling into the ground, all over the cone.
    patter: {
      length: 0.45,
      render: (k) => {
        for (let i = 0; i < 12; i++) k.noise(k.rnd() * 0.12 * (1 + i / 12), { filter: "bandpass", freq: 1000 + k.rnd() * 2400, q: 1.6, decay: 0.025, gain: 0.16 });
        k.noise(0.02, { filter: "lowpass", freq: 700, decay: 0.25, gain: 0.14 });
      },
      play: { gainDb: -5 },
    },
  },
});
