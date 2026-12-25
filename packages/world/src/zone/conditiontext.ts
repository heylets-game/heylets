// The words for each condition: its name and what it does, as a unit's tooltip and the fight log read them
// (CONDITION_INFO, conditionText). What a condition really does is conditions.ts and the engine; this only describes
// it. Reads kit.ts for the numbers it quotes, and nothing in a fight reads this but to show text.

import { type EffectKind, EFFECT_INFO, EFFECT_TICK, STACK_TURNS, GUARDED_CUT_PCT, FROZEN_MORE_PCT, SUNDERED_DEFENCE, REELING_AP, WEAKENED_SAVES, BLINDED_REACH, OMEN_BONUS, FESTERING_HEAL_PCT, DEEP_CUTS_PCT, VENOM_PCT, VENOM_TURNS, VISAGE_PCT } from "../content";
import { HP_PER_VIT } from "../progression";
import type { Condition, Smuggled, UnitCondition, Throwable } from "./types";
import { rangeText, rangeFor } from "./rules";
import { AURAS, RALLY, CORAL_ARMOR, SHANTY, AP_MAX, MOTES, CHART, DROWNING, ACTION_AP, RESTLESS, WATER_FORM, dotStacks, breathDc, smuggledItem, THROWABLES, smuggledKind } from "./kit";

const info = (kind: EffectKind, blurb: string) => ({ name: EFFECT_INFO[kind].name, color: EFFECT_INFO[kind].color, blurb });

