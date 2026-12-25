// How each ability looks that has no move file of its own (render/moves/<id>.ts), and the colour of every one: a table
// from the ability's id to one of the shared looks in this folder, which are moves like any other (MoveDef), drawn with the
// pieces in render/SpellFx.ts. An ability given a move file keeps only its colour here.
//
// swung.ts: blows by hand. flying.ts: what flies to each it is at. aimed.ts: what is let go at a spot, a line or an area.
// round.ts: what bursts or is laid round its user, and what is given to an ally.

import { ABILITIES, tacticOf } from "@heylets/world";
import type { SongMood } from "../../SpellFx";
import { moveFor } from "../index";
import type { MoveDef } from "../types";
import * as aimed from "./aimed";
import * as flying from "./flying";
import * as round from "./round";
import * as swung from "./swung";

export interface Look {
  color: string;
  move: MoveDef;
}

/** How each shanty's notes move, for the singer and for whoever joins in. */
export const SONG_MOOD: Record<string, SongMood> = { lively_shanty: "lively", dour_shanty: "dour", windgod_shanty: "wind", revitalizing_shanty: "warm" };

/** A hero's abilities with no move file. */
const LOOKS: Record<string, Look> = {
  falling_star: { color: "#ffcf5a", move: aimed.meteor },
  constellation: { color: "#bcd7ff", move: aimed.starlines },
  new_moon: { color: "#9aa7ff", move: aimed.snuff },
  chart_a_course: { color: "#ff4d4d", move: aimed.flare },
  north_star: { color: "#ffd166", move: round.starfire({ great: true }) },
  shock: { color: "#c4b5fd", move: flying.lightning },
  sturdy_blow: { color: "#c9b48a", move: swung.shielded },
  stand_strong: { color: "#9ec9ff", move: round.guard() },
  disarming_chop: { color: "#93c5fd", move: swung.sparks },
  against_the_waves: { color: "#5fb8ff", move: round.breaker },
  goading_strike: { color: "#ff6b6b", move: swung.goad },
  throw_pike: { color: "#c9d6e8", move: flying.pike },
  starbeam: { color: "#fff3a8", move: aimed.beam },
  st_elmos_fire: { color: "#9fd8ff", move: round.starfire({ great: false }) },
  water_burst: { color: "#38bdf8", move: flying.drench },
  rust_armor: { color: "#c0642c", move: aimed.erupts("rust") },
  bow_shot: { color: "#e8dcc0", move: flying.arrow },
  pistol_shot: { color: "#ffd23f", move: flying.bolt },
  pistol_whip: { color: "#c9b48a", move: swung.swing },
  bludgeon: { color: "#c9b48a", move: swung.swing },
  harpoon_shot: { color: "#c9d6e8", move: flying.harpoon({ hauls: true }) },
  barbed_line: { color: "#a78bfa", move: flying.harpoon() },
  snag: { color: "#a78bfa", move: flying.hook },
  take_aim: { color: "#ffe08a", move: round.aim },
  slicing_wind: { color: "#dff4ff", move: flying.blade },
  waterbolt: { color: "#38bdf8", move: flying.bolt },
  lightning_strike: { color: "#ffe98a", move: aimed.storm },
  winds_blessing: { color: "#bfe8ff", move: round.heal },
  dissonance: { color: "#c4a7ff", move: flying.sound("discord") },
  hex: { color: "#c07cf0", move: flying.sigil },
  soul_drain: { color: "#e879f9", move: flying.drain },
  sink: { color: "#2fa4c9", move: flying.sink },
  vile_splash: { color: "#84cc16", move: flying.flask },
  drink_deeply: { color: "#6dff9e", move: round.heal },
  pull_of_the_deep: { color: "#1f7fa0", move: aimed.whirl },
  thornlash: { color: "#4f8a3a", move: aimed.erupts("thorn") },
  sea_slash: { color: "#38bdf8", move: swung.swing },
  binding_kelp: { color: "#4ade80", move: aimed.erupts("kelp") },
  restore: { color: "#5eead4", move: round.heal },
  cleave: { color: "#dfe9ff", move: round.sweep },
  beacon_aura: { color: "#ffe9a8", move: round.beacon },
  healing_aura: { color: "#5dffa0", move: round.aura },
  branding_strike: { color: "#ff7a2a", move: swung.brand },
  stoke_the_fire: { color: "#ff7a2a", move: round.nova },
  bolster: { color: "#9ec9ff", move: round.wards },
  soothing_rain: { color: "#8fd3ff", move: aimed.rain },
  chain_lightning: { color: "#c4b5fd", move: flying.chain },
  roar_of_thunder: { color: "#facc15", move: aimed.thunderclap },
  trade_winds: { color: "#d9f2e6", move: aimed.gust },
  tidal_wave: { color: "#38bdf8", move: aimed.wave },
  show_the_way: { color: "#fff4c2", move: round.way },
  smugglers_route: { color: "#a78bfa", move: round.smoke },
  sneak: { color: "#b8c4d6", move: round.smokes },
  pickpocket: { color: "#ffd23f", move: swung.coins },
  tactical_retreat: { color: "#ff6b6b", move: swung.swing },
  stab: { color: "#dfe9ff", move: swung.swing },
  eviscerate: { color: "#ff8a8a", move: swung.cross },
  tear: { color: "#c9b48a", move: swung.swing },
  lively_shanty: { color: "#ffb020", move: round.song(SONG_MOOD.lively_shanty) },
  dour_shanty: { color: "#6f8fff", move: round.song(SONG_MOOD.dour_shanty) },
  windgod_shanty: { color: "#3fe0c5", move: round.song(SONG_MOOD.windgod_shanty) },
  chorus: { color: "#ff6fa8", move: aimed.chorus },
  lead_by_example: { color: "#ffe08a", move: flying.sound("heavy") },
  endure: { color: "#fbbf24", move: round.guard() },
  overwhelm: { color: "#ff9a4a", move: round.charge },
  bulwark_strike: { color: "#93c5fd", move: swung.shielded },
  taunt: { color: "#ff5a3c", move: round.taunt },
  mend: { color: "#7dff9a", move: round.heal },
  aqueous_regeneration: { color: "#5eead4", move: round.heal },
  coral_armor: { color: "#ff8f7a", move: round.guard(undefined, "bless") },
  revitalizing_splash: { color: "#5eead4", move: aimed.splash },
  summon_sea_turtle: { color: "#4fb286", move: round.called },
  curse_of_drowning: { color: "#2fa4c9", move: flying.drown },
  summon_sunken_sailors: { color: "#5fe0c0", move: round.called },
  red_sky_at_morning: { color: "#e2483d", move: aimed.omen },
  unholy_waters: { color: "#2fa4c9", move: aimed.erupts("water") },
  the_black_spot: { color: "#7a6a8f", move: aimed.spot },
  sailor_pistol: { color: "#ffd23f", move: flying.bolt },
  sailor_scimitar: { color: "#9fb59a", move: swung.swing },
  turtle_bite: { color: "#4fb286", move: swung.swing },
  rejuvenate: { color: "#a3e635", move: round.heal },
  encore: { color: "#7dff9a", move: round.sungHeal },
  blasting_tone: { color: "#ff6b6b", move: aimed.blast },
  soothing_tone: { color: "#5eead4", move: round.sungHeal },
  bellows_blast: { color: "#f97316", move: round.blare },
  hornpipe: { color: "#facc15", move: round.jig },
  peal: { color: "#ffd23f", move: flying.sound("bell") },
  clarion_call: { color: "#ffd23f", move: round.sungHeal },
  recover: { color: "#ffd23f", move: round.heal },
  block: { color: "#c9d6e8", move: round.guard() },
  bash: { color: "#dfe9ff", move: swung.thud },
  armor_crush: { color: "#dfe9ff", move: swung.sparks },
};

