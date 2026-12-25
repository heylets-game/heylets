// What stands on the ground by its kind: trees on forest, the thickets and boulder heaps that cannot be walked through, the
// boulders that bound the Harbor, an old oak here and there. The same for the same map, every time (hexes.ts `noise`).
// Where each goes is all that is worked out here; Woods (woods.ts) draws them.
import * as THREE from "three";
import { type Clime, HARBOR_HEART_AT, HEX_DIRS, type Tile } from "@heylets/world";
import type { RenderState } from "../WorldRenderer";
import { type TreeSpot, type BoulderSpot, tintOf, OAK_SHAPES } from "../woods";
import { key, tileTop, noise } from "./hexes";
import { hexToWorld, SQRT3 } from "../places/placing";
import { dryPatch } from "../ambience";
import { hexDistance } from "@heylets/core";

/** What a tree's own colours are multiplied by in a climate: rimed with frost, dark with wet, charred. */
const TREE_TINT: Partial<Record<Clime, THREE.Color>> = { frost: new THREE.Color(1.22, 1.5, 1.72), mire: new THREE.Color(0.72, 0.82, 0.6), ash: new THREE.Color(0.42, 0.38, 0.4), dunes: new THREE.Color(1.15, 1.0, 0.78) };
/** How much of a greenwood's trees stand in a climate's woods. */
const TREE_SHARE: Partial<Record<Clime, number>> = { dunes: 0.3, ash: 0.5, mire: 0.75 };
/** What a loose stone's own colour is multiplied by in a climate: the stone there is not the greenwood's grey. */
const ROCK_TINT: Partial<Record<Clime, THREE.Color>> = { frost: new THREE.Color(1.3, 1.36, 1.46), dunes: new THREE.Color(1.3, 0.8, 0.55), mire: new THREE.Color(0.74, 0.74, 0.6), ash: new THREE.Color(0.44, 0.41, 0.47) };

/**
 * Where a map's trees and boulders stand. POI hexes stay clear. Rocks on open hills, grass and waves come from the
 * ambience. `sodden`: a wet, walled port (the Harbor's boulders are its bounds); `middle`: of its land; `fittings`: what
 * else has been stood on it (a lamp post, a bench), which no tree grows up through.
 */
