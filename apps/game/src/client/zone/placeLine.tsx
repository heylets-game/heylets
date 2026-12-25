// The line over the bar: what is being aimed and how, what is right beside the hero, or whose turn it is.

import { type ZoneDevState } from "./zoneDev";
import type { ReactNode } from "react";
import { ABILITIES, COMMON_ACTIONS, ENEMY_ABILITIES, FLEE_RANGE, THROWABLES, type Shown, type Unit, type ZoneView as ZoneViewState } from "@heylets/world";
import { type Pick } from "./aiming";
import { besideHero, chestGuarded, chestName, keysText } from "./beside";

interface Placing {
  state: ZoneViewState;
  act: Unit;
  /** More than one of your own is on the map: whose turn it is is said by name. */
  party: boolean;
  pick: Pick | null;
  dev: ZoneDevState;
  /** The enemy the combat sandbox has the dev playing, if any. */
  foe: Unit | null | undefined;
  /** How a thing on the map is pressed, in words. */
  tap: string;
  finger: boolean;
  atHand: ReturnType<typeof besideHero>;
  fighting: boolean;
  /** The fight as drawn, and whether the one being played is in it. */
  shownFight: Shown["encounter"];
  shownFighting: boolean;
  myTurn: boolean;
  /** Who the fight waits on, when it is not you. */
  waitingFor: string | undefined;
}

export function placeLine({ state, act, party, pick, dev, foe, tap, finger, atHand: { door: doorBeside, chest: chestBeside, atMouth }, fighting, shownFight, shownFighting, myTurn, waitingFor }: Placing): ReactNode {
  const keys = state.keys ?? 0;
  return pick
    ? <>{pick.kind === "ability" ? ABILITIES[pick.id].name : pick.kind === "item" ? THROWABLES[pick.item].name : COMMON_ACTIONS[pick.what].name} <span className="muted">· {pick.kind === "item" && THROWABLES[pick.item].drink ? `${tap} where to throw it, or yourself to drink it` : pick.kind === "item" && THROWABLES[pick.item].light && !act?.torch ? `${tap} where to throw it, or yourself to light it to hold` : `${tap} a target on the map`}{finger ? "" : ", or Esc to put it back"}</span></>
    : dev.tool
      ? <>Dev tool <span className="muted">· {dev.tool.tool === "spawn" ? "click a hex to place the group" : dev.tool.tool === "place" ? `click a hex to put ${foe?.name ?? act?.name ?? "them"} there` : dev.tool.tool === "strike" ? `click to aim ${foe?.name ?? "its"}'s ${ENEMY_ABILITIES[dev.tool.ability]?.name ?? "ability"}, or Esc` : "click hexes to paint"}</span></>
      // In a fight already, but not yet seen to be: nothing here can be walked to or used till it is.
      : fighting && !shownFighting
        ? <>Hold on <span className="muted">· something is happening</span></>
      : (!shownFight || !shownFighting) && doorBeside
        ? <>A locked door <span className="muted">· {keys > 0 ? `${keysText(keys)} on the ring: one opens it` : "no key: it can be forced, but not quietly"}</span></>
      : (!shownFight || !shownFighting) && chestBeside
        ? <>{chestName(chestBeside, true)} <span className="muted">· {chestGuarded(state, chestBeside) ? "its guards still stand over it" : "right beside you"}</span></>
        : (!shownFight || !shownFighting) && atMouth
          ? <>The way out <span className="muted">· the cave mouth, back up to the Harbor</span></>
          : shownFight && !shownFighting && shownFight.fled?.includes(act.id)
            ? <>Got away <span className="muted">· the fight goes on; an enemy in it coming within {FLEE_RANGE} hexes brings you back</span></>
          : !shownFight || !shownFighting
        ? <>Exploring <span className="muted">· {tap} a hex to walk{shownFight ? ". A fight is on nearby: walk in to join it" : ""}</span></>
        : myTurn
          ? <>{party ? `${act.name}'s turn` : "Your turn"} <span className="muted">· round {shownFight.round}</span></>
          : <>Round {shownFight.round} <span className="muted">· waiting for {waitingFor}</span></>;
}
