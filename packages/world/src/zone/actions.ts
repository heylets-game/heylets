// Everything a player can do on a map, an entry each (PLAYER_ACTIONS): how it is read out of a client's message, what
// may stop it, what it costs, and what it does. An action with no entry, or an entry with a part left out, does not
// compile. To add one: its shape in ZoneAction (types.ts), and its entry here. Nothing else lists them: the server
// reads messages with zoneActionFrom, and the reducer (zone.ts stepZone) carries them out with playerAct.
//
// The order is the same for all of them. Whose unit it is and whether it is their turn is asked first; then the
// entry's `check`; then its AP is taken, if they are in a fight; then it is done. Words from any of those are why not,
// and then nothing has happened (the reducer works on a copy, and drops it).

import { posKey } from "@heylets/core";
import { ABILITIES } from "../content";
import { tileAt } from "../map";
import { driftField } from "../voyage/drift";
import { SEA_THINGS } from "../voyage/seathings";
import { STATIONS, blastAdrift, cannonDamage, cannonProblem, looseHarpoon, patchLeak, putOver, seaOf, shipFrame, stationProblem, stationsOn, type Station, type VoyageOptions, type VoyageState } from "../voyage/voyage";
import { abilityArea, checkAbility, checkCommon, checkDrink, checkLight, checkThrow, isBlink, type Aim } from "./aim";
import { tacticFor } from "./abilityscale";
import { doCommon, drinkItem, heroSpec, resolveAbility, throwItem, walk } from "./combat";
import { devOpFrom } from "./devops";
import { checkUnlock, heardBy, workDoor } from "./doors";
import { damage, type Ctx } from "./engine";
import { engage, flee, opens, reachBack, reachIn, shedOutside, watchedHexes } from "./fighting";
import { checkForage, forage } from "./forage";
import { FREE_WALK, blast, caught, noWayThere, pathIn, sameHex, unitById, zoneReach } from "./geometry";
import { ACTION_AP, ITEM_AP, THROWABLES, commonCostFor } from "./kit";
import { checkLoot, checkOpen, clearEmptied, look, lootGroup, openChest, take } from "./loot";
import { aimIn, hexIn, isCount, isHex, isText, leanIn, messageOf, type Message } from "./message";
import { courseFor, goldPrice, moveLeft } from "./movement";
import { rollShown } from "./rules";
import { burstOut, payBand } from "./sea";
import { effectOf } from "./spec";
import { cutShort } from "./strolls";
import { checkPickup, checkStow, lightTorch, pickUpTorch, stowTorch } from "./surfaces";
import { budgetOf, mine, spend } from "./turns";
import type { Budget, Unit, ZoneAction, ZoneState } from "./types";

/** An action a player takes as one of their units. (The dev toolbox's orders are not a unit's: devops.ts.) */
export type PlayerAction = Extract<ZoneAction, { unit: string; by: string }>;
export type PlayerActionType = PlayerAction["type"];
type ActionOf<K extends PlayerActionType> = Extract<ZoneAction, { type: K }>;

/** Who is acting, and what they have left this turn (null: in no fight, where nothing costs AP). */
interface Actor {
  ctx: Ctx;
  state: ZoneState;
  unit: Unit;
  budget: Budget | null;
}

/** Why not, in words; or null, if there is no reason. */
type Refusal = string | null;

/**
 * An action's entry. `Found` is whatever its check had to find out to say yes that the rest needs (the chest, whoever
 * is touched), or null for nothing.
 */
interface Entry<K extends PlayerActionType, Found extends object | null> {
  /** What the message asks, besides the action's name, who sent it and the unit; null if it does not make sense. */
  read(m: Message): Omit<ActionOf<K>, "type" | "by" | "unit" | "calm" | "now"> | null;
  /** Why it cannot be done, in words, or what was found. It changes nothing. */
  check(actor: Actor, action: ActionOf<K>): Found | string;
  /** The AP it takes in a fight. */
  cost: number | ((actor: Actor, action: ActionOf<K>, found: Found) => number);
  /** Do it. Words, if it turns out not to be possible after all. */
  run(actor: Actor, action: ActionOf<K>, found: Found): Refusal | void;
  /** Whether it draws on, or adds to, what the hero carries to drink, throw or light: the server keeps their own pack in step. */
  usesPack: boolean;
}

