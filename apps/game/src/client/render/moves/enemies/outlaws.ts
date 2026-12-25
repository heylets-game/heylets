// The moves of those who live by a blade, a bow or a gun: the Bandit, the Cutthroat, the Gunner and the Archer.

import * as THREE from "three";
import { CRIMSON, PARCHMENT, WHITE, YELLOW } from "../../fxPalette";
import { SLICES_APART } from "../../figures";
import { knifeThrust } from "../../fx/thrusts";
import { aimLine, dizzySwirl, gunShot, muzzleOf } from "../../fx/gunShot";
import type { FigureCtx, MoveStage, FigureMove } from "../../figureStage";
import { CRIT_GLINT, DUST, HEX, ROCK_PALE, aheadOf, offset } from "../../fx/enemyPieces";

/**
 * Two flat side slashes, one each way: a forehand across the front from the right, carried straight on into a
 * backhand from the left (figures.ts SLICES), the sword leaving a red trail as it goes (figures.ts SWOOSH_TINT).
 * Each cut leaves a red swipe lying flat across the target, the second a little below the first and swept the
 * other way, and jolts it. The blow is told when the second lands.
 */
function cheapShot(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const cut = (second: boolean) => {
    // The swipe is drawn as a quarter circle bowed up and to one side; turned an eighth, it lies flat, an arch.
    const flip = second ? dir > 0 : dir < 0;
    const at = hitAt.clone().setY(hitAt.y + (second ? -0.1 : 0.12));
    stage.spawnFx("slash", crit ? YELLOW : CRIMSON, flip, { from: at, to: at, life: 0.24, size: [1.4, 2.3], turn: flip ? -Math.PI / 4 : Math.PI / 4, spin: (flip ? 1 : -1) * 0.5, fade: true });
    stage.jolt();
  };
  const first = figure.strike("slices");
  // A creature has no swing of its own: it springs at the target, and the two cuts land as it does.
  if (first <= 0) stage.lunge();
  stage.later(() => cut(false), first);
  stage.later(() => {
    stage.sound();
    cut(true);
    onImpact();
  }, first + (first > 0 ? SLICES_APART : 0.2));
}

/** A Cutthroat's knife: a bright steel line, a pale flash and a cool glint at the point. */
const KNIFE = { line: "#f1f5fa", flash: "#ffffff", glint: "#cfe0f2" };
/** A Shadowstep's strike: the same knife, trailing a thick black smear with a dim violet flash at the point. */
const SHADOW_KNIFE = { line: "#e6e0f2", trail: "#15101d", flash: "#8e72c4", glint: "#a48ad6" };

/**
 * A Cutthroat's Stab: a quick, straight thrust of the knife (figures.ts THRUST: a step in and the arm shot out), with
 * none of a sword's swing. A thin line of steel is driven in at their chest, a small flash and a crossed glint at the
 * point and a few sparks off it, and the target jolted. The blow is told as the point lands.
 */
function cutthroatStab(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const lands = figure.strike("stab");
  // A creature has no thrust of its own: it springs at the target.
  if (lands <= 0) stage.lunge();
  stage.later(() => {
    knifeThrust(stage, hitAt, dir, crit ? { ...KNIFE, line: CRIT_GLINT, glint: CRIT_GLINT } : KNIFE);
    stage.jolt();
    onImpact();
  }, lands);
}

/**
 * A Cutthroat's Shadowstep, the strike it comes out of the shadows with (the blink itself is render/fx/blinkLooks.ts):
 * the same quick thrust, but darker and faster at the end of it. Black smoke curls off the knife-arm as it goes in,
 * the line of the blade drags a thick black smear behind it, and a dim violet flash and crossed glint mark the
 * point; a ring of shadow spreads at the target's feet and wisps of it curl up off them.
 */