/** The colours of those with one (MoveCtx `color`). */
const COLORS: Record<string, string> = {
  destiny: "#c4b5fd",
  star_cluster: "#fff3a8",
  meteor_shower: "#ff9a3a",
  great_comet: "#cfe9ff",
  motes_of_light: "#fff7c2",
  moonlight: "#bcd7ff",
  focus_light: "#fff3a8",
  scattershot: "#ffb347",
  coral_burst: "#ff8f7a",
  might_aura: "#ffb35c",
  blinding_light: "#fff2a8",
  lighthouse_beam: "#ffd27a",
  whirlwind: "#d9f2e6",
  snowstorm: "#eef7ff",
  hurricane: "#9fc3d9",
  sleet: "#bfeaff",
  ice_armor: "#bfe6ff",
  contraband_firebomb: "#ff8a3a",
  contraband_poison: "#84cc16",
  bait_and_switch: "#a78bfa",
  throwing_knife: "#dfe9ff",
  smoke_bomb: "#a8b0ba",
  contraband_healing: "#e0453a",
  revitalizing_shanty: "#7dff9a",
  tomfoolery: "#e879f9",
  go_for_it: "#ffcf5a",
  imbue_vigor: "#ffcf5a",
  wave_of_mutilation: "#a78bfa",
  lead_the_charge: "#fbbf24",
  stone_wall: "#c9b48a",
  depth_charge: "#7d8a96",
  stay_back: "#93c5fd",
  low_tide: "#38bdf8",
  momentum: "#c9b48a",
  deflect: "#c9b48a",
  coral_field: "#ff7f6e",
  summon_sea_snake: "#3fb8a0",
  summon_seagulls: "#f4f2ea",
  deluge: "#38bdf8",
  sea_anemone: "#ff7ab8",
  water_elemental_form: "#4fc3f7",
  water_slam: "#4fc3f7",
  gush: "#4fc3f7",
  whirlpool: "#2f9fd8",
  water_whip: "#7dd3fc",
  summon_sea_monster: "#c3ff5c",
  curse_of_restlessness: "#9b7ad8",
  sirens_call: "#7fd6e8",
  mano_wars_sting: "#c084fc",
  dashed_upon_the_rocks: "#7dd3fc",
  monster_lash: "#6f9a86",
  snake_bite: "#3fb8a0",
  gull_peck: "#e8b534",
};

