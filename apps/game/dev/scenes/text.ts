// What the command (scripts/scene.ts) asks of the scenes with no browser: what a name is, and what happens in a scene.

import { stage } from "./board";
import { catalogue, find, pageFor, sceneFor, type Ask, type Found, type Kind } from "./find";

export { pageFor };

/** What a name is. The sounds are looked through last, and only if it is nothing else: they take the most loading. */
export async function lookUp(name: string): Promise<{ found: Found; also: Found[] } | { near: Found[] }> {
  const first = find(name, catalogue());
  if ("found" in first) return first;
  return find(name, catalogue(await soundEvents()));
}

/** The name of every sound event: the manifest's own, and the fights'. */
async function soundEvents(): Promise<string[]> {
  const [{ AUDIO }, { FIGHT_SOUNDS }] = await Promise.all([import("../../src/client/audio/manifest"), import("../../src/client/audio/fightSounds")]);
  return Object.keys({ ...AUDIO.events, ...FIGHT_SOUNDS.events });
}

/** Everything of one kind. */
export async function listed(kind: Kind): Promise<string[]> {
  const sounds = kind === "sound" ? await soundEvents() : [];
  return catalogue(sounds).filter((f) => f.kind === kind).map((f) => (f.id === f.name ? f.id : `${f.id} (${f.name})`));
}

/** What happens in a scene, by the rules: each act, and every event of it. */
export async function tell(ask: Ask): Promise<string[]> {
  const scene = await sceneFor(ask);
  const { updates } = stage(scene);
  return [scene.about, ...updates.flatMap(({ events }, n) => [`act ${n + 1}`, ...events.map(({ t, ...rest }) => `  ${t} ${JSON.stringify(rest)}`)])];
}
