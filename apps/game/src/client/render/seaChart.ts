// A sea chart on paper, as the atlas draws the crew's sea (atlas/AtlasInk.ts), for a chart that lies in the town:
// on the chartmaker's counter and tables, in her plan chest. The same parchment, the same blue wash over the sea
// greening in the shallows, coasts ruled in lines one inside the next, rhumb lines from a compass rose, wave ticks
// in brown ink; and on its islands the places the atlas marks, in its colours (a blue ring for somewhere still to
// clear, green for cleared, gold round the Harbor), joined by its dashed routes.
//
// Each chart is painted once, from its `seed`: the same seed is the same stretch of sea every time. Painted small,
// pixel by pixel for the paper and the water, then inked over with the atlas's own pens (chartInk.ts).

import * as THREE from "three";
import { makeRng, seedFromString, type Rng } from "@heylets/world";
import { CHALK, INK, INK_STRENGTH, drawRose, inkCanvas, waves } from "./chartInk";
import { PaintedTexture } from "./paintedTexture";

/** How many pixels across a chart is painted. */
const SIZE = 256;
/** The atlas's colours for a place (AtlasLayer.ts LOOKS): still to clear, cleared, and the Harbor. */
const PLACE = { open: "#3fa9ff", cleared: "#4fd47a", harbor: "#ffcf5a" } as const;

const painted = new Map<string, PaintedTexture>();

/** A chart of a stretch of sea, painted from `seed`: kept, so a chart asked for again is the same texture. */
export function seaChartTexture(seed: string): PaintedTexture {
  let tex = painted.get(seed);
  if (tex) return tex;
  tex = new PaintedTexture(paint(seed));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  painted.set(seed, tex);
  return tex;
}

interface Isle {
  x: number;
  y: number;
  r: number;
  /** How its coast wanders: a few bumps of different sizes round it. */
  bumps: [number, number, number][];
}

function paint(seed: string): HTMLCanvasElement {
  const rng = makeRng(seedFromString(`sea-chart|${seed}`));
  const [el, pen] = inkCanvas(SIZE);
  // Two to four islands, one of them big, kept off the edges.
  const isles: Isle[] = [];
  const n = rng.int(2, 4);
  for (let i = 0; i < n; i++) {
    const r = i === 0 ? 30 + rng.next() * 18 : 12 + rng.next() * 16;
    isles.push({ x: 40 + rng.next() * (SIZE - 80), y: 40 + rng.next() * (SIZE - 80), r, bumps: [0, 1, 2].map(() => [rng.int(2, 6), rng.next() * Math.PI * 2, 0.08 + rng.next() * 0.16]) });
  }
  /** How far a point is from land, in the biggest island's radii: below 0 on land. */
  const coast = (x: number, y: number) =>
    Math.min(...isles.map((s) => {
      const a = Math.atan2(y - s.y, x - s.x);
      const wob = 1 + s.bumps.reduce((sum, [k, p, amp]) => sum + amp * Math.sin(a * k + p), 0);
      return (Math.hypot(x - s.x, y - s.y) - s.r * wob) / 22;
    }));
  const noise = valueNoise(rng);

  // The paper and the water, a pixel at a time, as the atlas's chart shader does it.
  const img = pen.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const mottle = noise(x * 0.02, y * 0.02) * 0.6 + noise(x * 0.09, y * 0.09) * 0.4;
      let col = mix([0.74, 0.63, 0.43], [0.93, 0.86, 0.68], mottle);
      const d = coast(x, y) + (noise(x * 0.12 + 9, y * 0.12) - 0.5) * 0.12;
      if (d > 0) {
        // The sea washed in blue over the paper, paler and greener in the shallows, darker well out.
        const shallow = Math.exp(-Math.max(d - 0.05, 0) * 2.2);
        col = mix(col, [0.27, 0.5, 0.68], 0.6 + 0.08 * mottle);
        col = mix(col, [0.5, 0.76, 0.76], shallow * 0.6);
        col = mix(col, [0.12, 0.3, 0.5], Math.max(0, Math.min(1, (d - 1.2) / 1.2)) * 0.3);
        // Water lining along the coast, one line inside the next, fading out to sea.
        const band = Math.pow(d, 0.8) * 5;
        const line = 1 - Math.min(1, Math.abs((band % 1) - 0.5) / 0.12);
        col = mix(col, [0.23, 0.15, 0.08], Math.max(0, line) * (d < 0.9 ? 0.45 : 0) * (1 - d / 0.9) * INK_STRENGTH);
      } else {
        // The land: paper, with a wash of green inland.
        col = mix(col, [0.55, 0.62, 0.36], Math.min(1, -d * 2.5) * 0.45);
      }
      // The coast itself, drawn firm.
      col = mix(col, [0.23, 0.15, 0.08], Math.max(0, 1 - Math.abs(d) / 0.05) * 0.8 * INK_STRENGTH);
      const i = (y * SIZE + x) * 4;
      img.data[i] = col[0] * 255;
      img.data[i + 1] = col[1] * 255;
      img.data[i + 2] = col[2] * 255;
      img.data[i + 3] = 255;
    }
  }
  pen.putImageData(img, 0, 0);

  // A compass rose out at sea, its rhumb lines ruled across the water, every fourth in red.
  const rose = spotAtSea(rng, coast, 0.9) ?? [SIZE * 0.8, SIZE * 0.8];
  pen.save();
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    pen.strokeStyle = k % 4 === 0 ? "#8c3320" : INK;
    pen.globalAlpha = 0.28 * INK_STRENGTH;
    pen.lineWidth = 0.8;
    pen.beginPath();
    pen.moveTo(rose[0], rose[1]);
    pen.lineTo(rose[0] + Math.cos(a) * SIZE * 1.5, rose[1] + Math.sin(a) * SIZE * 1.5);
    pen.stroke();
  }
  pen.restore();
  pen.save();
  pen.translate(rose[0] - 36, rose[1] - 36);
  drawRose(pen, 72, rng);
  pen.restore();
  pen.strokeStyle = pen.fillStyle = INK;

  // Wave ticks out on open water.
  pen.globalAlpha = 0.55 * INK_STRENGTH;
  for (let k = 0; k < 9; k++) {
    const at = spotAtSea(rng, coast, 0.5);
    if (at) waves(pen, at[0] - 8, at[1], 6 + rng.next() * 3, rng.int(2, 3), rng);
  }
  pen.globalAlpha = 1;

  // The places, one on each island, and the routes between them: the first island's is the Harbor.
  const places = isles.map((s, i) => [s.x + (rng.next() - 0.5) * s.r * 0.5, s.y + (rng.next() - 0.5) * s.r * 0.5, i] as const);
  for (let i = 1; i < places.length; i++) dashedRoute(pen, places[i - 1], places[i], rng);
  for (const [x, y, i] of places) mark(pen, x, y, i === 0 ? PLACE.harbor : i % 2 ? PLACE.open : PLACE.cleared, i === 0 ? 7 : 5);

  // The neat line round the sheet.
  pen.strokeStyle = INK;
  pen.globalAlpha = 0.8;
  pen.lineWidth = 2;
  pen.strokeRect(5, 5, SIZE - 10, SIZE - 10);
  pen.lineWidth = 0.8;
  pen.strokeRect(9, 9, SIZE - 18, SIZE - 18);
  pen.globalAlpha = 1;
  return el;
}

