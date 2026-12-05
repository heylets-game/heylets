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
import { SPLASH_SHARE, type EnemyStrike, type SummonCall, type Tactic } from "./kit";
import type { Condition, FieldKind, ShantyKind, SurfaceKind, WeatherKind } from "./types";
import type { StatKey } from "@gantt-quest/core";

/** An ability, as useAbility carries it out. */
export interface AbilitySpec {
  id: string;
  name: string;
  /** The AP it takes (decision C5: one field, either side's; ACTION_AP when its data does not say). */
  cost: number;
  /** Its user's turns it is not ready for after (0: whenever the AP allow). */
  cooldown: number;
  /** Who or where it reaches, and so who it lands on. */
  reach: Reach;
  /** How it lands on each it reaches. */
  lands: Landing;
  /** What it does besides its damage and what it leaves (Numbers), each at its own moment of the use (useAbility). */
  effects: Effect[];
  /** Using it is an attack that does harm: it spends a use of each spur its user carries (engine.ts attackMade; decision R4). */
  attack: boolean;
  /** Its user stays Unseen for it (going Unseen again, a pocket picked unseen): any other ability gives them away once it is done. */
  keepsUnseen?: boolean;
}

/**
 * Who or where an ability reaches. Of those it reaches, it lands only on foes of its user, unless it says it catches
 * allies (decision R6): ground it leaves hurts whoever stands on it all the same. Nobody `away` is ever caught.
 */
export type Reach =
  /** Nobody but its user, or nobody at all (a field round it, a dive, a strike at the ship, a call for help). */
  | { kind: "self" }
  /** One of its user's side (`range` away at most), or its user if none is named: what it does is for them. */
  | { kind: "ally"; range: number }
  /** Every ally of its user standing in the fight within `range`, itself left out: heard round corners, needing no line (alliesReached). */
  | { kind: "allies"; range: number }
  /** One target, `range` away at most: by hand if `melee`, after a leap to beside them first if `leap`. */
  | { kind: "single"; range: number; melee: boolean; leap?: boolean }
  /** A blow at every foe its user reaches from where it stands (and every crate beside it). */
  | { kind: "adjacent"; melee: boolean }
  /** A swing through the three hexes before its user, toward the hex aimed at: a blow at each one in them. */
  | { kind: "arc"; melee: boolean }
  /**
   * From its target to the next nearest foe within 2 and in sight of the last, `jumps` more times: a blow at each until
   * one does not get through, or, landing by a save, one blast on them all.
   */
  | { kind: "chain"; range: number; jumps: number; melee: boolean }
  /**
   * A burst: every foe within `range` of any hex of its user, at once, hidden or out of the fight. It reaches round
   * corners unless it says it needs `sight` of them (decision C4: one burst for both sides).
   */
  | { kind: "around"; range: number; sight?: boolean }
  /**
   * Everyone on the hexes of `spread`, aimed at a hex (combat.ts spreadOn): foes; or (`own`) its user's own side in the
   * fight, itself too; or (`all`) both, which an ability must say it does (decision R6: none does yet). With no
   * `spread`, the hex aimed at alone.
   */
  | { kind: "spread"; spread?: Spread; catches: "foes" | "own" | "all" }
  /**
   * Hexes alone (`spread`, a rain's: weather.ts rainHexes, a wall's: wallHexes, or a constellation's: stars.ts
   * constellationHexes), landing on nobody: what it does is laid on them, or on
   * whoever stands there, by its effects, with no roll and no save.
   */
  | { kind: "hexes"; spread?: Spread | "rain" | "wall" | "stars" }
  /** A dash `range` hexes long through everyone in the way, its user coming to rest beyond (dashWay). */
  | { kind: "dash"; range: number };


/** How an ability lands on each it reaches. */
export type Landing =
  /** A roll to hit against their defence. */
  | { kind: "hit" }
  /** Their save against it (against what it leaves, if it leaves anything), a success taking a weak hit. A blow at one rolls its damage after the save; a blast, once for all, before. */
  | { kind: "save" }
  /** It lands, with no roll. */
  | { kind: "sure" };

