// What a move file (render/moves/<ability id>.ts) is given and what it gives back. See README.md in this folder
// for how to write one; this file is only the shapes.
//
// Nothing here imports the renderer's code at run time (only its types), and nor may a move file: the move files
// are loaded by the audio manifest too (for their sounds), and a move that pulled in the renderer would pull it
// into the sound engine's start-up. A move gets everything it needs through `ctx`.

import type * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { ZoneEvent } from "@heylets/world";
import type { MoveSounds } from "../../audio/moveSounds";
import type { WorldAnchors } from "../fx/anchors";
import type { ParticleFx } from "../fx/particles";
import type { SpellFx } from "../SpellFx";
import type { WorldRenderer } from "../WorldRenderer";

/** How an ability fared against one target. */
export type MoveOutcome =
  /** It hurt them. */
  | "hit"
  /** A critical hit. */
  | "crit"
  /** It connected but barely: a weak hit (what is shown after it, a condition say, does not follow). */
  | "weak"
  /** They saved against it: it did them no harm. */
  | "saved"
  /** It missed them. */
  | "missed"
  /** It healed them. */
  | "healed"
  /** It was aimed at them and the log says nothing more of how it fared (a buff or a condition laid on them): neither a hit nor a miss. */
  | "reached";

/** How a target was forced to move by the ability (a push, a haul, a toss): where from, where to, and the way it went. */
export interface MoveShove {
  from: HexPos;
  /** The hex they ended on, null when there was nowhere to go and they were only flattened. */
  to: HexPos | null;
  /** Every hex they crossed in turn, `to` last (just `to` for a straight one hex shove). */
  path: readonly HexPos[];
  /** Hauled in on a line toward the user rather than driven off. */
  pulled: boolean;
  /** Thrown up into the air rather than driven along the ground. */
  flung: boolean;
  /** The ground at the middle of `from`, and of each hex of `path`, in order. */
  fromGround: THREE.Vector3;
  pathGround: readonly THREE.Vector3[];
  /** A unit vector over the ground from `from` to the hex they ended on (zero if they went nowhere). */
  dir: THREE.Vector3;
}

/** One unit the ability reaches. */
export interface MoveTarget {
  id: string;
  name: string;
  side: "hero" | "enemy";
  /** The hex they stood on when it was cast. */
  hex: HexPos;
  /** The ground at the middle of that hex. */
  ground: THREE.Vector3;
  /** The middle of their body at that hex (at the height of their own core: lower on a snake, higher on a gull). */
  chest: THREE.Vector3;
  outcome: MoveOutcome;
  /** Whether it was a critical hit. */
  crit: boolean;
  /** Health it took off them, 0 if none or not told. */
  damage: number;
  /** Health it gave them, 0 if none. */
  healed: number;
  /**
   * Whether what follows a blow that lands does (a curse taking hold, a rope catching): true for a hit but a weak one, which
   * hurts and does nothing more. False for a miss.
   */
  through: boolean;
  /** Where a shot at them is aimed: a person's middle on their hex, whatever they are (a crate, its own middle). */
  shotAt: THREE.Vector3;
  /** It is not a unit but a thing on the map (a crate) being struck: it has no body to follow, and nothing takes hold of it. */
  thing?: true;
  /** How the ability moved them, if it did (a push, a pull, a toss: the way and where they ended). Null if it did not, or not known (the dev toolbox). */
  shove: MoveShove | null;
  /** The middle of their body now, wherever they have got to (null once they are not on the map): follow this to ride along. */
  follow(): THREE.Vector3 | null;
  /** Their feet now. */
  feet(): THREE.Vector3 | null;
  /** The top of their head now. */
  head(): THREE.Vector3 | null;
  /** Where effects go on their body now (render/fx/anchors.ts): footprint, core, head, spots, height. One object refilled on each call; null once they are not on the map. */
  anchors(): WorldAnchors | null;
}

/** The ground on one hex as the picture showed it when the ability was used. */
export interface MoveGround {
  /** What the tile is made of (`plains`, `water`, `dock`, `sand`, `cave`...), "" if there is no tile. */
  biome: string;
  /** What lies on it (`water` for a wet puddle, `ice`, `fire`, `oil`, `poison`, `slime`, `web`), or null for bare ground. */
  surface: string | null;
}