/** Every condition but what is smuggled, as it works on the tiles (CONDITION_INFO, which adds those once THROWABLES is made). */
const CONDITIONS: Record<Exclude<Condition, Smuggled>, { name: string; blurb: string; color: string }> = {
  bleeding: info("bleeding", `Loses HP for each stack at the start of each of its turns: ${EFFECT_TICK.bleeding}, or more from a stronger source. Lasts ${STACK_TURNS.bleeding} turns; a new stack starts them all over. Any healing closes its worst stack.`),
  burning: info("burning", `Loses HP for each stack at the start of each of its turns: ${EFFECT_TICK.burning}, or more from a stronger source. Each stack burns out ${STACK_TURNS.burning} turns after it caught. Water puts it all out.`),
  stunned: info("stunned", "Loses its next turn, and cannot strike at anyone passing it until then. Attacks against it have advantage."),
  guarded: info("guarded", `Takes ${GUARDED_CUT_PCT}% less damage until its next turn.`),
  frozen: info("frozen", `Frozen solid: loses its next turn, and cannot strike at anyone passing it until then. Takes ${FROZEN_MORE_PCT}% more damage, and attacks against it have advantage.`),
  taunting: info("taunting", "Draws the enemy: they would far sooner attack it than anyone else, until its next turn."),
  slowed: info("slowed", "Half movement for each AP."),
  hasted: info("hasted", "Double movement for each AP."),
  // Its stacks are the rolls to hit left to fumble: they do not run down with the turns, only with the rolls.
  fumbling: info("fumbling", "Each of its next rolls to hit, one for each stack, is made with disadvantage. Gone when the fight ends."),
  exposed: info("exposed", "Attacks against it have advantage."),
  poisoned: info("poisoned", EFFECT_INFO.poisoned.blurb),
  prone: info("prone", "Flat on the ground: getting up takes 1 AP of its next turn, and it cannot strike at anyone passing it until then. Melee attacks against it have advantage, ranged attacks disadvantage."),
  sundered: info("sundered", `Its armor is dented: ${SUNDERED_DEFENCE} less Defence.`),
  memento_mori: info("memento_mori", "Each time it takes damage it starts Fumbling, unless it is Fumbling already."),
  reeling: info("reeling", `Shaken by a heavy blow: as much less AP on each of its turns while it lasts as its number says (${REELING_AP} unless said).`),
  weakened: info("weakened", `Hexed: as much less on every save while it lasts as its number says (${WEAKENED_SAVES} unless said).`),
  festering: info("festering", EFFECT_INFO.festering.blurb),
  deep_cuts: info("deep_cuts", EFFECT_INFO.deep_cuts.blurb),
  venom: info("venom", EFFECT_INFO.venom.blurb),
  vit_drain: info("vit_drain", EFFECT_INFO.vit_drain.blurb),
  str_drain: info("str_drain", EFFECT_INFO.str_drain.blurb),
  terrifying_visage: info("terrifying_visage", EFFECT_INFO.terrifying_visage.blurb),
  // Its stacks are the saves left to make badly: they do not run down with the turns, only with the saves.
  rattled: info("rattled", "Each of its next saves, one for each stack, is made with disadvantage. Gone when the fight ends."),
  blinded: info("blinded", `Dazzled: its attacks have disadvantage, and its abilities reach as many hexes less as its number says (${BLINDED_REACH} unless said), never under 1.`),
  fettered: { name: "Fettered", blurb: "Chained to a spot: it cannot go more than a hex from it by its own doing.", color: "#8fa8c8" },
  wet: { name: "Wet", blurb: "Soaked through: lightning hits it harder, and it cannot catch fire.", color: "#7dd3fc" },
  beacon: { name: "Beacon", blurb: `Gives light, and it and allies within 2 hexes get +${AURAS.beaconHit} to hit.`, color: "#fff7d6" },
  healing_aura: { name: "Healing Aura", blurb: "At the start of each of its turns, it and every ally within 2 hexes heal a little.", color: "#5dffa0" },
  might: { name: "Might Aura", blurb: `It and allies within ${AURAS.range} hexes are Mighty.`, color: "#ffb35c" },
  mighty: { name: "Mighty", blurb: "Roused by a Might Aura: 20% more Strength and Intelligence while it stays near.", color: "#ffb35c" },
  bolstered: { name: "Bolstered", blurb: "A shield takes the damage of blows before its HP does, until it is spent or the fight ends.", color: "#9ec9ff" },
  destined: { name: "Destined", blurb: "Fate is with it: more damage, as its number says, for as long as it lasts.", color: "#c4b5fd" },
  obscured: { name: "Obscured", blurb: "Hidden in smoke: attacks against it have disadvantage, and its own attacks have advantage, while it stays in the smoke.", color: "#a8b0ba" },
  unseen: { name: "Unseen", blurb: "Enemies cannot see it to attack it. Its next roll to hit has advantage, and using any ability (or throwing, or shoving) gives it away.", color: "#b8c4d6" },
  regenerating: { name: "Regenerating", blurb: "Regenerates at the start of each of its turns, more when it stands in water.", color: "#5eead4" },
  rejuvenating: { name: "Rejuvenating", blurb: "Heals again at the start of its next turn.", color: "#8be38f" },
  rallied: { name: "Rallied", blurb: `${RALLY.pct}% more damage on its next attack.`, color: "#facc15" },
  coral_armor: { name: "Coral Armor", blurb: `+${CORAL_ARMOR.defence} Defence, and whoever lands a blow on it up close is cut.`, color: "#ff8f7a" },
  lively_shanty: { name: "Lively Shanty", blurb: `Singing: allies within reach get +${SHANTY.lively.hit} to hit and ${SHANTY.lively.damagePct}% more damage. Each who joins widens it a hex and adds +${SHANTY.lively.surge} to hit until the Bard's next turn.`, color: "#ffb020" },
  dour_shanty: { name: "Dour Shanty", blurb: `Singing: allies within reach get +${SHANTY.dour.defence} Defence. Each who joins widens it a hex and adds +${SHANTY.dour.perJoin} Defence until the Bard's next turn.`, color: "#6f8fff" },
  windgod_shanty: { name: "Wind-god's Shanty", blurb: `Singing: allies within reach move ${SHANTY.windgod.move} further for each AP of movement and cannot be Slowed. Each who joins widens it a hex and adds ${SHANTY.windgod.perJoin} more for each AP until the Bard's next turn.`, color: "#3fe0c5" },
  revitalizing_shanty: { name: "Revitalizing Shanty", blurb: `Singing: allies within reach regenerate ${SHANTY.revitalizing.heal} at the start of each of their turns. Each who joins widens it a hex, heals at once, and adds ${SHANTY.revitalizing.perJoin} to the regeneration until the Bard's next turn.`, color: "#7dff9a" },
  deflecting: { name: "Deflecting", blurb: "A shot or spell from afar that only grazes it is turned aside, as a graze, onto the enemy nearest it as well; one that misses it with a natural 1 lands on that enemy in full.", color: "#c9b48a" },
  vigor: { name: "Vigor", blurb: `Each of its turns, while it lasts, starts with that many AP more (${AP_MAX} at most).`, color: "#ffcf5a" },
  // Its stacks are the inspired rolls left: they do not run down with the turns, only with the rolls.
  inspired: { name: "Inspired", blurb: "Each of its next rolls to hit, one for each stack, has advantage. Gone when the fight ends.", color: "#ffe08a" },
  // Its stacks are the lucky rolls left: they do not run down with the turns, only with the rolls.
  lucky: { name: "Lucky", blurb: "A coin in the town well: each of its next rolls to hit, one for each coin, has advantage.", color: "#f6d365" },
  slowing_field: { name: "Slowing Field", blurb: "Every foe within 2 hexes of it is Slowed: as their turn starts in it, or as they step into it.", color: "#7fe3ff" },
  blizzard_aura: { name: "Blizzard Aura", blurb: "A blizzard whirls round it: every foe beside it is cut by the ice as their turn starts there or the first time in a turn they step in, and must save or be Reeling.", color: "#e4f4ff" },
  lashing_tendrils: { name: "Lashing Tendrils", blurb: "Tendrils whip round it: every foe beside it must save against their lash as their turn starts there or the first time in a turn they step in.", color: "#6fa14b" },
  // Its stacks are the attacks it has left: they do not run down with the turns, only with the attacks (engine.ts SPURS).
  frenzied: { name: "Frenzied", blurb: "Driven on by a howl: each of its next attacks, one for each stack, has advantage, and every one that draws blood leaves a stack of Bleeding.", color: "#e0322b" },
  guiding_light: { name: "Guiding Light", blurb: "Lit up by a star: every attack against it has advantage.", color: "#fff3a8" },
  // Its stacks are the motes left: they do not run down with the turns, only as its abilities hurt (engine.ts BLOW_BONUSES).
  motes: { name: "Motes of Light", blurb: `Each of its next abilities to hurt an enemy, one for each mote, does ${MOTES.damage} more damage to the first it hurts. Gone when the fight ends.`, color: "#fff7c2" },
  // (Named for what it is, not for either of the two that give it: North Star and St. Elmo's Fire. Saved fights know it as `north_star`.)
  north_star: { name: "Starfire", blurb: "Every blow it lands sets the target Burning, one stack more if the blow would have set it Burning anyway.", color: "#ffd166" },
  taunted: { name: "Taunted", blurb: "Goaded: it attacks no one but the one who taunted it, and comes at them if it cannot reach them yet.", color: "#ff5a3c" },
  charted: { name: "Course Charted", blurb: `A mark on the map: it and its allies move ${CHART.speed} further each turn, on steps that bring them nearer the mark.`, color: "#ff4d4d" },
  drowning: { name: "Drowning", blurb: `Loses ${DROWNING.tickPct}% of its max HP a stack at the start of each of its turns, then must hold its breath (harder for every stack) or lose ${ACTION_AP} AP. A new stack keeps them all going ${DROWNING.rounds} more turns.`, color: "#2fa4c9" },
  drowning_curse: { name: "Curse of Drowning", blurb: "Takes a stack of Drowning each time it starts or ends a turn standing in water.", color: "#1f7fa0" },
  black_spot: { name: "The Black Spot", blurb: "Its attacks are rolled with disadvantage, and it takes a stack of Drowning at the end of each of its turns. If it falls with the Spot still on it, the Spot passes to the nearest of its side.", color: "#7a6a8f" },
  tailwind: { name: "Tailwind", blurb: "The wind at its back: more movement for each AP on its next turn.", color: "#bfe8ff" },
  restless: { name: "Restless", blurb: `Cannot keep still: it spends ${RESTLESS.ap} AP of each of its turns walking a random way, blows or no blows.`, color: "#9b7ad8" },
  lured: { name: "Lured", blurb: "Its next turn starts with a walk as near the siren as it can get, blows or no blows. Then it goes on as it likes.", color: "#7fd6e8" },
  red_sky: { name: "Red Sky at Morning", blurb: "A bad omen: its attacks are rolled with disadvantage.", color: "#e2483d" },
  // Its stack is the attack it is kept for: it does not run down with the turns, only with the attack (engine.ts SPURS).
  heartwood: { name: "Heartwood", blurb: "Its next attack does more damage. Kept until it attacks or the fight ends.", color: "#c99a5b" },
  coral_ward: { name: "Coral Ward", blurb: "+1 Defence and +1 to saves, until the turn of the one who healed it comes round.", color: "#ff9e8a" },
  // Its stacks are the saves left: they do not run down with the turns, only with the saves.
  resolute: { name: "Resolute", blurb: "Each of its next saves, one for each stack, has advantage. Gone when the fight ends.", color: "#bfe6ff" },
  omen_stride: { name: "Swift Omen", blurb: `${OMEN_BONUS} more hex of movement for each AP.`, color: "#c9b8ff" },
  omen_hit: { name: "Keen Omen", blurb: `+${OMEN_BONUS} to hit.`, color: "#c9b8ff" },
  omen_defence: { name: "Sheltering Omen", blurb: `+${OMEN_BONUS} Defence.`, color: "#c9b8ff" },
  omen_saves: { name: "Warding Omen", blurb: `+${OMEN_BONUS} to saves.`, color: "#c9b8ff" },
  omen_dc: { name: "Commanding Omen", blurb: `+${OMEN_BONUS} to the DC of saves against it.`, color: "#c9b8ff" },
  water_elemental: { name: "Water Elemental", blurb: `A body of living water: HP of its own that blows take first, Defence ${WATER_FORM.defence} and +${WATER_FORM.saves} to saves, and the elemental's abilities in place of its own. Its items are still its own.`, color: "#4fc3f7" },
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** The next `n` of something: "its next roll to hit", "each of its next 3 rolls to hit". */
const nextOf = (n: number, one: string, many: string) => (n === 1 ? `its next ${one}` : `each of its next ${n} ${many}`);
/** How long a condition held in parts has (ConditionRule `inParts`): its one part's turns, or each part's own, longest first. */
const partsLeft = (c: UnitCondition): string => {
  const turns = (c.parts ?? []).map((p) => p.rounds).sort((a, b) => b - a);
  return turns.length > 1 ? `each stack on its own count (${turns.join(", ")} turns left)` : `for ${plural(turns[0] ?? c.rounds, "more turn")}`;
};
/** "Loses 11 HP at the start of each of its turns (2 stacks: 7 and 4)": what a Bleeding or Burning takes, all its stacks together. */
function dotText(c: UnitCondition): string {
  const ticks = dotStacks(c).map((s) => s.tick).sort((a, b) => b - a);
  const all = ticks.reduce((n, t) => n + t, 0);
  const each = ticks.every((t) => t === ticks[0])
    ? `${ticks[0]} for each of its ${plural(ticks.length, "stack")}`
    : `${plural(ticks.length, "stack")}: ${ticks.slice(0, -1).join(", ")} and ${ticks[ticks.length - 1]}`;
  return `Loses ${all} HP at the start of each of its turns (${each})`;
}

/**
 * What one condition does, told with the numbers it has on the unit that bears it (its stacks, its AP, its reach),
 * for the closer look at a unit (holding Alt over it). `by` is the name of whoever laid it (Taunted, the Black Spot).
 * A condition with no numbers of its own is not here: CONDITION_INFO's blurb says all it does.
 */
const CONDITION_DETAIL: Partial<Record<Condition, (c: UnitCondition, by?: string) => string>> = {
  heartwood: (c) => `Its next attack does ${rangeText(rangeFor(c.carried?.damage ?? 1))} more damage. Kept until it attacks or the fight ends.`,
  bleeding: (c) => `${dotText(c)}, for ${plural(c.rounds, "more turn")}. A new stack starts them all over. Any healing closes the worst one.`,
  burning: (c) => {
    const turns = dotStacks(c).map((s) => s.rounds).sort((a, b) => b - a);
    const n = turns.length;
    const left = n === 1 ? `It burns out in ${plural(turns[0], "turn")}` : `Each stack burns out on its own: in ${turns.join(", ")} turns`;
    return `${dotText(c)}. ${left}. Water puts it all out.`;
  },
  reeling: (c) => `Shaken by a heavy blow: ${c.amount ?? REELING_AP} AP less to spend on ${c.rounds > 1 ? `each of its next ${c.rounds} turns` : "its next turn"}.`,
  weakened: (c) => `Hexed: ${c.amount ?? WEAKENED_SAVES} less on every save, for ${plural(c.rounds, "more turn")}.`,
  festering: (c) => `A wound that will not close: ${FESTERING_HEAL_PCT}% less healing from every source, for ${plural(c.rounds, "more turn")}.`,
  deep_cuts: (c, by) => `Opened up${by ? ` by ${by}` : ""}: ${plural(c.amount ?? 1, "stack")}, each adding ${DEEP_CUTS_PCT}% more damage to every blow ${by ? "from them" : "from whoever cut it"}, until the fight ends.`,
  venom: (c) => `${plural(c.amount ?? 1, "stack")} of venom: it loses ${(c.amount ?? 1) * VENOM_PCT}% of its most HP at the start of each of its turns (${VENOM_PCT}% for each stack), for ${plural(c.rounds, "more turn")}. A new stack starts them all over (${VENOM_TURNS} turns).`,
  vit_drain: (c) => `${c.amount ?? 0} less Vitality, and ${(c.amount ?? 0) * HP_PER_VIT} less max HP with it (no more than its Vitality gives), ${partsLeft(c)}.`,
  str_drain: (c) => `${c.amount ?? 0} less Strength, ${partsLeft(c)}.`,
  terrifying_visage: (c) => `${plural(c.amount ?? 1, "stack")}: at the start of each of its turns it loses ${VISAGE_PCT}% of its most HP for each stack whose maker can see it then, ${partsLeft(c)}.`,
  destined: (c) => `Fate is with it: ${c.amount ?? 0}% more damage, for ${plural(c.rounds, "more turn")}.`,
  blinded: (c) => `Dazzled: its attacks have disadvantage, and its abilities reach ${plural(c.amount ?? BLINDED_REACH, "hex", "hexes")} less (never under 1), ${c.kept ? "while it stays where it is" : `for ${plural(c.rounds, "more turn")}`}.`,
  fettered: (c) => `Chained to a spot: it cannot go more than ${plural(c.amount ?? 1, "hex", "hexes")} from it by its own doing, for ${plural(c.rounds, "more turn")}.`,
  fumbling: (c) => `${nextOf(c.amount ?? c.rounds, "roll to hit is", "rolls to hit is")} made with disadvantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  inspired: (c) => `${nextOf(c.amount ?? c.rounds, "roll to hit has", "rolls to hit has")} advantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  water_elemental: (c) =>
    `A body of living water, for ${plural(c.rounds, "more turn")}: ${c.amount ?? 0} HP of its own that blows take first (it ends when that is gone), Defence ${c.carried?.defence ?? WATER_FORM.defence} and +${c.carried?.saves ?? WATER_FORM.saves} to saves, and the elemental's abilities in place of its own. Its items are still its own.`,
  rattled: (c) => `${nextOf(c.amount ?? c.rounds, "save is", "saves is")} made with disadvantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  resolute: (c) => `${nextOf(c.amount ?? c.rounds, "save has", "saves has")} advantage. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  lucky: (c) => `A coin in the town well: ${nextOf(c.amount ?? c.rounds, "roll to hit has", "rolls to hit, one for each coin, has")} advantage.`,
  healing_aura: (c) => `At the start of each of its turns, it and every ally within ${plural(AURAS.range, "hex", "hexes")} heal ${rangeText(rangeFor(c.amount ?? AURAS.heal))}.`,
  frenzied: (c) => `Driven on by a howl: ${nextOf(c.amount ?? c.rounds, "attack has", "attacks has")} advantage, and every one that draws blood leaves a stack of Bleeding.`,
  drowning: (c) => {
    const n = c.amount ?? 1;
    return `Loses ${DROWNING.tickPct * n}% of its max HP at the start of each of its turns (${DROWNING.tickPct}% for each of its ${plural(n, "stack")}), then must hold its breath (a save of ${breathDc(n, c.carried?.dc)} or better) or lose ${ACTION_AP} AP. A new stack keeps them all going ${DROWNING.rounds} more turns.`;
  },
  tailwind: (c) => `The wind at its back: ${c.amount ?? 1} more movement for each AP on its next turn.`,
  slowing_field: (c) => `Every foe within ${plural(c.amount ?? 2, "hex", "hexes")} of it is Slowed: as their turn starts in it, or as they step into it.`,
  blizzard_aura: (c) => `A blizzard whirls round it: every foe within ${plural(c.amount ?? 1, "hex", "hexes")} of it is cut by the ice as their turn starts there or the first time in a turn they step in, and must save or be Reeling.`,
  lashing_tendrils: (c) => `Tendrils whip round it: every foe within ${plural(c.amount ?? 1, "hex", "hexes")} of it must save against their lash as their turn starts there or the first time in a turn they step in.`,
  rallied: (c) => `${c.amount ?? RALLY.pct}% more damage on its next attack.`,
  coral_armor: (c) => `+${c.carried?.defence ?? CORAL_ARMOR.defence} Defence, and whoever lands a blow on it up close is cut for ${rangeText(rangeFor(c.carried?.thorns ?? CORAL_ARMOR.thorns))}.`,
  taunted: (_c, by) => `Goaded${by ? ` by ${by}` : ""}: it attacks no one but ${by ?? "the one who taunted it"}, and comes at them if it cannot reach them yet.`,
  black_spot: (_c, by) => `${CONDITION_INFO.black_spot.blurb}${by ? ` Laid by ${by}.` : ""}`,
  drowning_curse: (_c, by) => `${CONDITION_INFO.drowning_curse.blurb}${by ? ` Laid by ${by}.` : ""}`,
  lively_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: +${SHANTY.lively.hit + (c.carried?.hit ?? 0) + (c.surge ?? 0) * SHANTY.lively.surge} to hit and ${SHANTY.lively.damagePct}% more damage. Each who joins widens it a hex and adds +${SHANTY.lively.surge} to hit until the Bard's next turn.`,
  dour_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: +${SHANTY.dour.defence + (c.carried?.defence ?? 0) + (c.surge ?? 0) * SHANTY.dour.perJoin} Defence. Each who joins widens it a hex and adds +${SHANTY.dour.perJoin} Defence until the Bard's next turn.`,
  windgod_shanty: (c) => `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: ${SHANTY.windgod.move + (c.surge ?? 0) * SHANTY.windgod.perJoin} more movement for each AP, and none of them can be Slowed. Each who joins widens it a hex and adds ${SHANTY.windgod.perJoin} more until the Bard's next turn.`,
  // What it heals by is song.ts songHeal's, written out here: song.ts reads kit.ts, not the other way round.
  revitalizing_shanty: (c) =>
    `Singing, to every ally within ${plural(SHANTY.radius + (c.joined?.length ?? 0), "hex", "hexes")}: each regenerates ${rangeText(rangeFor((c.carried?.heal ?? SHANTY.revitalizing.heal) + (c.surge ?? 0) * SHANTY.revitalizing.perJoin))} at the start of each of their turns. Each who joins widens it a hex, heals ${rangeText(rangeFor(c.carried?.join ?? SHANTY.revitalizing.join))} at once, and adds ${SHANTY.revitalizing.perJoin} to the regeneration until the Bard's next turn.`,
  motes: (c) => `${nextOf(c.amount ?? c.rounds, "ability", "abilities")} to hurt an enemy does ${c.carried?.damage ?? MOTES.damage} more damage to the first it hurts. Gone when the fight ends.`.replace(/^./, (x) => x.toUpperCase()),
  deflecting: (c) => `For ${c.rounds} more ${c.rounds === 1 ? "turn" : "turns"}: a shot or spell from afar that only grazes it also grazes the enemy nearest it, and one that misses it with a natural 1 lands on that enemy in full.`,
  vigor: (c) => `${c.rounds > 1 ? `Each of its next ${c.rounds} turns starts` : "Its next turn starts"} with ${c.amount ?? 1} AP more (${AP_MAX} at most).`,
};

/** What a condition on a unit does, in full, with its own numbers (CONDITION_DETAIL), or what CONDITION_INFO says of its kind. */
export const conditionText = (c: UnitCondition, nameOf?: (id: string) => string | undefined): string => {
  const item = smuggledItem(c.kind);
  if (item) return `${smuggledText(item, c.amount ?? 1)}, for ${plural(c.rounds, "more turn")}.`;
  return CONDITION_DETAIL[c.kind]?.(c, c.by ? nameOf?.(c.by) : undefined) ?? CONDITION_INFO[c.kind].blurb;
};

/** "2 smuggled fire bombs in the pack, to throw before they are found out": what `n` of `item` smuggled in are. */
function smuggledText(item: Throwable, n: number): string {
  const one = THROWABLES[item].name.toLowerCase();
  const many = manyOf(item).toLowerCase();
  return `${plural(n, `smuggled ${one}`, `smuggled ${many}`)} in the pack, to ${useOf(item)} before ${n === 1 ? "it is" : "they are"} found out`;
}

/** A thing's name, for more than one: "Fire bombs", "Torches". */
const manyOf = (item: Throwable): string => THROWABLES[item].name.replace(/(ch|sh|s|x)$/, "$1e") + "s";

/** What is done with one of these: thrown, or drunk too. */
const useOf = (item: Throwable): string => (THROWABLES[item].drink ? "drink or throw" : "throw");

/** Every condition as it works on the tiles: CONDITIONS, and a Smuggled one for each thing a pack holds. Names and colours are the old ones where there was one. */
export const CONDITION_INFO: Record<Condition, { name: string; blurb: string; color: string }> = {
  ...CONDITIONS,
  ...(Object.fromEntries(
    (Object.keys(THROWABLES) as Throwable[]).map((item) => [
      smuggledKind(item),
      { name: `Smuggled ${THROWABLES[item].name}`, blurb: `${manyOf(item)} smuggled into the pack, to ${useOf(item)} before they are found out.`, color: THROWABLES[item].color },
    ]),
  ) as Record<Smuggled, { name: string; blurb: string; color: string }>),
};

