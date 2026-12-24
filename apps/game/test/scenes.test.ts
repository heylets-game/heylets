// Every ability, enemy, class and condition there is has a scene made up for it (dev/scenes/made.ts), and each is played
// through by the game's own playback with no screen: it comes to an end, shows all that happened, and leaves nothing
// behind. An ability with an animation of its own has to have played it.

import { playsOut, nothingLeft, fakeClock, standIn } from "./playStandIn";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ABILITIES, CONDITION_INFO, ENEMIES, ENEMY_ABILITIES, HERO_CLASSES, tacticOf } from "@heylets/world";
import type { Condition } from "../../../packages/world/src/zone/types";
import { stage, type Outcome, type Scene } from "../dev/scenes/board";
import { catalogue, find, sceneFor } from "../dev/scenes/find";
import { abilityScene, conditionScene, figureScene } from "../dev/scenes/made";
import { SCENES } from "../dev/scenes/scenes";
import { moveFor } from "../src/client/render/moves";
import { hasFx } from "../src/client/zone/abilityFx";

beforeEach(fakeClock);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Play a scene through. Gives back the moves it set going, as "who what". */
async function plays(scene: Scene): Promise<string[]> {
  const warned = vi.spyOn(console, "warn");
  const s = standIn({ lands: true });
  for (const update of stage(scene).updates) await playsOut(s, update);
  await nothingLeft(s);
  expect(warned.mock.calls).toEqual([]);
  return s.moves;
}
/** What goes wrong with each of a list, all of it said at once. */
async function wrongWith(ids: string[], run: (id: string) => Promise<string | void>): Promise<string[]> {
  const wrong: string[] = [];
  for (const id of ids) {
    const said = await run(id).catch((e: Error) => e.message.slice(0, 300));
    if (said) wrong.push(`${id}: ${said}`);
    vi.clearAllTimers();
  }
  return wrong;
}

/** Those that do nothing here but be used, for want of a ship to do it to. */
const NEEDS_A_SHIP = ["crushing_hold", "mast_grip", "deep_dive"];
/** Those with damage and no roll to hit, though nothing in their data says so. */
const SURE = ["new_moon", "north_star"];
const ALL = [...Object.keys(ABILITIES), ...Object.keys(ENEMY_ABILITIES).filter((id) => !ABILITIES[id])];
const played = async (id: string, outcome?: Outcome) => {
  const scene = abilityScene(id, { outcome });
  const moves = await plays(scene);
  if (ABILITIES[id] && moveFor(id) && !moves.some((m) => m.endsWith(` ${id}`))) return "has an animation of its own, and did not play it";
  if (!NEEDS_A_SHIP.includes(id) && !ENEMY_ABILITIES[id]?.aura && stage(scene).updates.at(-1)!.events.every((e) => e.t === "used" || e.t === "roll")) return "nothing came of it";
};

describe("a scene for anything", { timeout: 60_000 }, () => {
  it.each(Object.keys(SCENES))("kept: %s", async (id) => void (await plays(SCENES[id])));
  // (In parts, so that what is slow to work out is not one long test.)
  const part = (n: number) => ALL.filter((_, i) => i % 4 === n);
  it.each([0, 1, 2, 3])("every ability, part %i", async (n) => expect(await wrongWith(part(n), (id) => played(id))).toEqual([]));
  it("every blow, missing and at its hardest", async () => {
    const blows = ALL.filter((id) => !SURE.includes(id) && (ABILITIES[id] ? ABILITIES[id].damage && !tacticOf(id).lands : ENEMY_ABILITIES[id].damage && ENEMY_ABILITIES[id].lands.kind === "hit" && !ENEMY_ABILITIES[id].aura));
    expect(await wrongWith(blows, async (id) => {
      for (const outcome of ["miss", "crit"] as const) {
        const said = await played(id, outcome).catch((e: Error) => e.message.slice(0, 300));
        if (said) return `(${outcome}) ${said}`;
      }
    })).toEqual([]);
  });
  it("every condition", async () => expect(await wrongWith(Object.keys(CONDITION_INFO), async (id) => void (await plays(conditionScene(id as Condition))))).toEqual([]));
  it("every figure", async () => expect(await wrongWith([...Object.keys(ENEMIES), ...HERO_CLASSES.map((c) => c.id)], async (id) => void (await plays(figureScene(id))))).toEqual([]));
  // (A plain blow by hand is what the plain look is for.)
  it("no hero ability is left to the plain look", () => expect(Object.keys(ABILITIES).filter((id) => !moveFor(id) && !hasFx(id) && tacticOf(id).reach !== "melee")).toEqual([]));
});

describe("finding what is meant", () => {
  const all = catalogue(["impact.sword"]);
  const id = (asked: string) => { const hit = find(asked, all); return "found" in hit ? `${hit.found.kind}:${hit.found.id}` : hit.near.map((f) => f.id); };
  it("goes by id, by name, and by kind where there are several", () => {
    expect(id("chain_lightning")).toBe("ability:chain_lightning");
    expect(id("Chain Lightning")).toBe("ability:chain_lightning");
    expect(id("Smuggler's Route")).toBe("ability:smugglers_route");
    expect(id("hero-into-lava")).toBe("scene:hero-into-lava");
    expect(id("figure:bandit")).toBe("figure:bandit");
    expect(id("impact.sword")).toBe("sound:impact.sword");
    expect(id("lightning")).toContain("chain_lightning");
  });
  it("says what it might have been", async () => expect(sceneFor({ name: "lightning" })).rejects.toThrow(/Did you mean .*ability:chain_lightning/));
});
