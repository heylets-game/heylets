// The stock look of every humanoid sprite: palette, headgear and weapon per
// hero class, NPC or enemy kind. Pure data with no three.js or DOM, so the
// Worker can import it to validate admin palette overrides.

export const HATS = ["helm", "wizard", "hood", "horns", "leaves", "feather", "tricorn", "circlet", "brim", "turban", "kerchief", "watchcap", "greathelm", "diver", "coral", "lamphelm", "none"] as const;
export type Hat = (typeof HATS)[number];
export const LOOK_WEAPONS = ["sword", "staff", "gutting_knives", "club", "bow", "lute", "orb", "lantern", "scroll", "pack", "basket", "axe_shield", "grimoire", "smith_hammer", "paddle", "cleaver", "dop", "magnifier", "cutlass", "dirk", "foghorn_axe", "blunderbuss", "pistol", "coral_staff", "mace", "ships_anchor", "driftwood_staff", "crooked_staff", "ritual_dagger", "sword_shield", "none"] as const;
export type Weapon = (typeof LOOK_WEAPONS)[number];

export interface Look {
  skin: string;
  hair: string;
  body: string;
  legs: string;
  accent: string;
  hat: Hat;
  weapon: Weapon;
  /** Colour of the hat, where it is not the body's. */
  hatColor?: string;
  /** Tall boots of this colour, turned down at the top, in place of the usual plain shoes. */
  boots?: string;
  /** A brass plate of this colour over the shoulders, bolted round, that a diving helmet seats on. */
  corselet?: string;
  /** Eyes that glow this colour, over the eyes the face is drawn with (a drowned thing's). */
  glowEyes?: string;
  /** The glowing eyes light only while a spell is cast, not all the time. */
  glowOnCast?: boolean;
  /** A scarf of this colour pulled up over the mouth and nose, its end hanging down the chest. */
  mask?: string;
  /** A band of this colour round the brow (under the hat, if there is one), knotted behind with two short tails. */
  bandana?: string;
  /** A kerchief knotted on the side of the head, not behind. */
  knotSide?: boolean;
  /** A shirt with no sleeves: the arms bare from the shoulder. */
  sleeveless?: boolean;
  /** A vest of this colour over the shirt, open down the front. */
  vest?: string;
  /** Leather of this colour: a strap from the shoulder across the chest, and a belt with pouches at the hips. */
  straps?: string;
  /** The colour of a band round a hood's face opening; without one, its edge is outlined like any other. */
  hoodTrim?: string;
  /** Kelp of this colour growing up round the torso from the waist to the shoulders, in winding vines with fronds. */
  vines?: string;
  /** Bands of this colour round the chest over the tunic, like a lighthouse's. */
  stripes?: string;
  /** A scallop shell of this colour on each shoulder. */
  shell?: string;
  /** Gold epaulettes of this colour on the shoulders, fringed. */
  epaulettes?: string;
  /** A necklace of teeth round the throat, with a stone of this colour at the middle. */
  teeth?: string;
  /** The colour of a long coat (its skirts, sleeves and fronts), where it is not the body's. */
  coatColor?: string;
  /** The colour of a long coat's edges, where it is not the accent. */
  coatTrim?: string;
  /** Barnacles and a little coral grown over the shoulders, as on something long under the sea. */
  barnacles?: boolean;
  /** A sash of this colour knotted at the hip, its long ends hanging in waves down the leg. */
  sash?: string;
  /** A full-length coat over the legs, for travellers. */
  coat?: boolean;
  /** A mustache, in the hair's colour, on a stock figure (a hero's own is in their appearance). */
  mustache?: "bushy" | "pencil" | "handlebar" | "walrus";
  /** A beard, in the hair's colour, on a stock figure. */
  beard?: "stubble" | "goatee" | "full";
  /** An apron of this colour over the clothes: a bib on the chest and a skirt to the knees. */
  apron?: string;
  /** The nose on a stock figure, where it is not the usual pointy one: `bulbous` is big, round and ruddy. */
  nose?: "button" | "broad" | "long" | "hooked" | "bulbous";
  /** The eyes on a stock figure, where they are not the usual round ones. */
  eyes?: "big" | "beady" | "narrow" | "sleepy" | "fierce";
  /** The hair on a stock figure, where it is not left to the face its kind is given (which may be bald). */
  hairStyle?: "short" | "long" | "ponytail" | "bun" | "braids" | "bald";
  /** Tattoos in this ink (1 for the first of INK_COLORS), painted on the bare skin: zigzags and bands on bare forearms, marks on the brow and cheeks and over the crown (figures.ts tattooCells). */
  tattoos?: number;
  /** Spikes of this colour studding its armour: a fan of them off each shoulder and gauntlet, down a great helm's sides, and all round a shield's rim (figures.ts spike). */
  spikes?: string;
  /** Carried bent forward at the hips by this many radians (about 0.3 is a stoop), its head lifted to look ahead: an old crone's. Down, it lies flat like anyone. */
  stoop?: number;
  /** A jeweller's loupe of this colour: a short tube with a glass in it over one eye, on a leather band round the brow. */
  loupe?: string;
}

