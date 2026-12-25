// The moves of what comes up out of the sea at a ship: the Kraken, its arms and the squid.

import * as THREE from "three";
import type { FigureCtx, MoveStage, FigureMove } from "../../figureStage";
import { CRIT_GLINT, HEX, SEA_DEEP, SEA_SPRAY, aheadOf, offset, upFigure } from "../../fx/enemyPieces";

const INK = "#14121c";
const INK_SHEEN = "#3b3a58";
const INK_DROP = "#2a2836";

/** An Ink Spit's gob: seconds in the air, how high it arcs, and how long the ink it leaves on the ground lasts. */
export const INK_SPIT = { flight: 0.34, arc: 0.55, stains: 3.2 };

/**
 * Blots of ink lying flat on the ground round `at`, `spread` out, that sit a while and fade (`seconds` in all):
 * one big splat and smaller ones flung round it. For any ink, mud or blood left where something burst.
 */
function inkBlots(at: THREE.Vector3, spread: number, seconds: number, n = 7) {
  return (group: THREE.Object3D) => {
    const blots: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const far = i === 0 ? 0 : spread * (0.35 + Math.random() * 0.65);
      const size = i === 0 ? spread * 0.42 : spread * (0.08 + Math.random() * 0.12);
      const blot = new THREE.Mesh(new THREE.CircleGeometry(1, 9), new THREE.MeshBasicMaterial({ color: i % 3 === 2 ? INK_DROP : INK, transparent: true, opacity: 0.85, depthWrite: false }));
      blot.rotation.x = -Math.PI / 2;
      blot.rotation.z = Math.random() * Math.PI;
      // A splat is never round: stretched out along the way it was flung.
      blot.scale.set(size * (1 + Math.random() * 0.5), size, 1);
      blot.position.set(at.x + Math.cos(a) * far, at.y + 0.012 + i * 0.001, at.z + Math.sin(a) * far * 0.8);
      group.add(blot);
      blots.push(blot);
    }
    let age = 0;
    return (dt: number) => {
      age += dt;
      // It spreads a touch as it soaks in, then fades over the last third.
      const k = Math.min(1, age / 0.25);
      const fade = Math.max(0, Math.min(1, (seconds - age) / (seconds / 3)));
      for (const b of blots) {
        b.material.opacity = 0.85 * fade;
        b.scale.z = 1;
        if (k < 1) b.scale.multiplyScalar(1 + dt * 0.8);
      }
      if (age < seconds) return true;
      for (const b of blots) {
        group.remove(b);
        b.geometry.dispose();
        b.material.dispose();
      }
      return false;
    };
  };
}

/**
 * A Spitting Squid's Ink Spit: it rears back as dark ink gathers at its mouth, then spits a black gob at the target
 * in a low arc, dripping ink as it flies: it bursts on them in a black splash with an oily sheen, ink flung out
 * every way, and splats of ink left on the ground (or the deck) round them a while before they fade.
 */
