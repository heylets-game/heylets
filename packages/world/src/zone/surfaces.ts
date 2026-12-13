// The ground. A hex holds at most one surface; it acts on whoever walks
// onto it or starts a turn standing on it, friend and foe alike, and it
// lasts a set number of rounds of a fight. Laying one surface on another
// combines them: fire runs through oil and sets off poison, water puts
// fire out, cold turns water to ice, fire burns slime off and water washes
// it away. Web is burnt or washed away the same, and nothing else lies over it. Fire burns a crate standing in it, too: when it takes hold under
// it, and again every round it is still burning, in a fight or out of one.

import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { tileAt } from "../map";
import { cratesOn, hurtCrate } from "./crates";
import { addCondition, addStacks, inPlay, saveRoll, tick, type Ctx } from "./engine";
import { has } from "./unitstate";
import { rangeFor, rollRange } from "./rules";
import { flies, hovers, inFight, traitOf, solid, span } from "./geometry";
import type { Condition, GroundPower, GroundSurface, SurfaceKind, Unit, ZoneState } from "./types";
import { EFFECT_TICK, ENEMIES, isStacking } from "../content";
import { CONDITION_INFO } from "./conditiontext";
import { TORCH_HELD_ROUNDS, WATER_ROUNDS } from "./kit";
import { enemyTick, hpScale, unitTier } from "./enemystats";

export const SURFACE_INFO: Record<SurfaceKind, { name: string; blurb: string; color: string }> = {
  poison: { name: "Poison", blurb: "Hurts and Poisons whoever enters it or starts a turn in it. Fire sets it off.", color: "#84cc16" },
  fire: { name: "Fire", blurb: "Whoever enters it or starts a turn in it takes 2 damage and is set Burning; more fire starts that Burning over, at the hotter of the two, but doesn't add to it. Water puts it out.", color: "#f97316" },
  oil: { name: "Oil", blurb: "Slick: costs one more to cross. A spark turns every hex of it to fire.", color: "#57534e" },
  water: { name: "Water", blurb: "Leaves whoever crosses it Wet. Cold freezes it.", color: "#38bdf8" },
  ice: { name: "Ice", blurb: "Save or fall Prone and stop. Fire melts it.", color: "#bae6fd" },
  slime: { name: "Slime", blurb: "Sticky: costs one more to cross, and Slows whoever walks into it. Fire burns it off; water washes it away.", color: "#c9f5b8" },
  web: { name: "Web", blurb: "Slows whoever walks into it or starts a turn in it, but a spider on it is Hasted. Fire burns it; water washes it away.", color: "#e8e4f0" },
};

/** Surfaces a creature would rather not walk through: they hurt, or (ice) trip it up. The enemy looks for a way round these. */
export const HARMFUL: ReadonlySet<SurfaceKind> = new Set(["poison", "fire", "ice"]);

/** Ground that hurts, slows or trips whoever crosses it: what Show the Way sweeps away. Water stays. */
export const HINDERING: ReadonlySet<SurfaceKind> = new Set(["poison", "fire", "oil", "ice", "slime", "web"]);

/** Ground only these lay over: anything else put down on it leaves it as it is (web is burnt or washed away, not covered). */
const ONLY_GIVES_TO: Partial<Record<SurfaceKind, readonly SurfaceKind[]>> = { web: ["fire", "water"] };

/**
 * Ground that holds whoever is not at home on it (Slowed for that turn) and speeds whoever is (EnemyDef `homeGround`:
 * `home` for that turn, a spider on web Hasted). `standing`: it acts as their turn starts there too, not only as they walk on.
 */
const HOLDS: Partial<Record<SurfaceKind, { standing: boolean; home: Condition }>> = { web: { standing: true, home: "hasted" } };

/** Whether a unit is at home on this ground (EnemyDef `homeGround`). */
export const atHome = (unit: Unit, kind: SurfaceKind): boolean => unit.side === "enemy" && !!ENEMIES[unit.kind]?.homeGround?.includes(kind);