/** Something an ability does, besides its damage and what it leaves (both Numbers'). */
export type Effect =
  /** Left on its user once it has landed (AbilityDef `selfEffect`). */
  | { kind: "self"; inflict: Inflict }
  /** Its user may move `hexes` more this turn once it is done (Tactic `stride`). */
  | { kind: "stride"; hexes: number }
  /** A shield its user sets before the blow, which counts toward it (a Bulwark Strike's, a Sturdy Blow's). */
  | { kind: "brace"; shield: number }
  /** In place of a blow: a shove with Strength that drives them straight back up to `hexes`, Stunned against what nobody can pass (combat.ts overwhelm). */
  | { kind: "overwhelm"; hexes: number; stun: number; stat?: StatKey }
  /** In place of a blow: they save or are held, Slowed, or Stunned standing in water (Binding Kelp). */
  | { kind: "bind"; slowed: number; stunned: number }
  /** `n` more damage on one who is Wet. */
  | { kind: "vsWet"; n: number }
  /** Made with advantage: `n` more damage, and `pct` percent more of what it came to. */
  | { kind: "edge"; n?: number; pct?: number }
  /** `n` more damage while its user stands in water. */
  | { kind: "wading"; n: number }
  /** `pct` percent more of what it came to, on one who has `condition`. */
  | { kind: "against"; condition: Condition; pct: number }
  /** More for the shield its user carries, `perShield` a point, but no more than `upTo` of the most the blow could roll without it (Bulwark Strike). */
  | { kind: "bulwark"; perShield: number; upTo: number }
  /** Its user grows back a share of what its blow tore off (unless.ts Drain). */
  | { kind: "drain"; drain: Drain }
  /** Lit by Guiding Light for `turns`, by a blow that gets through; with `save`, unless they save. */
  | { kind: "guide"; turns: number; save?: boolean }
  /** Dragged under (drowning.ts drown), by a blow that gets through, unless they save. */
  | { kind: "drown"; n: number }
  /** Taunted by its user for `rounds`, by a blow that gets through, unless they save. */
  | { kind: "goad"; rounds: number }
  /** One who is lit (Guiding Light), struck by a blow that gets through, catches a stack of Burning at `tick`. */
  | { kind: "kindle"; tick: number }
  /** A blow that gets through drenches whoever stands beside its target too: `share` of its damage (Numbers `part`), no roll to hit. */
  | { kind: "spray"; share: number; growth?: number }
  /** Fire is set where a blow that gets through struck, on every hex of a spread, and where it lands on a crate. */
  | { kind: "ignite" }
  /** `n` more damage for each of its user's side caught in it, itself aside (a Chorus). */
  | { kind: "chorus"; n: number }
  /** Whoever it gets through to is swept along its hexes, the far ones first, so the near ones have somewhere to go (a Tidal Wave). */
  | { kind: "sweep"; stat?: StatKey }
  /** The shock of a blow that gets through pulses out onto every other foe beside its target, `share` of it (a critical's too); a save makes it weak. */
  | { kind: "splash"; share: number; minGap: 0 | 1 }
  /** Fettered where they stand, on a save against it that fails (combat.ts fetter). */
  | { kind: "tether"; reach: number; turns: number; look?: TetherLook }
  /** Ground left where it lands: every hex of a spread, or where a blow that gets through struck (and, `underUser`, under its user too). */
  | { kind: "ground"; surface: SurfaceKind; rounds: number; underUser?: boolean }
  /** Water where a blow that gets through struck freezes (surfaces.ts chill). */
  | { kind: "chill" }
  /** Pushed `hexes` straight away from its user once it has landed (`save`: unless they save). */
  | { kind: "push"; hexes: number; save?: boolean; stat?: StatKey }
  /** Dragged up to `hexes` straight toward its user once it has landed (combat.ts pull). */
  | { kind: "pull"; hexes: number; stat?: StatKey }
  /** Their pocket picked, once it has landed, for `gold`; used Unseen, there is no blow at all. */
  | { kind: "steal"; gold: number }
  /** Its user's side is inspired by it landing (engine.ts inspireNearest). */
  | { kind: "inspire" }
  /** A curse laid on them once it has landed, for `rounds` (drowning.ts layCurse). */
  | { kind: "curse"; condition: "drowning_curse" | "black_spot"; rounds: number }
  /** Its user blinks to the hex aimed at once it is done, landed or not, if they can stand there. */
  | { kind: "blink"; range: number; carry?: boolean }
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
  /** Weather laid over its hexes (weather.ts makeWeather). */
  | { kind: "weather"; weather: WeatherKind }
  /** Every foe on its hexes is marked with `condition` for `rounds` (Red Sky's omen). */
  | { kind: "mark"; condition: Condition; rounds: number }
  /** Water over its hexes, bar where a foe stands: that hex comes up burning (Unholy Waters). */
  | { kind: "unholy"; water: number; fire: number }
  /** Everyone of its user's side on its hexes healed by one roll (Numbers `heals`), the fallen got up with it; then water left for `water` rounds (Revitalizing Splash). */
  | { kind: "mendSplash"; water: number }
  /** Every foe on its hexes struck by one roll of its damage, with no roll to hit and no save, and lit for `guide` (the Constellation). */
  | { kind: "starStrike"; guide: number }
  /** Every lit foe struck by one roll of its damage, the lights put out first (New Moon: stars.ts litFoes). */
  | { kind: "newMoon" }
  /** Help called to the hex aimed at (summon.ts summonCall). */
  | { kind: "callAlly"; call: SummonCall; calls?: Tactic["calls"] }
  /** A course charted to the hex aimed at, for `rounds`: the mark, and movement toward it for its user's side. */
  | { kind: "chart"; rounds: number }
  /** Healed by its user's heal (Numbers `healAmount`), `wet` more standing in water; `echo`: the same heal again as their next `echo` turns start. */
  | { kind: "mend"; wet?: number; echo?: number }
  /** Every other ally beside the one it is for healed by `base`, grown (`growth`: how much of the growth it keeps). */
  | { kind: "ripple"; base: number; growth?: number }
  /** Every ally within `range` of its user healed by its heal. */
  | { kind: "soothe"; range: number }
  /** Every foe beside the one it is for struck by one roll of its damage and lit for `guide`; then the North Star on them for `rounds`, its Burning at `tick`. */
  | { kind: "northStar"; rounds: number; guide: number; tick?: number }
  /** Its heal again each turn for `rounds` (Aqueous Regeneration). */
  | { kind: "regen"; rounds: number }
  /** The North Star on the one it is for, for `rounds`, its Burning at `tick` (St. Elmo's Fire). */
  | { kind: "starlit"; rounds: number; tick?: number }
  /** Its user Poisoned for `rounds` (Drink Deeply). */
  | { kind: "sicken"; rounds: number }
  /** A shield on its user, `perFoePct` percent more of it for each foe beside them (Stand Strong). */
  | { kind: "standStrong"; shield: number; perFoePct: number }
  /** Coral Armor on the one it is for. */
  | { kind: "coralArmor"; rounds: number; defence: number; thorns: number }
  /** A shanty struck up by its user (song.ts), what it does for those who join it as `song`. */
  | { kind: "shanty"; shanty: ShantyKind; song?: Tactic["song"] }
  /** A condition round its user (`heal`: what it heals by). */
  | { kind: "aura"; condition: Condition; rounds: number; heal?: number }
  /** Inspired, for `uses` rolls. */
  | { kind: "steady"; uses: number }
  /** `n` more movement for each AP, now for one mid-turn, else on their next. */
  | { kind: "tailwind"; n: number }
  /** A shield on every ally within `range` of its user (itself too), more standing in water. */
  | { kind: "shieldAllies"; range: number; shield: number; water?: number; waterPct?: number }
  /** Every debuff lifted off the one it is for (engine.ts DEBUFFS). */
  | { kind: "cleanse" }
  /** Every debuff lifted, and the ground that hinders cleared between its user and them (Show the Way). */
  | { kind: "clearWay" }
  /** Every foe within `range` of its user Taunted by them for `rounds`. */
  | { kind: "taunt"; range: number; rounds: number }
  /** Every ally within `range` of its user Rallied for `rounds`, `pct` percent more to their next harm. */
  | { kind: "rally"; range: number; rounds: number; pct: number }
  /** Every ally within `range` of its user Unseen for `rounds`. */
  | { kind: "hide"; range: number; rounds: number }
  /** Bombs put in the pack of the one it is for, thrown with its user's numbers (Contraband). */
  | { kind: "smuggle"; rounds: number; bombs: number }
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
  const base = { id: strike.id, name: strike.name, cost: strike.cost, cooldown: strike.cooldown };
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
  // An attack that does harm spends a spur (decision R4); a harmless one (a shove, a Spin Web) does not.
  const attack = { ...base, effects, attack: !strike.harmless };
  if (kit.aftershock) return { ...attack, reach: { kind: "self" }, lands: { kind: "save" }, effects: [{ kind: "quake", aftershock: kit.aftershock }] };
  if (strike.burst) return { ...attack, reach: { kind: "around", range: strike.range, ...(strike.def.sight ? { sight: true } : {}) }, lands: { kind: "save" } };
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
  const t = tactic;
  const effects: Effect[] = [];
  // Before the blow, and in place of one.
  if (t.bulwark) effects.push({ kind: "brace", shield: t.bulwark.shield });
  if (t.ward) effects.push({ kind: "brace", shield: t.ward.shield });
  if (t.overwhelm) effects.push({ kind: "overwhelm", hexes: t.overwhelm.hexes, stun: t.overwhelm.stun, ...(def.stat ? { stat: def.stat } : {}) });
  if (t.bind) effects.push({ kind: "bind", slowed: t.bind.slowed, stunned: t.bind.stunned });
  // What the moment adds to the blow.
  if (t.vsWet) effects.push({ kind: "vsWet", n: t.vsWet });
  if (t.edge || t.edgePct) effects.push({ kind: "edge", ...(t.edge ? { n: t.edge } : {}), ...(t.edgePct ? { pct: t.edgePct } : {}) });
  if (t.wading) effects.push({ kind: "wading", n: t.wading });
  if (t.against) effects.push({ kind: "against", condition: t.against.condition, pct: t.against.pct });
  if (t.bulwark) effects.push({ kind: "bulwark", perShield: t.bulwark.perShield, upTo: t.bulwark.upTo });
  if (def.drain) effects.push({ kind: "drain", drain: def.drain });
  // On a blow that gets through.
  if (t.guide) effects.push({ kind: "guide", turns: t.guide, ...(t.guideSave ? { save: true } : {}) });
  if (t.drowns) effects.push({ kind: "drown", n: t.drowns });
  if (t.goad) effects.push({ kind: "goad", rounds: t.goad });
  if (t.kindleLit) effects.push({ kind: "kindle", tick: t.kindleLit });
  if (t.spray) effects.push({ kind: "spray", share: t.spray, ...(t.besideGrowth !== undefined ? { growth: t.besideGrowth } : {}) });
  if (t.ignites) effects.push({ kind: "ignite" });
  if (t.weather) effects.push({ kind: "weather", weather: t.weather });
  if (t.redSky) effects.push({ kind: "mark", condition: "red_sky", rounds: t.redSky.rounds });
  if (t.unholy) effects.push({ kind: "unholy", water: t.unholy.water, fire: t.unholy.fire });
  if (t.splash) effects.push({ kind: "mendSplash", water: t.splash.water });
  if (t.chorus) effects.push({ kind: "chorus", n: t.chorus });
  if (t.sweep) effects.push({ kind: "sweep", ...(def.stat ? { stat: def.stat } : {}) });
  if (t.surface) effects.push({ kind: "ground", surface: t.surface.kind, rounds: t.surface.rounds, ...(t.surface.self ? { underUser: true } : {}) });
  // Once it has landed.
  if (t.knockback) effects.push({ kind: "push", hexes: t.knockback, ...(t.knockSave ? { save: true } : {}), ...(def.stat ? { stat: def.stat } : {}) });
  if (t.pull) effects.push({ kind: "pull", hexes: t.pull, ...(def.stat ? { stat: def.stat } : {}) });
  if (t.steal) effects.push({ kind: "steal", gold: t.steal.gold });
  if (t.inspire) effects.push({ kind: "inspire" });
  if (t.curse) effects.push({ kind: "curse", condition: "drowning_curse", rounds: t.curse.rounds });
  if (t.blackSpot) effects.push({ kind: "curse", condition: "black_spot", rounds: t.blackSpot.rounds });
  if (t.blink) effects.push({ kind: "blink", range: t.blink.range, ...(t.blink.carry ? { carry: true } : {}) });
  // The one-offs.
  if (t.constellation) effects.push({ kind: "starStrike", guide: t.guide ?? 0 });
  if (t.newMoon) effects.push({ kind: "newMoon" });
  if (t.summon) effects.push({ kind: "callAlly", call: t.summon, ...(t.calls ? { calls: t.calls } : {}) });
  if (t.chart) effects.push({ kind: "chart", rounds: t.chart.rounds });
  // For one of its own side, in this order.
  if (def.heal && !t.soothe) effects.push({ kind: "mend", ...(t.regen ? { wet: t.regen.water } : {}), ...(t.echo ? { echo: t.echo } : {}) });
  if (t.ripple) effects.push({ kind: "ripple", base: t.ripple, ...(t.besideGrowth !== undefined ? { growth: t.besideGrowth } : {}) });
  if (t.soothe) effects.push({ kind: "soothe", range: t.soothe.range });
  if (t.northStar) effects.push({ kind: "northStar", rounds: t.northStar.rounds, guide: t.guide ?? 0, ...(t.starlitTick !== undefined ? { tick: t.starlitTick } : {}) });
  if (t.regen) effects.push({ kind: "regen", rounds: t.regen.rounds });
  if (t.starlit) effects.push({ kind: "starlit", rounds: t.starlit, ...(t.starlitTick !== undefined ? { tick: t.starlitTick } : {}) });
  if (t.sicken) effects.push({ kind: "sicken", rounds: t.sicken });
  if (t.standStrong) effects.push({ kind: "standStrong", shield: t.standStrong.shield, perFoePct: t.standStrong.perFoePct });
  if (t.armor) effects.push({ kind: "coralArmor", rounds: t.armor.rounds, defence: t.armor.defence, thorns: t.armor.thorns });
  if (t.shanty) effects.push({ kind: "shanty", shanty: t.shanty, ...(t.song ? { song: t.song } : {}) });
  if (t.aura) effects.push({ kind: "aura", condition: t.aura.kind, rounds: t.aura.rounds, ...(t.aura.heal ? { heal: t.aura.heal } : {}) });
  if (t.steady) effects.push({ kind: "steady", uses: t.steady });
  if (t.tailwind) effects.push({ kind: "tailwind", n: t.tailwind });
  if (t.shield) effects.push({ kind: "shieldAllies", range: t.shield.range, shield: t.shield.shield, ...(t.shield.water !== undefined ? { water: t.shield.water } : {}), ...(t.shield.waterPct !== undefined ? { waterPct: t.shield.waterPct } : {}) });
  if (t.cleanse) effects.push({ kind: "cleanse" });
  if (t.clearWay) effects.push({ kind: "clearWay" });
  if (t.taunt) effects.push({ kind: "taunt", range: t.taunt.range, rounds: t.taunt.rounds });
  if (t.rally) effects.push({ kind: "rally", range: t.rally.range, rounds: t.rally.rounds, pct: t.rally.pct });
  if (t.hide) effects.push({ kind: "hide", range: t.hide.range, rounds: t.hide.rounds });
  if (t.smuggle) effects.push({ kind: "smuggle", rounds: t.smuggle.rounds, bombs: t.smuggle.bombs });
  // Its user, once it is done.
  if (def.selfEffect) effects.push({ kind: "self", inflict: def.selfEffect });
  if (t.stride) effects.push({ kind: "stride", hexes: t.stride });
  return {
    id: def.id,
    name: def.name,
    cost: t.cost,
    cooldown: t.cooldown ?? 0,
    reach,
    lands: t.saved || t.chainSave ? { kind: "save" } : t.sure ? { kind: "sure" } : { kind: "hit" },
    effects,
    attack: !!def.damage,
    ...(t.hide || t.steal ? { keepsUnseen: true } : {}),
  };
}
