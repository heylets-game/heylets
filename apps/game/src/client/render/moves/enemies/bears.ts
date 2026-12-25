// The moves of the bears, and of the Giant Wolverine.

import * as THREE from "three";
import { FLURRY_BLOWS } from "../../figures";
import { CRIMSON, PARCHMENT } from "../../fxPalette";
import { type DashWay, type FigureCtx, type MoveStage, type FigureMove, waveReaches } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, ICE, ICE_CORE, ICE_DEEP, LUNGE_BITE, STREAK_PALE, SWOOP_STREAK_EVERY, TEETH, groundSlash, jaws, offset } from "../../fx/enemyPieces";

/** How far apart a bear's three claw marks lie across the target, and the seconds between each being torn. */
const CLAW_MARKS = { apart: 0.17, every: 0.025 };

/**
 * Three red claw marks torn across the target one after another, raked the way `dir` says (1: down to the right as
 * the viewer sees it), `at` a little off its middle; `size` scales them, and `life` is the seconds each lasts (a longer
 * one leaves the marks lying on the target).
 */
function clawMarks(stage: MoveStage, at: THREE.Vector3, dir: 1 | -1, color: string, size = 1, life = 0.28) {
  const flip = dir < 0;
  [-1, 0, 1].forEach((i, n) =>
    stage.later(() => {
      // Each mark a little further across, and a little lower, than the one before: three parallel rakes.
      const mark = at.clone().setX(at.x + i * CLAW_MARKS.apart * size * dir).setY(at.y - i * CLAW_MARKS.apart * size * 0.5);
      stage.spawnFx("slash", color, flip, { from: mark, to: mark, life, size: [1.1 * size, 1.9 * size], turn: (flip ? -1 : 1) * 0.15, spin: (flip ? 1 : -1) * 0.35, fade: true });
    }, n * CLAW_MARKS.every),
  );
}

/** A Maul's claw marks: near black, so they read against any ground. */
const MAUL_BLACK = "#16121c";

/** The bears: what plays a bear's own Maul. */
const BEARS = ["bear", "snow_bear", "great_bear"] as const;

/**
 * A bear's Maul: it rears right up onto its hind legs with both forepaws high, and tears into the target with them by
 * turns, right, left, right, left (figures.ts FLURRY), white swooshes behind its claws and lurching in as it goes.
 * Every blow tears three black claw marks across the target, the way that paw raked, with white slashes flung off
 * round it and a white flash, and jolts it; the last throws black and white lines out all round. The blow is told as
 * the last lands.
 */
function bearMaul(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  // Black claw marks and white slashes (all gold on a critical hit).
  const dark = crit ? CRIT_GLINT : MAUL_BLACK;
  const pale = crit ? CRIT_GLINT : TEETH;
  const first = figure.strike("flurry");
  // A creature with no flurry of its own springs at the target, and the blows land quick as it does.
  if (first <= 0) stage.lunge();
  const when = FLURRY_BLOWS.map((h) => (first > 0 ? first + h - FLURRY_BLOWS[0] : (h - FLURRY_BLOWS[0]) * 0.6));
  when.forEach((at, n) => {
    const last = n === when.length - 1;
    stage.later(() => {
      if (n > 0) stage.sound();
      // The right paw rakes one way across the target, the left the other.
      const way = (n % 2 === 0 ? dir : -dir) as 1 | -1;
      const middle = hitAt.clone().setY(hitAt.y + 0.12 - n * 0.06);
      clawMarks(stage, middle, way, dark, last ? 1.25 : 1);
      // Slashes flung off round it, every which way.
      for (let k = 0; k < 3; k++) {
        const off = middle.clone().setX(middle.x + (Math.random() - 0.5) * 0.7).setY(middle.y + (Math.random() - 0.5) * 0.6);
        const side = Math.random() < 0.5;
        stage.spawnFx("slash", pale, side, { from: off, to: off, life: 0.2, size: [0.6, 1.2], turn: Math.random() * Math.PI * 2, spin: (side ? 1 : -1) * 0.6, fade: true });
      }
      stage.spawnFx("burst", pale, way < 0, { from: middle, to: middle, life: 0.2, size: [0.5, 1.3], spin: 0.5, fade: true });
      stage.jolt();
      if (!last) return;
      // The last: lines bursting out all round, and the blow told.
      stage.spawnFx("burst", pale, false, { from: hitAt, to: hitAt, life: 0.3, size: [1, 2.6], spin: 0.7, fade: true });
      for (const side of [false, true]) for (const [n, turn] of [-0.6, -0.2, 0.2, 0.6].entries()) stage.spawnFx("streak", n % 2 ? dark : pale, side, { from: hitAt, to: hitAt, life: 0.22, size: [0.6, 2], turn: side ? -turn : turn, spin: 0, fade: true });
      stage.later(() => stage.jolt(), 0.05);
      onImpact();
    }, at);
  });
}

