// The item icons (client/ui/voxel.ts) and the catch sprites (render/catchArt.ts) when a picture cannot be drawn: the
// stand-in is not remembered, and nothing of the failed picture is left standing in the next.

import type { Scene } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** What the fake renderer does with the next pictures: draws them, draws nothing, or throws. */
const gl = vi.hoisted(() => ({ does: "draws" as "draws" | "empty" | "throws", drawn: [] as number[] }));

vi.mock("three", async (real) => {
  const three = await real<typeof import("three")>();
  class WebGLRenderer {
    debug = {};
    domElement = { filled: false, toDataURL: () => "raw" };
    setPixelRatio() {}
    setSize() {}
    setClearColor() {}
    dispose() {}
    getContext = () => ({ isContextLost: () => false });
    render(scene: Scene) {
      if (gl.does === "throws") throw new Error("a bad model");
      this.domElement.filled = gl.does === "draws";
      let meshes = 0;
      scene.traverse((o) => void ("isMesh" in o && meshes++));
      gl.drawn.push(meshes);
    }
  }
  return { ...three, WebGLRenderer };
});

/** A 2D canvas that knows only whether anything is on it. Every picture's URL is its own. */
let urls = 0;
function canvas() {
  const c = { width: 0, height: 0, filled: false, getContext: () => ctx, toDataURL: () => `picture ${++urls}` };
  const ctx = {
    canvas: c,
    globalCompositeOperation: "source-over",
    clearRect: () => (c.filled = false),
    // (Painting "source-in" only colours what is there.)
    fillRect: () => (c.filled ||= ctx.globalCompositeOperation !== "source-in"),
    drawImage: (src: { filled: boolean }) => (c.filled ||= src.filled),
    getImageData: (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(c.filled ? 255 : 0) }),
    createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData: () => {},
  };
  return c;
}

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("document", { createElement: canvas });
  vi.stubGlobal("location", { search: "" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  gl.does = "draws";
  gl.drawn = [];
});

describe("item icons", () => {
  it.each(["empty", "throws"] as const)("stand in with the flat icon for a picture that %s, and draw it when next asked", async (fault) => {
    const { voxelIconUrl } = await import("../src/client/ui/voxel");
    const { itemArtUrl } = await import("../src/client/itemArt");
    for (const name of ["cursed-doubloon", "item-flask"]) {
      gl.does = fault;
      const flat = itemArtUrl(name, "#3b82f6");
      expect(voxelIconUrl(name, "#3b82f6")).toBe(flat);
      gl.does = "draws";
      const drawn = voxelIconUrl(name, "#3b82f6");
      expect(drawn).not.toBe(flat);
      expect(voxelIconUrl(name, "#3b82f6")).toBe(drawn);
    }
  });

  it("leave nothing of a failed picture in the next", async () => {
    const { voxelIconUrl } = await import("../src/client/ui/voxel");
    voxelIconUrl("ring", "#111111");
    gl.does = "throws";
    voxelIconUrl("cursed-doubloon", "#111111");
    gl.does = "draws";
    voxelIconUrl("ring", "#222222");
    expect(gl.drawn[1]).toBe(gl.drawn[0]);
  });
});

describe("catch sprites", () => {
  it.each(["empty", "throws"] as const)("do not remember a picture that %s", async (fault) => {
    const { catchIcon } = await import("../src/client/render/catchArt");
    const { FISH } = await import("@heylets/world");
    const kind = Object.keys(FISH)[0];
    gl.does = fault;
    const blank = catchIcon(kind);
    gl.does = "draws";
    const drawn = catchIcon(kind);
    expect(drawn).not.toBe(blank);
    expect(catchIcon(kind)).toBe(drawn);
  });
});
