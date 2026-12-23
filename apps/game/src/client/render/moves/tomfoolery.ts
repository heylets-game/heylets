// Tomfoolery (Bard): clowning. A flourish and a puff of jester-coloured confetti, a flurry of silly notes looping in a
// playful arc to the enemy; over it a burst of confetti and streamers, a cartoon wobble ring and dizzy stars round its
// head. If it fails and falls Prone, a pratfall puff of dust; then a bubbling of bright notes and sparkles rises over
// each hero who laughs, as the fight tells it (the `laughed` event, heard through ctx.onEvent). In the dev toolbox,
// which tells no events, the whole 2-hex ring round the enemy is lit instead. About a second and a half.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { noteTexture } from "../fx/noteTexture";
import { defineMove } from "./types";

const MAGENTA = "#e879f9";
const YELLOW = "#ffd23f";
const TEAL = "#2dd4bf";
const JESTER = [MAGENTA, YELLOW, TEAL];
const FLIGHT = 0.5; // the notes' trip to the enemy
const LAUGH_RADIUS = 2.2; // two hexes, in world units

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2,
  play(ctx) {
    const foe = ctx.targets.find((t) => t.side === "enemy") ?? ctx.targets[0];
    // The enemy's own hex (ctx.aimedGround is its hex too when it was aimed at it), where its feet, the rings and the dust are.
    const at = (foe?.ground ?? ctx.aimedGround ?? ctx.areaCentre).clone();
    const from = ctx.caster.hand.clone();
    const fell = !!foe && (foe.outcome === "hit" || foe.outcome === "crit");
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));
    const headNow = () => foe?.head() ?? lift(at, 1.2);
    const side = new THREE.Vector3(-(at.z - from.z), 0, at.x - from.x);
    if (side.lengthSq() > 0.001) side.normalize();

    // 1. The flourish: jester confetti puffs from the Bard's hands and a ring of it round their feet.
    ctx.sound("slide");
    ctx.particles.emit({ shape: { kind: "sphere", at: from.clone(), radius: 0.2 }, texture: "confetti", blend: "normal", burst: 22, speed: [1, 2.6], gravity: 3, drag: 0.6, lifetime: [0.6, 1], size: [0.14, 0.1], color: JESTER, spin: [-8, 8], spread: Math.PI });
    ctx.particles.emit({ shape: { kind: "sphere", at: from.clone(), radius: 0.25 }, texture: "sparkle", burst: 8, speed: [0.4, 1.2], lifetime: [0.3, 0.5], size: [0.3, 0.05], color: [MAGENTA, "#ffffff"] });

    // 2. Silly notes loop to the enemy: a head that bounces and loops along the arc, shedding notes and sparkles.
    const pos = from.clone();
    let flying = true;
    const trail = ctx.particles.emit({ shape: { kind: "point", at: pos }, texture: noteTexture("pair"), blend: "normal", rate: 55, lifetime: [0.4, 0.7], size: [0.34, 0.2], color: JESTER, speed: [0.2, 0.8], spread: Math.PI, gravity: 1.5, spin: [-3, 3], opacity: [1, 0.8, 0], follow: () => (flying ? pos : null) });
    const glints = ctx.particles.emit({ shape: { kind: "point", at: pos }, texture: "sparkle", rate: 70, lifetime: [0.2, 0.4], size: [0.25, 0.03], color: [YELLOW, MAGENTA], spread: Math.PI, speed: [0, 0.5], follow: () => (flying ? pos : null) });
    ctx.every((_dt, age) => {
      const t = Math.min(age / FLIGHT, 1);
      // Toward the enemy's head as it is drawn now (the hex centre is below it, and a tall or small figure puts it elsewhere).
      const p = ctx.arc(from, headNow(), 0.9, t);
      const loop = Math.sin(t * Math.PI * 4) * 0.28 * Math.sin(t * Math.PI);
      pos.copy(p).addScaledVector(side, loop);
      pos.y += Math.cos(t * Math.PI * 4) * 0.22 * Math.sin(t * Math.PI) + Math.abs(Math.sin(t * Math.PI * 6)) * 0.12;
      if (t >= 1) {
        flying = false;
        trail.stop();
        glints.stop();
        return false;
      }
    });

    // 3. The gag lands: confetti and streamers, a wobbling ring, dizzy stars.
    ctx.after(FLIGHT, () => {
      ctx.sound("honk", at);
      ctx.strikeAll();
      const head = headNow();
      ctx.particles.emit({ shape: { kind: "sphere", at: head, radius: 0.25 }, texture: "confetti", blend: "normal", burst: 36, speed: [1.5, 3.5], gravity: 4, drag: 0.7, lifetime: [0.7, 1.2], size: [0.16, 0.1], color: JESTER, spin: [-10, 10], spread: Math.PI });
      ctx.particles.emit({ shape: { kind: "sphere", at: head, radius: 0.2 }, texture: "streak", burst: 14, speed: [2, 4], gravity: 3, drag: 0.8, lifetime: [0.5, 0.9], size: [0.12, 0.3], color: JESTER, spread: Math.PI });
      ctx.particles.emit({ shape: { kind: "sphere", at: head, radius: 0.3 }, texture: "glow", burst: 5, speed: [0.2, 0.8], lifetime: [0.25, 0.45], size: [0.7, 0.1], color: ["#ffffff", MAGENTA] });
      // A big cartoon wobble: rings that swell, shrink back and swell again.
      ctx.fx.ring(at, 1.3, MAGENTA, 0.45);
      ctx.after(0.14, () => ctx.fx.ring(at, 0.9, YELLOW, 0.4));
      ctx.after(0.28, () => ctx.fx.ring(at, 1.6, TEAL, 0.5));
      // Dizzy stars orbit the head for a moment.
      const orbit = new THREE.Vector3();
      let dizzy = true;
      const stars = ctx.particles.emit({ shape: { kind: "point", at: orbit }, texture: "sparkle", rate: 40, lifetime: [0.2, 0.3], size: [0.3, 0.1], color: [YELLOW, "#ffffff"], speed: [0, 0.2], follow: () => (dizzy ? orbit : null) });
      ctx.every((_dt, age) => {
        if (age > 1) {
          dizzy = false;
          stars.stop();
          return false;
        }
        const h = headNow();
        const a = age * 9;
        orbit.set(h.x + Math.cos(a) * 0.38, h.y + 0.22 + Math.sin(a * 2) * 0.04, h.z + Math.sin(a) * 0.38);
      });
    });

    // 4. It fails: it pratfalls in a puff of dust and stars, then the heroes round it laugh.
    if (fell) {
      ctx.after(FLIGHT + 0.12, () => {
        ctx.sound("boing", at);
        ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.1), radius: 0.4 }, texture: "smoke", blend: "normal", burst: 10, outward: [0.4, 1.4], rise: 0.6, lifetime: [0.4, 0.8], size: [0.3, 0.7], opacity: [0.8, 0.4, 0], color: ["#e8e0cf", "#a89f8c"], spin: [-1, 1] });
        ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.3), radius: 0.3 }, texture: "sparkle", burst: 8, outward: [0.5, 1.5], rise: 1.2, gravity: 3, lifetime: [0.35, 0.6], size: [0.28, 0.05], color: [YELLOW, "#ffffff"] });
      });
      // The heroes who laughed, as the fight tells it (a `laughed` event for this foe).
      const laughers: { by: string[] | null } = { by: null };
      if (ctx.told)
        ctx.onEvent((ev) => {
          if (ev.t === "laughed" && ev.at === foe?.id) {
            laughers.by = ev.by;
            return false;
          }
          if (ev.t === "used" || ev.t === "round") return false;
        });
      /** One laugh: notes and sparkles bubbling up from one spot, over `radius`. */
      const laugh = (where: THREE.Vector3, radius: number, scale: number) => {
        ctx.particles.emit({ shape: { kind: "disc", at: lift(where, 0.2), radius }, texture: noteTexture("single"), blend: "normal", burst: Math.round(22 * scale), rise: 1.6, gravity: -0.5, turbulence: 0.5, lifetime: [0.7, 1.1], size: [0.22, 0.3, 0.1], opacity: [0, 1, 0.8, 0], color: ["#fff6a8", "#ff9bf5", "#7ff5e3"], spin: [-1.5, 1.5] });
        ctx.particles.emit({ shape: { kind: "disc", at: lift(where, 0.3), radius }, texture: "sparkle", burst: Math.round(26 * scale), rise: 1.2, turbulence: 0.6, lifetime: [0.5, 1], size: [0.22, 0.04], color: [YELLOW, "#ffffff", MAGENTA] });
        ctx.particles.emit({ shape: { kind: "disc", at: lift(where, 0.1), radius }, texture: "bubble", burst: Math.round(10 * scale), rise: 0.9, lifetime: [0.6, 1], size: [0.14, 0.2], opacity: [0.8, 0.6, 0], color: ["#ffffff", TEAL] });
      };
      if (!ctx.told) {
        // No word of who laughed (the toolbox): everyone round the enemy, together, across the whole 2-hex area.
        ctx.after(FLIGHT + 0.5, () => {
          ctx.sound("giggle", at);
          ctx.sound("giggle", at, { delay: 0.12 });
          ctx.sound("giggle", at, { delay: 0.25 });
          laugh(at, LAUGH_RADIUS, 1);
        });
      } else {
        // Each hero who laughed, from over their own head, together; waits a little for the fight's word of them.
        ctx.every((_dt, age) => {
          if (age < FLIGHT + 0.5) return true;
          if (!laughers.by) return age < FLIGHT + 2.5;
          laughers.by.forEach((id, i) => {
            const head = ctx.renderer.unitAnchors(id)?.head;
            if (!head) return;
            const spot = head.clone();
            ctx.sound("giggle", { x: spot.x, z: spot.z }, { delay: i * 0.1 });
            laugh(new THREE.Vector3(spot.x, spot.y - 0.2, spot.z), 0.45, 0.45);
          });
          return false;
        });
      }
    }
  },
});

