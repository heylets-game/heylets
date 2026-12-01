// The ground. A hex holds at most one surface; it acts on whoever walks
// onto it or starts a turn standing on it, friend and foe alike, and it
// lasts a set number of rounds of a fight. Laying one surface on another
// combines them: fire runs through oil and sets off poison, water puts
// fire out, cold turns water to ice, fire burns slime off and water washes
// it away. Web is burnt or washed away the same, and nothing else lies over it. Fire burns a crate standing in it, too: when it takes hold under
// it, and again every round it is still burning, in a fight or out of one.

import { hexDistance, hexNeighbors, posKey, type HexPos } from "@gantt-quest/core";
import { tileAt } from "../map";
import { cratesOn, hurtCrate } from "./crates";
import { addCondition, addStacks, has, inPlay, saveRoll, tick, type Ctx } from "./engine";
import { rollDice, type Dice } from "./rules";
import { flies, hovers, traitOf, solid, span } from "./geometry";
import type { Condition, GroundPower, GroundSurface, SurfaceKind, Unit } from "./types";
import { ENEMIES } from "../content";
import { TORCH_HELD_ROUNDS } from "./kit";

export const SURFACE_INFO: Record<SurfaceKind, { name: string; blurb: string; color: string }> = {
  poison: { name: "Poison", blurb: "Hurts and Poisons whoever enters it or starts a turn in it. Fire sets it off.", color: "#84cc16" },
  fire: { name: "Fire", blurb: "Whoever enters it or starts a turn in it takes 2 damage and a stack of Burning. Water puts it out.", color: "#f97316" },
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
 * `damage` (a number, or dice to roll), `applies` (a condition and how much of it: stacks, or turns), `dc` for one it is
 * saved against (ice: Agility, or Prone). Ground that is not here does none of these (oil, web: their own rules).
 */
export const GROUND: Partial<Record<SurfaceKind, { damage?: number | Dice; applies?: { kind: Condition; amount: number }; dc?: number }>> = {
  fire: { damage: 2, applies: { kind: "burning", amount: 1 } },
  poison: { damage: { n: 1, d: 4, plus: 0 }, applies: { kind: "poisoned", amount: 2 } },
  water: { applies: { kind: "wet", amount: 2 } },
  slime: { applies: { kind: "slowed", amount: 1 } },
  ice: { dc: 12, applies: { kind: "prone", amount: 1 } },
};

/** What fire does to whoever enters it or starts a turn in it, besides its Burning (GROUND.fire). */
export const FIRE_TILE_DAMAGE = GROUND.fire!.damage as number;

/** What `kind` of ground hurts with, grown by `power`: its number, or its dice rolled. 0 for ground that does no harm. */
function groundHurt(ctx: Ctx, kind: SurfaceKind, power: GroundPower | undefined): number {
  const base = GROUND[kind]?.damage;
  if (base === undefined) return 0;
  return Math.max(0, (typeof base === "number" ? base : rollDice(ctx.rng, base)) + (power?.damage ?? 0));
}

/** How much of what `kind` of ground leaves it leaves, grown by `power`: never less than 1. */
const groundApplies = (kind: SurfaceKind, power: GroundPower | undefined): number => Math.max(1, (GROUND[kind]?.applies?.amount ?? 1) + (power?.applies ?? 0));

/** How what a kind of ground leaves is counted, for its bonus line (groundBonusText). */
const APPLIES_AS: Partial<Record<Condition, string>> = {
  burning: "stacks of Burning",
  poisoned: "turns of Poisoned",
  wet: "turns of Wet",
  slowed: "turns of Slowed",
  prone: "turns of Prone",
};

/**
 * What a hex of ground does over what its kind always does, from whoever laid it (GroundSurface `power`), as a line for
 * its hover card: "Stronger for its maker: +3 damage, +2 stacks of Burning." Undefined for ground as its kind is.
 */
export function groundBonusText(ground: Pick<GroundSurface, "kind" | "power">): string | undefined {
  const p = ground.power;
  if (!p) return undefined;
  const of = GROUND[ground.kind];
  const parts = [
    p.damage && of?.damage !== undefined ? `${p.damage > 0 ? "+" : ""}${p.damage} damage` : "",
    p.applies && of?.applies ? `${p.applies > 0 ? "+" : ""}${p.applies} ${APPLIES_AS[of.applies.kind] ?? of.applies.kind}` : "",
    p.dc && of?.dc !== undefined ? `${p.dc > 0 ? "+" : ""}${p.dc} to the save against it` : "",
  ].filter(Boolean);
  return parts.length > 0 ? `Stronger for whoever laid it: ${parts.join(", ")}.` : undefined;
}

/** What a save against `kind` of ground must reach, grown by `power`. */
const groundDc = (kind: SurfaceKind, power: GroundPower | undefined): number => (GROUND[kind]?.dc ?? 0) + (power?.dc ?? 0);

const d = (ctx: Ctx, sides: number) => ctx.rng.int(1, sides);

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
    addCondition(ctx, unit, "poisoned", groundApplies(kind, power));
  } else if (kind === "fire") {
    // A little at once, and Burning every time it does.
    tick(ctx, unit, "fire", groundHurt(ctx, kind, power));
    addStacks(ctx, unit, "burning", groundApplies(kind, power), { ground: at });
  } else if (kind === "water") {
    addCondition(ctx, unit, "wet", groundApplies(kind, power));
  } else if (kind === "slime" && moving && !sure) {
    // Already Slowed: each further hex of it changes nothing, so nothing is said (no word, no pause, step after step).
    if (!has(unit, "slowed")) addCondition(ctx, unit, "slowed", groundApplies(kind, power));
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
    if (!saveRoll(ctx, unit, "agi", groundDc(kind, power), "Keep your feet").ok) {
      addCondition(ctx, unit, "prone", groundApplies(kind, power));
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
  flush?.();
  return act(ctx, unit, under.surface, under.at, true);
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
 * into otherwise (fire on ice leaving water) is as its kind always is.
 */
export function placeSurface(ctx: Ctx, hexes: HexPos[], kind: SurfaceKind, rounds: number, by: string | null, power?: GroundPower): void {
  const { surfaces, map } = ctx.state;
  /** What each touched hex ends up holding. */
  const changed = new Map<string, { pos: HexPos; kind: SurfaceKind | null }>();
  const burst = new Map<string, HexPos>();
  const grown = power && Object.values(power).some((n) => n) ? power : undefined;
  const set = (pos: HexPos, to: SurfaceKind | null, life = rounds) => {
    const key = posKey(pos);
    if (to) surfaces[key] = { kind: to, rounds: life, by, ...(to === kind && grown ? { power: { ...grown } } : {}) };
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
          if (there === "poison") burst.set(posKey(p), p);
          set(p, "fire", Math.max(rounds, SPREAD_FIRE_ROUNDS));
        }
      } else if (there === "water") set(pos, null);
      else if (there === "ice") set(pos, "water", 2);
      // Slime burns off: the hex burns for a moment and is clean after.
      else if (there === "slime") set(pos, "fire", 1);
      else set(pos, "fire");
    } else if (kind === "water") {
      douse(ctx, [pos]);
      if (there === "fire" || there === "slime") set(pos, null);
      else if (there !== "ice") set(pos, "water");
    } else if (kind === "poison") {
      if (there === "fire") burst.set(posKey(pos), pos);
      else if (there !== "water") set(pos, "poison");
    } else if (kind === "oil") {
      if (there === "fire") set(pos, "fire", Math.max(rounds, surfaces[posKey(pos)]!.rounds + 1));
      else set(pos, "oil");
    } else if (kind === "ice") {
      if (there === "fire") set(pos, "water", 2);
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
  if (burst.size > 0) ctx.events.push({ t: "burst", hexes: [...burst.values()] });
  for (const unit of ctx.state.units) {
    // A big one is caught once, however many of its hexes it is caught on.
    const keys = span(unit).map(posKey);
    if (keys.some((key) => burst.has(key)) && !unit.down && !flies(unit) && inPlay(ctx, unit)) tick(ctx, unit, "fire", d(ctx, 6) + (kind === "fire" ? (grown?.damage ?? 0) : 0));
    const now = keys.find((key) => changed.get(key)?.kind);
    if (now) act(ctx, unit, surfaces[now], fromKey(now), false);
  }
  const burning = [...changed.values()].filter((c) => c.kind === "fire").map((c) => c.pos);
  for (const crate of cratesOn(ctx.state, [...burning, ...burst.values()])) hurtCrate(ctx, crate, d(ctx, 6), { actor: by, what: "fire" });
}

/** Take surfaces off some hexes. */
export function clearSurfaces(ctx: Ctx, hexes: HexPos[]): void {
  const gone = hexes.filter((p) => ctx.state.surfaces[posKey(p)]);
  for (const p of gone) delete ctx.state.surfaces[posKey(p)];
  if (gone.length > 0) ctx.events.push({ t: "surface", kind: null, hexes: gone });
}

/** A flame touches a hex: oil or poison on it catches, and slime and web burn off. */
export function ignite(ctx: Ctx, pos: HexPos, by: string | null): void {
  const there = ctx.state.surfaces[posKey(pos)]?.kind;
  if (there === "oil" || there === "poison" || there === "slime" || there === "web") placeSurface(ctx, [pos], "fire", SPREAD_FIRE_ROUNDS, by);
}

/**
 * A lit torch lands on a hex: it lies there burning for `rounds`, lighting the dark, and sets alight what
 * will catch. Into water or onto ice it goes out at once.
 */
export function dropTorch(ctx: Ctx, at: HexPos, rounds: number, by: string | null): void {
  const key = posKey(at);
  const there = ctx.state.surfaces[key]?.kind;
  if (there === "water" || there === "ice") return;
  ignite(ctx, at, by);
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
      letGoTorch(u);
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

/** Light a torch to hold, from the pack. In the main hand the weapon is put away and the torch is swung instead. */
export function lightTorch(ctx: Ctx, unit: Unit, hand?: "main"): void {
  unit.items.torch = (unit.items.torch ?? 0) - 1;
  unit.torch = TORCH_HELD_ROUNDS;
  if (hand === "main") {
    unit.torchHand = "main";
    unit.stowed = unit.abilities;
    unit.abilities = ["torch_swing"];
  }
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
 * a weapon put away for it, or a shield set aside, is taken up again.
 */
export function stowTorch(ctx: Ctx, unit: Unit): void {
  letGoTorch(unit);
  unit.items.torch = (unit.items.torch ?? 0) + 1;
  ctx.events.push({ t: "torch_stowed", id: unit.id });
}

/** The torch in a hand is gone (burnt out, thrown, or put away): a weapon put away for it is taken up again. */
export function letGoTorch(unit: Unit): void {
  delete unit.torch;
  if (unit.torchHand === "main") unit.abilities = unit.stowed ?? unit.abilities;
  delete unit.torchHand;
  delete unit.stowed;
}

/** Cold touches a hex: water on it freezes. */
export function chill(ctx: Ctx, pos: HexPos, by: string | null): void {
  if (ctx.state.surfaces[posKey(pos)]?.kind === "water") placeSurface(ctx, [pos], "ice", 3, by);
}

/** A round of the fight has passed: every surface has one less to go, and the spent ones are gone. */
export function tickSurfaces(ctx: Ctx): void {
  // A crate standing in a fire burns on.
  for (const crate of cratesOn(ctx.state, Object.keys(ctx.state.surfaces).filter((k) => ctx.state.surfaces[k].kind === "fire").map(fromKey))) {
    hurtCrate(ctx, crate, d(ctx, 6), { actor: ctx.state.surfaces[posKey(crate.pos)].by, what: "fire" });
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
