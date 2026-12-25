// Everything that could be on the hero's bar, as it stands right now: each ability, common action and thing from the
// pack, with what it costs, what it would do, why it cannot be done, and what a press does.

import type { Dispatch, SetStateAction } from "react";
import { type FingerPress } from "../holdTap";
import { ABILITIES, COMMON_ACTIONS, THROWABLES, itemsHeld, damageRoll, healShown, abilityBreakdown, summonBreakdown, extraSources, goldPrice, FIGHTS_ONLY, onlyInFights, commonCostFor, ITEM_AP, rangeText, tacticOf, type CommonAction, type Throwable, type Unit, type ZoneView as ZoneViewState } from "@heylets/world";
import { type HudSlot } from "../ui/Hud";
import { toOwned } from "../items";
import { BreakdownList, SummonList } from "../ui/AltMore";
import { COMMON_ICON, ITEM_ICON, abilityIcon } from "./actionIcons";
import { reachLabel, cooldownText, type Pick } from "./aiming";
import { asState } from "./viewShared";

/** Said when a finger only tapped something in the bar that goes off at once: it is held first. */
const holdToUse = (name: string) => `Hold ${name} to see what it does, then let go to use it.`;

export const costName = (cost: number) => `${cost} AP`;

interface Bar {
  state: ZoneViewState;
  act: Unit;
  gold: number;
  /** What the hero wears, for where an ability's numbers come from. */
  worn(): ReturnType<typeof toOwned>[];
  fighting: boolean;
  myTurn: boolean;
  pick: Pick | null;
  /** The slots something was just done from, and not yet answered: each is shown taken until it is. */
  taken: ReadonlySet<string>;
  /** Why the hero cannot flee just now, if so. */
  fleeBlock: string | null;
  /** How a thing on the map is pressed, in words. */
  tap: string;
  /** How a finger uses what goes off at once, in a fight. */
  barPress: FingerPress;
  canPay(cost: number): boolean;
  tacticNow(ability: string): ReturnType<typeof tacticOf>;
  /** Whether it has nothing to aim, and goes off as soon as it is chosen. */
  atOnce(ability: string): boolean;
  choose(ability: string): void;
  common(what: CommonAction): void;
  setPick: Dispatch<SetStateAction<Pick | null>>;
  setNote(text: string): void;
}

export function barEntries({ state, act, gold, worn, fighting, myTurn, pick, taken, fleeBlock, tap, barPress, canPay, tacticNow, atOnce, choose, common, setPick, setNote }: Bar): Record<string, HudSlot> {
  // Disengage is once a fight.
  const disengaged = !!state.encounter?.disengaged?.includes(act.id);
  const entries: Record<string, HudSlot> = {};
  for (const id of act.abilities) {
    const def = ABILITIES[id];
    const tactic = tacticNow(id);
    const wait = act.cooldowns[id] ?? 0;
    // Paid from the party's gold between them, which is what `me` has (server/purse.ts). The server has the last word.
    const price = goldPrice(act, id);
    const poor = price > gold;
    const reachText = reachLabel(tactic);
    // As this hero would roll it now: the ability's range grown by their stats, and what the moment adds.
    const dice = def.damage ? `${rangeText(damageRoll(asState(state), act, def))} damage` : def.heal ? `heals ${rangeText(healShown(act, def))}` : "";
    entries[`ab:${id}`] = {
      id: `ab:${id}`,
      icon: { ...abilityIcon(id), flat: true },
      name: def.name,
      line: [costName(tactic.cost), price > 0 ? `${price} gold` : "", cooldownText(tactic.cooldown ?? 0), reachText, dice].filter(Boolean).join(" · "),
      more: [def.blurb, !fighting && onlyInFights(def) ? FIGHTS_ONLY : "", poor ? `You have ${gold} gold.` : ""].filter(Boolean).join(" "),
      // Where each of its numbers comes from, with what the hero wears named piece by piece.
      // A summon's, the creatures it calls too: their numbers and how they grow with yours.
      detail: () => (
        <>
          <BreakdownList lines={abilityBreakdown(act, id, { state: asState(state), sources: extraSources(worn(), act.passives ?? []) })} />
          <SummonList summons={summonBreakdown(act, id)} />
        </>
      ),
      wait: wait || undefined,
      picked: (pick?.kind === "ability" && pick.id === id) || taken.has(`ab:${id}`),
      // One for fights alone (onlyInFights) is shown spent out of one, while no fight is on for it to reach a friend in.
      spent: !canPay(tactic.cost) || poor || (fighting && wait > 0) || (!fighting && onlyInFights(def) && !state.encounter),
      // In a fight, what goes off at once is used by finger as a hex is acted on: never by a quick tap.
      press: fighting && atOnce(id) ? barPress : undefined,
      onQuickTap: () => setNote(holdToUse(def.name)),
      run: () => choose(id),
    };
  }
  for (const what of Object.keys(COMMON_ICON) as CommonAction[]) {
    const cost = commonCostFor(act, what);
    const needsFight = what === "disengage" || what === "flee";
    entries[`do:${what}`] = {
      id: `do:${what}`,
      icon: { ...COMMON_ICON[what], flat: true },
      name: COMMON_ACTIONS[what].name,
      line: costName(cost),
      more: what === "flee" && myTurn && fleeBlock ? `${COMMON_ACTIONS[what].blurb} ${fleeBlock}` : what === "disengage" && disengaged ? `${COMMON_ACTIONS[what].blurb} You have already disengaged this fight.` : COMMON_ACTIONS[what].blurb,
      picked: (pick?.kind === "common" && pick.what === what) || taken.has(`do:${what}`),
      spent: !canPay(cost) || (needsFight && !fighting) || (what === "flee" && !!fleeBlock) || (what === "disengage" && disengaged),
      press: fighting && needsFight ? barPress : undefined,
      onQuickTap: () => setNote(holdToUse(COMMON_ACTIONS[what].name)),
      run: () => (needsFight ? common(what) : setPick((p) => (p?.kind === "common" && p.what === what ? null : { kind: "common", what }))),
    };
  }
  for (const item of Object.keys(ITEM_ICON) as Throwable[]) {
    const def = THROWABLES[item];
    // What Contraband smuggled in is used before the pack's own.
    const have = itemsHeld(act, item);
    // A torch lit in the hand can be thrown with none left in the pack.
    const held = !!def.light && (act.torch ?? 0) > 0;
    entries[`it:${item}`] = {
      id: `it:${item}`,
      icon: ITEM_ICON[item],
      name: held ? `${def.name} (lit, ${act.torch} rounds left)` : def.name,
      line: def.drink ? `Throw it (${ITEM_AP.throw} AP), or ${tap} yourself to drink it (${ITEM_AP.drink} AP)` : def.light ? (held ? `Throw the lit torch down where it should burn (${ITEM_AP.throw} AP)` : `Throw it lit (${ITEM_AP.throw} AP), or ${tap} yourself to light it to hold (${ITEM_AP.light} AP)`) : `Throw it (${ITEM_AP.throw} AP)`,
      more: def.blurb,
      count: have,
      picked: (pick?.kind === "item" && pick.item === item) || taken.has(`it:${item}`),
      // Thrown for more AP than a potion is drunk, or a torch lit, for: those can still be done with too few left to throw.
      spent: (have <= 0 && !held) || !(canPay(ITEM_AP.throw) || ((!!def.drink || (!!def.light && !held)) && canPay(ITEM_AP.drink))),
      run: () => setPick((p) => (p?.kind === "item" && p.item === item ? null : { kind: "item", item })),
    };
  }
  return entries;
}
