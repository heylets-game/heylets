// The apothecary and the smithy: their place among the projects, the flasks
// made for the pack. (The smithy's rules are in smithy.test.ts.)

import { describe, expect, it } from "vitest";
import {
  APOTHECARY_PROJECT,
  FLASK_RECIPES,
  THROWABLE_KINDS,
  SMITHY_PROJECT,
  flaskProblem,
  projectById,
} from "./index";

describe("the apothecary and smithy projects", () => {
  it("are open, with the agreed costs", () => {
    expect(projectById(APOTHECARY_PROJECT)).toMatchObject({ open: true, cost: { gold: 250, wood: 25, stone: 15, herbs: 20, mushrooms: 20 } });
    expect(projectById(SMITHY_PROJECT)).toMatchObject({ open: true, cost: { gold: 800, stone: 60, iron: 60, copper: 15 } });
  });
});

describe("brewing for the pack", () => {
  const room = { carried: 3, limit: 60 };

  it("has a recipe for everything a hero can drink or throw", () => {
    expect(Object.keys(FLASK_RECIPES).sort()).toEqual([...THROWABLE_KINDS].sort());
    expect(FLASK_RECIPES).toEqual({
      healing: { herbs: 3 },
      poison: { mushrooms: 2 },
      fire: { wood: 2, copper: 1 },
      oil: { bone: 2 },
      water: { fur: 1 },
      acid: { slime: 2, bone: 1 },
      slime: { slime: 2 },
      torch: { wood: 1, fur: 1 },
    });
  });

  it("brews poison from toadstools, and takes cave slime for the acid and slime flasks", () => {
    expect(flaskProblem("poison", { built: true, resources: { slime: 3, mushrooms: 1 }, carried: {}, carry: room })).toMatch(/2 mushrooms/);
    expect(flaskProblem("poison", { built: true, resources: { mushrooms: 2 }, carried: {}, carry: room })).toBeNull();
    expect(flaskProblem("acid", { built: true, resources: { slime: 2, bone: 1 }, carried: {}, carry: room })).toBeNull();
    expect(flaskProblem("slime", { built: true, resources: { slime: 1 }, carried: {}, carry: room })).toMatch(/2 slime/);
  });

  it("needs the apothecary built and the materials, and can be done again and again", () => {
    expect(flaskProblem("healing", { built: true, resources: { herbs: 3 }, carried: {}, carry: room })).toBeNull();
    expect(flaskProblem("healing", { built: true, resources: { herbs: 3 }, carried: { healing: 12 }, carry: room })).toBeNull();
    expect(flaskProblem("healing", { built: false, resources: { herbs: 3 }, carried: {}, carry: room })).toMatch(/not built/);
    expect(flaskProblem("fire", { built: true, resources: { wood: 2 }, carried: {}, carry: room })).toMatch(/2 wood, 1 copper/);
    expect(flaskProblem("elixir", { built: true, resources: { herbs: 9 }, carried: {}, carry: room })).toMatch(/does not make/);
  });

  it("needs a square of the pack for the first of a kind, and for a new stack, but not for one more on a stack", () => {
    const full = { carried: 60, limit: 60 };
    expect(flaskProblem("water", { built: true, resources: { fur: 1 }, carried: {}, carry: full })).toMatch(/pack is full/);
    expect(flaskProblem("water", { built: true, resources: { fur: 1 }, carried: { water: 4 }, carry: full })).toBeNull();
    expect(flaskProblem("water", { built: true, resources: { fur: 1 }, carried: { water: 99 }, carry: full })).toMatch(/pack is full/);
  });
});
