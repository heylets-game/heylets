// The moves of the spiders, from the Giant Spider to the Broodmother.

import * as THREE from "three";
import { ENEMY_ABILITIES, spreadOf } from "@heylets/world";
import type { Figure } from "../../figures";
import { WARM_WHITE, WHITE } from "../../fxPalette";
import { CRIT_GLINT, DUST, HEX, STREAK_PALE, aheadOf, coneRows, iceSheet, offset, upFigure } from "../../fx/enemyPieces";
import type { FigureCtx, MoveStage, FigureMove } from "../../figureStage";

const VENOM = "#9dff5a";
const VENOM_PALE = "#e2ffc4";
const FANG_BONE = "#f1ead2";
const SILK = "#f4f1e6";
const SILK_DIM = "#c9c4b4";

/** Where a figure's fangs are as it strikes: a little way from it toward the target, low on it. */
function fangsOf(figure: Figure, hitAt: THREE.Vector3): THREE.Vector3 {
  return upFigure(figure, 0.4).lerp(hitAt.clone().setY(upFigure(figure, 0.4).y), 0.35);
}

/**
 * A Webweaver's Snarebite: it rears up, front legs thrown wide and fangs spread (figures.ts FANG), strands of silk hanging
 * off them, then plunges and drives them in: two pale fang streaks stabbing down into the target, a white flash, torn silk
 * flung out either side, then wisps of it drifting up off them and scraps falling to a pale ring at their feet. The blow
 * is told as the fangs go in.
 */
function snarebite(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("fang");
  // Anything that is not a spider springs at the target, and the fangs go in as it does.
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.12, wait);
  const silk = crit ? CRIT_GLINT : SILK;
  // Rearing up: strands of silk hanging off the fangs.
  for (let s = 0.04; s < lands - 0.06; s += 0.05) {
    stage.later(() => {
      const from = offset(fangsOf(figure, hitAt), (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.15, 0.05);
      stage.spawnFx("fleck", Math.random() < 0.6 ? SILK : SILK_DIM, Math.random() < 0.5, { from, to: offset(from, 0, -0.55, 0), life: 0.28, size: [0.28, 0.16], spin: 0, fade: true });
    }, s);
  }
  // The fangs: two pale streaks stabbing down into the target, a little apart, just before they meet it.
  const stab = 0.08;
  stage.later(() => {
    for (const side of [-1, 1]) {
      const from = offset(hitAt, side * 0.26 * dir, 0.6, 0.06);
      stage.spawnFx("streak", crit ? CRIT_GLINT : FANG_BONE, dir < 0, { from, to: offset(hitAt, side * 0.1 * dir, -0.08, 0.06), life: stab, size: [0.5, 0.9], turn: Math.PI / 2 - side * 0.3, spin: 0, fade: false });
    }
  }, lands - stab);
  stage.later(() => {
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.spawnFx("burst", crit ? CRIT_GLINT : SILK, false, { from: hitAt, to: hitAt, life: 0.18, size: [0.6, 1.7], spin: 0.5, fade: true });
    stage.spawnFx("burst", SILK_DIM, true, { from: hitAt, to: hitAt, life: 0.32, size: [0.7, 1.9], spin: -0.4, fade: true });
    // Silk flung out either side of the fangs.
    for (const side of [-1, 1]) for (const up of [0.05, 0.3]) stage.spawnFx("splash", silk, side < 0, { from: hitAt, to: offset(hitAt, side * 0.6, up, 0), life: 0.28, size: [0.5, 1], spin: 0, fade: true });
    stage.jolt();
    onImpact();
    // Torn silk: wisps drifting up off them, and scraps falling to the ground.
    for (let s = 0.05; s < 0.6; s += 0.05) {
      stage.later(() => {
        const from = offset(hitAt, (Math.random() - 0.5) * 0.55, (Math.random() - 0.5) * 0.4, 0.06);
        stage.spawnFx("mote", Math.random() < 0.5 ? SILK : SILK_DIM, Math.random() < 0.5, { from, to: offset(from, (Math.random() - 0.5) * 0.15, 0.5 + Math.random() * 0.3, 0), life: 0.4, size: [0.18, 0.32], spin: 0, fade: true });
      }, s);
    }
    for (let i = 0; i < 4; i++) {
      stage.later(() => {
        const from = offset(hitAt, (Math.random() - 0.5) * 0.4, -0.1 - Math.random() * 0.15, 0.05);
        stage.spawnFx("fleck", SILK, Math.random() < 0.5, { from, to: from.clone().setY(floor.y), life: 0.3, size: [0.26, 0.15], spin: 0, fade: true });
      }, 0.08 + i * 0.07);
    }
    stage.later(() => {
      stage.wave({ at: floor, radius: 1.1, life: 0.55, color: silk, width: 0.22 });
      stage.later(() => stage.wave({ at: floor, radius: 0.8, life: 0.7, color: SILK_DIM, width: 0.45 }), 0.08);
    }, 0.3);
  }, lands);
}

/** What a Huntsman Spider's venom is made of: a violet under the green. */
const HUNTSMAN_VIOLET = "#7a4fb8";
const HUNTSMAN_DUST = "#a89a82";

/**
 * A Huntsman Spider's Bite: as a Webweaver's (it rears, front legs thrown wide, fangs beaded with venom, then plunges),
 * but the venom is a sickly violet-green: a violet-and-green flash as the two pale fang streaks go in, venom splashed
 * out either side, and thin veins of it creeping out over the target. It slows what it catches: a shimmer ring rolls
 * out at the target's feet with slow violet motes drifting up off it. The blow is told as the fangs go in.
 */
function huntsmanBite(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("fang");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.12, wait);
  const green = crit ? CRIT_GLINT : VENOM;
  const violet = crit ? CRIT_GLINT : HUNTSMAN_VIOLET;
  // Rearing: venom beading on the fangs and dripping off them.
  for (let s = 0.04; s < lands - 0.06; s += 0.05) {
    stage.later(() => {
      const from = offset(fangsOf(figure, hitAt), (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.15, 0.05);
      stage.spawnFx("fleck", Math.random() < 0.5 ? VENOM : HUNTSMAN_VIOLET, Math.random() < 0.5, { from, to: offset(from, 0, -0.55, 0), life: 0.28, size: [0.28, 0.16], spin: 0, fade: true });
    }, s);
  }
  const stab = 0.08;
  stage.later(() => {
    for (const side of [-1, 1]) {
      const from = offset(hitAt, side * 0.26 * dir, 0.6, 0.06);
      stage.spawnFx("streak", crit ? CRIT_GLINT : FANG_BONE, dir < 0, { from, to: offset(hitAt, side * 0.1 * dir, -0.08, 0.06), life: stab, size: [0.5, 0.9], turn: Math.PI / 2 - side * 0.3, spin: 0, fade: false });
    }
  }, lands - stab);
  stage.later(() => {
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.spawnFx("burst", crit ? CRIT_GLINT : VENOM_PALE, false, { from: hitAt, to: hitAt, life: 0.18, size: [0.6, 1.7], spin: 0.5, fade: true });
    stage.spawnFx("burst", violet, true, { from: hitAt, to: hitAt, life: 0.34, size: [0.7, 2], spin: -0.4, fade: true });
    for (const side of [-1, 1]) for (const up of [0.05, 0.3]) stage.spawnFx("splash", up > 0.1 ? violet : green, side < 0, { from: hitAt, to: offset(hitAt, side * 0.6, up, 0), life: 0.28, size: [0.5, 1], spin: 0, fade: true });
    // Veins of it creeping out over them: thin streaks slanting every way.
    for (let i = 0; i < 6; i++) {
      const at = offset(hitAt, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, 0.06);
      stage.spawnFx("streak", i % 2 ? green : violet, i % 2 === 0, { from: at, to: at, life: 0.5, size: [0.5, 0.7], turn: (Math.random() - 0.5) * 2.2, spin: 0, fade: true });
    }
    stage.jolt();
    onImpact();
    // The slowing shimmer at their feet: two rings and slow violet motes drifting up.
    stage.wave({ at: floor, radius: 1.1, life: 0.55, color: green, width: 0.18 });
    stage.later(() => stage.wave({ at: floor, radius: 0.75, life: 0.65, color: HUNTSMAN_VIOLET, width: 0.3 }), 0.08);
    for (let i = 0; i < 8; i++) {
      stage.later(() => {
        const from = offset(floor, (Math.random() - 0.5) * 0.9, 0.05, (Math.random() - 0.5) * 0.4);
        stage.spawnFx("mote", i % 2 ? VENOM_PALE : HUNTSMAN_VIOLET, Math.random() < 0.5, { from, to: offset(from, 0, 0.5 + Math.random() * 0.3, 0), life: 0.7, size: [0.26, 0.08], spin: 0, fade: true });
      }, 0.05 + i * 0.07);
    }
  }, lands);
}

