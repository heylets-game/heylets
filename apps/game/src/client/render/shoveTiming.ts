// How long a forced movement's slide takes, from the one pace the renderer moves the figure at. WorldRenderer.knock and
// fling set the figure off at these paces, and the figure then goes along its path at a steady speed with no easing
// (the walk loop: `4.2 * rush` world units a second), so the moment it is over any hex is plain distance over speed.
// The fight's playback (zone/playHelpers.ts) times what happens on each hex of a slide, the fall sound and how long
// to wait from this, so they can never drift from what is drawn.
import type { HexPos } from "@heylets/core";
import { hexToWorld } from "./places/placing";

/** World units a second a figure covers at a pace of 1 (what its walk loop multiplies by `rush`, `pace` and `hurry`). */
export const FIGURE_SPEED = 4.2;
/** The pace of a unit driven along the ground (knock), and of one thrown up and over (fling). */
export const KNOCK_RUSH = 3.2;
export const FLING_RUSH = 2.6;
/** How high a fling arcs above the higher of the two hexes (WorldRenderer.fling). */
export const FLING_RISE = 2.6;

const across = (a: HexPos, b: HexPos) => {
  const p = hexToWorld(a);
  const q = hexToWorld(b);
  return Math.hypot(p.x - q.x, p.z - q.z);
};

/** Seconds a unit driven along the ground takes to cover `hexes` hexes (the drop to a lower hex is told as it goes, and adds no ground). */
export const knockSeconds = (hexes: number, between = hexToWorld({ q: 1, r: 0 }).x) => (hexes * between) / (FIGURE_SPEED * KNOCK_RUSH);

/** Seconds a unit thrown up from `from` comes down on `to`: up, across and down at the fling's pace. */
export const flingSeconds = (from: HexPos, to: HexPos) => (2 * FLING_RISE + across(from, to)) / (FIGURE_SPEED * FLING_RUSH);

/** Ms into the slide of a `shoved` event (from, the hexes of `path`, or `to` alone) the figure is on `path[along]`; a fling is down on its one hex at the end. */
export function shoveReachesMs(ev: { from: HexPos; to: HexPos | null; path?: readonly HexPos[]; flung?: true }, along: number): number {
  if (!ev.to) return 0;
  if (ev.flung) return flingSeconds(ev.from, ev.to) * 1000;
  const way = ev.path ?? [ev.to];
  let metres = 0;
  let at = ev.from;
  for (let k = 0; k <= Math.min(along, way.length - 1); k++) {
    metres += across(at, way[k]);
    at = way[k];
  }
  return (metres / (FIGURE_SPEED * KNOCK_RUSH)) * 1000;
}
