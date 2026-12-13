// Weather: an area a spell leaves over some hexes for a few rounds of a
// fight, acting on whoever is in it. Soothing Rain heals the caster's side
// and keeps its hexes under water; Trade Winds speed the caster's side and
// slow the other; a Coral Field cuts and slows the other side, and lets the
// caster's walk through untouched; a Snowstorm hurts the other side, saved
// against, and may leave it Frozen; a Hurricane does the same, leaving it Reeling,
// and moves on a hex at the start of each of its maker's turns; a wall (Stone Wall) stands on its hexes, and
// nobody passes it (geometry.ts blockerAt). What is laid on the ground (surfaces.ts) is the ground's
// business; weather hangs over it, and puts water down where it rains.
//
// It acts on a unit as the weather is made, as the unit's turn starts in it,
// and as the unit steps (or is pushed) into it on its own turn. Rain heals a
// unit, and coral and snow hurt one, at most once a turn, however often it goes in and out.
//
// A quake (a Guardian's Earthquake) is ground left cracked and shaking: it does nothing to whoever walks on it,
// but as its maker's next turn begins it heaves once, hard, under everyone on it, and is gone (quakeAtTurn).

import { hexDistance, hexNeighbors, posKey, type HexPos } from "@heylets/core";
import { addCondition, damage, heal, inPlay, inflictAll, saveAgainst, saveDcOf, type Ctx } from "./engine";
import { HEX_DIRS, blockerAt, covers, directionToward, flies, gapTo, inFight, leanWithin, nearestHexes, solid, unitAt, type Lean } from "./geometry";
import { RAIN_HEXES, STONE_WALL, WEATHER, weatherRule } from "./kit";
import { grownRange, leavesOn } from "./abilityscale";
import { tileAt } from "../map";
import { rangeFor, rollRange, rollShown, type RollRange } from "./rules";
import { placeSurface } from "./surfaces";
import type { Unit, Weather, WeatherKind, ZoneState } from "./types";
import { ABILITIES, type Inflict } from "../content";

/** Each weather as the player sees it. */
export const WEATHER_INFO: Record<WeatherKind, { name: string; blurb: string; color: string }> = {
  rain: { name: "Soothing Rain", blurb: "Lays water, and heals the caster's side as each starts a turn in it or first walks in on a turn.", color: "#8fd3ff" },
  wind: { name: "Trade Winds", blurb: "The caster's side is Hasted in it, the other side Slowed.", color: "#d9f2e6" },
  coral: { name: "Coral Field", blurb: "Harmless to the caster's side. The other side is cut and Slowed, once a turn, as each starts a turn in it or walks into it.", color: "#ff7f6e" },
  snow: { name: "Snowstorm", blurb: "Harmless to the caster's side. The other side saves against ice damage, once a turn, as each starts a turn in it or walks into it, and one that fails may be Frozen.", color: "#eef7ff" },
  hurricane: { name: "Hurricane", blurb: "Harmless to the caster's side. The other side saves against its damage, once a turn, as each starts a turn in it or walks into it, and one that fails is Reeling. It lays water, and moves a hex at the start of each of its caster's turns, away from where they cast it.", color: "#9fc3d9" },
  wall: { name: "Stone Wall", blurb: `Nobody gets through it. The side that raised it sees over it, and has +${STONE_WALL.defence} Defence beside it; the other side cannot see through it.`, color: "#c9b48a" },
  anemone: { name: "Sea Anemone", blurb: "Its maker's side standing on it heals a little as each starts a turn there, and has +2 to saves. The other side saves against its sting as each ends a turn on it or beside it.", color: "#ff7ab8" },
  mine: { name: "Depth Charge", blurb: "A mine. Nobody walks onto it, leaps over it or sees through it. Anyone moved into it by force sets it off, and every one of the other side beside it saves against the blast. It lasts until the fight is over.", color: "#7d8a96" },
  siren: { name: "Siren", blurb: "The image of a siren, singing. Whoever she has lured walks to her at the start of their next turn. Nobody is stopped by her, or hidden.", color: "#7fd6e8" },
  destiny: { name: "Destiny", blurb: "A mark of fate. The first of the caster's side to walk onto it is Destined: 5% more damage for every hex they were from it when it was made, for 3 turns.", color: "#c4b5fd" },
  smoke: { name: "Smoke Bomb", blurb: "A cloud of smoke. The thrower's side in it is Obscured: attacks against them have disadvantage, and theirs have advantage. The other side in it is Blinded.", color: "#a8b0ba" },
  vines: { name: "Wall of Vines", blurb: "A wall of thorny roots and vines. Nobody gets through it, or is moved onto it. It hides nothing.", color: "#5f8a3a" },
  quake: { name: "Cracked Ground", blurb: "Shaking still. It heaves hard when the one who cracked it starts their next turn: get off it before then, or save on Agility for a fifth of it and to keep your feet.", color: "#d9a066" },
};