/**
 * A Huntsman Spider's Skitter, as it sets off: it flattens to the ground and a ring of dust is kicked up under its legs,
 * with low streaks flung out along the ground either way. The run itself is a quick, low, jittery scuttle along its path
 * (`gait`: WorldRenderer.walkUnit), faint afterimages and little dust puffs left behind it as it goes.
 */
function skitter(stage: MoveStage, { figure, onImpact }: FigureCtx) {
  const at = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = at.clone().setY(at.y + 0.1);
  stage.wave({ at: ground, radius: 0.9, life: 0.3, color: HUNTSMAN_DUST, width: 0.2 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
    const from = offset(ground, Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.2);
    stage.spawnFx("dust", HUNTSMAN_DUST, Math.cos(a) < 0, { from, to: offset(from, Math.cos(a) * 0.5, 0.25, 0), life: 0.35, size: [0.4, 0.9], spin: 0, fade: true });
  }
  for (const side of [false, true]) stage.spawnFx("streak", STREAK_PALE, side, { from: ground, to: ground, life: 0.16, size: [0.5, 1.2], turn: side ? -1.45 : 1.45, spin: 0, fade: true });
  stage.later(onImpact, 0.18);
}

/** A Spitting Spider's venom-gum: how big the glob is, how long it takes to fly a hex (and the least and most), and how far its zig-zag swings. */
export const GUM_SPIT = { size: 0.16, perUnit: 0.09, least: 0.22, most: 0.5, zig: 0.32, zags: 4 };

/**
 * A Spitting Spider's Venom Spit: it rears its swollen head-and-chest (as it does to bite, figures/acts.ts FANG), venom
 * beading at its fangs; then a glistening glob of venom-gum is spat at the target and flies a zig-zag strand through the
 * air, trailing drops. Where it lands: a violet-and-green splash, venom flung out either side, a ring of it on the ground.
 * The blow is told as it lands.
 */
function gumSpit(stage: MoveStage, { figure, hitAt, crit, onImpact }: FigureCtx) {
  const { size, perUnit, least, most, zig, zags } = GUM_SPIT;
  const wait = figure.strike("fang");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.12, wait);
  const green = crit ? CRIT_GLINT : VENOM;
  const violet = crit ? CRIT_GLINT : HUNTSMAN_VIOLET;
  const { feet, ahead } = aheadOf(figure, hitAt);
  const across = new THREE.Vector3(-ahead.z, 0, ahead.x);
  const fly = Math.min(most, Math.max(least, perUnit * feet.distanceTo(hitAt)));
  // Rearing: venom beading at the fangs and dripping off them.
  for (let s = 0.04; s < lands - 0.05; s += 0.05) {
    stage.later(() => {
      const from = offset(fangsOf(figure, hitAt), (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.15, 0.05);
      stage.spawnFx("fleck", Math.random() < 0.6 ? VENOM : HUNTSMAN_VIOLET, Math.random() < 0.5, { from, to: offset(from, 0, -0.5, 0), life: 0.28, size: [0.26, 0.15], spin: 0, fade: true });
    }, s);
  }
  stage.lay((group) => {
    // The glob: a glistening green bead inside a violet glow.
    const shapes = [new THREE.SphereGeometry(size, 10, 8), new THREE.SphereGeometry(size * 1.7, 10, 8)];
    const beadMaterial = new THREE.MeshLambertMaterial({ color: VENOM_PALE, emissive: green, emissiveIntensity: 0.7 });
    const glowMaterial = new THREE.MeshLambertMaterial({ color: violet, emissive: violet, emissiveIntensity: 0.5, transparent: true, opacity: 0.4, depthWrite: false });
    const glob = new THREE.Group();
    glob.add(new THREE.Mesh(shapes[0], beadMaterial), new THREE.Mesh(shapes[1], glowMaterial));
    glob.visible = false;
    group.add(glob);
    let from: THREE.Vector3 | null = null;
    let age = 0;
    let drip = 0;
    return (dt) => {
      age += dt;
      if (age < lands) return true;
      from ??= fangsOf(figure, hitAt);
      const k = Math.min(1, (age - lands) / fly);
      // A zig-zag strand: swinging off the straight line and back, damped as it nears them, a little up over it.
      const at = from.clone().lerp(hitAt, k).addScaledVector(across, Math.sin(k * Math.PI * zags) * zig * (1 - k));
      at.y += Math.sin(k * Math.PI) * 0.3;
      glob.visible = true;
      glob.position.copy(at);
      glob.scale.set(1 + Math.sin(age * 40) * 0.12, 1 - Math.sin(age * 40) * 0.12, 1);
      if (age >= drip) {
        drip = age + 0.03;
        stage.spawnFx("fleck", Math.random() < 0.5 ? VENOM : HUNTSMAN_VIOLET, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.2, -0.35, 0), life: 0.3, size: [0.22, 0.1], spin: 0, fade: true });
      }
      if (k < 1) return true;
      group.remove(glob);
      for (const g of shapes) g.dispose();
      beadMaterial.dispose();
      glowMaterial.dispose();
      return false;
    };
  });
  stage.later(() => {
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.spawnFx("burst", crit ? CRIT_GLINT : VENOM_PALE, false, { from: hitAt, to: hitAt, life: 0.18, size: [0.6, 1.6], spin: 0.4, fade: true });
    stage.spawnFx("burst", violet, true, { from: hitAt, to: hitAt, life: 0.34, size: [0.7, 1.9], spin: -0.4, fade: true });
    for (const side of [-1, 1]) for (const up of [0.05, 0.3]) stage.spawnFx("splash", up > 0.1 ? violet : green, side < 0, { from: hitAt, to: offset(hitAt, side * 0.6, up, 0), life: 0.28, size: [0.5, 1], spin: 0, fade: true });
    stage.wave({ at: floor, radius: 1, life: 0.5, color: green, width: 0.18 });
    stage.later(() => stage.wave({ at: floor, radius: 0.7, life: 0.6, color: violet, width: 0.3 }), 0.08);
    stage.jolt();
    onImpact();
  }, lands + fly);
}

/**
 * A Spitting Spider's Spring Back: it crouches low on its legs, a ring of dust kicked up under it, silk flung out behind it
 * (the way it is going, away from the target); then it springs (the leap itself is WorldRenderer.leapUnit), and as it goes
 * pale silk threads stream from it, a thread let off every few moments from wherever it is in the air. The web it leaves on
 * the ground behind it is the map's own surfaces, drawn as they settle.
 */