/** One creature the ability called into the fight, and every hex it stands on (a big one fills several). */
export interface MoveSummon {
  /** The creature's unit id and its kind (`sea_monster`, `seagull`...). */
  id: string;
  kind: string;
  /** The hex it stands on (its anchor). */
  hex: HexPos;
  /** Every hex it fills. */
  hexes: readonly HexPos[];
  /** The ground at the middle of each of those hexes, in the same order. */
  ground: readonly THREE.Vector3[];
}

/** The user of the ability. */
export interface MoveCaster {
  id: string;
  name: string;
  hex: HexPos;
  /** The ground at the middle of their hex. */
  ground: THREE.Vector3;
  /** Where their hand was as it began (about chest high, a little out front). */
  hand: THREE.Vector3;
  /** Where a shot leaves them: a little higher than a person's middle on their hex, whatever they are. */
  shotFrom: THREE.Vector3;
  side: "hero" | "enemy";
  /** Their feet now. */
  feet(): THREE.Vector3 | null;
  /** The top of their head now. */
  head(): THREE.Vector3 | null;
  /** Where effects go on their body now (see MoveTarget.anchors). */
  anchors(): WorldAnchors | null;
  /** The hex they leapt to for it (a leaping blow: Lead the Charge), to carry them there (`ctx.renderer.leapAt`); null if none. */
  leapsTo: HexPos | null;
}

/** Someone standing near, whether the ability reaches them or not (MoveCtx `around`). */
export interface MoveNeighbour {
  id: string;
  side: "hero" | "enemy";
  hex: HexPos;
}

/** Everything a move is given to play with. */
export interface MoveCtx {
  /** The ability's id and display name. */
  id: string;
  name: string;
  /** The ability's colour, as the kinds already in use draw it (a hex string). */
  color: string;

  /** The renderer, for anything not here (a unit's feet, whereIs, the camera). */
  renderer: WorldRenderer;
  /** The fight's spell pieces (bolts, rings, beams, bursts, eruptions...): reuse them, they are public. */
  fx: SpellFx;
  /** The particle system: `ctx.particles.emit({...})`. */
  particles: ParticleFx;

  caster: MoveCaster;
  /** Everyone the ability reaches, with how it fared against each. Empty for an ability that only changes the ground. */
  targets: readonly MoveTarget[];
  /** The one it was aimed at, if that is someone other than its user. */
  whom: MoveTarget | null;
  /** Everyone up within this many hexes of a hex, its user too, as they stood when it was used: whoever a blow splashes, or hears a shout. */
  around(hex: HexPos, within: number): readonly MoveNeighbour[];
  /** The lines the ability draws between those it takes in, in the order they are drawn (a Constellation's). Empty for any other. */
  links: readonly (readonly [HexPos, HexPos])[];
  /** For a move that leaps from one to the next (MoveDef `leaps`): where it leaps from, null for the first (it comes from its user). */
  leaptFrom: THREE.Vector3 | null;
  /** This is the second part of one used before (an Earthquake's heave): the middle of the ground it was used from. Null for a first part. */
  again: THREE.Vector3 | null;
  /** The hexes of what a move with `handsOver` leaves, as the fight laid it (a wall may rise on fewer than the move would have drawn). Empty where none is known. */
  laid: readonly HexPos[];

