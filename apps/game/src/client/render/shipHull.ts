// A sailing ship's hull and rig, drawn low-poly from her deck (a ShipDef's
// `deck`: columns across, rows from stern to bow). Both of the places a
// crew's ship is seen are drawn by this one builder, so she is the same
// vessel in each:
//
//   at sea        (zone/Voyage.tsx) the map's own floor is her deck: the
//                 hull is built round it, a hex to the unit, with the deck
//                 left open for the tiles to show through (`open`)
//   at her pier   (ship.ts) the whole ship, decked, scaled down to the
//                 Harbor, and on the slipway her hull part built
//
// Everything is worked out from the deck. The walkable deck is a rectangle
// as wide as its columns and as long as its rows (laid square-edged:
// roomedges.ts); round it the hull's sides stand a little proud as a
// bulwark with a rail along the top, curving ahead of the deck to a pointed
// bow under a raised forecastle and running back past it to a square
// transom. A longer deck steps more masts (one on a Sloop, two on a Brig,
// three on a Galleon), and every ship has a raised deck aft over her last
// rows (the rules' QUARTERDECK, walked on at sea), running back over her
// stern. A one-master is rigged fore-and-aft (a
// gaff mainsail and a jib), a bigger ship square-rigged, with a gaff sail on
// her mizzen when she has three masts. So a ship added to the catalogue is
// drawn without a line being written here.
//
// Her frame: bow toward +z, the middle of her walkable deck on her origin
// in x and z, and her waterline at y = 0. Her lines are smooth curves
// (monotone cubics, so they never bulge past what they are given) through
// a few control stations, sampled finely along her length.

import * as THREE from "three";
import { BOW_LINES, QUARTERDECK, shipPlan, sternWidth } from "@gantt-quest/world";
import { foldByLook } from "./places/kit";
import { BOAT_PAINT, beam } from "./rowboat";

const SQRT3 = Math.sqrt(3);

/** Everything a hull is built to, in her own frame (see the file's head). Made by `hullSpec` from a deck. */
export interface HullSpec {
  /** The walkable deck: half its width, its after and fore ends, and its height over the water. */
  deck: { half: number; aft: number; fore: number; y: number };
  /** How far her side stands outboard of the deck's edge; how far her transom lies astern of the deck, and her stem ahead of it. */
  side: number;
  stern: number;
  bow: number;
  /** How high her rail stands over the deck amidships. */
  bulwark: number;
  /** How far her forecastle (over the bow) and her raised deck aft stand over the main deck: 0 for none. */
  forecastle: number;
  poop: number;
  /** Where her raised deck aft begins (z): its break, between the main deck's last row and the raised deck's first. */
  quarter: number;
  /** How deep her keel lies under the water amidships. */
  draft: number;
  /** Where each mast is stepped (z), aft first; and the tallest one's height over the deck. */
  masts: number[];
  tall: number;
  /** The size small things are made to (rails, spars, planks): 1 at sea, where a hex is a unit to its corner. */
  unit: number;
}

/** How a deck is turned into a hull: how big a hex is drawn (`plan`), how far over the water the deck lies, and how heights scale (`rise`, the plan unless said). */
export interface HullScale {
  plan: number;
  freeboard: number;
  rise?: number;
}

/** A row of hexes is this far from the next, and a hex this wide, at a unit to its corner. */
const ROW_STEP = 1.5;
const HEX_WIDE = SQRT3;

/**
 * A hull built round a deck of `cols` by `rows` hexes. The deck is the shape the map lays it (laid square-edged, as
 * roomedges.ts squares it): its rows staggered half a hex, so it is half a hex wider than its columns, and half a
 * row longer at each end than its first and last rows' middles.
 */
export function hullSpec(deck: { cols: number; rows: number }, scale: HullScale): HullSpec {
  const k = scale.plan;
  const rise = scale.rise ?? k;
  // Her plan is the rules' own (voyage.ts shipPlan, in hexes of her frame), so what strikes her drawn side strikes
  // her: a hex's step is HEX_WIDE world units at this scale.
  const plan = shipPlan(deck);
  const unit = HEX_WIDE * k;
  const half = plan.half * unit;
  const length = plan.deckHalf * 2 * unit;
  // A mast for every two rows of deck past six: one on a Sloop, two on a Brig, three on a Galleon.
  const count = plan.masts;
  // Each mast is stepped on the centre line between two rows, as far from every hex's middle as the deck allows,
  // so whoever stands on a hex beside it stands clear of it. Rows are counted from the bow.
  const fore = length / 2;
  const between = (i: number) => fore - ROW_STEP * k - (i + 0.5) * ROW_STEP * k;
  const first = count === 1 ? Math.floor(deck.rows * 0.3) : Math.round(deck.rows * 0.22);
  // (Forward of her raised deck aft, a row clear of its break.)
  const last = Math.min(Math.round(deck.rows * 0.7), deck.rows - plan.quarter - 2);
  const masts: number[] = [];
  for (let m = 0; m < count; m++) masts.push(between(count === 1 ? first : Math.round(first + ((last - first) * m) / (count - 1))));
  masts.sort((a, b) => a - b);
  const stern = plan.stern * unit;
  const bow = plan.bow * unit;
  return {
    deck: { half, aft: -length / 2, fore, y: scale.freeboard },
    side: plan.side * unit,
    stern,
    bow,
    bulwark: 0.55 * rise,
    forecastle: 0.32 * rise,
    // As high over the main deck as the map draws its raised rows (a tile's top is 1.1 to each of its `h`).
    poop: QUARTERDECK.rise * 1.1 * rise,
    quarter: -length / 2 + (0.75 + 1.5 * plan.quarter) * k,
    draft: 1.5 * k,
    masts,
    tall: (length + bow + stern) * 0.7 + (count - 1) * 0.6 * k,
    unit: k,
  };
}

