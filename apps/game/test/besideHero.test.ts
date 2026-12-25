import { describe, expect, it } from "vitest";
import type { Poi, ZoneView } from "@heylets/world";
import { besideHero, chestGuarded, chestName, keysText, mouthOf } from "../src/client/zone/beside";

const poi = (kind: Poi["kind"], q: number, r: number, more: Partial<Poi> = {}) => ({ id: `${kind}:${q},${r}`, kind, pos: { q, r }, ...more }) as Poi;
const map = (pois: Poi[], more: object = {}) => ({ map: { pois }, options: { biome: "forest" }, start: { q: 0, r: 0 }, units: [], ...more }) as unknown as ZoneView;
const hero = { pos: { q: 5, r: 5 } };

describe("what is within a hero's reach", () => {
  it("is what stands on their hex or beside it, and is still to be used", () => {
    const got = besideHero(map([poi("gate", 5, 6), poi("cache", 7, 5), poi("crate", 5, 5), poi("glowcap", 4, 5, { cleared: true })], { lights: { "9,9": { rounds: 3 }, "6,5": { rounds: 2 } } }), hero);
    expect(got.door?.id).toBe("gate:5,6");
    expect(got.chest).toBeUndefined();
    expect(got.crate?.id).toBe("crate:5,5");
    expect(got.glow).toBeUndefined();
    expect(got.torch).toEqual({ q: 6, r: 5 });
  });

  it("is a way out only in a cave, at its mouth, or where heroes arrive if it has none", () => {
    const cave = { options: { biome: "caves" } };
    expect(besideHero(map([poi("landing", 5, 4)]), hero).atMouth).toBe(false);
    expect(besideHero(map([poi("landing", 5, 4)], cave), hero).atMouth).toBe(true);
    expect(besideHero(map([poi("landing", 9, 4)], cave), hero).atMouth).toBe(false);
    expect(mouthOf(map([], { ...cave, start: { q: 2, r: 3 } }))).toEqual({ q: 2, r: 3 });
  });

  it("knows a guarded chest while one of its band stands, and what to call things", () => {
    const band = (down: boolean) => ({ units: [{ group: "a", down: true }, { group: "a", down }] }) as unknown as ZoneView;
    expect(chestGuarded(band(false), { guard: "a" })).toBe(true);
    expect(chestGuarded(band(true), { guard: "a" })).toBe(false);
    expect(chestGuarded(band(false), {})).toBe(false);
    expect([chestName({ loot: "hoard" }), chestName({ loot: "vault" }, true), chestName({})]).toEqual(["the hoard", "The strongbox", "the chest"]);
    expect([keysText(1), keysText(3)]).toEqual(["1 key", "3 keys"]);
  });
});