/**
 * `n` hexes in a clump about the one aimed at. Aimed at a spot in it (`lean`, as a hero aims with the pointer): the `n`
 * whose middles lie nearest that spot (nearestHexes), so three are always a triangle and four a diamond, turned to
 * where the pointer is. Aimed at the hex alone (an enemy): the one aimed at, the one beside it nearest `from`, and then,
 * nearest `from` first, those beside the one aimed at that touch one already taken. Fewer at the edge of the map.
 */
export function clusterHexes(state: Pick<ZoneState, "map">, from: HexPos, at: HexPos, n: number, lean?: Lean): HexPos[] {
  // Right on the middle, every way is as near as every other: then it is turned toward `from`, as an enemy's is.
  const spot = lean && leanWithin(at, lean);
  if (spot && Math.hypot(spot.q, spot.r) > 0.02) return nearestHexes(state.map, at, spot, n);
  const near = hexNeighbors(at, state.map.grid).sort((a, b) => hexDistance(a, from) - hexDistance(b, from) || a.q - b.q || a.r - b.r);
  const out = [at];
  const taken: HexPos[] = [];
  while (out.length < n) {
    const next = near.find((p) => !taken.includes(p) && (taken.length === 0 || taken.some((t) => hexDistance(t, p) === 1)));
    if (!next) break;
    taken.push(next);
    out.push(next);
  }
  return out;
}

/** The three hexes a rain cloud covers: the one aimed at and the two beside it nearest the caster. */
export const rainHexes = (state: Pick<ZoneState, "map">, from: HexPos, at: HexPos, lean?: Lean): HexPos[] => clusterHexes(state, from, at, RAIN_HEXES, lean);

/** Whether a unit is under a weather: on any of its hexes, for a big one. */
const inside = (w: Weather, unit: Unit) => w.hexes.some((p) => covers(unit, p));

/** Whether it is this unit's own turn just now. */
function ownTurn(state: ZoneState, unit: Unit): boolean {
  const enc = state.encounter;
  return !!enc && enc.acting.includes(unit.id) && !enc.done.includes(unit.id);
}

/** Put water down under a weather that lays it (WeatherRule `water`: rain, a hurricane) wherever there is none. */
function wetGround(ctx: Ctx, w: Weather): void {
  const rounds = weatherRule(w.kind).water;
  if (!rounds) return;
  const dry = w.hexes.filter((p) => ctx.state.surfaces[posKey(p)]?.kind !== "water");
  if (dry.length > 0) placeSurface(ctx, dry, "water", rounds, w.by);
}

/**
 * What a weather does to one unit in it. `turn`: the turn it counts against, for rain's once-a-turn heal and coral's
 * once-a-turn cut. `moment`: as the weather is made, as the unit's turn starts in it, or as the unit comes into it.
 */
