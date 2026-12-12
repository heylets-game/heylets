// Bait and Switch (Rogue): sleight of hand. A puff of violet-grey smoke goes up at each end with cards fluttering and
// a couple of coins spinning out of it; two ghostly violet afterimages cross between the two spots along a low arc as
// the swap happens; at the arrival a twirl of smoke and a card snapping into place, and over an enemy's head a
// mocking scatter of cards as the Rogue pops up beside them. About a second.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const VIOLET = "#a78bfa";
const SMOKE = ["#d8d2ea", "#8b84a3", "#4a4560"];
const CREAM = "#f6ecd0";
const GOLD = "#ffd23f";
const SWAP_AT = 0.2; // the afterimages set off
const SWAP_FOR = 0.4; // and cross
const END = 1.0;

interface Piece {
  obj: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  born: number;
  life: number;
  gravity: number;
}

export const move = defineMove({
  // The swap is the rules' own and starts at once, so the sleight begins with it.
  gesture: "none",
  strikes: "manual",
  lasts: 1.6,
  play(ctx) {
    const lift = (v: THREE.Vector3, y: number) => v.clone().add(new THREE.Vector3(0, y, 0));
    const other = ctx.targets.find((t) => t.id !== ctx.caster.id);
    const foe = other?.side === "enemy";
    const a = ctx.caster.ground.clone();
    const aimed = (ctx.aimedGround ?? other?.ground ?? a).clone();
    // Where the Rogue ends: the ally's hex, or the hex beside the enemy (read off the figure once it has moved, else a hex short of them).
    const dest = (): THREE.Vector3 => {
      const now = ctx.caster.feet();
      if (now && now.distanceTo(a) > 0.6) return now.clone();
      if (!foe) return aimed.clone();
      const toward = a.clone().sub(aimed).setY(0);
      return aimed.clone().add(toward.lengthSq() > 0.01 ? toward.normalize().multiplyScalar(1.1) : new THREE.Vector3(1.1, 0, 0));
    };
    const b = aimed.clone(); // the far end: the other unit's spot
    const arrive = dest();

    // Cards: cream quads with a red or black pip, shared geometry.
    const cardGeo = new THREE.PlaneGeometry(0.17, 0.24);
    const pipGeo = new THREE.PlaneGeometry(0.06, 0.06);
    const cardMat = new THREE.MeshBasicMaterial({ color: CREAM, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const redMat = new THREE.MeshBasicMaterial({ color: "#d63a3a", side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const blackMat = new THREE.MeshBasicMaterial({ color: "#1c1a24", side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const coinGeo = new THREE.CircleGeometry(0.07, 14);
    const coinMat = new THREE.MeshBasicMaterial({ color: GOLD, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const pieces: Piece[] = [];
    const mats = [cardMat, redMat, blackMat, coinMat];

    const card = (at: THREE.Vector3, vel: THREE.Vector3, life: number, delay = 0) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(cardGeo, cardMat));
      const pip = new THREE.Mesh(pipGeo, Math.random() < 0.5 ? redMat : blackMat);
      pip.rotation.z = Math.PI / 4;
      pip.position.z = 0.002;
      g.add(pip);
      g.position.copy(at);
      g.visible = false;
      ctx.add(g);
      pieces.push({ obj: g, vel, spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12), born: delay, life, gravity: 4 });
    };
    const coin = (at: THREE.Vector3, delay = 0) => {
      const m = new THREE.Mesh(coinGeo, coinMat);
      m.position.copy(at);
      m.visible = false;
      ctx.add(m);
      pieces.push({ obj: m, vel: new THREE.Vector3((Math.random() - 0.5) * 1.6, 2.6 + Math.random(), (Math.random() - 0.5) * 1.6), spin: new THREE.Vector3(14, 3, 0), born: delay, life: 0.7, gravity: 9 });
    };

    // A puff of smoke with cards and coins thrown out of it.
    const puff = (at: THREE.Vector3, delay: number, cards: number, coins: number) => {
      const p = lift(at, 0.5);
      ctx.after(delay, () => {
        ctx.particles.emit({ shape: { kind: "disc", at: lift(at, 0.1), radius: 0.35 }, texture: "smoke", blend: "normal", burst: 14, outward: [0.2, 1.1], rise: 1.1, lifetime: [0.5, 0.9], size: [0.3, 0.8], opacity: [0.85, 0.5, 0], color: SMOKE, spin: [-1.5, 1.5], turbulence: 0.6 });
        ctx.particles.emit({ shape: { kind: "sphere", at: p, radius: 0.3 }, texture: "glow", burst: 6, speed: [0.3, 1], lifetime: [0.25, 0.45], size: [0.35, 0.05], color: [VIOLET, "#ffffff"] });
      });
      for (let i = 0; i < cards; i++) {
        const ang = (i / cards) * Math.PI * 2 + Math.random();
        card(p, new THREE.Vector3(Math.cos(ang) * (0.9 + Math.random()), 2 + Math.random() * 1.4, Math.sin(ang) * (0.9 + Math.random())), 0.8, delay + i * 0.025);
      }
      for (let i = 0; i < coins; i++) coin(p, delay + 0.04 * i);
    };

    // 1. Smoke at both ends, together.
    ctx.sound("poof", a);
    ctx.sound("poof", b, { delay: 0.03 });
    ctx.sound("shuffle", a, { delay: 0.02 });
    puff(a, 0, 5, 2);
    puff(b, 0, 5, 2);

    // 2. Two afterimages cross on a low arc, one each way, shifted to either side so they do not pass through each other.
    const side = new THREE.Vector3(-(b.z - a.z), 0, b.x - a.x);
    if (side.lengthSq() > 0.001) side.normalize().multiplyScalar(0.35);
    const lane = (from: THREE.Vector3, to: THREE.Vector3, sgn: number) => (t: number) => ctx.arc(lift(from, 0.9), lift(to, 0.9), 0.45, t).add(side.clone().multiplyScalar(sgn * Math.sin(t * Math.PI)));
    const lanes = [lane(a, b, 1), lane(b, a, -1)];
    const heads = lanes.map((l) => l(0));
    let crossing = false;
    const ghosts = heads.map((h, i) =>
      ctx.particles.emit({ shape: { kind: "point", at: h.clone() }, texture: i ? "glow" : "streak", rate: 90, lifetime: [0.2, 0.35], size: [0.4, 0.08], color: [VIOLET, "#6d4fd6", "#3b2a7a"], opacity: [0.7, 0.35, 0], spread: 0.3, speed: [0, 0.3], follow: () => (crossing ? heads[i]! : null) }),
    );
    ctx.after(SWAP_AT, () => {
      crossing = true;
      ctx.sound("swish", a);
    });

    // 3. The arrival: smoke twirls, a card snaps into place, a wink of light; over an enemy, cards in mockery.
    let landed = false;
    ctx.after(SWAP_AT + SWAP_FOR, () => {
      landed = true;
      for (const g of ghosts) g.stop();
      const to = ctx.caster.feet() ?? arrive;
      ctx.sound("snap", to);
      ctx.sound("ting", to, { delay: 0.12 });
      ctx.particles.emit({ shape: { kind: "ring", at: lift(to, 0.15), radius: 0.5 }, texture: "smoke", blend: "normal", burst: 10, swirl: { speed: 5, pull: 0.3 }, rise: 0.8, lifetime: [0.4, 0.7], size: [0.25, 0.5], opacity: [0.7, 0.4, 0], color: SMOKE });
      ctx.particles.emit({ shape: { kind: "point", at: lift(to, 1.0) }, texture: "sparkle", burst: 8, spread: Math.PI, speed: [0.5, 1.6], lifetime: [0.3, 0.6], size: [0.22, 0.03], color: ["#ffffff", VIOLET] });
      ctx.fx.flash(lift(to, 1.0), VIOLET, 1.1);
      ctx.fx.ring(to, 0.9, VIOLET, 0.35);
      // the card that snaps into place: dropped from above onto the Rogue's spot, upright and still
      card(lift(to, 1.7), new THREE.Vector3(0, -3.2, 0), 0.35);
      coin(lift(to, 0.8), 0.05);
      if (foe) {
        const over = other?.head() ?? lift(aimed, 1.8);
        ctx.sound("shuffle", over, { delay: 0.05 });
        ctx.particles.emit({ shape: { kind: "point", at: lift(over, 0.3) }, texture: "confetti", burst: 18, spread: Math.PI, speed: [1, 2.6], gravity: 3, drag: 0.8, lifetime: [0.6, 1], size: [0.14, 0.1], color: [CREAM, "#d63a3a", VIOLET], spin: [-8, 8] });
        for (let i = 0; i < 5; i++) {
          const ang = Math.random() * Math.PI * 2;
          card(lift(over, 0.2), new THREE.Vector3(Math.cos(ang) * 1.4, 2.2 + Math.random(), Math.sin(ang) * 1.4), 0.7, i * 0.03);
        }
      }
      ctx.strikeAll();
    });

    ctx.every((dt, age) => {
      if (crossing && !landed) {
        const t = Math.min(1, (age - SWAP_AT) / SWAP_FOR);
        const e = t * t * (3 - 2 * t);
        heads[0]!.copy(lanes[0]!(e));
        heads[1]!.copy(lanes[1]!(e));
      }
      for (const p of pieces) {
        const t = age - p.born;
        if (t < 0) continue;
        if (t >= p.life) {
          p.obj.visible = false;
          continue;
        }
        p.obj.visible = true;
        p.vel.y -= p.gravity * dt;
        p.obj.position.addScaledVector(p.vel, dt);
        p.vel.multiplyScalar(1 - Math.min(1, dt * 1.5));
        p.obj.rotation.x += p.spin.x * dt;
        p.obj.rotation.y += p.spin.y * dt;
        p.obj.rotation.z += p.spin.z * dt;
        const fade = Math.min(1, (p.life - t) / 0.2);
        p.obj.scale.setScalar(Math.max(0.01, fade));
      }
      return age < END;
    });

    return () => {
      cardGeo.dispose();
      pipGeo.dispose();
      coinGeo.dispose();
      for (const m of mats) m.dispose();
      for (const g of ghosts) g.dispose();
    };
  },
});

export const sounds = defineSounds({
  impact: { length: 0.25, render: (k) => k.noise(0, { filter: "bandpass", freq: 1400 * k.wobble(0.15), decay: 0.12, gain: 0.2 }) },
  cues: {
    // A soft "poof" of smoke: a low puff of noise with a dull thump under it.
    poof: {
      length: 0.5,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 1400 * k.wobble(0.1), freqTo: 300, attack: 0.01, decay: 0.3, gain: 0.4 });
        k.tone(0, { type: "sine", freq: 120 * k.wobble(0.05), freqTo: 55, decay: 0.2, gain: 0.25 });
      },
      play: { reverb: 0.25 },
    },
    // A riffling shuffle: a quick run of tiny paper clicks.
    shuffle: {
      length: 0.6,
      render: (k) => {
        for (let i = 0; i < 14; i++) k.noise(0.03 + i * 0.026, { filter: "highpass", freq: 3800 + k.rnd() * 2500, decay: 0.025, gain: 0.12 + k.rnd() * 0.06 });
      },
      play: { gainDb: -3 },
    },
    // A sly swish crossing from one ear to the other.
    swish: {
      length: 0.6,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 700, freqTo: 3200, q: 1.5, attack: 0.15, decay: 0.3, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 400, freqTo: 900, attack: 0.15, decay: 0.3, gain: 0.05 });
      },
      play: { reverb: 0.3 },
    },
    // A card slapped into place: a sharp little clack.
    snap: {
      length: 0.3,
      render: (k) => {
        k.noise(0, { filter: "bandpass", freq: 2600 * k.wobble(0.1), q: 2, decay: 0.05, gain: 0.35 });
        k.tone(0, { type: "triangle", freq: 330, freqTo: 180, decay: 0.07, gain: 0.12 });
      },
    },
    // A coin's "ting".
    ting: {
      length: 0.9,
      render: (k) => {
        const f = 2637 * k.wobble(0.01);
        k.tone(0, { type: "sine", freq: f, decay: 0.6, gain: 0.16 });
        k.tone(0, { type: "sine", freq: f * 2.76, decay: 0.2, gain: 0.05 });
      },
      play: { reverb: 0.4, gainDb: -3 },
    },
  },
});