  /**
   * The hex it was aimed at, null if it was not aimed (one cast round the user, or at no one). When it was aimed at a unit
   * this is the hex that unit stood on when it was used (never the hex under the pointer, which for a tall figure can be the
   * ground behind it); otherwise the hex picked.
   */
  aimed: HexPos | null;
  /** The ground at the middle of the aimed hex. */
  aimedGround: THREE.Vector3 | null;
  /** The raw hex the player pointed at, whatever it was aimed at: the way a push is thrown, where a blink goes. Same as `aimed` when no unit was aimed at. */
  pointed: HexPos | null;
  pointedGround: THREE.Vector3 | null;
  /** Every hex laid one by one for an ability that is placed (Star Cluster's stars), in the order they were laid; else the aimed hex alone, or none. */
  picked: readonly HexPos[];
  pickedGround: readonly THREE.Vector3[];
  /**
   * Every hex the ability covers: the whole area, line, cone, rows, clumps or ring round the user, exactly as the
   * rules compute the highlighted area (abilityArea). Fill all of it, not only the hexes someone stands on.
   */
  covered: readonly HexPos[];
  /** The ground at the middle of each covered hex, in the same order: what the particle shape `hexes` is given. */
  area: readonly THREE.Vector3[];
  /** The ground of each covered hex, in the same order as `covered` and `area`: pick the hexes a thing happens on by it (frost only where there is water). */
  ground: readonly MoveGround[];
  /** The ground on any hex (the rest of the map as it stood). */
  groundAt(hex: HexPos): MoveGround;
  /** The middle of everything covered (the aimed hex, if nothing is covered). */
  areaCentre: THREE.Vector3;
  /** How far the farthest covered hex is from `areaCentre`, in world units (about a hex wide at least). */
  areaRadius: number;
  /**
   * The creatures the ability called, where each landed: for a summon, whose `covered` is only the caster's own hex
   * (the spell is cast round the user and aimed at the hex the creature comes up on). Empty for an ability that calls none.
   */
  summons: readonly MoveSummon[];
  /** The ground at the middle of every hex any of `summons` fills (what the particle shape `hexes` is given), in order. */
  summonArea: readonly THREE.Vector3[];
  /** A unit vector over the ground from the caster toward where it was aimed (or toward the area's middle). */
  facing: THREE.Vector3;

  /** Where the camera is now (one object refilled each frame: read it in `every`, copy what you keep): to turn a flat thing to face the viewer rather than a unit. */
  camera(): THREE.Vector3;
  /** The ground at the middle of any hex (its top, lifted `lift` above it). */
  hexPoint(hex: HexPos, lift?: number): THREE.Vector3;
  /** A point `t` (0 to 1) of the way along an arc from `from` to `to`, `height` above the straight line at its top. */
  arc(from: THREE.Vector3, to: THREE.Vector3, height: number, t: number): THREE.Vector3;

  /**
   * Say that one target is struck now (by id or target): their flinch, damage number, log line and impact sound
   * all come as of this. `strikeAll` strikes every target in the same frame: use it for an area, a save, a blast, a
   * ring, a ground wave; never strike the targets of an area one by one in turn. A target is struck one at a
   * time only when a thing really does reach them one after another (a chain, a wave sweeping across).
   * Whatever is not struck by the time the move ends is struck anyway.
   */
  strike(who: string | MoveTarget): void;
  strikeAll(): void;
  /** Whether a target has been struck. */
  struck(who: string | MoveTarget): boolean;

  /** Run `fn` after `seconds`. Dropped if the move is cut off. */
  after(seconds: number, fn: () => void): void;
  /** Run `fn(dt, age)` every frame until it returns false. Dropped if the move is cut off. */
  every(fn: (dt: number, age: number) => boolean | void): void;
  /** Put something in the scene; it is taken out when the move is cut off or ends. Returns it. */
  add<T extends THREE.Object3D>(obj: T): T;
  /** Take something put in with `add` out of the scene. */
  remove(obj: THREE.Object3D): void;

  /**
   * For a move with `handsOver`: true when what it leaves on the ground follows it (a fight), false where nothing does
   * (the dev toolbox), so the move must close itself off there.
   */
  leaves: boolean;
  /**
   * The move's figure is ready to give way to what it leaves (only where `leaves`): `hide` takes the figure away, and is
   * run once the lasting thing is drawn, so there is no gap and never both. Keep the figure up until then.
   */
  handOver(hide: () => void): void;

  /** Whether the picture on screen shows this unit carrying this condition now. */
  holds(unitId: string, condition: string): boolean;
  /**
   * Start a look that stays: `build` runs now, and returns how to take it away. It is taken away when `until` returns
   * false (asked each frame, after `grace` seconds, since a condition is shown a beat after the cast that put it
   * on), and always when the unit dies, the fight ends or the view is left. For a ring that lasts as long as a
   * condition or the weather does. The function `build` returns is told whether the look `ended` on its own (`until`
   * went false: the condition ran out, the shield broke) or was cut short (the unit died, the fight ended): so a
   * shield can crack away where a thawing look would melt.
   */
  lasting(until: () => boolean, build: () => ((ended: boolean) => void) | void, grace?: number): void;
  /** The points of shield a unit has left on the picture on screen now (0 if none): what blows take off before their HP. By id or target. */
  shield(who: string | MoveTarget): number;
  /**
   * Start a look that stays for as long as a unit's shield does (`lasting`, until `shield(who)` reaches 0). The
   * function `build` returns is told `ended` true when the shield was spent (crack it away), false when it was cut short.
   */
  whileShielded(who: string | MoveTarget, build: () => ((ended: boolean) => void) | void, grace?: number): void;