function weatherOn(ctx: Ctx, w: Weather, unit: Unit, turn: number, moment: "made" | "turn" | "enter"): void {
  // What nobody passes (a wall, a mine) acts on nobody: nobody is ever in it. Cracked ground only acts as it heaves (quakeAtTurn).
  // Out of a fight it does nobody any harm, or good (inPlay).
  // An image (a siren) only shows something. What keeps a condition on those in it (smoke) does it as they stand (engine.ts syncAuras).
  if (unit.down || weatherRule(w.kind).blocks || weatherRule(w.kind).image || weatherRule(w.kind).keeps || w.kind === "quake" || !inPlay(ctx, unit)) return;
  const friend = unit.side === w.side;
  // Claimed (Destiny): the first of its side to walk in takes what it gives, by how far off they were, and it is gone.
  const claim = weatherRule(w.kind).claim;
  if (claim) {
    const far = w.far?.[unit.id];
    if (!friend || moment !== "enter" || far === undefined) return;
    addCondition(ctx, unit, claim.condition, claim.rounds, claim.perHex * far);
    ctx.state.weather = (ctx.state.weather ?? []).filter((o) => o !== w);
    return;
  }
  if (w.kind === "rain") {
    if (!friend || w.touched[unit.id] === turn) return;
    w.touched[unit.id] = turn;
    if (unit.hp < unit.maxHp) heal(ctx, unit, rollRange(ctx.rng, w.heal ?? rangeFor(WEATHER.rain.heal)), { actor: w.by, what: "soothing_rain" });
    return;
  }
  // A Sea Anemone heals its side as each starts a turn on it, and only then. Its sting is for the end of a turn (weatherAtTurnEnd).
  if (w.kind === "anemone") {
    if (!friend || moment !== "turn" || w.touched[unit.id] === turn) return;
    w.touched[unit.id] = turn;
    if (unit.hp < unit.maxHp) heal(ctx, unit, rollRange(ctx.rng, w.heal ?? rangeFor(WEATHER.anemone.heal)), { actor: w.by, what: w.ability ?? "sea_anemone" });
    return;
  }
  if (w.kind === "coral") {
    // It grows on the ground: what flies is over it.
    if (friend || flies(unit) || w.touched[unit.id] === turn) return;
    w.touched[unit.id] = turn;
    damage(ctx, unit, rollRange(ctx.rng, w.damage ?? rangeFor(WEATHER.coral.damage)), { actor: w.by, what: "coral_field" });
    addCondition(ctx, unit, "slowed", 1);
    return;
  }
  if (weatherRule(w.kind).pelts) {
    // Snow and wind reach what flies as well as what walks.
    if (friend || w.touched[unit.id] === turn) return;
    w.touched[unit.id] = turn;
    const what = w.ability ?? w.kind;
    const def = ABILITIES[what];
    const maker = ctx.state.units.find((u) => u.id === w.by);
    saveAgainst(ctx, [unit], {
      dc: w.dc ?? 10, label: def?.name ?? WEATHER_INFO[w.kind].name, dice: rollShown(ctx.rng, w.damage ?? rangeFor(weatherRule(w.kind).damage ?? 0)), blow: { actor: w.by, what },
      after: (victim, landed) => inflictAll(ctx, victim, leavesOn(def?.saveOr, def?.bySave, landed), maker),
    });
    return;
  }
  // The winds last as long as the turn they are felt in: out of them, a unit is back to its own pace.
  const kind = friend ? "hasted" : "slowed";
  const had = unit.conditions.some((c) => c.kind === kind);
  addCondition(ctx, unit, kind, 1);
  const c = unit.conditions.find((x) => x.kind === kind);
  if (!had && c) delete c.fresh;
}

/** The turn a unit's rain heal counts against: its turn in a fight, or once for good out of one. */
const turnOf = (state: ZoneState, unit: Unit) => (state.encounter && inFight(state, unit.id) ? state.encounter.turnNo : -1);

/**
 * Make a weather over some hexes, and have it act on everyone already under it. `ability`: the one that made it, whose
 * growth it carries (a rain's heal, grown as that ability's `heal` grows for its maker; a coral's cuts, as its `damage` does).
 * `at`: the hex it was aimed at, its middle: one that drifts goes straight away from its maker through it.
 */