/**
 * A bear's Rending Swipe: it rears back onto its hind legs with a forepaw raised high and out to its side, then
 * comes down on the target, the paw raking down and across its front and leaving a red swoosh behind its claws
 * (figures.ts CLAW). Where they land, three red claw marks are torn across the target one after another, with a
 * spray of red off it; it is jolted, and the blow is told.
 */
function rendingSwipe(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const color = crit ? CRIT_GLINT : CRIMSON;
  const wait = figure.strike("claw");
  // A creature with no swipe of its own springs at the target, and the marks land as it does.
  if (wait <= 0) stage.lunge();
  stage.later(() => {
    clawMarks(stage, hitAt, dir, color);
    stage.spawnFx("burst", color, dir < 0, { from: hitAt, to: hitAt, life: 0.22, size: [0.6, 1.5], spin: 0.5, fade: true });
    stage.jolt();
    onImpact();
  }, Math.max(0, wait));
}

const BLOOD_DEEP = "#8c1420";
/**
 * A Rending Cleave's slash on the ground: how far out it runs (through the middle of the hexes beside the bear), how
 * far either side of straight ahead (past the middle of the hexes either side), how wide it is, and the seconds to
 * cut it and then to fade.
 */
export const RENDING_CLEAVE = { radius: HEX * 0.95, half: Math.PI / 3 + 0.4, width: 1.25, cut: 0.14, life: 0.55 };

/**
 * A Great Bear's Rending Cleave: it rears a little and carries a forepaw right out to its side, then sweeps it flat
 * across its whole front (figures.ts RAKE), a red swoosh behind its claws. As the paw comes across, one great red slash
 * is cut into the ground through the three hexes in front of it, from one end to the other, lying flat on the ground
 * however the map is turned; a spray of red flecks is thrown off its far end and dust kicked up along it. `hitAt` is
 * over the hex it is swept toward; everyone caught is told (and flinches) as it is cut.
 */
function rendingCleave(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const wait = figure.strike("rake");
  // A creature with no rake of its own springs at the mark, and the slash is cut as it does.
  if (wait <= 0) stage.lunge();
  const { radius, half, width, cut, life } = RENDING_CLEAVE;
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ahead = Math.atan2(hitAt.z - feet.z, hitAt.x - feet.x);
  const color = crit ? CRIT_GLINT : CRIMSON;
  const from = (-dir) as 1 | -1;
  const lands = Math.max(0, wait - cut / 2);
  stage.later(() => {
    stage.lay(groundSlash({ at: feet.clone().setY(feet.y + 0.08), radius, ahead, half, width, from, color, cut, life }));
    // Dust kicked up along it as it is cut, and red flecks thrown off the far end.
    for (let i = 0; i <= 6; i++) {
      const a = ahead + half * (1 - (2 * i) / 6) * from;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const at = feet.clone().addScaledVector(out, radius).setY(feet.y + 0.12);
      stage.later(() => {
        stage.spawnFx("dust", DUST, out.x < 0, { from: at, to: at.clone().addScaledVector(out, 0.45).setY(at.y + 0.35), life: 0.45, size: [0.55, 1.2], spin: 0, fade: true });
        if (i >= 4) for (let n = 0; n < 2; n++) stage.spawnFx("fleck", n ? BLOOD_DEEP : color, out.x < 0, { from: at, to: at.clone().addScaledVector(out, 0.6 + Math.random() * 0.5).setY(at.y + 0.2), life: 0.38, size: [0.35, 0.22], spin: 0, fade: true, arc: 0.4 });
      }, (cut * i) / 6);
    }
  }, lands);
  stage.later(() => {
    stage.jolt();
    onImpact();
  }, lands + cut / 2);
}

/** A Thunderous Roar's waves: as far as they roll (past every hero two hexes off, ENEMY_BURST), how long each takes, and the seconds between them. */
export const THUNDEROUS_ROAR = { radius: 3.9, life: 0.6, apart: 0.13 };
const ROAR_PALE = PARCHMENT;
/** What Reeling looks like (content.ts EFFECT_INFO): the colour of the waves behind the first. */
const REELING = "#c084fc";

