// Spells let go at a spot, along a line or over an area, once for everyone they take in: out of the sky, up out of the
// ground, across it or rolling over it.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { EruptStyle } from "../../SpellFx";
import { defineMove, type MoveAim, type MoveCtx, type MoveDef } from "../types";

/** Cast, and struck as it is let go: what it does to each is told after, one by one. */
const cast = (play: (ctx: MoveCtx) => void, more: Partial<MoveDef> = {}): MoveDef => defineMove({ strikes: "begins", inTurn: true, ...more, play });
/** Cast, and struck as what is let go lands (its `play` says when: ctx.strikeAll). */
const flung = (play: (ctx: MoveCtx) => void, more: Partial<MoveDef> = {}): MoveDef => cast(play, { strikes: "manual", ...more });

const middleOf = (points: readonly THREE.Vector3[]) => points.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(points.length);
/** The hexes covered, nearest its user first, at this height. */
const outward = (o: { covered: readonly HexPos[]; hexPoint: MoveCtx["hexPoint"] }, from: THREE.Vector3, lift?: number) => o.covered.map((h) => o.hexPoint(h, lift)).sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
const last = <T,>(of: readonly T[]) => of[of.length - 1] ?? null;
/** The ground where it is aimed, a little above it. */
const spotOf = (ctx: MoveCtx) => (ctx.pointed ? ctx.hexPoint(ctx.pointed, 0.05) : null);
/** Facing where it is aimed; the first hex it covers; or the last. */
const atAim = (o: MoveAim) => (o.aimed ? o.hexPoint(o.aimed, 0.05) : null);
const atFirst = (o: MoveAim) => {
  const on = o.covered[0] ?? o.aimed;
  return on ? o.hexPoint(on) : null;
};
const atLast = (o: MoveAim) => (o.covered.length > 0 ? o.hexPoint(last(o.covered)!, 0.9) : null);
/** Facing the middle of all it covers. */
const atMiddle = (lift?: number) => (o: MoveAim) => (o.covered.length > 0 ? middleOf(o.covered.map((h) => o.hexPoint(h, lift))) : atAim(o));

/** Let go at the spot it is aimed at. */
const atSpot = (play: (ctx: MoveCtx, at: THREE.Vector3) => void) =>
  cast((ctx) => {
    const at = spotOf(ctx);
    if (at) play(ctx, at);
  });

/** A rock out of the sky onto where it is aimed, or whoever it is aimed at. */
export const meteor = flung((ctx) => {
  const at = spotOf(ctx);
  if (!at) return ctx.strikeAll();
  ctx.fx.launch("meteor", ctx.caster.shotFrom, at, ctx.color, () => {
    ctx.strikeAll();
    ctx.fx.ring(at, 2.6, ctx.color);
  });
}, { faces: atAim });

/** A bolt lobbed to the hex aimed at, then a ring rolling out from it. */
export const lob = flung((ctx) => {
  const at = spotOf(ctx);
  if (!at) return ctx.strikeAll();
  ctx.fx.launch("bolt", ctx.caster.shotFrom, at, ctx.color, () => {
    ctx.strikeAll();
    ctx.fx.ring(at, 2.4, ctx.color);
  });
});

/** A bolt of lightning out of the sky onto the hex aimed at. */
export const storm = atSpot((ctx, at) => {
  ctx.fx.strike(at, ctx.color);
  ctx.fx.ring(at, 2.6, ctx.color);
});

/** A rain cloud gathering over the hex aimed at (the cloud itself is drawn with the weather, TacticsLayer). */
export const rain = atSpot((ctx, at) => ctx.fx.gather(at, ctx.color));

/** The sky over the hex aimed at turned red. */
export const omen = atSpot((ctx, at) => ctx.fx.omen(at, ctx.color));

/** A flare shot onto the hex marked. */
export const flare = atSpot((ctx, at) => ctx.fx.chart(ctx.caster.shotFrom, at, ctx.color));

/** A roar of voices converging on the hex aimed at and bursting there. */
export const chorus = flung((ctx) => {
  const at = spotOf(ctx);
  if (at) ctx.fx.chorus(ctx.caster.shotFrom, at, ctx.color, ctx.strikeAll);
  else ctx.strikeAll();
});

/** A thunderclap at the one aimed at: crescents of sound and light racing out to them. */
export const thunderclap = flung((ctx) => (ctx.whom ? ctx.fx.thunder(ctx.caster.shotFrom, ctx.whom.shotAt, ctx.color, ctx.strikeAll) : ctx.strikeAll()), { faces: atAim });