export function makeWeather(ctx: Ctx, kind: WeatherKind, hexes: HexPos[], by: Unit, ability?: string, at?: HexPos, toward?: HexPos): void {
  const state = ctx.state;
  const w: Weather = { kind, hexes, rounds: WEATHER[kind].rounds, fresh: true, by: by.id, side: by.side, touched: {} };
  if (toward) w.toward = toward;
  // One its side claims (WeatherRule `claim`): how far each of them is from it now, in hexes.
  if (weatherRule(kind).claim) {
    w.far = {};
    for (const u of state.units) if (u.side === by.side && !u.down) w.far[u.id] = Math.min(...hexes.map((p) => gapTo(u, p)));
  }
  // Cast on its maker's own hex, it has no way away from them: it goes the first of the six ways (directionToward).
  if (weatherRule(kind).drifts) w.heading = directionToward(by.pos, at ?? hexes[0] ?? by.pos);
  const made = WEATHER[kind] as { heal?: number; damage?: number; save?: boolean };
  if (made.heal && ability) w.heal = grownRange(by, ability, "heal", made.heal);
  if (made.damage && ability) w.damage = grownRange(by, ability, "damage", made.damage);
  if (ability) w.ability = ability;
  if (made.save) w.dc = saveDcOf(by);
  // Only so many of a kind from one maker (WeatherRule `most`): the oldest go to make room, quietly cleared.
  const most = weatherRule(kind).most;
  if (most !== undefined) {
    const theirs = (state.weather ?? []).filter((o) => o.kind === kind && o.by === by.id);
    const old = theirs.slice(0, Math.max(0, theirs.length - most + 1));
    // (Its going is not told: the picture follows the state.)
    if (old.length > 0) state.weather = (state.weather ?? []).filter((o) => !old.includes(o));
  }
  state.weather = [...(state.weather ?? []), w];
  ctx.events.push({ t: "weather", kind, hexes, by: by.id });
  wetGround(ctx, w);
  for (const unit of state.units) if (inside(w, unit)) weatherOn(ctx, w, unit, turnOf(state, unit), "made");
}

/** A unit's turn starts: the rain comes down again, and whatever weather it stands in acts on it. */
export function weatherAtTurn(ctx: Ctx, unit: Unit): void {
  for (const w of ctx.state.weather ?? []) {
    if (weatherRule(w.kind).keepsWet) wetGround(ctx, w);
    if (inside(w, unit)) weatherOn(ctx, w, unit, turnOf(ctx.state, unit), "turn");
  }
}

/**
 * A unit's turn ends: a weather that stings (WEATHER `stings`: a Sea Anemone) stings it if it is of the other side and
 * ends its turn within that many hexes of the weather's hexes (on it, or beside it), saved against for a weak hit.
 */
export function weatherAtTurnEnd(ctx: Ctx, unit: Unit): void {
  releaseHeld(ctx);
  if (unit.down || !inPlay(ctx, unit)) return;
  for (const w of ctx.state.weather ?? []) {
    const reach = (WEATHER[w.kind] as { stings?: number }).stings;
    if (reach === undefined || unit.side === w.side || unit.down || !w.hexes.some((p) => gapTo(unit, p) <= reach)) continue;
    const def = w.ability ? ABILITIES[w.ability] : undefined;
    saveAgainst(ctx, [unit], {
      dc: w.dc ?? 10, label: def?.name ?? WEATHER_INFO[w.kind].name, dice: rollShown(ctx.rng, w.damage ?? rangeFor((WEATHER[w.kind] as { damage?: number }).damage ?? 0)), blow: { actor: w.by, what: w.ability ?? w.kind },
    });
  }
}

/**
 * What stays only while someone has a condition from its maker (WeatherRule `holds`: a siren, while any she lured has
 * still to walk to her) goes once nobody has: at the end of any turn, its maker's own included.
 */
function releaseHeld(ctx: Ctx): void {
  const list = ctx.state.weather ?? [];
  const held = (w: Weather) => {
    const kind = weatherRule(w.kind).holds;
    return !kind || ctx.state.units.some((u) => !u.down && u.conditions.some((c) => c.kind === kind && c.by === w.by));
  };
  const gone = list.filter((w) => !held(w));
  if (gone.length === 0) return;
  ctx.state.weather = list.filter(held);
  for (const w of gone) ctx.events.push({ t: "weather", kind: null, hexes: w.hexes, by: w.by });
}

/**
 * A unit has come onto a hex: weather there acts on it, if it is the unit's own turn (or no fight is on). `flush`
 * (a walk's, as enterSurface takes it): says the steps walked so far, so what the weather does is told after the unit
 * is seen to come in, not before it sets off. Called only if some weather acted, so a walk through none stays one.
 */