/**
 * A Great Bear's Thunderous Roar: it rears right up on its hind legs, throws its head back and bellows (figures.ts
 * ROAR). As it roars, three rings roll out over the ground from its feet one after another, the first pale and the
 * others Reeling's purple, sound lines burst out from its open mouth every way, and dust is blown out and away from
 * it all round. Each hero is jolted as the first ring reaches them, with dust thrown up at their feet, and the blow on
 * them is told then.
 */
function thunderousRoar(stage: MoveStage, { figure, hitAt, crit, onImpact, echo, alone }: FigureCtx) {
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = feet.clone().setY(feet.y + 0.08);
  const { radius, life, apart } = THUNDEROUS_ROAR;
  // Only the first plays the roar: by the time the others are told, it has already gone out.
  const roars = echo ? 0 : Math.max(0, figure.strike("roar"));
  if (!echo) stage.later(() => {
    [crit ? CRIT_GLINT : ROAR_PALE, REELING, REELING].forEach((color, n) =>
      stage.later(() => stage.wave({ at: ground, radius: radius * (1 - n * 0.08), life, color, width: n ? 0.14 : 0.08 }), n * apart),
    );
    // Sound lines bursting out of its mouth every way, twice.
    const mouth = offset(feet, 0, 1.9, 0);
    for (const again of [0, 0.16]) {
      stage.later(() => {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + again * 3;
          const to = offset(mouth, Math.cos(a) * 1.4, Math.sin(a) * 0.9, 0);
          stage.spawnFx("streak", crit ? CRIT_GLINT : i % 2 ? REELING : ROAR_PALE, Math.cos(a) < 0, { from: mouth, to, life: 0.3, size: [0.8, 1.8], turn: a, spin: 0, fade: true });
        }
      }, again);
    }
    // Dust blown out and away from it all round.
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.3;
      const from = offset(ground, Math.cos(a) * 0.5, 0.1, Math.sin(a) * 0.5);
      const to = offset(ground, Math.cos(a) * radius * 0.6, 0.2 + Math.random() * 0.2, Math.sin(a) * radius * 0.6);
      stage.spawnFx("dust", DUST, Math.cos(a) < 0, { from, to, life: 0.7 + Math.random() * 0.2, size: [0.8, 2], spin: 0, fade: true });
    }
  }, roars);
  if (alone) return stage.later(onImpact, roars);
  // Whoever it reaches is caught as the first ring passes under them.
  const far = Math.hypot(hitAt.x - feet.x, hitAt.z - feet.z);
  stage.later(() => {
    const at = hitAt.clone().setY(hitAt.y - 0.45);
    for (const side of [-1, 1]) stage.spawnFx("dust", crit ? CRIT_GLINT : DUST, side > 0, { from: at, to: offset(at, side * 0.6, 0.4, 0), life: 0.45, size: [0.7, 1.4], spin: 0, fade: true });
    stage.jolt();
    stage.later(() => stage.jolt(), 0.08);
    onImpact();
  }, roars + waveReaches(far, radius, life));
}

// ---------- a Giant Wolverine's ----------

/** The giant wolverine's colours: the pale tan of its flank band, and the dust it throws up. */
const WOLVERINE_TAN = "#c9a96a";
const WOLVERINE_DUST = "#a89468";

/**
 * A Giant Wolverine's Crushing Maul: a heavy snap forward, its broad jaws crushing shut on the target, a hard white
 * flash and shock lines either side. It slows what it catches: a cold blue-white shimmer rises round the target's
 * feet as a ring rolls out over the ground and pale motes drift up off it. The target is jolted twice, the second
 * harder, as the jaws grind.
 */