function shadowstepStrike(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const lands = figure.strike("stab");
  if (lands <= 0) stage.lunge();
  // Shadow shed off it as the arm draws back to thrust.
  const at = figure.root.getWorldPosition(new THREE.Vector3());
  for (let i = 0; i < 3; i++) {
    const from = offset(at, (Math.random() - 0.5) * 0.4, 0.3 + Math.random() * 0.6, 0);
    stage.spawnFx("dust", SHADOW_SMOKE_COLOR, dir > 0, { from, to: offset(from, -dir * 0.25, 0.25, 0), life: 0.35, size: [0.5, 1.1], spin: 0, fade: true });
  }
  stage.later(() => {
    knifeThrust(stage, hitAt, dir, crit ? { ...SHADOW_KNIFE, line: CRIT_GLINT, glint: CRIT_GLINT } : SHADOW_KNIFE);
    stage.wave({ at: hitAt.clone().setY(hitAt.y - 0.2), radius: 1, life: 0.4, color: "#2d2140", width: 0.18 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.random() * 0.5;
      const from = offset(hitAt, Math.cos(a) * 0.3, -0.1, Math.sin(a) * 0.2);
      stage.spawnFx("dust", SHADOW_SMOKE_COLOR, Math.cos(a) < 0, { from, to: offset(from, Math.cos(a) * 0.2, 0.7, 0), life: 0.6, size: [0.6, 1.4], spin: 0, fade: true });
    }
    stage.jolt();
    onImpact();
  }, lands);
}
const SHADOW_SMOKE_COLOR = "#1d1727";

const SHAFT = "#e8dcc0";
/**
 * A Rain of Arrows: how many arrows go up off the string, how many come down, how far out from the hex aimed at they
 * fall (in world units: past the ring of hexes round it, just), how high they start, how long each falls, how long
 * the whole shower takes to come down, and how long the ones that land stay standing in the ground.
 */
export const RAIN_OF_ARROWS = { up: 3, down: 18, spread: HEX * 1.25, height: 5.5, fall: 0.3, over: 0.45, stand: 0.7 };

/**
 * An Archer's Rain of Arrows: it draws and looses (figures.ts shoot), and a sheaf of arrows goes up off the string,
 * out of sight. A moment later they come down slanting on the hex aimed at and all round it, one after another:
 * each lands with a puff of dust and stays standing in the ground a moment, and a pale ring pulses out over the
 * hexes as the first of them hit. `hitAt` is over the hex it is aimed at; the blow (on all it catches) is told as
 * the thick of it lands.
 */
function rainOfArrows(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const { up, down, spread, height, fall, over, stand } = RAIN_OF_ARROWS;
  const color = crit ? CRIT_GLINT : SHAFT;
  const feet = figure.root.getWorldPosition(new THREE.Vector3());
  const ground = hitAt.clone().setY(hitAt.y - 0.45);
  const wait = Math.max(0, figure.loose() || figure.cast());
  // Up off the string, steeply, toward the mark, and gone.
  stage.later(() => {
    const from = feet.clone().setY(feet.y + 1.1);
    for (let i = 0; i < up; i++) {
      const tilt = 0.25 + i * 0.12;
      const to = offset(from, dir * (0.9 + i * 0.25), height - 1, 0);
      stage.spawnFx("arrow", color, false, { from: offset(from, 0, i * 0.1, 0), to, life: 0.3, size: [0.9, 0.9], turn: Math.PI / 2 - dir * tilt, spin: 0, fade: true });
    }
  }, wait);
  // Down on the hex and all round it, slanting the way they were shot.
  const slant = 0.5;
  const start = wait + 0.35;
  for (let i = 0; i < down; i++) {
    // The first few on the hex aimed at, the rest spread out over the ring round it.
    const a = Math.random() * Math.PI * 2;
    const far = i < 3 ? Math.random() * 0.4 : (0.35 + 0.65 * Math.sqrt(Math.random())) * spread;
    const lands = offset(ground, Math.cos(a) * far, 0.15, Math.sin(a) * far);
    const from = offset(lands, -dir * slant * height * 0.35, height, 0);
    const turn = -Math.PI / 2 + dir * slant * 0.6;
    stage.later(() => {
      stage.spawnFx("arrow", color, false, { from, to: lands, life: fall, size: [0.85, 0.85], turn, spin: 0, fade: false, onEnd: () => {
        // It stands in the ground a moment, a puff of dust kicked up round it.
        stage.spawnFx("arrow", color, false, { from: lands, to: lands, life: stand, size: [0.85, 0.85], turn, spin: 0, fade: true });
        stage.spawnFx("dust", DUST, Math.random() < 0.5, { from: lands, to: offset(lands, (Math.random() - 0.5) * 0.4, 0.3, 0), life: 0.35, size: [0.35, 0.8], spin: 0, fade: true });
        if (Math.random() < 0.4) stage.spawnFx("fleck", ROCK_PALE, Math.random() < 0.5, { from: lands, to: offset(lands, (Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.4), life: 0.3, size: [0.3, 0.2], spin: 0, fade: true, arc: 0.3 });
      } });
    }, start + (over * i) / down);
  }
  // As the first hit: a pale ring over the hexes it covers.
  stage.later(() => stage.wave({ at: ground.clone().setY(ground.y + 0.05), radius: spread, life: 0.5, color: crit ? CRIT_GLINT : PARCHMENT, width: 0.1 }), start + fall);
  // The thick of it: everyone caught is told.
  stage.later(() => {
    stage.jolt();
    onImpact();
  }, start + fall + over / 2);
}

/** A Headshot's steadying: seconds the Gunner takes over its aim before it raises the gun, with the sights glinting on the head. */
const HEADSHOT = { steady: 0.4, glint: 0.12 };

/**
 * A Gunner's Pistol Shot: it levels the pistol at arm's length and fires (figures.ts FIRE), the pistol kicking and its smoke
 * hanging as it does; as it goes off there is a flare at the muzzle, a tracer streaking at the target and a burst where
 * it lands (fx/gunShot.ts). The target is jolted, and the shot is told as it lands.
 */
function pistolShot(stage: MoveStage, { figure, hitAt, dir, crit, onImpact }: FigureCtx) {
  const flip = dir < 0;
  const { ahead } = aheadOf(figure, hitAt);
  const wait = figure.fire();
  // Nothing to fire (a creature, or no pistol in hand): it springs at the target instead, and the shot is told as it lands.
  if (wait <= 0) stage.lunge();
  stage.later(() => {
    stage.sound();
    gunShot(stage, { from: muzzleOf(figure, ahead), to: hitAt, flip, crit, onLand: () => {
      stage.jolt();
      onImpact();
    } });
  }, Math.max(0, wait));
}

/**
 * A Gunner's Headshot: a slow, careful shot. It steadies first: a glint comes up on the target's head (from its
 * anchors), and only then does it raise the pistol, a dotted line of light laid from the muzzle to the head as the aim
 * settles. Then a heavier shot: a bigger flare, a fatter tracer, a harder burst at the head, the target's head snapped
 * back by a hard jolt, and a dizzy swirl of pale motes turning round it.
 */
function headshot(stage: MoveStage, { figure, hitAt, head, dir, crit, onImpact }: FigureCtx) {
  const flip = dir < 0;
  const { ahead } = aheadOf(figure, hitAt);
  // The head, a little under its top where the shot goes in: from its anchors, else a bit above where a blow lands.
  const mark = head ? head.clone().setY(head.y - 0.12) : hitAt.clone().setY(hitAt.y + 0.4);
  const top = head ? head.clone() : mark.clone();
  stage.spawnFx("burst", WHITE, flip, { from: mark, to: mark, life: HEADSHOT.steady + HEADSHOT.glint, size: [0.1, 0.7], spin: 0.6, fade: true });
  stage.later(() => {
    const wait = figure.fire();
    if (wait <= 0) stage.lunge();
    const shoot = Math.max(0.2, wait);
    // The gun is up by the time the aim has settled; the line is laid from where it points then.
    const raised = shoot * 0.6;
    stage.later(() => aimLine(stage, { from: muzzleOf(figure, ahead), to: mark, flip, over: shoot - raised }), raised);
    stage.later(() => {
      stage.sound();
      gunShot(stage, { from: muzzleOf(figure, ahead), to: mark, flip, crit, heavy: true, onLand: () => {
        stage.jolt(2.5);
        dizzySwirl(stage, { at: top, flip });
        onImpact();
      } });
    }, shoot);
  }, HEADSHOT.steady);
}

export const moves: Record<string, FigureMove> = {
  rain_of_arrows: { who: "archer", blurb: "Draws and looses a sheaf of arrows straight up, then they come down slanting on the hex and all round it, one after another, each landing with a puff of dust and standing in the ground a moment, a pale ring pulsing out as the first hit.", perform: rainOfArrows },
  pistol_shot: { who: "gunner", ownSound: true, blurb: "Levels its pistol at arm's length and fires: the pistol kicks and its smoke hangs, a flare of fire at the muzzle, a pale tracer streaking at the target with sparks thrown off it, and a flash with sparks and dust flung back where it lands; the target is jolted.", perform: pistolShot },
  headshot: { who: "gunner", ownSound: true, blurb: "Steadies first: a glint comes up on the target's head, then it raises the pistol and a dotted line of light is laid from the muzzle to the head. Then a heavy shot: a big flare, a fat tracer, a hard burst at the head, the target jolted hard, and a dizzy swirl of pale motes turning round its head.", perform: headshot },
  cheap_shot: { who: "bandit", blurb: "Two quick side slashes, a forehand then a backhand: the sword leaves a red trail, and each cut a flat red swipe across the target.", perform: cheapShot },
  stab: { who: "cutthroat", blurb: "A quick straight thrust of the knife, a step in and the arm shot out: a thin line of steel driven in at their chest, a small white flash and a crossed glint at the point, and sparks off it.", perform: cutthroatStab },
  shadowstep: { who: "cutthroat", blurb: "Out of the shadow beside them (it melts into black smoke where it stood and comes out of it beside its target), the same thrust, darker: black smoke shed off it as it draws back, the blade dragging a thick black smear, a dim violet flash and crossed glint at the point, a ring of shadow at their feet and wisps of it curling up off them.", perform: shadowstepStrike },
};