/** Any entry of an action's, whatever its check finds. */
type AnyEntry<K extends PlayerActionType> = Entry<K, any>;

/** An action's entry, with what its check finds worked out from the check. */
const entry =
  <K extends PlayerActionType>(_type: K) =>
  <Found extends object | null>(parts: Entry<K, Found>): AnyEntry<K> =>
    parts;

// ---------- what several of them share ----------

/** Read as nothing more than its name. */
const nothingMore = () => ({});

/** The bands among these: whoever does them harm has them to deal with. */
const bandsOf = (touched: readonly Unit[]): string[] => touched.filter((u) => u.side === "enemy" && !u.down).map((u) => u.group!);

/**
 * Do something that touches `touched`: it opens a fight with the bands it strikes (`struck`), or draws the unit into
 * one that someone it touches is in. What it leaves on them takes hold as it would in the fight (Ctx.opening), and
 * comes off again whoever ends up in none.
 */
function touch({ ctx, state, unit }: Actor, touched: Unit[], struck: string[], does: () => void): void {
  ctx.opening = opens(state, struck, touched);
  does();
  ctx.opening = false;
  engage(ctx, struck, { kind: "struck", by: unit.id });
  reachIn(ctx, unit, touched);
  shedOutside(state, [unit, ...touched]);
}

interface AtStation {
  v: VoyageOptions;
  voyage: VoyageState;
  station: Station;
}

/** The ship's station `is` picks out, if the unit is stood at it; or why it cannot work it. `inFights`: with boarders on the deck too. */
function atStation({ state, unit }: Actor, is: (s: Station) => boolean, inFights = false): AtStation | string {
  const [v, voyage] = [state.options.voyage, state.voyage];
  if (!v || !voyage) return "There is no ship here.";
  if (state.encounter && !inFights) return "Not with boarders on the deck.";
  const station = stationsOn(v).find(is);
  return stationProblem(v, voyage, station, unit.pos) ?? { v, voyage, station: station! };
}

/** How near where a cannonball lands an enemy in the water must be for it to be hit (hexes, her frame). */
const CANNON_NEAR = 0.9;

/** What a cannon's shot is for: something adrift (its number in the sea), an enemy in the water, or nothing but the sea. */
type Mark = { adrift: number } | { target: Unit } | { nothing: true };

/** Where a shot aimed along `aim` lands, from the gun, and what is there to hit. Or why the gun cannot. */
function markAt({ state }: Actor, { v, voyage, station }: AtStation, aim: { x: number; y: number }): { aimedAt: { x: number; y: number }; mark: Mark } | string {
  const from = shipFrame(v, station.pos);
  const len = Math.hypot(aim.x, aim.y);
  if (!(len > 0)) return "That gun does not bear on the other side.";
  const far = Math.min(len, STATIONS.cannon.farReach ?? STATIONS.cannon.reach!);
  const land = { x: from.x + (aim.x / len) * far, y: from.y + (aim.y / len) * far };
  // It bears on its own side of her: anywhere out that side, ahead or astern, never across her.
  if (land.x * station.side <= 0) return "That gun does not bear on the other side.";
  const aimedAt = { x: land.x - from.x, y: land.y - from.y };
  const off = (p: { x: number; y: number }) => Math.hypot(p.x - land.x, p.y - land.y);
  if (state.encounter) {
    const target = state.units.find((u) => u.side === "enemy" && !u.down && tileAt(state.map, u.pos)?.biome === "water" && off(shipFrame(v, u.pos)) <= CANNON_NEAR);
    return { aimedAt, mark: target ? { target } : { nothing: true } };
  }
  const gone = new Set([...voyage.taken, ...voyage.struck]);
  const hit = driftField(seaOf(voyage), voyage.t, voyage.steers, gone)
    .filter((d) => SEA_THINGS[d.kind].cannon && off(d) <= SEA_THINGS[d.kind].size + (STATIONS.cannon.slack ?? 0))
    .sort((a, b) => off(a) - off(b))[0];
  return { aimedAt, mark: hit ? { adrift: hit.n } : { nothing: true } };
}

// ---------- the actions ----------

