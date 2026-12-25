// The small painted shapes a particle can be (fx/particles.ts). Each is drawn white, once, the first time it is
// wanted, and kept: a particle's colour tints it. Soft ones fade to nothing at their edges so they add up to
// light (a glow, an ember, smoke); hard ones are little cut-out shapes (a leaf, a feather, confetti, a flake).
// Two are the game's own pixel specks (sprites.ts fxTexture), so a particle can match the motes and sparkles the
// rest of the fight's effects shed.

import * as THREE from "three";
import { fxTexture } from "../sprites";
import { PaintedTexture, penFor } from "../paintedTexture";

/** Every shape a particle can take. */
export type ParticleTextureName =
  /** A soft round glow. */
  | "glow"
  /** A sharp four-pointed sparkle with a bright heart. */
  | "sparkle"
  /** A small hard pixel speck (the game's own mote). */
  | "speck"
  /** The game's pixel sparkle cluster. */
  | "pixels"
  /** A six-armed snowflake. */
  | "flake"
  /** A round drop of water with a glint. */
  | "droplet"
  /** A soft, uneven puff of smoke. */
  | "smoke"
  /** A glowing ember: a hot white heart in an orange-red body, fading at the edge. */
  | "ember"
  /** A bubble: a thin bright rim round a faint inside, with a glint. */
  | "bubble"
  /** A leaf with a midrib. */
  | "leaf"
  /** A feather with a quill. */
  | "feather"
  /** A small flat rectangle of paper or cloth. */
  | "confetti"
  /** A short thin streak of light, pointing up the quad (spin it to point it). */
  | "streak"
  /** A thin ring. */
  | "ring"
  /** A rough little chip of stone or wood. */
  | "chip";

const made = new Map<ParticleTextureName, THREE.Texture>();

const paint = (size: number, draw: (ctx: CanvasRenderingContext2D, n: number) => void): THREE.Texture => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  draw(penFor(canvas), size);
  const tex = new PaintedTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
};

const radial = (ctx: CanvasRenderingContext2D, n: number, stops: [number, string][], r = n / 2) => {
  const g = ctx.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, r);
  for (const [at, c] of stops) g.addColorStop(at, c);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, n, n);
};

