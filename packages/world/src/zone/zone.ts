// The zone reducer. stepZone(state, action) is pure and seeded: it returns
// the next state, what happened (for the client to show) and what the
// server must carry out.
//
// Out of a fight everyone walks freely, at once. A hero who comes within
// sight of an enemy group starts one: the group and every hero near it
// roll initiative, and from then on those in the fight take turns while
// everyone else keeps walking. Walk near the fight and you are in it.
//
// A turn is Action Points (AP): AP_TURN more at its start, on top of any saved
// from the last (AP_MAX at most), spent on anything in any order, movement too.
// And it is one fighter's alone: nobody shares a place in the order (two who
// roll the same initiative roll off for it). Enemy turns are played here,
// at once, so nothing waits on a client. A fight is heard: at the start of
// each round, any band near enough to hear it comes to join it.
//
// Nothing is put in anyone's pack for them. The fallen lie where they
// fell, chests stand open, and a cleared place's spoils are heaped on the
// ground, each to be walked up to and taken from (loot.ts).

import { STARTING_STATS, hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { classAbilitiesOf, poolFor, unlockLevelOf, withClassAbilities } from "../classabilities";
import { ENEMIES, HERO_CLASSES, REELING_AP, WEAPONS, abilitiesFor } from "../content";
import { weaponItem } from "../gear/make";
import { isTwoHanded } from "../gear/weapons";
import { auraReachOf, passiveDefs, withClassPassives } from "../classpassives";
import { tileAt, type Biome } from "../map";
import type { HeroSheet } from "../hero";
import { addStats, maxHpFor } from "../progression";
import { makeRng, seedFromString } from "../rng";
import { enemyTurn } from "./ai";
import { pickBellGoer, placeBell } from "./bell";
import { harms } from "./aim";
import { enemyAct, fieldsCatch } from "./combat";
import { checkStrike } from "./strikes";
import { tallyStep } from "./metrics";
import { ruleOf } from "./conditions";
import { LOSES_TURN } from "./conditions";
import { getUp, strideAfter, windFrees, turnLost, UNTIMED_KEEPS, bonusMods, syncAuras, syncDrainedHp, leaveFight, regenOf, removeCondition, untilOver, usesLeft } from "./unitstate";
import { heal, regenerate, regrow, tickStacks, type Ctx } from "./engine";
import { react } from "./traitreactions";
import { ALERT_RANGE, freeHexNear, generateZone, zoneOptions } from "./gen";
import { SEA_THINGS } from "../voyage/seathings";
import { SEA_TROUBLE } from "../voyage/trouble";
import { founder, layAdrift, deckPlan, newVoyage, openBerth, springLeak, troubleSeed } from "../voyage/voyage";
import { generateDelve } from "./delve";
import { noteClearing, noteWin } from "./clearing";
import { leaveBody, lootFor, payBounty } from "./loot";
import { PARTY_SIZES, siteOpen, spaced } from "./sites";
import { big, blockerAt, covers, gap, inFight, isDead, traitOf, roomAt, sameHex, solid, span, unitAt, unitById, zoneReach } from "./geometry";
import { AP_MAX, AP_TURN, SUMMON_AP_TURN, AURAS, STARTING_ITEMS, THROWABLE_KINDS, cleanItems } from "./kit";
import { ENEMY_MOVE_AP, unitStrike, enemyXpShare, MIN_ENEMY_TIER, unitTier } from "./enemystats";
import { ENEMY_ABILITIES } from "./enemyabilities";
import { HERO_ROLLS, rangeFor, rollRange, type RollRange } from "./rules";
import { hiddenEnemies, sentToClient } from "./light";
import { clearFightWeather, driftAtTurn, quakeAtTurn, tickWeather, weatherAtTurn } from "./weather";
import { isForm } from "./forms";
import { checkStow, clearSurfaces, placeSurface, stowTorch, standInSurface, tickLights, tickSurfaces, tierGround } from "./surfaces";
import { exploreRound, passTime } from "./clock";
import { dropKeys, withDoorsOpen } from "./doors";
import { dismiss, enemyMaxHp, enemyUnit } from "./summon";
import { drowningAtStart, holdBreath } from "./drowning";
import { shantyOf, songHeal, songMove, songRegen } from "./song";
import { courseMarks } from "./stars";
import { quietly } from "./shown";
import type { Condition, DevOp, Encounter, LootSpot, Throwable, Unit, ZoneAction, ZoneEffect, ZoneEvent, ZoneHero, ZoneOptions, ZoneState, ZoneStep, ZoneView } from "./types";
import { mine, sandboxing, topUp, strideOf, spentOut, spending, endTurn } from "./turns";
import { standing, drawnIn, pullIn, shedOutside, engage, noticedBy } from "./fighting";
import { sail, comeThrough, sunk, board } from "./sea";
import { playerAct } from "./actions";
import { keepStroll } from "./strolls";

/** Rounds a surface painted from the dev toolbox lasts. */
const PAINT_ROUNDS = 6;

// ---------- making a zone ----------

/**
 * The most heroes on a map at once, and the most its groups are ever sized for. A hero whose player has gone (`away`)
 * keeps their place but does not count against it: one who comes back finds it as full as it is then.
 */
export const MAX_PARTY = PARTY_SIZES.length;

/** Said when a hero would make the map's heroes more than it takes. */
export const MAP_FULL = `This map is full: ${MAX_PARTY} heroes are on it already.`;

/** What is in `want` and not in `had`, one for one, in `want`'s order. */
function beyond(want: readonly string[], had: readonly string[]): string[] {
  const left = [...had];
  return want.filter((kind) => {
    const i = left.indexOf(kind);
    if (i < 0) return true;
    left.splice(i, 1);
    return false;
  });
}

/**
 * More heroes on the map than its groups were sized for (a crewmate, or their party, has walked on): every group not
 * yet beaten and not in a fight now is made what it would have been on a map made for that many, by adding whoever
 * that band has and this one was not made with, stood round its post. The new enemies' ids, in order.
 */
export function growGroups(state: ZoneState): string[] {
  const from = state.sizedFor ?? state.options.party;
  const to = Math.min(MAX_PARTY, state.units.filter((u) => u.side === "hero" && !u.summon).length);
  if (to <= from) return [];
  state.sizedFor = to;
  const added: string[] = [];
  for (const [id, group] of Object.entries(state.groups)) {
    if (!group.bands) continue;
    const members = state.units.filter((u) => u.side === "enemy" && u.group === id);
    const standing = members.find((u) => !u.down);
    if (!standing || members.some((u) => inFight(state, u.id))) continue;
    const post = standing.home ?? standing.pos;
    for (const kind of beyond(group.bands[to - 1] ?? [], group.bands[from - 1] ?? [])) {
      if (!ENEMIES[kind]) continue;
      // Round its post, spread out from the rest of its band (sites.ts spaced) where there is room, else the nearest free hex.
      const held = (p: HexPos) => !!unitAt(state, p) || blockerAt(state, p);
      const band = state.units.filter((u) => u.side === "enemy" && u.group === id && !u.down).map((u) => u.pos);
      const tile = (p: HexPos) => tileAt(state.map, p);
      const pos = freeHexNear(state.map, post, (p) => held(p) || !spaced(p, band) || hexDistance(p, post) > 3, tile) ?? freeHexNear(state.map, post, held, tile);
      if (!pos) break;
      const enemy = enemyUnit(state, kind, pos, id);
      state.units.push(enemy);
      added.push(enemy.id);
    }
  }
  makeRoom(state);
  return added;
}

/**
 * The nearest place to `near` where `unit` can stand (all of it, for a big one: geometry.ts span), on ground, clear of
 * everyone else and of anything that stands in the way. Null if there is none near.
 */
function placeFor(state: ZoneState, unit: Unit, near: HexPos): HexPos | null {
  const clear = (p: HexPos) => !solid(tileAt(state.map, p)) && !blockerAt(state, p) && !state.units.some((u) => u.id !== unit.id && !isDead(u) && covers(u, p));
  return freeHexNear(state.map, near, (p) => !span(unit, p).every(clear), (p) => tileAt(state.map, p));
}

/**
 * Every big enemy (geometry.ts span) has room for all of itself where it stands: one made where its post leaves no
 * room for the rest of it (the map was laid out with posts of one hex), or saved from before it was big, is moved to
 * the nearest place that has, and keeps that as its post. Out of a fight only. Returns the same state, changed in place.
 */
export function makeRoom(state: ZoneState): ZoneState {
  for (const u of state.units) {
    if (!big(u) || u.down || inFight(state, u.id)) continue;
    const there = placeFor(state, u, u.pos);
    if (!there || sameHex(there, u.pos)) continue;
    u.pos = there;
    u.home = there;
  }
  return state;
}

/**
 * A cave is left by its mouth, and only there (ZoneView). One made without a mouth (open cave floor from before
 * delves, or a dev map) is given one where heroes arrive: its start. Run on every cave made, and on every saved
 * one as it is loaded, so none is ever left with no way out. Returns the same state, changed in place.
 */
export function ensureMouth(state: ZoneState): ZoneState {
  if (state.options.biome !== "caves" || state.map.pois.some((p) => p.kind === "landing")) return state;
  state.map.pois.push({ id: "landing", kind: "landing", pos: { q: state.start.q, r: state.start.r }, hidden: false, cleared: false, usedBy: [], enemies: [] });
  return state;
}

/**
 * A saved enemy is given its kind's abilities as they are now when what it was saved with no longer works: none at all
 * (from before enemies carried their own), or any ability since retired (a kit reworked since, which would otherwise
 * leave it nothing to use, so it stood idle on its turns). One whose abilities all still exist keeps them. Run on
 * every saved zone as it is loaded (loadZone). Returns the same state, changed in place.
 */
export function ensureEnemyAbilities(state: ZoneState): ZoneState {
  for (const u of state.units) {
    const kit = u.side === "enemy" ? ENEMIES[u.kind]?.abilities : undefined;
    if (kit && ((u.abilities?.length ?? 0) === 0 || u.abilities.some((id) => !ENEMY_ABILITIES[id]))) u.abilities = [...kit];
  }
  return state;
}

/** Conditions saved under a name they no longer go by, and the one they go by now. */
const RENAMED: Record<string, Condition> = { glitched: "fumbling", contraband: "smuggled_fire", contraband_firebomb: "smuggled_fire" };

/**
 * A zone saved with conditions under an old name (RENAMED) has them under the new one; and one saved from before
 * conditions were things of fights alone has none left on anyone out of a fight but what outlasts fights (shedOutside).
 */
function renameConditions(state: ZoneState): ZoneState {
  for (const u of state.units) for (const c of u.conditions) c.kind = RENAMED[c.kind] ?? c.kind;
  shedOutside(state, state.units);
  return state;
}

/** Ground a zone no longer has, and what it is now: a zone's woods were forest, and are thick undergrowth (map.ts Biome). */
const RETIRED_GROUND: Partial<Record<Biome, Biome>> = { forest: "undergrowth" };

/** A zone saved with ground it no longer has (RETIRED_GROUND) has what that ground is now. Returns the same state, changed in place. */
export function renameGround(state: ZoneState): ZoneState {
  for (const t of state.map.tiles) t.biome = RETIRED_GROUND[t.biome] ?? t.biome;
  return state;
}

/** What a prop was called on maps saved before it was renamed, and what it is called now. */
const PROP_RENAMES: Record<string, string> = { waygate: "landing" };

/** A map saved before a prop was renamed (PROP_RENAMES) carries it under its new name. Returns the same state, changed in place. */
export function renameProps(state: ZoneState): ZoneState {
  for (const t of state.map.tiles) if (t.prop && PROP_RENAMES[t.prop]) t.prop = PROP_RENAMES[t.prop];
  return state;
}

/**
 * A zone saved before enemies went by tier: its options' `level` is its `tier` and its `tier` its `rings` (gen.ts
 * zoneOptions), each enemy's level is its tier, and each body's level the tier of who lay there. Returns the same
 * state, changed in place.
 */
export function tierEnemies(state: ZoneState): ZoneState {
  if ("level" in state.options) state.options = zoneOptions(state.options);
  for (const u of state.units) {
    if (u.side !== "enemy" || u.tier !== undefined) continue;
    u.tier = u.level;
    u.level = 0;
  }
  for (const spot of state.loot ?? []) {
    const old = spot as LootSpot & { level?: number };
    if (old.level === undefined) continue;
    spot.tier ??= old.level;
    delete old.level;
  }
  return state;
}

/**
 * A hero saved with a torch swung in the main hand, which is no longer done: it is in the off hand, and what was put
 * away for it is taken up again. Returns the same state, changed in place.
 */
export function offhandTorches(state: ZoneState): ZoneState {
  for (const u of [...state.units, ...(state.parked ?? [])] as (Unit & { torchHand?: "main"; stowed?: string[] })[]) {
    if (u.stowed) u.abilities = u.stowed;
    delete u.torchHand;
    delete u.stowed;
  }
  return state;
}

/** What was saved as dice (`n` dice of `d` sides and `plus`) as the range it averages (rules.ts rangeFor); a range as it is. */
const rangeOfDice = (saved: RollRange): RollRange => {
  const old = saved as unknown as { n: number; d: number; plus: number };
  return "d" in saved ? rangeFor((old.n * (old.d + 1)) / 2 + old.plus) : saved;
};

/** A zone saved when damage and healing were dice: its weather rolls ranges now. Returns the same state, changed in place. */
export function rangeWeather(state: ZoneState): ZoneState {
  for (const w of state.weather ?? []) {
    if (w.heal) w.heal = rangeOfDice(w.heal);
    if (w.damage) w.damage = rangeOfDice(w.damage);
    if (w.shock) w.shock.dice = rangeOfDice(w.shock.dice);
  }
  return state;
}

/**
 * A unit saved with natural armor (a creature a hero called, before each had a Defence of its own): its Defence as that
 * armor made it then, 12 and half the armor (6 at most). Everyone else's armor was 0, and is dropped. Returns the same
 * state, changed in place.
 */
export function armorToDefence(state: ZoneState): ZoneState {
  for (const u of [...state.units, ...(state.parked ?? [])] as (Unit & { armor?: number })[]) {
    if (u.armor) u.defence ??= HERO_ROLLS.defence + Math.min(6, Math.floor(u.armor / 2));
    delete u.armor;
  }
  return state;
}

/** A saved zone, brought up to date as it is loaded: weather that rolls ranges (rangeWeather), enemies by tier (tierEnemies), ground, conditions and props under their new names (renameGround, renameConditions, renameProps), a way out of a cave (ensureMouth), enemies' abilities (ensureEnemyAbilities), torches in the off hand (offhandTorches), a summon's armor as its Defence (armorToDefence), and room for the big ones (makeRoom). */
export const loadZone = (state: ZoneState): ZoneState => makeRoom(armorToDefence(offhandTorches(ensureEnemyAbilities(ensureMouth(renameProps(renameConditions(renameGround(tierEnemies(rangeWeather(state))))))))));

export function createZone(code: string, seed: string, options: ZoneOptions): ZoneState {
  const plan = options.voyage ? { ...deckPlan(options.voyage), groups: [] } : options.delve ? generateDelve(seed, options) : generateZone(seed, options);
  const state: ZoneState = { v: 1, code, seed, rng: seedFromString(`zone-run|${seed}`), options, map: plan.map, start: plan.start, units: [], groups: {}, surfaces: tierGround(plan.surfaces ?? {}, options.tier), encounter: null, seq: 0 };
  if (plan.keys && plan.keys.length > 0) state.keyHolders = [...plan.keys];
  if (plan.scene) state.scene = { ...plan.scene };
  for (const group of plan.groups) {
    const id = group.id ?? `g${++state.seq}`;
    state.groups[id] = { alerted: false, ...(group.bands ? { bands: group.bands.map((b) => [...b]) } : {}) };
    group.kinds.forEach((kind, i) => state.units.push(enemyUnit(state, kind, group.posts[i], id)));
  }
  // A ship's deck has no mouth to it, no room to be made and no bell: it is the sea's map, and keeps its own state.
  if (options.voyage) {
    state.voyage = newVoyage(options.voyage, seed, options.tier);
    return state;
  }
  ensureMouth(state);
  makeRoom(state);
  if (!options.delve && open(state)) placeBell(state);
  return state;
}

/**
 * What a client is sent. `hidden` is who the dark hides (light.ts hiddenEnemies): it is the same whoever is being
 * told, and in a cave it takes going over every tile, so a caller with one state to send to several works it out
 * once and hands it in each time.
 */
export function zoneView(state: ZoneState, you: string, hidden: readonly string[] = hiddenEnemies(state), party: readonly string[] = []): ZoneView {
  const { rng: _rng, seed: _seed, loot: _loot, strolls: _strolls, tally: _tally, parked: _parked, clearing: _clearing, ...all } = state;
  // What a hero brought (their gear piece by piece) is for the combat metrics only.
  const rest = { ...all, units: all.units.map(({ sheet: _sheet, ...u }) => u) };
  // Of what there is to loot: what is everyone's (a body, a chest) as it stands, and of the spoils only the shares of
  // the one being told and of the party they play.
  const loot = lootFor(state, [you, ...party]);
  const mine = { ...(loot ? { loot } : {}), ...(party.length > 0 ? { party: [...party] } : {}) };
  if (hidden.length === 0) return { ...rest, ...mine, you };
  // What the dark hides is not sent at all, unless it is in a fight: then it keeps its place in the order, marked.
  const fighting = hidden.filter((id) => inFight(state, id));
  return { ...rest, ...mine, units: rest.units.filter(sentToClient(state, new Set(hidden))), you, ...(fighting.length > 0 ? { dark: fighting } : {}) };
}

/** Whether a fight's turns go untimed: the dev switch for it, or the combat sandbox. */
export const zoneUntimed = (state: Pick<ZoneState, "timerOff" | "sandbox">): boolean => !!state.timerOff || !!state.sandbox;

/** Whose turn the server is waiting on, as a key that changes when the wait does. Null out of a fight. */
export function zoneAwaiting(state: ZoneState): string | null {
  return state.encounter && state.encounter.acting.length > 0 ? `t:${state.encounter.turnNo}` : null;
}

/** Everything a hero can use in a fight: what their weapon gives, then the class abilities they chose. */
function heroAbilities(hero: ZoneHero): string[] {
  return withClassAbilities(abilitiesFor(hero.weapon), hero.classAbilities);
}

function heroUnit(hero: ZoneHero, pos: HexPos, controller?: string): Unit {
  return {
    id: hero.id,
    side: "hero",
    name: hero.name,
    kind: hero.classId,
    level: hero.level,
    pos,
    hp: hero.maxHp,
    maxHp: hero.maxHp,
    stats: hero.stats,
    abilities: heroAbilities(hero),
    outfit: hero.outfit,
    ...(hero.lantern ? { lantern: true } : {}),
    ...(isTwoHanded(hero.weapon) ? { bothHands: true } : {}),
    ...(hero.traits ? { traits: hero.traits } : {}),
    ...(hero.extras ? { extras: hero.extras } : {}),
    ...(hero.passives ? { passives: hero.passives } : {}),
    ...(hero.sheet ? { sheet: hero.sheet } : {}),
    conditions: hero.luck && hero.luck > 0 ? [{ kind: "lucky", rounds: UNTIMED_KEEPS, amount: hero.luck }] : [],
    down: false,
    cooldowns: {},
    items: { ...(hero.items ?? STARTING_ITEMS) },
    controller,
    ...(hero.party ? { party: hero.party } : {}),
  };
}

/** A hero's sheet, as a zone needs it: stats with gear, how much they can take, and (`items`) what their pack holds to drink or throw. */
export function zoneHero(heroSheet: HeroSheet, items?: Partial<Record<Throwable, number>>, luck = 0): ZoneHero {
  // Their class passives held beside their gear's, so the fight reads them alike, opened at their unlock level.
  const opened = unlockLevelOf(heroSheet.level, heroSheet.unlockAll);
  const sheet = { ...withClassPassives({ ...heroSheet, level: opened }), level: heroSheet.level };
  const stats = addStats(sheet.base, sheet.bonus);
  return {
    id: sheet.id, name: sheet.name, classId: sheet.classId, level: sheet.level, stats, weapon: sheet.weapon, outfit: sheet.outfit,
    ...(sheet.lantern ? { lantern: true } : {}),
    ...(sheet.traits ? { traits: sheet.traits } : {}),
    ...(sheet.extras ? { extras: sheet.extras } : {}),
    ...(sheet.passives ? { passives: sheet.passives } : {}),
    ...(sheet.worn ? { sheet: { base: { ...sheet.base }, worn: sheet.worn, ...(sheet.fed ? { fed: sheet.fed } : {}) } } : {}),
    maxHp: maxHpFor(stats, sheet.level, sheet.extras),
    classAbilities: classAbilitiesOf(sheet.classId, opened, sheet.abilityLoadout),
    ...(items ? { items: cleanItems(items) } : {}),
    ...(luck > 0 ? { luck: Math.floor(luck) } : {}),
  };
}

/** A stand-in crewmate of a class, as it starts out: for trying fights with a party when alone. */
export function standInHero(classId: string, id: string, level: number): ZoneHero | null {
  const cls = HERO_CLASSES.find((c) => c.id === classId);
  const stats = STARTING_STATS[classId];
  if (!cls || !stats) return null;
  return { id, name: cls.name.split(" ").slice(-1)[0], classId, level, stats, weapon: cls.weapons[0], maxHp: maxHpFor(stats, level) };
}

// ---------- fights ----------


/** How far a band will come to a fight it was roused to, in movement: further than any map is across, short of for ever. */
const ROUSE_REACH = 400;

/** Whether a fight here is everyone's business: an open-air place (zone/sites.ts), where a shout carries to all of it. */
const open = (state: ZoneState) => !!state.scene && siteOpen(state.scene.site);

/**
 * The alarm bell (bell.ts), rung by an enemy, rouses the whole place: every band that has noticed nobody is in it from now on, and comes.
 * A band with a boss in it comes too. Only a band with no way to the fight on foot stays where it is (on ground nothing
 * joins to it). A shut door is a way: they open it (doors.ts). "A way" is a matter of the ground alone:
 * whoever is standing in a doorway or on a bridge just now does not make it no way. Under a roof, or under ground, nothing is
 * roused: walls keep the noise in, and only those near enough to hear come. Called when the bell is rung, and by nothing else:
 * a fight no longer rouses the place of itself.
 */
function rouse(ctx: Ctx, ringer: Unit): void {
  const { state } = ctx;
  const enc = state.encounter;
  if (!enc || !open(state)) return;
  const fighters = state.units.filter((u) => enc.order.includes(u.id) && !u.down);
  const hero = fighters.find((u) => u.side === "hero");
  if (!hero) return;
  const bands = new Map<string, Unit[]>();
  for (const e of standing(state, "enemy")) {
    if (!e.group || state.groups[e.group]?.alerted) continue;
    bands.set(e.group, [...(bands.get(e.group) ?? []), e]);
  }
  // Where getting to counts as getting to the fight: the hex of anyone in it, or one beside.
  const near = new Set(fighters.flatMap((f) => [f.pos, ...hexNeighbors(f.pos, state.map.grid)]).map(posKey));
  const coming: string[] = [];
  for (const [group, members] of bands) {
    // One of them that can get to anyone in the fight is enough: the rest follow. Over the ground as it lies, with nobody standing on it.
    const ground = { ...withDoorsOpen(state), units: [] };
    const way = members.some((m) => {
      // Whether any such hex is reached is all that is asked, so the flood stops at the first (zoneReach `enough`).
      const reach = zoneReach(ground, m, ROUSE_REACH, undefined, undefined, (r) => near.has(posKey(r.pos)));
      return fighters.some((f) => reach.has(posKey(f.pos)) || hexNeighbors(f.pos, state.map.grid).some((n) => reach.has(posKey(n))));
    });
    if (way) coming.push(group);
  }
  if (coming.length === 0) return;
  ctx.events.push({ t: "roused", groups: coming, units: coming.flatMap((g) => bands.get(g)!.map((u) => u.id)) });
  engage(ctx, coming, { kind: "bell", by: ringer.id });
}

/**
 * A fight is heard. Any band that has noticed nobody, with one of its own within ALERT_RANGE of someone still
 * standing in the fight (either side), turns on the party: it is in the fight from now on. Hearing reaches as far
 * as sight does (noticedBy), by the one value, but needs no line to the fight: walls do not stop it. Called as
 * each new round begins.
 */
function reinforce(ctx: Ctx, only?: readonly string[]): void {
  const { state } = ctx;
  const enc = state.encounter;
  if (!enc) return;
  const fighters = state.units.filter((u) => enc.order.includes(u.id) && !u.down);
  const hero = fighters.find((u) => u.side === "hero");
  if (!hero) return;
  // Each band heard, and the one in the fight nearest any of it (whom it heard).
  const heard = new Map<string, { near: string; gap: number }>();
  for (const e of standing(state, "enemy")) {
    if (!e.group || state.groups[e.group]?.alerted || (only && !only.includes(e.group))) continue;
    for (const f of fighters) {
      const d = gap(f, e);
      if (d <= ALERT_RANGE && d < (heard.get(e.group)?.gap ?? Infinity)) heard.set(e.group, { near: f.id, gap: d });
    }
  }
  if (heard.size > 0) engage(ctx, [...heard.keys()], (g) => ({ kind: "heard", near: heard.get(g)!.near }));
}

/** After each step: has this unit walked into a fight, or brought one to somebody? True stops it where it is. */
function onStep(ctx: Ctx, unit: Unit, flush: () => void): boolean {
  // An aura's lift (Might Aura's Mighty) follows whoever walks into or out of its reach, hex by hex.
  quietly(ctx, () => syncAuras(ctx.state));
  // Into a field of the other side's: a Slowing Field makes the rest of the way slower; a Blizzard Aura bites.
  fieldsCatch(ctx, unit);
  if (unit.down) return true;
  if (unit.side !== "hero") {
    // An enemy closing in draws nearby heroes into the fight; it carries on.
    pullIn(ctx);
    return false;
  }
  const noticed = noticedBy(ctx.state, unit);
  if (noticed.length > 0) {
    flush();
    engage(ctx, noticed, { kind: "seen", by: unit.id });
    return true;
  }
  const enc = ctx.state.encounter;
  if (enc && !inFight(ctx.state, unit.id) && drawnIn(ctx.state, enc, unit)) {
    flush();
    pullIn(ctx);
    return true;
  }
  return false;
}

/** Start a unit's turn: its conditions and the ground act on it, and it gets its budget. False if it has no turn to take. */
function beginTurn(ctx: Ctx, enc: Encounter, unit: Unit): boolean {
  ctx.events.push({ t: "began", id: unit.id, turnNo: enc.turnNo });
  // A new turn of its own: the fields it is in may catch it again.
  delete unit.caughtBy;
  quietly(ctx, () => {
    // What it left on others until its next turn (a Coral Ward) is over.
    untilOver(ctx.state, unit);
    removeCondition(unit, "guarded");
    removeCondition(unit, "taunting");
  });
  // In a Revitalizing Shanty, it regenerates (not a heal), with what those who joined it since the Bard's last turn add.
  const revitalizing = songRegen(ctx.state, unit);
  if (revitalizing && unit.hp < unit.maxHp) regenerate(ctx, unit, rollRange(ctx.rng, rangeFor(songHeal(revitalizing.song))), { by: revitalizing.bard.id, what: "revitalizing_shanty" });
  tickStacks(ctx, unit);
  if (unit.down) return false;
  // The ground it cracked on its last turn heaves (an Earthquake), whether or not it is fit to do anything else.
  quakeAtTurn(ctx, unit);
  // Its weather that drifts (a Hurricane) moves on.
  driftAtTurn(ctx, unit);
  // A Healing Aura mends the bearer and everyone of theirs standing beside them.
  const mending = unit.conditions.find((c) => c.kind === "healing_aura");
  if (mending) {
    // Its heal, as the healer grew it as they raised it (its `aura` effect's `heal`), carried on the aura.
    const dice = rangeFor(mending.amount ?? AURAS.heal);
    for (const u of ctx.state.units) {
      if (u.side === unit.side && !u.down && u.hp < u.maxHp && hexDistance(u.pos, unit.pos) <= AURAS.range + auraReachOf(unit)) heal(ctx, u, rollRange(ctx.rng, dice), { actor: unit.id, what: "healing_aura" });
    }
  }
  // Aqueous Regeneration comes again.
  regrow(ctx, unit);
  // What gear and passives do as a turn starts (TraitTrigger `turn_started`: Natural Regeneration).
  react(ctx, unit, "turn_started");
  // A troll's wounds close at the start of each of its turns, unless it is on fire.
  const grows = regenOf(ctx.state, unit);
  if (grows) heal(ctx, unit, grows.amount, { actor: unit.id, what: grows.name });
  standInSurface(ctx, unit);
  // Drowning takes its toll (the Curse of Drowning first, for a turn started in water).
  drowningAtStart(ctx, unit);
  if (unit.down) return false;
  const lost = turnLost(unit);
  if (lost) {
    for (const c of LOSES_TURN) removeCondition(unit, c);
    ctx.events.push({ t: "skip", id: unit.id, kind: lost });
    return false;
  }
  // Its turn starting in fields of the other side's: Slowed for it, or bitten.
  fieldsCatch(ctx, unit, true);
  // What 1 AP of movement buys it.
  const base = strideOf(ctx.state, unit);
  // A Wind-god's Shanty: further, and no Slowing.
  const sung = base > 0 ? songMove(ctx.state, unit) : 0;
  // A Tailwind given since its last turn: the wind at its back.
  // Courier's Shoes: further for every AP walked.
  // What they hold (PassiveDef `stride`: Keep the Beat).
  const held = passiveDefs(unit.passives).reduce((n, d) => n + (d.stride ?? 0), 0);
  // What a condition of theirs adds (kit.ts CONDITION_BONUS `stride`: a Swift Omen).
  const omens = bonusMods(unit, "stride").reduce((n, m) => n + m.n, 0);
  let stride = base > 0 ? base + sung + traitOf(unit, "swift") + held + omens + (unit.conditions.find((c) => c.kind === "tailwind")?.amount ?? 0) : 0;
  quietly(ctx, () => windFrees(ctx.state, unit));
  stride = strideAfter(unit, stride);
  // Fresh AP on top of what was saved from its last turn.
  // Vigor (Go for it!, Imbue Vigor): more on top, within the same most. It runs out as the turns of its parts do (countDown).
  const vigor = unit.conditions.find((c) => c.kind === "vigor")?.amount ?? 0;
  const fresh = (enc.banked?.[unit.id] ?? 0) + (unit.summon && unit.side === "hero" ? SUMMON_AP_TURN : AP_TURN);
  let ap = Math.min(AP_MAX, fresh + vigor);
  if (ap > Math.min(AP_MAX, fresh)) ctx.events.push({ t: "vigor", id: unit.id, ap: ap - Math.min(AP_MAX, fresh) });
  if (enc.banked) delete enc.banked[unit.id];
  // Getting up off the ground takes an AP.
  const flat = unit.conditions.find((c) => ruleOf(c.kind).flattens);
  if (flat) {
    removeCondition(unit, flat.kind);
    ap -= ruleOf(flat.kind).flattens!.getUp;
    // Said, so the getting up is seen before anything else it does this turn.
    ctx.events.push({ t: "stood", id: unit.id });
  }
  // Still reeling from a heavy blow: this turn comes with less to spend, and so does each after it while it lasts (it
  // runs down with the turns, as any condition does).
  const reel = unit.conditions.find((c) => c.kind === "reeling");
  if (reel) {
    const lost = Math.min(reel.amount ?? REELING_AP, Math.max(0, ap));
    ap -= lost;
    // Said, so the turn is seen to start short before anything else it does.
    ctx.events.push({ t: "reeled", id: unit.id, ap: lost });
  }
  ap = Math.max(0, ap);
  // Windrunner Leggings: a few steps free at the start of every turn (none for one knocked flat).
  enc.budgets[unit.id] = { ap, move: stride > 0 ? traitOf(unit, "freedom_of_movement") : 0, stride, disengaged: false, ...(sung > 0 ? { song: sung } : {}) };
  // An enemy puts only so much of a turn into getting about.
  if (unit.side === "enemy") enc.budgets[unit.id].walk = ENEMY_MOVE_AP;
  // A course charted by one of its side: further, on the steps that bring it nearer the mark.
  if (courseMarks(ctx.state, unit).length > 0) enc.budgets[unit.id].course = 0;
  // Weather it stands in acts now its turn is underway, with a budget for the winds to change.
  weatherAtTurn(ctx, unit);
  // Drowning: hold its breath, or lose some of its AP.
  holdBreath(ctx, unit, enc.budgets[unit.id]);
  return !unit.down;
}

/**
 * If the fight is decided, end it. Every hero who was in it is back to full HP, whichever way it went. Won: the
 * fallen heroes get up and the enemy dead are cleared away. Lost: the heroes wake at the start, and the enemy are
 * back at their posts, healed.
 * Fled (every hero still standing got away, and none is left in it): nobody wins. The enemy go back to
 * their posts and bind their wounds, but those of them that fell stay fallen: fleeing gets a party out,
 * and what it killed stays killed, but it is no way to wear a band down. It never costs more than losing:
 * nobody is moved or hurt, and nothing is paid.
 */
function settle(ctx: Ctx): boolean {
  const { state } = ctx;
  const enc = state.encounter;
  if (!enc) return false;
  const fighters = state.units.filter((u) => enc.order.includes(u.id));
  // A creature called into the fight is no hero: it neither holds a lost fight off nor keeps a fled one going.
  const heroes = fighters.filter((u) => u.side === "hero" && !u.summon);
  const foes = fighters.filter((u) => u.side === "enemy");
  const won = foes.every((u) => u.down);
  const lost = !won && heroes.length > 0 && heroes.every((u) => u.down);
  const fled = !won && heroes.length === 0;
  if (!won && !lost && !fled) return false;
  ctx.events.push({ t: "fight_end", outcome: won ? "victory" : lost ? "defeat" : "fled" });
  // What was called into it goes with it.
  for (const u of state.units.filter((x) => x.summon)) dismiss(ctx, u);
  // And every weather made in it (walls, mines, rain, smoke), whatever rounds it had left.
  state.encounter = null;
  // Then everyone is put right, which nothing but the XP says: told all together, after the end of it.
  quietly(ctx, () => aftermath(ctx, enc, { fighters, heroes, foes, won, fled }));
  if (won && !state.units.some((u) => u.side === "enemy")) {
    ctx.events.push({ t: "cleared" });
    payBounty(ctx, heroes.find((h) => !h.controller && !h.down) ?? heroes[0]);
  }
  return true;
}

/** What the end of a fight does to who was in it and what was made in it: see `settle`. */
function aftermath(ctx: Ctx, enc: Encounter, { fighters, heroes, foes, won, fled }: { fighters: Unit[]; heroes: Unit[]; foes: Unit[]; won: boolean; fled: boolean }): void {
  const { state } = ctx;
  clearFightWeather(ctx);
  // Nothing it left on anyone outlasts it (bar luck): it goes from everyone who was in it, those who fled it too.
  for (const u of state.units) if (fighters.includes(u) || enc.fled?.includes(u.id)) leaveFight(u);
  // However it ended, every hero on the map is whole again: the fallen get up, and nobody carries a wound out. Those who got
  // away or never came to it too: its rounds ran down on them as well (advance), and what it left on them is over with it.
  for (const h of state.units.filter((u) => u.side === "hero" && !u.summon)) {
    if (!heroes.includes(h)) leaveFight(h);
    if (h.down) {
      getUp(h);
      ctx.events.push({ t: "up", id: h.id });
    }
    h.hp = h.maxHp;
    h.cooldowns = {};
  }
  if (won) {
    // Every hero who fought takes the whole XP. A stand-in takes nothing. What the fallen had on them stays on
    // them: they lie where they fell, to be searched (loot.ts).
    // On a map the atlas made, the fallen are worth more the higher their tier, as they took more killing.
    const worth = (f: Unit) => (ENEMIES[f.kind]?.xp ?? 0) * (state.options.rings ? enemyXpShare(unitTier(f)) : 1);
    // What an enemy called into the fight (a Broodmother's brood) is worth nothing of its own.
    const xp = Math.round(foes.filter((f) => !f.summon).reduce((sum, f) => sum + worth(f), 0));
    noteWin(state, heroes.map((h) => h.id));
    for (const h of heroes) {
      if (h.controller) continue;
      ctx.effects.push({ type: "grant", heroId: h.id, xp, resources: {} });
      ctx.events.push({ t: "spoils", id: h.id, xp, resources: {} });
    }
  } else if (fled) {
    // Nobody left to fight: back to their posts, whole again, ready to turn on whoever they see next. The dead stay dead.
    const groups = new Set(foes.map((f) => f.group));
    for (const g of groups) if (g && state.groups[g]) state.groups[g].alerted = false;
    const back = state.units.filter((u) => u.side === "enemy" && !u.down && groups.has(u.group));
    const was = new Map(back.map((f) => [f.id, f.pos]));
    // Off the board for a moment, so each finds its own post, or the nearest free hex if a hero stands on it.
    for (const f of back) {
      f.hp = f.maxHp;
      leaveFight(f);
      f.pos = { q: -99, r: -99 };
    }
    for (const f of back) {
      const post = f.home ?? was.get(f.id)!;
      f.pos = placeFor(state, f, post) ?? was.get(f.id)!;
    }
  } else {
    const groups = new Set(foes.map((f) => f.group));
    for (const g of groups) if (g && state.groups[g]) state.groups[g].alerted = false;
    // (Not one lost to a pit: it is gone for good, win or lose.)
    const band = state.units.filter((u) => u.side === "enemy" && groups.has(u.group) && !u.lost);
    const was = new Map(band.map((f) => [f.id, f.pos]));
    // Off the board for a moment: the enemy, so each finds its own post, or the nearest free hex if someone
    // not in the fight stands on it (a body takes up no room, so its post may have been walked onto); and
    // the heroes, so each finds its own free hex by the start.
    for (const f of band) {
      f.down = false;
      f.hp = f.maxHp;
      leaveFight(f);
      f.pos = { q: -99, r: -99 };
    }
    for (const h of heroes) h.pos = { q: -99, r: -99 };
    for (const f of band) {
      const post = f.home ?? was.get(f.id)!;
      f.pos = placeFor(state, f, post) ?? post;
    }
    for (const h of heroes) h.pos = freeHexNear(state.map, state.start, (p) => !!unitAt(state, p) || blockerAt(state, p), (p) => tileAt(state.map, p)) ?? state.start;
  }
  // Nor is anyone hurt by the fight's ground just after it: what would harm a hero where they stand now (the start, if they lost) is put out, bar what is part of the map.
  clearSurfaces(ctx, state.units.filter((u) => u.side === "hero").flatMap((h) => span(h, h.pos)).filter((p) => {
    const under = state.surfaces[posKey(p)];
    return !!under && !under.lasting && harms({ side: "hero", kind: "" }, under.kind);
  }));
  sweep(state);
}

/**
 * Clear away enemies that have fallen and are in no fight, and the groups with nobody left. Each lies where it
 * fell from then on, as a body to be searched (loot.ts leaveBody).
 */
function sweep(state: ZoneState): void {
  const stays = (u: Unit) => u.side === "hero" || !u.down || inFight(state, u.id);
  for (const u of state.units) if (!stays(u)) leaveBody(state, u);
  state.units = state.units.filter(stays);
  for (const g of Object.keys(state.groups)) if (!state.units.some((u) => u.group === g)) delete state.groups[g];
}

/**
 * Heroes whose player has left (`away`), and the stand-ins they play, are taken off the map once they are out of
 * any fight: not drawn, in nobody's way, and kept in `parked` as they stood until their player comes back (unpark).
 */
function park(state: ZoneState): void {
  const gone = (u: Unit) => u.side === "hero" && !!u.away && !inFight(state, u.id);
  if (!state.units.some(gone)) return;
  state.parked = [...(state.parked ?? []), ...state.units.filter(gone)];
  state.units = state.units.filter((u) => !gone(u));
}

/** A player back on the map: their parked hero and stand-ins are put back where they stood, or as near as there is room. */
function unpark(state: ZoneState, player: string): void {
  const theirs = (u: Unit) => u.id === player || u.controller === player;
  const back = state.parked?.filter(theirs) ?? [];
  if (back.length === 0) return;
  state.parked = state.parked!.filter((u) => !theirs(u));
  if (state.parked.length === 0) delete state.parked;
  for (const u of back) {
    const free = (p: HexPos) => !blockerAt(state, p) && roomAt(state, p, u);
    const pos = free(u.pos) ? u.pos : freeHexNear(state.map, u.pos, (p) => !free(p), (p) => tileAt(state.map, p));
    if (!pos) continue;
    u.pos = pos;
    state.units.push(u);
  }
}

/** Where in the order the turn just taken ends: at its last actor, or, if the one taking it fled, just before whoever came after them. */
function turnEnd(enc: Encounter): number {
  if (enc.acting.length > 0) return Math.max(...enc.acting.map((id) => enc.order.indexOf(id)));
  if (enc.resume === undefined) return -1;
  return enc.resume === null ? enc.order.length - 1 : Math.max(-1, enc.order.indexOf(enc.resume) - 1);
}

/** Move the fight on to whoever is next, playing enemy turns as they come, until a hero's turn or the end. */
function advance(ctx: Ctx): void {
  const { state } = ctx;
  for (let guard = 0; guard < 400; guard++) {
    const enc = state.encounter;
    if (!enc || settle(ctx)) return;
    for (const id of enc.acting) {
      const u = unitById(state, id);
      if (u) endTurn(ctx, u);
      // What AP it has not spent it keeps for its next turn (the movement it bought and did not walk is lost).
      const left = enc.budgets[id]?.ap ?? 0;
      if (left > 0 && u && !u.down) enc.banked = { ...enc.banked, [id]: Math.min(AP_MAX, left) };
    }
    let i = turnEnd(enc);
    delete enc.resume;
    enc.acting = [];
    enc.done = [];
    enc.budgets = {};
    const next: Unit[] = [];
    for (let looked = 0; next.length === 0 && looked <= enc.order.length; looked++) {
      i += 1;
      if (i >= enc.order.length) {
        i = 0;
        enc.round += 1;
        enc.reacted = [];
        delete enc.waits;
        ctx.events.push({ t: "round", n: enc.round });
        // Everyone not in the fight lives through the round as well (the clock stands still while one is on):
        // a hero who got away still burns and bleeds, and what is on them still runs down.
        for (const out of state.units.filter((u) => !enc.order.includes(u.id))) exploreRound(ctx, out);
        tickSurfaces(ctx);
        tickWeather(ctx);
        tickLights(ctx);
        // The noise carries: whoever is near enough to hear the fight comes to it.
        reinforce(ctx);
        // Perhaps one of them is sent to ring the alarm bell.
        pickBellGoer(ctx);
      }
      // One back in after fleeing on their turn this round waits for the next.
      const waiting = (u: Unit | undefined) => !u || u.down || !!enc.waits?.includes(u.id);
      const u = unitById(state, enc.order[i]);
      if (waiting(u)) continue;
      // A turn is one fighter's alone.
      next.push(u!);
      // (Unless the tests' switch is on: then heroes one after another in the order take their turns together.)
      while (state.shareTurns && u!.side === "hero" && i + 1 < enc.order.length && unitById(state, enc.order[i + 1])?.side !== "enemy") {
        i += 1;
        const also = unitById(state, enc.order[i]);
        if (!waiting(also)) next.push(also!);
      }
    }
    if (next.length === 0) {
      settle(ctx);
      return;
    }
    enc.turnNo += 1;
    enc.acting = next.map((u) => u.id);
    (ctx.begun ??= []).push({ at: ctx.events.length, ids: enc.acting });
    const ready = next.filter((u) => beginTurn(ctx, enc, u));
    // A shanty's lift from those who joined it lasts until its Bard's turn comes round again: until all who start
    // their turns with the Bard have started them, so what they get as they start (a Revitalizing Shanty's
    // regeneration, a Wind-god's movement) does not hang on who of them is first.
    quietly(ctx, () => {
      for (const u of next) {
        const song = shantyOf(u);
        if (song) song.surge = 0;
      }
    });
    enc.done = next.filter((u) => !ready.includes(u)).map((u) => u.id);
    if (settle(ctx)) return;
    if (ready.length === 0) continue;
    // In the sandbox an enemy's turn waits on the dev, as a hero's does.
    if (next[0].side === "enemy" && !state.sandbox) {
      // The bell, rung: the whole place is roused.
      if (spending(ctx, next[0].id, enc.budgets[next[0].id], () => enemyTurn(ctx, next[0], enc.budgets[next[0].id]))) rouse(ctx, next[0]);
      enc.done = [next[0].id];
      continue;
    }
    ctx.events.push({ t: "turn", ids: ready.map((u) => u.id), turnNo: enc.turnNo });
    return;
  }
}

// ---------- actions ----------

/** The highest tier the dev tools put an enemy at (DevOp "spawn", "set_tier"). */
export const ENEMY_DEV_MAX_TIER = 60;
/** A tier from the dev tools, made safe: MIN_ENEMY_TIER to ENEMY_DEV_MAX_TIER. */
const devTier = (n: unknown): number => Math.max(MIN_ENEMY_TIER, Math.min(ENEMY_DEV_MAX_TIER, Number.isFinite(Number(n)) ? Math.floor(Number(n)) : 1));
/** A hero's level from the dev tools, made safe: 1 to `max`. */
const devLevel = (n: unknown, max: number): number => Math.max(1, Math.min(max, Math.floor(Number(n)) || 1));

/** The highest level a dev kit (DevOp "kit") will make a hero. */
export const KIT_MAX_LEVEL = 20;

function dev(ctx: Ctx, by: string, op: DevOp): string | null {
  const { state } = ctx;
  const free = (near: HexPos) => freeHexNear(state.map, near, (p) => !!unitAt(state, p) || blockerAt(state, p), (p) => tileAt(state.map, p));
  if (op.op === "spawn") {
    const kinds = op.kinds.filter((k) => ENEMIES[k]).slice(0, 6);
    if (kinds.length === 0 || solid(tileAt(state.map, op.at))) return "Nothing to put there.";
    const group = `g${++state.seq}`;
    state.groups[group] = { alerted: false };
    // The first goes on the hex clicked if the rules let it stand there (beside up to HEX_ROOM - 1 of its own side,
    // never with a hero); the rest spread out, each on a hex of its own.
    const first = roomAt(state, op.at, { id: "", side: "enemy" }) && !blockerAt(state, op.at) ? op.at : null;
    kinds.forEach((kind, i) => {
      const pos = (i === 0 && first) || free(op.at);
      if (!pos) return;
      const enemy = enemyUnit(state, kind, pos, group, op.tier === undefined ? undefined : devTier(op.tier));
      // A big one goes where all of it has room, as near as there is.
      if (big(enemy)) {
        const room = placeFor(state, enemy, pos);
        if (!room) return;
        enemy.pos = enemy.home = room;
      }
      quietly(ctx, () => state.units.push(enemy));
    });
    // Put down where it can see a hero (by the rule a hero's step is noticed by): it is on them at once, starting a
    // fight if none is on, as if they had walked into its sight.
    const spotted = standing(state, "hero").find((h) => noticedBy(state, h).includes(group));
    if (spotted) engage(ctx, [group], { kind: "seen", by: spotted.id });
    // Put down near enough to a fight to hear it: it is in it at once, as it would be at the end of the round.
    reinforce(ctx, [group]);
  } else if (op.op === "paint") {
    const hexes = op.hexes.filter((p) => tileAt(state.map, p)).slice(0, 60);
    if (op.kind) placeSurface(ctx, hexes, op.kind, PAINT_ROUNDS, null);
    else clearSurfaces(ctx, hexes);
  } else if (op.op === "standin") {
    const owner = unitById(state, by);
    const hero = standInHero(op.classId, `s${++state.seq}`, owner?.level ?? Math.max(1, state.options.tier));
    const pos = free(owner?.pos ?? state.start);
    if (!hero || !pos) return "No room for a stand-in.";
    state.units.push(heroUnit(hero, pos, by));
    ctx.events.push({ t: "joined", id: hero.id });
  } else if (op.op === "heal") {
    quietly(ctx, () => {
      for (const h of state.units.filter((u) => u.side === "hero")) {
        getUp(h);
        h.hp = h.maxHp;
        // Restocked: brought up to the starting kit, with anything more they carry left alone.
        for (const kind of THROWABLE_KINDS) if ((STARTING_ITEMS[kind] ?? 0) > (h.items[kind] ?? 0)) h.items[kind] = STARTING_ITEMS[kind];
        h.conditions = [];
        h.cooldowns = {};
      }
    });
  } else if (op.op === "end_fight") {
    quietly(ctx, () => {
      for (const f of state.units.filter((u) => u.side === "enemy" && inFight(state, u.id))) {
        f.hp = 0;
        f.down = true;
      }
    });
  } else if (op.op === "start_fight") {
    const owner = unitById(state, by);
    const nearest = state.units
      .filter((u) => u.side === "enemy" && !u.down && u.group && !state.groups[u.group]?.alerted)
      .sort((a, b) => hexDistance(a.pos, owner?.pos ?? state.start) - hexDistance(b.pos, owner?.pos ?? state.start))[0];
    if (!owner || !nearest) return "There is nobody to fight.";
    engage(ctx, [nearest.group!], { kind: "seen", by: owner.id });
  } else if (op.op === "kit") {
    const u = unitById(state, op.unit);
    if (!u || u.side !== "hero" || u.summon || (u.id !== by && u.controller !== by)) return "That is not one of your heroes.";
    const weapon = WEAPONS[op.weapon];
    if (!weapon || (weapon.classId && weapon.classId !== op.classId)) return "That is not a weapon of that class.";
    const level = Math.max(1, Math.min(KIT_MAX_LEVEL, Math.floor(Number(op.level)) || 1));
    const sheet = standInHero(op.classId, u.id, level);
    if (!sheet) return "There is no such class.";
    const pool = new Set(poolFor(op.classId).map((e) => e.id));
    const abilities = withClassAbilities(weapon.abilities, op.abilities.filter((a) => pool.has(a)));
    const item = weaponItem(weapon.id);
    quietly(ctx, () => {
      Object.assign(u, { kind: op.classId, level, stats: sheet.stats, maxHp: sheet.maxHp, hpDrained: undefined, hp: sheet.maxHp, cooldowns: {}, devKit: true });
      // Out of any form it was in: the kit's abilities are its own now.
      u.conditions = u.conditions.filter((c) => !isForm(c.kind));
    });
    delete u.formerAbilities;
    // Fought in a dev kit, not in what they brought: the metrics are not to read their gear as what made the numbers.
    delete u.sheet;
    u.bothHands = isTwoHanded(weapon.id) || undefined;
    if (u.bothHands && !checkStow(u)) stowTorch(ctx, u);
    u.outfit = { ...u.outfit, main_hand: { icon: item.icon, ref: item.ref, rarity: item.rarity } };
    u.abilities = abilities;
  } else if (op.op === "ai") {
    state.aiOff = op.off;
  } else if (op.op === "heroes_idle") {
    if (op.on) state.heroesIdle = true;
    else delete state.heroesIdle;
  } else if (op.op === "sandbox") {
    if (op.on) {
      state.sandbox = true;
      return null;
    }
    delete state.sandbox;
    // Back to the fight's own flow: nobody carries the sandbox's AP on, and an enemy whose turn it was plays it now.
    const enc = state.encounter;
    if (enc) {
      delete enc.banked;
      for (const [id, b] of Object.entries(enc.budgets)) if (!enc.acting.includes(id)) delete enc.budgets[id];
    }
    const foe = enc?.acting.map((id) => unitById(state, id)).find((u) => u?.side === "enemy" && !u.down && !enc.done.includes(u.id));
    if (enc && foe && enc.budgets[foe.id]) {
      if (spending(ctx, foe.id, enc.budgets[foe.id], () => enemyTurn(ctx, foe, enc.budgets[foe.id]))) rouse(ctx, foe);
      enc.done.push(foe.id);
    }
  } else if (op.op === "strike") {
    const foe = unitById(state, op.unit);
    if (!foe || foe.side !== "enemy" || foe.down || !sandboxing(state, foe)) return "Pick an enemy in the fight, in the sandbox.";
    const attack = unitStrike(state, foe, op.ability);
    if (!attack) return `${foe.name} has no such ability.`;
    const target = op.target ? unitById(state, op.target) : undefined;
    const why = checkStrike(state, foe, attack, { target, at: op.at }, op.anywhere);
    if (why) return why;
    enemyAct(ctx, foe, attack, target ?? null, op.at);
  } else if (op.op === "place") {
    const u = unitById(state, op.unit);
    if (!u || u.down) return "There is nobody standing to put there.";
    // All of a big one (geometry.ts span) has to have room.
    if (span(u, op.at).some((p) => solid(tileAt(state.map, p)) || blockerAt(state, p) || !roomAt(state, p, u))) return "There is no room there.";
    const from = u.pos;
    u.pos = { q: op.at.q, r: op.at.r };
    ctx.events.push({ t: "blinked", id: u.id, from, to: u.pos });
  } else if (op.op === "set_tier") {
    const u = unitById(state, op.unit);
    if (!u || u.side !== "enemy" || u.summon || !sandboxing(state, u)) return "Pick an enemy in the fight, in the sandbox.";
    // As hurt as it was, as a share of its health: what it can do is worked out from its tier as it is used (kit.ts).
    const tier = devTier(op.tier);
    const maxHp = enemyMaxHp(state, u.kind, tier);
    quietly(ctx, () => {
      if (!u.down) u.hp = Math.max(1, Math.min(maxHp, Math.round((u.hp / Math.max(1, u.maxHp)) * maxHp)));
      Object.assign(u, { tier, maxHp });
    });
  } else if (op.op === "hero_levels") {
    // Every hero on the map at this level, their class, weapon and abilities as they are; whole. As a dev kit, it holds
    // through a reload and leaves the characters themselves as they are.
    const level = devLevel(op.level, KIT_MAX_LEVEL);
    quietly(ctx, () => {
      for (const u of state.units) {
        if (u.side !== "hero" || u.summon) continue;
        const sheet = standInHero(u.kind, u.id, level);
        if (!sheet) continue;
        Object.assign(u, { level, stats: sheet.stats, maxHp: sheet.maxHp, hpDrained: undefined, devKit: true });
        delete u.sheet;
        if (!u.down) u.hp = sheet.maxHp;
      }
    });
  } else if (op.op === "set_turn") {
    const enc = state.encounter;
    const u = unitById(state, op.unit);
    if (!enc || !state.sandbox || !u || !enc.order.includes(u.id)) return "Pick someone in the fight, in the sandbox.";
    if (u.down) return `${u.name} is down.`;
    if (enc.acting.includes(u.id)) return null;
    // Their turns over, and the fight moved on from just before this one (Encounter.resume), so theirs is the next.
    for (const id of enc.acting) {
      const was = unitById(state, id);
      if (was) endTurn(ctx, was);
    }
    enc.acting = [];
    enc.done = [];
    enc.budgets = {};
    enc.resume = u.id;
    advance(ctx);
  } else if (op.op === "next_turn") {
    const enc = state.encounter;
    if (!enc) return "There is no fight on.";
    // A round: on until the turn comes back round to whoever has it now (or, theirs passed over, to whoever is next after them).
    const round = enc.round;
    const from = enc.order.indexOf(enc.acting[0]);
    for (let turns = 0; state.encounter === enc && turns < (op.round ? enc.order.length * 2 : 1); turns++) {
      enc.done = [...enc.acting];
      advance(ctx);
      if (op.round && enc.round > round && (enc.round > round + 1 || enc.order.indexOf(enc.acting[0]) >= from)) break;
    }
  } else if (op.op === "undying") {
    if (op.on) state.undying = true;
    else delete state.undying;
  } else if (op.op === "stock") {
    if (!state.voyage) return "There is no ship here.";
    state.voyage.hold = [...state.voyage.hold, [{ t: "res", kind: "wood", n: Math.max(1, Math.min(99, Math.round(op.wood))) }]];
  } else if (op.op === "adrift") {
    if (!state.voyage) return "There is no ship here.";
    if (!SEA_THINGS[op.kind]) return "There is no such thing at sea.";
    layAdrift(state.voyage, op.kind, op.x, op.y);
  } else if (op.op === "leak") {
    if (!state.voyage) return "There is no ship here.";
    springLeak(state.voyage, state.seed, { n: -1, kind: "rock", x: (state.voyage.sprung ?? 0) % 2 ? 1 : -1, y: ((state.voyage.sprung ?? 0) % 3) * 2.5 - 2.5 });
  } else if (op.op === "trouble") {
    const trouble = SEA_TROUBLE.find((t) => t.lead === op.lead);
    if (!state.voyage || !state.options.voyage) return "There is no ship here.";
    if (!trouble) return "The sea sends nothing like that.";
    state.voyage.boarded++;
    board(ctx, { what: trouble.what, lead: trouble.lead, seed: troubleSeed(state.voyage, -state.voyage.boarded), x: 2, y: 0 });
  } else if (op.op === "through") {
    if (!state.voyage || !state.options.voyage) return "There is no ship here.";
    if (state.voyage.outcome) return "This voyage is over already.";
    if (state.encounter) return "Not in the middle of a fight.";
    comeThrough(ctx);
  } else if (op.op === "calm_sea") {
    if (op.on) state.calmSea = true;
    else delete state.calmSea;
  } else if (op.op === "timer") {
    if (op.off) state.timerOff = true;
    else delete state.timerOff;
  } else if (op.op === "clear_enemies") {
    // Gone, not killed: no bodies, nothing to loot, no XP. A fight they were in is won with nobody left in it (settle).
    quietly(ctx, () => (state.units = state.units.filter((u) => u.side !== "enemy")));
    for (const g of Object.keys(state.groups)) if (!state.units.some((u) => u.group === g)) delete state.groups[g];
  } else if (op.op === "clear_surfaces") {
    clearSurfaces(ctx, Object.keys(state.surfaces).map((key) => ({ q: Number(key.split(",")[0]), r: Number(key.split(",")[1]) })));
    // And everything there is to loot: the bodies of the fallen, open chests' contents, the spoils. (One who falls in a
    // fight still on lies where they fell until it is over, and is a body then.)
    delete state.loot;
  } else {
    // Every order the toolbox can give is above: one that is not does not compile.
    op satisfies never;
  }
  return null;
}

/** A player's hero comes onto the map, or back to it. Why it cannot, in words, or null. */
function join(ctx: Ctx, action: Extract<ZoneAction, { type: "join" }>): string | null {
  const { state } = ctx;
  const hero = action.hero;
  // No more than the map takes at once: a hero who is here already (their gear read again) is not arriving.
  const was = unitById(state, hero.id) ?? state.parked?.find((u) => u.id === hero.id);
  const present = (u: Unit) => u.side === "hero" && !u.summon && !u.away;
  if ((!was || was.away) && state.units.filter(present).length >= MAX_PARTY) return MAP_FULL;
  unpark(state, hero.id);
  // Back on the map: their hero, and the stand-ins they play, are here again.
  for (const u of state.units) if (u.id === hero.id || u.controller === hero.id) delete u.away;
  const here = unitById(state, hero.id);
  if (here) {
    // What their pack holds is what they carry, fight or no fight.
    if (hero.items) here.items = { ...hero.items };
    // Come back in a party, or on their own.
    if (hero.party !== undefined) {
      if (hero.party) here.party = hero.party;
      else delete here.party;
    }
    // Luck brought back from the well is added to whatever they still had.
    if (hero.luck && hero.luck > 0 && !here.down) {
      const held = here.conditions.find((c) => c.kind === "lucky");
      if (held) Object.assign(held, { rounds: UNTIMED_KEEPS, amount: usesLeft(held) + hero.luck });
      else here.conditions.push({ kind: "lucky", rounds: UNTIMED_KEEPS, amount: hero.luck });
    }
    // Back again, perhaps with different gear: the sheet is refreshed, and where they stand and how hurt they are is kept.
    // Not in a fight, though: that is fought in the gear it was started in. Nor a hero given a dev kit.
    // A dev refit (`midFight`) changes only their class abilities and passives, mid-fight too.
    if (here.devKit) return null;
    if (inFight(state, here.id)) {
      if (action.midFight) Object.assign(here, { passives: hero.passives, abilities: heroAbilities(hero) });
      return null;
    }
    // How hurt they are is the HP they are missing, not the HP they have: a hero at full stays at full when a level or a
    // piece of gear raises their max.
    const missing = Math.max(0, here.maxHp - here.hp);
    Object.assign(here, { name: hero.name, kind: hero.classId, level: hero.level, stats: hero.stats, outfit: hero.outfit, lantern: hero.lantern, bothHands: isTwoHanded(hero.weapon) || undefined, traits: hero.traits, extras: hero.extras, passives: hero.passives, sheet: hero.sheet, maxHp: hero.maxHp, hpDrained: undefined });
    here.abilities = heroAbilities(hero);
    here.hp = Math.max(1, here.maxHp - missing);
    // Come back with a weapon for both hands: the torch in one of them is put out and away.
    if (here.bothHands && !checkStow(here)) stowTorch(ctx, here);
    return null;
  }
  // Teleported to a crewmate: beside them, unless they have since got into a fight.
  const friend = action.near ? unitById(state, action.near) : undefined;
  // Aboard a ship, each to a station of their own while there is one free, wherever the rest of the party stands.
  const berth = state.options.voyage ? openBerth(state.options.voyage, state.units.filter((u) => u.side === "hero" && !u.summon).map((u) => u.pos)) : null;
  const beside = berth ?? (friend && friend.side === "hero" && !inFight(state, friend.id) ? friend.pos : state.start);
  const pos = freeHexNear(state.map, beside, (p) => !!unitAt(state, p) || blockerAt(state, p), (p) => tileAt(state.map, p));
  if (!pos) return "There is no room to arrive.";
  state.units.push(heroUnit(hero, pos));
  ctx.events.push({ t: "joined", id: hero.id });
  // A bigger party than the map was made for: the groups not yet beaten grow to meet it.
  growGroups(state);
  return null;
}

/** Do what was asked: the server's own word on the map (who is here, what time it is), the dev toolbox's, or a player's action (actions.ts). */
function act(ctx: Ctx, action: ZoneAction): string | null {
  const { state } = ctx;
  if (action.type === "away") {
    for (const u of state.units) {
      if (u.side !== "hero" || (u.id !== action.player && u.controller !== action.player)) continue;
      if (action.away) u.away = true;
      else delete u.away;
    }
    return null;
  }
  // (Coming back changes more than `joined` says: a hero read again, parked ones put back, bands grown.)
  if (action.type === "join") return quietly(ctx, () => join(ctx, action));
  if (action.type === "timeout") {
    if (state.encounter) state.encounter.done = [...state.encounter.acting];
    return null;
  }
  if (action.type === "time") {
    passTime(ctx, action.now);
    sail(ctx, action.now);
    return null;
  }
  if (action.type === "stock") {
    const hero = unitById(state, action.unit);
    if (hero?.side === "hero") hero.items = cleanItems(action.items);
    return null;
  }
  if (action.type === "dev") return dev(ctx, action.by, action.dev);
  return playerAct(ctx, action);
}

export function stepZone(prev: ZoneState, action: ZoneAction): ZoneStep {
  // Everything is copied but the map's tiles, which are most of a state's weight: no step changes a tile where it
  // lies (a door that opens is given a new array with a new tile in it: doors.ts), so the next state can share them,
  // and what is reckoned once from them (map.ts tilesByKey, geometry.ts sightBlockers) is kept from step to step.
  const state: ZoneState = structuredClone({ ...prev, map: { ...prev.map, tiles: [] } });
  state.map.tiles = prev.map.tiles;
  const ctx: Ctx = { state, rng: makeRng(state.rng), events: [] as ZoneEvent[], effects: [] as ZoneEffect[] };
  ctx.onStep = (unit, flush) => onStep(ctx, unit, flush);
  const was = "unit" in action ? unitById(state, action.unit)?.pos : undefined;
  topUp(ctx);
  // What auras give (Might Aura's Mighty) is as the units stand before anything is done, and again after (below).
  quietly(ctx, () => syncAuras(state));
  const error = "unit" in action ? spending(ctx, action.unit, state.encounter?.budgets[action.unit], () => act(ctx, action)) : act(ctx, action);
  if (error) return { ok: false, error };
  pullIn(ctx);
  // Out of a fight nobody stays down: a hero who falls to the ground alone gets back up on 1 HP.
  quietly(ctx, () => {
    for (const h of state.units.filter((u) => u.side === "hero" && u.down && !inFight(state, u.id))) {
      getUp(h);
      h.hp = 1;
      h.conditions = [];
      ctx.events.push({ t: "up", id: h.id });
    }
  });
  const enc = state.encounter;
  if (enc && !settle(ctx)) {
    // Its last AP spent, the unit that acted has had its turn.
    const id = "unit" in action ? action.unit : undefined;
    const left = id ? enc.budgets[id] : undefined;
    if (id && left && enc.acting.includes(id) && !enc.done.includes(id) && spentOut(left) && !state.sandbox) enc.done.push(id);
    const waiting = enc.acting.some((id) => !enc.done.includes(id) && !unitById(state, id)?.down);
    if (!waiting) advance(ctx);
  }
  // Her hull holed through by something in the fight (a Kraken's Crushing Hold): she goes down.
  if (state.voyage && founder(state.voyage)) sunk(ctx);
  // A called creature that has fallen is gone.
  for (const u of state.units.filter((x) => x.summon && x.down)) dismiss(ctx, u);
  topUp(ctx);
  // A band beaten that carried a key: it goes on the ring.
  dropKeys(ctx);
  quietly(ctx, () => {
    syncAuras(state);
    // Max HP back in line with any Vitality drained, whichever way the drain came off (a Cleanse, a fall, the fight's end).
    for (const u of state.units) syncDrainedHp(u);
    sweep(state);
    park(state);
  });
  keepStroll(state, action, ctx.events, was);
  state.rng = ctx.rng.state();
  // The combat metrics: the step folded into the fight's tally, and each fight it ended handed to the server.
  const fights = tallyStep(prev, state, ctx.events, ctx.begun, ctx.spent);
  // Who cleared the map, if this step did.
  const cleared = noteClearing(prev, state);
  return { ok: true, state, events: ctx.events, effects: ctx.effects, ...(ctx.owed ? { owed: ctx.owed } : {}), fights, ...(cleared ? { cleared } : {}) };
}
