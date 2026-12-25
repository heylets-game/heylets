// Two little painted marks for particles (fx/particles.ts takes a THREE.Texture as `texture`): a bare footprint (toe end up
// the picture) and an arrow pointing up. Drawn white once, the first time one is wanted, so a particle's colour tints it.

import * as THREE from "three";
import { PaintedTexture, penFor } from "../paintedTexture";

const made = new Map<string, THREE.Texture>();

function paint(key: string, draw: (c: CanvasRenderingContext2D, n: number) => void): THREE.Texture {
  const hit = made.get(key);
  if (hit) return hit;
  const n = 64;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = n;
  const c = penFor(canvas);
  c.fillStyle = c.strokeStyle = "#fff";
  draw(c, n);
  const tex = new PaintedTexture(canvas);
  made.set(key, tex);
  return tex;
}

export function footprintTexture(): THREE.Texture {
  return paint("foot", (c) => {
    c.beginPath();
    c.ellipse(32, 26, 11, 17, 0, 0, Math.PI * 2); // ball and arch
    c.fill();
    c.beginPath();
    c.ellipse(32, 52, 7, 8, 0, 0, Math.PI * 2); // heel
    c.fill();
    for (const [x, y, r] of [[21, 6, 3.6], [29, 3, 3.6], [37, 3, 3.6], [44, 7, 3.2]]) {
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }
  });
}

export function arrowTexture(): THREE.Texture {
  return paint("arrow", (c) => {
    c.lineWidth = 8;
    c.lineCap = c.lineJoin = "round";
    c.beginPath();
    c.moveTo(32, 58);
    c.lineTo(32, 10);
    c.stroke();
    c.beginPath();
    c.moveTo(14, 28);
    c.lineTo(32, 8);
    c.lineTo(50, 28);
    c.stroke();
  });
}