export const LOOKS: Record<string, Look> = {
  // The Paladin keeps the light: a steel helm with a little lantern burning on top, a white surcoat banded in
  // lighthouse red, and sturdy boots.
  paladin: { skin: "#f1c9a5", hair: "#8a5a2b", body: "#ece6d6", legs: "#5b6475", accent: "#c23b30", hat: "lamphelm", weapon: "mace", stripes: "#c23b30", boots: "#4a3a2e" },
  // The Mage is a storm witch of the open deck: a hood, eyes alight with lightning, a tattered sea-green robe over
  // dark trousers, a necklace of teeth, a teal sash, and a driftwood staff grown over with barnacles.
  mage: { skin: "#e8c4a6", hair: "#6b5440", body: "#2f5f5c", legs: "#2a2d2c", accent: "#7fd8ff", hat: "hood", hatColor: "#24403e", weapon: "staff", coat: true, coatTrim: "#1f3836", sash: "#3a6d70", glowEyes: "#8fe0ff", glowOnCast: true, teeth: "#3fb8a8", boots: "#2a2622" },
  // The Rogue is a smuggler: a cloth band round the brow, a long dark coat over an olive shirt, belts and straps
  // with pouches, and two knives.
  rogue: { skin: "#d9a67c", hair: "#1f1c22", body: "#5a5a3e", legs: "#3d3e2e", accent: "#7a3a34", hat: "none", weapon: "gutting_knives", bandana: "#8a8370", coat: true, coatColor: "#2a3038", coatTrim: "#1c2126", straps: "#5a3d26", boots: "#1f1f22" },
  // The Druid tends the reef: a crown of branching coral on a band of kelp, a sea-green tunic, a scallop shell on
  // each shoulder, kelp growing up round the torso, and a kelp sash whose ends sway with the tide.
  druid: { skin: "#c99a74", hair: "#4a3a26", body: "#2f6b5e", legs: "#3a4a3a", accent: "#ff8a6b", hat: "coral", hatColor: "#ef7a5f", weapon: "driftwood_staff", sash: "#3d6b2e", shell: "#f0dcc8", vines: "#8a7a2a" },
  // The Bard sings at the capstan: a red bandana knotted at the side, a sleeveless linen shirt under a weathered teal vest, a red
  // sash, olive trousers and boots.
  bard: { skin: "#d9a67c", hair: "#3a2a20", body: "#e3d9c0", legs: "#4f5440", accent: "#e0b12e", hat: "kerchief", hatColor: "#a8322a", knotSide: true, weapon: "lute", sleeveless: true, vest: "#4f6463", sash: "#a8322a", straps: "#5a3d26", boots: "#4a3426" },
  // The Sage is the ship's navigator: a tricorn over a red band, long grey hair, a teal captain's coat edged in gold
  // with gold epaulettes, a red sash, and a glowing armillary sphere on the palm.
  sage: { skin: "#e3b897", hair: "#c9c9cc", body: "#1f4a46", legs: "#2a2420", accent: "#f2d675", hat: "tricorn", hatColor: "#1f2826", weapon: "orb", coat: true, coatTrim: "#c9a24a", bandana: "#7a2a2a", epaulettes: "#d4ab4a", sash: "#6b2a2a", boots: "#3a2c22" },
  // The Warden is a deep-sea diver: a brass helmet with a glass port, a brass plate on the shoulders, a canvas suit
  // and lead-weighted boots. The sea does not move them, and neither will you.
  warden: { skin: "#d9a67c", hair: "#3a2a20", body: "#8f7f5c", legs: "#7d6f50", accent: "#e8742e", hat: "diver", hatColor: "#c2893a", weapon: "ships_anchor", boots: "#4a4a52", corselet: "#c2893a" },
  // The Warlock is a captain the sea gave back: a dripping tricorn over a red band, eyes alight, a long sea-dark coat
  // edged in tarnished gold, a red sash, barnacles on the shoulders, and a dark, clasped grimoire.
  warlock: { skin: "#a3aca4", hair: "#2a2f2c", body: "#1f2e2b", legs: "#1a1f1e", accent: "#b06cff", hat: "tricorn", hatColor: "#1d2624", weapon: "grimoire", coat: true, coatTrim: "#a8863a", sash: "#6b2230", bandana: "#6b2230", glowEyes: "#c48bff", glowOnCast: true, boots: "#1d1f1f", barnacles: true },
  // Traveling salesmen (packages/world/src/salesman.ts): each one easy to tell from the crew at a glance, and each
  // dressed for the sea. The curio seller came in on a trading ship: a plum kerchief, a shirt striped in plum, a gold
  // sash and a lantern to show her wares by.
  salesman_curio: { skin: "#f1d3b8", hair: "#1f1a24", body: "#e8dfcc", legs: "#2a1838", accent: "#e0b12e", hat: "kerchief", hatColor: "#5b2f63", weapon: "lantern", stripes: "#5b2f63", sash: "#c9a24a", straps: "#4a2a3a", boots: "#2a1f2e" },
  salesman_plans: { skin: "#d9a67c", hair: "#9a9aa2", body: "#e3dccb", legs: "#24323a", accent: "#e8dcc0", hat: "kerchief", hatColor: "#3f6fa8", knotSide: true, weapon: "scroll", vest: "#2f5f73", straps: "#5a3d26", boots: "#3a2c22" },
  salesman_far: { skin: "#b07a52", hair: "#2a1c14", body: "#c96a2a", legs: "#4a2f1e", accent: "#2f8c8a", hat: "turban", hatColor: "#f2e6c8", weapon: "pack", coat: true, coatTrim: "#2f8c8a", sash: "#2f8c8a", boots: "#4a2f1e" },
  salesman_herbs: { skin: "#e3c2a2", hair: "#ececec", body: "#5a6b3a", legs: "#3e4a2a", accent: "#a6d06a", hat: "hood", weapon: "basket", coat: true, coatTrim: "#3a4a2a", sash: "#3d6b2e", teeth: "#a6d06a" },
  // The pub's regulars (packages/world/src/regulars.ts): Harbor folk, plainer than the salesmen. Gretta mends nets in a
  // work apron; Bosun Pike keeps his gold-edged coat and mustache; Wen the carpenter works bare-armed in a leather
  // apron; Old Moss, who kept the lighthouse, wears an oilskin coat and sou'wester; Dacey, a smuggler allegedly,
  // dresses like one.
  regular_gretta: { skin: "#e8b891", hair: "#c9743a", body: "#2f8c8a", legs: "#3a404c", accent: "#e8dcc0", hat: "kerchief", hatColor: "#b9433d", knotSide: true, weapon: "basket", sleeveless: true, apron: "#c9b98f", boots: "#3a2c22" },
  regular_pike: { skin: "#d9a67c", hair: "#d9d9e3", body: "#2d3a5a", legs: "#1f2433", accent: "#e0b12e", hat: "brim", hatColor: "#1f2433", weapon: "none", coat: true, coatTrim: "#c9a24a", mustache: "walrus", boots: "#141820" },
  regular_wen: { skin: "#c9a27c", hair: "#5a3d22", body: "#d8cfb4", legs: "#4a3a26", accent: "#e8dcc0", hat: "none", weapon: "club", bandana: "#5a3d22", sleeveless: true, apron: "#8a6440", boots: "#3a2c22" },
  regular_moss: { skin: "#f1c9a5", hair: "#ececec", body: "#3f6fa8", legs: "#2d357a", accent: "#f2d675", hat: "brim", hatColor: "#d1a83c", weapon: "lantern", coat: true, coatColor: "#d1a83c", coatTrim: "#a8862a", mustache: "bushy", boots: "#2a2420" },
  regular_dacey: { skin: "#b07a52", hair: "#1a1424", body: "#3a3030", legs: "#1f1f1f", accent: "#b9433d", hat: "none", weapon: "pack", bandana: "#b9433d", coat: true, coatColor: "#20242b", coatTrim: "#141820", straps: "#3a2a1c", boots: "#141414" },
  // Hollis, the trader at his counter in Charter & Trade (packages/world/src/keepers.ts): an old first mate who finds work for others now,
  // in a red knit cap, a striped shirt under a plain navy pea coat, a grey mustache, and his scroll of terms.
  dealer: { skin: "#e3b48c", hair: "#8a8a90", body: "#e8dfcc", legs: "#2a3040", accent: "#c9a24a", hat: "watchcap", hatColor: "#9a3a2c", weapon: "scroll", coat: true, coatColor: "#26324a", coatTrim: "#1a2233", stripes: "#26324a", mustache: "bushy", boots: "#2a2220" },
  // The keepers of the smithy and the apothecary (packages/world/src/keepers.ts): the smith bare-armed in a leather apron
  // with her forging hammer, a red kerchief knotted at the side keeping her hair out of the fire; the apothecary in a long green coat and hood
  // (a hood, not a wide hat, so the brim does not hide his stirring), with the paddle he stirs his cauldron with.
  keeper_smith: { skin: "#d9a67c", hair: "#3a2a20", body: "#6b4a34", legs: "#3a3030", accent: "#8b95a5", hat: "kerchief", hatColor: "#b9433d", knotSide: true, weapon: "smith_hammer", sleeveless: true, apron: "#4a3426", boots: "#2a2220" },
  keeper_apothecary: { skin: "#e8c2a0", hair: "#d9d9e3", body: "#3e6a44", legs: "#2a3a2e", accent: "#f2d675", hat: "hood", hatColor: "#2f5a3a", weapon: "paddle", coat: true, coatTrim: "#c9a24a", straps: "#4a3426" },
  // The galley's cook: a big, weathered man with small beady eyes, a great red nose and a heavy black mustache, in a slate shirt under a stained linen
  // apron, a cook's cloth cap wound round his head, and the cleaver he is never seen without.
  keeper_cook: { skin: "#c98f68", hair: "#2a1c14", body: "#5f6f7a", legs: "#4a3a2e", accent: "#7a3a22", hat: "turban", hatColor: "#ece7d8", weapon: "cleaver", mustache: "walrus", apron: "#e2d9c2", nose: "bulbous", eyes: "beady" },
  // The chartmaker (the chartmaker, in the code): a spare, grey-haired woman with narrow eyes, in a blue-grey shirt with
  // the sleeves off under a canvas apron, and in her hand the magnifying glass she goes over a chart with.
  keeper_chartmaker: { skin: "#e3bd9c", hair: "#7c828f", hairStyle: "bun", body: "#4f6478", legs: "#3a3d48", accent: "#7fd0ff", hat: "none", weapon: "magnifier", sleeveless: true, apron: "#b9b3a4", eyes: "narrow", boots: "#2a2622" },
  // The fishmonger at the shack by the pier (packages/world/src/fishmonger.ts): an old sailor gone ashore, in a
  // yellow oilskin raincoat with the hood up over a navy jersey, a grizzled full beard and a scowl, and black sea
  // boots; empty-handed. (Old Moss wears oilskins too, but a sou'wester and no hood or beard.)
  keeper_fishmonger: { skin: "#c98f68", hair: "#8a8a86", body: "#25324a", legs: "#2a2f38", accent: "#f2c230", hat: "hood", hatColor: "#f2c230", hoodTrim: "#c99a1a", weapon: "none", coat: true, coatColor: "#f2c230", coatTrim: "#c99a1a", beard: "full", mustache: "bushy", eyes: "fierce", nose: "broad", boots: "#16181c" },
  // The boatman who pilots the crew's ferry (packages/world/src/voyage/ships.ts, FERRY): a weathered man in a navy
  // watch cap, a striped jersey under a brown leather vest, a walrus mustache and tall boots, empty-handed (his
  // hands are on the tiller: figures.ts `grip`).
  keeper_ferryman: { skin: "#b9805a", hair: "#7a6a58", body: "#e3dccb", legs: "#4a4034", accent: "#c99a3a", hat: "watchcap", hatColor: "#2d3a5a", weapon: "none", stripes: "#2d3a5a", vest: "#6b4a2e", mustache: "walrus", nose: "broad", boots: "#2a2220" },
  // Nell Ashby, who sells wallpaper, floors and roof colours from her stall by the market stall (packages/world/src/
  // finishes.ts): auburn hair up in a bun out of the paste, a cream blouse under a sage waistcoat, a terracotta
  // apron with her shears in its pocket, and a roll of paper in her hand.
  keeper_decor: { skin: "#ecc7a4", hair: "#a0522d", hairStyle: "bun", body: "#efe2c4", legs: "#4a3a5a", accent: "#8fa478", hat: "none", weapon: "scroll", vest: "#7f9468", apron: "#c97a5a", eyes: "big", boots: "#3a2c22" },
  npc: { skin: "#e8b891", hair: "#b9b9b9", body: "#e3dccb", legs: "#5a4632", accent: "#e8dcc0", hat: "none", weapon: "none", stripes: "#2d3a5a", boots: "#3a2c22" },
  // Fight enemies, made over for the sea. The Bandit is a deckhand raider: a red kerchief knotted at the side, a
  // shirt banded in navy, a leather vest, a sash, and a cutlass.
  bandit: { skin: "#d9a67c", hair: "#3a2a20", body: "#e3dccb", legs: "#3a3a3a", accent: "#8a2a2a", hat: "kerchief", hatColor: "#8a2a2a", knotSide: true, weapon: "cutlass", stripes: "#2d3a5a", vest: "#4a3426", sash: "#5a2a2a", boots: "#2a2220" },
  // The Cutthroat is the raiders' assassin: lean and dark, a charcoal hood over a soot-black shirt and breeches, a
  // grey cloth drawn up over the nose and mouth so only the eyes show, a strap across the chest, and a dirk.
  cutthroat: { skin: "#c9a27c", hair: "#1c1814", body: "#2b2a30", legs: "#1c1c22", accent: "#6a2630", hat: "hood", hatColor: "#232329", weapon: "dirk", mask: "#3b3a42", straps: "#141418", sash: "#3a1c22", boots: "#17161a", coat: true, coatTrim: "#17161a" },
  // The Gunner is a raider with a pistol: a battered black tricorn over a red band, a long oxblood coat edged in
  // tarnished gold over a cream shirt, a sash knotted at the hip, tall boots, and a flintlock pistol.
  gunner: { skin: "#d2a07a", hair: "#2a1f18", body: "#e3dccb", legs: "#2f2a26", accent: "#c9a24a", hat: "tricorn", hatColor: "#22202a", weapon: "pistol", coat: true, coatColor: "#6b2a2a", coatTrim: "#a8863a", bandana: "#8a2a2a", sash: "#3a2f55", boots: "#2a2220" },
  // The Fanatic is the cult's zealot: a shaved head and a bare face tattooed in dark ink, a rust-red robe cut sleeveless
  // so the ink on its forearms shows, a rope for a belt, and a wavy ceremonial dagger.
  fanatic: { skin: "#d6a98a", hair: "#2a2220", hairStyle: "bald", body: "#8a2f2a", legs: "#3a2622", accent: "#d9c28a", hat: "none", weapon: "ritual_dagger", coat: true, coatColor: "#8a2f2a", coatTrim: "#d9c28a", sleeveless: true, sash: "#3a2a22", tattoos: 5, boots: "#2a2220" },
  // The Dark Knight is the heavy of the raiders and the cult: black plate from helm to boot, a great helm with a red crest, spikes
  // of grey steel off the shoulders, gauntlets and helm, a long black surcoat edged in red, a broadsword and a tall
  // shield with a serrated rim.
  dark_knight: { skin: "#b89a82", hair: "#1a1614", body: "#2a2c34", legs: "#1d1f26", accent: "#9a1f2a", hat: "greathelm", hatColor: "#23252c", weapon: "sword_shield", coat: true, coatColor: "#1c1d24", coatTrim: "#7a1a24", straps: "#14141a", spikes: "#9aa0ae", boots: "#16171c" },
  // The Cultist serves a drowned god: a sea-green hood, eyes lit cyan, a scarf over the face, barnacles on the
  // shoulders, a necklace of teeth, and a coral staff.
  cultist: { skin: "#a9b8b2", hair: "#1f2a28", body: "#2a4a44", legs: "#1a2a28", accent: "#5fe0d0", hat: "hood", hatColor: "#1f4a46", weapon: "coral_staff", glowEyes: "#5fe0d0", mask: "#24302f", barnacles: true, teeth: "#5fe0d0", coat: true, coatTrim: "#1a3a36" },
  // The Acolyte is the cult's youngest: a plain grey-blue robe belted with rope under a drawn hood, pale and
  // unmasked, no barnacles or teeth yet, and a little lantern of cold sea-light held out in front of it.
  acolyte: { skin: "#cdbfae", hair: "#3a3028", body: "#5b6478", legs: "#343a4a", accent: "#7fd4c8", hat: "hood", hatColor: "#46506a", weapon: "lantern", coat: true, coatColor: "#5b6478", coatTrim: "#3f8f88", sash: "#8a7050", boots: "#2a2220" },
  // The Brute is a dockside bruiser: bare arms, a band round the brow, a leather vest and straps, and an axe.
  brute: { skin: "#c9a27c", hair: "#2a1c14", body: "#8a7a62", legs: "#3a2e22", accent: "#b9433d", hat: "none", weapon: "foghorn_axe", sleeveless: true, bandana: "#3a3030", vest: "#5a3d26", straps: "#3a2a1c", boots: "#2a2220" },
  // The Archer keeps the lookout with a bow: a weathered hood, a leather vest over an olive shirt, and a strap
  // across the chest.
  archer: { skin: "#d9a67c", hair: "#3a2a20", body: "#5a6440", legs: "#3a3226", accent: "#e8dcc0", hat: "hood", hatColor: "#3d4a34", weapon: "bow", vest: "#5a3d26", straps: "#3a2a1c", boots: "#2a2220" },
  // The Guardian is a statue raised from the seabed: grey stone crusted with barnacles, kelp wound round its waist,
  // and eyes alight.
  guardian: { skin: "#9aa4b2", hair: "#7b8494", body: "#6b7280", legs: "#4b5563", accent: "#7fe3ff", hat: "none", weapon: "none", barnacles: true, sash: "#3d6b2e", glowEyes: "#7fe3ff" },
  // The Hedge Witch: sallow and hook-nosed under a wide bent hat, in a ragged moss-green robe to the ankles, with a gnarled staff of root.
  // The Hag is the covens' crone, kin to the Hedge Witch but older and worse: bent over at the hips under a ragged layered
  // shawl and a hood pulled up over wild grey hair, with sallow green skin, a long crooked nose and narrow eyes, leaning on a
  // crooked staff hung with charms.
  hag: { skin: "#a3b283", hair: "#b9bdb2", hairStyle: "long", body: "#4a3f55", legs: "#2b2530", accent: "#a9d65a", hat: "hood", hatColor: "#5a4a63", hoodTrim: "#7d6b82", weapon: "crooked_staff", coat: true, coatColor: "#5d6b46", coatTrim: "#7b6a8a", sash: "#6b5a3e", teeth: "#e6e0cc", nose: "long", eyes: "narrow", stoop: 0.38, boots: "#2a2220" },
  witch: { skin: "#c3c79c", hair: "#9a9f8e", body: "#4c6134", legs: "#2c3122", accent: "#9fcb46", hat: "wizard", hatColor: "#33402a", weapon: "driftwood_staff", coat: true, nose: "hooked", eyes: "narrow" },
};

/** The colour fields of a look, which an admin palette override may change. */
export const LOOK_COLORS = ["skin", "hair", "body", "legs", "accent", "hatColor"] as const;

/** The colour, hat and weapon changes an admin may make to a look. Every field is optional. */
export type LookPalette = Partial<Pick<Look, (typeof LOOK_COLORS)[number] | "hat" | "weapon">>;

/**
 * A stock look with an admin palette laid over it, field by field. Anything
 * the palette leaves out (or gets wrong) keeps the code default.
 */
export function mergeLook(base: Look, palette: Record<string, unknown> | undefined): Look {
  if (!palette) return base;
  const out: Look = { ...base };
  for (const key of LOOK_COLORS) {
    const v = palette[key];
    if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) out[key] = v;
  }
  if (typeof palette.hat === "string" && (HATS as readonly string[]).includes(palette.hat)) out.hat = palette.hat as Hat;
  if (typeof palette.weapon === "string" && (LOOK_WEAPONS as readonly string[]).includes(palette.weapon)) out.weapon = palette.weapon as Weapon;
  return out;
}
