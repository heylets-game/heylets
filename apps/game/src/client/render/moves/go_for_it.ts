// Go for it! (Bard): a rousing cheer. The Bard throws up a fist and a fanfare of golden notes shoots off like a rocket
// along a fast rising arc to the ally, trailing sparkles; over the ally it bursts like a small firework (a starburst
// of gold and white sparks and notes that drift down), a quick upward chevron flare of light rises through them (the
// energy for next turn), and a short pulse of gold rings their feet. Quick and explosive (about a second), where
// Imbue Vigor is a slow warm infusion. Nothing here lasts: Vigor is not given a look of its own yet.
import * as THREE from "three";
import { defineSounds, type SynthKit } from "../../audio/moveSounds";
import { defineMove } from "./types";

const GOLD = "#ffcf5a";
const WHITE = "#ffffff";
const PALE = "#fff3c4";

const FLIGHT = 0.4;

/** A flat upward chevron (a "^"), thick, about 0.5 wide, lying in the x/y plane. */
function chevronGeometry(): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.25, -0.1);
  s.lineTo(0, 0.12);
  s.lineTo(0.25, -0.1);
  s.lineTo(0.25, -0.2);
  s.lineTo(0, 0.02);
  s.lineTo(-0.25, -0.2);
  s.closePath();
  return new THREE.ShapeGeometry(s);
}

export const move = defineMove({
  gesture: "cast",
  magic: false,
  strikes: "manual",
  lasts: 1.5,
  play(ctx) {
    const target = ctx.targets[0];
    const from = ctx.caster.hand.clone();
    const to = target ? target.chest.clone() : ctx.aimedGround ? ctx.aimedGround.clone().add(new THREE.Vector3(0, 1, 0)) : from.clone().add(new THREE.Vector3(0, 1.5, 0));
    const feet = target ? target.ground.clone() : to.clone().setY(to.y - 1);
    const dist = Math.max(from.distanceTo(to), 0.5);
    const arcHeight = 1.4 + Math.min(dist, 6) * 0.25; // a steep rocket arc

    // 1. The fist goes up: a gold flare at the hand and notes thrown off it.
    ctx.sound("launch", from);
    ctx.fx.flash(from, PALE, 1);
    ctx.particles.emit({ shape: { kind: "point", at: from.clone() }, texture: "pixels", burst: 6, direction: new THREE.Vector3(0, 1, 0), spread: 0.9, speed: [1.5, 3], gravity: 3, lifetime: [0.3, 0.5], size: [0.16, 0.05], color: [GOLD, WHITE] });

    // 2. The rocket: a bright head running the arc, leaving sparkles and notes behind.
    const head = ctx.add(new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: PALE, transparent: true, opacity: 0.95 })));
    head.position.copy(from);
    let flying = true;
    let burst = false;
    const chevrons: THREE.Mesh[] = [];
    const chevGeo = chevronGeometry();
    const chevMat = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });

    ctx.every((_dt, age) => {
      if (!flying) return false;
      const t = Math.min(1, age / FLIGHT);
      const e = 1 - (1 - t) * (1 - t); // fast off the hand, a hair slower at the end
      const at = ctx.arc(from, to, arcHeight, e);
      head.position.copy(at);
      ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.06 }, texture: "sparkle", burst: 2, speed: [0.2, 0.9], spread: Math.PI, gravity: 1.5, lifetime: [0.25, 0.5], size: [0.16, 0.02], color: [WHITE, GOLD] });
      ctx.particles.emit({ shape: { kind: "sphere", at: at.clone(), radius: 0.05 }, texture: "glow", burst: 1, speed: [0, 0.2], lifetime: [0.2, 0.35], size: [0.3, 0.06], color: [GOLD, "#ff9a3a"], opacity: [0, 0.6, 0] });
      if (Math.random() < 0.35) ctx.particles.emit({ shape: { kind: "point", at: at.clone() }, texture: "pixels", burst: 1, speed: [0.2, 0.6], rise: 0.4, lifetime: [0.4, 0.6], size: [0.18, 0.08], color: [GOLD, PALE] });
      if (t >= 1) {
        flying = false;
        ctx.remove(head);
        head.geometry.dispose();
        (head.material as THREE.Material).dispose();
      }
    });

    // 3. The burst over the ally: a starburst, the chevrons, a foot pulse.
    ctx.after(FLIGHT, () => {
      burst = true;
      ctx.sound("pop", to);
      ctx.fx.flash(to, WHITE, 1.6);
      ctx.fx.ring(to.clone(), 0.8, GOLD, 0.35);
      ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "sparkle", burst: 34, spread: Math.PI, speed: [1.5, 4.2], drag: 1.4, gravity: 2.2, lifetime: [0.6, 1.0], size: [0.22, 0.02], color: [WHITE, GOLD, "#ff9a3a"] });
      ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "pixels", burst: 14, spread: Math.PI, speed: [1, 3], drag: 1, gravity: 3, lifetime: [0.7, 1.1], size: [0.2, 0.08], color: [GOLD, PALE] });
      ctx.particles.emit({ shape: { kind: "point", at: to.clone() }, texture: "glow", burst: 4, speed: [0, 0.4], lifetime: [0.3, 0.5], size: [0.8, 1.6], color: [PALE, GOLD], opacity: [0.8, 0] });
      ctx.fx.ring(feet, 1.1, GOLD, 0.45);
      ctx.particles.emit({ shape: { kind: "ring", at: feet.clone(), radius: 0.6 }, texture: "sparkle", burst: 14, direction: new THREE.Vector3(0, 1, 0), spread: 0.3, speed: [0.6, 1.6], lifetime: [0.4, 0.7], size: [0.16, 0.03], color: [GOLD, WHITE] });
      for (let i = 0; i < 3; i++) {
        const c = new THREE.Mesh(chevGeo, chevMat.clone());
        c.visible = false;
        ctx.add(c);
        chevrons.push(c);
      }
      ctx.strikeAll();
    });

    // The chevrons rise one after another through the ally's body, each fading as it climbs.
    const baseY = feet.y;
    ctx.every((_dt, age) => {
      if (!burst) return;
      const a = age - FLIGHT;
      let live = false;
      chevrons.forEach((c, i) => {
        const u = (a - i * 0.09) / 0.5;
        if (u < 0 || u > 1) {
          c.visible = u >= 0 && u <= 1;
          return;
        }
        live = true;
        c.visible = true;
        c.position.set(to.x, baseY + 0.2 + u * 1.5, to.z);
        const eye = ctx.camera();
        c.lookAt(eye.x, c.position.y, eye.z); // faces the camera, so it always reads flat on to the viewer
        (c.material as THREE.MeshBasicMaterial).opacity = Math.sin(Math.PI * Math.min(1, u * 1.3)) * 0.85;
        c.scale.setScalar(0.9 + u * 0.4);
      });
      if (!live && a > 0.5 + 0.09 * 3) {
        for (const c of chevrons) {
          ctx.remove(c);
          (c.material as THREE.Material).dispose();
        }
        chevrons.length = 0;
        chevGeo.dispose();
        chevMat.dispose();
        return false;
      }
    });

    return () => {
      if (flying) {
        head.geometry.dispose();
        (head.material as THREE.Material).dispose();
      }
      for (const c of chevrons) (c.material as THREE.Material).dispose();
      chevGeo.dispose();
      chevMat.dispose();
    };
  },
});

