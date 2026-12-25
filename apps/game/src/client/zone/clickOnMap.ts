// What a click on the map means: whose hex it is, what is being aimed, and what stands there. With nothing picked it walks
// the hero, or walks them up to a thing and uses it once beside it; with something picked it aims that. Made of the state
// as it stands at the click, and does nothing itself but ask: the hands (zone/actOn.ts), the view's own setters, and the dev toolbox.

import type { Acting, Hands } from "./actOn";
import type { useLeaving } from "./useLeaving";
import type { useLooting } from "./useLooting";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { effectOf, strikeAim, unitStrike, THROWABLES, itemsHeld, checkAbility, checkThrow, ITEM_AP, crateBlow, sameHex, tileAt, unitsAt, zoneBlast, zoneReach, type Unit } from "@heylets/world";
import { type VoyageHooks } from "./Voyage";
import { type ZoneSend } from "../useZone";
import { setZoneDev, type ZoneDevState } from "./zoneDev";
import { laidAim, type Aimer, type Pick as Aim } from "./aiming";
import { asState } from "./viewShared";

/** More than one there to aim at on the hex clicked, and which of them is meant is asked: `over` when x, y is the point above the figures' heads the menu hangs from, else the pointer it opens beside. */
export interface WhichOne {
  pos: HexPos;
  ids: string[];
  x: number;
  y: number;
  over?: boolean;
}

interface Clicked extends Pick<Acting, "state" | "z" | "act" | "selfId" | "enc" | "fighting" | "ending" | "pick" | "setPick" | "tacticNow" | "leanIn"> {
  mine: Unit[];
  /** The enemy the combat sandbox has the dev playing, if any. */
  foe: Unit | null | undefined;
  dev: ZoneDevState;
  reach: ReturnType<typeof zoneReach>;
  aimer: Aimer;
  hands: Hands;
  voyage: VoyageHooks;
  loot: ReturnType<typeof useLooting>;
  way: ReturnType<typeof useLeaving>;
  setNote(text: string): void;
  setWhichOne(menu: WhichOne | null): void;
  pickHero(id: string): void;
  send(action: ZoneSend): unknown;
  /** Where the which-one menu goes for these. */
  over(ids: string[]): Pick<WhichOne, "x" | "y" | "over">;
}
/** Who something aimed may be aimed at. */
type Want = ReturnType<Aimer["aimsAt"]>;
/** The same, once it is known there is a map and a hero on it to act. */
type Ready = Clicked & { state: NonNullable<Clicked["state"]>; act: Unit };

/** A click on a hex, on the figure `clicked` if one was clicked; `chosen` when the figure was picked from the which-one menu. */
export function clickOnMap(pos: HexPos, clicked: string | undefined, chosen: boolean | undefined, now: Clicked): void {
  const { state, z, act, ending, dev, pick, voyage, way, loot, setWhichOne, tacticNow, aimer, foe, over } = now;
  // On a voyage a tap on the water is a harpoon's, not a walk's: unless something is being aimed or placed, or someone
  // is there (a squid come up beside her stands on the water, and a click on it is an attack).
  const someoneThere = !!z && unitsAt(z, pos).some((u) => !u.lost && !u.down);
  if (!clicked && !pick && !dev.tool && !someoneThere && voyage.click(pos)) return;
  // Any click is a new order: a walk up to the landing (or to something to search) that was under way no longer ends there.
  way.leaveOnArrival(null);
  loot.searchOnArrival(null);
  setWhichOne(null);
  if (!state || !act || (ending && !dev.tool)) return;
  const ready: Ready = { ...now, state, act };
  if (sandboxClick(pos, ready)) return;
  const want = pick?.kind === "ability" ? aimer.aimsAt(tacticNow(pick.id)) : pick?.kind === "common" ? (pick.what === "help" ? "friend" : "foe") : "any";
  // Aiming at someone on a hex where more than one could be meant: ask which, rather than guess.
  const several = chosen || dev.tool ? null : whichOf(pos, want, ready);
  if (several) return setWhichOne({ pos, ids: several, ...over(several) });
  const there = aimer.unitFor(pos, want, clicked);
  if (dev.tool?.tool === "spawn") return dev.open?.send({ op: "spawn", kinds: dev.tool.kinds, at: pos, ...(dev.tool.tier !== undefined ? { tier: dev.tool.tier } : {}) });
  if (dev.tool?.tool === "paint") return dev.open?.send({ op: "paint", kind: dev.tool.surface, hexes: dev.tool.wide ? zoneBlast(state.map, pos, 1) : [pos] });
  if (dev.tool?.tool === "place") return dev.open?.send({ op: "place", unit: foe?.id ?? act.id, at: pos });
  if (pick) aimAt(pos, there, want, pick, ready);
  else goToWhatIsThere(pos, there, clicked, ready);
}