export function enterWeather(ctx: Ctx, unit: Unit, flush?: () => void): void {
  if (unit.down) return;
  const fighting = !!ctx.state.encounter && inFight(ctx.state, unit.id);
  if (fighting && !ownTurn(ctx.state, unit)) return;
  const mark = ctx.events.length;
  for (const w of ctx.state.weather ?? []) {
    if (!inside(w, unit)) continue;
    // The winds do nothing out of a fight: there is no pace to change. Nor does coral: it is for a fight.
    if ((w.kind === "wind" || w.kind === "coral" || weatherRule(w.kind).pelts) && !fighting) continue;
    weatherOn(ctx, w, unit, turnOf(ctx.state, unit), "enter");
  }
  if (flush && ctx.events.length > mark) {
    const said = ctx.events.splice(mark);
    flush();
    ctx.events.push(...said);
  }
}

/**
 * `unit`'s turn begins: each weather of theirs that drifts (WeatherRule `drifts`: a Hurricane) moves that many hexes
 * along its heading, over rock, walls and whoever stands there alike, and lays its water (if it lays any) where it comes
 * to. The hexes that go off the map are gone from it; once all of them have, so has it. Its moving acts on nobody: it
 * acts on whoever it has come over as they start a turn in it, or walk in. Told only as the picture follows the state.
 */
export function driftAtTurn(ctx: Ctx, unit: Unit): void {
  const list = ctx.state.weather ?? [];
  const gone: Weather[] = [];
  for (const w of list) {
    const step = weatherRule(w.kind).drifts;
    if (!step || w.by !== unit.id || !w.heading) continue;
    const { q, r } = w.heading;
    w.hexes = w.hexes.map((p) => ({ q: p.q + q * step, r: p.r + r * step })).filter((p) => tileAt(ctx.state.map, p));
    if (w.hexes.length === 0) gone.push(w);
    else wetGround(ctx, w);
  }
  if (gone.length > 0) ctx.state.weather = list.filter((w) => !gone.includes(w));
}

/**
 * The hexes an Earthquake shakes: every one within `radius` of any of `from` (the hexes its maker stands on) that
 * there is ground on (not rock, not off the map), each once.
 */
export function quakeHexes(state: Pick<ZoneState, "map">, from: readonly HexPos[], radius: number): HexPos[] {
  const out = new Map<string, HexPos>();
  for (const at of from) {
    for (let dq = -radius; dq <= radius; dq++) {
      for (let dr = Math.max(-radius, -dq - radius); dr <= Math.min(radius, -dq + radius); dr++) {
        const p = { q: at.q + dq, r: at.r + dr };
        const tile = tileAt(state.map, p);
        if (tile && !solid(tile)) out.set(posKey(p), p);
      }
    }
  }
  return [...out.values()];
}

/**
 * The ground shakes under every one of `by`'s foes on `hexes` who is not flying: `dice` (a range) of damage,
 * or a weak hit on a save against `dc`, and `saveOr` on a failure.
 */
function shake(ctx: Ctx, by: Unit, hexes: HexPos[], name: string, dice: RollRange, dc: number, saveOr: Inflict | undefined, ability: string): void {
  const state = ctx.state;
  const rolled = rollShown(ctx.rng, dice);
  // Whoever stands on it, in the fight or not, as any area attack hits (bar a hero whose player is away).
  const caught = state.units.filter((u) => u.side !== by.side && !u.down && !u.away && !flies(u) && hexes.some((p) => covers(u, p)));
  saveAgainst(ctx, caught, {
    dc, label: name, against: saveOr?.effect, dice: rolled, blow: { actor: by.id, what: ability },
    after: (victim, landed) => inflictAll(ctx, victim, leavesOn(saveOr, undefined, landed)),
  });
}

/**
 * An Earthquake, begun: the ground round `by` shakes now (`first` damage), and is left cracked over `hexes` until
 * `by`'s next turn, when it heaves (`shock`).
 */