/** A smooth curve through points (x ascending) that never overshoots them: Fritsch and Carlson's monotone cubic. */
function smooth(xs: number[], ys: number[]): (x: number) => number {
  const n = xs.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m: number[] = [d[0]];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (3 * (xs[i + 1] - xs[i - 1])) / ((2 * xs[i + 1] - xs[i] - xs[i - 1]) / d[i - 1] + (xs[i + 1] + xs[i] - 2 * xs[i - 1]) / d[i]));
  m.push(d[n - 2]);
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Her lines at one place along her: how wide at the rail, how high the rail, how deep the keel, and the deck she has there. */
export interface Station {
  z: number;
  half: number;
  top: number;
  keel: number;
  level: number;
  /**
   * How full she is under the water here, as a share of her breadth at the waterline: 1 amidships, falling away
   * toward her stern (her run, up to the sternpost) and her forefoot, so below the water she is a ship's shape and
   * not a box. The deeper, the more of it (section).
   */
  run: number;
}

/** Her lines as curves of z, and the stations they are drawn through. */
export interface Lines {
  spec: HullSpec;
  /** Her transom and her stem. */
  aft: number;
  fore: number;
  /** Her widest. */
  beam: number;
  at(z: number): Station;
  stations: Station[];
  /** How far out her side is at height y (over the waterline), at z: for whatever lies against it (the bow wave). */
  sideAt(z: number, y: number): number;
}

/**
 * The shape of her side, from the rail down to the keel: how far out (a share of her half-width there) at each mark.
 * Her side stands near upright to the wale, then turns in through the waterline (the boot-top) and on round under
 * her, so the turn of her bilge shows above the water.
 */
const OUT = { rail: 0.95, cap: 0.96, wale: 1.02, plank: 1, turn: 0.985, boot: 0.955, under: 0.915 } as const;
/**
 * Her bottom, from just under the waterline to the keel: a round bilge, turning in steadily all the way down (never a
 * straight wall), sampled in BILGE.steps; `fall` how soon it turns in and `round` how full it stays.
 */
const BILGE = { steps: 7, fall: 1, round: 0.5 } as const;
/**
 * How she fines away under the water toward her ends (Station.run): to `post` of her breadth at the sternpost,
 * over the last `aft` (in hexes' units) of her length astern of her deck's end and forward of it; and to `forefoot`
 * at her stem (her bow is fine already: this is how much finer still below).
 */
const UNDERWATER = { post: 0.12, aft: 2.4, forefoot: 0.5 } as const;

export function hullLines(spec: HullSpec): Lines {
  const { deck, unit } = spec;
  const B = deck.half + spec.side;
  const aft = deck.aft - spec.stern;
  const fore = deck.fore + spec.bow;
  const masts = spec.masts.length;
  // Through the rules' own lines (voyage.ts BOW_LINES, sternWidth), so her drawn outline is the one rocks meet.
  const sternAt = sternWidth(masts);
  const half = smooth(
    [aft, deck.aft, 0, ...BOW_LINES.map(([f]) => deck.fore + spec.bow * f)],
    [B * sternAt.transom, B * sternAt.deck, B, ...BOW_LINES.map(([, w]) => B * w)],
  );
  const poopTop = deck.y + spec.poop;
  const castle = deck.y + spec.forecastle;
  const top = smooth(
    [aft, spec.quarter, spec.quarter + 1.2 * unit, 0, deck.fore - 1.2 * unit, deck.fore, fore],
    [poopTop + spec.bulwark * 1.25, poopTop + spec.bulwark, deck.y + spec.bulwark * (spec.poop ? 1.15 : 1.04), deck.y + spec.bulwark, deck.y + spec.bulwark * 1.04, castle + spec.bulwark * 0.95, castle + spec.bulwark * 1.75],
  );
  const d = spec.draft;
  // Her keel has rocker, as a ship's does: deepest amidships, sweeping up forward into her stem and aft to a short
  // sternpost under her counter, so her stern overhangs the water rather than standing in it.
  const keel = smooth([aft, deck.aft, 0, deck.fore, deck.fore + spec.bow * 0.5, fore], [-0.08 * d, -0.5 * d, -d, -0.78 * d, -0.38 * d, -0.02 * d]);
  const level = (z: number) => (z < spec.quarter - 1e-6 ? poopTop : z > deck.fore + 1e-6 ? castle : deck.y);
  // Under the water she fines away to her sternpost aft and her forefoot forward (UNDERWATER).
  const run = smooth([aft, deck.aft + UNDERWATER.aft * unit, 0, deck.fore, fore], [UNDERWATER.post, 1, 1, 1, UNDERWATER.forefoot]);
  const at = (z: number): Station => ({ z, half: Math.max(0, half(z)), top: top(z), keel: keel(z), level: level(z), run: Math.max(0.05, run(z)) });
  // Finely along her, and exactly at the deck's ends, where the raised decks begin.
  const zs = new Set<number>([deck.aft, spec.quarter, deck.fore]);
  const n = Math.max(24, Math.round((fore - aft) / (0.45 * unit)));
  for (let i = 0; i <= n; i++) zs.add(aft + ((fore - aft) * i) / n);
  const stations = [...zs].sort((a, b) => a - b).map(at);
  const sideAt = (z: number, y: number) => {
    const ring = section(at(z), spec);
    for (let i = 0; i < ring.length - 1; i++) {
      const [a, b] = [ring[i], ring[i + 1]];
      if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
    }
    return 0;
  };
  return { spec, aft, fore, beam: B, at, stations, sideAt };
}