/**
 * The combat sandbox: any enemy in the fight is the dev's to play too (zone/SandboxEnemy.tsx). A click on one picks
 * it; with one picked, a click aims the ability armed for it, or walks it to open ground, or (on a hero) goes back to
 * them. True when the click was the sandbox's.
 */
function sandboxClick(pos: HexPos, { state, z, enc, mine, pick, dev, foe, pickHero, send }: Ready): boolean {
  if (!(state.sandbox && !pick && z && (!dev.tool || dev.tool.tool === "strike"))) return false;
  const there = unitsAt(z, pos).filter((u) => !u.lost && !u.down && !state.dark?.includes(u.id));
  if (dev.tool?.tool === "strike" && foe) {
    const attack = unitStrike(z, foe, dev.tool.ability);
    if (!attack) {
      setZoneDev({ tool: null });
      return true;
    }
    const target = there.find((u) => u.side !== foe.side);
    dev.open?.send({ op: "strike", unit: foe.id, ability: attack.id, ...(strikeAim(attack) === "unit" ? (target ? { target: target.id } : {}) : { at: pos }), ...(dev.anywhere ? { anywhere: true } : {}) });
    setZoneDev({ tool: null });
    return true;
  }
  const enemyThere = there.find((u) => u.side === "enemy" && enc?.order.includes(u.id));
  if (enemyThere) {
    setZoneDev({ picked: enemyThere.id, tool: null });
    return true;
  }
  if (foe) {
    const heroThere = there.find((u) => u.side === "hero" && mine.some((m) => m.id === u.id));
    if (heroThere) {
      setZoneDev({ picked: null });
      pickHero(heroThere.id);
      return true;
    }
    send({ type: "move", unit: foe.id, to: pos });
    return true;
  }
  return false;
}

/** Whoever on this hex could be meant by what is being aimed, when that is more than one. */
function whichOf(pos: HexPos, want: Want, { state, z, act, pick, tacticNow, aimer: { carriable } }: Ready): string[] | null {
  if (!z) return null;
  const tactic = pick?.kind === "ability" ? tacticNow(pick.id) : null;
  const atUnit = pick?.kind === "ability"
    ? effectOf(tactic, "blink") ? !!effectOf(tactic, "blink")!.carry || !pick.first : !effectOf(tactic, "callAlly") && (tactic!.shape === "single" || tactic!.shape === "chain" || tactic!.shape === "ally" || tactic!.shape === "unit" || (tactic!.shape === "placed" && tactic!.picks === "foes"))
    : pick?.kind === "common" && pick.what !== "jump";
  if (!atUnit) return null;
  // (A blink that carries someone along takes an ally it could carry, or yourself to go alone; one that strikes takes an enemy.)
  const suits = (u: Unit) => (effectOf(tactic, "blink")?.carry ? u.id === act.id || carriable(u) : want === "either" ? u.id !== act.id && !u.down : want === "friend" ? u.side === act.side : u.side !== act.side && !u.down);
  const ids = unitsAt(z, pos).filter((u) => !u.lost && !state.dark?.includes(u.id) && suits(u)).map((u) => u.id);
  return ids.length > 1 ? ids : null;
}