/** Whether ground of this kind does nothing at all to a unit (EnemyDef `groundImmune`: an ember hound in fire). */
export const groundImmune = (unit: Pick<Unit, "side" | "kind">, kind: SurfaceKind): boolean =>
  unit.side === "enemy" && !!ENEMIES[unit.kind]?.groundImmune?.includes(kind);

/** Whether ground of this kind hurts or trips this unit (HARMFUL, unless it is immune to it): what it steers round. */
export const harms = (unit: Pick<Unit, "side" | "kind">, kind: SurfaceKind | undefined): boolean =>
  !!kind && HARMFUL.has(kind) && !groundImmune(unit, kind);

/** What a fire burning through oil or poison lasts. */
const SPREAD_FIRE_ROUNDS = 2;

/**
 * What each kind of ground does to whoever is caught in it, before what its maker grew it by (GroundSurface `power`):
 * `damage` (on average: rules.ts rangeFor), `applies` (a condition and how much of it: stacks, or turns), `dc` for one it is
 * saved against (ice: Agility, or Prone). Ground that is not here does none of these (oil, web: their own rules).
 * `tiered`: the map's own, and an enemy's, grows with their tier (tierPower).
 */
export const GROUND: Partial<Record<SurfaceKind, { damage?: number; applies?: { kind: Condition; amount: number }; dc?: number; tiered?: boolean }>> = {
  fire: { damage: 2, applies: { kind: "burning", amount: 1 }, tiered: true },
  poison: { damage: 2.5, applies: { kind: "poisoned", amount: 2 }, tiered: true },
  water: { applies: { kind: "wet", amount: 2 } },
  slime: { applies: { kind: "slowed", amount: 1 } },
  ice: { dc: 12, applies: { kind: "prone", amount: 1 } },
};

/** What fire does to whoever enters it or starts a turn in it, besides its Burning (GROUND.fire). */
export const FIRE_TILE_DAMAGE = GROUND.fire!.damage as number;

/**
 * What `tiered` ground is grown by at a tier: its damage, and what the Burning it leaves takes a turn, go up as
 * enemies' HP does (kit.ts hpScale), so it takes about the same share of their health at every tier; the Burning an
 * enemy's leaves (`laid`) goes up as that of its abilities does instead (enemyTick). How many stacks or turns it
 * leaves never grows. The save it asks (ice) never grows.
 * Undefined for ground that does not grow.
 */
export function tierPower(kind: SurfaceKind, tier: number, laid: "map" | "enemy" = "map"): GroundPower | undefined {
  const of = GROUND[kind];
  if (!of?.tiered) return undefined;
  // (`|| 0`: never -0.)
  const more = (base: number) => Math.round(base * (hpScale(undefined, tier) - 1)) || 0;
  const power: GroundPower = {
    ...(of.damage !== undefined ? { damage: more(of.damage) } : {}),
    ...(of.applies && isStacking(of.applies.kind) ? { tick: laid === "enemy" ? enemyTick(of.applies.kind, tier) - EFFECT_TICK[of.applies.kind] : more(EFFECT_TICK[of.applies.kind]) } : {}),
  };
  return Object.values(power).some((n) => n) ? power : undefined;
}

/** A new map's own ground, grown to the map's tier (tierPower). */
export const tierGround = (surfaces: Record<string, GroundSurface>, tier: number): Record<string, GroundSurface> =>
  Object.fromEntries(Object.entries(surfaces).map(([key, s]) => {
    const power = s.power ?? tierPower(s.kind, tier);
    return [key, power ? { ...s, power } : s];
  }));

/** What ground is grown by when whoever lays it does not say: an enemy's by its tier, nobody's by the map's, a hero's not at all. */
function laidPower(state: Ctx["state"], kind: SurfaceKind, by: string | null): GroundPower | undefined {
  if (by === null) return tierPower(kind, state.options.tier);
  const unit = state.units.find((u) => u.id === by);
  return unit?.side === "enemy" ? tierPower(kind, unitTier(unit), "enemy") : undefined;
}