/**
 * One side of her section at a station, from the rail down to the keel ([x, y], x outboard): the rail's cap, two
 * strakes of bulwark, the wale along the deck's edge, two strakes of topside, the dark boot-top at the waterline,
 * and the bottom turning in to the keel.
 */
function section(s: Station, spec: HullSpec): [number, number][] {
  const u = spec.unit;
  const w = s.half;
  const capBelow = s.top - 0.07 * u;
  const waleTop = Math.min(capBelow - 0.04 * u, s.level + 0.06 * u);
  const waleBottom = Math.min(waleTop - 0.05 * u, spec.deck.y - 0.07 * u);
  const bootTop = Math.min(waleBottom - 0.03 * u, 0.05 * u);
  const bootBottom = -0.05 * u;
  return [
    [w * OUT.rail, s.top],
    [w * OUT.cap, capBelow],
    [w * OUT.plank, (capBelow + waleTop) / 2],
    [w * OUT.plank, waleTop],
    [w * OUT.wale, (waleTop + waleBottom) / 2],
    [w * OUT.plank, waleBottom],
    [w * OUT.turn, waleBottom + (bootTop - waleBottom) * 0.6],
    [w * OUT.boot, bootTop],
    [w * OUT.under, bootBottom],
    ...Array.from({ length: BILGE.steps }, (_, k): [number, number] => {
      const t = (k + 1) / BILGE.steps;
      // Finer the deeper toward her ends (her run aft, her forefoot), full amidships.
      const fine = 1 + (s.run - 1) * Math.min(1, t * 1.6);
      return [w * OUT.under * fine * Math.pow(Math.max(0, 1 - Math.pow(t, BILGE.fall)), BILGE.round), bootBottom + (s.keel - bootBottom) * t];
    }),
  ];
}

/** The paint on each band of a section, rail to keel (one fewer than its points): strakes alternate a shade, as planks do. */
function bands(masts: number): THREE.Color[] {
  const shade = (c: THREE.Color, f: number) => c.clone().multiplyScalar(f);
  const top = BOAT_PAINT.topside;
  const wale = new THREE.Color("#3a2a1e");
  const boot = new THREE.Color("#23201f");
  const bottom = BOAT_PAINT.bottom;
  // A bigger ship wears a broad pale band along her bulwark, as a man-of-war wears her chequer.
  const upper = masts >= 2 ? BOAT_PAINT.stripe : top;
  // Her bottom's strakes, one to each step of the bilge, alternating a shade and darker toward the keel.
  const under = Array.from({ length: BILGE.steps }, (_, k) => shade(bottom, (k % 2 ? 1 : 0.95) * (1 - 0.12 * (k / BILGE.steps))));
  return [BOAT_PAINT.stripe, shade(upper, 0.93), upper, shade(wale, 1.15), wale, shade(top, 0.9), top, boot, ...under];
}

/** Which of a section's bands are below the waterline, for a hull half planked on the slipway (the boot-top down). */
const LOWER_BANDS = Array.from({ length: BILGE.steps + 1 }, (_, k) => 7 + k);

const lambert = (color: THREE.ColorRepresentation) => new THREE.MeshLambertMaterial({ color, flatShading: true });

/** A flag on a staff or a masthead, streaming: `wave` moves its free end. */
export interface Flag {
  mesh: THREE.Mesh;
  /** Its points at rest, to wave from. */
  rest: Float32Array;
  length: number;
}

export interface ShipBuild {
  group: THREE.Group;
  lines: Lines;
  /** Her sails, each its own mesh and material, so each can be filled by the wind and faded on its own (see `sway`). Empty while furled. */
  sails: THREE.Mesh[];
  /** Her masts, spars and rigging, folded into a few meshes: what a view fades as a whole when the camera comes close. */
  rig: THREE.Group;
  flags: Flag[];
  /** Her stern lantern, in her own frame. Absent on a hull still building. */
  lantern?: THREE.Vector3;
}

export interface BuildOpts {
  /** How far built (0 to 1): frames, then lower planking, then the hull whole and decked, with no rig. Left out: finished and rigged. */
  built?: number;
  /** Her sails set and drawing (at sea) or furled on their yards (moored). */
  sails?: "set" | "furled";
  /** Leave her main deck undrawn, for a map's floor to be it: only the margin round it is planked, a hair under it. */
  open?: boolean;
}

