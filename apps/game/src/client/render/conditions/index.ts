// Every condition's look, found by looking in this folder. A look is one file named by the condition's kind
// (render/conditions/burning.ts) that exports `look` (what it looks like on a unit while they carry it) and/or
// `sounds`. Nothing is listed anywhere: adding a file here is all it takes, and no shared file is edited.
// ../moves/README.md says how to write one.
//
// This file and types.ts are not looks. Put anything a look needs to share in render/fx/ instead.

import { gatherLookSounds, type LookSounds } from "../../audio/moveSounds";
import type { LookDef, LookModule } from "./types";

const found = import.meta.glob<LookModule>(["./*.ts", "!./index.ts", "!./types.ts", "!./*.test.ts"], { eager: true });

const kindOf = (path: string) => path.replace(/^.*\//, "").replace(/\.ts$/, "");

const looks = new Map<string, LookDef>();
const sounds: Record<string, LookSounds> = {};
for (const [path, mod] of Object.entries(found)) {
  const kind = kindOf(path);
  if (mod.look) for (const served of [kind, ...(mod.look.also ?? [])]) looks.set(served, mod.look);
  if (mod.sounds) sounds[kind] = mod.sounds;
}

/** The look for a condition kind, if it has one. */
export const lookFor = (kind: string): LookDef | undefined => looks.get(kind);

/** The kinds of condition that have a look, sorted. */
export const looksOf = (): string[] => [...looks.keys()].sort();

const gathered = gatherLookSounds(sounds);

/** Every look's sound recipes, for the built-in synth to render (audio/synth.ts). */
export const lookRecipes = gathered.recipes;

/** Every look's sound events, for the audio engine to add to its own (audio/fightSounds.ts). */
export const lookEvents = gathered.events;

/** Whether a sound cue was declared by a look. */
export const hasLookCue = (kind: string, cue: string): boolean => `look.${kind}.${cue}` in gathered.events;