/** A beam along the line; or, with no line to run down, to the one aimed at. */
export const beam = cast(
  (ctx) => {
    const end = last(ctx.covered);
    const to = end ? ctx.hexPoint(end, 0.9) : ctx.whom?.shotAt;
    if (to) ctx.fx.beam(ctx.caster.shotFrom, to, ctx.color);
  },
  { faces: (o) => atLast(o) ?? atAim(o) },
);

/**
 * Lines of starlight from the star it is cast at through each ally in turn, as they stood when it was cast. The star comes
 * out first, the lines run from it one after another, and it fades once the last is drawn. With no one to join, a beam.
 */
export const starlines = cast(
  (ctx) => {
    if (ctx.links.length === 0) return void beam.play(ctx);
    ctx.fx.star(ctx.hexPoint(ctx.links[0]![0], 0.9), ctx.color, 0.25 + ctx.links.length * 0.14 + 0.35);
    ctx.links.forEach(([a, b], i) => ctx.after(0.25 + i * 0.14, () => ctx.fx.beam(ctx.hexPoint(a, 0.9), ctx.hexPoint(b, 0.9), ctx.color)));
  },
  { faces: (o) => (o.links.length > 0 ? o.hexPoint(o.links[0]![0], 0.9) : atLast(o)) },
);

/** Every light put out at once: a crescent moon over each that was lit. */
export const snuff = cast((ctx) => ctx.area.forEach((spot, i) => ctx.after(i * 0.07, () => ctx.fx.snuff(spot, ctx.color))), { faces: atFirst });

/** A gust of wind sweeping over the hexes it covers. */
export const gust = cast((ctx) => ctx.fx.gust(ctx.caster.ground, ctx.covered.map((h) => ctx.hexPoint(h, 0.05)), ctx.color), {
  faces: (o) => (o.covered.length > 0 ? o.hexPoint(o.covered[Math.floor(o.covered.length / 2)]!, 0.05) : null),
});

/** One whirlpool over the middle of all it covers, wide enough to take them in, dragging everything in it down. */
export const whirl = cast(
  (ctx) => {
    const aim = spotOf(ctx);
    if (!aim) return;
    const spots = ctx.covered.map((h) => ctx.hexPoint(h, 0.05));
    const at = spots.length > 0 ? middleOf(spots) : aim;
    const reach = Math.max(0, ...spots.map((p) => p.clone().sub(at).setY(0).length()));
    ctx.fx.whirl(at, ctx.color, Math.max(1.6, reach + 1));
  },
  { faces: atMiddle(0.05) },
);

/** A blast of sound down a line. */
export const blast = cast(
  (ctx) => {
    const end = last(outward(ctx, ctx.caster.shotFrom, 0.9));
    if (end) ctx.fx.blast(ctx.caster.shotFrom, end, ctx.color);
  },
  { faces: (o) => last(outward(o, o.from, 0.9)) },
);

/** A ball of water lobbed onto the middle of the hexes it covers, bursting in a splash over all of them. */
export const splash = flung((ctx) => (ctx.area.length > 0 ? ctx.fx.splash(ctx.caster.shotFrom, ctx.area.slice(), ctx.color, ctx.strikeAll) : ctx.strikeAll()), { faces: atMiddle(), heals: "own" });

/** A wave of water rolling out along the line, striking each one as it reaches them. */
export const wave = cast((ctx) => ctx.covered.length > 0 && ctx.fx.wave(ctx.caster.shotFrom, outward(ctx, ctx.caster.shotFrom), ctx.color), { faces: (o) => last(outward(o, o.from)), rolls: true });

/**
 * Something up out of the ground under everything it covers (thorns, coral, water, light, rust); or, struck at one (thorns,
 * kelp), under them, and staying wound round them, wherever they go, for as long as they are Slowed or Stunned by it.
 */
export const erupts = (style?: EruptStyle) =>
  cast((ctx) => {
    if (ctx.covered.length > 0) return ctx.fx.erupt(ctx.area.slice(), ctx.color, style);
    const caught = ctx.whom;
    if (!caught) return;
    ctx.fx.erupt([ctx.hexPoint(caught.hex)], ctx.color, style, {
      key: caught.id,
      follow: () => ctx.renderer.unitFeet(caught.id),
      holding: () => ctx.holds(caught.id, "slowed") || ctx.holds(caught.id, "stunned"),
    });
  }, { faces: atFirst });

/** A mark pressed on the one aimed at as the hand points, and held over them for as long as they carry it (the Black Spot). */
export const spot = cast((ctx) => {
  const marked = ctx.whom?.id;
  if (marked) ctx.fx.spot({ key: `spot:${marked}`, follow: () => ctx.renderer.unitHead(marked), holding: () => ctx.holds(marked, "black_spot") }, ctx.color);
}, { faces: atAim });