/** A ship, built from her spec. Her static parts are folded into a few meshes; her sails and flags are left apart to move. */
export function buildShip(spec: HullSpec, opts: BuildOpts = {}): ShipBuild {
  const lines = hullLines(spec);
  const { deck, unit: u } = spec;
  const masts = spec.masts.length;
  const stations = lines.stations;
  const afloat = opts.built === undefined;
  const stage = afloat ? 4 : opts.built! >= 0.67 ? 3 : opts.built! >= 0.34 ? 2 : 1;
  const group = new THREE.Group();
  const hull = new THREE.Group();
  const rig = new THREE.Group();
  const moving = new THREE.Group();
  group.add(hull, rig, moving);
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  const timber = lambert(BOAT_PAINT.timber);
  const dark = lambert("#4a3524");
  const pale = lambert("#b5895a");
  const planks = lambert("#c19463");
  const raised = lambert("#b88b5b");
  const put = (into: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    into.add(mesh);
    return mesh;
  };
  const stern = stations[0];
  const stem = stations[stations.length - 1];
  const thick = 0.12 * u;
  const inner = (s: Station) => Math.max(0, s.half * OUT.rail - thick);

  // A surface of triangles in one colour each, as one mesh painted by its vertices.
  const painted = () => {
    const pos: number[] = [];
    const col: number[] = [];
    const tri = (a: number[], b: number[], c: number[], color: THREE.Color) => {
      for (const p of [a, b, c]) {
        pos.push(p[0], p[1], p[2]);
        col.push(color.r, color.g, color.b);
      }
    };
    const done = () => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      geo.computeVertexNormals();
      return geo;
    };
    return { tri, done };
  };
  const skinLook = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  // ---- her backbone: keel, stem and sternpost. On the stocks from the first day. ----
  for (let i = 0; i < stations.length - 1; i++) hull.add(beam(v(0, stations[i].keel - 0.04 * u, stations[i].z), v(0, stations[i + 1].keel - 0.04 * u, stations[i + 1].z), 0.14 * u, 0.12 * u, dark));
  hull.add(beam(v(0, stem.keel - 0.05 * u, stem.z - 0.03 * u), v(0, stem.top + 0.22 * u, stem.z + 0.1 * u), 0.14 * u, 0.14 * u, dark));
  hull.add(beam(v(0, stern.keel - 0.05 * u, stern.z + 0.02 * u), v(0, stern.top + 0.05 * u, stern.z - 0.04 * u), 0.13 * u, 0.13 * u, dark));

  // ---- her frames: ribs from keel to rail, while her planking does not yet hide them ----
  if (stage < 3) {
    const every = Math.max(1, Math.round((0.6 * u) / ((lines.fore - lines.aft) / stations.length)));
    for (let k = every; k < stations.length - 1; k += every) {
      const s = stations[k];
      const side = section(s, spec);
      const pts = [...side, ...side.slice(0, -1).reverse().map(([x, y]) => [-x, y] as [number, number])];
      for (let j = 0; j < pts.length - 1; j++) hull.add(beam(v(pts[j][0] * 0.97, pts[j][1], s.z), v(pts[j + 1][0] * 0.97, pts[j + 1][1], s.z), 0.08 * u, 0.08 * u, k % 2 ? timber : pale));
    }
    for (const sx of [1, -1]) for (let i = 0; i < stations.length - 1; i++) hull.add(beam(v(sx * stations[i].half * OUT.rail, stations[i].top, stations[i].z), v(sx * stations[i + 1].half * OUT.rail, stations[i + 1].top, stations[i + 1].z), 0.06 * u, 0.06 * u, pale));
  }

  // ---- her planking, painted as the crew's boats are: the lower strakes first, then all of it ----
  if (stage >= 2) {
    const paint = bands(masts);
    const only = stage === 2 ? LOWER_BANDS : null;
    const skin = painted();
    const rings = stations.map((s) => section(s, spec));
    for (const sx of [1, -1]) {
      for (let i = 0; i < rings.length - 1; i++) {
        const [a, b] = [rings[i], rings[i + 1]];
        const [za, zb] = [stations[i].z, stations[i + 1].z];
        for (let j = 0; j < a.length - 1; j++) {
          if (only && !only.includes(j)) continue;
          const p = (r: [number, number][], k: number, z: number) => [sx * r[k][0], r[k][1], z];
          // Wound to face outboard on either side.
          if (sx < 0) {
            skin.tri(p(a, j, za), p(b, j + 1, zb), p(b, j, zb), paint[j]);
            skin.tri(p(a, j, za), p(a, j + 1, za), p(b, j + 1, zb), paint[j]);
          } else {
            skin.tri(p(a, j, za), p(b, j, zb), p(b, j + 1, zb), paint[j]);
            skin.tri(p(a, j, za), p(b, j + 1, zb), p(a, j + 1, za), paint[j]);
          }
        }
      }
    }
    // The transom: her stern closed off flat, painted band by band, from the middle of her rail.
    if (!only) {
      const ring = rings[0];
      const z = stern.z;
      const hub = [0, stern.top, z];
      for (const sx of [1, -1]) {
        for (let j = 0; j < ring.length - 1; j++) {
          const [a, b] = [[sx * ring[j][0], ring[j][1], z], [sx * ring[j + 1][0], ring[j + 1][1], z]];
          if (sx > 0) skin.tri(hub, a, b, paint[j]);
          else skin.tri(hub, b, a, paint[j]);
        }
      }
    }
    hull.add(new THREE.Mesh(skin.done(), skinLook));
  }

  if (stage >= 3) {
    // ---- the inside of her bulwarks, down to whichever deck is there ----
    const lining = painted();
    const red = new THREE.Color("#8e4b35");
    for (const sx of [1, -1]) {
      for (let i = 0; i < stations.length - 1; i++) {
        const [a, b] = [stations[i], stations[i + 1]];
        // (Her stations fall exactly on the deck's ends, so no length of bulwark straddles a step in the deck.)
        const floor = lines.at((a.z + b.z) / 2).level;
        const [xa, xb] = [sx * inner(a), sx * inner(b)];
        const q = [[xa, a.top - 0.02 * u, a.z], [xb, b.top - 0.02 * u, b.z], [xb, floor, b.z], [xa, floor, a.z]];
        // Wound to face inboard.
        if (sx > 0) {
          lining.tri(q[0], q[2], q[1], red);
          lining.tri(q[0], q[3], q[2], red);
        } else {
          lining.tri(q[0], q[1], q[2], red);
          lining.tri(q[0], q[2], q[3], red);
        }
      }
    }
    // Across the inside of her transom.
    {
      const x = inner(stern);
      const z = stern.z + thick * 0.6;
      lining.tri([-x, stern.top - 0.02 * u, z], [x, stern.level, z], [x, stern.top - 0.02 * u, z], red);
      lining.tri([-x, stern.top - 0.02 * u, z], [-x, stern.level, z], [x, stern.level, z], red);
    }
    hull.add(new THREE.Mesh(lining.done(), skinLook));

    // ---- her decks: the main deck (or, at sea, the margin round the map's floor), the raised ones fore and aft ----
    const decking = (from: number, to: number, y: number, look: THREE.Material) => {
      const pos: number[] = [];
      const run = stations.filter((s) => s.z >= from - 1e-6 && s.z <= to + 1e-6);
      for (let i = 0; i < run.length - 1; i++) {
        const [a, b] = [run[i], run[i + 1]];
        const [wa, wb] = [inner(a) + 0.01, inner(b) + 0.01];
        pos.push(-wa, y, a.z, wb, y, b.z, wa, y, a.z, -wa, y, a.z, -wb, y, b.z, wb, y, b.z);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      // (A uv, as every box has one: pieces of one colour are folded into one mesh, and must carry the same attributes.)
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
      geo.computeVertexNormals();
      hull.add(new THREE.Mesh(geo, look));
    };
    // Planks laid fore and aft along a raised deck: a few dark seams.
    const seams = (from: number, to: number, y: number) => {
      const s = lines.at((from + to) / 2);
      for (let x = -inner(s) + 0.3 * u; x < inner(s) - 0.15 * u; x += 0.32 * u) {
        const [ea, eb] = [Math.abs(x) <= inner(lines.at(from)) ? from : (from + to) / 2, Math.abs(x) <= inner(lines.at(to)) ? to : (from + to) / 2];
        if (eb - ea > 0.2 * u) put(hull, new THREE.BoxGeometry(0.025 * u, 0.006, eb - ea - 0.08 * u), dark, x, y + 0.004, (ea + eb) / 2);
      }
    };
    // (At sea the map's own tiles are her main deck and her raised deck aft: under them, a margin round their edges.)
    decking(spec.quarter, deck.fore, opts.open ? deck.y - 0.015 : deck.y, planks);
    if (!opts.open) seams(spec.quarter + 0.1 * u, deck.fore - 0.1 * u, deck.y);
    // (At sea the raised deck's own tiles are its deck: a sheet under them would stand out over the lower deck's hexes
    // where their zigzag edge meets its straight one.)
    if (!opts.open) decking(deck.aft, spec.quarter, stern.level, raised);
    decking(lines.aft, deck.aft, stern.level, raised);
    seams(lines.aft + 0.12 * u, (opts.open ? deck.aft : spec.quarter) - 0.1 * u, stern.level);
    decking(deck.fore, lines.fore, deck.y + spec.forecastle, raised);
    seams(deck.fore + 0.1 * u, deck.fore + spec.bow * 0.7, deck.y + spec.forecastle);

    // The breaks where a raised deck stands over the main one: a face down to it, a rail of posts along the edge, and steps up.
    const brk = (z: number, rise: number, facing: 1 | -1) => {
      if (rise <= 0) return;
      const w = inner(lines.at(z)) * 2;
      const top = deck.y + rise;
      put(hull, new THREE.BoxGeometry(w, rise, 0.06 * u), timber, 0, deck.y + rise / 2, z - facing * 0.03 * u);
      for (let x = -w / 2 + 0.12 * u; x <= w / 2 - 0.1 * u; x += 0.36 * u) {
        if (Math.abs(x) < 0.4 * u) continue;
        put(hull, new THREE.CylinderGeometry(0.035 * u, 0.04 * u, 0.36 * u, 6), pale, x, top + 0.18 * u, z - facing * 0.04 * u);
      }
      put(hull, new THREE.BoxGeometry(w, 0.05 * u, 0.09 * u), timber, 0, top + 0.37 * u, z - facing * 0.04 * u);
      // A short flight of steps up the middle.
      const steps = Math.max(1, Math.round(rise / (0.18 * u)));
      for (let k = 0; k < steps; k++) put(hull, new THREE.BoxGeometry(0.7 * u, rise / steps, 0.2 * u), dark, 0, deck.y + (rise / steps) * (k + 0.5), z + facing * (0.12 + (steps - 1 - k) * 0.2) * u);
    };
    // (At sea the raised deck's own tiles make its break, edge and all, where the hexes meet.)
    if (!opts.open) brk(spec.quarter, spec.poop, 1);
    brk(deck.fore, spec.forecastle, -1);

    // ---- her rail, capping the bulwarks round from the transom to the stem ----
    for (const sx of [1, -1]) for (let i = 0; i < stations.length - 1; i++) {
      const [a, b] = [stations[i], stations[i + 1]];
      hull.add(beam(v(sx * (inner(a) + thick / 2), a.top + 0.02 * u, a.z), v(sx * (inner(b) + thick / 2), b.top + 0.02 * u, b.z), thick * 1.5, 0.06 * u, timber));
    }
    hull.add(beam(v(-stern.half * OUT.rail, stern.top + 0.02 * u, stern.z + thick / 2), v(stern.half * OUT.rail, stern.top + 0.02 * u, stern.z + thick / 2), 0.06 * u, thick * 1.5, timber));

    // ---- her rudder, and the lights of her stern cabin where she has a raised deck aft ----
    put(hull, new THREE.BoxGeometry(0.08 * u, stern.top - stern.keel, 0.42 * u), dark, 0, (stern.top + stern.keel) / 2 - 0.1 * u, stern.z - 0.24 * u);
    if (masts >= 2) {
      const glass = lambert("#e9c873");
      const rows = masts >= 3 ? 2 : 1;
      const wide = stern.half * 0.95;
      for (let r = 0; r < rows; r++) {
        const y = stern.top - (0.32 + r * 0.3) * u;
        for (let x = -wide / 2; x <= wide / 2 + 1e-6; x += wide / 3) put(hull, new THREE.BoxGeometry(0.22 * u, 0.16 * u, 0.02), glass, x, y, stern.z - 0.012).userData.glow = true;
      }
    }
    // Gunports along a bigger ship's pale band: dark squares, a pair to every few rows.
    if (masts >= 2) {
      const port = lambert("#2a2320");
      for (let z = deck.aft + 1.2 * u; z < deck.fore - 0.8 * u; z += 1.5 * u) {
        const s = lines.at(z);
        const y = (s.top - 0.07 * u + Math.min(s.top - 0.11 * u, s.level + 0.06 * u)) / 2;
        for (const sx of [1, -1]) put(hull, new THREE.BoxGeometry(0.02, 0.17 * u, 0.24 * u), port, sx * (s.half * OUT.plank + 0.006), y, z);
      }
    }
    // A carved scroll at her stem head, in gilt; and an anchor at her cathead each side.
    const gilt = lambert("#c9a24a");
    put(hull, new THREE.ConeGeometry(0.09 * u, 0.36 * u, 6).rotateX(Math.PI / 2 - 0.5), gilt, 0, stem.top - 0.32 * u, stem.z + 0.06 * u);
    const iron = lambert("#2b2a33");
    for (const sx of [1, -1]) {
      const s = lines.at(deck.fore + spec.bow * 0.32);
      const x = sx * (s.half + 0.04 * u);
      const y = s.top - 0.3 * u;
      hull.add(beam(v(x, y, s.z), v(x, y - 0.5 * u, s.z), 0.05 * u, 0.05 * u, iron));
      hull.add(beam(v(x, y - 0.02 * u, s.z - 0.2 * u), v(x, y - 0.02 * u, s.z + 0.2 * u), 0.045 * u, 0.045 * u, dark));
      hull.add(beam(v(x, y - 0.5 * u, s.z - 0.17 * u), v(x, y - 0.38 * u, s.z - 0.24 * u), 0.04 * u, 0.04 * u, iron));
      hull.add(beam(v(x, y - 0.5 * u, s.z + 0.17 * u), v(x, y - 0.38 * u, s.z + 0.24 * u), 0.04 * u, 0.04 * u, iron));
      hull.add(beam(v(x, y - 0.5 * u, s.z - 0.17 * u), v(x, y - 0.5 * u, s.z + 0.17 * u), 0.045 * u, 0.045 * u, iron));
    }
  }

  const sails: THREE.Mesh[] = [];
  const flags: Flag[] = [];
  let lantern: THREE.Vector3 | undefined;
  if (afloat) {
    const spar = lambert("#3a2414");
    const rope = lambert("#c9b383");
    const canvas = (shade = 0) => new THREE.MeshLambertMaterial({ color: new THREE.Color("#f1e7cf").multiplyScalar(1 - shade), flatShading: true, side: THREE.DoubleSide, transparent: true });
    const set = opts.sails !== "furled";
    const line = (a: THREE.Vector3, b: THREE.Vector3, w = 0.022) => rig.add(beam(a, b, w * u, w * u, rope));
    const castleTop = deck.y + spec.forecastle;
    // The bowsprit, out over the stem, and its jib-boom beyond.
    const sprit0 = v(0, stem.top - 0.12 * u, stem.z - 0.5 * u);
    const sprit1 = v(0, stem.top + 0.38 * u, stem.z + spec.bow * 0.55);
    const sprit2 = sprit1.clone().add(sprit1.clone().sub(sprit0).multiplyScalar(0.45));
    rig.add(beam(sprit0, sprit1, 0.13 * u, 0.13 * u, spar));
    rig.add(beam(sprit1, sprit2, 0.07 * u, 0.07 * u, spar));
    // Mast by mast: the mainmast (the after of two, the middle of three) is the tallest.
    const mainIndex = Math.floor(masts / 2) - (masts === 2 ? 1 : 0);
    const square = masts >= 2;
    let foreHead: THREE.Vector3 | null = null;
    spec.masts.forEach((z, k) => {
      const main = k === mainIndex;
      const h = spec.tall * (main ? 1 : masts >= 3 && k === 0 ? 0.78 : 0.88);
      const foot = lines.at(z).level;
      const head = v(0, foot + h, z);
      if (k === masts - 1) foreHead = head;
      put(rig, new THREE.CylinderGeometry(0.06 * u, 0.13 * u, h, 7), spar, 0, foot + h / 2, z);
      // Her top, a platform two thirds up, and a cap at the head.
      put(rig, new THREE.CylinderGeometry(0.34 * u, 0.24 * u, 0.1 * u, 8), lambert(BOAT_PAINT.timber), 0, foot + h * 0.64, z);
      put(rig, new THREE.BoxGeometry(0.16 * u, 0.12 * u, 0.16 * u), dark, 0, foot + h + 0.04 * u, z);
      const here = lines.at(z);
      // Shrouds: three a side, from under the top down to the rail, and a backstay from the head aft.
      for (const sx of [1, -1]) {
        for (const dz of [-0.45, 0, 0.45]) line(v(0, foot + h * 0.62, z), v(sx * here.half * OUT.rail, here.top, z + dz * u - 0.2 * u));
        const back = lines.at(z - h * 0.28);
        line(v(0, foot + h * 0.97, z), v(sx * back.half * OUT.rail, back.top, back.z), 0.016);
      }
      // Gaff-rigged (a one-master's mainsail, a three-master's mizzen) or square-rigged.
      const gaff = !square || (masts >= 3 && k === 0);
      if (gaff) {
        const boomY = Math.max(foot + 2.0 * u, foot + h * 0.17);
        const throatY = foot + h * 0.62;
        const reach = Math.min(h * 0.5, z - lines.aft + 0.3 * u);
        const tack = v(0, boomY, z - 0.12 * u);
        const throat = v(0, throatY, z - 0.12 * u);
        const peak = v(0, throatY + reach * 0.42, z - reach * 0.78);
        const clew = v(0, boomY - 0.05 * u, z - reach);
        rig.add(beam(tack, clew.clone().add(v(0, 0, -0.15 * u)), 0.09 * u, 0.09 * u, spar));
        rig.add(beam(throat, peak, 0.07 * u, 0.07 * u, spar));
        line(head, peak, 0.018);
        if (set) sails.push(sail([tack, throat, peak, clew], "x", canvas(), 0.09));
        else for (let b = 0; b < 4; b++) put(rig, new THREE.SphereGeometry(1, 5, 4).scale(0.18 * u, 0.12 * u, reach * 0.14), canvas(), 0, boomY + 0.1 * u, z - reach * (0.15 + b * 0.22));
      } else {
        // Course, topsail and, on her tallest, a topgallant: each under its yard, down to the yard below (the course
        // to well over the heads of whoever is on deck).
        const yards = main && masts >= 3 ? [0.4, 0.66, 0.88] : [0.4, 0.68, 0.9];
        const wide = [2.05, 1.6, 1.12];
        yards.forEach((up, j) => {
          const y = foot + h * up;
          const half = (lines.beam * wide[j]) / 2;
          const yardZ = z + 0.18 * u;
          rig.add(beam(v(-half, y, yardZ), v(half, y, yardZ), 0.08 * u, 0.08 * u, spar));
          line(v(-half, y, yardZ), v(-half * 0.9, y - h * 0.08, yardZ), 0.014);
          if (!set) {
            for (let b = 0; b < 4; b++) put(rig, new THREE.SphereGeometry(1, 5, 4).scale(half * 0.24, 0.1 * u, 0.12 * u), canvas(), (b - 1.5) * half * 0.46, y - 0.08 * u, yardZ);
            return;
          }
          const below = j === 0 ? Math.max(foot + 2.1 * u, foot + h * 0.15) : foot + h * yards[j - 1] + 0.12 * u;
          const footHalf = j === 0 ? half * 0.98 : (lines.beam * wide[j - 1] * 0.48) / 1;
          sails.push(sail([v(-half * 0.96, y - 0.05 * u, yardZ + 0.04 * u), v(half * 0.96, y - 0.05 * u, yardZ + 0.04 * u), v(footHalf * 0.95, below, yardZ + 0.04 * u), v(-footHalf * 0.95, below, yardZ + 0.04 * u)], "z", canvas(j * 0.02), 0.12));
        });
      }
    });
    // Her forestay, from the head of the foremost mast to the bowsprit's end, and a jib (or two) set on it.
    const fh = foreHead as THREE.Vector3 | null;
    if (fh) {
      const stayFrom = fh.clone().setY(fh.y - spec.tall * 0.06);
      line(stayFrom, sprit2, 0.025);
      line(stayFrom.clone().setY(stayFrom.y - spec.tall * 0.12), sprit1, 0.022);
      const jibs: [THREE.Vector3, THREE.Vector3][] = [[stayFrom, sprit2]];
      if (masts >= 2) jibs.push([stayFrom.clone().setY(stayFrom.y - spec.tall * 0.12), sprit1]);
      for (const [hd, tk] of jibs) {
        const headAt = hd.clone().lerp(tk, 0.08);
        const tackAt = tk.clone().lerp(hd, 0.05);
        const clew = v(0, Math.max(castleTop + 1.6 * u, tackAt.y + 0.9 * u), fh.z + (tackAt.z - fh.z) * 0.32);
        if (set) sails.push(sail([tackAt, headAt, clew], "x", canvas(0.03), 0.1));
      }
    }
    // A pennant streaming from the mainmast's head, and her colours at a staff over the transom: both blown aft, as
    // the wind she makes as she sails comes from ahead (each flag is made streaming toward +z, so turned about).
    const mainZ = spec.masts[mainIndex];
    const mainTop = lines.at(mainZ).level + spec.tall;
    flags.push(flag(1.6 * u, 0.22 * u, "#b9433d", true));
    flags[0].mesh.position.set(0, mainTop + 0.12 * u, mainZ);
    flags[0].mesh.rotation.y = Math.PI;
    const staffFoot = v(0, stern.top, stern.z + 0.14 * u);
    rig.add(beam(staffFoot, staffFoot.clone().add(v(0, 1.1 * u, -0.22 * u)), 0.05 * u, 0.05 * u, spar));
    flags.push(flag(0.62 * u, 0.4 * u, "#b9433d", false));
    // Hoisted on the staff, which leans aft as it rises.
    flags[1].mesh.position.set(0, stern.top + 0.85 * u, stern.z + (0.14 - 0.22 * (0.85 / 1.1)) * u);
    flags[1].mesh.rotation.y = Math.PI;
    for (const f of flags) moving.add(f.mesh);
    for (const s of sails) moving.add(s);

    // Her stern lantern, on an iron crook over the taffrail.
    const iron = lambert("#2b2a33");
    const top = stern.top + 0.02 * u;
    hull.add(beam(v(0.3 * u, top, stern.z + 0.06 * u), v(0.3 * u, top + 0.42 * u, stern.z - 0.06 * u), 0.05 * u, 0.05 * u, iron));
    const lamp = put(hull, new THREE.BoxGeometry(0.15 * u, 0.18 * u, 0.15 * u), new THREE.MeshBasicMaterial({ color: "#ffd77a" }), 0.3 * u, top + 0.56 * u, stern.z - 0.08 * u);
    lamp.userData.glow = true;
    put(hull, new THREE.ConeGeometry(0.13 * u, 0.1 * u, 4).rotateY(Math.PI / 4), iron, 0.3 * u, top + 0.7 * u, stern.z - 0.08 * u);
    lantern = v(0.3 * u, top + 0.56 * u, stern.z - 0.08 * u);
  }

  foldByLook(hull);
  foldByLook(rig);
  for (const part of [hull, rig]) part.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return { group, lines, sails, rig, flags, ...(lantern ? { lantern } : {}) };
}