/** What `kind` of ground hurts with, grown by `power`, rolled. 0 for ground that does no harm. */
function groundHurt(ctx: Ctx, kind: SurfaceKind, power: GroundPower | undefined): number {
  const base = GROUND[kind]?.damage;
  if (base === undefined) return 0;
  return rollRange(ctx.rng, rangeFor(base + (power?.damage ?? 0)));
}

/** How much of what `kind` of ground leaves it leaves: stacks, or turns. */
const groundApplies = (kind: SurfaceKind): number => GROUND[kind]?.applies?.amount ?? 1;

/**
 * What a hex of ground does over what its kind always does, from whoever laid it (GroundSurface `power`), as a line for
 * its hover card: "Stronger for whoever laid it: +3 damage, +2 a turn from its Burning." Nobody's (`by` null) goes by the
 * map's tier, and says so. Undefined for ground as its kind is.
 */
export function groundBonusText(ground: Pick<GroundSurface, "kind" | "power"> & Partial<Pick<GroundSurface, "by">>): string | undefined {
  const p = ground.power;
  if (!p) return undefined;
  const of = GROUND[ground.kind];
  // As it is when laid: a hero's is kept finer than a whole point, and rounded then (addStacks).
  const tick = Math.round(p.tick ?? 0);
  const parts = [
    p.damage && of?.damage !== undefined ? `${p.damage > 0 ? "+" : ""}${p.damage} damage` : "",
    tick && of?.applies ? `${tick > 0 ? "+" : ""}${tick} a turn from its ${CONDITION_INFO[of.applies.kind].name}` : "",
    p.dc && of?.dc !== undefined ? `${p.dc > 0 ? "+" : ""}${p.dc} to the save against it` : "",
  ].filter(Boolean);
  const way = Object.values(p).some((n) => n > 0) ? "Stronger" : "Weaker";
  return parts.length > 0 ? `${way} ${ground.by === null ? "at this map's tier" : "for whoever laid it"}: ${parts.join(", ")}.` : undefined;
}

/** What a save against `kind` of ground must reach, grown by `power`. */
const groundDc = (kind: SurfaceKind, power: GroundPower | undefined): number => (GROUND[kind]?.dc ?? 0) + (power?.dc ?? 0);

/**
 * What fire does to a crate, on average, whoever lit it: a crate's HP does not grow with tier. Poison going up does to
 * whoever stands in it what the fire that set it off does (burstDamage).
 */
const BURST_DAMAGE = 3.5;

/** What poison going up does to whoever stands in it, on average: what a hex of the fire that set it off does (GROUND.fire and its `power`). */
const burstDamage = (fire: GroundPower | undefined): number => (GROUND.fire!.damage as number) + (fire?.damage ?? 0);

/**
 * What a surface does to a unit standing on it. `moving` is true as it walks on, false when its turn
 * starts there. Returns true if it must stop where it is (it slipped on ice). `at`: the hex the ground is on (for the
 * combat metrics, which credit what it leaves to whoever laid it there).
 */