/** A click with nothing picked: on whatever stands there, else a walk. */
function goToWhatIsThere(pos: HexPos, there: Unit | undefined, clicked: string | undefined, { state, act, selfId, mine, fighting, reach, aimer: { crateOn, lootOn }, hands: { walkTo, reachFor, use }, loot, way, setNote, pickHero }: Ready): void {
  // A click on another hero of yours, out of a fight, plays them from there on.
  const own = mine.find((u) => u.id !== act.id && !u.down && (clicked ? u.id === clicked : sameHex(u.pos, pos)));
  if (own && !fighting && !state.encounter?.order.includes(own.id)) return pickHero(own.id);
  // A click on a torch burning on the ground right beside you takes it up; from further off, it is walked to.
  if (state.lights?.[posKey(pos)] && hexDistance(pos, act.pos) <= 1) return reachFor({ type: "pickup", unit: act.id, at: pos }, ITEM_AP.pickup, pos);
  // A click on a locked door works it from beside it (a key if there is one, else a shoulder), or walks up to it first.
  const door = state.map.pois.find((p) => p.kind === "gate" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
  if (door) {
    if (hexDistance(door.pos, act.pos) <= 1) return reachFor({ type: "unlock", unit: act.id, poi: door.id }, ITEM_AP.unlock, door.pos);
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, door.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside) walkTo(beside.pos);
    return;
  }
  // A click on the landing, out of a fight, is the way back to the ship and town: from beside it, or a walk up to
  // it first and through it on getting there, with nothing more to click.
  if (tileAt(state.map, pos)?.prop === "landing" && !state.encounter?.order.includes(act.id)) {
    if (hexDistance(pos, act.pos) <= 1) return way.leave();
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, pos) === 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside) {
      if (act.id === selfId) way.leaveOnArrival(pos);
      walkTo(beside.pos);
    }
    return;
  }
  // A click on a chest opens it from beside it, or walks up to it first.
  const chest = state.map.pois.find((p) => p.kind === "cache" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
  if (chest) {
    if (hexDistance(chest.pos, act.pos) <= 1) return reachFor({ type: "open", unit: act.id, poi: chest.id }, ITEM_AP.open, chest.pos);
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, chest.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside) walkTo(beside.pos);
    return;
  }
  // A click on a crate breaks at it with your own blow, if anything of yours reaches it; else it walks you up to it.
  const box = crateOn(pos);
  if (box) {
    const blow = crateBlow(asState(state), act, box.id);
    if (blow) return use(blow, { target: box.id });
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, box.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside && beside.cost > 0) walkTo(beside.pos);
    return;
  }
  // A click on something to search (a fallen enemy, a chest standing open, the spoils) looks into it from
  // beside it, or walks up to it first and looks on getting there. In the middle of a fight there is no
  // searching at all: a click there is a click on the ground, and walks you onto it like any other.
  const spot = fighting ? undefined : lootOn(pos);
  if (spot && !(there && !there.down && there.side === "enemy")) {
    if (act.id !== selfId) return setNote("Only your own hero can search it.");
    if (hexDistance(spot.pos, act.pos) <= 1) return loot.search(spot);
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, spot.pos) <= 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside) {
      loot.searchOnArrival(spot.id);
      walkTo(beside.pos);
    }
    return;
  }
  // A click on an enemy means "go up to it": the nearest hex beside it that can be reached.
  if (there && there.side === "enemy" && !there.down) {
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, there.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside && beside.cost > 0) walkTo(beside.pos);
    return;
  }
  // A click on glowing mushrooms picks them from beside them (or among them), or walks up to them first.
  const patch = state.map.pois.find((p) => p.kind === "glowcap" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
  if (patch) {
    if (hexDistance(patch.pos, act.pos) <= 1) return reachFor({ type: "forage", unit: act.id, poi: patch.id }, ITEM_AP.forage, patch.pos);
    const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, patch.pos) <= 1).sort((a, b) => a.cost - b.cost)[0];
    if (beside) walkTo(beside.pos);
    return;
  }
  return walkTo(pos);
}