function springBack(stage: MoveStage, { figure, onImpact }: FigureCtx) {
  const at = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = at.clone().setY(at.y + 0.1);
  stage.wave({ at: ground, radius: 0.9, life: 0.3, color: HUNTSMAN_DUST, width: 0.2 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4;
    const from = offset(ground, Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.2);
    stage.spawnFx("dust", HUNTSMAN_DUST, Math.cos(a) < 0, { from, to: offset(from, Math.cos(a) * 0.5, 0.25, 0), life: 0.35, size: [0.4, 0.9], spin: 0, fade: true });
  }
  // Threads trailing it: from wherever it is as it goes, drifting down, for about as long as the leap lasts.
  for (let s = 0.1; s < 0.7; s += 0.05) {
    stage.later(() => {
      const here = upFigure(figure, 0.3);
      stage.spawnFx("streak", Math.random() < 0.5 ? SILK : SILK_DIM, Math.random() < 0.5, { from: here, to: offset(here, (Math.random() - 0.5) * 0.4, -0.35, 0), life: 0.5, size: [0.4, 0.9], turn: (Math.random() - 0.5) * 2.4, spin: 0, fade: true });
      if (Math.random() < 0.5) stage.spawnFx("mote", SILK, Math.random() < 0.5, { from: here, to: offset(here, (Math.random() - 0.5) * 0.3, -0.5, 0), life: 0.6, size: [0.2, 0.08], spin: 0, fade: true });
    }, s);
  }
  stage.later(onImpact, 0.15);
}

/** An Impaling Fang: the Broodmother's red and the dark violet of her shell, the grey of dented armour, and how far its point goes through. */
export const IMPALING_FANG = { red: "#e23a30", dark: "#3d2857", iron: "#b8bcc4", through: 0.75 };

/**
 * A Broodmother's Impaling Fang: one great stab, not a bite. She rears up high, front legs thrown up wide and fangs
 * spread (figures.ts FANG), a red glint running down each fang as she holds there; then she plunges and both fangs
 * drive down into the target together as two long red-and-violet streaks, and straight through: a dark violet flash,
 * the points shown coming out behind them as two short streaks. Their armour is dented: grey chips and sparks burst off
 * the front of them and fall, a ring of grey and then red crumples in over them, and a cracked red ring lies on the ground.
 */
function impalingFang(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { red, dark, iron, through } = IMPALING_FANG;
  const wait = figure.strike("fang");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.12, wait);
  const fang = crit ? CRIT_GLINT : red;
  // Held high a moment: red glints running down the fangs.
  for (let s = 0.04; s < lands - 0.08; s += 0.07) {
    stage.later(() => {
      const from = fangsOf(figure, hitAt);
      stage.spawnFx("spark", fang, Math.random() < 0.5, { from: offset(from, (Math.random() - 0.5) * 0.3, 0.2, 0.05), to: offset(from, 0, -0.3, 0.05), life: 0.18, size: [0.22, 0.1], spin: 0, fade: true });
    }, s);
  }
  // Both fangs, long and together, from high over the target down into it.
  const stab = 0.1;
  stage.later(() => {
    for (const side of [-1, 1]) {
      const from = offset(hitAt, side * 0.3 * dir, 1.1, 0.06);
      stage.spawnFx("streak", fang, dir < 0, { from, to: offset(hitAt, side * 0.08 * dir, -0.05, 0.06), life: stab, size: [0.7, 1.4], turn: Math.PI / 2 - side * 0.25, spin: 0, fade: false });
      stage.spawnFx("streak", dark, dir < 0, { from: offset(from, 0, 0.15, -0.02), to: offset(hitAt, side * 0.1 * dir, 0.1, 0.04), life: stab * 1.3, size: [1, 1.8], turn: Math.PI / 2 - side * 0.25, spin: 0, fade: true });
    }
  }, lands - stab);
  stage.later(() => {
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    const floor = hitAt.clone().setY(feet.y + 0.06);
    stage.spawnFx("burst", crit ? CRIT_GLINT : dark, false, { from: hitAt, to: hitAt, life: 0.3, size: [0.8, 2.4], spin: 0.5, fade: true });
    stage.spawnFx("burst", fang, true, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.5], spin: -0.5, fade: true });
    // Straight through: the points coming out behind them.
    for (const side of [-1, 1]) {
      const out = offset(hitAt, side * 0.08 * dir + dir * 0.1, -0.15, -0.1);
      stage.spawnFx("streak", fang, dir < 0, { from: out, to: offset(out, dir * through * 0.4, -through, -0.05), life: 0.14, size: [0.5, 0.9], turn: Math.PI / 2 - side * 0.25, spin: 0, fade: true });
    }
    // Their armour dented: grey chips and sparks off the front of them, falling.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.4;
      const to = offset(hitAt, Math.cos(a) * (0.4 + Math.random() * 0.4), Math.sin(a) * 0.35 - 0.2, 0.1);
      stage.spawnFx(i % 3 ? "spark" : "fleck", i % 2 ? iron : WHITE, Math.cos(a) < 0, { from: offset(hitAt, 0, 0, 0.1), to, life: 0.35 + Math.random() * 0.2, size: [0.3, 0.14], spin: 3, fade: true, arc: i % 3 ? 0 : 0.25 });
    }
    // A ring crumpling in over them: wide and grey, then tighter and red.
    stage.wave({ at: hitAt, radius: 0.9, life: 0.3, color: iron, width: 0.08 });
    stage.later(() => stage.wave({ at: hitAt, radius: 0.6, life: 0.3, color: fang, width: 0.06 }), 0.07);
    stage.jolt();
    stage.later(() => stage.jolt(), 0.08);
    onImpact();
    stage.later(() => {
      stage.wave({ at: floor, radius: 1.2, life: 0.55, color: fang, width: 0.18 });
      stage.later(() => stage.wave({ at: floor, radius: 0.85, life: 0.6, color: dark, width: 0.32 }), 0.08);
    }, 0.12);
  }, lands);
}

/** A thrown web, laid flat on the ground (groundWeb): how many spokes and rings, how thick its threads, and its seconds. */
export const WEB_LAID = { spokes: 9, rings: 4, thread: 0.05, grow: 0.2, hold: 0.7, fade: 0.55 };

/**
 * A web laid flat on the ground at `at`, `radius` out (see WEB_LAID): spokes out from the middle and rings of thread
 * across them, each sagging in a little between spokes, thrown out from small to full size and then fading. Always on
 * the plane of the ground. `drop`: it starts that far above `at` and comes down onto it as it opens out (a net cast
 * over the ground), `lies`, if said, is how long it lies there before fading, and `thick` how many times WEB_LAID's
 * thread it is strung with. Lay it with MoveStage.lay.
 */
