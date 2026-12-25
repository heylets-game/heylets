import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const CLIENT = join(import.meta.dirname, "../src/client");

/** The one canvas that is painted over and over and handed to the renderer as it is: another view's own (`setOutlook`). */
const LIVE = "new THREE.CanvasTexture(outside.canvas)";

describe("painted textures", () => {
  // A browser that drops a page's graphics memory blanks its canvases, and a CanvasTexture is then put up again blank:
  // black ground, and slashes that are not there (render/paintedTexture.ts).
  it("are never made straight from a canvas", () => {
    const found = readdirSync(CLIENT, { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f))
      .flatMap((f) =>
        readFileSync(join(CLIENT, f), "utf8")
          .split("\n")
          .filter((line) => /new (THREE\.)?(Canvas)?Texture\(/.test(line) && !line.includes(LIVE))
          .map((line) => `${f}: ${line.trim()}`),
      );
    expect(found).toEqual([]);
  });
});
