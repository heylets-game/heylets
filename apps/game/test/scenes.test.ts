import { describe, expect, it } from "vitest";
import { SCENES, stage } from "../dev/scenes/scenes";

// The scenes are only looked at when somebody asks (dev/scenes): this says when a change to the rules has broken one.
describe("the scenes", () => {
  it.each(Object.entries(SCENES))("%s comes out as wanted", (_, scene) => {
    const { updates } = stage(scene);
    expect(updates).toHaveLength(scene.acts.length);
  });
});
