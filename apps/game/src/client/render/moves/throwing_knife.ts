// Throwing Knife (Rogue): a flick of the wrist and a small steel knife (blade, dark wrapped grip) flies end over end
// along a flat, fast arc, a thin silver streak behind it and a glint off the blade each spin. On a hit it thunks into
// the target with a spray of steel sparks and a short slash across them, stays stuck a moment, then vanishes in a
// glint (no blood: Bleeding has its own look). On a miss or a save it whistles past and clatters to the ground behind
// them, skidding in sparks. About half a second all told.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const STEEL = "#dfe9ff";
const WHITE = "#ffffff";
const GRIP = "#2b2118";
const SPIN = 34; // radians a second, end over end

/** A small low-poly knife lying along +x, its point toward +x, its middle at the origin. */
const makeKnife = () => {
  const blade = new THREE.Shape();
  blade.moveTo(-0.02, -0.035);
  blade.lineTo(0.17, -0.035);
  blade.lineTo(0.27, 0);
  blade.lineTo(0.17, 0.035);
  blade.lineTo(-0.02, 0.035);
  blade.closePath();
  const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.012, bevelEnabled: false });
  bladeGeo.translate(0, 0, -0.006);
  const gripGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.15, 6);
  gripGeo.rotateZ(Math.PI / 2);
  gripGeo.translate(-0.095, 0, 0);
  const guardGeo = new THREE.BoxGeometry(0.014, 0.085, 0.03);
  guardGeo.translate(-0.02, 0, 0);
  const bladeMat = new THREE.MeshBasicMaterial({ color: STEEL });
  const gripMat = new THREE.MeshBasicMaterial({ color: GRIP });
  const guardMat = new THREE.MeshBasicMaterial({ color: "#8c97a8" });
  const knife = new THREE.Group();
  knife.add(new THREE.Mesh(bladeGeo, bladeMat), new THREE.Mesh(gripGeo, gripMat), new THREE.Mesh(guardGeo, guardMat));
  knife.scale.setScalar(1.5);
  return { knife, dispose: () => { bladeGeo.dispose(); gripGeo.dispose(); guardGeo.dispose(); bladeMat.dispose(); gripMat.dispose(); guardMat.dispose(); } };
};

