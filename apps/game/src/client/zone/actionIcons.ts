// Which picture each thing on a fight's bar gets: an ability, a common
// action, an item from the pack. The drawings are in actionArt.ts. Every
// weapon ability and every class ability has a picture of its own; what
// shares one (a sunken sailor's pistol, a turtle's bite) is no hero's.

import type { CommonAction, Throwable } from "@heylets/world";

export interface ActionIcon {
  name: string;
  color: string;
}

const icon = (name: string, color: string): ActionIcon => ({ name: `act-${name}`, color });

export const ABILITY_ICON: Record<string, ActionIcon> = {
  punch: icon("fist", "#8a5a2b"),
  // Paladin
  bash: icon("heavy", "#ffd23f"),
  recover: icon("recover", "#ff6b6b"),
  block: icon("shield", "#c9d6e8"),
  flail_strike: icon("flail", "#4ade80"),
  armor_crush: icon("armor-crush", "#b0a48a"),
  cleave: icon("cleave", "#ff6b6b"),
  beacon_aura: icon("beacon", "#fff7d6"),
  healing_aura: icon("healing-aura", "#5dffa0"),
  branding_strike: icon("brand", "#ff7a2a"),
  lead_the_charge: icon("lead-the-charge", "#fbbf24"),
  stoke_the_fire: icon("stoke", "#ff5a2a"),
  bolster: icon("bolster", "#9ec9ff"),
  soothing_rain: icon("rain", "#8fd3ff"),
  chain_lightning: icon("chain-lightning", "#c4b5fd"),
  roar_of_thunder: icon("thunder", "#facc15"),
  trade_winds: icon("winds", "#d9f2e6"),
  tidal_wave: icon("tidal", "#38bdf8"),
  whirlwind: icon("whirlwind", "#d9f2e6"),
  snowstorm: icon("snowstorm", "#eef7ff"),
  hurricane: icon("hurricane", "#9fc3d9"),
  sleet: icon("sleet", "#bfeaff"),
  ice_armor: icon("ice-armor", "#bfe6ff"),
  show_the_way: icon("signpost", "#fff4c2"),
  might_aura: icon("might-aura", "#ffb35c"),
  blinding_light: icon("blinding-light", "#fff2a8"),
  lighthouse_beam: icon("lighthouse-beam", "#ffd27a"),
  // Mage
  shock: icon("spark", "#c4b5fd"),
  mend: icon("heal", "#7dff9a"),
  stab: icon("dagger", "#ff6b6b"),
  eviscerate: icon("flurry", "#e23b3b"),
  bow_shot: icon("bow", "#7dff9a"),
  pistol_shot: icon("pistol", "#ffd23f"),
  pistol_whip: icon("pistol-whip", "#c9b48a"),
  scattershot: icon("scattershot", "#ffb347"),
  bludgeon: icon("bludgeon", "#e8dcc0"),
  harpoon_shot: icon("hook", "#c9d6e8"),
  barbed_line: icon("barbed-line", "#a78bfa"),
  take_aim: icon("take-aim", "#ffe08a"),
  tear: icon("tear", "#e23b3b"),
  snag: icon("snag", "#a78bfa"),
  slicing_wind: icon("slicing-wind", "#dff4ff"),
  winds_blessing: icon("winds-blessing", "#bfe8ff"),
  waterbolt: icon("bolt", "#38bdf8"),
  lightning_strike: icon("lightning-strike", "#ffe98a"),
  // Rogue
  smugglers_route: icon("route", "#a78bfa"),
  sneak: icon("sneak", "#b8c4d6"),
  pickpocket: icon("pickpocket", "#ffd23f"),
  tactical_retreat: icon("retreat", "#ff6b6b"),
  contraband_firebomb: icon("contraband-firebomb", "#ff8a3a"),
  contraband_poison: icon("contraband-poison", "#84cc16"),
  bait_and_switch: icon("switch", "#a78bfa"),
  throwing_knife: icon("throwing-knife", "#f87171"),
  smoke_bomb: icon("smoke-bomb", "#a8b0ba"),
  contraband_healing: icon("contraband-healing", "#e0453a"),
  // Druid
  thornlash: icon("thorn", "#ff8fb1"),
  rejuvenate: icon("rejuvenate", "#a3e635"),
  sea_slash: icon("slash", "#38bdf8"),
  binding_kelp: icon("binding-kelp", "#4ade80"),
  coral_burst: icon("coral-burst", "#ff8f7a"),
  restore: icon("restore", "#5eead4"),
  coral_field: icon("coral", "#ff7f6e"),
  aqueous_regeneration: icon("droplet", "#5eead4"),
  coral_armor: icon("shell", "#ff8f7a"),
  revitalizing_splash: icon("splash", "#7dffd4"),
  summon_sea_turtle: icon("turtle", "#4fb286"),
  turtle_bite: icon("fist", "#4fb286"),
  summon_sea_snake: icon("snake", "#3fb8a0"),
  snake_bite: icon("fist", "#3fb8a0"),
  summon_seagulls: icon("seagull", "#f4f2ea"),
  gull_peck: icon("fist", "#e8b534"),
  sea_anemone: icon("anemone", "#ff7ab8"),
  water_elemental_form: icon("water-form", "#4fc3f7"),
  water_slam: icon("water-slam", "#4fc3f7"),
  gush: icon("gush", "#4fc3f7"),
  whirlpool: icon("whirlpool", "#2f9fd8"),
  water_whip: icon("water-whip", "#7dd3fc"),
  // Bard
  lively_shanty: icon("shanty-lively", "#ffb020"),
  dour_shanty: icon("shanty-dour", "#6f8fff"),
  windgod_shanty: icon("shanty-wind", "#3fe0c5"),
  chorus: icon("chorus", "#ff6fa8"),
  lead_by_example: icon("banner", "#ffe08a"),
  revitalizing_shanty: icon("shanty-revive", "#7dff9a"),
  tomfoolery: icon("tomfoolery", "#e879f9"),
  go_for_it: icon("go-for-it", "#ffcf5a"),
  dissonance: icon("note", "#a78bfa"),
  encore: icon("second-wind", "#7dff9a"),
  blasting_tone: icon("blasting-tone", "#ff6b6b"),
  soothing_tone: icon("soothing-tone", "#5eead4"),
  bellows_blast: icon("shout", "#f97316"),
  hornpipe: icon("rally", "#facc15"),
  peal: icon("bell", "#a78bfa"),
  clarion_call: icon("clarion-call", "#ffd23f"),
  // Sage
  starbeam: icon("starbeam", "#fff3a8"),
  moonlight: icon("moonlight", "#bcd7ff"),
  focus_light: icon("focus-light", "#fff3a8"),
  st_elmos_fire: icon("st-elmos-fire", "#ffd166"),
  water_burst: icon("wave", "#38bdf8"),
  rust_armor: icon("rust-armor", "#c2622d"),
  falling_star: icon("falling-star", "#ffcf5a"),
  constellation: icon("constellation", "#bcd7ff"),
  new_moon: icon("new-moon", "#9aa7ff"),
  chart_a_course: icon("chart", "#ff4d4d"),
  north_star: icon("north-star", "#ffd166"),
  star_cluster: icon("star-cluster", "#fff3a8"),
  great_comet: icon("great-comet", "#cfe9ff"),
  motes_of_light: icon("motes-of-light", "#fff7c2"),
  // Warden
  sturdy_blow: icon("sturdy-blow", "#9ec9ff"),
  stand_strong: icon("stand-strong", "#9ec9ff"),
  disarming_chop: icon("disarming-chop", "#93c5fd"),
  against_the_waves: icon("breakwater", "#5fb8ff"),
  goading_strike: icon("goading-strike", "#ff6b6b"),
  throw_pike: icon("throw-pike", "#c9d6e8"),
  endure: icon("endure", "#fbbf24"),
  overwhelm: icon("overwhelm", "#ff9a4a"),
  stone_wall: icon("stone-wall", "#c9b48a"),
  depth_charge: icon("depth-charge", "#ff6b4a"),
  stay_back: icon("stay-back", "#93c5fd"),
  low_tide: icon("low-tide", "#38bdf8"),
  bulwark_strike: icon("bulwark", "#93c5fd"),
  taunt: icon("taunt", "#ff5a3c"),
  // Warlock
  hex: icon("skull", "#e879f9"),
  soul_drain: icon("drain", "#e879f9"),
  sink: icon("sink", "#2fa4c9"),
  vile_splash: icon("vile-splash", "#6dff9e"),
  drink_deeply: icon("drink-deeply", "#6dff9e"),
  pull_of_the_deep: icon("pull-of-the-deep", "#1f7fa0"),
  curse_of_drowning: icon("drown-curse", "#2fa4c9"),
  summon_sunken_sailors: icon("sailors", "#5fe0c0"),
  red_sky_at_morning: icon("red-sky", "#e2483d"),
  unholy_waters: icon("unholy", "#2fa4c9"),
  the_black_spot: icon("black-spot", "#7a6a8f"),
  summon_sea_monster: icon("sea-monster", "#c3ff5c"),
  curse_of_restlessness: icon("restless", "#9b7ad8"),
  sirens_call: icon("siren", "#7fd6e8"),
  // The sunken sailors' own
  sailor_pistol: icon("pistol", "#ffd23f"),
  sailor_scimitar: icon("slash", "#9fb59a"),
  // The sea monster's own
  monster_lash: icon("slash", "#6f9a86"),
};

