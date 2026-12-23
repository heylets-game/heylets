// Destiny (Sage): a thread of starlight draws up from the Sage, a falling star streaks onto the marked hex and burns a
// constellation sigil (a ring with an X at its heart) over the whole hex; sparkles settle and motes rise off it. The
// star that then hangs over the hex while the mark lasts is the weather's own look (TacticsLayer), which this leads into.
// When an ally walks onto the mark and is made Destined (a `condition` event, heard through ctx.onEvent), the star over
// the hex bursts and a streak of starlight flies to them and settles round them.
import * as THREE from "three";
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

const VIOLET = "#c4b5fd";
const WHITE = "#f6f1ff";
const GOLD = "#ffe9a8";

/** A flat bar lying on the ground between two points of the sigil (local x/z). */
function bar(a: THREE.Vector2, b: THREE.Vector2, width: number, mat: THREE.Material): THREE.Mesh {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(len, width), mat);
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
  m.position.set((a.x + b.x) / 2, 0, (a.y + b.y) / 2);
  return m;
}

/** The sigil: a ring, a six-point constellation inside it, an X at the heart and a dot at each star. */
function buildSigil(radius: number, mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.96, radius, 48), mat);
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    pts.push(new THREE.Vector2(Math.cos(a) * radius * 0.78, Math.sin(a) * radius * 0.78));
  }
  // Join the points in a star-ish zigzag, like lines between stars.
  for (let i = 0; i < 6; i++) g.add(bar(pts[i]!, pts[(i + 2) % 6]!, radius * 0.025, mat));
  const r = radius * 0.34;
  g.add(bar(new THREE.Vector2(-r, -r), new THREE.Vector2(r, r), radius * 0.07, mat));
  g.add(bar(new THREE.Vector2(-r, r), new THREE.Vector2(r, -r), radius * 0.07, mat));
  const dot = new THREE.CircleGeometry(radius * 0.06, 10);
  for (const p of pts) {
    const d = new THREE.Mesh(dot, mat);
    d.rotation.x = -Math.PI / 2;
    d.position.set(p.x, 0, p.y);
    g.add(d);
  }
  return g;
}