/**
 * How a crate is seen to be struck by an ability with a move file, which is for whoever it reaches. (One whose gesture is a
 * blow needs no saying: a crate is swung at as anyone is.)
 */
const AT_THINGS: Record<string, MoveDef> = {
  throwing_knife: flying.arrow,
  tomfoolery: flying.sound("discord"),
  wave_of_mutilation: flying.sound("heavy"),
  gush: flying.bolt,
  mano_wars_sting: flying.bolt,
  lead_the_charge: swung.swing,
};

/**
 * What enemies shoot and cast that have no move of their own for it (render/moves/enemies). Any other is a blow up close,
 * or (an attack on everyone at once) a ring.
 */
const ENEMY_LOOKS: Record<string, Look> = {
  volley: { color: "#e8dcc0", move: flying.arrow },
  rain_of_arrows: { color: "#e8dcc0", move: flying.arrow },
  dark_bolt: { color: "#a78bfa", move: flying.bolt },
  immolate: { color: "#ff7a2a", move: aimed.lob },
  acid_splash: { color: "#f0e44a", move: flying.bolt },
  frost_mote: { color: "#bfeaff", move: flying.bolt },
  icy_bomb: { color: "#bfeaff", move: aimed.lob },
};

const PLAIN_ENEMY = { blow: { color: "#ff6b6b", move: swung.swing }, all: { color: "#ff6b6b", move: round.ring(3.6) } };

/**
 * What answers a blow of itself, by the name its hit is told by (combat.ts), out of the one struck at the one it reaches,
 * with nobody swinging: barbs out of armor (Barnacle Mail's Thorns), and a blow turned aside onto someone else (Deflect).
 */
export const ANSWERS: Record<string, MoveDef> = {
  thorns: flying.barbs({ color: "#c9bea2", tip: "#f6f0e0", chips: "#8a8170" }),
  deflect: flying.ricochet({ color: "#93c5fd" }),
};

/**
 * How a hero's or an enemy's ability (by its id) looks: its colour, and the move it is played as, its own file's if it has
 * one. An enemy's own moves are found by who uses it (zone/ownMoves.ts); this is how it looks for anyone else. `onAll`: an
 * enemy's attack was on everyone at once, at no one.
 */
export function lookFor(what: string, onAll = false): Look {
  if (!ABILITIES[what]) return ENEMY_LOOKS[what] ?? PLAIN_ENEMY[onAll ? "all" : "blow"];
  const look = LOOKS[what];
  const move = moveFor(what) ?? look?.move ?? (tacticOf(what).reach === "melee" ? swung.swing : flying.bolt);
  return { color: look?.color ?? COLORS[what] ?? "#dfe9ff", move };
}

/** The move a crate is seen to be struck by, if this ability's is not its own (`undefined`: it is). */
export const atThing = (what: string): MoveDef | undefined => AT_THINGS[what];

/** Whether a look was chosen for it here or in a move file, and it is not drawn with the plain one lookFor falls back on. */
export const hasLook = (what: string): boolean => !!moveFor(what) || what in LOOKS || what in ENEMY_LOOKS;