function crushingMaul(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, crit, onImpact } = ctx;
  const white = crit ? CRIT_GLINT : TEETH;
  const cold = crit ? CRIT_GLINT : ICE;
  const deep = crit ? CRIT_GLINT : ICE_DEEP;
  stage.lunge();
  jaws(stage, ctx, LUNGE_BITE, 0.38, () => {
    stage.spawnFx("burst", white, false, { from: hitAt, to: hitAt, life: 0.24, size: [0.8, 2.1], spin: 0.5, fade: true });
    for (const side of [false, true]) for (const turn of [-0.5, 0, 0.5]) stage.spawnFx("streak", turn === 0 ? white : cold, side, { from: hitAt, to: hitAt, life: 0.2, size: [0.5, 1.6], turn: side ? -turn : turn, spin: 0, fade: true });
    stage.jolt();
    // The slowing shimmer at the target's feet.
    const feet = figure.root.getWorldPosition(new THREE.Vector3());
    const ground = hitAt.clone().setY(feet.y + 0.06);
    stage.wave({ at: ground, radius: 1.1, life: 0.5, color: cold, width: 0.16 });
    stage.wave({ at: ground, radius: 0.7, life: 0.4, color: deep, width: 0.12 });
    for (let i = 0; i < 8; i++) {
      stage.later(() => {
        const from = offset(ground, (Math.random() - 0.5) * 0.9, 0.05, (Math.random() - 0.5) * 0.4);
        stage.spawnFx("mote", i % 2 ? cold : ICE_CORE, Math.random() < 0.5, { from, to: offset(from, 0, 0.55 + Math.random() * 0.3, 0), life: 0.6, size: [0.28, 0.08], spin: 0, fade: true });
      }, 0.05 + i * 0.07);
    }
    // The jaws grind: a second, harder shut.
    stage.later(() => {
      stage.spawnFx("burst", deep, true, { from: hitAt, to: hitAt, life: 0.2, size: [0.6, 1.5], spin: -0.5, fade: true });
      stage.jolt(1.3);
      onImpact();
    }, 0.14);
  }, white);
}

/**
 * A Giant Wolverine's Deep Cuts: a fast double rake of both forepaws, one raking down the target and the second
 * crossing it the other way, each tearing three red claw marks that are left lying on the target, fading slowly, with a
 * few dark red flecks flicking off. It is jolted by each rake, and the light damage and the Deep Cuts it leaves are told with the second. The marks echo what the Deep Cuts condition shows after.
 */
function deepCutsRake(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const red = crit ? CRIT_GLINT : CRIMSON;
  const wait = Math.max(0, figure.strike("claw"));
  // A creature with no swipe of its own springs at the target, and the marks land as it does.
  if (wait <= 0) stage.lunge();
  [dir, -dir as 1 | -1].forEach((way, n) => {
    stage.later(() => {
      if (n > 0) stage.sound();
      const at = hitAt.clone().setY(hitAt.y + 0.1 - n * 0.08);
      clawMarks(stage, at, way, red, 1.15, 1.3);
      stage.spawnFx("burst", red, way < 0, { from: at, to: at, life: 0.2, size: [0.5, 1.3], spin: 0.5, fade: true });
      for (let i = 0; i < 3; i++) {
        const from = offset(at, (Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 0);
        stage.spawnFx("drop", red, Math.random() < 0.5, { from, to: offset(from, (Math.random() - 0.5) * 0.6, -0.4, 0), life: 0.35, size: [0.16, 0.1], spin: 0, fade: true });
      }
      stage.jolt();
      if (n > 0) onImpact();
    }, wait + n * 0.16);
  });
}

/**
 * A Giant Wolverine's Barrel Through: it lowers itself and charges the whole way at a gallop (WorldRenderer.dashUnit),
 * dust thrown up behind it and speed lines streaming back along the ground. Everyone in the band it sweeps, in its line
 * and a hex either side, is struck together as it passes: a flash, a burst of dust, pale slashes, red marks, and a jolt
 * knocking them aside. As it comes to rest it skids, a wide ring of dust rolling out and speed lines flung out round it.
 */
function barrelThrough(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, dir, crit, onImpact } = ctx;
  const flip = dir < 0;
  const dust = crit ? CRIT_GLINT : WOLVERINE_DUST;
  const red = crit ? CRIT_GLINT : CRIMSON;
  const body = () => {
    const at = figure.root.getWorldPosition(hitAt.clone());
    at.y += 0.35;
    return at;
  };
  const start = body();
  // Back the way it came, along the ground: the way what it throws off goes.
  const back = start.clone().sub(hitAt).setY(0).normalize();
  // It digs in: dust kicked up behind it as it sets off.
  stage.spawnFx("dust", dust, flip, { from: start, to: offset(start, 0, 0.5, 0), life: 0.5, size: [0.6, 1.5], spin: 0, fade: true });
  stage.spawnFx("burst", crit ? CRIT_GLINT : WOLVERINE_TAN, flip, { from: start, to: start, life: 0.2, size: [0.6, 1.5], spin: 0.4, fade: true });
  // A stage with nowhere to dash plays it at its target, as a blow.
  const way: DashWay = stage.dash?.() ?? { passes: [{ at: hitAt, when: 0.05, jolt: () => stage.jolt() }], over: 0 };
  for (let s = 0; s < way.over; s += SWOOP_STREAK_EVERY * 1.6) {
    stage.later(() => {
      const at = body();
      for (let i = 0; i < 3; i++) {
        const from = at.clone().setY(at.y - 0.2 + Math.random() * 0.5).addScaledVector(back, 0.2 + Math.random() * 0.2);
        stage.spawnFx("streak", i === 0 ? WOLVERINE_TAN : STREAK_PALE, flip, { from, to: from.clone().addScaledVector(back, 0.8), life: 0.16, size: [1.2, 0.8], spin: 0, fade: true });
      }
      // The dust it kicks up under its feet.
      const heel = at.clone().setY(at.y - 0.3).addScaledVector(back, 0.3);
      stage.spawnFx("dust", dust, Math.random() < 0.5, { from: heel, to: offset(heel, 0, 0.45, 0), life: 0.45, size: [0.5, 1.2], spin: 0, fade: true });
    }, s);
  }
  // Everyone in the band is struck together, as the charge reaches them.
  for (const pass of way.passes) {
    stage.later(() => {
      stage.spawnFx("burst", crit ? CRIT_GLINT : TEETH, false, { from: pass.at, to: pass.at, life: 0.22, size: [0.7, 1.9], spin: 0.5, fade: true });
      for (const side of [false, true]) stage.spawnFx("slash", red, side, { from: pass.at, to: pass.at, life: 0.24, size: [1, 1.7], turn: side ? -0.6 : 0.6, spin: (side ? 1 : -1) * 0.5, fade: true });
      const heel = pass.at.clone().setY(pass.at.y - 0.4);
      stage.spawnFx("dust", dust, flip, { from: heel, to: offset(heel, 0, 0.6, 0), life: 0.5, size: [0.6, 1.4], spin: 0, fade: true });
      stage.sound();
      pass.jolt();
    }, pass.when);
  }
  stage.later(() => {
    // It skids to rest: a wide ring of dust rolling out over the ground, and lines flung out round it.
    const at = body();
    const ground = at.clone().setY(at.y - 0.3);
    stage.wave({ at: ground, radius: 1.5, life: 0.5, color: dust, width: 0.2 });
    stage.spawnFx("dust", dust, flip, { from: ground, to: offset(ground, 0, 0.7, 0), life: 0.6, size: [0.9, 2], spin: 0, fade: true });
    for (const side of [false, true]) stage.spawnFx("streak", WOLVERINE_TAN, side, { from: at, to: at, life: 0.2, size: [0.5, 1.4], turn: side ? -1.2 : 1.2, spin: 0, fade: true });
    onImpact();
  }, Math.max(0.1, way.over));
}

