// What an ability does, for either side (docs/combat-effects-design.md): who or where it reaches, how it lands on each,
// and what it does then. combat.ts useAbility carries out any spec for any user, whichever side wrote it (decision R8):
// it finds foes by the user's side, never the ability's. How big its numbers are is the user's side's own (numbers.ts).
//
// The data is still written each side's own way (an enemy's EnemyAbilityDef, a hero's AbilityDef and Tactic), and the
// adapters here build a spec from it. When a new thing an ability can do is wanted, it is an Effect here, carried out
// once in useAbility, for both sides.

import type { AbilityDef, Inflict } from "../content";
import type { RollRange } from "./rules";
import type { Spread } from "./geometry";
import type { Drain } from "./unless";
import type { KinCall, TetherLook } from "./enemyabilities";
import { SPLASH_SHARE, type EnemyStrike, type Tactic } from "./kit";
import type { FieldKind, SurfaceKind } from "./types";

/** An ability, as useAbility carries it out. */
export interface AbilitySpec {
  id: string;
  name: string;
  /** Who or where it reaches, and so who it lands on. */
  reach: Reach;
  /** How it lands on each it reaches. */
  lands: Landing;
  /** What it does besides its damage and what it leaves (Numbers), each at its own moment of the use (useAbility). */
  effects: Effect[];
  /**
   * Using it is an attack: it spends a use of each spur its user carries (engine.ts attackMade). Each side's rule for
   * now: a hero's ability that does harm, an enemy's every attack (decision R4 settles one rule, in phase 3).
   */
  attack: boolean;
  /** Its user stays Unseen for it (going Unseen again, a pocket picked unseen): any other ability gives them away once it is done. */
  keepsUnseen?: boolean;
}

/**
 * Who or where an ability reaches. Of those it reaches, it lands only on foes of its user, unless it says it catches
 * allies (decision R6): ground it leaves hurts whoever stands on it all the same. Nobody `away` is ever caught.
 */
export type Reach =
  /** Nobody but its user, or nobody at all (a field round it, a dive, a strike at the ship). */
  | { kind: "self" }
  /** Every ally of its user standing in the fight within `range`, itself left out: heard round corners, needing no line (alliesReached). */
  | { kind: "allies"; range: number }
  /** One target, `range` away at most: by hand if `melee`, after a leap to beside them first if `leap`. */
  | { kind: "single"; range: number; melee: boolean; leap?: boolean }
  /** Every foe within `range` of its user and in its sight, hidden or out of the fight (decision C4: an enemy's "burst"). */
  | { kind: "around"; range: number }
  /**
   * Everyone on the hexes of `spread`, aimed at a hex (spreadHexes): foes, or (`own`) its user's own side in the fight,
   * itself too. With no `spread`, the hex aimed at alone.
   */
  | { kind: "spread"; spread?: Spread; catches: "foes" | "own" }
  /** A dash `range` hexes long through everyone in the way, its user coming to rest beyond (dashWay). */
  | { kind: "dash"; range: number }
  /**
   * For now, a hero's ability not yet moved onto these shapes: its kind's own code (combat.ts ABILITY_KINDS), true if it
   * landed. It goes once every kind is moved (docs/combat-effects-design.md phase 2).
   */
  | { kind: "heroKind"; run(wasUnseen: boolean): boolean };

/** How an ability lands on each it reaches. */
export type Landing =
  /** A roll to hit against their defence. */
  | { kind: "hit" }
  /** Their save against it, a success taking a weak hit. */
  | { kind: "save" }
  /** It lands, with no roll. */
  | { kind: "sure" };

/** Something an ability does, besides its damage and what it leaves (both Numbers'). */
export type Effect =
  /** Left on its user once it has landed (AbilityDef `selfEffect`). */
  | { kind: "self"; inflict: Inflict }
  /** Its user may move `hexes` more this turn once it is done (Tactic `stride`). */
  | { kind: "stride"; hexes: number }
  /** Its user grows back a share of what its blow tore off (unless.ts Drain). */
  | { kind: "drain"; drain: Drain }
  /** The shock of a blow that gets through pulses out onto every other foe beside its target, `share` of it (a critical's too); a save makes it weak. */
  | { kind: "splash"; share: number; minGap: 0 | 1 }
  /** Fettered where they stand, on a save against it that fails (combat.ts fetter). */
  | { kind: "tether"; reach: number; turns: number; look?: TetherLook }
  /** Ground left where it lands: every hex of a spread, or where a blow that gets through struck. */
  | { kind: "ground"; surface: SurfaceKind; rounds: number }
  /** Water where a blow that gets through struck freezes (surfaces.ts chill). */
  | { kind: "chill" }
  /** Pushed `hexes` straight away from its user by a blow that gets through. */
  | { kind: "push"; hexes: number }
  /** Healed by `dice`, rolled for each. */
  | { kind: "heal"; dice: RollRange }
  /** Frenzied for `attacks` attacks. */
  | { kind: "frenzy"; attacks: number }
  /** Its user carries a field round it (combat.ts raiseField). */
  | { kind: "field"; rounds: number; radius: number; field: FieldKind }
  /** More of its kind come to stand beside it (summon.ts callKin). */
  | { kind: "summon"; call: KinCall }
  /** It strikes the ship it is beside: `dice` off her hull, taking hold of her nearest mast for `grip` rounds. */
  | { kind: "hull"; dice: RollRange; grip?: number }
  /** It goes under and comes up across the ship (voyage.ts diveSpot). */
  | { kind: "dive" }
  /** The ground round it shakes by its damage, and heaves again by `aftershock` as its next turn begins (weather.ts makeQuake). */
  | { kind: "quake"; aftershock: { dice: RollRange; saveOr?: EnemyStrike["saveOr"] } };