function act(ctx: Ctx, unit: Unit, ground: Pick<GroundSurface, "kind" | "power">, at: HexPos, moving: boolean): boolean {
  const { kind, power } = ground;
  // Out of a fight the ground does nobody any harm (inPlay).
  if (unit.down || flies(unit) || !inPlay(ctx, unit)) return false;
  // Cloudstep Boots float over all of it but the flames.
  if (hovers(unit) && kind !== "fire") return false;
  if (groundImmune(unit, kind)) return false;
  const sure = traitOf(unit, "sure_footed") > 0;
  if (kind === "poison") {
    tick(ctx, unit, "poison", groundHurt(ctx, kind, power));
    addCondition(ctx, unit, "poisoned", groundApplies(kind));
  } else if (kind === "fire") {
    // A little every time, and Burning only up to what it leaves: more fire does not pile it up (addStacks).
    tick(ctx, unit, "fire", groundHurt(ctx, kind, power));
    addStacks(ctx, unit, "burning", groundApplies(kind), { tick: EFFECT_TICK.burning + (power?.tick ?? 0), from: { ground: at } });
  } else if (kind === "water") {
    // Already Wet: a further puddle only keeps it so, and nothing is said (no word, no pause, step after step).
    const wet = unit.conditions.find((c) => c.kind === "wet");
    if (wet) wet.rounds = Math.max(wet.rounds, groundApplies(kind));
    else addCondition(ctx, unit, "wet", groundApplies(kind));
  } else if (kind === "slime" && moving && !sure) {
    // Already Slowed: each further hex of it changes nothing, so nothing is said (no word, no pause, step after step).
    if (!has(unit, "slowed")) addCondition(ctx, unit, "slowed", groundApplies(kind));
  } else if (HOLDS[kind] && (moving || HOLDS[kind].standing)) {
    // At home on it, quicker; anyone else, slower. Only for the turn it is in (or starting): out of it, its next turn
    // is its own pace again, as in a Slowing Field.
    const home = atHome(unit, kind);
    if (!home && sure) return false;
    const effect = home ? HOLDS[kind].home : "slowed";
    // Already so: each further hex of it changes nothing, so nothing is said (no word, no pause, step after step).
    if (has(unit, effect)) return false;
    addCondition(ctx, unit, effect, 1);
    const c = unit.conditions.find((x) => x.kind === effect);
    if (c) delete c.fresh;
  } else if (kind === "ice" && moving && !sure) {
    if (!saveRoll(ctx, unit, groundDc(kind, power), "Keep your feet").ok) {
      addCondition(ctx, unit, "prone", groundApplies(kind));
      return true;
    }
  }
  return false;
}

/**
 * What a unit stands in: the ground on its hex, or for a big one (geometry.ts span) the worst of what is under any of
 * its hexes (what harms before what hinders, before water), which acts on it once.
 */
function underfoot(state: Ctx["state"], unit: Unit): { surface: GroundSurface; at: HexPos } | undefined {
  // Ground it is immune to is not counted: a big one half in fire it shrugs off and half in poison is poisoned.
  const all = span(unit)
    .map((at) => ({ surface: state.surfaces[posKey(at)], at }))
    .filter((g): g is { surface: GroundSurface; at: HexPos } => !!g.surface && !groundImmune(unit, g.surface.kind));
  const rank = (s: GroundSurface) => (HARMFUL.has(s.kind) ? 0 : HINDERING.has(s.kind) ? 1 : 2);
  return all.sort((a, b) => rank(a.surface) - rank(b.surface))[0];
}

/** A unit has just stepped onto a hex: whatever is on it acts. Returns true if the unit must stop there. */
export function enterSurface(ctx: Ctx, unit: Unit, flush?: () => void): boolean {
  const under = underfoot(ctx.state, unit);
  if (!under) return false;
  // The way so far is told before what the ground does; ground that does nothing to them leaves the walk one walk.
  const mark = ctx.events.length;
  const stop = act(ctx, unit, under.surface, under.at, true);
  if (flush && ctx.events.length > mark) {
    const said = ctx.events.splice(mark);
    flush();
    ctx.events.push(...said);
  }
  return stop;
}

/**
 * Whether stepping onto ground of `kind` would surely do nothing to `unit`, so a walk need not be shown stopping
 * there (the client foreseeing one: zone/ahead.ts): out of a fight, over it or proof against it, or already as it
 * would leave them (Wet in water, Slowed in slime). It says false for what it cannot be sure of.
 */
export function groundQuiet(state: ZoneState, unit: Unit, kind: SurfaceKind): boolean {
  if (!inFight(state, unit.id) || flies(unit) || (hovers(unit) && kind !== "fire") || groundImmune(unit, kind)) return true;
  if (kind === "water") return has(unit, "wet");
  if (kind === "slime") return has(unit, "slowed") || traitOf(unit, "sure_footed") > 0;
  return false;
}

/** A unit's turn starts: whatever it is standing in acts again. */
export function standInSurface(ctx: Ctx, unit: Unit): void {
  const under = underfoot(ctx.state, unit);
  if (under) act(ctx, unit, under.surface, under.at, false);
}

