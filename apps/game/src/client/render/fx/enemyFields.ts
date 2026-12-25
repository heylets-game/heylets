// How the lasting things enemies lay on the ground or on someone are drawn (zone/lasting.ts, zone/aiming.ts): shared by
// those and by the moves that lay them.

import type { FieldKind } from "@heylets/world";
import { KRAKEN_LOOK } from "../figures";
import { HEX } from "./enemyPieces";

/**
 * How each kind of field round an enemy looks while it lasts (ZoneView, as it goes up): a glowing ring at its edge
 * (SpellFx.aura), or a storm of snow whirling round its bearer (SpellFx.storm).
 */
export const FIELD_LOOKS: Record<FieldKind, "ring" | "storm" | "tendrils"> = { slowing_field: "ring", blizzard_aura: "storm", lashing_tendrils: "tendrils" };

/**
 * The fields whose bite is drawn as a lash from the one carrying it to each foe it catches, not just a flinch (playOut: a
 * hit by a field): the colours of the whip (SpellFx.whip). Fields not here only make the one caught flinch.
 */
export const FIELD_WHIPS: Partial<Record<FieldKind, { color: string; strand: string }>> = { lashing_tendrils: { color: "#c9ffb0", strand: "#4d3822" } };

/** How far out a field reaching `radius` hexes past its bearer's own is drawn (a Slowing Field's 2: SLOWING_FIELD.reach). */
export const fieldReach = (radius: number): number => HEX * (radius + 0.75);
/** A Haunt's dread (its Terror Aura, SpellFx.dread): a cold violet, and the near black under it. */
export const DREAD = { color: "#7b5cc4", deep: "#1a1024" };
/** A Ghastly Fetter's grave-iron, and the pale violet glow on it (SpellFx.fetter, while it holds). */
export const FETTER = { iron: "#4a4658", glow: "#b8a8ff" };
/** A Kraken's arm wound round whoever it holds (SpellFx.coil): its skin and its suckers. */
/** The coils a kraken's arm winds round someone, or round her mast: the kraken's own skin and suckers (figures.ts). */
export const COIL = { skin: KRAKEN_LOOK.skin, pale: KRAKEN_LOOK.pale };
