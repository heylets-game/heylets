import { describe, expect, it } from "vitest";
import { SEA_STATES, easeSea, roughen, roughness, seaFromSky, seaState } from "../src/client/render/seaState";

describe("the open sea's state", () => {
  it("is the fair sea under a clear sky and the storm's in a full storm", () => {
    expect(seaFromSky(seaState(), 0, 0, 0)).toEqual(SEA_STATES.fair);
    const storm = seaFromSky(seaState(), 1, 1, 1);
    for (const [k, v] of Object.entries(SEA_STATES.storm)) expect(storm[k as keyof typeof storm]).toBeCloseTo(v);
  });

  it("grows rougher as the weather worsens", () => {
    const skies = [[0, 0, 0], [0.5, 0, 0], [1, 0.5, 0], [1, 1, 0], [1, 1, 1]] as const;
    const rough = skies.map(([o, r, s]) => roughness(seaFromSky(seaState(), o, r, s)));
    for (let i = 1; i < rough.length; i++) expect(rough[i]).toBeGreaterThan(rough[i - 1]);
  });

  it("is only ever pushed rougher, never calmer", () => {
    const sea = roughen(seaState(SEA_STATES.rain), { swell: 1, chop: 0 }, 0.5);
    expect(sea.swell).toBeCloseTo((SEA_STATES.rain.swell + 1) / 2);
    expect(sea.chop).toBe(SEA_STATES.rain.chop);
  });

  it("eases toward a new state rather than jumping to it", () => {
    const sea = easeSea(seaState(SEA_STATES.fair), SEA_STATES.storm, 0.5, 4);
    expect(sea.swell).toBeGreaterThan(SEA_STATES.fair.swell);
    expect(sea.swell).toBeLessThan(SEA_STATES.storm.swell);
  });
});