function inkSpit(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const flip = dir < 0;
  const gather = 0.28;
  // Rearing back: ink beading up and drawn in to its mouth.
  for (let s = 0; s < gather; s += 0.05) {
    stage.later(() => {
      const mouth = upFigure(figure, 0.22);
      const a = Math.random() * Math.PI * 2;
      stage.spawnFx("drop", Math.random() < 0.5 ? INK : INK_SHEEN, Math.cos(a) < 0, { from: offset(mouth, Math.cos(a) * 0.35, 0.15, Math.sin(a) * 0.25), to: mouth, life: 0.18, size: [0.3, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = upFigure(figure, 0.22);
    const { flight, arc, stains } = INK_SPIT;
    stage.sound();
    stage.spawnFx("splash", INK, flip, { from, to: offset(from, 0, 0.2, 0), life: 0.16, size: [0.45, 0.8], spin: 0, fade: true });
    stage.spawnFx("drop", crit ? CRIT_GLINT : INK, flip, { from, to: hitAt, life: flight, size: [0.5, 0.62], spin: dir * 4, fade: false, arc, onEnd: () => land() });
    // Drips falling off it all along its arc.
    for (let s = 0.03; s < flight; s += 0.035) {
      stage.later(() => {
        const k = s / flight;
        const at = from.clone().lerp(hitAt, k);
        at.y += arc * 4 * k * (1 - k);
        stage.spawnFx("drop", Math.random() < 0.6 ? INK : INK_DROP, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.15, -0.5, 0), life: 0.32, size: [0.28, 0.16], spin: 0, fade: true });
      }, s);
    }
    const land = () => {
      const floor = hitAt.clone().setY(hitAt.y - 0.45);
      stage.spawnFx("splash", INK, flip, { from: hitAt, to: offset(hitAt, dir * 0.2, 0.18, 0), life: 0.3, size: [0.8, 1.6], spin: 0, fade: true });
      stage.spawnFx("splash", INK_SHEEN, !flip, { from: hitAt, to: offset(hitAt, -dir * 0.2, 0.15, 0), life: 0.26, size: [0.7, 1.4], spin: 0, fade: true });
      // Ink flung out every way, landing in splats round them.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.random() * 0.5;
        const far = 0.45 + Math.random() * 0.6;
        stage.spawnFx("drop", i % 3 === 0 ? INK_SHEEN : INK, Math.cos(a) < 0, { from: hitAt, to: offset(floor, Math.cos(a) * far, 0, Math.sin(a) * far * 0.7), life: 0.36 + Math.random() * 0.18, size: [0.32, 0.18], spin: 0, fade: true, arc: 0.35 + Math.random() * 0.3 });
      }
      // And running down them a moment after.
      for (let k = 0; k < 4; k++) {
        stage.later(() => {
          const at = offset(hitAt, (Math.random() - 0.5) * 0.4, (Math.random() - 0.2) * 0.3, 0.05);
          stage.spawnFx("drop", INK, Math.random() < 0.5, { from: at, to: at.clone().setY(floor.y), life: 0.38, size: [0.22, 0.14], spin: 0, fade: true });
        }, 0.08 + k * 0.08);
      }
      stage.later(() => stage.lay(inkBlots(floor, 0.9, stains)), 0.3);
      stage.jolt();
      onImpact();
    };
  }, gather);
}
const KRAKEN_SKIN = "#6e4470";

/**
 * A Kraken's arm's Lash: it draws itself up and back away from the ship, high and slow, sea water streaming off it and
 * trembling at the top (figures.ts TENTACLE_LASH), then whips down over her rail onto the target: a crack, a burst of
 * spray off it, the deck jolting. The blow is told as it lands.
 */
function tentacleLash(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("lash");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.15, wait);
  // Drawn up out of the sea: water streaming off it all the way up.
  for (let s = 0.05; s < lands - 0.1; s += 0.06) {
    stage.later(() => {
      const from = upFigure(figure, 0.3 + Math.random() * 0.6);
      stage.spawnFx("drop", Math.random() < 0.6 ? SEA_SPRAY : SEA_DEEP, Math.random() < 0.5, { from: offset(from, (Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 0.3), to: offset(from, (Math.random() - 0.5) * 0.3, -1.2, 0), life: 0.45, size: [0.26, 0.14], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    // The crack of it landing, and the sea it carried flung off every way.
    stage.spawnFx("splash", crit ? CRIT_GLINT : SEA_SPRAY, dir < 0, { from: hitAt, to: offset(hitAt, dir * 0.2, 0.25, 0), life: 0.32, size: [0.9, 1.8], spin: 0, fade: true });
    stage.spawnFx("burst", KRAKEN_SKIN, false, { from: hitAt, to: hitAt, life: 0.2, size: [0.6, 1.4], spin: 0.3, fade: true });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      stage.spawnFx("drop", i % 3 ? SEA_SPRAY : SEA_DEEP, Math.cos(a) < 0, { from: hitAt, to: offset(hitAt, Math.cos(a) * 0.9, -0.3, Math.sin(a) * 0.6), life: 0.4, size: [0.3, 0.16], spin: 0, fade: true, arc: 0.4 });
    }
    stage.jolt();
    stage.shake?.(0.08, 0.25);
    onImpact();
  }, lands);
}

/**
 * A Kraken's Crushing Beak: it rears up out of the sea and back, water pouring off it, its beak gaping, then heaves
 * itself forward over her rail and brings it down on the target (figures.ts KRAKEN_SNAP, out to where they stand), the
 * beak snapping shut with a crunch and the sea it brought up flung over the deck; then it slides back down.
 */
function krakenBite(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("snap");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.15, wait);
  // Reared up out of the sea: water pouring off it all the while.
  for (let s = 0.05; s < lands; s += 0.05) {
    stage.later(() => {
      const from = upFigure(figure, 0.2 + Math.random() * 0.7);
      stage.spawnFx("drop", Math.random() < 0.6 ? SEA_SPRAY : SEA_DEEP, Math.random() < 0.5, { from: offset(from, (Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 0.8), to: offset(from, (Math.random() - 0.5) * 0.6, -1.6, 0), life: 0.5, size: [0.3, 0.16], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    // The beak shut on them: a dark crunch, and the water it brought up thrown over the deck round them.
    stage.spawnFx("slash", crit ? CRIT_GLINT : "#2b2420", dir < 0, { from: hitAt, to: hitAt, life: 0.24, size: [1.4, 2.2], spin: -dir * 0.6, fade: true });
    stage.spawnFx("burst", KRAKEN_SKIN, false, { from: hitAt, to: hitAt, life: 0.24, size: [0.8, 1.8], spin: 0.4, fade: true });
    stage.spawnFx("splash", SEA_SPRAY, dir < 0, { from: hitAt, to: offset(hitAt, 0, 0.3, 0), life: 0.36, size: [1.1, 2.1], spin: 0, fade: true });
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      stage.spawnFx("drop", i % 3 ? SEA_SPRAY : SEA_DEEP, Math.cos(a) < 0, { from: hitAt, to: offset(hitAt, Math.cos(a) * 1.1, -0.4, Math.sin(a) * 0.8), life: 0.45, size: [0.3, 0.16], spin: 0, fade: true, arc: 0.5 });
    }
    stage.jolt();
    stage.shake?.(0.12, 0.3);
    onImpact();
  }, lands);
}

/** A Squid Toss's timing, in seconds: the rear before it throws, and the flight. */
const SQUID_TOSS = { wind: 0.6, flight: 0.75 };
/** A Spitting Squid's skin (figures.ts squid), for one flung through the air. */
const SQUID_SKIN = "#b8485a";
const SQUID_DARK = "#7d2a3c";

/**
 * A Kraken's Squid Toss: it rears, water running off it, and flings a squid from among the ones clinging to it high
 * through the air onto her deck (FigureCtx `calls`: where each will stand; in the lab, a few hexes ahead of it). Each
 * tumbles over and over, trailing sea water, and lands with a wet slap and a splash, and there the squid is.
 */
function squidToss(stage: MoveStage, { figure, hitAt, crit, onImpact, calls }: FigureCtx) {
  const { feet, ahead } = aheadOf(figure, hitAt);
  const spots = calls?.length ? calls.map((p) => p.clone().setY(p.y + 0.1)) : [feet.clone().addScaledVector(ahead, HEX * 3).setY(feet.y + 0.1)];
  const { flight } = SQUID_TOSS;
  const wind = Math.max(SQUID_TOSS.wind, figure.strike("light"));
  for (let s = 0.05; s < wind; s += 0.07) {
    stage.later(() => {
      const from = upFigure(figure, 0.4 + Math.random() * 0.5);
      stage.spawnFx("drop", Math.random() < 0.6 ? SEA_SPRAY : SEA_DEEP, Math.random() < 0.5, { from, to: offset(from, (Math.random() - 0.5) * 0.4, -1.3, 0), life: 0.45, size: [0.26, 0.14], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    const from = upFigure(figure, 0.75);
    spots.forEach((spot, n) => {
      const late = n * 0.15;
      stage.later(() => {
        // The squid itself, tumbling as it flies, high over her rail.
        stage.spawnFx("rock", n % 2 ? SQUID_DARK : SQUID_SKIN, spot.x < from.x, { from, to: spot, life: flight, size: [1.4, 1.6], spin: (spot.x < from.x ? -1 : 1) * 12, fade: false, arc: 2.2 });
        // Sea water shed off it as it goes.
        for (let i = 1; i < 6; i++) {
          const k = i / 6;
          const along = from.clone().lerp(spot, k).setY(from.y + (spot.y - from.y) * k + 2.2 * 4 * k * (1 - k));
          stage.later(() => stage.spawnFx("drop", SEA_SPRAY, Math.random() < 0.5, { from: along, to: offset(along, 0, -0.9, 0), life: 0.35, size: [0.2, 0.12], spin: 0, fade: true }), flight * k);
        }
      }, late);
      // It slaps down on the deck: a splash, and wet thrown off it every way.
      stage.later(() => {
        stage.spawnFx("splash", crit ? CRIT_GLINT : SEA_SPRAY, false, { from: spot, to: offset(spot, 0, 0.3, 0), life: 0.32, size: [0.9, 1.6], spin: 0, fade: true });
        stage.spawnFx("burst", SQUID_SKIN, false, { from: spot, to: offset(spot, 0, 0.2, 0), life: 0.22, size: [0.5, 1.2], spin: 0.3, fade: true });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          stage.spawnFx("drop", SEA_SPRAY, Math.cos(a) < 0, { from: spot, to: offset(spot, Math.cos(a) * 0.7, -0.1, Math.sin(a) * 0.5), life: 0.35, size: [0.22, 0.12], spin: 0, fade: true, arc: 0.4 });
        }
        stage.wave({ at: spot, radius: HEX * 0.5, life: 0.35, color: SEA_SPRAY, width: 0.08 });
        stage.jolt();
      }, late + flight);
    });
    stage.later(onImpact, (spots.length - 1) * 0.15 + flight + 0.05);
  }, wind);
}

/**
 * A Kraken's arm's Constrict: it gathers itself back and reaches out slowly over the deck, sea running off it, and closes
 * on the target (figures.ts TENTACLE_COIL): a squeeze of spray off them as it takes hold. What holds them after is drawn
 * by their hold (SpellFx.coil). Told as it closes on them.
 */
function tentacleWrap(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("coil");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.15, wait);
  for (let s = 0.05; s < lands - 0.1; s += 0.08) {
    stage.later(() => {
      const from = upFigure(figure, 0.5 + Math.random() * 0.4);
      stage.spawnFx("drop", SEA_SPRAY, Math.random() < 0.5, { from, to: offset(from, 0, -1, 0), life: 0.45, size: [0.24, 0.13], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    stage.spawnFx("burst", crit ? CRIT_GLINT : KRAKEN_SKIN, false, { from: hitAt, to: hitAt, life: 0.3, size: [0.7, 1.3], spin: 0.6, fade: true });
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      stage.spawnFx("drop", SEA_SPRAY, Math.cos(a) < 0, { from: hitAt, to: offset(hitAt, Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.4), life: 0.3, size: [0.22, 0.12], spin: 0, fade: true });
    }
    stage.jolt();
    onImpact();
    // No coils yet: one that keeps hold winds them round them once it has stretched right out to them (SpellFx.coil,
    // shown when WorldRenderer.holdReached says it is there), and one that does not is shaken off with only the spray.
  }, lands);
}

export const moves: Record<string, FigureMove> = {
  squid_toss: { who: "kraken", blurb: "Rears, sea water running off it, and flings a squid high through the air onto the deck, tumbling over and over and trailing water, to land with a wet slap and a splash where the Spitting Squid will stand.", holds: SQUID_TOSS.wind + SQUID_TOSS.flight, perform: squidToss },
  crushing_beak: { who: "kraken", blurb: "Rears up out of the sea and back, water pouring off it and its beak gaping, then heaves itself forward over the rail and brings its beak down on the target, snapping shut with a crunch and a wash of sea over the deck, and slides back down.", perform: krakenBite },
  arm_lash: { who: "kraken_arm", blurb: "Draws itself up and back away from the ship, high and slow, sea water streaming off it and trembling at the top, then whips down over the rail onto the target with a crack and a burst of spray.", perform: tentacleLash },
  constrict: { who: "kraken_arm", blurb: "Gathers itself back and reaches out slowly over the deck, sea running off it, and closes round the target: its coils stay wound round them while it holds them.", perform: tentacleWrap },
  ink_spit: { who: "squid", blurb: "Rears back as ink gathers at its mouth, then spits a black gob in a low arc, dripping ink as it flies: it bursts on the target in a black splash with an oily sheen, ink flung out every way, and splats of ink left on the ground round them a while before they fade.", perform: inkSpit },
};
