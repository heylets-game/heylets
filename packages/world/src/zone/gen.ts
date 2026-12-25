// Making a zone's map from a seed and a handful of options: its size, what
// grows there, how craggy and how cluttered it is, how many enemy groups
// stand on it, and how much open ground the party gets to walk before the
// first fight. The same seed and options always make the same map. One day
// the atlas hands these out; for now the dev toolbox does.

import { allHexesInGrid, hexDistance, hexNeighbors, posKey, type HexGrid, type HexPos } from "@heylets/core";
import { ENEMIES, cavernBand, type CavernLead } from "../content";
import { BASE_HEIGHT, CLIMES, type Biome, type Clime, type Tile, type WorldMap } from "../map";
import { makeRng, seedFromString } from "../rng";
import { hexesBetween, solid } from "./geometry";
import { GROUP_EXTRAS } from "./kit";
import { MIN_ENEMY_TIER } from "./enemystats";
import { cleanMods, modsOf } from "./mods";
import { layZone } from "./lay";
import { FACTIONS, PARTY_SIZES, SITES, bandKinds, slotPick, spreadPosts } from "./sites";
import type { GroundSurface, ZoneBiome, ZoneOptions, ZoneSize } from "./types";

/** How big a map of open cave floor is (a dev map: the atlas's caves are delves). Every other map is laid by lay.ts, on its own grids (`LAY_GRIDS`). */
export const ZONE_GRIDS: Record<ZoneSize, HexGrid> = {
  small: { cols: 16, rows: 14 },
  medium: { cols: 22, rows: 18 },
  large: { cols: 30, rows: 24 },
};

/**
 * How near a hero has to come, in plain sight, for an enemy group to turn on them: within three hexes of
 * one of them, with nothing that blocks sight between. Out of sight, or further off, walking past starts nothing.
 * It is how far a fight is heard, too (zone.ts reinforce): a band this near anyone in a fight joins it, seen or not.
 * And how near a fight a hero has to come to be drawn into it (fighting.ts drawnBy): one value for all three.
 */
export const ALERT_RANGE = 3;

export const DEFAULT_ZONE_OPTIONS: ZoneOptions = { size: "medium", biome: "meadow", groups: 2, kinds: [], elevation: 1, obstacles: 1, clear: 4, party: 2, tier: 1 };

/** What tends to lead a group in each kind of place. */
export const BIOME_LEADS: Record<ZoneBiome, string[]> = {
  meadow: ["wolf", "bandit", "bear"],
  woods: ["wolf", "bear", "bandit"],
  caves: ["shade", "skeleton", "bat", "slime"],
  shore: ["bandit", "brute", "cultist"],
};

/** The furthest ring a map's `rings` is counted to. */
const ATLAS_RINGS = 500;
/** The highest tier a map's enemies are put at: far past anywhere a ship gets to (ATLAS_RINGS, and a tier more for a lair), only there to keep a number off the wire sane. */
export const MAX_MAP_TIER = ATLAS_RINGS + 1;
const SIZES: ZoneSize[] = ["small", "medium", "large"];
const BIOMES: ZoneBiome[] = ["meadow", "woods", "caves", "shore"];
const whole = (v: unknown, lo: number, hi: number, otherwise: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : otherwise);

