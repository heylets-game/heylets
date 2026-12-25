// What bursts, is sung or is laid round its user, and what is given to an ally: guards, blessings, auras and heals.

import * as THREE from "three";
import { CONDITION_INFO } from "@heylets/world";
import type { SongMood } from "../../SpellFx";
import { defineMove, type MoveCtx, type MoveDef } from "../types";

/** Burst out round its user as the blow comes down (`sung`: as the song takes hold), and struck as it does. */
const bursts = (play: (ctx: MoveCtx) => void, sung = false): MoveDef => defineMove({ gesture: "burst", magic: sung, strikes: "begins", inTurn: true, play });
/** Given or put up, with nobody waiting on it. */
const given = (play: (ctx: MoveCtx) => void, more: Partial<MoveDef> = {}): MoveDef => defineMove({ gesture: "bless", strikes: "never", inTurn: true, ...more, play });

/** Whoever it is for, if not its user. */
const forWhom = (ctx: MoveCtx) => ctx.whom?.id ?? ctx.caster.id;
const theirHex = (ctx: MoveCtx) => ctx.whom?.hex ?? ctx.caster.hex;

/** A ring rolling out from its user, this far. */
export const ring = (reach: number) => bursts((ctx) => ctx.fx.ring(ctx.caster.ground, reach, ctx.color));
/** Flames bursting off its user all round. */
export const nova = bursts((ctx) => ctx.fx.nova(ctx.caster.ground, ctx.color));
/** A chord blared all round, as the bellows close. */
export const blare = bursts((ctx) => ctx.fx.blare(ctx.caster.ground, ctx.color), true);

/** One wide swing through the hexes beside its user, from one end of them to the other. */
export const sweep = bursts((ctx) => {
  const middle = ctx.hexPoint(ctx.caster.hex);
  const angles = ctx.area.map((q) => Math.atan2(q.z - middle.z, q.x - middle.x));
  const across = angles.reduce((v, a) => v.add(new THREE.Vector2(Math.cos(a), Math.sin(a))), new THREE.Vector2());
  const mid = Math.atan2(across.y, across.x);
  const half = Math.max(...angles.map((a) => Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid))))) + 0.45;
  ctx.fx.sweep(ctx.hexPoint(ctx.caster.hex, 0.8).setZ(middle.z), mid - half, mid + half, ctx.color, 1.35);
});

/** A shanty struck up: the song rolls out, and its notes keep coming off the singer for as long as they sing it. */
export const song = (mood: SongMood) =>
  bursts((ctx) => {
    const { id } = ctx.caster;
    ctx.fx.song(ctx.caster.ground, ctx.color, mood);
    ctx.fx.serenade({ key: `song:${id}`, follow: () => ctx.renderer.unitFeet(id), holding: () => ctx.holds(id, ctx.id) }, ctx.color, mood);
  }, true);

/** A bellowed challenge all round, and a "!" over every enemy beside them that hears it. It comes before the "Taunted" it causes. */
export const taunt = given(
  (ctx) => {
    ctx.fx.shout(ctx.caster.ground, ctx.color);
    for (const u of ctx.around(ctx.caster.hex, 1)) {
      const head = u.side !== ctx.caster.side && ctx.renderer.unitHead(u.id);
      if (head) ctx.fx.exclaim(head, ctx.color);
    }
  },
  { gesture: "roar" },
);

/** Their own weight thrown at the one aimed at, slamming into them where it leaves them. */
export const charge = defineMove({
  gesture: "charge",
  strikes: "begins",
  inTurn: true,
  play: ({ whom, fx, hexPoint, color }) => void (whom && fx.slam(hexPoint(whom.shove?.to ?? whom.hex, 0.8), color)),
});

/** A ring closing in round its user like a sight narrowing. */
export const aim = given((ctx) => ctx.fx.focus(ctx.caster.ground, ctx.color), { gesture: "none" });

/** A ring out over its reach, and then a lighthouse's beams sweeping round its user for as long as they carry it. */
export const beacon = given((ctx) => {
  const { id } = ctx.caster;
  ctx.fx.ring(ctx.caster.ground, 3.4, ctx.color, 0.7);
  ctx.fx.beacon({ key: `beacon:${id}`, follow: () => ctx.renderer.unitHead(id), holding: () => ctx.holds(id, "beacon") }, ctx.color);
});
/** A ring out over its reach, and then a ring on the ground round its user for as long as they carry it. */
export const aura = given((ctx) => {
  const { id } = ctx.caster;
  ctx.fx.ring(ctx.caster.ground, 3.4, ctx.color, 0.7);
  ctx.fx.aura({ key: `${ctx.id}:${id}`, follow: () => ctx.renderer.unitFeet(id), holding: () => ctx.holds(id, ctx.id) }, ctx.color);
});