/** The effect of `kind` an ability has, if it has one. */
export const effectOf = <K extends Effect["kind"]>(spec: AbilitySpec, kind: K): Extract<Effect, { kind: K }> | undefined =>
  spec.effects.find((e): e is Extract<Effect, { kind: K }> => e.kind === kind);

const strikeSpecs = new WeakMap<EnemyStrike, AbilitySpec>();

/** An enemy's ability, as a spec (built once for each strike: they are built once for each enemy, grown with its tier). */
export function specOfStrike(strike: EnemyStrike): AbilitySpec {
  let spec = strikeSpecs.get(strike);
  if (!spec) strikeSpecs.set(strike, (spec = buildStrikeSpec(strike)));
  return spec;
}

function buildStrikeSpec(strike: EnemyStrike): AbilitySpec {
  const { kit } = strike;
  const base = { id: strike.id, name: strike.name };
  const none = { ...base, lands: { kind: "sure" } as Landing };
  // Its own side's, and the ship's: no attack, so no spur is spent.
  if (kit.rally) return { ...none, reach: { kind: "allies", range: strike.range }, effects: [{ kind: "frenzy", attacks: kit.rally.attacks }], attack: false };
  if (kit.field) return { ...none, reach: { kind: "self" }, effects: [{ kind: "field", rounds: kit.field.rounds, radius: kit.field.radius, field: kit.field.kind }], attack: false };
  if (kit.summon) return { ...none, reach: { kind: "self" }, effects: [{ kind: "summon", call: kit.summon }], attack: false };
  if (kit.heal) return { ...none, reach: { kind: "spread", spread: kit.spread, catches: "own" }, effects: [{ kind: "heal", dice: kit.heal }], attack: false };
  if (kit.hull) return { ...none, reach: { kind: "self" }, effects: [{ kind: "hull", dice: kit.hull, ...(kit.grip ? { grip: kit.grip.rounds } : {}) }], attack: false };
  if (kit.dive) return { ...none, reach: { kind: "self" }, effects: [{ kind: "dive" }], attack: false };
  // An attack.
  const effects: Effect[] = [];
  if (kit.drain) effects.push({ kind: "drain", drain: kit.drain });
  if (kit.splash) effects.push({ kind: "splash", share: SPLASH_SHARE, minGap: 1 });
  if (kit.tether) effects.push({ kind: "tether", ...kit.tether });
  if (kit.surface) effects.push({ kind: "ground", surface: kit.surface.kind, rounds: kit.surface.rounds });
  if (kit.chills) effects.push({ kind: "chill" });
  const push = kit.push === true ? 1 : kit.push || 0;
  if (push) effects.push({ kind: "push", hexes: push });
  const attack = { ...base, effects, attack: true };
  if (kit.aftershock) return { ...attack, reach: { kind: "self" }, lands: { kind: "save" }, effects: [{ kind: "quake", aftershock: kit.aftershock }] };
  if (strike.burst) return { ...attack, reach: { kind: "around", range: strike.range }, lands: { kind: "save" } };
  if (kit.spread) return { ...attack, reach: { kind: "spread", spread: kit.spread, catches: "foes" }, lands: { kind: "save" } };
  if (kit.dash) return { ...attack, reach: { kind: "dash", range: strike.range }, lands: { kind: "save" } };
  const leap = !!strike.def.leap;
  return { ...attack, reach: { kind: "single", range: strike.range, melee: strike.range === 1 || leap, ...(leap ? { leap } : {}) }, lands: { kind: kit.saves ? "save" : "hit" } };
}

/**
 * A hero's ability, as a spec: built for each use, from the hero's own tactic (grown: abilityscale.ts tacticFor), and
 * reaching as `reach` says.
 */
export function specOfTactic(def: AbilityDef, tactic: Tactic, reach: Reach): AbilitySpec {
  const effects: Effect[] = [];
  if (def.selfEffect) effects.push({ kind: "self", inflict: def.selfEffect });
  if (tactic.stride) effects.push({ kind: "stride", hexes: tactic.stride });
  return {
    id: def.id,
    name: def.name,
    reach,
    lands: { kind: "sure" },
    effects,
    attack: !!def.damage,
    ...(tactic.hide || tactic.steal ? { keepsUnseen: true } : {}),
  };
}