/** A place, as the atlas marks one: a ring of its colour round a pale stone, on a dark dais. */
function mark(pen: CanvasRenderingContext2D, x: number, y: number, color: string, r: number) {
  pen.save();
  pen.fillStyle = "#39404f";
  pen.beginPath();
  pen.arc(x, y, r + 2.5, 0, Math.PI * 2);
  pen.fill();
  pen.strokeStyle = color;
  pen.lineWidth = 2.4;
  pen.beginPath();
  pen.arc(x, y, r, 0, Math.PI * 2);
  pen.stroke();
  pen.fillStyle = CHALK;
  pen.beginPath();
  pen.arc(x, y, r * 0.4, 0, Math.PI * 2);
  pen.fill();
  pen.restore();
}

/** A route, as the atlas lays one: small pale dashes on darker ones, bent a little on its way. */
function dashedRoute(pen: CanvasRenderingContext2D, a: readonly [number, number, number], b: readonly [number, number, number], rng: Rng) {
  const bend = (rng.next() - 0.5) * 40;
  const [mx, my] = [(a[0] + b[0]) / 2 - (b[1] - a[1]) * (bend / 200), (a[1] + b[1]) / 2 + (b[0] - a[0]) * (bend / 200)];
  for (const [color, width] of [["#3a2614", 3.4], ["#fff3d0", 1.8]] as const) {
    pen.save();
    pen.strokeStyle = color;
    pen.lineWidth = width;
    pen.setLineDash([6, 5]);
    pen.beginPath();
    pen.moveTo(a[0], a[1]);
    pen.quadraticCurveTo(mx, my, b[0], b[1]);
    pen.stroke();
    pen.restore();
  }
}

/** A spot out on the water at least `clear` from any coast, or null if none turns up. */
function spotAtSea(rng: Rng, coast: (x: number, y: number) => number, clear: number): [number, number] | null {
  for (let tries = 0; tries < 40; tries++) {
    const [x, y] = [24 + rng.next() * (SIZE - 48), 24 + rng.next() * (SIZE - 48)];
    if (coast(x, y) > clear) return [x, y];
  }
  return null;
}

function mix(a: number[], b: readonly number[], t: number): number[] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Smooth value noise over a small lattice of the chart's own random numbers. */
function valueNoise(rng: Rng): (x: number, y: number) => number {
  const N = 64;
  const grid = Array.from({ length: N * N }, () => rng.next());
  const at = (x: number, y: number) => grid[(((y % N) + N) % N) * N + (((x % N) + N) % N)];
  return (x, y) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    let [fx, fy] = [x - ix, y - iy];
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * fx;
    const bottom = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * fx;
    return top + (bottom - top) * fy;
  };
}
