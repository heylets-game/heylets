// Summon Seagulls (Druid): the Druid raises an arm and whistles, a gust of sea breeze swirls up round them with a few
// white feathers, and two gull silhouettes swoop in from high off-screen in curving dives, one to each of the two hexes
// (up to 3 off), flaring their wings to land in a puff of feathers and a ring of wind-blown dust. The fx birds are
// light meshes (fx/flyingGull.ts) and vanish at LAND, when the real summoned figures take over; the figures' own
// appearance time is not known to a move, so LAND (0.9 s) is a guess. This replaces the generic blessing; about 1.2 s.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { beatWings, createFlyingGull } from "../fx/flyingGull";
import { defineMove } from "./types";

const WHITE = "#f4f2ea";
const GREY = "#9aa3ad";
const UP = new THREE.Vector3(0, 1, 0);

const SWOOP = 0.25; // the gulls leave the sky
const LAND = 0.9; // they touch down and the real figures take over (a guess)
const STAGGER = 0.08;
const HEIGHT = 7;

export const move = defineMove({
  gesture: "cast",
  magic: true,
  strikes: "manual",
  lasts: 1.6,
  play(ctx) {
    const from = ctx.caster.ground.clone();
    const base = (ctx.summons[0]?.ground[0] ?? ctx.aimedGround ?? ctx.areaCentre).clone();
    // The two landing hexes: where the gulls landed (the fight's word of it), or those picked, or covered, else the aimed hex and the spot beside it.
    let spots: THREE.Vector3[] = ctx.summons.length >= 2 ? ctx.summons.slice(0, 2).map((g) => g.ground[0]!.clone()) : ctx.pickedGround.length >= 2 ? ctx.pickedGround.slice(0, 2).map((p) => p.clone()) : ctx.area.length >= 2 ? ctx.area.slice(0, 2).map((p) => p.clone()) : [];
    if (spots.length < 2) {
      const dir = base.clone().sub(from);
      dir.y = 0;
      const side = dir.lengthSq() > 0.01 ? new THREE.Vector3(-dir.z, 0, dir.x).normalize() : new THREE.Vector3(1, 0, 0);
      spots = [base.clone().addScaledVector(side, -0.8), base.clone().addScaledVector(side, 0.8)];
    }
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));

    // The whistle, and the breeze swirling up round the Druid with a few feathers.
    ctx.sound("whistle", from);
    ctx.sound("whoosh", from, { delay: 0.1 });
    ctx.particles.emit({ shape: { kind: "ring", at: lift(from, 0.15), radius: 0.7, width: 0.2 }, texture: "smoke", blend: "normal", burst: 0, rate: 40, duration: 0.4, rise: 1.6, swirl: { speed: 6, pull: 0 }, lifetime: [0.4, 0.7], size: [0.2, 0.5], color: [WHITE, GREY], opacity: [0.3, 0] });
    ctx.particles.emit({ shape: { kind: "ring", at: lift(from, 0.2), radius: 0.6, width: 0.2 }, texture: "streak", burst: 0, rate: 30, duration: 0.4, rise: 2, swirl: { speed: 7, pull: 0 }, lifetime: [0.3, 0.5], size: [0.3, 0.1], color: [WHITE, WHITE], opacity: [0.7, 0] });
    ctx.particles.emit({ shape: { kind: "body", feet: from, height: 1.4, radius: 0.6 }, texture: "feather", blend: "normal", burst: 7, rise: 2, speed: [0.5, 1.5], spread: Math.PI, turbulence: 1, lifetime: [0.7, 1.1], size: [0.2, 0.15], color: [WHITE, GREY] });
    ctx.fx.ring(from, 1.2, WHITE, 0.4);

    // Each gull: a curving dive from high off to one side, wings beating, then flared to land.
    spots.forEach((spot, i) => {
      const lean = i === 0 ? -1 : 1;
      const dir = spot.clone().sub(from);
      dir.y = 0;
      if (dir.lengthSq() < 0.01) dir.set(0, 0, 1);
      dir.normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x);
      const start = spot.clone().addScaledVector(dir, 3.5).addScaledVector(side, lean * 5);
      start.y += HEIGHT;
      const ctrl = spot.clone().addScaledVector(dir, 3).addScaledVector(side, -lean * 2.5);
      ctrl.y += 1.2;
      const end = lift(spot, 0.15);
      const t0 = SWOOP + i * STAGGER;
      const dur = LAND - t0;
      const gull = createFlyingGull(1.5, { white: WHITE, grey: GREY });
      gull.group.visible = false;
      ctx.add(gull.group);
      const prev = start.clone();
      let landed = false;
      const pos = new THREE.Vector3();
      const ahead = new THREE.Vector3();
      const at = (u: number, out: THREE.Vector3) => {
        const a = 1 - u;
        return out.set(0, 0, 0).addScaledVector(start, a * a).addScaledVector(ctrl, 2 * a * u).addScaledVector(end, u * u);
      };
      ctx.sound("cry", start.clone().lerp(spot, 0.4), { delay: t0 + 0.05 });
      ctx.after(t0, () => ctx.sound("cry", spot, { delay: 0.25 + i * 0.1 }));
      ctx.every((_dt, age) => {
        if (age < t0) return true;
        if (landed) return false;
        const u = Math.min(1, (age - t0) / dur);
        gull.group.visible = true;
        at(u, pos);
        gull.group.position.copy(pos);
        at(Math.min(1, u + 0.04), ahead);
        if (ahead.distanceToSquared(pos) > 1e-6) gull.group.lookAt(ahead);
        // Wings beat in the dive, then flare wide and up as it lands, the beat hard.
        const flare = THREE.MathUtils.smoothstep(u, 0.7, 1);
        beatWings(gull.wings, { t: age, rate: 20 + flare * 6, depth: 0.5 + flare * 0.5, hold: 0.15 + flare * 0.5, sweep: -0.1 * flare, glide: (1 - flare) * 0.55, whip: 0.6 });
        gull.group.rotation.x -= flare * 0.5; // nose up to land
        if (u >= 1) {
          landed = true;
          gull.group.visible = false;
          // Touchdown: a puff of feathers and a ring of wind-blown dust, the real figure there now.
          ctx.fx.ring(spot, 1.1, WHITE, 0.4);
          ctx.particles.emit({ shape: { kind: "disc", at: lift(spot, 0.1), radius: 0.3 }, texture: "feather", blend: "normal", burst: 9, direction: UP, spread: 1.1, speed: [1.2, 2.8], gravity: 2, drag: 1, turbulence: 1, lifetime: [0.7, 1.1], size: [0.2, 0.14], color: [WHITE, GREY] });
          ctx.particles.emit({ shape: { kind: "ring", at: lift(spot, 0.08), radius: 0.35, width: 0.15 }, texture: "smoke", blend: "normal", burst: 14, outward: [1.5, 3], lifetime: [0.4, 0.7], size: [0.25, 0.55], color: ["#e7dfcc", "#cfc6b0"], opacity: [0.4, 0] });
          ctx.particles.emit({ shape: { kind: "ring", at: lift(spot, 0.06), radius: 0.4, width: 0.1 }, texture: "streak", burst: 10, flat: true, outward: [2, 4], lifetime: [0.3, 0.5], size: [0.3, 0.06], color: [WHITE, WHITE], opacity: [0.6, 0] });
          ctx.sound("flaps", spot);
          ctx.remove(gull.group);
          gull.dispose();
          return false;
        }
        return true;
      });
      // If cut short, the mesh is dropped with the move; free it then too.
      ctx.after(LAND + 0.1, () => {
        if (!landed) {
          landed = true;
          ctx.remove(gull.group);
          gull.dispose();
        }
      });
    });

    ctx.after(LAND + 0.4, () => ctx.strikeAll());
  },
});