// A short bright brass-like fanfare (three quick rising notes), a firework whistle as it flies, a crackling pop.
function brass(k: SynthKit, at: number, freq: number, len: number, gain: number) {
  k.tone(at, { type: "sawtooth", freq: freq * 0.97, freqTo: freq, attack: 0.012, decay: len, gain: gain * 0.6 });
  k.tone(at, { type: "square", freq: freq * 2.003, attack: 0.012, decay: len * 0.8, gain: gain * 0.25 });
  k.noise(at, { filter: "bandpass", freq: freq * 3, q: 1.2, attack: 0.005, decay: 0.05, gain: gain * 0.3 });
}

export const sounds = defineSounds({
  attack: {
    length: 0.55,
    render: (k) => {
      const f = 392 * k.wobble(0.015); // G4, then up a third and a fifth
      brass(k, 0, f, 0.12, 0.16);
      brass(k, 0.1, f * 1.26, 0.12, 0.16);
      brass(k, 0.2, f * 1.5, 0.28, 0.2);
    },
  },
  cues: {
    launch: {
      length: 0.6,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 900 * k.wobble(0.04), freqTo: 3200, attack: 0.02, decay: 0.38, gain: 0.1 });
        k.noise(0, { filter: "bandpass", freq: 2200, freqTo: 5200, q: 3, attack: 0.03, decay: 0.35, gain: 0.07 });
      },
    },
    pop: {
      length: 1,
      render: (k) => {
        k.noise(0, { filter: "lowpass", freq: 1400, decay: 0.12, gain: 0.3 });
        k.tone(0, { type: "sine", freq: 220 * k.wobble(0.05), freqTo: 70, attack: 0.003, decay: 0.15, gain: 0.25 });
        for (let i = 0; i < 9; i++) k.noise(0.03 + i * 0.045 + k.rnd() * 0.03, { filter: "highpass", freq: 3500 + k.rnd() * 3000, attack: 0.002, decay: 0.03 + k.rnd() * 0.03, gain: 0.1 });
        for (let i = 0; i < 3; i++) k.tone(0.05 + i * 0.07, { type: "sine", freq: (1700 + i * 450) * k.wobble(0.04), attack: 0.004, decay: 0.3, gain: 0.05 });
      },
    },
  },
});
