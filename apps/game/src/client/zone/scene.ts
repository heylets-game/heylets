// The map as it is drawn: what the renderer and the tactics layer are handed (docs/shown-state.md).
//
// All of it comes from the picture (`Shown`), which lags the server's state while events play out. The state is not
// taken here, so that drawing from it by mistake does not compile: what else is needed is what never plays out, or is
// the player's own, and is named field by field in `SceneAround`.

import type { HexPos } from "@heylets/core";
import { carriesLantern, chartOf, formOf, shieldOf, tilesShown, type Shown, type Unit, type WorldMap, type ZoneView } from "@heylets/world";
import type { BackdropKind } from "../render/backdrop";
import type { RenderState } from "../render/WorldRenderer";
import type { LookUnit } from "../render/fx/lookFx";
import { TORCH_IN_HAND } from "./playHelpers";
import { badgesOf, countOf, shownConditions, turnsOf } from "./viewShared";

/** What the scene needs beyond the picture. */
export interface SceneAround {
  /** The zone's code: the terrain is built anew when it changes. */
  code: string;
  /** The ground laid. What stands on it that can change (`pois`) is the picture's. */
  map: Omit<WorldMap, "pois">;
  options: Pick<ZoneView["options"], "biome" | "voyage">;
  /** What lies round the land, where the map's scene says. */
  backdrop?: BackdropKind;
  /** The hero being played. */
  you: string;
  /** Whether the rules have that hero in a fight, so that walking is a turn's movement. */
  fighting: boolean;
  /** The hexes that can be walked to: what the player may do, so worked out from the state. */
  reach: RenderState["reach"];
  /** Whoever the playback is showing act. */
  spot: string | null;
}

export interface Scene {
  /** For the renderer (WorldRenderer.setState). */
  world: RenderState;
  /** For the tactics layer, with `world.map`. */
  surfaces: Shown["surfaces"];
  weather: Shown["weather"];
  charts: HexPos[];
}

export function sceneOf(shown: Shown, around: SceneAround): Scene {
  const { code, map, options, you, fighting, reach, spot } = around;
  const fight = shown.encounter;
  const inFight = (id: string) => !!fight?.order.includes(id);
  const turn = (id: string) => !!fight && fight.acting.includes(id) && !fight.done.includes(id);
  const prone = (u: Unit) => u.conditions.some((c) => c.kind === "prone");
  const underground = options.biome === "caves";
  const world: Scene["world"] = {
    code: `zone:${code}`,
    ...(underground ? { kind: "caverns" as const } : {}),
    you,
    // Chests and crates as the picture has them: thrown open, or knocked about and broken, as each is shown.
    // A doorway is shut ground until its door is seen to open.
    // The spoils of a place cleared stand as an open hoard where they were heaped.
    map: { ...map, tiles: tilesShown(map.tiles, shown.pois), pois: [...shown.pois, ...shown.loot.filter((s) => s.kind === "spoils").map((s) => ({ id: s.id, kind: "cache" as const, pos: s.pos, hidden: false, cleared: true, usedBy: [], enemies: [], loot: "hoard" as const }))] },
    // What lies round the land: the sea, or a void it floats over.
    backdrop: around.backdrop ?? "sea",
    // A lit torch is held in the off hand, where a shield would be.
    // One in a form (Water Elemental Form) is drawn as the form, and what is left of its HP shows as a shield.
    // (It has no outfit then: the figure builder dresses anyone who has one as a person, never as a creature.)
    heroes: shown.units.filter((u) => u.side === "hero").map((u) => ({ id: u.id, classId: formOf(u)?.kind ?? u.kind, pos: u.pos, name: u.name, outfit: formOf(u) ? undefined : u.torch ? { ...u.outfit, off_hand: TORCH_IN_HAND } : u.outfit, torch: !!u.torch || u.conditions.some((c) => c.kind === "beacon") || carriesLantern(u), effects: badgesOf(u), level: u.level, hp: u.hp, maxHp: u.maxHp, shield: shieldOf(u) + (formOf(u)?.amount ?? 0), down: u.down, ...(u.under ? { under: true } : {}), ...(u.summon ? { fleeting: true } : {}), prone: prone(u), unseen: u.conditions.some((c) => c.kind === "unseen"), active: turn(u.id) })),
    // What the dark hides is not drawn: out of a fight the server does not even send it.
    // The fallen lie where they fell, to be searched (the picture's own, while it still has them, are drawn over these).
    // One lost to a pit is not drawn at all.
    units: [
      ...shown.loot.flatMap((s) => (s.kind === "body" && s.unit && !shown.units.some((u) => u.id === s.id) ? [{ id: s.id, kind: s.unit, pos: s.pos, name: s.name, down: true }] : [])),
      ...shown.units.filter((u) => u.side === "enemy" && !u.lost && !shown.dark.includes(u.id)).map((u) => {
        const shield = shieldOf(u);
        // Its bar is up in a fight, and out of one while there is something on it to tell: a hurt, or a shield.
        const bar = inFight(u.id) || u.hp < u.maxHp || shield > 0;
        return { id: u.id, kind: u.kind, pos: u.pos, name: u.name, hp: bar ? u.hp / u.maxHp : undefined, ...(shield > 0 ? { shield: shield / u.maxHp, shieldPoints: shield } : {}), down: u.down, prone: prone(u), active: u.id === spot, hostile: inFight(u.id), effects: badgesOf(u) };
      }),
    ],
    // Lit tiles are a turn's movement; walking freely, nothing is lit. (Nor before the fight is seen to start.)
    freeRoam: !fighting || !inFight(you),
    // At sea: the open sea round her, and the camera starting as low as it goes, looking out over her deck.
    ...(options.voyage ? { openSea: true, lowView: true } : {}),
    // Underground, light comes only from torches (held, or lying where they were thrown) and fire.
    lights: underground ? Object.keys(shown.lights).map((k) => { const [q, r] = k.split(",").map(Number); return { q, r }; }) : undefined,
    reach,
  };
  return { world, surfaces: shown.surfaces, weather: shown.weather, charts: shown.units.flatMap((u) => { const mark = u.down ? undefined : chartOf(u); return mark ? [mark] : []; }) };
}

/** What each condition's look (render/conditions) is drawn from: who carries what in the picture. None with no fight to show. */
export const looksOf = (shown: Shown | null): LookUnit[] =>
  (shown?.units ?? []).map((u) => ({
    id: u.id,
    alive: u.hp > 0 && !u.down,
    shield: u.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0,
    conditions: shownConditions(u).map((c) => ({ kind: c.kind, stacks: countOf(c) ?? 1, rounds: turnsOf(c) })),
  }));