export const move = defineMove({
  gesture: "cast",
  flight: "flat",
  magic: false,
  strikes: "manual",
  lasts: 1.2,
  play(ctx) {
    const up = new THREE.Vector3(0, 1, 0);
    const foe = ctx.targets[0] ?? null;
    const from = ctx.caster.hand.clone();
    const to = (foe?.chest ?? (ctx.aimedGround ? ctx.aimedGround.clone().add(new THREE.Vector3(0, 0.8, 0)) : ctx.areaCentre.clone().add(new THREE.Vector3(0, 0.8, 0)))).clone();
    const hit = !!foe && foe.outcome !== "missed" && foe.outcome !== "saved";
    const dir = to.clone().sub(from);
    const dist = dir.length() || 1;
    dir.normalize();
    const flat = new THREE.Vector3(dir.x, 0, dir.z);
    if (flat.lengthSq() < 1e-4) flat.copy(ctx.facing);
    flat.normalize();
    const T = Math.min(0.34, Math.max(0.18, 0.12 + 0.03 * dist)); // flight time

    const { knife, dispose } = makeKnife();
    const carrier = new THREE.Group(); // faces the flight; the knife inside spins end over end
    const spinner = new THREE.Group();
    spinner.add(knife);
    carrier.add(spinner);
    carrier.rotation.y = Math.atan2(-flat.z, flat.x);
    carrier.position.copy(from);
    ctx.add(carrier);

    const at = from.clone();
    let phase: "fly" | "stuck" | "skid" | "gone" = "fly";
    let phaseAge = 0;
    let glintPhase = 0;
    const missEnd = to.clone().addScaledVector(flat, 1.6);
    missEnd.y = (ctx.hexPoint(foe?.hex ?? ctx.covered[0] ?? ctx.caster.hex).y) + 0.05;
    const MISS_T = T * 1.5;
    let stuckAngle = 0;

    // The thin silver motion streak and glints that ride the knife.
    const trail = ctx.particles.emit({ shape: { kind: "point", at: from.clone() }, texture: "streak", rate: 90, speed: [0, 0.1], lifetime: [0.12, 0.2], size: [0.4, 0.02], color: [WHITE, STEEL], opacity: [0.8, 0], angle: Math.atan2(flat.z, flat.x), follow: () => at });
    const glints = ctx.particles.emit({ shape: { kind: "point", at: from.clone() }, texture: "sparkle", rate: 0, follow: () => at });

    ctx.sound("whirr", from);
    ctx.fx.flash(from.clone(), WHITE, 0.6);

    const stick = () => {
      phase = "stuck";
      phaseAge = 0;
      trail.stop();
      stuckAngle = 0.5 + Math.random() * 0.3;
      ctx.strikeAll();
      // A sharp spray of sparks off the blade, a short slash across them, a puff of steel light.
      const p = to.clone();
      ctx.fx.flash(p, STEEL, 1.5);
      ctx.particles.emit({ shape: { kind: "point", at: p.clone() }, texture: "streak", burst: 18, speed: [2, 6], direction: dir.clone().negate().add(up.clone().multiplyScalar(0.4)).normalize(), spread: 1.1, gravity: 9, lifetime: [0.15, 0.35], size: [0.2, 0.02], color: [WHITE, STEEL, "#8aa0c0"] });
      ctx.particles.emit({ shape: { kind: "point", at: p.clone() }, texture: "sparkle", burst: 8, speed: [0.5, 2], spread: Math.PI, gravity: 3, lifetime: [0.2, 0.4], size: [0.14, 0.02], color: [WHITE, STEEL] });
      ctx.particles.emit({ shape: { kind: "point", at: p.clone() }, texture: "streak", burst: 2, speed: [0, 0.1], lifetime: [0.14, 0.2], size: [1.3, 0.05], color: [WHITE, STEEL], angle: -0.7, opacity: [1, 0] });
      ctx.particles.emit({ shape: { kind: "point", at: p.clone() }, texture: "glow", burst: 1, lifetime: [0.12, 0.2], size: [0.3, 0.9], color: [WHITE, STEEL], opacity: [0.8, 0] });
    };

    const skid = () => {
      phase = "skid";
      phaseAge = 0;
      trail.stop();
      ctx.strikeAll(); // the miss's own whistle, from the target
      ctx.sound("clatter", missEnd);
      ctx.particles.emit({ shape: { kind: "point", at: missEnd.clone() }, texture: "streak", burst: 14, speed: [1.5, 4], direction: up, spread: 1.2, gravity: 10, lifetime: [0.15, 0.35], size: [0.18, 0.02], color: [WHITE, STEEL, "#8aa0c0"] });
      ctx.particles.emit({ shape: { kind: "point", at: missEnd.clone() }, texture: "streak", burst: 8, speed: [2, 4], direction: flat.clone().add(up.clone().multiplyScalar(0.15)).normalize(), spread: 0.35, gravity: 6, lifetime: [0.15, 0.3], size: [0.3, 0.02], color: [STEEL] });
      ctx.particles.emit({ shape: { kind: "disc", at: missEnd.clone(), radius: 0.15 }, texture: "smoke", blend: "normal", burst: 5, speed: [0.1, 0.5], rise: 0.4, lifetime: [0.3, 0.5], size: [0.15, 0.4], color: ["#b5a98a", "#6b5a3c"], opacity: [0.5, 0] });
    };

    ctx.every((dt, age) => {
      phaseAge += dt;
      if (phase === "fly") {
        if (hit) {
          const t = Math.min(1, phaseAge / T);
          at.copy(ctx.arc(from, to, 0.18, t));
          carrier.position.copy(at);
          spinner.rotation.z = -age * SPIN;
          if (t >= 1) stick();
        } else {
          const t = Math.min(1, phaseAge / MISS_T);
          // Past the target on the same flat line, dropping to the ground behind them.
          const p = ctx.arc(from, missEnd, 0.18, t);
          // Pass the target's own hex before it drops: strike (whistle) as it goes by.
          at.copy(p);
          carrier.position.copy(at);
          spinner.rotation.z = -age * SPIN;
          if (t >= 1) skid();
        }
        // A glint off the blade each spin.
        const turns = Math.floor((age * SPIN) / (Math.PI * 2));
        if (turns > glintPhase) {
          glintPhase = turns;
          glints.burst(2);
          ctx.fx.flash(at.clone(), WHITE, 0.5);
        }
      } else if (phase === "stuck") {
        // Stays in them, tilted, a moment; then it goes in a glint.
        spinner.rotation.z = -stuckAngle;
        if (phaseAge > 0.22) {
          phase = "gone";
          carrier.visible = false;
          ctx.fx.flash(at.clone(), WHITE, 1.1);
          ctx.particles.emit({ shape: { kind: "point", at: at.clone() }, texture: "sparkle", burst: 6, speed: [0.2, 1], spread: Math.PI, lifetime: [0.2, 0.35], size: [0.18, 0.02], color: [WHITE, STEEL] });
          return false;
        }
      } else if (phase === "skid") {
        // Skids on along the ground, slowing, then fades.
        const k = phaseAge / 0.22;
        carrier.position.addScaledVector(flat, dt * 2 * (1 - k));
        spinner.rotation.z = -Math.PI / 2 + Math.sin(phaseAge * 40) * 0.1 * (1 - k);
        spinner.rotation.x = Math.PI / 2;
        if (k >= 1) {
          carrier.visible = false;
          return false;
        }
      }
      return true;
    });

    return () => {
      ctx.remove(carrier);
      trail.dispose();
      glints.dispose();
      dispose();
    };
  },
});