/** Options as they came off the wire, made safe: anything missing or out of range falls back to the default. */
export function zoneOptions(raw: unknown): ZoneOptions {
  const given = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  // Saved before enemies went by tier: `level` was what is now `tier`, and `tier` what is now `rings`.
  const o = "level" in given ? { ...given, tier: given.level, rings: given.tier } : given;
  const d = DEFAULT_ZONE_OPTIONS;
  return {
    size: SIZES.includes(o.size as ZoneSize) ? (o.size as ZoneSize) : d.size,
    biome: BIOMES.includes(o.biome as ZoneBiome) ? (o.biome as ZoneBiome) : d.biome,
    groups: whole(o.groups, 0, 8, d.groups),
    kinds: Array.isArray(o.kinds) ? o.kinds.filter((k): k is string => typeof k === "string" && !!ENEMIES[k]).slice(0, 6) : [],
    elevation: whole(o.elevation, 0, 3, d.elevation),
    obstacles: whole(o.obstacles, 0, 3, d.obstacles),
    clear: whole(o.clear, 2, 8, d.clear),
    party: whole(o.party, 1, PARTY_SIZES.length, d.party),
    tier: whole(o.tier, MIN_ENEMY_TIER, MAX_MAP_TIER, d.tier),
    ...(o.delve === true ? { delve: true } : {}),
    ...(o.isle === true ? { isle: true } : {}),
    ...(cleanMods(o.mods).length > 0 ? { mods: cleanMods(o.mods) } : {}),
    ...(typeof o.rings === "number" && Number.isFinite(o.rings) && o.rings >= 1 ? { rings: Math.min(ATLAS_RINGS, Math.round(o.rings)) } : {}),
    ...(typeof o.name === "string" && o.name.trim() ? { name: o.name.trim().slice(0, 40) } : {}),
    ...(typeof o.site === "string" && o.site in SITES ? { site: o.site } : {}),
    ...(typeof o.stone === "number" && Number.isFinite(o.stone) ? { stone: Math.max(0, Math.min(3, Math.round(o.stone))) } : {}),
    ...(CLIMES.includes(o.clime as Clime) && o.clime !== "greenwood" ? { clime: o.clime as Clime } : {}),
    ...(cleanVoyage(o.voyage) ? { voyage: cleanVoyage(o.voyage)! } : {}),
  };
}

/** A voyage's ship as it came off the wire, made safe; or null if it is none. */
function cleanVoyage(raw: unknown): ZoneOptions["voyage"] | null {
  const v = (raw && typeof raw === "object" ? raw : null) as { ship?: unknown; deck?: { cols?: unknown; rows?: unknown }; hull?: unknown; sound?: unknown; hold?: unknown; ms?: unknown; bound?: { node?: unknown; name?: unknown; stone?: unknown } } | null;
  if (!v || !v.deck) return null;
  const hull = whole(v.hull, 10, 1000, 60);
  return {
    ...(typeof v.ship === "string" && /^[a-z]{1,20}$/.test(v.ship) ? { ship: v.ship } : {}),
    deck: { cols: whole(v.deck.cols, 3, 5, 3), rows: whole(v.deck.rows, 6, 14, 8) },
    hull,
    ...(typeof v.sound === "number" ? { sound: whole(v.sound, 0, hull, hull) } : {}),
    hold: whole(v.hold, 1, 60, 8),
    ...(typeof v.ms === "number" ? { ms: whole(v.ms, 20_000, 600_000, 150_000) } : {}),
    ...(v.bound && typeof v.bound.node === "string" && /^[-\w,|]{1,40}$/.test(v.bound.node) && typeof v.bound.name === "string"
      ? { bound: { node: v.bound.node, name: v.bound.name.slice(0, 60), ...(typeof v.bound.stone === "string" && v.bound.stone.length <= 200 ? { stone: v.bound.stone } : {}) } }
      : {}),
  };
}

/**
 * Who stands with a group's leader, for a party of this size: one enemy for a lone hero, a pair for two, a third for
 * four, a fourth for six. A roaming band's members are picked from its faction's slots by `seed` (sites.ts bandKinds):
 * with none, each slot's first.
 */
