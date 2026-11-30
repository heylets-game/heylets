// The way a boat sails over the atlas's water: round the islands, never over them.
//
// The atlas is an ocean with an island for every place (atlasMap.ts), and a route on the chart runs from one place's
// middle to the next, straight across whatever lies between: along it a boat would sail over land. `seaWay` finds
// the way over water instead, on the hexes of the world, and `smoothWay` takes the zigzag of hexes out of it. Both
// are pure: whoever calls them says which hexes are water (the client's ground for what the cloud has lifted from,
// `atlasGround` for the rest), so the same functions serve any boat, the crew's ship or its ferry.

import { hexDistance, posKey, type HexPos } from "@gantt-quest/core";

/** The six hexes round a hex. */
const AROUND: readonly HexPos[] = [
  { q: 1, r: 0 },
  { q: 1, r: -1 },
  { q: 0, r: -1 },
  { q: -1, r: 0 },
  { q: -1, r: 1 },
  { q: 0, r: 1 },
];

/** Whether a hex is water a boat can sail. */
export type IsWater = (hex: HexPos) => boolean;

/** How much dearer a step into water that touches land is than one into open water: a boat keeps off the shore where it can. */
const SHORE_COST = 1.5;
/** How many hexes a search looks at, at the most: a way is never sought across more water than this. */
const MAX_LOOKED_AT = 20000;

/** Open water: a water hex with water all round it. */
const open = (isWater: IsWater, hex: HexPos): boolean => isWater(hex) && AROUND.every((d) => isWater({ q: hex.q + d.q, r: hex.r + d.r }));

/** A binary min-heap, keyed by a number. */
class Heap<T> {
  private items: { key: number; item: T }[] = [];
  get size(): number {
    return this.items.length;
  }
  push(item: T, key: number) {
    const a = this.items;
    a.push({ key, item });
    for (let i = a.length - 1; i > 0; ) {
      const up = (i - 1) >> 1;
      if (a[up].key <= a[i].key) break;
      [a[up], a[i]] = [a[i], a[up]];
      i = up;
    }
  }
  pop(): T | undefined {
    const a = this.items;
    if (a.length === 0) return undefined;
    const top = a[0];
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      for (let i = 0; ; ) {
        const l = i * 2 + 1, r = l + 1;
        let low = i;
        if (l < a.length && a[l].key < a[low].key) low = l;
        if (r < a.length && a[r].key < a[low].key) low = r;
        if (low === i) break;
        [a[low], a[i]] = [a[i], a[low]];
        i = low;
      }
    }
    return top.item;
  }
}

/**
 * The way over water from `from` toward `to`, hex by hex, `from` first. If `to` is water and can be sailed to, it
 * is where the way ends; if it is land (an island's middle, where a place stands), the way ends at the water nearest
 * it that can be sailed to, the coast. Never a step onto land. `room` is how far past the straight way's length the
 * search may wander looking for the way round (hexes). Null if `from` is not water.
 */
export function seaWay(isWater: IsWater, from: HexPos, to: HexPos, room = 24): HexPos[] | null {
  if (!isWater(from)) return null;
  const span = hexDistance(from, to) + room;
  const cost = new Map<string, number>([[posKey(from), 0]]);
  const prev = new Map<string, HexPos>();
  const seen = new Map<string, HexPos>([[posKey(from), from]]);
  const heap = new Heap<HexPos>();
  heap.push(from, 0);
  const done = new Set<string>();
  let looked = 0;
  for (let at = heap.pop(); at && looked < MAX_LOOKED_AT; at = heap.pop()) {
    const here = posKey(at);
    if (done.has(here)) continue;
    done.add(here);
    looked++;
    // Sailing to water itself: the first time it is reached is the cheapest.
    if (here === posKey(to)) break;
    for (const d of AROUND) {
      const next = { q: at.q + d.q, r: at.r + d.r };
      const key = posKey(next);
      if (done.has(key) || hexDistance(next, from) > span || !isWater(next)) continue;
      const step = cost.get(here)! + (open(isWater, next) ? 1 : 1 + SHORE_COST);
      if (step < (cost.get(key) ?? Infinity)) {
        cost.set(key, step);
        prev.set(key, at);
        seen.set(key, next);
        // Toward where it is going, a little: the search leans that way without ever being wrong about the cheapest.
        heap.push(next, step + hexDistance(next, to) * 0.5);
      }
    }
  }
  // Where the way ends: the water nearest `to`, and of that the one dearest to reach last.
  let best = from;
  for (const hex of done.has(posKey(to)) ? [to] : [...seen.values()].filter((h) => done.has(posKey(h)))) {
    const near = hexDistance(hex, to) - hexDistance(best, to);
    if (near < 0 || (near === 0 && cost.get(posKey(hex))! < cost.get(posKey(best))!)) best = hex;
  }
  const way: HexPos[] = [best];
  for (let at = best; prev.has(posKey(at)); ) {
    at = prev.get(posKey(at))!;
    way.unshift(at);
  }
  return way;
}

/** The hex a point `t` of the way (0 to 1) from `a` to `b` lies in, as a boat sailing a straight line there is over. */
function lineHex(a: HexPos, b: HexPos, t: number): HexPos {
  const fq = a.q + (b.q - a.q) * t;
  const fr = a.r + (b.r - a.r) * t;
  const fs = -fq - fr;
  let q = Math.round(fq), r = Math.round(fr);
  const s = Math.round(fs);
  const dq = Math.abs(q - fq), dr = Math.abs(r - fr), ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return { q, r };
}

/** Whether a boat could sail straight from `a` to `b` over open water: every hex on the line has water all round it (the ends need not). */
function straight(isWater: IsWater, a: HexPos, b: HexPos): boolean {
  const steps = Math.max(1, hexDistance(a, b) * 3);
  for (let i = 1; i < steps; i++) if (!open(isWater, lineHex(a, b, i / steps))) return false;
  return true;
}

/**
 * A way (from `seaWay`) with the zigzag taken out: only the hexes where it has to turn, so that a boat sails straight
 * wherever it can over open water, and round a coast only where it must.
 */
export function smoothWay(isWater: IsWater, way: readonly HexPos[]): HexPos[] {
  if (way.length < 3) return [...way];
  const out = [way[0]];
  for (let i = 0; i < way.length - 1; ) {
    let j = way.length - 1;
    while (j > i + 1 && !straight(isWater, way[i], way[j])) j--;
    out.push(way[j]);
    i = j;
  }
  return out;
}
