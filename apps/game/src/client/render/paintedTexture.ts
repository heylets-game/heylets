// A texture painted on a 2D canvas, which keeps its picture whatever becomes of the canvas.
//
// A browser may drop the graphics memory of a page at any time: Android does it to a tab left in the background. Every
// canvas on the page then comes back blank, `willReadFrequently` ones too, and so does everything WebGL held. three.js
// puts its textures up again by itself, but a texture made of a canvas was put up again from the blank canvas: the
// Harbor's cobbles turned black, and slashes, glows and name plates, which are see-through, were not there at all. So
// the pixels are copied out of the canvas into the page's own memory as the texture is made, and it is always put up
// from those. Use this, not THREE.CanvasTexture, for anything painted once. (A canvas that is painted over and over is
// the one thing CanvasTexture is for: see `setOutlook` in world/walls.ts.)

import * as THREE from "three";

/** The 2D context to paint a texture with. Its canvas is kept where its pixels are quick to read, as they are about to be. */
export function penFor(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  return canvas.getContext("2d", { willReadFrequently: true })!;
}

/** A picture's pixels, out of the canvas and into the page's own memory. */
export function pixelsOf(canvas: HTMLCanvasElement): ImageData {
  return penFor(canvas).getImageData(0, 0, canvas.width, canvas.height);
}

/** A canvas with these pixels on it, for drawing them into another picture. A fresh one: do not keep it. */
export function canvasOf(pixels: ImageData): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  penFor(canvas).putImageData(pixels, 0, 0);
  return canvas;
}

/** A texture of a finished painting. Paint first: what is drawn on the canvas afterwards does not show (see `repaint`). */
export class PaintedTexture extends THREE.Texture<ImageData> {
  constructor(painting: HTMLCanvasElement | ImageData) {
    super(painting instanceof HTMLCanvasElement ? pixelsOf(painting) : painting);
    this.needsUpdate = true;
  }

  /** Show another painting of the same size. */
  repaint(painting: HTMLCanvasElement) {
    this.image = pixelsOf(painting);
    this.needsUpdate = true;
  }
}