/** A click with something picked: aimed there, or at whoever is there. */
function aimAt(pos: HexPos, there: Unit | undefined, want: Want, pick: Aim, { state, z, act, tacticNow, leanIn, aimer: { carriable, crateOn }, hands: { use, common, declare }, setPick, setNote }: Ready): void {
  if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "push")?.aimed) {
    // Dashed Upon the Rocks: the enemy first, then the way to throw them (a click back on them puts them down again).
    if (!pick.first) {
      if (there && !checkAbility(asState(state), act, pick.id, { target: there.id })) setPick({ ...pick, first: there.id });
      return;
    }
    const first = state.units.find((u) => u.id === pick.first);
    if (!first || sameHex(pos, first.pos)) return setPick({ ...pick, first: undefined });
    return use(pick.id, { target: pick.first, at: pos });
  }
  if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "blink")) {
    const self = tacticNow(pick.id).shape === "self";
    const onSelf = pos.q === act.pos.q && pos.r === act.pos.r;
    if (self) {
      // Smuggler's Route: who goes first (an ally beside you comes along; yourself, or that ally again, and you go alone), then where to.
      if (there && carriable(there) && effectOf(tacticNow(pick.id), "blink")!.carry) return setPick({ ...pick, first: pick.first === there.id ? undefined : there.id });
      if (onSelf) return setPick({ ...pick, first: undefined });
      return use(pick.id, { at: pos, ...(pick.first ? { target: pick.first } : {}) });
    }
    // Tactical Retreat: the enemy first, then where to go after the blow; yourself to stay put.
    if (!pick.first) {
      if (there && !checkAbility(asState(state), act, pick.id, { target: there.id })) setPick({ ...pick, first: there.id });
      return;
    }
    return use(pick.id, onSelf ? { target: pick.first } : { target: pick.first, at: pos });
  }
  if (pick.kind === "ability" && tacticNow(pick.id).shape === "placed") {
    // A hex laid is taken back with a click on it; any other is laid, if it may be, and the last one laid sets it off.
    // Foes picked one at a time: the foe clicked (asked which, where two share a hex), and a click on one picked takes it back.
    const placed = pick.placed ?? [];
    const leans = placed.map((_, i) => pick.leans?.[i] ?? null);
    const foes = tacticNow(pick.id).picks === "foes";
    const targets = foes ? placed.map((_, i) => pick.targets?.[i] ?? "") : undefined;
    const laidAt = foes ? (there ? targets!.indexOf(there.id) : -1) : placed.findIndex((p) => sameHex(p, pos));
    if (laidAt >= 0) return setPick({ ...pick, placed: placed.filter((_, i) => i !== laidAt), leans: leans.filter((_, i) => i !== laidAt), targets: targets?.filter((_, i) => i !== laidAt) });
    const moreTargets = targets && there ? [...targets, there.id] : undefined;
    const wrong = checkAbility(z ?? asState(state), act, pick.id, { hexes: [...placed, pos], ...(moreTargets ? { targets: moreTargets } : {}) });
    if (wrong) return setNote(wrong);
    const next = { ...pick, placed: [...placed, pos], leans: [...leans, leanIn(pos) ?? null], ...(moreTargets ? { targets: moreTargets } : {}) };
    if (next.placed.length >= (tacticNow(pick.id).places ?? 1)) return use(pick.id, laidAim(next));
    return setPick(next);
  }
  if (pick.kind === "ability") {
    const shape = tacticNow(pick.id).shape;
    if (effectOf(tacticNow(pick.id), "callAlly")) return use(pick.id, { at: pos });
    if (shape === "blast" || shape === "line" || shape === "arc" || shape === "cone") return use(pick.id, { at: pos });
    // An ally ability goes only on an ally clicked (yourself among them, on your own hex): open ground is no one,
    // and the pick stays up to be aimed again.
    if (shape === "ally") return there ? use(pick.id, { target: there.id }) : setNote(tacticNow(pick.id).others ? "Pick an ally." : "Pick an ally, or yourself.");
    if (shape === "unit") return there && there.id !== act.id ? use(pick.id, { target: there.id }) : setNote("Pick an ally or an enemy.");
    const box = crateOn(pos);
    if (there) use(pick.id, { target: there.id });
    else if (box && (shape === "single" || shape === "chain")) use(pick.id, { target: box.id });
    else if (shape === "single" || shape === "chain") setNote("Pick an enemy.");
  } else if (pick.kind === "item") {
    // Clicked on yourself, something drinkable is drunk and a torch is lit to hold; anywhere else it is thrown there.
    const onSelf = pos.q === act.pos.q && pos.r === act.pos.r;
    const def = THROWABLES[pick.item];
    if (def.drink && onSelf) declare({ type: "drink", unit: act.id, item: pick.item }, itemsHeld(act, pick.item) > 0, { cost: ITEM_AP.drink, slot: `it:${pick.item}`, name: def.name });
    else if (def.light && onSelf && !act.torch) declare({ type: "light", unit: act.id }, (act.items.torch ?? 0) > 0, { cost: ITEM_AP.light, slot: `it:${pick.item}` });
    else declare({ type: "throw", unit: act.id, item: pick.item, at: pos }, !checkThrow(asState(state), act, pick.item, pos), { cost: ITEM_AP.throw, slot: `it:${pick.item}`, name: def.name, toward: pos });
    setPick(null);
  } else if (pick.what === "jump") common("jump", { at: pos });
  else if (there) common(pick.what, { target: there.id });
  else setNote(want === "friend" ? "Pick an ally." : "Pick an enemy.");
}
