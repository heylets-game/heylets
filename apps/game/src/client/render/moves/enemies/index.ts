// Every enemy's own moves (their abilities, and a retort), as moves like any other: what an enemy's ability is played as
// where it has an animation made for it. Each is a drawn figure's own performance (`perform`), put on by the renderer
// (WorldRenderer.perform), and is played in a fight and in the figure lab.
//
// Not to be imported from ../index.ts: a hero's ability and an enemy's may share an id (Pistol Shot), and the move files
// of heroes are loaded by the audio manifest, which must not pull the figures in.

import { ENEMIES, ENEMY_ABILITIES, effectOf } from "@heylets/world";
import type { FigureMove } from "../../figureStage";
import type { MoveDef } from "../types";

/**
 * How an enemy's own move is put on, from the ability's shape:
 *
 * - "burst": round its user, everyone near caught (an Ogre's Slam), a call to its own side (a Pack Leader's Howl) or for more
 *   of it (a Broodmother's Brood Swarm), a field raised round it (a Guardian's Slowing Field), or a run of its own (a Huntsman
 *   Spider's Skitter, played round it as it sets off). Played once, as it is used; each it catches just flinches.
 * - "at": thrown at a spot, landing on the hexes round it (a Cultist's Immolate), swept toward one through the hexes in front of
 *   its user (a Great Bear's Rending Cleave), or reached out over a cone or down a line toward it (a Haunt's Grave Grasp, its
 *   Ice Spear). Played once, at the spot, as it is used; each it catches just flinches. A sweep whose move strikes each hero
 *   caught in turn (`sweeps`: a Brute's Great Cleave) is a "blow" instead.
 * - "dash": straight through a line of heroes to the far end of it (a Cave Bat's Fell Swoop). Played as its user is seen to go.
 * - "blow": at one target, by hand or from afar, once for each. An enemy's retort (a slime's Acid Armor, biting back at whoever
 *   struck it) is one too, at whoever struck it.
 */
export type Staging = "burst" | "at" | "dash" | "blow";

/** The names enemies' retorts are told by (EnemyDef `retort`): a hurt from one of them is its bearer's doing, not a swing. */
export const RETORTS: ReadonlySet<string> = new Set(Object.values(ENEMIES).flatMap((e) => (e.retort ? [e.retort.name] : [])));

/** How the move for an enemy's ability (its id), or for a retort (its name), is put on. */
function stagingOf(key: string, sweeps?: boolean): Staging {
  const def = ENEMY_ABILITIES[key];
  if (!def) return "blow";
  const { reach } = def;
  if (reach.kind === "around" || reach.kind === "allies" || effectOf(def, "quake") || effectOf(def, "field") || effectOf(def, "summon") || effectOf(def, "scuttle")) return "burst";
  if (reach.kind === "dash") return "dash";
  const shape = reach.kind === "spread" ? reach.spread?.shape : undefined;
  return shape === "cluster" || shape === "blast" || shape === "cone" || shape === "line" || (shape === "sweep" && !sweeps) ? "at" : "blow";
}

/** An enemy's own move: a move, and the figure's performance it is made of. */
export interface EnemyMove extends MoveDef, Pick<FigureMove, "who" | "blurb" | "only" | "sweeps" | "ownSound" | "gait" | "again"> {
  staging: Staging;
  perform: FigureMove["perform"];
}

/** The longest anything waits for one of them to land, in seconds: longer than any takes. */
const LASTS = 8;

const asMove = (key: string, own: FigureMove): EnemyMove => {
  const staging = stagingOf(key, own.sweeps);
  const move: EnemyMove = {
    ...own,
    staging,
    gesture: "none",
    strikes: "manual",
    lasts: LASTS,
    inTurn: true,
    each: staging === "blow",
    dashes: staging === "dash",
    rocks: staging === "blow" ? "hard" : "still",
    play: (ctx) => ctx.renderer.perform(move, ctx),
  };
  return move;
};

// Every family's file beside this one gives its moves.
const files = import.meta.glob<{ moves: Record<string, FigureMove> }>(["./*.ts", "!./index.ts"], { eager: true });

/**
 * The moves, by the enemy ability's id (enemyabilities.ts), so renaming an ability loses nothing, and a bat's Bite is not a
 * wolf's. A retort (an enemy's own, with no ability) is by its name.
 */
export const ENEMY_MOVES: Readonly<Record<string, EnemyMove>> = Object.fromEntries(Object.values(files).flatMap(({ moves }) => Object.entries(moves).map(([key, own]) => [key, asMove(key, own)])));

/** What a move is called, to read: the ability's name. */
export const moveName = (key: string) => ENEMY_ABILITIES[key]?.name ?? key;

/** How a walk told as `via` an ability is gaited, if that ability's move moves its user by a walk of its own. */
export const gaitOf = (via: string | undefined): { hurry: number } | undefined => (via ? ENEMY_MOVES[via]?.gait : undefined);