const DRAW: Record<Exclude<ParticleTextureName, "speck" | "pixels">, () => THREE.Texture> = {
  glow: () => paint(64, (ctx, n) => radial(ctx, n, [[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,0.75)"], [0.45, "rgba(255,255,255,0.22)"], [1, "rgba(255,255,255,0)"]])),
  sparkle: () =>
    paint(32, (ctx, n) => {
      const c = n / 2;
      ctx.fillStyle = "#fff";
      // Four thin points, long on the axes and pinched in between.
      ctx.beginPath();
      ctx.moveTo(c, 0);
      ctx.quadraticCurveTo(c + 1.5, c - 1.5, n, c);
      ctx.quadraticCurveTo(c + 1.5, c + 1.5, c, n);
      ctx.quadraticCurveTo(c - 1.5, c + 1.5, 0, c);
      ctx.quadraticCurveTo(c - 1.5, c - 1.5, c, 0);
      ctx.fill();
      radial(ctx, n, [[0, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]], n * 0.2);
    }),
  flake: () =>
    paint(32, (ctx) => {
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.lineCap = "round";
      ctx.translate(16, 16);
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, -13);
        ctx.stroke();
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(-4, -10);
        ctx.moveTo(0, -7);
        ctx.lineTo(4, -10);
        ctx.stroke();
      }
    }),
  droplet: () =>
    paint(32, (ctx, n) => {
      // A round body with a darker rim (the tint shows through grey) and a glint high on one side.
      radial(ctx, n, [[0, "rgba(255,255,255,1)"], [0.55, "rgba(235,235,235,1)"], [0.62, "rgba(170,170,170,1)"], [0.66, "rgba(255,255,255,0)"]]);
      ctx.fillStyle = "rgba(255,255,255,1)";
      ctx.beginPath();
      ctx.arc(n * 0.42, n * 0.4, n * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }),
  smoke: () =>
    paint(64, (ctx, n) => {
      // Overlapping soft lobes, so a puff is lumpy rather than a perfect circle.
      for (const [x, y, r] of [[0.5, 0.5, 0.34], [0.36, 0.44, 0.24], [0.64, 0.42, 0.22], [0.46, 0.64, 0.22], [0.62, 0.62, 0.2]]) {
        const g = ctx.createRadialGradient(n * x, n * y, 0, n * x, n * y, n * r);
        g.addColorStop(0, "rgba(255,255,255,0.55)");
        g.addColorStop(0.6, "rgba(255,255,255,0.22)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, n, n);
      }
    }),
  ember: () => paint(32, (ctx, n) => radial(ctx, n, [[0, "rgba(255,255,255,1)"], [0.22, "rgba(255,225,170,1)"], [0.5, "rgba(255,150,70,0.65)"], [1, "rgba(255,90,30,0)"]])),
  bubble: () =>
    paint(32, (ctx, n) => {
      radial(ctx, n, [[0, "rgba(255,255,255,0.08)"], [0.72, "rgba(255,255,255,0.14)"], [0.86, "rgba(255,255,255,0.9)"], [0.96, "rgba(255,255,255,0.35)"], [1, "rgba(255,255,255,0)"]]);
      ctx.fillStyle = "rgba(255,255,255,1)";
      ctx.beginPath();
      ctx.arc(n * 0.36, n * 0.34, n * 0.07, 0, Math.PI * 2);
      ctx.fill();
    }),
  leaf: () =>
    paint(32, (ctx, n) => {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(n * 0.5, n * 0.04);
      ctx.bezierCurveTo(n * 0.95, n * 0.3, n * 0.85, n * 0.78, n * 0.5, n * 0.96);
      ctx.bezierCurveTo(n * 0.15, n * 0.78, n * 0.05, n * 0.3, n * 0.5, n * 0.04);
      ctx.fill();
      // The midrib, a little darker than the blade.
      ctx.strokeStyle = "rgba(150,150,150,1)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(n * 0.5, n * 0.12);
      ctx.lineTo(n * 0.5, n * 0.92);
      ctx.stroke();
    }),
  feather: () =>
    paint(32, (ctx, n) => {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(n * 0.5, n * 0.02);
      ctx.bezierCurveTo(n * 0.92, n * 0.2, n * 0.8, n * 0.62, n * 0.52, n * 0.82);
      ctx.lineTo(n * 0.48, n * 0.82);
      ctx.bezierCurveTo(n * 0.2, n * 0.62, n * 0.08, n * 0.2, n * 0.5, n * 0.02);
      ctx.fill();
      ctx.strokeStyle = "rgba(190,190,190,1)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(n * 0.5, n * 0.06);
      ctx.lineTo(n * 0.5, n * 0.98);
      ctx.stroke();
    }),
  confetti: () =>
    paint(16, (ctx, n) => {
      ctx.fillStyle = "#fff";
      ctx.fillRect(n * 0.28, n * 0.1, n * 0.44, n * 0.8);
    }),
  streak: () =>
    paint(32, (ctx, n) => {
      const g = ctx.createLinearGradient(0, 0, 0, n);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, "rgba(255,255,255,1)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(n * 0.44, 0, n * 0.12, n);
    }),
  ring: () =>
    paint(64, (ctx, n) => radial(ctx, n, [[0, "rgba(255,255,255,0)"], [0.78, "rgba(255,255,255,0)"], [0.88, "rgba(255,255,255,1)"], [0.96, "rgba(255,255,255,0.3)"], [1, "rgba(255,255,255,0)"]])),
  chip: () =>
    paint(16, (ctx, n) => {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.moveTo(n * 0.15, n * 0.5);
      ctx.lineTo(n * 0.42, n * 0.12);
      ctx.lineTo(n * 0.86, n * 0.3);
      ctx.lineTo(n * 0.78, n * 0.82);
      ctx.lineTo(n * 0.3, n * 0.9);
      ctx.closePath();
      ctx.fill();
    }),
};

/** The texture for a particle shape: painted the first time, then the same one every time. */
export function particleTexture(name: ParticleTextureName): THREE.Texture {
  let tex = made.get(name);
  if (!tex) {
    tex = name === "speck" ? fxTexture("mote", "#ffffff") : name === "pixels" ? fxTexture("spark", "#ffffff") : DRAW[name]();
    made.set(name, tex);
  }
  return tex;
}