  /**
   * Hear the fight's later events as they are shown, long after this move has played (the mark Destiny laid being claimed
   * turns after, a ricochet, a laugh, a regeneration tick). `fn` is given each event (`ZoneEvent`: filter on `t` and what
   * it is about; it is told all of them, not only this ability's) the moment it is shown, and may return `false` to stop
   * listening. Listening also stops when `until` (asked before each event) returns false, the fight ends or the view is
   * left, never with the move's own run: anything it draws then belongs to `ctx.renderer`, not `ctx.add` (which is taken
   * away as the move ends), so use `ctx.fx`, `ctx.particles` or something added to the renderer and taken away yourself.
   * Not told of events in the dev toolbox's Animations tab, which plays only the move (see `told`).
   */
  onEvent(fn: (ev: ZoneEvent) => boolean | void, until?: () => boolean): void;
  /** Whether `onEvent` is told of the fight's events here (true in a fight, false in the dev toolbox): a move that waits for an event to show something has to show a stand-in when it is false. */
  told: boolean;

  /**
   * Play one of the move's own sounds (a cue declared in its `sounds`), from `at` (a point or hex position on the
   * map) or the caster if not said; the engine places it by where it is from the camera.
   */
  sound(cue: string, at?: { x: number; z: number }, o?: { gainDb?: number; delay?: number }): void;
}

/** How the caster is shown to make the move. Every one but "blow" and "none" is followed by the move, as said. */
export type MoveGesture =
  /**
   * The caster's cast or throw, then the move begins as it ends (what most abilities use). The default. One who carries
   * a bow or a gun looses or fires it instead (its kick, flash and smoke are the figure's own), and the move begins as
   * the shot goes off: a shot's muzzle is then `muzzleAhead` (render/fx/gunShot.ts).
   */
  | "cast"
  /** The caster's arms flung wide as they burst: for a wave or blast round the user. */
  | "burst"
  /** Flung by hand, whatever else is carried: a cast that a bow or a gun has no part in. */
  | "throw"
  /** A heal or a blessing given: they turn to whoever it is for and play it or cast it, and the move begins a moment in. */
  | "bless"
  /** A guard put up: they brace behind a shield or what they hold, and the move begins a moment in. */
  | "brace"
  /** A challenge bellowed, arms thrown wide: the move begins with it. */
  | "roar"
  /** Thrown bodily at the one aimed at: the move begins as they slam into them. */
  | "charge"
  /** The caster's usual swing at the target is played as it always is, and the move plays over it as it lands (a melee ability's sparks, trail or ground wave). The move is played once; its strikes are the blow's own. */
  | "blow"
  /** Nothing: the move begins at once (it may drive its user's figure itself). */
  | "none";

/** What a move's `faces` picks the point from: what the ability was aimed at and takes in, on the ground. */
export interface MoveAim {
  /** Where a shot leaves its user (MoveCaster `shotFrom`). */
  from: THREE.Vector3;
  /** The hex it was aimed at, or where the one it was aimed at stands. */
  aimed: HexPos | null;
  /** The hexes it covers, in order. */
  covered: readonly HexPos[];
  /** Where the first line it draws starts (MoveCtx `links`), if it draws any. */
  links: readonly (readonly [HexPos, HexPos])[];
  hexPoint(hex: HexPos, lift?: number): THREE.Vector3;
}

