// What the hands on the map do for the one being played: walk them, use an ability, a common action or a thing beside
// them, end their turn. Each is sent to the server, and as much of it as can be known at the click is shown at once
// (zone/useShownAhead.ts). Made afresh on every drawing of the map: it is only the state it was made from.

import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ShownAhead } from "./useShownAhead";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { type ZoneState, ABILITIES, COMMON_ACTIONS, effectOf, FREE_WALK, pathIn, courseFor, checkAbility, checkCommon, commonCostFor, isBlink, sameHex, tacticOf, covers, zoneReach, watchedHexes, type CommonAction, type Budget, type Unit, type ZoneView as ZoneViewState, type Lean } from "@heylets/world";
import { WorldRenderer } from "../render/WorldRenderer";
import { type ZoneSend } from "../useZone";
import { foreseeWalk, type Ahead } from "./ahead";
import { heldBack } from "./playHelpers";
import { laidAim, type Pick } from "./aiming";
import { asState } from "./viewShared";

export interface Acting {
  state: ZoneViewState | null;
  z: ZoneState | null;
  /** The one being played, and those walking along with them. */
  act: Unit | undefined;
  selfId: string;
  followers: Unit[];
  enc: ZoneViewState["encounter"] | null;
  budget: Budget | undefined;
  fighting: boolean;
  myTurn: boolean;
  /** The fight's end is still being shown. */
  ending: boolean;
  /** What is still being shown keeps the one being played from walking and acting (zone/playHelpers.ts), and why. */
  onHold: ReturnType<typeof heldBack>;
  pick: Pick | null;
  setPick: Dispatch<SetStateAction<Pick | null>>;
  tacticNow(ability: string): ReturnType<typeof tacticOf>;
  /** Where in the hex `at` the pointer is, for a shape that turns with it. */
  leanIn(at: HexPos | undefined): Lean | undefined;
  point(pos: HexPos): { x: number; z: number };
  send(action: ZoneSend): number | null;
  renderer: MutableRefObject<WorldRenderer | null>;
  /** Units with a move still to be shown from the update being played out: nothing is shown ahead for them until it has been. */
  owed: MutableRefObject<Set<string>>;
  shownAhead: ShownAhead;
}
export type Hands = ReturnType<typeof actOn>;