export function makeQuake(ctx: Ctx, by: Unit, hexes: HexPos[], name: string, first: RollRange, dc: number, shock: { dice: RollRange; saveOr?: Inflict }, ability: string): void {
  const state = ctx.state;
  // One quake at a time from each maker: a new one takes the place of the old.
  state.weather = [...(state.weather ?? []).filter((w) => !(w.kind === "quake" && w.by === by.id)), { kind: "quake", hexes, rounds: WEATHER.quake.rounds, fresh: true, by: by.id, side: by.side, touched: {}, shock: { name, ability, dice: shock.dice, dc, saveOr: shock.saveOr, from: { ...by.pos } } }];
  ctx.events.push({ t: "weather", kind: "quake", hexes, by: by.id });
  shake(ctx, by, hexes, name, first, dc, undefined, ability);
}

/**
 * `unit`'s turn begins: the ground it cracked on its last turn heaves under everyone still on it, and settles (told
 * as the ability used `again`; the weather's going is not told: the picture follows the state).
 */
export function quakeAtTurn(ctx: Ctx, unit: Unit): void {
  const mine = (ctx.state.weather ?? []).filter((w) => w.kind === "quake" && w.by === unit.id);
  if (mine.length === 0) return;
  ctx.state.weather = ctx.state.weather!.filter((w) => !mine.includes(w));
  for (const w of mine) {
    if (w.shock) {
      ctx.events.push({ t: "used", id: unit.id, what: w.shock.ability, name: w.shock.name, again: true, at: w.shock.from });
      shake(ctx, unit, w.hexes, w.shock.name, w.shock.dice, w.shock.dc, w.shock.saveOr, w.shock.ability);
    }
  }
}

/**
 * A weather that goes off (WeatherRule `bursts`: a Depth Charge's mine), as someone is moved into it by force: it is
 * gone, and every one of its maker's foes within that many hexes of it saves against its `damage`, for a weak hit.
 */
export function burst(ctx: Ctx, w: Weather): void {
  const reach = weatherRule(w.kind).bursts;
  if (reach === undefined || !(ctx.state.weather ?? []).includes(w)) return;
  ctx.state.weather = ctx.state.weather!.filter((o) => o !== w);
  const what = w.ability ?? w.kind;
  ctx.events.push({ t: "detonated", by: w.by, what, kind: w.kind, hexes: w.hexes });
  // Whoever stands beside it, in the fight or not, as any area attack hits (bar a hero whose player is away).
  const caught = ctx.state.units.filter((u) => u.side !== w.side && !u.down && !u.away && w.hexes.some((p) => gapTo(u, p) <= reach));
  const def = ABILITIES[what];
  saveAgainst(ctx, caught, {
    dc: w.dc ?? 10, label: def?.name ?? WEATHER_INFO[w.kind].name, dice: rollShown(ctx.rng, w.damage ?? rangeFor(weatherRule(w.kind).damage ?? 0)), blow: { actor: w.by, what },
  });
}

/**
 * A fight is over: every weather is gone with it at once, whatever rounds it had left (a rain cloud, a Stone Wall, a
 * Depth Charge's mines that last the fight, WeatherRule `lasts`). None of it outlasts the fight it was made in.
 */
export function clearFightWeather(ctx: Ctx): void {
  if (!ctx.state.weather?.length) return;
  // Quietly: the picture follows the state.
  ctx.state.weather = [];
}

/**
 * A round has passed: every weather has one less to go (bar one made this round, and one that lasts the fight: it
 * goes as the fight ends, clearFightWeather, or at the first round out of one), and the spent ones clear.
 */
export function tickWeather(ctx: Ctx): void {
  const list = ctx.state.weather;
  if (!list || list.length === 0) return;
  for (const w of list) {
    if (w.fresh) delete w.fresh;
    else if (weatherRule(w.kind).lasts === "fight") w.rounds = ctx.state.encounter ? w.rounds : 0;
    else w.rounds -= 1;
  }
  // Cracked ground whose maker has fallen settles: it will not heave now.
  const over = (w: Weather) => w.rounds <= 0 || (w.kind === "quake" && !!ctx.state.units.find((u) => u.id === w.by)?.down);
  const gone = list.filter(over);
  ctx.state.weather = list.filter((w) => !over(w));
  // Cracked ground settles quietly, and a mine left out of a fight is cleared away: the weather clearing is not news of it.
  for (const w of gone) if (w.kind !== "quake" && weatherRule(w.kind).lasts !== "fight") ctx.events.push({ t: "weather", kind: null, hexes: w.hexes, by: w.by });
}
