// Every name the game can ask the audio engine for (names.ts), all at once: what the tests hold the manifest to.
// Kept apart from names.ts because it draws on everything that sounds, the fights' moves among them, and the game
// itself only ever asks for one name at a time.

import { ABILITIES, ENEMIES, ENEMY_ABILITIES, RARITIES, RESOURCE_KINDS, WEAPONS, type Biome, type EffectKind } from "@heylets/world";
import { FIGHT_SOUNDS } from "./fightSounds";
import { ATTACK_STYLES, FISHING_SOUNDS, ROLL_MOMENTS, SEA_SOUNDS, SURFACE_SOUNDS, TABLE_SOUNDS, ZONE_CONDITION_SOUNDS, ZONE_SOUNDS, soundName, type Fighter } from "./names";

const BIOMES: Record<Biome, true> = { plains: true, forest: true, undergrowth: true, hills: true, water: true, dock: true, cobble: true, mud: true, rampart: true, floor: true, wall: true, cave: true, rock: true, gate: true, fog: true, sand: true, paved: true };
const EFFECTS: Record<EffectKind, true> = { bleeding: true, burning: true, stunned: true, guarded: true, taunting: true, slowed: true, hasted: true, fumbling: true, exposed: true, prone: true, sundered: true, reeling: true, memento_mori: true, weakened: true, frozen: true, blinded: true, poisoned: true, festering: true, deep_cuts: true, venom: true, rattled: true, vit_drain: true, str_drain: true, terrifying_visage: true };

/** Every name the game can ask for. */
export function soundNames(): Set<string> {
  const names = new Set<string>();
  const add = (list: string[] | null) => list?.forEach((n) => names.add(n));
  const attacks = [...Object.values(ABILITIES).map((a) => a.name), ...Object.values(ENEMY_ABILITIES).map((a) => a.name)];
  const fighters: Fighter[] = [
    ...[...new Set(Object.values(WEAPONS).map((w) => w.classId))].filter((kind): kind is string => !!kind).map((kind) => ({ side: "hero" as const, kind })),
    ...Object.keys(ENEMIES).map((kind) => ({ side: "enemy" as const, kind })),
  ];
  for (const biome of Object.keys(BIOMES)) add(soundName.footstep(biome));
  for (const style of ATTACK_STYLES) {
    for (const a of attacks) {
      add(soundName.attack(a, style));
      add(soundName.impact(a, style));
      add(soundName.miss(a, style));
    }
  }
  // Heals come from abilities, and from the druid's Deep Roots and a troll growing back.
  const regrowth = Object.values(ENEMIES).flatMap((e) => (e.regen ? [e.regen.name] : []));
  for (const a of [...attacks, "Deep Roots", ...regrowth]) add(soundName.heal(a));
  for (const f of fighters) {
    add(soundName.attackVoice(f));
    add(soundName.hurt(f));
    add(soundName.down(f));
  }
  for (const e of Object.keys(EFFECTS)) {
    add(soundName.tick(e));
    add(soundName.effect(e));
  }
  // Fights on the tiles: their own moments, the ground, and the conditions and hurts the ground brings.
  for (const z of ZONE_SOUNDS) add(soundName.zone(z));
  for (const s of SURFACE_SOUNDS) add(soundName.surface(s));
  for (const c of ZONE_CONDITION_SOUNDS) add(soundName.effect(c));
  for (const t of ["poison", "fire"]) add(soundName.tick(t));
  for (const style of ATTACK_STYLES) add(soundName.weakImpact(style));
  for (const m of ROLL_MOMENTS) for (const side of ["hero", "enemy"] as const) add(soundName.rolled(m, side));
  [soundName.crit("hero"), soundName.crit("enemy"), soundName.healFailed(), soundName.flee(true), soundName.flee(false), soundName.yourTurn(), soundName.blip(), soundName.chime(), soundName.levelUp(), soundName.thunder()].forEach(add);
  add(["stinger.boss", "stinger.battle_start", "stinger.victory", "stinger.defeat"]);
  // On file, with nothing playing them yet: loot taken, gold paid and something picked up.
  add(["loot", ...RARITIES.map((r) => `loot.${r}`), "gold", "pickup", ...RESOURCE_KINDS.map((k) => `pickup.${k}`)]);
  for (const g of ["perfect", "good", "miss"] as const) add(soundName.chop(g));
  add(soundName.fall("timber"));
  [soundName.pick(true), soundName.rockBreak(), soundName.find("ore"), soundName.find("gem")].forEach(add);
  for (const f of FISHING_SOUNDS) add(soundName.fishing(f));
  for (const t of TABLE_SOUNDS) add(soundName.table(t));
  for (const s of SEA_SOUNDS) add(soundName.sea(s));
  add(soundName.tableWin());
  // What a move or a condition's look plays itself: `<ability id>.<cue>` and `look.<kind>.<cue>`, named by the file that declares it (render/moves, render/conditions).
  add(Object.keys(FIGHT_SOUNDS.events));
  return names;
}