export function groundWeb(at: THREE.Vector3, radius: number, color: string, drop = 0, lies?: number, thick = 1): (group: THREE.Object3D) => (dt: number) => boolean {
  return (group) => {
    const { spokes, rings, grow: opens, hold: held, fade } = WEB_LAID;
    const thread = WEB_LAID.thread * thick;
    const grow = drop > 0 ? opens * 2 : opens;
    const hold = lies ?? held;
    const positions: number[] = [];
    const index: number[] = [];
    /** One thread from a to b (x, z on the ground), as a thin flat strip. */
    const strand = (ax: number, az: number, bx: number, bz: number, w: number) => {
      const len = Math.hypot(bx - ax, bz - az) || 1;
      const [nx, nz] = [(-(bz - az) / len) * (w / 2), ((bx - ax) / len) * (w / 2)];
      const n = positions.length / 3;
      positions.push(ax + nx, 0, az + nz, ax - nx, 0, az - nz, bx + nx, 0, bz + nz, bx - nx, 0, bz - nz);
      index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    };
    // Each spoke a little off even, so it looks spun, not drawn.
    const angles = Array.from({ length: spokes }, (_, i) => ((i + (Math.random() - 0.5) * 0.35) / spokes) * Math.PI * 2);
    const reach = angles.map(() => radius * (0.88 + Math.random() * 0.14));
    angles.forEach((a, i) => strand(0, 0, Math.cos(a) * reach[i], Math.sin(a) * reach[i], thread * 1.2));
    for (let r = 1; r <= rings; r++) {
      const share = r / rings;
      for (let i = 0; i < spokes; i++) {
        const [a, b] = [angles[i], angles[(i + 1) % spokes]];
        const [ra, rb] = [reach[i] * share, reach[(i + 1) % spokes] * share];
        const [ax, az, bx, bz] = [Math.cos(a) * ra, Math.sin(a) * ra, Math.cos(b) * rb, Math.sin(b) * rb];
        // Sagging in toward the middle between the two spokes it is strung across.
        const sag = 0.86;
        const [mx, mz] = [((ax + bx) / 2) * sag, ((az + bz) / 2) * sag];
        strand(ax, az, mx, mz, thread);
        strand(mx, mz, bx, bz, thread);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.copy(at);
    mesh.rotation.y = Math.random() * Math.PI * 2;
    mesh.renderOrder = 8;
    group.add(mesh);
    let age = 0;
    return (dt) => {
      age += dt;
      const g = Math.min(1, age / grow);
      const size = 0.25 + 0.75 * (1 - (1 - g) * (1 - g));
      mesh.scale.set(size, 1, size);
      // Coming down: slow at first, then quicker as it settles.
      mesh.position.y = at.y + drop * (1 - g * g);
      const k = Math.max(0, (age - grow - hold) / fade);
      material.opacity = 0.95 * (1 - k * k);
      if (k < 1) return true;
      group.remove(mesh);
      geometry.dispose();
      material.dispose();
      return false;
    };
  };
}

/** A thrown ball of silk (throwWeb): seconds in the air, how high it arcs, and how far the web it bursts into spreads. */
interface WebThrow {
  flight: number;
  arc: number;
  spread: number;
}

/** A Webweaver's Web Spit, over a clump of three hexes. */
export const WEB_SPIT: WebThrow = { flight: 0.42, arc: 1.5, spread: 1.6 };


/**
 * A spider throwing silk (a Webweaver's Web Spit): it sinks on braced legs and arches its
 * abdomen up over its back (figures.ts WEB), silk drawn in to its spinnerets, then throws a spinning ball of silk in a
 * high arc, a thread trailing behind it; it bursts where it lands into a web thrown out flat over the hexes it covers
 * (`spread` out), a pale ring rolling out under it, threads flung out round the edge, and wisps of silk drifting down
 * over it.
 */
const throwWeb = (how: WebThrow) => (stage: MoveStage, ctx: FigureCtx) => webThrown(stage, ctx, how);

function webThrown(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx, how: WebThrow) {
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  const wait = Math.max(0, figure.strike("web") || figure.cast());
  const silk = crit ? CRIT_GLINT : SILK;
  // Gathering silk at its spinnerets, high over its back.
  for (let s = 0; s < wait; s += 0.05) {
    stage.later(() => {
      const tip = upFigure(figure, 0.95);
      const a = Math.random() * Math.PI * 2;
      stage.spawnFx("mote", Math.random() < 0.6 ? SILK : SILK_DIM, Math.cos(a) < 0, { from: offset(tip, Math.cos(a) * 0.4, -0.3, Math.sin(a) * 0.3), to: tip, life: 0.2, size: [0.25, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    const from = upFigure(figure, 0.95);
    const { flight, arc, spread } = how;
    // A wider web throws out more threads and drops more wisps.
    const more = Math.max(1, spread / WEB_SPIT.spread / 1.4);
    stage.spawnFx("burst", SILK, dir < 0, { from, to: offset(from, 0, 0.2, 0), life: 0.16, size: [0.5, 1], spin: 0.4, fade: true });
    stage.spawnFx("burst", silk, dir < 0, { from, to: ground, life: flight, size: [0.7, 0.9], spin: dir * 6, fade: false, arc, onEnd: () => land() });
    // The thread trailing behind it, hanging a moment along the arc.
    for (let s = 0.02; s < flight; s += 0.025) {
      stage.later(() => {
        const k = s / flight;
        const at = from.clone().lerp(ground, k);
        at.y += arc * 4 * k * (1 - k);
        stage.spawnFx("mote", Math.random() < 0.7 ? SILK : SILK_DIM, false, { from: at, to: offset(at, 0, -0.08, 0), life: 0.35, size: [0.16, 0.1], spin: 0, fade: true });
      }, s);
    }
    const land = () => {
      stage.sound();
      const floor = ground.clone().setY(ground.y + 0.05);
      stage.spawnFx("burst", silk, false, { from: ground, to: ground, life: 0.2, size: [1, 2.6], spin: 0.5, fade: true });
      stage.lay(groundWeb(floor, spread, silk));
      stage.wave({ at: floor, radius: spread * 1.1, life: 0.45, color: SILK, width: 0.12 });
      // Threads flung out round its edge as it spreads.
      const threads = Math.round(8 * more);
      for (let i = 0; i < threads; i++) {
        const a = (i / threads) * Math.PI * 2 + Math.random() * 0.3;
        const to = offset(floor, Math.cos(a) * spread, 0.05, Math.sin(a) * spread * 0.7);
        stage.spawnFx("streak", SILK, Math.cos(a) < 0, { from: floor, to, life: 0.2, size: [0.4, 0.9], turn: -a, spin: 0, fade: true });
      }
      // Wisps of silk drifting down over it after.
      for (let i = 0; i < Math.round(10 * more); i++) {
        stage.later(() => {
          const a = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * spread * 0.8;
          const to = offset(floor, Math.cos(a) * far, 0.02, Math.sin(a) * far * 0.7);
          stage.spawnFx("mote", Math.random() < 0.5 ? SILK : SILK_DIM, Math.random() < 0.5, { from: offset(to, (Math.random() - 0.5) * 0.3, 0.7, 0), to, life: 0.6, size: [0.22, 0.14], spin: 1, fade: true });
        }, 0.05 + i * 0.05);
      }
      stage.jolt();
      onImpact();
    };
  }, wait);
}

/**
 * A Spin Web: how far out the web reaches (every hex within two of where it lands), how many lines it shoots out to its
 * edge, the seconds they take to get there, how high the web is held over the ground before it comes down (it takes
 * twice WEB_LAID.grow to come down), and how long it then lies before the web on the ground takes over.
 */
export const SPIN_WEB = { spread: HEX * 2.45, lines: 7, shoot: 0.32, over: 2.6, lies: 1.1, thick: 2.5 };

/** How heavy a thread of silk is drawn (silkLine): its motes' size, how often one is laid, how long each hangs, and a streak at its head or not. */
interface Thread {
  size: [number, number];
  every: number;
  hangs: number;
  head: boolean;
}

/** A fine thread (a Brood Swarm's, let down for the young). */
const FINE_THREAD: Thread = { size: [0.18, 0.1], every: 0.02, hangs: 0.4, head: false };

/** A heavy line of silk (a Spin Web's, shot out over the ground): thick, close-laid, hanging a good while, a bright streak at its head. */
export const HEAVY_THREAD: Thread = { size: [0.42, 0.24], every: 0.01, hangs: 0.85, head: true };

/**
 * A thread of silk drawn from `from` to `to` in a shallow arc, as a run of motes laid along it over `over` seconds, each
 * hanging a moment (as heavy as `thread` says), with a streak flying at its head for a heavy one.
 */
function silkLine(stage: MoveStage, from: THREE.Vector3, to: THREE.Vector3, over: number, arc: number, silk: string, thread: Thread = FINE_THREAD) {
  const along = (k: number) => {
    const at = from.clone().lerp(to, k);
    at.y += arc * 4 * k * (1 - k);
    return at;
  };
  for (let s = 0; s <= over; s += thread.every) {
    stage.later(() => {
      const k = s / over;
      const at = along(k);
      stage.spawnFx("mote", Math.random() < 0.7 ? silk : SILK_DIM, false, { from: at, to: offset(at, 0, -0.05, 0), life: thread.hangs, size: thread.size, spin: 0, fade: true });
      if (thread.head && k < 1) {
        const next = along(Math.min(1, k + 0.08));
        stage.spawnFx("streak", silk, next.x < at.x, { from: at, to: next, life: 0.08, size: [thread.size[0] * 2, thread.size[1] * 2.5], spin: 0, fade: true });
      }
    }, s);
  }
}

/**
 * A Broodmother's Spin Web, not thrown but spun out over the ground: she rears and arches her abdomen high over her back
 * (figures.ts WEB), silk gathering to her spinnerets, then shoots a fan of lines out over where it is aimed, each landing
 * at the far edge of it with a small puff and staying strung there. Between them a great web, spokes and rings, opens
 * out high over the middle and comes down flat over all of it, a ring of silk and dust rolling out from under it as it
 * settles, the lines going slack, and wisps drifting down after.
 */
function spinWeb(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { spread, lines, shoot, over, lies, thick } = SPIN_WEB;
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  const floor = ground.clone().setY(ground.y + 0.05);
  const wait = Math.max(0, figure.strike("web") || figure.cast());
  const silk = crit ? CRIT_GLINT : SILK;
  // Silk gathering at her spinnerets, high over her back, quicker as she rears.
  for (let s = 0; s < wait; s += 0.04) {
    stage.later(() => {
      const tip = upFigure(figure, 0.95);
      const a = Math.random() * Math.PI * 2;
      stage.spawnFx("mote", Math.random() < 0.6 ? SILK : SILK_DIM, Math.cos(a) < 0, { from: offset(tip, Math.cos(a) * 0.6, -0.4, Math.sin(a) * 0.4), to: tip, life: 0.2, size: [0.25, 0.12], spin: 0, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    const tip = upFigure(figure, 0.95);
    stage.spawnFx("burst", SILK, dir < 0, { from: tip, to: offset(tip, 0, 0.25, 0), life: 0.18, size: [0.6, 1.4], spin: 0.4, fade: true });
    // The fan of lines, out to the far edge of where the web will lie, the near side first.
    const turn = Math.random() * Math.PI * 2;
    for (let i = 0; i < lines; i++) {
      const a = turn + (i / lines) * Math.PI * 2;
      const end = offset(floor, Math.cos(a) * spread, 0, Math.sin(a) * spread * 0.8);
      const late = i * 0.03;
      stage.later(() => silkLine(stage, tip, end, shoot, 1.6, silk, HEAVY_THREAD), late);
      stage.later(() => {
        stage.spawnFx("burst", silk, Math.cos(a) < 0, { from: end, to: offset(end, 0, 0.25, 0), life: 0.3, size: [0.6, 1.5], spin: 0.3, fade: true });
        stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: end, to: offset(end, Math.cos(a) * 0.3, 0.3, 0), life: 0.4, size: [0.4, 0.9], spin: 0, fade: true });
        // Strung from the edge up toward where the web is held, till it comes down.
        silkLine(stage, end, offset(floor, Math.cos(a) * spread * 0.55, over, Math.sin(a) * spread * 0.45), 0.15, 0, SILK_DIM, { ...HEAVY_THREAD, head: false, size: [0.32, 0.18] });
      }, late + shoot);
    }
    // The web itself: opened out high over the middle, then brought down over all of it.
    const held = shoot + lines * 0.03;
    stage.later(() => stage.lay(groundWeb(floor, spread, silk, over, lies, thick)), held - 0.1);
    stage.later(() => {
      stage.wave({ at: floor, radius: spread * 1.05, life: 0.5, color: SILK, width: 0.14 });
      stage.later(() => stage.wave({ at: floor, radius: spread * 0.7, life: 0.4, color: SILK_DIM, width: 0.08 }), 0.08);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
        const at = offset(floor, Math.cos(a) * spread * 0.9, 0, Math.sin(a) * spread * 0.75);
        stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from: at, to: offset(at, Math.cos(a) * 0.4, 0.3, 0), life: 0.45, size: [0.4, 0.9], spin: 0, fade: true });
      }
      for (let i = 0; i < 14; i++) {
        stage.later(() => {
          const a = Math.random() * Math.PI * 2;
          const far = Math.sqrt(Math.random()) * spread * 0.85;
          const to = offset(floor, Math.cos(a) * far, 0.02, Math.sin(a) * far * 0.8);
          stage.spawnFx("mote", Math.random() < 0.5 ? SILK : SILK_DIM, Math.random() < 0.5, { from: offset(to, 0, 0.9, 0), to, life: 0.6, size: [0.22, 0.14], spin: 1, fade: true });
        }, 0.05 + i * 0.04);
      }
      stage.jolt();
      onImpact();
    }, held - 0.1 + WEB_LAID.grow * 2);
  }, wait);
}

/**
 * A Brood Swarm: seconds she heaves before they come, how many young pour out to each place one of her Spiderlings will
 * stand, the seconds each takes to get there, and the dark of them and their eyes.
 */
export const BROOD_SWARM = { heave: 0.6, young: 9, run: 0.45, black: "#141416", eye: "#c8463a" };

/**
 * A Broodmother's Brood Swarm, calling her young out of her: she rears and arches her abdomen high (figures.ts WEB) and
 * it shudders, a dark pulse going over it; then her young pour out of the end of it in streams, tiny black specks with
 * a red glint, tumbling down in short arcs to where each of her Spiderlings will stand (FigureCtx `calls`; in the lab,
 * two places either side of her), a silk thread let down with each stream. Where each stream lands they bunch up into a
 * dark knot with a puff of silk and a small ring, and there the Spiderling is.
 */
function broodSwarm(stage: MoveStage, { figure, hitAt, crit, onImpact, calls }: FigureCtx) {
  const { heave, young, run, black, eye } = BROOD_SWARM;
  const { feet, ahead } = aheadOf(figure, hitAt);
  // Where they go: where the fight says they will stand, or either side of her.
  const side = new THREE.Vector3(-ahead.z, 0, ahead.x);
  const spots = calls?.length ? calls.map((p) => p.clone().setY(p.y + 0.05)) : [1, -1].map((s) => feet.clone().addScaledVector(side, s * HEX).setY(feet.y + 0.05));
  const silk = crit ? CRIT_GLINT : SILK;
  const wait = Math.max(heave, figure.strike("web") || figure.cast());
  const rear = () => upFigure(figure, 0.85);
  // The shudder: dark pulses going out over her abdomen as she heaves.
  for (let s = 0.1; s < wait; s += 0.16) {
    stage.later(() => {
      const at = rear();
      stage.spawnFx("burst", black, false, { from: at, to: at, life: 0.18, size: [0.5, 1.4], spin: 0.3, fade: true });
    }, s);
  }
  stage.later(() => {
    stage.sound();
    const from = rear();
    stage.spawnFx("burst", silk, false, { from, to: offset(from, 0, 0.2, 0), life: 0.22, size: [0.5, 1.3], spin: 0.4, fade: true });
    spots.forEach((spot, n) => {
      const late = n * 0.08;
      // A thread let down to where they go, and the young pouring down it, one after another.
      stage.later(() => silkLine(stage, from, spot, run, 0.8, SILK_DIM), late);
      for (let i = 0; i < young; i++) {
        stage.later(() => {
          const land = offset(spot, (Math.random() - 0.5) * 0.5, 0, (Math.random() - 0.5) * 0.4);
          const up = 0.5 + Math.random() * 0.5;
          stage.spawnFx("mote", black, land.x < from.x, { from: offset(from, 0, -0.1, 0), to: land, life: run, size: [0.3, 0.24], spin: 0, fade: false, arc: up });
          stage.spawnFx("spark", eye, false, { from: offset(from, 0, -0.05, 0), to: offset(land, 0, 0.05, 0), life: run, size: [0.1, 0.07], spin: 0, fade: true, arc: up });
        }, late + i * 0.04);
      }
      // Bunched up where they land, and there it is.
      stage.later(() => {
        stage.spawnFx("burst", black, false, { from: spot, to: offset(spot, 0, 0.25, 0), life: 0.35, size: [0.6, 1.5], spin: 0.2, fade: true });
        stage.spawnFx("burst", silk, true, { from: spot, to: offset(spot, 0, 0.3, 0), life: 0.25, size: [0.4, 1.1], spin: -0.3, fade: true });
        stage.wave({ at: spot, radius: HEX * 0.55, life: 0.35, color: SILK, width: 0.08 });
      }, late + young * 0.04 + run);
    });
    stage.later(onImpact, (spots.length - 1) * 0.08 + young * 0.04 + run + 0.1);
  }, wait);
}

/** A Giant Tarantula's hairs: the dark orange-brown of its pelt, the paler glint of one catching the light, and the dusty red of its itch. */
const HAIR = "#a85a2a";
const HAIR_GLINT = "#ffd9a0";
const ITCH_RED = "#e0553a";
/** Irritating Hairs: how far the cone reaches (as far as its rows) and how wide it opens, and how long the cloud hangs. */
const IRRITATING_HAIRS = { reach: HEX * ((coneRows(ENEMY_ABILITIES.irritating_hairs) ?? 3) - 0.05), spread: Math.PI / 3, pour: 0.5, hang: 0.7 };

/**
 * A fanged plunge, heavy: it rears with its front legs flung up and fangs spread, then drives them down into the target
 * (figures FANG). Two pale fang streaks stab in, a hard flash and a deep, thudding impact (twin rings, dust blown out
 * either side and a double jolt). `hauls`: it does not let go: dust is thrown up at the target's feet and short streaks
 * pulled back along the way it is about to be dragged, so the move runs straight into the walk that follows.
 */
function heavyBite(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx, hauls = false) {
  const wait = figure.strike("fang");
  if (wait <= 0) stage.lunge();
  const lands = Math.max(0.14, wait);
  const hard = crit ? CRIT_GLINT : FANG_BONE;
  const { ahead } = aheadOf(figure, hitAt);
  stage.later(() => {
    for (const side of [-1, 1]) {
      const from = offset(hitAt, side * 0.32 * dir, 0.7, 0.06);
      stage.spawnFx("streak", hard, dir < 0, { from, to: offset(hitAt, side * 0.12 * dir, -0.1, 0.06), life: 0.09, size: [0.6, 1.1], turn: Math.PI / 2 - side * 0.3, spin: 0, fade: false });
    }
  }, lands - 0.09);
  stage.later(() => {
    const floor = hitAt.clone().setY(hitAt.y - 0.45);
    stage.spawnFx("burst", crit ? CRIT_GLINT : WARM_WHITE, false, { from: hitAt, to: hitAt, life: 0.2, size: [0.8, 2.2], spin: 0.5, fade: true });
    stage.spawnFx("burst", crit ? CRIT_GLINT : HAIR, true, { from: hitAt, to: hitAt, life: 0.36, size: [0.9, 2.5], spin: -0.4, fade: true });
    for (const side of [-1, 1]) {
      stage.spawnFx("dust", DUST, side > 0, { from: floor, to: offset(floor, side * 0.8, 0.45, 0), life: 0.5, size: [0.7, 1.5], spin: 0, fade: true });
      for (const up of [0.05, 0.35]) stage.spawnFx("splash", hard, side < 0, { from: hitAt, to: offset(hitAt, side * 0.7, up, 0), life: 0.26, size: [0.55, 1.1], spin: 0, fade: true });
    }
    stage.wave({ at: floor, radius: 1.3, life: 0.5, color: hard, width: 0.2 });
    stage.later(() => stage.wave({ at: floor, radius: 0.9, life: 0.6, color: HAIR, width: 0.3 }), 0.07);
    stage.jolt(2);
    stage.later(() => stage.jolt(), 0.09);
    onImpact();
    if (hauls) {
      // Hauled in after the spider as it backs away (ahead is from it toward the target).
      for (let i = 0; i < 9; i++) {
        stage.later(() => {
          const spread = (Math.random() - 0.5) * 0.9;
          const from = offset(floor, spread * -ahead.z, 0.08, spread * ahead.x);
          const to = offset(from, -ahead.x * (1.1 + Math.random() * 0.8), 0.05, -ahead.z * (1.1 + Math.random() * 0.8));
          stage.spawnFx("streak", i % 2 ? DUST : hard, to.x < from.x, { from, to, life: 0.3, size: [0.6, 1.2], turn: 0, spin: 0, fade: true });
          stage.spawnFx("dust", DUST, to.x < from.x, { from, to: offset(to, 0, 0.3, 0), life: 0.5, size: [0.6, 1.3], spin: 0, fade: true });
        }, 0.1 + i * 0.05);
      }
    }
  }, lands);
}

/** A Giant Tarantula's bite: a heavy fanged plunge, a deep thud of an impact and nothing left in the wound. */
const tarantulaBite = (stage: MoveStage, ctx: FigureCtx) => heavyBite(stage, ctx);
/** A Giant Tarantula's Drag: the same plunge, and then it does not let go; the walk that hauls them both away follows (told as `dragged`). */
const tarantulaDrag = (stage: MoveStage, ctx: FigureCtx) => heavyBite(stage, ctx, true);

/**
 * A Giant Tarantula's Irritating Hairs: it turns and sinks, arching its abdomen up as its hind legs rub over it (figures.ts
 * WEB). Barbed hairs are loosed in a glinting cloud: a dusty haze poured out over the whole cone with fine hairs streaming
 * through it, flicked up and across, catching the light as they go, and a few lying on the ground after. As the cloud
 * reaches the far row everyone in it is struck together, a ring spreading there, and an itchy red sparkle prickles at the
 * target's head and eyes (from its anchors) as the hairs settle.
 */
function irritatingHairs(stage: MoveStage, { figure, hitAt, head, heads, crit, onImpact, alone }: FigureCtx) {
  const { reach, spread, pour, hang } = IRRITATING_HAIRS;
  const wait = Math.max(0.2, figure.strike("web") || figure.cast());
  const { feet, ahead } = aheadOf(figure, hitAt);
  const ground = feet.clone().setY(feet.y + 0.07);
  const across = new THREE.Vector3(-ahead.z, 0, ahead.x);
  const glint = crit ? CRIT_GLINT : HAIR_GLINT;
  const coat = crit ? CRIT_GLINT : HAIR;
  const inCone = (d: number, side: number, up: number) => ground.clone().addScaledVector(ahead, d).addScaledVector(across, Math.tan(spread / 2) * d * side).setY(ground.y + up);
  // Over its back, where the legs rub: loose hairs lifting off the abdomen as it arches.
  for (let t = 0; t < wait; t += 0.05) {
    stage.later(() => {
      const back = offset(feet, -ahead.x * 0.9 + (Math.random() - 0.5) * 0.6, 1.7 + Math.random() * 0.5, -ahead.z * 0.9 + (Math.random() - 0.5) * 0.6);
      stage.spawnFx("fleck", Math.random() < 0.5 ? glint : coat, back.x < feet.x, { from: back, to: offset(back, 0, 0.5, 0), life: 0.3, size: [0.2, 0.14], spin: 3, fade: true });
    }, t);
  }
  stage.later(() => {
    const over = offset(feet, -ahead.x * 0.8, 2, -ahead.z * 0.8);
    stage.spawnFx("burst", glint, false, { from: over, to: over, life: 0.2, size: [0.6, 1.8], spin: 0.5, fade: true });
    // The cloud: haze poured over the cone, fine hairs flicked through it up and across.
    for (let t = 0; t < pour; t += 0.022) {
      stage.later(() => {
        const side = (Math.random() * 2 - 1) * 0.9;
        const far = reach * (0.7 + Math.random() * 0.3);
        const to = inCone(far, side, 0.2 + Math.random() * 0.6);
        stage.spawnFx("dust", Math.random() < 0.4 ? HAIR_GLINT : coat, to.x < over.x, { from: over, to, life: 0.55 + Math.random() * 0.2, size: [0.3, 1.4 + Math.random() * 0.5], spin: (Math.random() - 0.5) * 2, fade: true });
        if (Math.random() < 0.8) stage.spawnFx("streak", Math.random() < 0.5 ? glint : coat, to.x < over.x, { from: over, to: inCone(far * 0.92, side * 0.9, 0.3 + Math.random() * 0.6), life: 0.34, size: [0.25, 0.9], turn: Math.atan2(ahead.z, ahead.x), spin: 0, fade: true });
        if (Math.random() < 0.4) stage.spawnFx("spark", glint, to.x < over.x, { from: over, to: inCone(far, side, 0.3), life: 0.4, size: [0.3, 0.12], spin: 3, fade: true });
      }, t);
    }
    // The far row: all of them caught together as it reaches them, a ring spreading there.
    stage.later(() => {
      stage.wave({ at: inCone(reach * 0.8, 0, 0), radius: HEX * 1.3, life: 0.5, color: coat, width: 0.14 });
      stage.jolt();
      // Itching at the eyes of everyone caught, all at once: a red prickle round each head, sparks flicking about it.
      for (const h of heads ?? (!alone && head ? [head] : [])) {
        for (let i = 0; i < 8; i++) {
          stage.later(() => {
            const at = offset(h, (Math.random() - 0.5) * 0.7, -0.05 - Math.random() * 0.3, (Math.random() - 0.5) * 0.4);
            stage.spawnFx(i % 2 ? "spark" : "mote", i % 3 ? ITCH_RED : glint, Math.random() < 0.5, { from: at, to: offset(at, 0, 0.3, 0), life: 0.45, size: [0.3, 0.12], spin: 3, fade: true });
          }, i * 0.05);
        }
      }
      onImpact();
    }, pour * 0.55);
    // Hairs settling and glinting where they land.
    for (let t = pour * 0.6; t < pour + hang; t += 0.07) {
      stage.later(() => {
        const at = inCone(0.6 + Math.random() * (reach - 0.6), Math.random() * 2 - 1, 0.5 + Math.random() * 0.3);
        stage.spawnFx("fleck", Math.random() < 0.5 ? glint : coat, Math.random() < 0.5, { from: at, to: offset(at, 0, -0.5, 0), life: 0.5, size: [0.2, 0.14], spin: 2, fade: true });
      }, t);
    }
  }, wait);
}

/** An Orbweaver's magic: the pale core of its light, the violet-blue of it, and the deep blue it fades to. */
const ARCANE = { core: "#efe8ff", light: "#a58bff", deep: "#4a2fd0" };
/** An Orbweaver's venom orb: the green of its venom (VENOM) over the same violet. */
const ORB_VENOM = { core: VENOM_PALE, light: VENOM, deep: "#6a3fd0" };
/**
 * An Orbweaver's moves: the seconds a bolt or an orb takes to fly (the bolt straight and quick, the orb lobbed high and slow), how
 * big each is, how far a burst's light spreads over the hexes it lands on (a clump of three; a blast's hex and the ring round it),
 * and how long the lance takes to fly the whole line, which is as long as the ability's line.
 */
export const ORBWEAVER = {
  bolt: { flight: 0.34, arc: 0.35, size: 0.3, spread: HEX * 1.15 },
  orb: { flight: 0.7, arc: 2, size: 0.4, spread: HEX * 1.6, hold: 0.9, fade: 0.8 },
  lance: { reach: HEX * ((spread) => (spread?.shape === "line" ? spread.length : 6))(spreadOf(ENEMY_ABILITIES.star_lance)), length: 2.4, fly: 0.34, over: 0.2 },
};

/**
 * Light gathering at an Orbweaver's forelegs as it rears: motes of `colors` drawn in to the point just ahead of its fangs,
 * for `wait` seconds, thickening as it goes.
 */
function gatherLight(stage: MoveStage, figure: Figure, hitAt: THREE.Vector3, wait: number, colors: typeof ARCANE, crit: boolean) {
  for (let s = 0; s < wait; s += 0.035) {
    stage.later(() => {
      const at = fangsOf(figure, hitAt);
      const a = Math.random() * Math.PI * 2;
      const from = offset(at, Math.cos(a) * 1.1, (Math.random() - 0.5) * 0.9, Math.sin(a) * 1.1);
      stage.spawnFx("mote", Math.random() < 0.5 ? colors.core : crit ? CRIT_GLINT : colors.light, Math.cos(a) < 0, { from, to: at, life: 0.3, size: [0.35, 0.12], spin: 0, fade: true });
    }, s);
  }
}

/**
 * A ball of light flying from the spider's fangs to a hex (`to`), over `o.arc` high, a bright core in a soft halo, trailing
 * sparks as it goes; it begins to fly `o.start` seconds in and is gone as it lands. `o.size` is its core's radius.
 */
function lightBall(stage: MoveStage, figure: Figure, hitAt: THREE.Vector3, to: THREE.Vector3, o: { start: number; flight: number; arc: number; size: number; colors: typeof ARCANE; crit: boolean }) {
  const { colors } = o;
  stage.lay((group) => {
    const shapes = [new THREE.IcosahedronGeometry(o.size, 1), new THREE.SphereGeometry(o.size * 1.9, 12, 8)];
    const coreMaterial = new THREE.MeshBasicMaterial({ color: o.crit ? CRIT_GLINT : colors.core });
    const haloMaterial = new THREE.MeshBasicMaterial({ color: colors.light, transparent: true, opacity: 0.45, depthWrite: false });
    const ball = new THREE.Group();
    ball.add(new THREE.Mesh(shapes[0], coreMaterial), new THREE.Mesh(shapes[1], haloMaterial));
    ball.visible = false;
    group.add(ball);
    let from: THREE.Vector3 | null = null;
    let age = 0;
    let trail = 0;
    return (dt) => {
      age += dt;
      // Swelling at the fangs as the light gathers, before it is let go.
      if (age < o.start) {
        ball.visible = true;
        ball.position.copy(fangsOf(figure, hitAt));
        ball.scale.setScalar(Math.max(0.05, (age / Math.max(o.start, 1e-3)) * 0.8));
        return true;
      }
      from ??= fangsOf(figure, hitAt);
      const k = Math.min(1, (age - o.start) / o.flight);
      const at = from.clone().lerp(to, k);
      at.y += o.arc * 4 * k * (1 - k);
      ball.position.copy(at);
      ball.scale.setScalar(1 + Math.sin(age * 30) * 0.1);
      ball.rotation.set(age * 4, age * 6, 0);
      if (age >= trail) {
        trail = age + 0.025;
        stage.spawnFx(Math.random() < 0.5 ? "spark" : "mote", Math.random() < 0.5 ? colors.core : colors.light, Math.random() < 0.5, { from: at, to: offset(at, (Math.random() - 0.5) * 0.4, -0.3, (Math.random() - 0.5) * 0.3), life: 0.35, size: [0.3, 0.1], spin: 2, fade: true });
      }
      if (k < 1) return true;
      group.remove(ball);
      for (const g of shapes) g.dispose();
      coreMaterial.dispose();
      haloMaterial.dispose();
      return false;
    };
  });
}

/**
 * Magic bursting where it lands over `spread` of the ground round `at`: a hard flash of the core's light and a deeper one, rings
 * of light rolling out over the hexes one after another, sparks flung every way, and a short light-pillar's worth of streaks up.
 * Everyone caught (`heads`, from their anchors) is struck together, a glint of light flaring at each head, and the blow told.
 */
function arcaneBurst(stage: MoveStage, at: THREE.Vector3, o: { spread: number; colors: typeof ARCANE; crit: boolean; heads?: THREE.Vector3[]; onImpact(): void }) {
  const { colors, spread } = o;
  const core = o.crit ? CRIT_GLINT : colors.core;
  const floor = at.clone().setY(at.y + 0.06);
  const mid = offset(at, 0, 0.4, 0);
  stage.spawnFx("burst", core, false, { from: mid, to: mid, life: 0.22, size: [1.3, 3.6], spin: 0.6, fade: true });
  stage.spawnFx("burst", colors.light, true, { from: mid, to: mid, life: 0.42, size: [1.1, 3], spin: -0.5, fade: true });
  stage.wave({ at: floor, radius: spread, life: 0.45, color: core, width: 0.14 });
  stage.later(() => stage.wave({ at: floor, radius: spread * 0.85, life: 0.6, color: colors.light, width: 0.26 }), 0.07);
  stage.later(() => stage.wave({ at: floor, radius: spread * 0.6, life: 0.6, color: colors.deep, width: 0.4 }), 0.15);
  for (const side of [false, true]) for (const turn of [-0.6, -0.2, 0.2, 0.6]) stage.spawnFx("streak", core, side, { from: mid, to: mid, life: 0.2, size: [0.8, 2.2], turn: side ? -turn : turn, spin: 0, fade: true });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
    const far = spread * (0.5 + Math.random() * 0.5);
    stage.spawnFx(i % 3 ? "spark" : "mote", i % 2 ? core : colors.light, Math.cos(a) < 0, { from: mid, to: offset(mid, Math.cos(a) * far, Math.random() * 0.5, Math.sin(a) * far * 0.8), life: 0.45 + Math.random() * 0.25, size: [0.4, 0.14], spin: 2, fade: true, arc: 0.3 });
  }
  // Everyone caught is struck as one: a flare of light at each head.
  for (const h of o.heads ?? []) {
    stage.spawnFx("burst", colors.light, false, { from: h, to: h, life: 0.26, size: [0.5, 1.4], spin: 0.4, fade: true });
    for (let i = 0; i < 5; i++) stage.spawnFx("spark", i % 2 ? core : colors.light, i % 2 > 0, { from: h, to: offset(h, (Math.random() - 0.5) * 0.9, -0.1 - Math.random() * 0.4, (Math.random() - 0.5) * 0.5), life: 0.4, size: [0.3, 0.1], spin: 2, fade: true });
  }
  stage.jolt(2);
  o.onImpact();
}

/**
 * An Orbweaver's Arcane Bolt: it rears, arcane light gathering at its fangs and forelegs, swelling to a bright ball; then the
 * bolt of magic flies quick and straight to the middle of the three hexes and bursts there in a flash of light, rings of
 * violet-blue rolling out over all three one after another, sparks flung every way. Everyone caught is struck together.
 */
function arcaneBolt(stage: MoveStage, { figure, hitAt, heads, crit, onImpact }: FigureCtx) {
  const { flight, arc, size, spread } = ORBWEAVER.bolt;
  const wait = Math.max(0.2, figure.strike("fang"));
  if (figure.strike("fang") <= 0) stage.lunge();
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  gatherLight(stage, figure, hitAt, wait, ARCANE, crit);
  lightBall(stage, figure, hitAt, hitAt.clone().setY(hitAt.y - 0.2), { start: wait, flight, arc, size, colors: ARCANE, crit });
  stage.later(() => arcaneBurst(stage, ground, { spread, colors: ARCANE, crit, heads, onImpact }), wait + flight);
}

/**
 * An Orbweaver's Venom Orb: it rears, green-violet light gathering at its fangs into an orb, and lobs it high over the field;
 * it bursts over the blast's hexes in a flash of green and violet, rings rolling out over every hex of it, a pool of poison
 * spreading over the ground with bubbles rising off it, and everyone caught is struck together.
 */
function venomOrb(stage: MoveStage, { figure, hitAt, heads, crit, onImpact }: FigureCtx) {
  const { flight, arc, size, spread, hold, fade } = ORBWEAVER.orb;
  const wait = Math.max(0.2, figure.strike("fang"));
  if (figure.strike("fang") <= 0) stage.lunge();
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  gatherLight(stage, figure, hitAt, wait, ORB_VENOM, crit);
  lightBall(stage, figure, hitAt, ground.clone().setY(ground.y + 0.3), { start: wait, flight, arc, size, colors: ORB_VENOM, crit });
  stage.later(() => {
    arcaneBurst(stage, ground, { spread, colors: ORB_VENOM, crit, heads, onImpact });
    // The poison it leaves, spread over every hex of the blast, with bubbles of it rising off.
    stage.lay(iceSheet(ground.clone().setY(ground.y + 0.04), { radius: spread, color: crit ? CRIT_GLINT : VENOM, grow: 0.3, hold, fade }));
    for (let t = 0.1; t < hold + 0.4; t += 0.08) {
      stage.later(() => {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * spread * 0.9;
        const from = offset(ground, Math.cos(a) * r, 0.08, Math.sin(a) * r * 0.8);
        stage.spawnFx("mote", Math.random() < 0.5 ? VENOM : VENOM_PALE, Math.random() < 0.5, { from, to: offset(from, 0, 0.6, 0), life: 0.6, size: [0.2, 0.1], spin: 0, fade: true });
      }, t);
    }
  }, wait + flight);
}

/**
 * An Orbweaver's Star Lance: it rears, arcane light gathering in a long lance of white-violet over its fangs, swelling as it
 * forms; then it is fired straight down the whole line, streaking through all six hexes quicker than the eye, a bright trail
 * of speed-lines behind it and a ribbon of light laid along the ground under it. Everyone along it is struck together as it
 * passes the middle of the line, a flare at each head and slow, heavy motes dragging at their feet; and it spends itself at the
 * far end in a burst of light and a ring.
 */
function starLance(stage: MoveStage, { figure, hitAt, heads, crit, onImpact }: FigureCtx) {
  const { reach, length, fly, over } = ORBWEAVER.lance;
  const wait = Math.max(0.25, figure.strike("fang"));
  if (figure.strike("fang") <= 0) stage.lunge();
  const { feet, ahead } = aheadOf(figure, hitAt);
  const core = crit ? CRIT_GLINT : ARCANE.core;
  const end = feet.clone().addScaledVector(ahead, reach).setY(hitAt.y - 0.45 + 0.6);
  gatherLight(stage, figure, hitAt, wait, ARCANE, crit);
  stage.lay((group) => {
    // A long, pointed lance of light, point first along its own +z, in a halo, with a smaller bar of light set across its back end.
    const shapes = [
      new THREE.ConeGeometry(0.2, length, 6).rotateX(Math.PI / 2),
      new THREE.ConeGeometry(0.2, 0.5, 6).rotateX(-Math.PI / 2).translate(0, 0, -length / 2 - 0.25),
      new THREE.ConeGeometry(0.45, length * 1.1, 8).rotateX(Math.PI / 2),
    ];
    const coreMaterial = new THREE.MeshBasicMaterial({ color: core });
    const haloMaterial = new THREE.MeshBasicMaterial({ color: ARCANE.light, transparent: true, opacity: 0.4, depthWrite: false });
    const lance = new THREE.Group();
    lance.add(new THREE.Mesh(shapes[0], coreMaterial), new THREE.Mesh(shapes[1], coreMaterial), new THREE.Mesh(shapes[2], haloMaterial));
    group.add(lance);
    // The ribbon laid along the ground under it, from where it set off to where it is.
    const ribbonMaterial = new THREE.MeshBasicMaterial({ color: ARCANE.light, transparent: true, opacity: 0, depthWrite: false });
    const ribbon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), ribbonMaterial);
    ribbon.renderOrder = 7;
    group.add(ribbon);
    let from: THREE.Vector3 | null = null;
    let age = 0;
    let trail = 0;
    const raised = () => fangsOf(figure, hitAt).setY(fangsOf(figure, hitAt).y + over);
    return (dt) => {
      age += dt;
      if (age < wait) {
        // Forming over its fangs: growing, its point ahead.
        const at = raised();
        lance.position.copy(at);
        lance.scale.setScalar(Math.max(0.05, age / wait));
        lance.lookAt(at.clone().add(ahead));
      } else if (age < wait + fly) {
        from ??= raised();
        const k = (age - wait) / fly;
        const at = from.clone().lerp(end, k);
        lance.position.copy(at);
        lance.scale.setScalar(1);
        lance.lookAt(end.clone().addScaledVector(ahead, 0.5));
        const ground = feet.clone().lerp(end, k).setY(feet.y + 0.05);
        const start = feet.clone().addScaledVector(ahead, 0.5).setY(feet.y + 0.05);
        ribbon.position.lerpVectors(start, ground, 0.5);
        ribbon.scale.set(0.6, 1, Math.max(0.01, start.distanceTo(ground)));
        ribbon.lookAt(ground.x, ribbon.position.y, ground.z);
        ribbonMaterial.opacity = 0.5;
        if (age >= trail) {
          trail = age + 0.015;
          const tail = at.clone().addScaledVector(ahead, -length * 0.7);
          for (let i = 0; i < 2; i++) {
            const b = offset(tail, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5, (Math.random() - 0.5) * 0.5);
            stage.spawnFx("streak", i ? core : ARCANE.light, ahead.x < 0, { from: b, to: b.clone().addScaledVector(ahead, -1.4), life: 0.22, size: [1.8, 0.6], spin: 0, fade: true });
          }
          stage.spawnFx("spark", core, ahead.x < 0, { from: tail, to: offset(tail, 0, -0.4, 0), life: 0.4, size: [0.3, 0.1], spin: 2, fade: true });
        }
      } else {
        lance.visible = false;
        ribbonMaterial.opacity = 0.5 * Math.max(0, 1 - (age - wait - fly) / 0.7);
      }
      if (age < wait + fly + 0.7) return true;
      group.remove(lance, ribbon);
      for (const g of shapes) g.dispose();
      ribbon.geometry.dispose();
      coreMaterial.dispose();
      haloMaterial.dispose();
      ribbonMaterial.dispose();
      return false;
    };
  });
  // Everyone along the line struck together as it passes the middle: a flare at each head and slow motes dragging at their feet.
  stage.later(() => {
    for (const h of heads ?? []) {
      stage.spawnFx("burst", ARCANE.light, false, { from: h, to: h, life: 0.26, size: [0.5, 1.4], spin: 0.4, fade: true });
      for (let i = 0; i < 5; i++) {
        const foot = offset(h, (Math.random() - 0.5) * 0.8, -1 - Math.random() * 0.2, (Math.random() - 0.5) * 0.4);
        stage.spawnFx("mote", i % 2 ? ARCANE.light : ARCANE.deep, i % 2 > 0, { from: foot, to: offset(foot, 0, -0.1, 0), life: 0.8, size: [0.32, 0.2], spin: 1, fade: true });
      }
    }
    stage.jolt(2);
    onImpact();
  }, wait + fly * 0.5);
  // Spent at the far end of the line.
  stage.later(() => {
    stage.spawnFx("burst", core, false, { from: end, to: end, life: 0.22, size: [1, 2.8], spin: 0.5, fade: true });
    stage.wave({ at: end.clone().setY(end.y - 0.55), radius: HEX * 1.1, life: 0.5, color: ARCANE.light, width: 0.16 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      stage.spawnFx(i % 3 ? "spark" : "mote", i % 2 ? core : ARCANE.light, Math.cos(a) < 0, { from: end, to: offset(end, Math.cos(a) * (0.5 + Math.random() * 0.6), Math.sin(a) * 0.5 + 0.1, (Math.random() - 0.5) * 0.4), life: 0.45 + Math.random() * 0.25, size: [0.4, 0.15], spin: 2, fade: true });
    }
  }, wait + fly);
}

export const moves: Record<string, FigureMove> = {
  venomous_bite: { who: "spider", blurb: "Rears up, front legs thrown up wide and fangs spread, strands of silk hanging off them, then plunges and drives its fangs in: two pale fang streaks stab down, a white flash, torn silk is flung out either side, wisps of it drift up off the target and scraps fall to a pale ring at their feet.", perform: snarebite },
  huntsman_bite: { who: "huntsman_spider", blurb: "Rears up, front legs thrown up wide and fangs spread, sickly violet-green venom dripping off them, then plunges and drives its fangs in: two pale fang streaks stab down, a violet-and-green flash, venom splashes out either side and thin veins of it creep out over the target. A shimmer of green and violet rolls out at the target's feet, slow violet motes drifting up off it, the slow it leaves.", perform: huntsmanBite },
  skitter: { who: "huntsman_spider", blurb: "Flattens to the ground and kicks up a ring of dust with low streaks flung out along the ground, then runs its whole path at once: a quick, low, jittery scuttle that leaves faint afterimage streaks and little puffs of dust behind it, past or between anyone in the way.", perform: skitter, gait: { hurry: 3.4 } },
  venom_spit: { who: "spitting_spider", blurb: "Rears its swollen head-and-chest, venom beading at its fangs, then spits a glistening glob of venom-gum at the target that flies a zig-zag strand through the air, trailing drops: a violet-and-green splash where it lands, venom flung out either side and rings of green and violet rolling out over the ground.", perform: gumSpit },
  spring_back: { who: "spitting_spider", blurb: "Crouches low and kicks up a ring of dust, then springs backward through the air, pale silk threads streaming from it as it goes and drifting down; the web it leaves settles on the hexes it passed over.", perform: springBack },
  tarantula_bite: { who: "giant_tarantula", blurb: "Rears up, front legs flung wide and fangs spread, then plunges and drives its fangs in: two pale fang streaks stab down, a hard white flash and a deep orange one, dust blown out either side, two heavy rings rolling out at the target's feet and a double jolt. Nothing is left in the wound.", perform: tarantulaBite },
  irritating_hairs: { who: "giant_tarantula", blurb: "Turns and sinks, arching its abdomen up as its hind legs rub over it and loose hairs lift off it; then a glinting cloud of barbed hairs is flicked out over the whole cone, haze and fine streaks pouring through it and settling glinting on the ground. Everyone in it is struck together as it reaches the far row, a ring spreading there, an itchy red sparkle prickling at their heads and eyes.", perform: irritatingHairs },
  arcane_bolt: { who: "orbweaver", blurb: "Rears with arcane light gathering at its fangs and forelegs, swelling to a bright ball; then a bolt of magic flies quick and straight to the middle of the three hexes and bursts there in a flash of violet-blue light, rings of light rolling out over all three one after another and sparks flung every way. Everyone caught is struck together, a flare of light at each head.", perform: arcaneBolt },
  venom_orb: { who: "orbweaver", blurb: "Rears with green-violet light gathering at its fangs into an orb, then lobs it high over the field: it bursts over the blast's hexes in a flash of green and violet, rings rolling out over every hex of it, a pool of poison spreading over the ground with bubbles rising off it. Everyone caught is struck together.", perform: venomOrb },
  star_lance: { who: "orbweaver", blurb: "Rears as a long lance of white-violet light forms over its fangs, then fires it straight down the whole line, streaking through all six hexes with a trail of speed-lines and a ribbon of light laid along the ground. Everyone along it is struck together as it passes the middle, a flare at each head and slow, heavy motes dragging at their feet; it spends itself at the far end in a burst of light and a ring.", perform: starLance },
  tarantula_drag: { who: "giant_tarantula", blurb: "Sinks its fangs in with a heavy plunge and does not let go: dust is thrown up at the target's feet and streaks of it pulled back along the way they go, then it scrabbles backward on its hurried legs with the target hauled along beside it, their heels dug in, the two of them moving as one.", perform: tarantulaDrag, gait: { hurry: 2.2 } },
  spider_web_spit: { who: "spider", blurb: "Sinks on braced legs and arches its abdomen up over its back, then throws a spinning ball of silk in a high arc, a thread trailing behind it: it bursts where it lands into a web thrown out flat over the hexes, a pale ring rolling out under it, threads flung out round the edge and wisps of silk drifting down.", perform: throwWeb(WEB_SPIT) },
  impaling_fang: { who: "broodmother", blurb: "Rears up high, front legs thrown wide and fangs spread, red glints running down them, then plunges and drives both fangs down into the target and through: long red and violet streaks, a dark flash, the points coming out behind them, grey chips and sparks off their dented armour and a ring crumpling in over them.", perform: impalingFang },
  spin_web: { who: "broodmother", blurb: "Rears and arches its abdomen high, silk gathering at its tip, then shoots a fan of lines out to the far edge of where it is aimed; between them a great web opens out high over the middle and comes down flat over all of it, a ring of silk and dust rolling out as it settles and wisps drifting down.", perform: spinWeb },
  brood_swarm: { who: "broodmother", blurb: "Rears and arches its abdomen high, dark pulses shuddering over it, then its young pour out of it in streams, tiny black specks with red eyes tumbling down silk threads to where each Spiderling will stand, bunching up there into a dark knot with a puff of silk.", perform: broodSwarm },
};