export const move = defineMove({
  gesture: "cast",
  strikes: "manual",
  lasts: 2.4,
  play(ctx) {
    const ground = ctx.aimedGround ?? ctx.areaCentre;
    const from = ctx.caster.feet() ?? ctx.caster.ground;
    const THREAD = 0.55; // the thread rises
    const FALL = 0.35; // the star falls
    const landAt = THREAD + FALL;

    // 1. A thin thread of starlight up from the Sage into the sky, with motes climbing it.
    const sky = from.clone().add(new THREE.Vector3(0, 8, 0));
    ctx.sound("thread", from);
    ctx.fx.beam(from.clone().add(new THREE.Vector3(0, 0.4, 0)), sky, WHITE, 0.07);
    ctx.particles.emit({ shape: { kind: "line", from: from.clone(), to: sky }, texture: "sparkle", burst: 0, rate: 60, duration: THREAD, lifetime: [0.4, 0.7], rise: 1.2, size: [0.16, 0.02], color: [WHITE, VIOLET], opacity: [0, 1, 0] });
    ctx.particles.emit({ shape: { kind: "disc", at: from.clone(), radius: 0.5 }, texture: "glow", burst: 6, rise: 2, lifetime: [0.4, 0.7], size: [0.35, 0.05], color: [VIOLET, WHITE] });

    // 2. A star falls from above the mark onto its hex, trailing light.
    const start = ground.clone().add(new THREE.Vector3(-3.2, 9, -1.4));
    const starMat = new THREE.MeshBasicMaterial({ color: WHITE, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), starMat);
    star.visible = false;
    ctx.add(star);
    let trail: { stop(): void } | null = null;
    ctx.after(THREAD, () => {
      ctx.sound("fall", ground);
      star.visible = true;
      trail = ctx.particles.emit({ shape: { kind: "point", at: start.clone() }, texture: "glow", rate: 140, lifetime: [0.25, 0.5], size: [0.3, 0.02], color: [WHITE, VIOLET, "#6d4fd6"], follow: () => (star.visible ? star.position : null), spread: 0.3, speed: [0, 0.4] });
      ctx.every((_dt, age) => {
        const t = Math.min(1, (age - THREAD) / FALL);
        if (t < 0) return;
        star.position.lerpVectors(start, ground, t * t);
        return t < 1;
      });
    });

    // 3. It lands: the sigil is burned into the whole hex, sparkles burst, everyone is struck together.
    ctx.after(landAt, () => {
      star.visible = false;
      trail?.stop();
      ctx.strikeAll();
      ctx.sound("land", ground);
      ctx.fx.flash(ground.clone().add(new THREE.Vector3(0, 0.3, 0)), WHITE, 1.6);
      ctx.fx.ring(ground, 1.6, VIOLET, 0.6);
      ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.3] }, texture: "sparkle", burst: 10, speed: [0.8, 2.4], gravity: 2, drag: 0.8, lifetime: [0.5, 1.1], size: [0.22, 0.04], color: [WHITE, GOLD, VIOLET] });
      ctx.particles.emit({ shape: { kind: "point", at: ground.clone().add(new THREE.Vector3(0, 0.2, 0)) }, texture: "streak", burst: 14, speed: [2, 4.5], spread: Math.PI, gravity: 3, lifetime: [0.3, 0.6], size: [0.2, 0.02], color: [WHITE, VIOLET] });

      const mat = new THREE.MeshBasicMaterial({ color: VIOLET, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const sigil = buildSigil(0.8, mat);
      sigil.position.copy(ground).add(new THREE.Vector3(0, 0.07, 0));
      ctx.add(sigil);
      const MOTES = 1.6;
      const motes = ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area, height: [0, 0.2] }, texture: "sparkle", rate: 3, duration: MOTES, rise: 0.9, turbulence: 0.4, lifetime: [0.8, 1.4], size: [0.12, 0.03], color: [GOLD, VIOLET], opacity: [0, 1, 0] });
      void motes;
      ctx.every((_dt, age) => {
        const t = age - landAt;
        sigil.rotation.y = t * 0.35;
        const k = Math.min(1, t / 0.18);
        const out = Math.max(0, Math.min(1, (t - 1.2) / 0.5));
        mat.opacity = k * (1 - out) * (0.75 + 0.25 * Math.sin(t * 14));
        sigil.scale.setScalar(1.3 - 0.3 * k);
        if (t < 1.7) return true;
        ctx.remove(sigil);
        sigil.traverse((o) => {
          if (o instanceof THREE.Mesh && o.geometry) o.geometry.dispose();
        });
        mat.dispose();
        return false;
      });
    });

    // 4. The mark is claimed, turns after the cast (the mark lasts a round or so, so it is heard until two rounds have passed):
    // the starlight over the hex leaps to whoever walked onto it. What is drawn belongs to the effects, as this move's run is over by then.
    let rounds = 0;
    ctx.onEvent((ev) => {
      if (ev.t === "round" && ++rounds > 2) return false;
      if (ev.t !== "condition" || ev.kind !== "destined" || ev.spent) return;
      const a = ctx.renderer.unitAnchors(ev.target);
      const mark = ground.clone().add(new THREE.Vector3(0, 0.3, 0));
      ctx.fx.flash(mark.clone().add(new THREE.Vector3(0, 0.8, 0)), WHITE, 1.4);
      ctx.fx.ring(ground, 1.4, VIOLET, 0.5);
      ctx.particles.emit({ shape: { kind: "point", at: mark.clone() }, texture: "streak", burst: 12, speed: [2, 4.5], spread: Math.PI, gravity: 2, lifetime: [0.3, 0.6], size: [0.2, 0.02], color: [WHITE, VIOLET] });
      if (!a) return false;
      const to = a.core.clone();
      ctx.fx.launch("bolt", mark.clone().add(new THREE.Vector3(0, 1.2, 0)), to, VIOLET, () => {
        const now = ctx.renderer.unitAnchors(ev.target);
        const at = now ? now.core.clone() : to;
        ctx.fx.flash(at.clone(), GOLD, 1.3);
        ctx.fx.ring(now ? now.feet.clone() : ground, 1.1, GOLD, 0.5);
        ctx.particles.emit({ shape: { kind: "body", feet: (now ?? a).feet.clone(), height: Math.max(1, (now ?? a).height), radius: 0.4 }, texture: "sparkle", burst: 18, speed: [0.4, 1.4], spread: Math.PI, gravity: -0.4, drag: 1, lifetime: [0.5, 1], size: [0.2, 0.03], color: [WHITE, GOLD, VIOLET], follow: () => ctx.renderer.unitFeet(ev.target) });
      });
      return false;
    });
    return () => {
      star.geometry.dispose();
      starMat.dispose();
    };
  },
});

export const sounds = defineSounds({
  cues: {
    // A rising shimmering chime as the thread goes up.
    thread: {
      length: 0.8,
      render: (k) => {
        const f = 880 * k.wobble(0.02);
        for (let i = 0; i < 5; i++) k.tone(i * 0.1, { type: "sine", freq: f * 1.25 ** i, decay: 0.35, gain: 0.12, attack: 0.01 });
        k.noise(0, { filter: "highpass", freq: 3000, freqTo: 9000, attack: 0.3, decay: 0.3, gain: 0.08 });
      },
      play: { reverb: 0.5, gainDb: -3 },
    },
    // A soft descending whistle as the star falls.
    fall: {
      length: 0.5,
      render: (k) => {
        k.tone(0, { type: "sine", freq: 2400 * k.wobble(0.03), freqTo: 700, attack: 0.05, decay: 0.3, gain: 0.14 });
        k.tone(0, { type: "triangle", freq: 1200, freqTo: 350, attack: 0.05, decay: 0.3, gain: 0.06 });
      },
      play: { reverb: 0.3 },
    },
    // A bright bell as it lands, with a sparkly tail.
    land: {
      length: 1.6,
      render: (k) => {
        const f = 1046 * k.wobble(0.02);
        k.tone(0, { type: "sine", freq: f, decay: 1.2, gain: 0.3 });
        k.tone(0, { type: "sine", freq: f * 2.76, decay: 0.7, gain: 0.12 });
        k.tone(0, { type: "sine", freq: f * 5.4, decay: 0.35, gain: 0.06 });
        k.noise(0, { filter: "bandpass", freq: 1200, decay: 0.12, gain: 0.25 });
        for (let i = 0; i < 7; i++) k.tone(0.12 + i * 0.1 + k.rnd() * 0.05, { type: "sine", freq: (2000 + k.rnd() * 2600) * 1.0, decay: 0.18, gain: 0.05 });
      },
      play: { reverb: 0.6 },
    },
  },
});
