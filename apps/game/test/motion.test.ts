import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { hexToWorld } from "../src/client/render/places/placing";
import { Motion, PITS, pitTime, type MotionHost, type MovingFigure } from "../src/client/render/world/motion";

/** A figure with only what walking a flat path asks of it. */
function figureAt(at: HexPos): MovingFigure {
  const { x, z } = hexToWorld(at);
  const root = new THREE.Group();
  root.position.set(x, 0, z + 0.25);
  return { figure: {} as MovingFigure["figure"], root, size: 1.5, turn: 0, turnGoal: 0, lying: false, goal: root.position.clone(), path: [], kick: new THREE.Vector3(), stride: 0, bob: 0, kind: "fighter", head: 1.8, feet: root.position.clone() };
}

function stand(unit: MovingFigure, others: Record<string, MovingFigure> = {}) {
  let gone = false;
  const spot = (at: HexPos) => {
    const { x, z } = hexToWorld(at);
    return new THREE.Vector3(x, 0, z);
  };
  const host = {
    unit: (id: string) => others[id] ?? (id === "ann" || (id === "foe" && others.ann) ? unit : undefined),
    now: () => 0,
    gone: () => gone,
    map: () => undefined,
    standAt: spot,
    bodyAt: (_kind: string, at: HexPos) => spot(at),
    setOff: () => {},
    spawnFx: () => {},
  } as unknown as MotionHost<MovingFigure>;
  const motion = new Motion(host);
  return { motion, leave: () => { gone = true; motion.dispose(); } };
}

/** Frames until the figure has walked its whole path. */
function walkOut(motion: Motion<MovingFigure>, unit: MovingFigure, frame: () => void = () => {}) {
  for (let i = 0; i < 600 && unit.path.length > 0; i++) {
    motion.step();
    motion.stepFigure(unit, 1 / 60);
    frame();
  }
  motion.step();
}

const a = { q: 0, r: 0 };
const b = { q: 1, r: 0 };
const c = { q: 2, r: 0 };

describe("figures' motion", () => {
  beforeEach(() => vi.stubGlobal("document", { hidden: false, addEventListener: () => {}, removeEventListener: () => {} }));
  afterEach(() => vi.unstubAllGlobals());

  it("runs what waits on a figure only once it has got there", () => {
    const unit = figureAt(a);
    const { motion } = stand(unit);
    motion.walkUnit("ann", [b, c]);
    const then = vi.fn();
    motion.whenThere([{ id: "ann", at: c }], then);
    motion.step();
    expect(then).not.toHaveBeenCalled();
    walkOut(motion, unit, () => expect(then).not.toHaveBeenCalled());
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("hauls one figure after another at one pace, the hauler's face kept to them", () => {
    const [foe, ann] = [figureAt(b), figureAt(a)];
    const { motion } = stand(foe, { ann });
    motion.haul("foe", [c, { q: 3, r: 0 }], "ann", [b, c], { hurry: 2.2 });
    const apart = () => foe.root.position.x - ann.root.position.x;
    const start = apart();
    walkOut(motion, foe, () => {
      motion.stepFigure(ann, 1 / 60);
      expect(Math.abs(apart() - start)).toBeLessThan(0.35);
      expect(Math.sin(foe.turnGoal)).toBeLessThan(0);
    });
    expect(foe.hauling).toBeUndefined();
    expect(ann.path).toHaveLength(0);
  });

  it("forgets how it was going when its walk is dropped: a hauler that blinks or dives walks on facing its way", () => {
    for (const drop of ["blinkUnit", "diveUnit"] as const) {
      const [foe, ann] = [figureAt(b), figureAt(a)];
      const { motion } = stand(foe, { ann });
      motion.haul("foe", [c], "ann", [b], { hurry: 2.2 });
      motion[drop]("foe", b);
      expect([foe.hauling, foe.hurry, foe.rush, foe.glide], drop).toEqual([undefined, undefined, undefined, undefined]);
    }
  });

  it("runs it at once for a figure already there, or not drawn", () => {
    const { motion } = stand(figureAt(a));
    const then = vi.fn();
    motion.whenThere([{ id: "ann", at: a }, { id: "nobody", at: c }], then);
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("runs what is still waiting when the view is let go", () => {
    const unit = figureAt(a);
    const { motion, leave } = stand(unit);
    motion.walkUnit("ann", [b]);
    const then = vi.fn();
    motion.whenThere([{ id: "ann", at: b }], then);
    leave();
    expect(then).toHaveBeenCalledTimes(1);
  });

  it("ends a walk short at the hex it is stopped at", () => {
    const unit = figureAt(a);
    const { motion } = stand(unit);
    motion.walkUnit("ann", [b, c]);
    motion.stopWalkAt("ann", b);
    expect(motion.walkLeft("ann")).toEqual([b]);
    walkOut(motion, unit);
    expect(motion.isThere("ann", b)).toBe(true);
    expect(motion.isWalking("ann")).toBe(false);
  });

  it("turns back to a hex it has walked past", () => {
    const unit = figureAt(a);
    const { motion } = stand(unit);
    motion.walkUnit("ann", [c]);
    motion.stopWalkAt("ann", a);
    expect(motion.walkLeft("ann")).toEqual([a]);
  });

  it("takes a hero into each pit, out of sight, and has them back where they stood", () => {
    for (const pit of ["water", "lava", "void"] as const) {
      const unit = figureAt(a);
      const brink = unit.root.position.clone();
      let now = 0;
      const due: { time: number; run: () => void }[] = [];
      const host = { unit: () => unit, now: () => now, gone: () => false, standAt: () => new THREE.Vector3(), bodyAt: () => new THREE.Vector3(), at: (time: number, run: () => void) => due.push({ time, run }) } as unknown as MotionHost<MovingFigure>;
      const motion = new Motion(host);
      const splash = vi.fn();
      motion.sink("ann", b, pit, false, splash);
      let lowest = 0;
      const until = (time: number) => {
        for (; now < time; now += 1 / 60) {
          for (const d of due.filter((d) => d.time <= now)) due.splice(due.indexOf(d), 1)[0].run();
          motion.stepFigure(unit, 1 / 60);
          lowest = Math.min(lowest, unit.root.position.y);
        }
      };
      until(PITS[pit].fall * 0.9);
      expect(motion.bodyless(unit, false), pit).toBe(false);
      expect(motion.isThere("ann", a), pit).toBe(false);
      until(pitTime(pit) + 1 / 60);
      // What became of them is told now, while there is still no body to be seen standing there.
      expect(motion.isThere("ann", a), pit).toBe(true);
      // Nothing is drawn of them, whether or not the picture has them down yet; and only the void has no surface to meet.
      expect(motion.bodyless(unit, false), pit).toBe(true);
      expect(lowest, pit).toBeLessThan(-PITS[pit].depth * 0.8);
      expect(splash, pit).toHaveBeenCalledTimes(pit === "void" ? 0 : 1);
      expect(unit.root.position.distanceTo(brink), pit).toBeLessThan(0.05);
      until(pitTime(pit) + 1);
      expect(motion.bodyless(unit, true), pit).toBe(true);
      expect(motion.bodyless(unit, false), pit).toBe(false);
    }
  });
});