export const sounds = defineSounds({
  attack: {
    length: 0.35,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 3000, freqTo: 5000, q: 1, decay: 0.15, gain: 0.12 });
      k.tone(0.02, { type: "triangle", freq: 700 * k.wobble(0.04), freqTo: 1100, attack: 0.01, decay: 0.2, gain: 0.14 });
    },
  },
  impact: {
    length: 0.35,
    render: (k) => {
      k.tone(0, { type: "square", freq: 240 * k.wobble(0.05), freqTo: 200, attack: 0.005, decay: 0.28, gain: 0.16, cut: 1800 });
      k.tone(0, { type: "sawtooth", freq: 243, freqTo: 203, attack: 0.005, decay: 0.28, gain: 0.1, cut: 1800 });
    },
  },
  miss: {
    length: 0.3,
    render: (k) => {
      k.tone(0, { type: "triangle", freq: 600 * k.wobble(0.04), freqTo: 380, attack: 0.01, decay: 0.2, gain: 0.14 });
    },
  },
  cues: {
    // A slide-whistle up and then down.
    slide: {
      length: 0.7,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 380 * k.wobble(0.03), freqTo: 1500, attack: 0.02, decay: 0.34, gain: 0.2 });
        k.tone(0.3, { type: "sine", freq: 1500, freqTo: 520, attack: 0.01, decay: 0.34, gain: 0.18 });
      },
    },
    // A buzzy kazoo honk.
    honk: {
      length: 0.4,
      render: (k) => {
        k.tone(0, { type: "sawtooth", freq: 330 * k.wobble(0.04), freqTo: 290, attack: 0.01, decay: 0.28, gain: 0.2, cut: 2400 });
        k.tone(0, { type: "square", freq: 332, freqTo: 292, attack: 0.01, decay: 0.28, gain: 0.1, cut: 2000 });
      },
    },
    // A springy boing.
    boing: {
      length: 0.5,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 160 * k.wobble(0.04), freqTo: 520, attack: 0.005, decay: 0.12, gain: 0.25 });
        k.tone(0.12, { type: "sine", freq: 520, freqTo: 200, attack: 0.005, decay: 0.15, gain: 0.2 });
        k.tone(0.26, { type: "sine", freq: 200, freqTo: 380, attack: 0.005, decay: 0.15, gain: 0.14 });
      },
    },
    // Light giggly chirps.
    giggle: {
      length: 0.5,
      render: (k) => {
        for (let i = 0; i < 4; i++) k.tone(i * 0.09, { type: "triangle", freq: (900 + k.rnd() * 500) * k.wobble(0.05), freqTo: 1300 + k.rnd() * 500, attack: 0.005, decay: 0.07, gain: 0.1 });
      },
      play: { cooldown: 0.05 },
    },
  },
});
