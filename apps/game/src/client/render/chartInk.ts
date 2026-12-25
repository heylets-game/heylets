// The pens of a chartmaker's ink, shared by the atlas's sea (atlas/AtlasInk.ts) and the charts drawn on paper in
// the town (seaChart.ts: the ones on Tilda Meridian's counter and tables), so both are drawn the same way: brown
// iron-gall ink with a ragged edge, wave ticks, and a compass rose in engraved greys.

import type { Rng } from "@heylets/world";
import { penFor } from "./paintedTexture";

/** The ink (iron gall, gone brown), the bare paper a chartmaker leaves for a highlight. */
export const INK = "#3a2614";
export const CHALK = "#f6ead0";
/** How strongly a chart's ink shows, all of it (the wash, the devices, the coast and its lining, the rhumb lines): 1 is full. */
export const INK_STRENGTH = 0.75;
export type Pen = CanvasRenderingContext2D;


/**
 * A stroke as a pen makes it: drawn twice, the second a hair off the first and thinner, so a line has a
 * darker heart and a ragged edge.
 */
export function stroke(pen: Pen, width: number, path: (pen: Pen) => void, rng: Rng) {
  for (const [w, a] of [[width, 0.75], [width * 0.45, 1]] as const) {
    pen.save();
    pen.translate((rng.next() - 0.5) * width * 0.5, (rng.next() - 0.5) * width * 0.5);
    pen.globalAlpha = a;
    pen.lineWidth = w;
    pen.beginPath();
    path(pen);
    pen.stroke();
    pen.restore();
  }
}

/** A wave tick: two or three little crests in a row. */
export function waves(pen: Pen, x: number, y: number, size: number, crests: number, rng: Rng) {
  stroke(pen, size * 0.16, (p) => {
    for (let i = 0; i < crests; i++) {
      const at = x + i * size;
      p.moveTo(at, y);
      // Each a little trough, open to the sky: the wave marks of an old chart (the sheet lies with the canvas's top
      // toward the far side, so a curve drawn down on the canvas is a curve down on the sea).
      p.quadraticCurveTo(at + size * 0.5, y + size * 0.62, at + size, y);
    }
  }, rng);
}

export function inkCanvas(size: number): [HTMLCanvasElement, Pen] {
  const el = document.createElement("canvas");
  el.width = el.height = size;
  const pen = penFor(el);
  pen.strokeStyle = pen.fillStyle = INK;
  pen.lineCap = pen.lineJoin = "round";
  return [el, pen];
}

/** A compass rose, `s` across, drawn in the middle of the pen's square: eight points, a ring of degrees, north marked with a fleur-de-lis. */
export function drawRose(pen: Pen, s: number, rng: Rng) {
  const c = s / 2;
  // In greys, not the chart's brown ink: an engraved plate laid on the sea.
  const [DARK, PALE, MID, SOFT] = ["#242424", "#f0f0f0", "#5e5e5e", "#b4b4b4"];
  pen.strokeStyle = pen.fillStyle = DARK;
  const r = s * 0.2;
  stroke(pen, 3, (p) => p.arc(c, c, r, 0, Math.PI * 2), rng);
  stroke(pen, 1.6, (p) => p.arc(c, c, r * 0.72, 0, Math.PI * 2), rng);
  // Eight points: the four winds long, the four between them short; each half dark and half pale.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const long = i % 2 === 0 ? r * 1.55 : r * 0.95;
    const wide = r * 0.2;
    for (const side of [-1, 1]) {
      pen.beginPath();
      pen.moveTo(c, c);
      pen.lineTo(c + Math.cos(a + (side * Math.PI) / 2) * wide, c + Math.sin(a + (side * Math.PI) / 2) * wide);
      pen.lineTo(c + Math.cos(a) * long, c + Math.sin(a) * long);
      pen.closePath();
      // The four winds in black and white; the four between them in two greys.
      pen.fillStyle = i % 2 === 0 ? (side < 0 ? DARK : PALE) : side < 0 ? MID : SOFT;
      pen.globalAlpha = 0.95;
      pen.fill();
      pen.strokeStyle = DARK;
      pen.lineWidth = 1.2;
      pen.stroke();
    }
    pen.globalAlpha = 1;
    pen.fillStyle = DARK;
  }
  // A ring of degrees round it, and north marked with a fleur-de-lis (a spearhead between two curled leaves).
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    const [r0, r1] = [r * 1.02, r * (i % 4 === 0 ? 1.16 : 1.09)];
    pen.lineWidth = 1.4;
    pen.beginPath();
    pen.moveTo(c + Math.cos(a) * r0, c + Math.sin(a) * r0);
    pen.lineTo(c + Math.cos(a) * r1, c + Math.sin(a) * r1);
    pen.stroke();
  }
  const top = c - r * 1.62;
  pen.fillStyle = DARK;
  pen.beginPath();
  pen.moveTo(c, top - r * 0.5);
  pen.quadraticCurveTo(c + r * 0.16, top - r * 0.2, c, top);
  pen.quadraticCurveTo(c - r * 0.16, top - r * 0.2, c, top - r * 0.5);
  pen.fill();
  for (const side of [-1, 1]) {
    stroke(pen, 2.4, (p) => {
      p.moveTo(c, top - r * 0.04);
      p.bezierCurveTo(c + side * r * 0.12, top - r * 0.3, c + side * r * 0.36, top - r * 0.3, c + side * r * 0.3, top - r * 0.08);
    }, rng);
  }
  stroke(pen, 2.2, (p) => {
    p.moveTo(c - r * 0.2, top + r * 0.03);
    p.lineTo(c + r * 0.2, top + r * 0.03);
  }, rng);
}