/**
 * A sail between its corners (three or four, gone round in order), filled out to one side by the wind: `belly` (a
 * share of its width) along the axis named. Its mesh is put at its first corner, so scaling it along that axis
 * fills it more or less without moving where it is bent on (see `sway`).
 */
function sail(corners: THREE.Vector3[], axis: "x" | "z", material: THREE.Material, belly: number): THREE.Mesh {
  const N = 5;
  const quad = corners.length === 4 ? corners : [corners[0], corners[1], corners[1], corners[2]];
  const origin = quad[0].clone();
  const span = Math.max(quad[0].distanceTo(quad[1]), quad[1].distanceTo(quad[2]));
  const pos: number[] = [];
  const index: number[] = [];
  const point = (s: number, t: number) => {
    // Bilinear across the four corners: s along the top edge (0 to 1), t down from it.
    const top = quad[0].clone().lerp(quad[1], s);
    const bottom = quad[3].clone().lerp(quad[2], s);
    const p = top.lerp(bottom, t).sub(origin);
    const fill = belly * span * Math.sin(Math.PI * s) * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15));
    if (axis === "z") p.z += fill;
    else p.x += fill;
    return p;
  };
  for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
    const p = point(i / N, j / N);
    pos.push(p.x, p.y, p.z);
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = j * (N + 1) + i;
    index.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(origin);
  mesh.userData.fill = axis;
  mesh.userData.phase = origin.y * 0.7 + origin.z * 0.3;
  return mesh;
}