const fromKey = (key: string): HexPos => {
  const [q, r] = key.split(",").map(Number);
  return { q, r };
};

/** Every hex of the same kind joined to `from`, itself included. */
function joined(surfaces: Record<string, GroundSurface>, grid: Ctx["state"]["map"]["grid"], from: HexPos, kind: SurfaceKind): HexPos[] {
  const seen = new Set([posKey(from)]);
  const out = [from];
  for (let i = 0; i < out.length; i++) {
    for (const n of hexNeighbors(out[i], grid)) {
      const key = posKey(n);
      if (seen.has(key) || surfaces[key]?.kind !== kind) continue;
      seen.add(key);
      out.push(n);
    }
  }
  return out;
}

/**
 * Lay a surface on some hexes, combining it with what is there:
 *
 * - fire on oil or poison: every joined hex of it goes up (poison bursts, hurting whoever stands in it);
 *   fire on water: both are gone; fire on ice: water.
 * - water on fire: both are gone. Poison on fire: it bursts, and the fire stays. Oil on fire feeds it.
 * - ice on water: ice; ice on fire: water.
 *
 * Whoever is standing on a hex that changed is acted on by what it now holds. What is laid carries `power`, what its
 * maker grew it by (GroundSurface `power`), and so does a fire it sets running through oil or poison; what it turns
 * into otherwise (fire on ice leaving water) is as its kind always is. No `power` given: an enemy's ground, and
 * nobody's, goes by tier (laidPower). Oil fed to a fire leaves it burning as hot as it was.
 */
export function placeSurface(ctx: Ctx, hexes: HexPos[], kind: SurfaceKind, rounds: number, by: string | null, power?: GroundPower): void {
  const { surfaces, map } = ctx.state;
  /** What each touched hex ends up holding. */
  const changed = new Map<string, { pos: HexPos; kind: SurfaceKind | null }>();
  /** Each hex of poison going up, and what it does: what the fire that set it off does (burstDamage). */
  const burst = new Map<string, { pos: HexPos; hurt: number }>();
  const given = power ?? laidPower(ctx.state, kind, by);
  const grown = given && Object.values(given).some((n) => n) ? given : undefined;
  const set = (pos: HexPos, to: SurfaceKind | null, life = rounds, heat = to === kind ? grown : undefined) => {
    const key = posKey(pos);
    if (to) surfaces[key] = { kind: to, rounds: life, by, ...(heat ? { power: { ...heat } } : {}) };
    else delete surfaces[key];
    changed.set(key, { pos, kind: to });
  };
  for (const pos of hexes) {
    if (solid(tileAt(map, pos))) continue;
    const there = surfaces[posKey(pos)]?.kind;
    if (there && ONLY_GIVES_TO[there] && !ONLY_GIVES_TO[there]!.includes(kind)) continue;
    if (kind === "fire") {
      if (there === "oil" || there === "poison") {
        for (const p of joined(surfaces, map.grid, pos, there)) {
          if (there === "poison") burst.set(posKey(p), { pos: p, hurt: burstDamage(grown) });
          set(p, "fire", Math.max(rounds, SPREAD_FIRE_ROUNDS));
        }
      } else if (there === "water") set(pos, null);
      else if (there === "ice") set(pos, "water", WATER_ROUNDS);
      // Slime burns off: the hex burns for a moment and is clean after.
      else if (there === "slime") set(pos, "fire", 1);
      else set(pos, "fire");
    } else if (kind === "water") {
      douse(ctx, [pos]);
      if (there === "fire" || there === "slime") set(pos, null);
      else if (there !== "ice") set(pos, "water");
    } else if (kind === "poison") {
      if (there === "fire") burst.set(posKey(pos), { pos, hurt: burstDamage(surfaces[posKey(pos)]!.power) });
      else if (there !== "water") set(pos, "poison");
    } else if (kind === "oil") {
      if (there === "fire") set(pos, "fire", Math.max(rounds, surfaces[posKey(pos)]!.rounds + 1), surfaces[posKey(pos)]!.power);
      else set(pos, "oil");
    } else if (kind === "ice") {
      if (there === "fire") set(pos, "water", WATER_ROUNDS);
      else set(pos, "ice");
    } else if (kind === "slime") {
      // Slime smothers a fire and sticks over anything else.
      if (there === "fire") set(pos, null);
      else set(pos, "slime");
    } else if (kind === "web") {
      // Web thrown onto a fire burns up in it; over anything else it is spun anew.
      if (there !== "fire") set(pos, "web");
    }
  }
  // Told one kind at a time, so the client can draw and sound each change once.
  for (const to of [null, "poison", "fire", "oil", "water", "ice", "slime", "web"] as const) {
    const group = [...changed.values()].filter((c) => c.kind === to).map((c) => c.pos);
    if (group.length > 0) ctx.events.push({ t: "surface", kind: to, hexes: group });
  }
  if (burst.size > 0) ctx.events.push({ t: "burst", hexes: [...burst.values()].map((b) => b.pos) });
  for (const unit of ctx.state.units) {
    // A big one is caught once, however many of its hexes it is caught on.
    const keys = span(unit).map(posKey);
    // A big one caught on several is hurt once, by the hottest.
    const caught = keys.flatMap((key) => (burst.has(key) ? [burst.get(key)!.hurt] : []));
    if (caught.length > 0 && !unit.down && !flies(unit) && inPlay(ctx, unit)) tick(ctx, unit, "fire", rollRange(ctx.rng, rangeFor(Math.max(...caught))));
    const now = keys.find((key) => changed.get(key)?.kind);
    if (now) act(ctx, unit, surfaces[now], fromKey(now), false);
  }
  const burning = [...changed.values()].filter((c) => c.kind === "fire").map((c) => c.pos);
  for (const crate of cratesOn(ctx.state, [...burning, ...[...burst.values()].map((b) => b.pos)])) hurtCrate(ctx, crate, rollRange(ctx.rng, rangeFor(BURST_DAMAGE)), { actor: by, what: "fire" });
}