export function actOn({ state, z, act, followers, budget, fighting, myTurn, ending, onHold, pick, setPick, tacticNow, leanIn, point, send, renderer, owed, shownAhead }: Acting) {
  const { aheadNow, strolling } = shownAhead;
  /** Whether the turn has this left to spend. Out of a fight everything is free. */
  const canPay = (cost: number) => !ending && (!fighting || (myTurn && (budget?.ap ?? 0) >= cost));

  /**
   * Send a walk, and show at once as much of it as can be foreseen (zone/ahead.ts): the hero sets off at the
   * click, along the way the server will find. Nothing is shown ahead for a hero who still has a move to be
   * played out, or whose earlier walk was called off: where they really stand is not yet on screen.
   *
   * Out of a fight, a click while the hero is still walking (and nothing came of that walk) calls it off: they stop
   * on the hex they are stepping onto, and set off from there for the new one. The server says whether it stands.
   */
  const walkTo = (to: HexPos) => {
    if (!act || !state) return;
    // What the enemy did is still being shown: nothing is sent into the middle of it. (The server already waits on
    // you and would take it, and its answer would cut short everything not yet shown.)
    if (onHold) return;
    const shown: Ahead[] = [];
    walkOne(act, to, shown);
    // The rest of the group, out of a fight: never where a band that has noticed nobody would see them (only the lead
    // may walk into sight). Each goes to the free hex nearest where the lead is going, or, if the lead's way goes into
    // sight, nearest the last hex of it before that: they follow right up to the edge. Their walks are sent `wary`, so
    // the server finds them a way round as well.
    const claimed: HexPos[] = [to];
    const s = asState(state);
    const leadWay = followers.length > 0 ? (pathIn(zoneReach(s, act, FREE_WALK, undefined, courseFor(s, act, null)), to) ?? []) : [];
    for (const f of followers) {
      const watched = watchedHexes(s, f);
      watched.delete(posKey(f.pos));
      let aim = to;
      let before = act.pos;
      for (const p of leadWay) {
        if (watched.has(posKey(p))) {
          aim = before;
          break;
        }
        before = p;
      }
      const theirs = zoneReach(s, f, FREE_WALK, watched, courseFor(s, f, null));
      const spot = [...theirs.values()]
        .filter((r) => r.stop && !claimed.some((c) => sameHex(c, r.pos)))
        .sort((a, b) => hexDistance(a.pos, aim) - hexDistance(b.pos, aim) || a.cost - b.cost)[0];
      if (!spot) continue;
      claimed.push(spot.pos);
      if (!sameHex(spot.pos, f.pos)) walkOne(f, spot.pos, shown, true);
    }
    if (shown.length > 0) shownAhead.show(...shown);
  };
  /** One hero's walk (walkTo), with what can be foreseen of it put in `shown`. `wary`: round where a band would see them (ZoneAction move). */
  const walkOne = (unit: Unit, to: HexPos, shown: Ahead[], wary = false) => {
    if (!state) return;
    const view = renderer.current;
    const unsure = owed.current.has(unit.id) || aheadNow.current.some((a) => a.kind === "walk" && a.off && a.unit === unit.id);
    const free = !state.encounter?.order.includes(unit.id) && strolling.current.has(unit.id);
    const left = !unsure && free && view ? view.walkLeft(unit.id) : [];
    const held = (pos: HexPos) => state.units.some((u) => u.id !== unit.id && !(u.down && u.side === "enemy") && covers(u, pos));
    const cut = left.length > 1 && !held(left[0]) ? left[0] : null;
    const from = cut ? { ...state, units: state.units.map((u) => (u.id === unit.id ? { ...u, pos: cut } : u)) } : state;
    const seen = unsure ? null : foreseeWalk(from, unit.id, to, wary);
    const n = send({ type: "move", unit: unit.id, to, ...(cut ? { from: cut } : {}), ...(wary ? { wary } : {}) });
    strolling.current.add(unit.id);
    if (n === null) return;
    if (cut) view?.stopWalkAt(unit.id, cut);
    if (!seen) return;
    view?.walkUnit(unit.id, seen.path);
    shown.push({ n, kind: "walk", unit: unit.id, from: cut ?? unit.pos, path: seen.path, cost: seen.cost, at: performance.now(), ...(cut ? { cut: left.slice(1) } : {}) });
  };

  /**
   * Send something whose result is the server's to say, and show at once that it has been asked for: what it
   * costs comes off the bar, its slot is shown taken, the hero turns to what it is aimed at, and (`name`) its
   * name goes up over them. None of what comes of it is shown until the answer says. `sure` is false when the
   * client can already see it will be refused: then it is only sent, for the server to say why.
   */
  const declare = (action: ZoneSend, sure: boolean, shown: { cost: number; gain?: "disengage"; slot?: string; name?: string; toward?: HexPos | null }) => {
    // (Nor into the middle of an enemy's turn still being shown: see walkTo.)
    if (!act || onHold) return;
    // Done something besides walking: the walk before it is no longer to be called off.
    strolling.current.delete(act.id);
    const n = send(action);
    if (n === null || !sure || !canPay(shown.cost)) return;
    const view = renderer.current;
    if (shown.toward && !sameHex(shown.toward, act.pos)) {
      const spot = point(shown.toward);
      view?.ready(act.id, spot.x, spot.z);
    }
    if (shown.name) view?.floatOver(act.id, shown.name, "#fff1c9");
    shownAhead.show({ n, kind: "act", unit: act.id, cost: fighting ? shown.cost : null, gain: shown.gain, slot: shown.slot, named: !!shown.name });
  };
  /** Where something aimed at a unit, a crate or a hex is aimed. */
  const aimedAt = (aim: { target?: string; at?: HexPos; hexes?: HexPos[] }) => aim.at ?? aim.hexes?.[0] ?? state?.units.find((u) => u.id === aim.target)?.pos ?? state?.map.pois.find((p) => p.id === aim.target)?.pos ?? null;

  const use = (ability: string, aim: { target?: string; at?: HexPos; hexes?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] } = {}) => {
    if (!act || !z) return;
    const sure = !checkAbility(z, act, ability, aim) && !(fighting && (act.cooldowns[ability] ?? 0) > 0);
    // Aimed at a hex: where in it, for a shape that turns with the pointer (what was lit up is what is sent).
    const lean = leanIn(aim.at);
    declare({ type: "use", unit: act.id, ability, ...aim, ...(lean ? { lean } : {}) }, sure, { cost: tacticNow(ability).cost, slot: `ab:${ability}`, name: ABILITIES[ability]?.name, toward: aimedAt(aim) });
    setPick(null);
  };
  const common = (what: CommonAction, aim: { target?: string; at?: HexPos } = {}) => {
    if (!act || !z) return;
    const sure = !checkCommon(z, act, what, aim, fighting ? (budget ?? null) : null);
    declare({ type: "common", unit: act.id, what, ...aim }, sure, { cost: commonCostFor(act, what, what === "jump" && isBlink(z, act, aim.at)), gain: what === "disengage" ? what : undefined, slot: `do:${what}`, name: COMMON_ACTIONS[what].name, toward: aimedAt(aim) });
    setPick(null);
  };
  /** The small things done to what is beside you (a chest, a door, a torch, mushrooms): the cost shows at once, and the hero turns to it. */
  const reachFor = (action: ZoneSend, cost: number, toward: HexPos | null) => declare(action, true, { cost, toward });
  const endTurn = () => {
    if (!act) return;
    const n = send({ type: "end_turn", unit: act.id });
    if (n !== null) shownAhead.show({ n, kind: "end", unit: act.id });
  };
  /** Whether it has nothing to aim, and goes off as soon as it is chosen. A blink is aimed, at where to go; a creature
   *  called, at where it stands. */
  const atOnce = (ability: string) => {
    const tactic = tacticNow(ability);
    return (tactic.shape === "self" && !effectOf(tactic, "blink") && !effectOf(tactic, "callAlly")) || tactic.shape === "adjacent" || tactic.shape === "burst";
  };
  const choose = (ability: string) => {
    if (atOnce(ability)) return use(ability);
    // Chosen again with hexes laid: it goes off on those, fewer than it could take.
    if (pick?.kind === "ability" && pick.id === ability && pick.placed?.length) return use(ability, laidAim(pick));
    setPick((p) => (p?.kind === "ability" && p.id === ability ? null : { kind: "ability", id: ability }));
  };

  return { canPay, walkTo, declare, use, common, reachFor, endTurn, atOnce, choose };
}