const PLAYER_ACTIONS: { readonly [K in PlayerActionType]: AnyEntry<K> } = {
  move: entry("move")({
    // `from`: where the hero has got to on a walk still being played, to call it off there (cutShort says whether it may).
    read: (m) => (isHex(m.to) ? { to: hexIn(m.to)!, ...(isHex(m.from) ? { from: hexIn(m.from)! } : {}), ...(m.wary === true ? { wary: true } : {}) } : null),
    // (Where it can get to depends on where the last walk is called off, so the walk itself says why not. It pays for
    // itself a hex at a time too: how far it gets is up to what it meets.)
    check: () => null,
    cost: 0,
    run({ ctx, state, unit, budget }, action) {
      // Clicked again while the last walk is still being played: it stops where it had got to, and this one sets off from there.
      const cut = budget ? null : cutShort(state, unit, action.from, action.now);
      const mark = ctx.events.length;
      if (cut) unit.pos = cut;
      if (sameHex(action.to, unit.pos)) {
        // Called off on the very hex asked for: the walk ends there, and everyone is told so.
        if (cut) ctx.events.push({ t: "moved", id: unit.id, path: [cut], cut });
        return;
      }
      // Only the hex asked for and the way to it are read, so the flood stops at it (zoneReach `enough`).
      // A wary walk out of a fight (one of a group following its lead) goes round wherever a band would see them.
      const shut = action.wary && !budget ? watchedHexes(state, unit) : undefined;
      shut?.delete(posKey(unit.pos));
      const reach = zoneReach(state, unit, budget ? moveLeft(budget) : FREE_WALK, shut, courseFor(state, unit, budget), (r) => sameHex(r.pos, action.to));
      const end = reach.get(posKey(action.to));
      if (!end) return noWayThere(state, unit, action.to) ?? (budget ? "You cannot get there with the AP you have left." : "You cannot get there.");
      if (!end.stop) return "Someone is standing there.";
      walk(ctx, unit, pathIn(reach, action.to) ?? [], budget);
      if (cut) {
        const first = ctx.events.slice(mark).find((ev) => ev.t === "moved" && ev.id === unit.id);
        if (first?.t === "moved") first.cut = cut;
        else ctx.events.splice(mark, 0, { t: "moved", id: unit.id, path: [cut], cut });
      }
    },
    usesPack: false,
  }),

  use: entry("use")({
    read(m) {
      if (!isText(m.ability)) return null;
      const lean = leanIn(m.lean);
      // `hexes`: those laid one by one (a `placed` shape), a few at most; the rules check each.
      const hexes = Array.isArray(m.hexes) && m.hexes.length > 0 && m.hexes.length <= 12 && m.hexes.every(isHex) ? m.hexes.map((p) => hexIn(p)!) : undefined;
      // `leans`: where in each of `hexes` it was aimed, one each (null for none); kept only when there is one for each.
      const leans = hexes && Array.isArray(m.leans) && m.leans.length === hexes.length ? m.leans.map((l) => leanIn(l) ?? null) : undefined;
      // `targets`: which foe on each of `hexes`, by id, for foes picked one at a time; kept only when there is one for each.
      const targets = hexes && Array.isArray(m.targets) && m.targets.length === hexes.length && m.targets.every(isText) ? m.targets : undefined;
      return { ability: m.ability, target: isText(m.target) ? m.target : undefined, at: hexIn(m.at), ...(lean ? { lean } : {}), ...(hexes ? { hexes } : {}), ...(leans ? { leans } : {}), ...(targets ? { targets } : {}) };
    },
    check({ state, unit }, action) {
      const aim: Aim = { target: action.target, at: action.at, lean: action.lean, hexes: action.hexes, leans: action.leans, targets: action.targets };
      const wrong = checkAbility(state, unit, action.ability, aim);
      if (wrong) return wrong;
      const tactic = tacticFor(unit, action.ability);
      // Something that takes a shape can catch a group that had not noticed anyone: it has now. A mark on the map touches nobody.
      const area = new Set(effectOf(tactic, "chart") ? [] : abilityArea(state, unit, action.ability, action.at, action.target, action.lean, action.hexes, action.leans).map(posKey));
      const touched = state.units.filter((u) => u.id === action.target || caught(u, area));
      const back = reachBack(state, unit, touched);
      if (back) return back;
      // Out of a fight too: there its cooldown runs down a round at a time on the clock (clock.ts).
      if ((unit.cooldowns[action.ability] ?? 0) > 0) return `${ABILITIES[action.ability].name} is not ready yet.`;
      // A heal splashed among enemies is a kindness, as a healing potion thrown is: it starts nothing.
      return { aim, touched, struck: effectOf(tactic, "mendSplash") ? [] : bandsOf(touched), spec: heroSpec(unit, action.ability), gold: goldPrice(unit, action.ability) };
    },
    cost: (_, __, { spec }) => spec.cost,
    run(actor, action, { aim, touched, struck, spec, gold }) {
      const { ctx, unit } = actor;
      if (spec.cooldown) unit.cooldowns[action.ability] = spec.cooldown;
      touch(actor, touched, struck, () => {
        resolveAbility(ctx, unit, action.ability, aim);
        if (gold <= 0) return;
        ctx.owed = { heroId: unit.id, gold };
        ctx.events.push({ t: "paid", id: unit.id, gold });
      });
    },
    usesPack: false,
  }),

  common: entry("common")({
    // (Any name at all: checkCommon knows which there are.)
    read: (m) => (isText(m.what) ? { what: m.what as ActionOf<"common">["what"], target: isText(m.target) ? m.target : undefined, at: hexIn(m.at) } : null),
    check({ state, unit, budget }, action) {
      const wrong = checkCommon(state, unit, action.what, { target: action.target, at: action.at }, budget);
      if (wrong) return wrong;
      const target = action.what === "shove" || action.what === "help" ? unitById(state, action.target!) : undefined;
      const touched = target ? [target] : [];
      return reachBack(state, unit, touched) ?? { touched, struck: action.what === "shove" && target?.group ? [target.group] : [] };
    },
    cost: ({ state, unit }, { what, at }) => commonCostFor(unit, what, what === "jump" && isBlink(state, unit, at)),
    run(actor, action, { touched, struck }) {
      touch(actor, touched, struck, () => doCommon(actor.ctx, actor.unit, action.what, { target: action.target, at: action.at }, actor.budget));
      if (action.what === "flee") flee(actor.ctx, actor.unit);
    },
    usesPack: false,
  }),

  throw: entry("throw")({
    // (Any name at all, here and to drink: the check knows what there is.)
    read: (m) => (isText(m.item) && isHex(m.at) ? { item: m.item as ActionOf<"throw">["item"], at: hexIn(m.at)! } : null),
    check({ state, unit }, action) {
      const wrong = checkThrow(state, unit, action.item, action.at);
      if (wrong) return wrong;
      const def = THROWABLES[action.item];
      const area = new Set(blast(state.map, action.at, def.radius).map(posKey));
      const touched = state.units.filter((u) => caught(u, area));
      // A healing potion among enemies is a kindness; anything else is a declaration.
      return reachBack(state, unit, touched) ?? { touched, struck: def.heal ? [] : bandsOf(touched) };
    },
    cost: ITEM_AP.throw,
    run: (actor, action, { touched, struck }) => touch(actor, touched, struck, () => throwItem(actor.ctx, actor.unit, action.item, action.at)),
    usesPack: true,
  }),

  drink: entry("drink")({
    read: (m) => (isText(m.item) ? { item: m.item as ActionOf<"drink">["item"] } : null),
    check: ({ unit }, action) => checkDrink(unit, action.item),
    cost: ITEM_AP.drink,
    run: ({ ctx, unit }, action) => drinkItem(ctx, unit, action.item),
    usesPack: true,
  }),

  light: entry("light")({
    read: nothingMore,
    check: ({ unit }) => checkLight(unit),
    cost: ITEM_AP.light,
    run: ({ ctx, unit }) => lightTorch(ctx, unit),
    usesPack: true,
  }),

  pickup: entry("pickup")({
    read: (m) => (isHex(m.at) ? { at: hexIn(m.at)! } : null),
    check: ({ state, unit }, action) => checkPickup(state, unit, action.at),
    cost: ITEM_AP.pickup,
    run: ({ ctx, unit }, action) => pickUpTorch(ctx, unit, action.at),
    usesPack: true,
  }),

  stow: entry("stow")({
    read: nothingMore,
    check: ({ unit }) => checkStow(unit),
    cost: ITEM_AP.stow,
    run: ({ ctx, unit }) => stowTorch(ctx, unit),
    usesPack: true,
  }),

  open: entry("open")({
    read: (m) => (isText(m.poi) ? { poi: m.poi } : null),
    check({ state, unit }, action) {
      const chest = state.map.pois.find((p) => p.id === action.poi && p.kind === "cache");
      return checkOpen(state, unit, chest) ?? { chest: chest! };
    },
    cost: ITEM_AP.open,
    run({ ctx, state, unit }, _, { chest }) {
      openChest(ctx, unit, chest);
      // Out of a fight, whoever opened it is looking into it.
      const spot = state.loot?.find((s) => s.id === chest.id);
      if (!spot || checkLoot(state, unit, spot)) return;
      look(ctx, unit, spot);
      ctx.events.push({ t: "looked", id: unit.id, spot: spot.id });
    },
    usesPack: false,
  }),

  loot: entry("loot")({
    read: (m) => (isText(m.spot) ? { spot: m.spot } : null),
    check({ state, unit }, action) {
      const spot = state.loot?.find((s) => s.id === action.spot);
      return checkLoot(state, unit, spot) ?? { spot: spot! };
    },
    cost: 0,
    run({ ctx, state, unit }, _, { spot }) {
      // A body: the others beside it are gone through with it (lootGroup), all in the one window.
      const group = lootGroup(state, spot);
      for (const s of group) if (!checkLoot(state, unit, s)) look(ctx, unit, s);
      ctx.events.push({ t: "looked", id: unit.id, spot: spot.id });
      // (One found with nothing on it is gone at once, where the dead are cleared away.)
      clearEmptied(ctx, group);
    },
    usesPack: false,
  }),

  take: entry("take")({
    read(m) {
      // Which thing: by its own number (`uid`), or by its place in a share of the taker's own. Neither: all of it,
      // so one that is given and makes no sense is dropped, never read as "all".
      for (const v of [m.index, m.uid]) if (v !== undefined && !isCount(v)) return null;
      return isText(m.spot) ? { spot: m.spot, ...(isCount(m.index) ? { index: m.index } : {}), ...(isCount(m.uid) ? { uid: m.uid } : {}) } : null;
    },
    check({ state, unit }, action) {
      const spot = state.loot?.find((s) => s.id === action.spot);
      return checkLoot(state, unit, spot) ?? { spot: spot! };
    },
    cost: 0,
    run: ({ ctx, unit }, action, { spot }) => take(ctx, unit, spot, { index: action.index, uid: action.uid }),
    usesPack: false,
  }),

  unlock: entry("unlock")({
    read: (m) => (isText(m.poi) ? { poi: m.poi } : null),
    check({ state, unit }, action) {
      const door = state.map.pois.find((p) => p.id === action.poi && p.kind === "gate");
      return checkUnlock(state, unit, door) ?? { door: door! };
    },
    cost: ITEM_AP.unlock,
    run({ ctx, state, unit }, _, { door }) {
      // A key is quiet. Forcing it is heard, whether the door gives or not: the nearest band that has not noticed anyone comes.
      const { forced } = workDoor(ctx, unit, door);
      const heard = forced ? heardBy(state, door.pos) : undefined;
      if (heard) engage(ctx, [heard], { kind: "noise", by: unit.id });
    },
    usesPack: false,
  }),

  forage: entry("forage")({
    read: (m) => (isText(m.poi) ? { poi: m.poi } : null),
    check({ state, unit }, action) {
      const patch = state.map.pois.find((p) => p.id === action.poi && p.kind === "glowcap");
      return checkForage(state, unit, patch) ?? { patch: patch! };
    },
    cost: ITEM_AP.forage,
    run: ({ ctx, unit }, _, { patch }) => forage(ctx, unit, patch),
    usesPack: false,
  }),

  harpoon: entry("harpoon")({
    read(m) {
      const aim = aimIn(m.aim);
      return isText(m.station) && aim ? { station: m.station, aim } : null;
    },
    check: (actor, action) => atStation(actor, (s) => s.id === action.station && s.kind === "harpoon"),
    cost: 0,
    run({ ctx, state, unit }, action, { v, voyage, station }) {
      const shot = looseHarpoon(v, voyage, state.seed, state.options.tier, station, action.aim);
      if ("error" in shot) return shot.error;
      const told = { t: "harpooned" as const, id: unit.id, station: station.id, aim: action.aim };
      if ("hauled" in shot) ctx.events.push({ ...told, n: shot.hauled.n, kind: shot.hauled.kind, haul: shot.haul });
      else if ("held" in shot) ctx.events.push({ ...told, n: shot.held.n, kind: shot.held.kind, needs: shot.needs });
      else if ("burst" in shot) {
        ctx.events.push({ ...told, n: shot.burst[0]?.n, kind: shot.burst[0]?.kind });
        burstOut(ctx, shot.burst);
      } else ctx.events.push(told);
    },
    usesPack: false,
  }),

  steer: entry("steer")({
    read: (m) => (m.dir === 1 || m.dir === -1 ? { dir: m.dir } : null),
    check: (actor) => atStation(actor, (s) => s.kind === "helm"),
    cost: 0,
    run({ ctx, unit }, action, { voyage, station }) {
      const refused = putOver(voyage, station, action.dir);
      if (refused) return refused;
      ctx.events.push({ t: "steered", id: unit.id, dir: action.dir });
    },
    usesPack: false,
  }),

  cannon: entry("cannon")({
    // At something adrift (`adrift`), at a spot (`aim`), or at an enemy in the water (`target`): the first of them given.
    read(m) {
      if (!isText(m.station)) return null;
      const aim = aimIn(m.aim);
      if (isCount(m.adrift)) return { station: m.station, adrift: m.adrift };
      if (aim) return { station: m.station, aim };
      return isText(m.target) ? { station: m.station, target: m.target } : null;
    },
    check(actor, action) {
      const { state } = actor;
      const at = atStation(actor, (s) => s.id === action.station && s.kind === "cannon", true);
      if (typeof at === "string") return at;
      const { v, voyage, station } = at;
      const round = state.encounter ? state.encounter.round : null;
      const aimed = action.aim ? markAt(actor, at, action.aim) : null;
      if (typeof aimed === "string") return aimed;
      const named = unitById(state, action.target ?? "");
      const mark: Mark | null = aimed?.mark ?? (action.adrift !== undefined ? { adrift: action.adrift } : named ? { target: named } : null);
      if (!mark) return "There is nothing there to fire at.";
      if ("nothing" in mark) {
        if (round !== null && voyage.fired?.[station.id] === round) return "That cannon has fired this round: it is being loaded.";
        if (round === null && (voyage.ready[station.id] ?? 0) > voyage.t) return "The cannon is being loaded.";
      } else if ("adrift" in mark) {
        // Out of a fight only: a raiders' raft, sunk before it can reach her.
        if (round !== null) return "Not with boarders on the deck.";
      } else {
        const { target } = mark;
        if (target.side !== "enemy" || target.down) return "There is nothing there to fire at.";
        const off = cannonProblem(v, voyage, station, target.pos, tileAt(state.map, target.pos)?.biome, round);
        if (off) return off;
      }
      return { ...at, mark, aimedAt: aimed?.aimedAt };
    },
    cost: ACTION_AP,
    run({ ctx, state, unit }, _, { v, voyage, station, mark, aimedAt }) {
      const round = state.encounter ? state.encounter.round : null;
      const told = { t: "blasted" as const, id: unit.id, station: station.id, ...(aimedAt ? { aim: aimedAt } : {}) };
      if ("adrift" in mark) {
        const shot = blastAdrift(v, voyage, station, mark.adrift);
        if ("error" in shot) return shot.error;
        const hit = { ...told, n: shot.hit.n, kind: shot.hit.kind, left: shot.left, ...(shot.broke ? { broke: shot.broke.map((p) => p.n) } : {}) };
        if (!shot.sunk) {
          ctx.events.push(hit);
          return;
        }
        // Sunk with all hands: each hero is paid what its band would have been worth beaten on the deck (told after
        // the shot, so the shot comes first).
        const at = ctx.events.length;
        const xp = payBand(ctx, shot.hit.n);
        ctx.events.splice(at, 0, { ...hit, sunk: true, ...(xp > 0 ? { xp } : {}) });
        // Powder: up it goes, with whatever was round it.
        if (shot.burst) burstOut(ctx, shot.burst);
        return;
      }
      if (round !== null) voyage.fired = { ...(voyage.fired ?? {}), [station.id]: round };
      if ("nothing" in mark) {
        // The ball goes into the sea, and the gun has to be loaded again all the same.
        if (round === null) voyage.ready[station.id] = voyage.t + STATIONS.cannon.reload;
        ctx.events.push(told);
        return;
      }
      const { target } = mark;
      ctx.events.push({ t: "cannon", id: unit.id, station: station.id, target: target.id });
      const rolled = rollShown(ctx.rng, cannonDamage(state.options.tier));
      damage(ctx, target, rolled.total, { actor: unit.id, what: "Cannon", dice: rolled });
      // A shot out of a fight starts one with whatever it was fired at.
      if (!state.encounter && target.group && !target.down) engage(ctx, [target.group], { kind: "struck", by: unit.id });
    },
    usesPack: false,
  }),

  patch: entry("patch")({
    read: (m) => (Number.isInteger(m.leak) ? { leak: m.leak as number } : null),
    check: (actor) => atStation(actor, (s) => s.kind === "hatch"),
    cost: 0,
    run({ ctx, unit }, action, { voyage }) {
      const refused = patchLeak(voyage, action.leak);
      if (refused) return refused;
      ctx.events.push({ t: "patched", id: unit.id, leak: action.leak });
    },
    usesPack: false,
  }),

  end_turn: entry("end_turn")({
    read: nothingMore,
    check: ({ budget }) => (budget ? null : "There is no turn to end."),
    cost: 0,
    run: ({ state, unit }) => void state.encounter!.done.push(unit.id),
    usesPack: false,
  }),
};