/** Take surfaces off some hexes. */
export function clearSurfaces(ctx: Ctx, hexes: HexPos[]): void {
  const gone = hexes.filter((p) => ctx.state.surfaces[posKey(p)]);
  for (const p of gone) delete ctx.state.surfaces[posKey(p)];
  if (gone.length > 0) ctx.events.push({ t: "surface", kind: null, hexes: gone });
}

/** A flame touches a hex: oil or poison on it catches, and slime and web burn off. `power`: what the fire it makes is grown by (placeSurface). */
export function ignite(ctx: Ctx, pos: HexPos, by: string | null, power?: GroundPower): void {
  const there = ctx.state.surfaces[posKey(pos)]?.kind;
  if (there === "oil" || there === "poison" || there === "slime" || there === "web") placeSurface(ctx, [pos], "fire", SPREAD_FIRE_ROUNDS, by, power);
}

/**
 * A lit torch lands on a hex: it lies there burning for `rounds`, lighting the dark, and sets alight what
 * will catch (with `power`, as ignite). Into water or onto ice it goes out at once.
 */
export function dropTorch(ctx: Ctx, at: HexPos, rounds: number, by: string | null, power?: GroundPower): void {
  const key = posKey(at);
  const there = ctx.state.surfaces[key]?.kind;
  if (there === "water" || there === "ice") return;
  ignite(ctx, at, by, power);
  ctx.state.lights = { ...(ctx.state.lights ?? {}), [key]: { rounds, by } };
  ctx.events.push({ t: "light", at, on: true });
}

/** Put out a torch lying on these hexes (water thrown on it). */
function douse(ctx: Ctx, hexes: HexPos[]): void {
  for (const p of hexes) {
    const key = posKey(p);
    if (!ctx.state.lights?.[key]) continue;
    delete ctx.state.lights[key];
    ctx.events.push({ t: "light", at: p, on: false });
  }
}

