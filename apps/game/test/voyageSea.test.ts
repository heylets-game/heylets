// A voyage's scene (src/client/zone/voyage): the sea its pieces share, what is drawn adrift on it, and a harpoon's
// flight and haul, with a stand-in for the renderer.

import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { driftField, seaOf, stationsOn, STATIONS, type VoyageOptions, type VoyageState } from "@heylets/world";
import { Adrift } from "../src/client/zone/voyage/adrift";
import { Harpoons } from "../src/client/zone/voyage/harpoons";
import type { Hull } from "../src/client/zone/voyage/hull";
import { worldOf } from "../src/client/zone/voyage/measures";
import { Sea } from "../src/client/zone/voyage/sea";
import type { WorldRenderer } from "../src/client/render/WorldRenderer";

const OPTIONS: VoyageOptions = { deck: { cols: 3, rows: 7 }, hull: 20, hold: 6 };
const voyageAt = (t: number, more: Partial<VoyageState> = {}): VoyageState => ({ sea: "calm-water", t, now: null, ms: 150_000, steers: [], taken: [], struck: [], held: {}, hull: 20, hullMax: 20, hold: [], holdMax: 6, ready: {}, boarded: 0, ...more });

/** A sea with nothing under way (its time stands still), and the pieces a harpoon needs. */
function atSea(t = 20_000) {
  const sea = new Sea({ addObject: () => {}, removeObject: () => {}, shake: () => {} } as unknown as WorldRenderer);
  sea.v = OPTIONS;
  sea.voyage = voyageAt(t);
  const hull = { holed: vi.fn() };
  const drift = new Adrift(sea, hull as unknown as Hull);
  return { sea, drift, hull, harpoons: new Harpoons(sea, drift) };
}

describe("the sea a voyage's pieces share", () => {
  let clock = 0;
  beforeEach(() => void vi.spyOn(performance, "now").mockImplementation(() => clock));
  afterEach(() => vi.restoreAllMocks());

  it("runs its time on from the server's word while she sails, and stands still in a fight", () => {
    const { sea } = atSea(5000);
    clock = 1000;
    sea.told = 1000;
    clock = 1600;
    expect(sea.now()).toBe(5000);
    sea.running = true;
    expect(sea.now()).toBe(5600);
  });

  it("swings a point round her as she heads off her course, and back again", () => {
    const { sea } = atSea();
    const at = { x: 3, y: 5 };
    expect(sea.seaAt(at)).toEqual(worldOf(OPTIONS, at));
    sea.middle.set(4, 0, 9);
    sea.turned = 0.2;
    const drawn = sea.seaAt(at);
    expect(drawn).not.toEqual(worldOf(OPTIONS, at));
    const back = sea.swing(drawn, -0.2);
    expect(back.x).toBeCloseTo(worldOf(OPTIONS, at).x);
    expect(back.z).toBeCloseTo(worldOf(OPTIONS, at).z);
  });

  it("takes a burst away once it is spent", () => {
    const { sea } = atSea();
    let left = 2;
    const burst = { group: new THREE.Group(), step: () => --left > 0 };
    sea.throwUp(burst);
    sea.burstsTick(0.1);
    expect(sea.group.children).toContain(burst.group);
    sea.burstsTick(0.1);
    expect(sea.group.children).not.toContain(burst.group);
  });
});

describe("what is adrift, and a harpoon in it", () => {
  it("draws what the rules have adrift, and takes away what has been hauled in", () => {
    const { sea, drift } = atSea();
    const field = driftField(seaOf(sea.voyage!), 20_000, []);
    expect(field.length).toBeGreaterThan(0);
    drift.draw(0);
    expect([...sea.adrift.keys()].sort()).toEqual(field.map((d) => d.n).sort());
    const n = field[0].n;
    sea.voyage = voyageAt(20_000, { taken: [n] });
    drift.draw(0);
    expect(sea.adrift.has(n)).toBe(false);
  });

  it("holes her where a rock struck, and only for a rock", () => {
    // A moment with a rock and something else adrift.
    const about = (t: number) => driftField(seaOf(voyageAt(t)), t, []).map((d) => d.kind === "rock");
    const t = Array.from({ length: 100 }, (_, i) => i * 1000).find((at) => about(at).includes(true) && about(at).includes(false))!;
    const { sea, drift, hull } = atSea(t);
    drift.draw(0);
    const is = (rock: boolean) => [...sea.adrift].find(([, m]) => (m.userData.kind === "rock") === rock)![0];
    const [rock, other] = [is(true), is(false)];
    sea.voyage = voyageAt(t, { struck: [other] });
    drift.draw(0);
    expect(hull.holed).not.toHaveBeenCalled();
    sea.voyage = voyageAt(t, { struck: [other, rock] });
    drift.draw(0);
    expect(hull.holed).toHaveBeenCalledOnce();
  });

  it("hauls a catch in along its line, and then it is aboard", () => {
    const { sea, drift, harpoons } = atSea();
    const gun = stationsOn(OPTIONS).find((s) => s.kind === "harpoon")!;
    drift.draw(0);
    const [n, model] = [...sea.adrift][0];
    const shot = harpoons.shoot(gun, model.position.clone(), true);
    harpoons.struck(shot, n, true);
    expect(drift.reeling.has(n)).toBe(true);
    harpoons.shotsTick(shot.flight + 0.01);
    expect(shot.phase).toBe("haul");
    // It is aboard as the gun is loaded again.
    expect(shot.span).toBeCloseTo(STATIONS.harpoon.reload! / 1000, 1);
    harpoons.shotsTick(shot.span + 0.01);
    expect(harpoons.shots.size).toBe(0);
    expect(drift.reeling.has(n)).toBe(false);
    expect(sea.adrift.has(n)).toBe(false);
  });

  it("brings an empty line back from a miss", () => {
    const { harpoons, drift } = atSea();
    drift.draw(0);
    const gun = stationsOn(OPTIONS).find((s) => s.kind === "harpoon")!;
    const shot = harpoons.shoot(gun, new THREE.Vector3(9, 0, 9), true);
    harpoons.struck(shot, undefined, false);
    harpoons.shotsTick(shot.flight + 0.01);
    expect(shot.phase).toBe("back");
    harpoons.shotsTick(shot.span + 0.01);
    expect(harpoons.shots.size).toBe(0);
  });
});