export const moves: Record<string, FigureMove> = {
  wolverine_maul: { who: "giant_wolverine", blurb: "A heavy snap forward, its broad jaws crushing shut on the target: a hard white flash, shock lines either side and a second, harder grind of the jaws. A cold blue-white shimmer ring rolls out at the target's feet with pale motes drifting up off it, the slow it leaves; the target is jolted twice.", perform: crushingMaul },
  deep_cuts: { who: "giant_wolverine", blurb: "A fast double rake of both forepaws, one down the target and one crossing it the other way, each tearing three red claw marks that stay lying on the target and fade slowly, dark red flecks flicking off. The target is jolted by each rake.", perform: deepCutsRake },
  barrel_through: { who: "giant_wolverine", blurb: "It charges the whole way at a gallop, dust kicked up behind it and speed lines streaming back along the ground. Everyone in the band it sweeps, its line and a hex either side, is struck together as it passes: a white flash, red slashes, a burst of dust and a jolt. It skids to rest in a wide ring of dust with lines flung out round it.", perform: barrelThrough },
  rending_cleave: { who: "great_bear", blurb: "Rears a little and sweeps a forepaw flat across its whole front, a red swoosh behind its claws: one great red slash is cut into the ground through the three hexes before it, dust kicked up along it and red flecks thrown off its far end.", perform: rendingCleave },
  thunderous_roar: { who: "great_bear", blurb: "Rears right up, throws its head back and bellows: rings roll out over the ground from its feet, pale then purple, sound lines burst from its mouth every way and dust is blown out all round; each hero is jolted as the first ring reaches them.", perform: thunderousRoar },
  bear_maul: { who: "bear", only: BEARS, blurb: "Rears right up on its hind legs and tears into the target with both forepaws by turns, white swooshes behind its claws, every blow tearing three black claw marks across it with white slashes flung off all round.", perform: bearMaul },
  rending_swipe: { who: "bear", only: BEARS, blurb: "Rears back on its hind legs and rakes a forepaw down across the target, its claws leaving a red swoosh, and three red claw marks torn across it.", perform: rendingSwipe },
};