const isPlayerAction = (type: unknown): type is PlayerActionType => typeof type === "string" && Object.hasOwn(PLAYER_ACTIONS, type);

/**
 * A client's message as an action, or null if it is not one. Who it is from (`by`) comes from the connection, never
 * from the message, and anything misshapen is dropped here so the reducer only sees whole actions. `dev`: the dev
 * toolbox's orders are let through, on a development deployment only.
 */
export function zoneActionFrom(raw: unknown, by: string, dev: boolean): ZoneAction | null {
  const m = messageOf(raw);
  // Asked for out of a fight: the reducer refuses it if one has taken them in since (ZoneAction `calm`).
  const calm = m.calm === true ? { calm: true as const } : {};
  if (m.type === "dev") {
    const op = dev ? devOpFrom(m.dev) : null;
    return op && { type: "dev", by, dev: op, ...calm };
  }
  if (!isPlayerAction(m.type) || !isText(m.unit)) return null;
  const asked = PLAYER_ACTIONS[m.type].read(m);
  // (Its own entry read it, so the parts go together.)
  return asked && ({ type: m.type, by, unit: m.unit, ...asked, ...calm } as PlayerAction);
}

/** Whether this is a hero drawing on what they carry, or adding to it: whose, or undefined. */
export const packUsedBy = (action: ZoneAction): string | undefined => (isPlayerAction(action.type) && PLAYER_ACTIONS[action.type].usesPack ? (action as PlayerAction).unit : undefined);

/** Carry out what a player asked of one of their units. Why not, in words, or null. */
export function playerAct(ctx: Ctx, action: PlayerAction): Refusal {
  const { state } = ctx;
  const unit = mine(state, action.by, action.unit);
  if (typeof unit === "string") return unit;
  const budget = budgetOf(state, unit);
  if (typeof budget === "string") return budget;
  if (budget && action.calm) return "A fight has begun.";
  return carryOut(PLAYER_ACTIONS[action.type] as AnyEntry<PlayerActionType>, { ctx, state, unit, budget }, action);
}

function carryOut<K extends PlayerActionType>(does: AnyEntry<K>, actor: Actor, action: ActionOf<K>): Refusal {
  const found = does.check(actor, action);
  if (typeof found === "string") return found;
  const cost = typeof does.cost === "number" ? does.cost : does.cost(actor, action, found);
  return spend(actor.budget, cost) ?? does.run(actor, action, found) ?? null;
}