export const sounds = defineSounds({
  attack: {
    // A short sharp whistle, rising then dipping.
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 1900, freqTo: 2700, attack: 0.02, decay: 0.12, gain: 0.22 });
      k.tone(0.14, { type: "sine", freq: 2700, freqTo: 2300, attack: 0.01, decay: 0.16, gain: 0.2 });
      k.noise(0, { filter: "highpass", freq: 5000, decay: 0.08, gain: 0.05 });
    },
  },
  cues: {
    whistle: {
      length: 0.5,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 2000, freqTo: 2800, attack: 0.02, decay: 0.12, gain: 0.2 });
        k.tone(0.14, { type: "sine", freq: 2800, freqTo: 2400, attack: 0.01, decay: 0.15, gain: 0.18 });
      },
    },
    // A breezy whoosh.
    whoosh: {
      length: 0.9,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 500, freqTo: 1800, q: 0.8, attack: 0.25, decay: 0.45, gain: 0.35 });
        k.noise(0.1, { filter: "highpass", freq: 3500, attack: 0.2, decay: 0.4, gain: 0.08 });
      },
    },
    // A squawky gull cry: a falling glide, nasal, with a quick second note.
    cry: {
      length: 0.7,
      render: (k) => {
        const f = 1900 * k.wobble(0.1);
        k.tone(0, { type: "sawtooth", freq: f, freqTo: f * 0.55, attack: 0.02, decay: 0.28, gain: 0.1 });
        k.tone(0, { type: "square", freq: f * 2, freqTo: f * 1.1, attack: 0.02, decay: 0.2, gain: 0.04 });
        k.noise(0, { filter: "bandpass", freq: 2400, q: 4, attack: 0.02, decay: 0.25, gain: 0.08 });
        k.tone(0.3, { type: "sawtooth", freq: f * 0.9, freqTo: f * 0.5, attack: 0.02, decay: 0.2, gain: 0.08 });
      },
    },
    // Soft wing flaps as they land.
    flaps: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 5; i++) k.noise(0.07 * i, { filter: "lowpass", freq: 900 - i * 80, decay: 0.07, gain: 0.2 - i * 0.025 });
      },
    },
  },
});