/** A round of the fight has passed: every torch, held or lying, burns a round down, and the spent ones go out. */
export function tickLights(ctx: Ctx): void {
  for (const u of ctx.state.units) {
    if (!u.torch) continue;
    u.torch -= 1;
    if (u.torch <= 0) {
      delete u.torch;
      ctx.events.push({ t: "torch_out", id: u.id });
    }
  }
  for (const [key, light] of Object.entries(ctx.state.lights ?? {})) {
    light.rounds -= 1;
    if (light.rounds > 0) continue;
    delete ctx.state.lights![key];
    const [q, r] = key.split(",").map(Number);
    ctx.events.push({ t: "light", at: { q, r }, on: false });
  }
}

/** Why `unit` cannot pick up a torch lying at `at`, or null if it can. */
export function checkPickup(state: Ctx["state"], unit: Unit, at: HexPos): string | null {
  if (!state.lights?.[posKey(at)]) return "There is no torch burning there.";
  if (unit.side !== "hero") return "Only a hero can take it.";
  if (unit.down) return "Not while you are down.";
  if (hexDistance(unit.pos, at) > 1) return "Go up to it first.";
  return null;
}

/**
 * Pick up a torch burning on the ground: into the hand still lit, with what it has left to burn, or, with a
 * torch already in hand, put out and stowed in the pack (as good as new: it is only rag and a stick).
 */
export function pickUpTorch(ctx: Ctx, unit: Unit, at: HexPos): void {
  const key = posKey(at);
  const light = ctx.state.lights![key];
  delete ctx.state.lights![key];
  ctx.events.push({ t: "light", at, on: false });
  const stowed = (unit.torch ?? 0) > 0;
  if (stowed) unit.items.torch = (unit.items.torch ?? 0) + 1;
  else unit.torch = light.rounds;
  ctx.events.push({ t: "took_torch", id: unit.id, at, stowed });
}

/** Light a torch from the pack, to hold in the off hand. */
export function lightTorch(ctx: Ctx, unit: Unit): void {
  unit.items.torch = (unit.items.torch ?? 0) - 1;
  unit.torch = TORCH_HELD_ROUNDS;
  ctx.events.push({ t: "lit", id: unit.id });
}

/** Why `unit` cannot put away the torch in its hand, or null if it can. */
export function checkStow(unit: Unit): string | null {
  if (unit.side !== "hero") return "Only a hero carries a torch.";
  if (unit.down) return "Not while you are down.";
  return (unit.torch ?? 0) > 0 ? null : "You are not holding a lit torch.";
}

/**
 * Put out the torch in a hand and stow it in the pack (as good as new, as one picked up with a hand full is):
 * a shield set aside for it is taken up again.
 */
export function stowTorch(ctx: Ctx, unit: Unit): void {
  delete unit.torch;
  unit.items.torch = (unit.items.torch ?? 0) + 1;
  ctx.events.push({ t: "torch_stowed", id: unit.id });
}

/** Cold touches a hex: water on it freezes. */
export function chill(ctx: Ctx, pos: HexPos, by: string | null): void {
  if (ctx.state.surfaces[posKey(pos)]?.kind === "water") placeSurface(ctx, [pos], "ice", 3, by);
}

/** A round of the fight has passed: every surface has one less to go, and the spent ones are gone. */
export function tickSurfaces(ctx: Ctx): void {
  // A crate standing in a fire burns on.
  for (const crate of cratesOn(ctx.state, Object.keys(ctx.state.surfaces).filter((k) => ctx.state.surfaces[k].kind === "fire").map(fromKey))) {
    hurtCrate(ctx, crate, rollRange(ctx.rng, rangeFor(BURST_DAMAGE)), { actor: ctx.state.surfaces[posKey(crate.pos)].by, what: "fire" });
  }
  const gone: HexPos[] = [];
  for (const [key, surface] of Object.entries(ctx.state.surfaces)) {
    // What a map's modifier put there stays.
    if (surface.lasting) continue;
    surface.rounds -= 1;
    if (surface.rounds > 0) continue;
    delete ctx.state.surfaces[key];
    const [q, r] = key.split(",").map(Number);
    gone.push({ q, r });
  }
  if (gone.length > 0) ctx.events.push({ t: "surface", kind: null, hexes: gone });
}
