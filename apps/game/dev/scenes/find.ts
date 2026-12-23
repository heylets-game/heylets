// What is meant by a name asked for (`pnpm scene`, `pnpm look`): a scene kept, an ability, a condition, a figure, a piece
// of gear or a sound, by its id or by what the game calls it. Nothing here needs a page: the command looks names up with it too.

import { ABILITIES, ENEMIES, HERO_CLASSES } from "../../../../packages/world/src/content";
import { GEAR_BASES } from "../../../../packages/world/src/gear/bases";
import { FISH } from "../../../../packages/world/src/fishcatalog";
import { slotOfRef } from "../../../../packages/world/src/gear/refs";
import { CONDITION_INFO } from "../../../../packages/world/src/zone/conditiontext";
import { ENEMY_ABILITIES } from "../../../../packages/world/src/zone/enemyabilities";
import type { Condition } from "../../../../packages/world/src/zone/types";
import { LOOKS } from "../../src/client/render/looks";
import type { Outcome, Scene } from "./board";
import { abilityScene, conditionScene, figureScene } from "./made";
import { SCENES } from "./scenes";

export type Kind = "scene" | "ability" | "condition" | "figure" | "gear" | "catch" | "sound";
/** What was asked for: a name (`ability:bite` where it is several things), or a scratch file, and how it is to be. */
export interface Ask {
  name: string;
  /** The scratch file `name` is, as the page can import it. */
  file?: string;
  by?: string;
  outcome?: Outcome;
  rounds?: number;
}
export interface Found { kind: Kind; id: string; name: string }

const plain = (s: string) => s.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Everything that has a name. `sounds`: the game's sound events, for whoever has them loaded. */
export function catalogue(sounds: string[] = []): Found[] {
  const of = (kind: Kind, all: Record<string, { name: string }>) => Object.entries(all).map(([id, { name }]) => ({ kind, id, name }));
  return [
    ...Object.keys(SCENES).map((id) => ({ kind: "scene" as const, id, name: id })),
    ...of("ability", { ...ENEMY_ABILITIES, ...ABILITIES }),
    ...of("condition", CONDITION_INFO),
    ...of("figure", ENEMIES),
    ...HERO_CLASSES.map((c) => ({ kind: "figure" as const, id: c.id, name: c.name })),
    // (Townsfolk: whoever else is drawn as a person.)
    ...Object.keys(LOOKS).filter((id) => !ENEMIES[id] && !HERO_CLASSES.some((c) => c.id === id)).map((id) => ({ kind: "figure" as const, id, name: id.replace(/_/g, " ") })),
    ...GEAR_BASES.filter((b) => slotOfRef(b.ref) !== "main_hand").map((b) => ({ kind: "gear" as const, id: b.ref, name: b.name })),
    ...Object.values(FISH).map((f) => ({ kind: "catch" as const, id: f.id, name: f.name })),
    ...sounds.map((id) => ({ kind: "sound" as const, id, name: id })),
  ];
}

/** What a name is, or else what it might have been. An id counts before a name, and what comes first in the catalogue before the rest. */
export function find(asked: string, all: Found[]): { found: Found; also: Found[] } | { near: Found[] } {
  const [, kind, rest] = /^(?:(scene|ability|condition|figure|gear|catch|sound):)?(.*)$/.exec(asked)!;
  const among = kind ? all.filter((f) => f.kind === kind) : all;
  const want = plain(rest);
  const hits = [...among.filter((f) => f.id === rest), ...among.filter((f) => f.id !== rest && (plain(f.id) === want || plain(f.name) === want))];
  if (hits.length > 0) return { found: hits[0], also: hits.slice(1) };
  const words = want.split(" ");
  return { near: among.filter((f) => words.every((w) => plain(`${f.id} ${f.name}`).includes(w))).slice(0, 12) };
}

/** The scene for what was asked. */
export async function sceneFor(ask: Ask): Promise<Scene> {
  if (ask.file) {
    const made = ((await import(/* @vite-ignore */ ask.file)) as { default?: Scene }).default;
    if (!made?.board) throw new Error("The file has no scene as its `export default`.");
    return made;
  }
  const hit = find(ask.name, catalogue());
  if ("near" in hit) throw new Error(`Nothing is called "${ask.name}".${hit.near.length > 0 ? ` Did you mean ${hit.near.map((f) => `${f.kind}:${f.id}`).join(", ")}?` : ""}`);
  const { kind, id } = hit.found;
  if (kind === "scene") return SCENES[id];
  if (kind === "ability") return abilityScene(id, ask);
  if (kind === "condition") return conditionScene(id as Condition, ask);
  if (kind === "figure") return figureScene(id);
  throw new Error(`${hit.found.name} is ${kind === "gear" ? "gear" : `a ${kind}`}, and in no scene: \`pnpm look ${ask.name}\` opens it in a browser.`);
}

/** The page something is seen or heard on (from the scenes' own server), opened by hand. */
export function pageFor(ask: Ask, found?: Found): string {
  if (!found || ["scene", "ability", "condition"].includes(found.kind)) {
    const said = Object.entries({ ...ask, name: found ? `${found.kind}:${found.id}` : ask.name }).filter(([, v]) => v !== undefined);
    return `/?${new URLSearchParams(said.map(([k, v]) => [k, String(v)]))}`;
  }
  const { kind, id } = found;
  if (kind === "gear") return `/look.html?${new URLSearchParams({ what: kind, slot: slotOfRef(id)!, focus: id })}`;
  return `/look.html?${new URLSearchParams({ what: kind, start: id })}`;
}