/** A flag, its hoist on its origin and its fly streaming toward +z: a swallowtail pennant, or a plain one. */
function flag(length: number, high: number, color: string, pennant: boolean): Flag {
  const N = 8;
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= N; i++) {
    const f = i / N;
    const h = pennant ? high * (1 - f * 0.85) : high;
    pos.push(0, h / 2, f * length, 0, -h / 2, f * length);
    if (i < N) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, flatShading: true }));
  return { mesh, rest: Float32Array.from(pos), length };
}

/**
 * Her canvas in the wind, at `time` seconds: each sail filling and easing on its own beat, and her flags rippling
 * out along their length. `wind` (0 to 1) is how hard it blows: a ship moored has slack flags.
 */
export function sway(ship: Pick<ShipBuild, "sails" | "flags">, time: number, wind = 1) {
  for (const s of ship.sails) {
    const fill = 1 + (0.1 * Math.sin(time * 1.1 + s.userData.phase) + 0.05 * Math.sin(time * 2.3 + s.userData.phase * 2)) * wind;
    if (s.userData.fill === "z") s.scale.z = fill;
    else s.scale.x = fill;
  }
  for (const f of ship.flags) {
    const at = f.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const z = f.rest[i * 3 + 2];
      const out = z / f.length;
      at.setX(i, Math.sin(time * 5 - z * 5) * 0.14 * out * f.length * (0.4 + 0.6 * wind));
      at.setY(i, f.rest[i * 3 + 1] - out * out * f.length * 0.35 * (1 - wind));
    }
    at.needsUpdate = true;
    f.mesh.geometry.computeVertexNormals();
  }
}
