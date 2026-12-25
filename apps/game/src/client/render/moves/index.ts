// Every ability's move, found by looking in this folder. A move is one file named by the ability's id
// (render/moves/chain_lightning.ts) that exports `move` (its animation) and/or `sounds`. Nothing is listed
// anywhere: adding a file here is all it takes, and no shared file is edited. README.md says how to write one.
//
// This file and types.ts are not moves. Nothing else in this folder is either: put anything a move
// needs to share in render/fx/ instead.

import { ABILITIES } from "@heylets/world";
import { gatherMoveSounds, type MoveRecipe, type MoveSounds } from "../../audio/moveSounds";
import type { MoveDef, MoveModule } from "./types";

const found = import.meta.glob<MoveModule>(["./*.ts", "!./index.ts", "!./types.ts", "!./*.test.ts"], { eager: true });

/** The file's name without its folder and extension: the ability id it is for. */
const idOf = (path: string) => path.replace(/^.*\//, "").replace(/\.ts$/, "");

const moves = new Map<string, MoveDef>();
const detonations = new Map<string, MoveDef>();
const sounds: Record<string, MoveSounds> = {};
for (const [path, mod] of Object.entries(found)) {
  const id = idOf(path);
  if (mod.move) for (const served of [id, ...(mod.move.also ?? [])]) moves.set(served, mod.move);
  if (mod.detonation) detonations.set(id, mod.detonation);
  if (mod.sounds) sounds[id] = mod.sounds;
}

/** The move for an ability id, if it has one. */
export const moveFor = (abilityId: string): MoveDef | undefined => moves.get(abilityId);

/** What is shown as an ability's lasting thing goes off (a mine), if its file has an `detonation`. */
export const detonationFor = (abilityId: string): MoveDef | undefined => detonations.get(abilityId);

/** The ids of every ability that has a move, sorted. */
export const movedAbilities = (): string[] => [...moves.keys()].sort();

const gathered = gatherMoveSounds(sounds, (id) => ABILITIES[id]?.name);

/** Every move's sound recipes, by `<id>__<cue>`, for the built-in synth to render (audio/synth.ts). */
export const moveRecipes: Record<string, MoveRecipe> = gathered.recipes;

/** Every move's sound events, for the audio engine to add to its own (audio/fightSounds.ts). */
export const moveEvents = gathered.events;

/** Whether a sound cue was declared by a move (for a warning from `ctx.sound`). */
export const hasCue = (id: string, cue: string): boolean => `${id}.${cue}` in gathered.events;