export const sounds = defineSounds({
  // The throw: a quick, sharp whip-whoosh.
  attack: {
    length: 0.3,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 1200 * k.wobble(0.1), freqTo: 4200, q: 1.2, attack: 0.02, decay: 0.12, gain: 0.2 });
      k.noise(0.02, { filter: "highpass", freq: 4500, decay: 0.1, gain: 0.06 });
    },
  },
  // A solid metallic thunk.
  impact: {
    length: 0.5,
    render: (k) => {
      k.tone(0, { type: "sine", freq: 210 * k.wobble(0.05), freqTo: 80, attack: 0.002, decay: 0.12, gain: 0.45 });
      k.noise(0, { filter: "bandpass", freq: 2200, q: 0.8, attack: 0.002, decay: 0.07, gain: 0.3 });
      k.tone(0.005, { type: "triangle", freq: 1900 * k.wobble(0.03), decay: 0.3, gain: 0.07 });
      k.tone(0.005, { type: "square", freq: 3100 * k.wobble(0.03), decay: 0.15, gain: 0.03, cut: 5000 });
    },
  },
  // Missing: a thin whistle as it flies past.
  miss: {
    length: 0.35,
    render: (k) => {
      k.noise(0, { filter: "bandpass", freq: 3200 * k.wobble(0.08), freqTo: 1500, q: 2.5, attack: 0.04, decay: 0.2, gain: 0.12 });
    },
  },
  cues: {
    // The whirring spin in flight.
    whirr: {
      length: 0.5,
      render: (k) => {
        for (let i = 0; i < 5; i++) k.noise(i * 0.045, { filter: "bandpass", freq: 2600 * k.wobble(0.05), q: 3, attack: 0.008, decay: 0.05, gain: 0.07 });
        k.tone(0, { type: "triangle", freq: 700, freqTo: 1100, attack: 0.03, decay: 0.2, gain: 0.025 });
      },
    },
    // The knife clattering and skidding on the ground.
    clatter: {
      length: 0.7,
      render: (k) => {
        k.tone(0, { type: "triangle", freq: 2400 * k.wobble(0.03), decay: 0.12, gain: 0.1 });
        k.noise(0, { filter: "highpass", freq: 3000, attack: 0.002, decay: 0.08, gain: 0.2 });
        k.tone(0.09, { type: "triangle", freq: 3100 * k.wobble(0.03), decay: 0.1, gain: 0.07 });
        k.noise(0.12, { filter: "bandpass", freq: 2000, freqTo: 900, q: 1, attack: 0.01, decay: 0.3, gain: 0.12 });
        k.tone(0.2, { type: "triangle", freq: 2800 * k.wobble(0.03), decay: 0.08, gain: 0.05 });
      },
    },
  },
});