export const abilityIcon = (id: string): ActionIcon => ABILITY_ICON[id] ?? ABILITY_ICON.punch;

export const COMMON_ICON: Record<CommonAction, ActionIcon> = {
  disengage: icon("disengage", "#8fd3ff"),
  jump: icon("jump", "#7dff9a"),
  shove: icon("shove", "#ff8a3a"),
  help: icon("help", "#7dff9a"),
  flee: icon("flee", "#ffd98a"),
  join: icon("note", "#ffe08a"),
};

/** A charter's picture (a charter's, in the code), by how much it says: a blank one's seal is plain tallow, then brown wax, red wax and gold with each thing more. */
export const CHARTER_ICON = (carries: number): ActionIcon => ({ name: "item-charter", color: ["#b8a77f", "#a8623a", "#d1362b", "#e0b12e"][Math.min(3, Math.max(0, carries))] });

export const ITEM_ICON: Record<Throwable, ActionIcon> = {
  healing: { name: "item-flask", color: "#e0453a" },
  poison: { name: "item-poison", color: "#84cc16" },
  fire: { name: "item-bomb", color: "#ff5a2a" },
  oil: { name: "item-flask", color: "#57534e" },
  water: { name: "item-waterskin", color: "#38bdf8" },
  acid: { name: "item-acid", color: "#e8dc2c" },
  slime: { name: "item-flask", color: "#4d7c0f" },
  torch: { name: "item-torch", color: "#ffb070" },
};
