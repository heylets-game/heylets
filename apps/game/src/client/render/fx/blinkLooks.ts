// How a blink looks: one creature gone from a hex and there on another with nothing crossed between. Each look is
// keyed by what made it (a blink event's `via`, an ability's id, or "phase" for Phase Treads) and plays the whole
// of it: what is drawn where it stood, what crosses the way, how it comes out. One with no look of its own gets the
// plain puff of smoke at either end. A new one is an entry in BLINK_LOOKS, and nothing in the fight's playback changes.

import type * as THREE from "three";
import type { HexPos } from "@heylets/core";
import type { SpellFx } from "../SpellFx";
import type { WorldRenderer } from "../WorldRenderer";

/** What a blink's look draws on and with. */
export interface BlinkScene {
  /** The one that blinks. */
  id: string;
  /** Where it stood (null if not known), and where it comes out. */
  from: HexPos | null;
  to: HexPos;
  /** The spell effects and the map now (either may not be made yet), as they stand when it is called. */
  fx(): Pick<SpellFx, "puff" | "flash" | "ring" | "burst" | "beam"> | null;
  view: Pick<WorldRenderer, "blinkUnit" | "hideUnit" | "afterimages" | "diveUnit"> | null;
  /** The middle of a hex's top, `lift` above it. */
  point(pos: HexPos, lift?: number): THREE.Vector3;
  /** The sound of a jump. */
  sound(): void;
  /** Run this after so many milliseconds. */
  after(run: () => void, ms: number): void;
}

export interface BlinkLook {
  /** How many milliseconds the blink takes, all told: what follows it in the fight waits that long. */
  ms: number;
  play(scene: BlinkScene): void;
}

const PHASE_COLOR = "#b98cff";

/** Gone in a puff and there: smoke where it was, and where it comes out. */
const PUFF: BlinkLook = {
  ms: 450,
  play({ id, from, to, fx, view, point, sound }) {
    sound();
    if (from) fx()?.puff(point(from, 0.3));
    view?.blinkUnit(id, to);
    fx()?.puff(point(to, 0.3));
  },
};

/** Phase Treads: thinned to a shimmer, a streak across, and back in with a ring of light. */
const PHASE: BlinkLook = {
  ms: 650,
  play({ id, from, to, fx, view, point, sound, after }) {
    sound();
    const out = fx();
    if (from && out) {
      out.flash(point(from, 0.5), PHASE_COLOR, 0.9);
      out.ring(point(from, 0.05), 0.8, PHASE_COLOR, 0.4);
      out.burst(point(from, 0.5), PHASE_COLOR, 10);
    }
    // A beat later the streak crosses, and they are there.
    after(() => {
      const now = fx();
      if (from && now) now.beam(point(from, 0.6), point(to, 0.6), PHASE_COLOR, 0.12);
      // A faint trail of afterimages strung out behind them, fading toward where they land.
      view?.afterimages(id, to, PHASE_COLOR);
      view?.blinkUnit(id, to);
      if (!now) return;
      now.flash(point(to, 0.5), PHASE_COLOR, 1.2);
      now.ring(point(to, 0.05), 1.1, PHASE_COLOR, 0.6);
      now.burst(point(to, 0.5), "#f3e8ff", 8);
    }, 180);
  },
};

/** A Cutthroat's Shadowstep's colours: soot-black smoke, a deep violet under it, and a faint cold edge. */
const SHADOW_SMOKE = "#16121d";
const SHADOW_DEEP = "#2d2140";
const SHADOW_EDGE = "#7a5fa8";
/** Seconds-in-milliseconds a Shadowstep is out of sight for, between melting and coalescing. */
const SHADOW_GAP = 240;

/**
 * Shadowstep: the figure melts into dark smoke where it stood, flat black copies of it strung out toward where it is
 * going, a dark streak across, and it is gone from sight for a moment; then it coalesces out of the shadow beside its
 * target, smoke gathering in and a dim violet ring spreading on the ground.
 */
const SHADOWSTEP: BlinkLook = {
  ms: 620,
  play({ id, from, to, fx, view, point, sound, after }) {
    sound();
    const out = fx();
    if (from && out) {
      out.puff(point(from, 0.3), SHADOW_SMOKE, SHADOW_DEEP);
      out.puff(point(from, 0.7), SHADOW_SMOKE, SHADOW_DEEP);
      out.ring(point(from, 0.05), 0.9, SHADOW_DEEP, 0.45);
      out.burst(point(from, 0.5), SHADOW_SMOKE, 12);
    }
    // Black copies of it, strung out toward where it goes (they are taken from it as it stands, so before it is hidden).
    view?.afterimages(id, to, SHADOW_SMOKE, 5);
    view?.hideUnit(id);
    after(() => {
      const mid = fx();
      if (from && mid) {
        mid.beam(point(from, 0.5), point(to, 0.5), SHADOW_SMOKE, 0.2);
        mid.beam(point(from, 0.55), point(to, 0.55), SHADOW_EDGE, 0.06);
      }
    }, SHADOW_GAP * 0.4);
    after(() => {
      view?.blinkUnit(id, to);
      const now = fx();
      if (!now) return;
      now.puff(point(to, 0.3), SHADOW_SMOKE, SHADOW_DEEP);
      now.burst(point(to, 0.5), SHADOW_DEEP, 10);
      now.flash(point(to, 0.5), SHADOW_EDGE, 0.8);
      now.ring(point(to, 0.05), 1.1, SHADOW_DEEP, 0.55);
    }, SHADOW_GAP);
  },
};

/** The looks of blinks, by what made them: "phase" (Phase Treads), or an ability's id. */
export const BLINK_LOOKS: Record<string, BlinkLook> = { phase: PHASE, shadowstep: SHADOWSTEP };

/** The look of a blink by its event: its own if its `via` or Phase Treads has one, else the plain puff of smoke. */
export const blinkLookFor = (ev: { phase?: true; via?: string }): BlinkLook => BLINK_LOOKS[ev.phase ? "phase" : (ev.via ?? "")] ?? PUFF;
