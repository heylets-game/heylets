// Still pictures (item icons, catches) when the browser drops the WebGL context they are drawn with: a picture is never
// kept empty, and the next one is drawn on a new renderer.

import type { WebGLRenderer } from "three";
import { describe, expect, it, vi } from "vitest";
import { isEmptyPicture, pictureRenderer } from "../src/client/render/graphics";

function fakes() {
  const made: { lost: boolean; dispose: ReturnType<typeof vi.fn>; forceContextLoss: ReturnType<typeof vi.fn> }[] = [];
  const make = vi.fn(() => {
    const r = { lost: false, dispose: vi.fn(), forceContextLoss: vi.fn(), getContext: () => ({ isContextLost: () => r.lost }) };
    made.push(r);
    return r as unknown as WebGLRenderer;
  });
  return { made, make };
}

describe("pictureRenderer", () => {
  it("draws every picture with one renderer while it holds", () => {
    const { make } = fakes();
    const pictures = pictureRenderer(make);
    expect([pictures.draw(() => "a"), pictures.draw(() => "b")]).toEqual(["a", "b"]);
    expect(make).toHaveBeenCalledTimes(1);
  });

  it("makes a new renderer when its context was dropped between pictures", () => {
    const { made, make } = fakes();
    const pictures = pictureRenderer(make);
    pictures.draw(() => "a");
    made[0].lost = true;
    expect(pictures.draw((r) => ((r as unknown) === made[1] ? "drawn anew" : "empty"))).toBe("drawn anew");
    expect(made[0].dispose).toHaveBeenCalled();
  });

  it("draws a picture again when the context goes while it is drawn, and gives none if it goes again", () => {
    const { made, make } = fakes();
    const pictures = pictureRenderer(make);
    let shots = 0;
    expect(pictures.draw(() => ((made[0].lost = true), ++shots))).toBe(2);
    expect(pictures.draw(() => ((made.at(-1)!.lost = true), "empty"))).toBeNull();
  });

  it("draws again when drawing throws because the context went, and gives no picture when it throws for another reason", () => {
    const { made, make } = fakes();
    const pictures = pictureRenderer(make);
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const goes = () => {
      if (made.length > 1) return "drawn anew";
      made[0].lost = true;
      throw new TypeError("no uniform");
    };
    expect(pictures.draw(goes)).toBe("drawn anew");
    expect(said).not.toHaveBeenCalled();
    expect(
      pictures.draw(() => {
        throw new Error("a bad model");
      }),
    ).toBeNull();
    expect(said).toHaveBeenCalledTimes(1);
    expect(make).toHaveBeenCalledTimes(2);
    said.mockRestore();
  });

  it("gives no picture for one that came out empty, and tries again when next asked", () => {
    const { make } = fakes();
    const pictures = pictureRenderer(make);
    expect(pictures.draw(() => null)).toBeNull();
    expect(pictures.draw(() => "a")).toBe("a");
  });

  it("waits a while before asking again for a renderer the browser refused", () => {
    const now = vi.spyOn(performance, "now").mockReturnValue(1000);
    const { make } = fakes();
    const refused = vi.fn(make).mockImplementationOnce(() => {
      throw new Error("no WebGL");
    });
    const pictures = pictureRenderer(refused);
    expect([pictures.draw(() => "a"), pictures.draw(() => "a")]).toEqual([null, null]);
    expect(refused).toHaveBeenCalledTimes(1);
    now.mockReturnValue(7000);
    expect(pictures.draw(() => "a")).toBe("a");
    now.mockRestore();
  });
});

describe("isEmptyPicture", () => {
  it("is empty only when every pixel is see-through", () => {
    const data = new Uint8ClampedArray(16);
    expect(isEmptyPicture({ data } as ImageData)).toBe(true);
    data[15] = 1;
    expect(isEmptyPicture({ data } as ImageData)).toBe(false);
  });
});
