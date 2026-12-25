// The Cave Bat's moves.

import { CRIMSON } from "../../fxPalette";
import type { DashWay, FigureCtx, MoveStage, FigureMove } from "../../figureStage";
import { CRIT_GLINT, QUICK_BITE, STREAK_PALE, SWOOP_STREAK_EVERY, jaws } from "../../fx/enemyPieces";

const BAT_VIOLET = "#9a6bd6";
const BAT_DUSK = "#4a3b52";
const BAT_FANG = "#f4efe2";

/**
 * A Cave Bat's Bite: it flicks up and back a little, then darts in, and its needle fangs snap shut on the target once,
 * quick as a sting: a small pale flash, violet sparks spitting out either side, and the target jolted. The blow is told
 * as the fangs meet.
 */
function batBite(stage: MoveStage, ctx: FigureCtx) {
  const { hitAt, dir, crit, onImpact } = ctx;
  // A flick up and back before the dart: a little puff of violet off its wings.
  const wings = hitAt.clone().setY(hitAt.y + 0.35);
  stage.spawnFx("streak", crit ? CRIT_GLINT : BAT_VIOLET, dir < 0, { from: wings, to: wings.clone().setY(wings.y + 0.3), life: 0.14, size: [0.6, 0.9], turn: Math.PI / 2, spin: 0, fade: true });
  stage.later(() => {
    stage.lunge();
    jaws(stage, ctx, QUICK_BITE * 0.75, 0.2, () => {
      stage.spawnFx("burst", crit ? CRIT_GLINT : BAT_FANG, false, { from: hitAt, to: hitAt, life: 0.16, size: [0.35, 1], spin: 0.5, fade: true });
      for (const side of [false, true]) for (const turn of [-0.35, 0.3]) stage.spawnFx("streak", crit ? CRIT_GLINT : BAT_VIOLET, side, { from: hitAt, to: hitAt, life: 0.18, size: [0.4, 1.2], turn: side ? -turn : turn, spin: 0, fade: true });
      stage.jolt();
      onImpact();
    }, BAT_FANG);
  }, 0.08);
}

/**
 * A Cave Bat's Fell Swoop: its wings snap back with a burst of dusk-violet, and it dives (figures.ts DIVE) in a straight line, low and
 * fast, dark and violet speed lines streaming off it. Each hero it passes through is raked as it goes: three red claw
 * lines torn across them with a white slash and a flash, and a jolt. Where it comes to rest, its wings flare out in a
 * last violet burst. What it does to each is told as their hit is.
 */
function fellSwoop(stage: MoveStage, ctx: FigureCtx) {
  const { figure, hitAt, dir, crit, onImpact } = ctx;
  const flip = dir < 0;
  const body = () => {
    const at = figure.root.getWorldPosition(hitAt.clone());
    at.y += 0.45;
    return at;
  };
  const start = body();
  // Back the way it came, along the ground: the way what it throws off goes.
  const back = start.clone().sub(hitAt).setY(0).normalize();
  stage.spawnFx("burst", crit ? CRIT_GLINT : BAT_VIOLET, flip, { from: start, to: start, life: 0.2, size: [0.6, 1.6], spin: 0.4, fade: true });
  for (const side of [-1, 1]) stage.spawnFx("streak", BAT_DUSK, side > 0, { from: start, to: start.clone().addScaledVector(back, 0.5).setY(start.y + side * 0.3), life: 0.18, size: [0.9, 1.2], spin: 0, fade: true });
  // A stage with nowhere to dash plays it at its target, as a blow.
  const way: DashWay = stage.dash?.() ?? { passes: [{ at: hitAt, when: 0.05, jolt: () => stage.jolt() }], over: 0 };
  // It dives the whole way: nose-down and low, wings swept back, and flares them out to brake as it comes to rest.
  figure.dive(Math.max(0.15, way.over));
  for (let s = 0; s < way.over; s += SWOOP_STREAK_EVERY) {
    stage.later(() => {
      const at = body();
      for (let i = 0; i < 3; i++) {
        const from = at.clone().setY(at.y - 0.25 + Math.random() * 0.5).addScaledVector(back, 0.15 + Math.random() * 0.2);
        const color = crit ? CRIT_GLINT : i === 0 ? BAT_DUSK : i === 1 ? BAT_VIOLET : STREAK_PALE;
        stage.spawnFx("streak", color, flip, { from, to: from.clone().addScaledVector(back, 0.75), life: 0.16, size: [1.3, 0.8], spin: 0, fade: true });
      }
    }, s);
  }
  for (const pass of way.passes) {
    stage.later(() => {
      const red = crit ? CRIT_GLINT : CRIMSON;
      // Three claw lines raked across them, the way it went, a white slash over them and a flash.
      for (const [n, lift] of [-0.18, 0, 0.18].entries()) {
        const at = pass.at.clone().setY(pass.at.y + lift);
        stage.spawnFx("streak", red, flip, { from: at.clone().addScaledVector(back, -0.25), to: at.clone().addScaledVector(back, 0.35), life: 0.22 + n * 0.03, size: [1.1, 1.3], turn: (flip ? 1 : -1) * 0.25, spin: 0, fade: true });
      }
      stage.spawnFx("slash", crit ? CRIT_GLINT : "#f6ecff", flip, { from: pass.at, to: pass.at, life: 0.2, size: [1, 1.8], spin: -dir * 0.8, fade: true });
      stage.spawnFx("burst", red, false, { from: pass.at, to: pass.at, life: 0.2, size: [0.5, 1.4], spin: 0.5, fade: true });
      stage.sound();
      pass.jolt();
    }, pass.when);
  }
  stage.later(() => {
    const at = body();
    stage.spawnFx("burst", crit ? CRIT_GLINT : BAT_VIOLET, flip, { from: at, to: at, life: 0.24, size: [0.7, 1.8], spin: -0.4, fade: true });
    for (const side of [false, true]) stage.spawnFx("streak", BAT_DUSK, side, { from: at, to: at, life: 0.2, size: [0.5, 1.4], turn: side ? -1.2 : 1.2, spin: 0, fade: true });
    onImpact();
  }, Math.max(0.1, way.over));
}

export const moves: Record<string, FigureMove> = {
  bat_bite: { who: "bat", blurb: "Flicks up and back, then darts in: its needle fangs snap shut once, quick as a sting, with a small pale flash and violet sparks spitting out either side.", perform: batBite },
  fell_swoop: { who: "bat", blurb: "Its wings snap back in a burst of violet and it dives in a straight line, nose-down and low, wings swept back along its sides, dark speed lines streaming off it: each hero it passes through is raked with three red claw lines, a white slash and a flash, and where it comes to rest it throws its wings out wide to brake, and hovers again.", perform: fellSwoop },
};
