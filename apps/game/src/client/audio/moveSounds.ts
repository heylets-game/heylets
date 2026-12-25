// The sounds of one ability's move (render/moves/<ability id>.ts), declared in that file and nowhere else.
//
// A move's sound is a synth recipe (the built-in kind: filtered noise and simple tones, rendered once into a few
// takes, see synth.ts) plus how the engine plays it. The registry in render/moves/index.ts gathers every move's
// sounds and this file turns them into what the audio engine needs:
//
//   - the recipes, which synth.ts renders as `synth/move/<id>__<cue>_<take>`;
//   - the manifest events, which the engine adds to its own (`audio.add`, with every fight sound at once: fightSounds.ts).
//
// The cues a move can declare, and the event each is heard as (`slug` is the ability's display name as a sound
// name, "Chain Lightning" is "chain_lightning"; names.ts has the fallbacks each falls back to when a move has none):
//
//   attack  `attack.<slug>`   as the caster begins it (the swing, the draw, the cast), from the caster
//   impact  `impact.<slug>`   as it lands on each target it hurts, from the target
//   miss    `miss.<slug>`     as it goes wide of, or is saved by, a target
//   heal    `heal.<slug>`     as it heals a target
//   cues    `<id>.<cue>`      any extra sound the move plays itself with `ctx.sound("<cue>", at)`: a whoosh as the
//                             bolt leaves, a crackle while a ring holds, a rumble under a wave
//
// Anything a move leaves out falls back as before (`attack.melee` and so on), so a move may declare only what
// it changes. A recording bounced to `sfx/moves/<id>_<cue>_#` (apps/game/audio) wins over the built-in take.

import type { SoundEvent } from "./types";

/** A burst of filtered noise: see synth.ts noiseAt. */
export interface NoiseCue {
  filter: BiquadFilterType;
  freq: number;
  /** Slides to this by the end of the burst. */
  freqTo?: number;
  q?: number;
  attack?: number;
  decay: number;
  gain: number;
}

/** A pitched note: see synth.ts toneAt. */
export interface ToneCue {
  type: OscillatorType;
  freq: number;
  /** Glides to this by the end of the note. */
  freqTo?: number;
  attack?: number;
  decay: number;
  gain: number;
  /** A low-pass over it, in Hz. */
  cut?: number;
}

/** What a recipe draws with. Every time is in seconds from the start of the sound. */
export interface SynthKit {
  noise(at: number, o: NoiseCue): void;
  tone(at: number, o: ToneCue): void;
  /** A random number from 0 up to 1, seeded: the same take is the same every time it is rendered. */
  rnd(): number;
  /** A little random variation, 1 ± `spread`: for the pitch and level of each part, so takes differ. */
  wobble(spread: number): number;
}

/** One sound of a move. */
export interface MoveCue {
  /** How long the sound runs, in seconds (the render is no longer than this). */
  length: number;
  /** How many takes to render (each differs a little). Default 3. */
  takes?: number;
  /** Draw the sound with `k`. `take` counts from 1. */
  render(k: SynthKit, take: number): void;
  /** How the engine plays it: pitch and level variation, reverb, cooldown, group and so on (see SoundEvent). */
  play?: Partial<Omit<SoundEvent, "files" | "fallback">>;
}

/** Everything a move sounds like. */
export interface MoveSounds {
  attack?: MoveCue;
  impact?: MoveCue;
  miss?: MoveCue;
  heal?: MoveCue;
  /** Extra sounds the move plays itself (`ctx.sound(name)`), by cue name (lower case letters, digits and `_`). */
  cues?: Record<string, MoveCue>;
}

/** Declare a move's sounds (a typed identity, so the file gets completion and a check). */
export const defineSounds = (sounds: MoveSounds): MoveSounds => sounds;

/** The sounds that are the engine's own for an ability, and so named by its display name. */
const BY_NAME = ["attack", "impact", "miss", "heal"] as const;

/** A display name as a sound name: "Aimed Shot" → "aimed_shot" (the same as select.ts slug, kept here so the move files need no engine). */
export const soundSlug = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

/** A recipe as synth.ts renders it, under the cue name that is its key (`<id>__<cue>`). */
export interface MoveRecipe {
  length: number;
  takes: number;
  render: MoveCue["render"];
}

/** Sounds that come later than the game's own, with the screen that plays them: the engine adds them to what it has. */
export interface SoundSet {
  /** Manifest events. One of these beats the manifest's own of the same name. */
  events: Record<string, SoundEvent>;
  /** The recipes the events' `synth/move/...` fallbacks are rendered from, by cue (`cueKey`). */
  recipes: Record<string, MoveRecipe>;
}

/** The `synth/move/...` file key stem for one cue of one move. */
export const cueKey = (id: string, cue: string) => `${id}__${cue}`;

/**
 * Turn every move's declared sounds into recipes and manifest events. `names`: each ability id's display name, for
 * the events that are named by it.
 */
export function gatherMoveSounds(all: Record<string, MoveSounds>, names: (id: string) => string | undefined): { recipes: Record<string, MoveRecipe>; events: Record<string, SoundEvent> } {
  const recipes: Record<string, MoveRecipe> = {};
  const events: Record<string, SoundEvent> = {};
  for (const [id, sounds] of Object.entries(all)) {
    const name = soundSlug(names(id) ?? id);
    const add = (cue: string, def: MoveCue, event: string) => {
      const takes = Math.max(1, def.takes ?? 3);
      recipes[cueKey(id, cue)] = { length: def.length, takes, render: def.render };
      events[event] = { ...def.play, files: `sfx/moves/${id}_${cue}_#`, fallback: `synth/move/${cueKey(id, cue)}_#` };
    };
    for (const cue of BY_NAME) if (sounds[cue]) add(cue, sounds[cue]!, `${cue}.${name}`);
    for (const [cue, def] of Object.entries(sounds.cues ?? {})) add(cue, def, `${id}.${cue}`);
  }
  return { recipes, events };
}

/**
 * The sounds of one condition's look (render/conditions/<kind>.ts): `gain` is heard as the condition is put on
 * someone (`effect.<kind>`, the tell the fight already plays when one takes hold), and each of `cues` is one the look
 * plays itself (`ctx.sound(cue)`), as `look.<kind>.<cue>`.
 */
export interface LookSounds {
  gain?: MoveCue;
  cues?: Record<string, MoveCue>;
}

/** Declare a condition look's sounds. */
export const defineLookSounds = (sounds: LookSounds): LookSounds => sounds;

/** Turn every look's declared sounds into recipes (keyed `look_<kind>__<cue>`) and manifest events. */
export function gatherLookSounds(all: Record<string, LookSounds>): { recipes: Record<string, MoveRecipe>; events: Record<string, SoundEvent> } {
  const recipes: Record<string, MoveRecipe> = {};
  const events: Record<string, SoundEvent> = {};
  for (const [kind, sounds] of Object.entries(all)) {
    const add = (cue: string, def: MoveCue, event: string) => {
      const takes = Math.max(1, def.takes ?? 3);
      const id = `look_${kind}`;
      recipes[cueKey(id, cue)] = { length: def.length, takes, render: def.render };
      events[event] = { ...def.play, files: `sfx/moves/${id}_${cue}_#`, fallback: `synth/move/${cueKey(id, cue)}_#` };
    };
    if (sounds.gain) add("gain", sounds.gain, `effect.${kind}`);
    for (const [cue, def] of Object.entries(sounds.cues ?? {})) add(cue, def, `look.${kind}.${cue}`);
  }
  return { recipes, events };
}
