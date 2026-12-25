// A little painted music note, for particles (fx/particles.ts takes a THREE.Texture as `texture`). Drawn white once,
// the first time it is wanted, so a particle's colour tints it. `single` is a quaver, `pair` two joined notes.

import * as THREE from "three";
import { PaintedTexture, penFor } from "../paintedTexture";

const made = new Map<string, THREE.Texture>();

export function noteTexture(kind: "single" | "pair" = "single"): THREE.Texture {
  const hit = made.get(kind);
  if (hit) return hit;
  const n = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const c = penFor(canvas);
  c.fillStyle = c.strokeStyle = "#fff";
  c.lineWidth = 5;
  c.lineCap = "round";
  const head = (x: number, y: number) => {
    c.beginPath();
    c.ellipse(x, y, 9, 6.5, -0.4, 0, Math.PI * 2);
    c.fill();
  };
  if (kind === "single") {
    head(24, 48);
    c.beginPath();
    c.moveTo(32, 46);
    c.lineTo(32, 12);
    c.quadraticCurveTo(46, 18, 44, 36);
    c.stroke();
  } else {
    head(14, 50);
    head(42, 44);
    c.beginPath();
    c.moveTo(22, 48);
    c.lineTo(22, 14);
    c.lineTo(50, 8);
    c.lineTo(50, 42);
    c.stroke();
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(22, 15);
    c.lineTo(50, 9);
    c.stroke();
  }
  const tex = new PaintedTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  made.set(kind, tex);
  return tex;
}