export interface MoveDef {
  /** Other ability ids this move also serves (the file's own name always is one). */
  also?: readonly string[];
  /** How the caster is shown to make it. Default "cast". */
  gesture?: MoveGesture;
  /**
   * Played once for each it strikes, as that blow is told, with that one alone in `targets` (an arrow to each, a swing at
   * each). Left out: played once, as the ability is used, for everyone it reaches.
   */
  each?: boolean;
  /** Played as its user is seen to dash (a `jumped` event's `dash`), not as the ability is used: it carries them there itself. */
  dashes?: boolean;
  /**
   * An `each` move that leaps from one to the next by itself (lightning): only the first is cast, and each after sets off
   * from the last one struck (ctx.leaptFrom) a moment later.
   */
  leaps?: boolean;
  /** An `each` move that is seen to reach a crate too when one is struck. Left out: the crate is struck at once. (A blow by hand always is.) */
  things?: boolean;
  /**
   * The point the caster turns to for a "cast" or a "throw", from what the ability takes in. Left out: where it was aimed,
   * or the first hex it covers, or whoever it was aimed at.
   */
  faces?(o: MoveAim): THREE.Vector3 | null;
  /** How a shot of it is drawn as it is being aimed: "flat", as an arrow flies. Left out: an arc, as a spell does. */
  flight?: "flat";
  /** An `each` move the view does not draw back to take in, however far off the one it reaches (barbs bursting out of its user). */
  unframed?: boolean;
  /** What heals by it rises in: "own", motes of the ability's colour; "sung", music notes of it. Left out: plain green motes. */
  heals?: "own" | "sung";
  /** Cast and burst gestures: whether the caster draws on magic (a spell's hands) rather than a blow's. Default true for a cast, false for a burst. */
  magic?: boolean;
  /**
   * When the targets are struck. "auto" (the default): every target is struck together `lands` seconds after the move
   * begins, unless the move strikes some itself (then those it leaves are struck when it ends). "manual": only what
   * the move strikes with `ctx.strike` and `ctx.strikeAll`, and anything left is struck when `play` has run its course (see `lasts`).
   * "begins": all of them as it begins (a beam, already across them). "never": nobody is waited for, not even the gesture (a guard).
   */
  strikes?: "auto" | "manual" | "begins" | "never";
  /**
   * What it does to each it reaches is told one after another, at the fight's own pace, once it has struck. Left out: all
   * together, each as they are struck.
   */
  inTurn?: boolean;
  /**
   * It rolls out along the ground from its user as a wave does (SpellFx.wave), and what it does to each, the shove it
   * gives them too, is shown as it gets to where they stand.
   */
  rolls?: boolean;
  /** Seconds the fight waits on it before going on, at least, where what it brings is only to be seen once it has landed (a Kraken's Squid Toss). */
  holds?: number;
  /**
   * How those it strikes take it: "hard", rocked back further, as by a blow in the hand; "still", jolted where they stand
   * by no one (a burst round an enemy that has come and gone). Left out: rocked back from its user, as by a shot.
   */
  rocks?: "hard" | "still";
  /** Seconds until an "auto" move's targets are struck. Default 0.45. */
  lands?: number;
  /** Seconds a "manual" move may take before whatever it left unstruck is struck anyway. Default 3. */
  lasts?: number;
  /**
   * The ability leaves something lasting on the ground (a weather: Siren's Call's siren, a Stone Wall, a Depth Charge's
   * mine) and its move leads into it: the move calls `ctx.handOver` when it is ready to give way, and the weather is
   * not shown before. See `leaves`.
   */
  handsOver?: boolean;
  /**
   * It carries its user through the air onto the hex they took beside their target (a leaping blow: Lead the Charge),
   * with `ctx.renderer.leapAt`: so the leap told before the blow is held for it, not drawn by itself as a Jump
   * (zone/playHelpers.ts lungeBlow).
   */
  carries?: boolean;
  /** Play it. May return a function that cuts what it started short (the view is left, a new update begins). */
  play(ctx: MoveCtx): void | (() => void);
}

/** A move file's exports: its animation and its sounds. */
export interface MoveModule {
  move?: MoveDef;
  /**
   * What is shown when the thing the ability left behind goes off (a Depth Charge's mine, set off as someone is moved
   * into it). Played as a move of its own: `caster` is the one who set it, `aimed` the hex it stood on, `covered` that
   * hex and the six round it, `targets` empty (those who save or are hurt are struck by the log's own events), and its
   * `sound` cues are the file's. Use `gesture: "none"`.
   */
  detonation?: MoveDef;
  sounds?: MoveSounds;
}

/** Declare a move (a typed identity: the file gets completion and a check). */
export const defineMove = (move: MoveDef): MoveDef => move;