export function groupKinds(lead: string, party: number, seed?: string): string[] {
  if (lead === "wolf" || lead === "bandit" || lead === "bear") return bandKinds(lead, party, seed);
  if (lead === "shade" || lead === "bat" || lead === "skeleton" || lead === "slime") return cavernBand(lead as CavernLead, party);
  // A boss stands alone, or with what it brings (its `retinue`). Anything else brings its own kind, or a bandit to hold
  // the line for one that shoots.
  const boss = ENEMIES[lead];
  if (boss?.boss) {
    const more = boss.retinue ? boss.retinue.count[Math.max(0, Math.min(boss.retinue.count.length - 1, party - 1))] : 0;
    return [lead, ...Array.from({ length: more }, () => boss.retinue!.kind)];
  }
  // One that shoots, or a raiders' big one, has one of the raiders' front with it (FACTIONS).
  const pick = slotPick(seed);
  const raider = (i: number) => (lead === "archer" || lead === "brute" ? pick(FACTIONS.raiders.front, i) : lead);
  return [lead, ...(party >= 2 ? [raider(1)] : []), ...(party >= 4 ? [lead] : []), ...(party >= 6 ? [raider(3)] : [])];
}

export interface ZonePlan {
  map: WorldMap;
  start: HexPos;
  /** `id`: what the group is called on the map (a delve keeps its chamber's), else one is made up. */
  /** `bands`: what each would be for a party of one to six (index: the party less one), to grow it by as heroes come (zone.ts growGroups). */
  groups: { id?: string; kinds: string[]; posts: HexPos[]; bands?: string[][] }[];
  /** The groups that carry a key to a locked door (a delve's). */
  keys?: string[];
  /** What lies on the ground from the start, by hex key: the patches a modifier put there, which stay. */
  surfaces?: Record<string, GroundSurface>;
  /** What kind of place it is, and what lies round its land (lay.ts). */
  scene?: { site: string; backdrop: string };
}

/** Everything that can be walked to from `from`: open ground, no step of two levels. */
function walkable(tiles: Map<string, Tile>, grid: HexGrid, from: HexPos): Set<string> {
  const seen = new Set([posKey(from)]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const here = tiles.get(posKey(queue[i]))!;
    for (const n of hexNeighbors(queue[i], grid)) {
      const key = posKey(n);
      const t = tiles.get(key);
      if (seen.has(key) || solid(t) || Math.abs((t!.elev ?? 0) - (here.elev ?? 0)) >= 2) continue;
      seen.add(key);
      queue.push(n);
    }
  }
  return seen;
}

/** Patches of a modifier's ground on a medium map (more on a bigger one), and how many hexes each runs to. */
const HAZARD_PATCHES = 6;
const HAZARD_SIZE: [number, number] = [3, 7];
/** Rounds written on ground that stays: it is never counted down, so the number only has to be above nothing. */
const LASTING_ROUNDS = 99;

/**
 * A map's plan. Anywhere under the sky it is laid out as a site (lay.ts): ragged land with nothing beyond its
 * edge, cliffs and ladders, set pieces, and bands posted by what they do. Open cave floor (a dev map) is still
 * made the old way, below.
 */
export function generateZone(seed: string, asked: ZoneOptions): ZonePlan {
  if (asked.biome !== "caves") return layZone(seed, asked);
  return generateCaveFloor(seed, asked);
}