/** A ward going up round its user and every ally in reach. */
export const wards = given((ctx) => {
  ctx.fx.ring(ctx.caster.ground, 3.4, ctx.color, 0.6);
  for (const u of ctx.around(ctx.caster.hex, 2)) if (u.side === ctx.caster.side) ctx.fx.ward(ctx.hexPoint(u.hex, 0.3), ctx.color);
});

/** A path of light laid to the ally helped; the heal itself shows as it lands. */
export const way = given((ctx) => ctx.whom && ctx.fx.way(ctx.caster.ground, ctx.hexPoint(ctx.whom.hex, 0.05), ctx.color), { heals: "own" });

/** Starfire on whoever it is for, for as long as they carry it: one look and one colour, whichever ability gave it. */
const lit = (ctx: MoveCtx) => {
  const holder = forWhom(ctx);
  ctx.fx.starfire({ key: `star:${holder}`, follow: () => ctx.renderer.unitHead(holder), holding: () => ctx.holds(holder, "north_star") }, CONDITION_INFO.north_star.color);
};
/** It catches on them in a flare of the ability's own colour. */
export const starfire = given(
  (ctx) => {
    ctx.fx.flash(ctx.hexPoint(theirHex(ctx), 1.1), ctx.color, 2);
    lit(ctx);
  },
  { heals: "own" },
);

/** How high over whoever it is for a star's rays come down from, how long after it flares there, and how thick they are. */
const RAYS = { high: 3.2, after: 0.3, width: 0.42 };
/** The same, given by a star flaring high over them, and a ray of its light coming down on each foe it strikes, all of them at once. */
export const starrays = given(
  (ctx) => {
    lit(ctx);
    const star = ctx.hexPoint(theirHex(ctx), RAYS.high);
    ctx.fx.flash(star, ctx.color, 2.6);
    ctx.after(RAYS.after, () => {
      for (const foe of ctx.targets) {
        if (foe.side === ctx.caster.side) continue;
        ctx.fx.beam(star, foe.chest, ctx.color, RAYS.width);
        ctx.fx.burst(foe.chest, ctx.color, 10);
        ctx.fx.ring(foe.ground, 1.3, ctx.color, 0.45);
      }
      ctx.strikeAll();
    });
  },
  { heals: "own", strikes: "manual", inTurn: false },
);

/** A guard put up: a wall of light round whoever does. `then`: what else is seen of it. */
export const guard = (then?: (ctx: MoveCtx, on: THREE.Vector3) => void, gesture: "brace" | "bless" = "brace") =>
  given(
    (ctx) => {
      const on = ctx.hexPoint(theirHex(ctx), 0.3);
      ctx.fx.ward(on, ctx.color);
      then?.(ctx, on);
    },
    { gesture },
  );
/** A guard, and the sea breaking on it. */
export const breaker = guard((ctx, on) => ctx.fx.breaker(on, ctx.color));

/** A heal: the gesture alone, for it shows as it lands on each (MoveDef `heals`). `sung`: in music notes. */
export const heal = given(() => {}, { heals: "own" });
export const sungHeal = given(() => {}, { heals: "sung" });

/** Motes of light rising off whoever is helped (`sung`: notes), and whatever more is seen on them. */
export const motes = (o: { sung?: boolean; then?: (ctx: MoveCtx) => void } = {}) =>
  given(
    (ctx) => {
      ctx.fx.motes(ctx.hexPoint(theirHex(ctx), 0.3), ctx.color, !!o.sung);
      o.then?.(ctx);
    },
    { heals: o.sung ? "sung" : "own" },
  );
/** A jig: notes, and their feet made light. */
export const jig = motes({ sung: true, then: (ctx) => ctx.fx.jig(ctx.hexPoint(theirHex(ctx), 0.05), ctx.color) });

/** Gone in a puff of smoke, where they come out of it. */
export const smoke = given((ctx) => ctx.fx.puff(ctx.hexPoint(ctx.pointed ?? theirHex(ctx), 0.3)));
/** Everyone it hides goes in smoke: its user, and every ally beside them. */
export const smokes = given((ctx) => {
  for (const u of ctx.around(ctx.caster.hex, 1)) if (u.side === ctx.caster.side) ctx.fx.puff(ctx.hexPoint(u.hex, 0.3));
});

/** A call for help: water breaks where the help comes up. */
export const called = given((ctx) => (ctx.pointed ? ctx.fx.erupt([ctx.hexPoint(ctx.pointed, 0.05)], ctx.color, "water") : ctx.fx.motes(ctx.hexPoint(theirHex(ctx), 0.3), ctx.color, false)));