export function planting(state: Pick<RenderState, "code" | "map" | "far">, o: { sodden: boolean; middle: { x: number; z: number }; fittings: readonly { x: number; z: number }[] }): { trees: TreeSpot[]; boulders: BoulderSpot[] } {
  const { tiles } = state.map;
  const harbor = state.code === "harbor";
  const byKey = new Map(tiles.map((t) => [key(t), t]));
  const poiKeys = new Set(state.map.pois.map((p) => key(p.pos)));
  const trees: TreeSpot[] = [];
  const boulders: BoulderSpot[] = [];
  const setOaks = tiles.filter((t) => t.blocker === "oak");
  for (const t of tiles) {
    // Nor where something stands on a zone's hex (a wall, a pillar: see zoneScenery.ts).
    if (poiKeys.has(key(t)) || t.prop) continue;
    const { x, z } = hexToWorld(t);
    const top = tileTop(t);
    const n = (salt: number) => noise(t.q, t.r, salt);
    // What grows is the climate's own: rimed pines in the frost, dead wood in the dunes and the ashlands (and half the mire's).
    const clime = t.clime;
    const tree = (dx: number, dz: number, size: number, salt: number, pine = n(salt + 1) < 0.68) => {
      const tint = tintOf(n(salt + 3), n(salt + 4));
      if (clime && TREE_TINT[clime]) tint.multiply(TREE_TINT[clime]!);
      const dead = clime === "dunes" || clime === "ash" || (clime === "mire" && n(salt + 5) < 0.45);
      trees.push({
        x: x + dx, y: top, z: z + dz, yaw: n(salt + 2) * Math.PI * 2, tint,
        size: dead ? size * 1.2 : size,
        kind: dead ? "snag" : pine || clime === "frost" ? "pine" : "broad",
        ...(dead ? { shape: Math.floor(n(salt + 6) * OAK_SHAPES * 0.999) } : {}),
      });
    };
    const rock = (dx: number, dz: number, size: number, tall: number, salt: number) => {
      const tint = tintOf(n(salt + 3), n(salt + 4));
      if (t.clime && ROCK_TINT[t.clime]) tint.multiply(ROCK_TINT[t.clime]!);
      boulders.push({ x: x + dx, y: top, z: z + dz, size, tall, yaw: n(salt) * Math.PI * 2, tilt: (n(salt + 1) - 0.5) * 0.5, shape: Math.floor(n(salt + 2) * 3.99), tint });
    };
    if (state.far) {
      // A small world: little trees in clumps, thick in the forest and one or two out on the grass, and
      // a few stones where the map has heaped boulders. (Its hills' peaks are the ambience's.)
      const clump = (count: number, least: number, more: number, salt: number) => {
        const turn = n(salt) * Math.PI * 2;
        for (let i = 0; i < count; i++) {
          const a = turn + (i / count) * Math.PI * 2 + (n(salt + 10 + i) - 0.5) * 1.5;
          const d = i === 0 ? n(salt + 20) * 0.2 : 0.3 + n(salt + 20 + i) * 0.46;
          tree(Math.sin(a) * d, Math.cos(a) * d * 0.92, least + n(salt + 30 + i) * more, salt + 40 + i * 5);
        }
      };
      const share = (clime && TREE_SHARE[clime]) || 1;
      // Deep in the woods the trees stand taller and closer; out on the grass, one or two.
      const deep = n(905) > 0.62;
      if (t.biome === "forest") clump(Math.max(1, Math.round((5 + Math.floor(n(900) * 2.99) + (deep ? 2 : 0)) * share)), deep ? 0.34 : 0.26, 0.2, 901);
      else if (t.biome === "plains" && n(960) < 0.16 * share) clump(1 + Math.floor(n(961) * 1.99), 0.22, 0.14, 962);
      if (t.blocker === "boulders") for (let i = 0; i < 3; i++) rock((n(980 + i) - 0.5) * 0.9, (n(984 + i) - 0.5) * 0.8, 0.2 + n(988 + i) * 0.12, 0.3 + n(992 + i) * 0.25, 996 + i * 5);
      // Here and there on open ground, a ring of standing stones: someone was here before the crew.
      else if (t.biome === "plains" && n(1060) < 0.014) {
        const turn = n(1061) * Math.PI * 2;
        for (let i = 0; i < 6; i++) {
          if (i === 4 && n(1062) < 0.5) continue;
          const a = turn + (i / 6) * Math.PI * 2;
          rock(Math.sin(a) * 0.5, Math.cos(a) * 0.46, 0.085, 0.34 + n(1064 + i) * 0.2, 1070 + i * 5);
        }
      }
      // A stone or two lying about on open ground: more of them where little grows.
      else if ((t.biome === "plains" || t.biome === "sand") && top > 0.45 && n(1020) < (clime === "dunes" || clime === "ash" ? 0.34 : 0.1)) {
        for (let i = 0; i < 1 + Math.floor(n(1021) * 1.99); i++) rock((n(1024 + i) - 0.5) * 1.1, (n(1028 + i) - 0.5) * 1.0, 0.09 + n(1032 + i) * 0.1, 0.1 + n(1036 + i) * 0.14, 1040 + i * 5);
      }
      continue;
    }
    if (t.blocker === "trees") {
      // A thicket: a ring of big old trees round one in the middle, and brush between their feet.
      const ring = 5 + Math.floor(n(100) * 2.99);
      const turn = n(101) * Math.PI * 2;
      for (let i = 0; i < ring; i++) {
        const a = turn + (i / ring) * Math.PI * 2 + (n(110 + i) - 0.5) * 0.6;
        const d = 0.5 + n(120 + i) * 0.22;
        tree(Math.sin(a) * d, Math.cos(a) * d * 0.95, 1.15 + n(130 + i) * 0.55, 140 + i * 5);
      }
      tree((n(102) - 0.5) * 0.2, (n(103) - 0.5) * 0.2, 1.6 + n(104) * 0.4, 190);
      for (let i = 0; i < 3; i++) {
        const a = turn + ((i + 0.5) / 3) * Math.PI * 2;
        tree(Math.sin(a) * 0.3, Math.cos(a) * 0.3, 0.42 + n(200 + i) * 0.2, 210 + i * 5, false);
      }
    } else if (t.blocker === "oak") {
      // One great old oak, set down by the map (the Harbor's, on its hill): in the middle of its hex, which
      // nobody can walk onto, the broadest of the oaks and bigger than any that grows wild.
      trees.push({ x, y: top, z, size: 3.7, kind: "oak", shape: 0, yaw: n(810) * Math.PI * 2, tint: tintOf(0.6, 0.55) });
    } else if (t.blocker === "boulders") {
      // A heap of boulders: one big one, a second leaning on it, and a few smaller round their feet.
      const turn = n(300) * Math.PI * 2;
      rock(Math.sin(turn) * 0.12, Math.cos(turn) * 0.12, 0.6 + n(301) * 0.15, 0.75 + n(302) * 0.35, 310);
      rock(Math.sin(turn + 2.4) * 0.45, Math.cos(turn + 2.4) * 0.42, 0.4 + n(303) * 0.12, 0.5 + n(304) * 0.3, 320);
      const small = 2 + Math.floor(n(305) * 2.99);
      for (let i = 0; i < small; i++) {
        const a = turn + 3.6 + i * 1.3 + n(330 + i) * 0.5;
        const d = 0.55 + n(340 + i) * 0.2;
        rock(Math.sin(a) * d, Math.cos(a) * d * 0.9, 0.16 + n(350 + i) * 0.14, 0.18 + n(360 + i) * 0.16, 370 + i * 5);
      }
    } else if (t.biome === "undergrowth") {
      // Thick undergrowth: bushes and ferns crowded over the hex, nothing taller than a hero's waist.
      const brush = (kind: "bush" | "fern", dx: number, dz: number, size: number, salt: number) => {
        const tint = tintOf(n(salt + 3), n(salt + 4));
        if (clime && TREE_TINT[clime]) tint.multiply(TREE_TINT[clime]!);
        trees.push({ x: x + dx, y: top, z: z + dz, yaw: n(salt + 2) * Math.PI * 2, tint, size, kind });
      };
      const turn = n(420) * Math.PI * 2;
      const bushes = 3 + Math.floor(n(421) * 1.99);
      for (let i = 0; i < bushes; i++) {
        const a = turn + (i / bushes) * Math.PI * 2 + (n(430 + i) - 0.5) * 0.7;
        const d = 0.38 + n(440 + i) * 0.26;
        brush("bush", Math.sin(a) * d, Math.cos(a) * d * 0.92, 0.42 + n(450 + i) * 0.2, 460 + i * 5);
      }
      const ferns = 4 + Math.floor(n(422) * 2.99);
      for (let i = 0; i < ferns; i++) {
        const a = turn + ((i + 0.5) / ferns) * Math.PI * 2 + (n(500 + i) - 0.5) * 0.8;
        const d = i === 0 ? n(510) * 0.15 : 0.2 + n(510 + i) * 0.5;
        brush("fern", Math.sin(a) * d, Math.cos(a) * d * 0.92, 0.48 + n(520 + i) * 0.22, 530 + i * 5);
      }
    } else if (t.biome === "forest") {
      // Open woods: two trees, room to walk between.
      for (let i = 0; i < 2; i++) tree((n(i + 3) - 0.5) * 0.9, (n(i + 7) - 0.5) * 0.8 - 0.1, 0.72 + n(i) * 0.45, 400 + i * 5);
    } else if (t.biome === "rampart" && !t.built) {
      // The Harbor's bounds: great boulders shoulder to shoulder along the rim, so the hexes join into one
      // line round the island. They run across the way out from the island's middle; here and there the
      // line has slumped, and those stones sit lower. Smaller ones have rolled down on the inland side.
      // (The Harbor's wall curves round the middle of the town's own island, not the middle of all its land:
      // the housing island lies off to one side.)
      const heart = harbor ? { x: SQRT3 * HARBOR_HEART_AT.col, z: 1.5 * HARBOR_HEART_AT.row } : o.middle;
      const ox = x - heart.x, oz = z - heart.z;
      const out = Math.hypot(ox, oz) || 1;
      const ax = -oz / out, az = ox / out;
      const inx = -ox / out, inz = -oz / out;
      const slumped = n(500) < 0.3 ? 0.72 : 1;
      for (let i = 0; i < 3; i++) {
        const along = (i - 1) * 0.56 + (n(510 + i) - 0.5) * 0.14;
        const back = (n(520 + i) - 0.5) * 0.18;
        const size = (0.42 + n(530 + i) * 0.14) * (i === 1 ? 1.08 : 1);
        rock(ax * along + inx * back, az * along + inz * back, size, (0.9 + n(540 + i) * 0.45) * slumped, 550 + i * 5);
      }
      const small = 1 + Math.floor(n(580) * 2.99);
      for (let i = 0; i < small; i++) {
        const along = (n(590 + i) - 0.5) * 1.3;
        const d = 0.42 + n(600 + i) * 0.2;
        rock(ax * along + inx * d, az * along + inz * d, 0.14 + n(610 + i) * 0.12, 0.16 + n(620 + i) * 0.14, 630 + i * 5);
      }
    } else if (o.sodden && t.biome === "hills") {
      // A gap in the Harbor's line of boulders: a few stones tumbled across it.
      const turn = n(700) * Math.PI * 2;
      const count = 2 + Math.floor(n(701) * 2.99);
      for (let i = 0; i < count; i++) {
        const a = turn + (i / count) * Math.PI * 2 + (n(710 + i) - 0.5) * 0.8;
        const d = i === 0 ? 0.1 : 0.4 + n(720 + i) * 0.25;
        rock(Math.sin(a) * d, Math.cos(a) * d * 0.9, (i === 0 ? 0.3 : 0.16) + n(730 + i) * 0.12, (i === 0 ? 0.4 : 0.2) + n(740 + i) * 0.16, 750 + i * 5);
      }
    } else if (t.biome === "plains" && !t.built && !t.path) {
      // An old oak, here and there in the open grass; where the grass has died, more often, and dead: a snag.
      // Too stout to walk through or push aside, it stands toward a corner of its hex, where three hexes meet
      // and nobody stands, and only where that corner is open ground: nothing built or to be used on the three
      // hexes that meet there, nor on any hex beside them.
      // (No oak keeps its leaves in the dunes or the ashlands, and few stand in the frost: there it is a snag.)
      const dry = dryPatch(t, x, z) >= 0 || clime === "dunes" || clime === "ash" || clime === "frost";
      if (n(800) >= (dry ? 0.45 : 0.2) * (clime === "frost" || clime === "dunes" ? 0.4 : 1)) continue;
      // Where the map has set an oak down, it stands alone: no wild one within a few hexes of it.
      if (setOaks.some((o) => hexDistance(o, t) <= 5)) continue;
      const corner = Math.floor(n(801) * 5.99);
      const beside = [HEX_DIRS[corner], HEX_DIRS[(corner + 1) % 6]].map((d) => byKey.get(key({ q: t.q + d.q, r: t.r + d.r })));
      if (beside.some((b) => !b || b.biome === "water" || b.biome === "dock" || b.path)) continue;
      // (In the Harbor none stands at the edge of a paved lane either: the streets are kept clear.)
      if (harbor && beside.some((b) => b!.biome === "cobble")) continue;
      const taken = (h: Tile | undefined) => !!h && (!!h.built || !!h.blocker || poiKeys.has(key(h)));
      if ([t, ...beside].some((h) => taken(h) || HEX_DIRS.some((d) => taken(byKey.get(key({ q: h!.q + d.q, r: h!.r + d.r })))))) continue;
      const a = ((-30 + 60 * corner) * Math.PI) / 180;
      const ox = x + Math.cos(a) * 0.8, oz = z + Math.sin(a) * 0.8;
      // Old trees keep their distance: none within a couple of hexes of another, so their crowns do not run together.
      if (trees.some((o) => (o.kind === "oak" || o.kind === "snag") && Math.hypot(o.x - ox, o.z - oz) < 3.6)) continue;
      // Nor does one grow up through a lamp post or a bench.
      if (o.fittings.some((s) => Math.hypot(s.x - ox, s.z - oz) < 1.5)) continue;
      trees.push({
        x: ox,
        y: top,
        z: oz,
        size: dry ? 2.3 + n(802) * 0.6 : 2.7 + n(802) * 0.7,
        kind: dry ? "snag" : "oak",
        shape: Math.floor(n(803) * OAK_SHAPES * 0.999),
        yaw: n(804) * Math.PI * 2,
        tint: tintOf(n(805), n(806)),
      });
    }
  }
  return { trees, boulders };
}
