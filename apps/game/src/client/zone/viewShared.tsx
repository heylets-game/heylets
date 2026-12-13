// What the fight screen's pieces share: the picture the view shows, and the small readings of the state they all make.

import { REELING_AP, UNTIMED, usesLeft, CONDITION_INFO, THROWABLES, span, type LootSpot, type GroundSurface, type Poi, type Unit, type ZoneState, type ZoneView as ZoneViewState, modName, charterName } from "@heylets/world";
import { label } from "../labels";

/** The part of the state the picture shows, which lags the truth while events play out. */
export interface Picture {
  units: Unit[];
  surfaces: Record<string, GroundSurface>;
  /** The places on the map: a chest is drawn thrown open, and a crate knocked about or broken, as each is shown happening. */
  pois: Poi[];
}


export const asState = (view: ZoneViewState) => view as unknown as ZoneState;

/** One of your own heroes: the one this device plays, or another of your party (each a hero of their own, party.ts). */
export const ownHero = (view: { you: string; party?: string[] }, id: string | undefined): boolean => !!id && (id === view.you || !!view.party?.includes(id));

/** Conditions that come in stacks (the condition's `amount`), shown with how many. */
export const STACKED = new Set(["bleeding", "burning", "drowning"]);
/**
 * Whether a condition keeps whatever the turns do, until it is used up (UNTIMED: Lucky's rolls, a Frenzy's attacks):
 * what it has left is shown as stacks (usesLeft), and never a count of turns.
 */
export const untimed = (kind: string): boolean => UNTIMED.has(kind);
export const stacksOf = (c: { kind: string; rounds?: number; amount?: number }): number =>
  STACKED.has(c.kind) ? (c.amount ?? 1) : untimed(c.kind) ? usesLeft({ rounds: c.rounds ?? 0, amount: c.amount }) : 0;
/** Conditions shown with a number of their own (the condition's `amount`): their stacks, or the AP a Reeling takes. And what it is when not said. */
export const COUNTED: Record<string, number> = { bleeding: 1, burning: 1, drowning: 1, reeling: REELING_AP };
export const countOf = (c: { kind: string; rounds: number; amount?: number }): number | undefined =>
  c.kind in COUNTED ? (c.amount ?? COUNTED[c.kind]) : untimed(c.kind) ? usesLeft(c) : undefined;
/** The turns a condition has left, as shown: none for one that keeps whatever the turns do (untimed). */
export const turnsOf = (c: { kind: string; rounds: number }): number => (untimed(c.kind) ? 0 : c.rounds);

/** A condition's name as shown in a unit's card: with its number (stacks, or a Reeling's AP) and its turns left, where it has them. */
export const condLabel = (c: Unit["conditions"][number]) => (
  <>{CONDITION_INFO[c.kind].name}{countOf(c) !== undefined ? ` ${countOf(c)}` : ""}{turnsOf(c) > 0 && <> <span className="zone-cond-time">⌛{c.rounds}</span></>}</>
);

/** The conditions on a unit, as badges over its head: in CONDITION_INFO's colours, with turns left (turnsOf), and its number (stacks, or a Reeling's AP) where it has one. */
export const badgesOf = (u: Unit) => shownConditions(u).map((c) => ({ kind: c.kind, color: CONDITION_INFO[c.kind].color, rounds: turnsOf(c), ...(countOf(c) !== undefined ? { stacks: countOf(c) } : {}) }));
/**
 * The conditions on a unit that are shown as such (a badge, a line in its card). Not a shield (Bolstered): that is
 * shown where the HP is, on every bar and in the card, and nowhere as a condition of its own.
 */
export const shownConditions = (u: { conditions: Unit["conditions"] }) => u.conditions.filter((c) => c.kind !== "bolstered");

/** One thing taken out of something searched, in a few words: "12 gold", "2 bone", "a fine charter". */
export function lootLine(item: LootSpot["loot"][string][number]): string {
  switch (item.t) {
    case "gold": return `${item.n} gold`;
    case "res": return `${item.n} ${label("resource", item.kind).toLowerCase()}`;
    case "use": return `${item.n === 1 ? (/^[aeiou]/i.test(THROWABLES[item.kind].name) ? "an" : "a") : item.n} ${THROWABLES[item.kind].name.toLowerCase()}${item.n === 1 ? "" : "s"}`;
    case "gear": return item.item.name;
    case "stone": return `a ${charterName(item.stone).toLowerCase()}${item.stone.length > 0 ? ` (${item.stone.map((id) => modName(id)).join(", ")})` : ""}`;
    case "blueprint": return "a blueprint";
    default: return item.grant.label;
  }
}