function generateCaveFloor(seed: string, asked: ZoneOptions): ZonePlan {
  // What the map's modifiers change is changed here, once: a bigger map, more bands, more clutter, more high ground.
  const mods = modsOf(asked);
  const options: ZoneOptions = {
    ...asked,
    size: mods.size ?? asked.size,
    groups: Math.min(6, asked.groups + mods.groups),
    obstacles: Math.min(3, asked.obstacles + mods.obstacles),
    elevation: Math.min(3, asked.elevation + mods.elevation),
  };
  const grid = ZONE_GRIDS[options.size];
  const rng = makeRng(seedFromString(`zone|${seed}`));
  const caves = options.biome === "caves";
  const ground: Biome = caves ? "cave" : "plains";
  const all = allHexesInGrid(grid);
  const col = (p: HexPos) => p.q + Math.floor(p.r / 2);
  const rim = (p: HexPos) => p.r === 0 || p.r === grid.rows - 1 || col(p) === 0 || col(p) === grid.cols - (p.r % 2 === 0 ? 1 : 2);
  const tiles = new Map<string, Tile>(all.map((p) => [posKey(p), { q: p.q, r: p.r, biome: rim(p) ? (caves ? "rock" : "water") : ground, h: 0, elev: 0 }]));
  const inner = all.filter((p) => !rim(p));
  const startRow = Math.floor(grid.rows / 2);
  const start: HexPos = { q: 2 - Math.floor(startRow / 2), r: startRow };
  // Bigger maps get more of everything.
  const scale = (grid.cols * grid.rows) / (22 * 18);
  const count = (n: number) => Math.round(n * scale);

  /** A clump of `size` hexes grown outward from `from`. */
  const clump = (from: HexPos, size: number, dice = rng): HexPos[] => {
    const out = [from];
    const have = new Set([posKey(from)]);
    for (let tries = 0; out.length < size && tries < size * 8; tries++) {
      const next = dice.pick(hexNeighbors(dice.pick(out), grid));
      if (rim(next) || have.has(posKey(next))) continue;
      have.add(posKey(next));
      out.push(next);
    }
    return out;
  };
  const at = (p: HexPos) => tiles.get(posKey(p))!;

  // High ground: hills a level up, some with a crown two levels up in their middle.
  for (let i = 0; i < count([0, 2, 4, 7][options.elevation]); i++) {
    const hill = clump(rng.pick(inner), rng.int(8, 16));
    for (const p of hill) at(p).elev = 1;
    if (rng.chance(0.5 + options.elevation * 0.1)) {
      for (const p of clump(hill[0], rng.int(2, 5))) {
        // Only where the hill is all around it, so the crown is reached from the hill and is a cliff nowhere but at its own edge.
        if (hexNeighbors(p, grid).every((n) => (at(n).elev ?? 0) >= 1)) at(p).elev = 2;
      }
    }
  }
  // Rock: outcrops (or, underground, pillars and walls) that bar the way and block sight.
  for (let i = 0; i < count([0, 3, 6, 10][options.obstacles] + (caves ? 4 : 0)); i++) for (const p of clump(rng.pick(inner), rng.int(2, 5))) at(p).biome = "rock";
  // Thick undergrowth: slow going (map.ts MOVE_COST).
  const woods = options.biome === "woods" ? 8 + options.obstacles * 3 : options.biome === "meadow" ? 3 + options.obstacles * 2 : options.biome === "shore" ? 2 : 0;
  for (let i = 0; i < count(woods); i++) for (const p of clump(rng.pick(inner), rng.int(4, 10))) if (at(p).biome === ground) at(p).biome = "undergrowth";
  // Open water: inlets on a shore, a pond or a pool elsewhere.
  for (let i = 0; i < count(options.biome === "shore" ? 4 : 1); i++) {
    for (const p of clump(rng.pick(inner), rng.int(5, 12))) {
      at(p).biome = "water";
      at(p).elev = 0;
    }
  }
  // The start: open, level ground, so there is room to walk before anything happens.
  for (const p of inner) {
    if (hexDistance(p, start) > options.clear) continue;
    at(p).biome = ground;
    at(p).elev = 0;
  }

  // Where the groups stand: far enough that the open ground is safe, and apart from each other.
  const safe = options.clear + ALERT_RANGE + 3;
  const centres: HexPos[] = [];
  for (let spacing = 8; spacing >= 3 && centres.length < options.groups; spacing--) {
    for (let tries = 0; tries < 200 && centres.length < options.groups; tries++) {
      const p = rng.pick(inner);
      if (solid(at(p)) || hexDistance(p, start) < safe || centres.some((c) => hexDistance(c, p) < spacing)) continue;
      centres.push(p);
    }
  }
  // Anything cut off gets a way cut to it: a level path from the start, straight through whatever was there.
  let open = walkable(tiles, grid, start);
  for (const c of centres) {
    if (open.has(posKey(c))) continue;
    for (const p of [...hexesBetween(start, c), c]) {
      if (rim(p)) continue;
      at(p).biome = ground;
      at(p).elev = 0;
    }
    open = walkable(tiles, grid, start);
  }
  const leads = options.kinds.length > 0 ? options.kinds : BIOME_LEADS[options.biome];
  const taken = new Set<string>();
  const groups = centres.map((c, i) => {
    const lead = options.kinds.length > 0 ? leads[i % leads.length] : rng.pick(leads);
    // Who comes with it is picked from its faction's slots, the same for every size of party; not where the kinds were named.
    const picks = options.kinds.length > 0 ? undefined : `${seed}|band${i}`;
    const kindsAt = (party: number) => {
      const kinds = groupKinds(lead, party, picks);
      // Each group has more than its leader would bring: another of whoever came with it. A boss still stands alone.
      if (!ENEMIES[kinds[0]]?.boss && kinds[0] !== "dummy") for (let n = 0; n < GROUP_EXTRAS + mods.extras; n++) kinds.push(kinds[kinds.length - 1]);
      return kinds;
    };
    const kinds = kindsAt(options.party);
    // Round its centre, spread out where the ground allows.
    const posts = spreadPosts(
      inner.filter((p) => hexDistance(p, c) <= 3 && open.has(posKey(p)) && !taken.has(posKey(p))).sort((a, b) => hexDistance(a, c) - hexDistance(b, c) || a.q - b.q || a.r - b.r),
      kinds.length,
    );
    for (const p of posts) taken.add(posKey(p));
    return { kinds: kinds.slice(0, posts.length), posts, bands: PARTY_SIZES.map(kindsAt) };
  });

  // Heights for the eye: a level is a clear step up.
  for (const t of tiles.values()) t.h = t.biome === "water" ? BASE_HEIGHT.water : BASE_HEIGHT[t.biome] + (t.elev ?? 0) * 0.42 + rng.next() * 0.05;
  // The climate the place lies in: the same ground, painted and grown over to suit. (Not under the earth: a cave is a cave.)
  if (options.clime && !caves) for (const t of tiles.values()) t.clime = options.clime;
  // Ground that stays, from a modifier: patches of it on open ground, clear of the start and of where anyone stands
  // (an enemy left standing in fire would burn down before the party arrived). Its own dice, so a map with none
  // is the map it always was.
  let surfaces: Record<string, GroundSurface> | undefined;
  if (mods.hazard) {
    const dice = makeRng(seedFromString(`ground|${seed}`));
    const posts = groups.flatMap((g) => g.posts);
    const fits = (p: HexPos) => !rim(p) && !solid(at(p)) && at(p).biome !== "water" && hexDistance(p, start) > options.clear + 1 && !posts.some((post) => hexDistance(post, p) <= 1);
    surfaces = {};
    for (let i = 0; i < count(HAZARD_PATCHES * mods.patches); i++) {
      for (const p of clump(dice.pick(inner), dice.int(HAZARD_SIZE[0], HAZARD_SIZE[1]), dice)) {
        if (fits(p)) surfaces[posKey(p)] = { kind: mods.hazard, rounds: LASTING_ROUNDS, by: null, lasting: true };
      }
    }
  }
  return { map: { grid, tiles: [...tiles.values()], pois: [] }, start, groups: groups.filter((g) => g.kinds.length > 0), ...(surfaces ? { surfaces } : {}) };
}

/** A free hex to stand on at or near `near`: the nearest one nobody is on. */
export function freeHexNear(map: WorldMap, near: HexPos, taken: (pos: HexPos) => boolean, tileOf: (pos: HexPos) => Tile | undefined): HexPos | null {
  const seen = new Set([posKey(near)]);
  const queue = [near];
  for (let i = 0; i < queue.length && i < 200; i++) {
    const p = queue[i];
    if (!solid(tileOf(p)) && !taken(p)) return p;
    for (const n of hexNeighbors(p, map.grid)) {
      if (seen.has(posKey(n))) continue;
      seen.add(posKey(n));
      queue.push(n);
    }
  }
  return null;
}
