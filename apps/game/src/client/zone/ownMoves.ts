// Which move a fight plays for an enemy's ability: its own (render/moves/enemies), where its kind has one made for it. It
// has to be reached from the fight's events, and the ability's usual look (a bolt, a ring, a lob: render/moves/looks) must not
// get in first, so it is asked for here before that is.

import { ENEMIES, ENEMY_ABILITIES } from "@heylets/world";
import { ENEMY_MOVES, type EnemyMove } from "../render/moves/enemies";

const BY_NAME = new Map(Object.values(ENEMY_ABILITIES).map((a) => [a.name, a]));

/**
 * The enemy ability an event is about: the one it names by id (`ability`, told with the event), or else the one called
 * `name`, as the kind `kind` has it: several kinds have abilities of the same name that work differently (a Giant
 * Spider's Web Spit, a Spiderling's Bite), so its user's own comes first. Any other by that name, if its kind has none
 * (or none is known). A tab left open on an older build is told no id, and goes by the name.
 */
export function enemyAbilityNamed(name: string, kind?: string, ability?: string) {
  if (ability && ENEMY_ABILITIES[ability]) return ENEMY_ABILITIES[ability];
  const own = kind ? ENEMIES[kind.split("|")[0]]?.abilities.map((id) => ENEMY_ABILITIES[id]).find((a) => a?.name === name) : undefined;
  return own ?? BY_NAME.get(name);
}

/**
 * Whether a move of its own (an EnemyMove's `who`, and `only` where it is shared out) is played for this unit: only
 * for the kinds it was made for, since abilities of the same name are had by others (a bat's Bite is not a wolf's,
 * nor a hero's sea turtle's). A rendered unit's `kind` is its sprite key (spriteKey): the kind is what is before the
 * first "|".
 */
export function playsFor(move: { who: string; only?: readonly string[] }, unit: { kind: string }): boolean {
  const kind = unit.kind.split("|")[0];
  return (move.only ?? [move.who]).includes(kind);
}

/**
 * The move of its own `unit` plays for an ability, if it has one: the ability's (ENEMY_MOVES is keyed by ability id,
 * so renaming one loses nothing), found by its `ability` id if the event told one, else by its `name` as the unit's kind
 * has it; a retort has no ability, and is keyed by its name. Played only if it is for the unit's kind (playsFor).
 */
export function ownMove(name: string, unit: { kind: string }, ability?: string): EnemyMove | undefined {
  const id = enemyAbilityNamed(name, unit.kind, ability)?.id;
  const move = (id && ENEMY_MOVES[id]) || ENEMY_MOVES[name];
  return move && playsFor(move, unit) ? move : undefined;
}
