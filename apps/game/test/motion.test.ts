import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { hexToWorld } from "../src/client/render/places/placing";
import { Motion, type MotionHost, type MovingFigure } from "../src/client/render/world/motion";

/** A figure with only what walking a flat path asks of it. */
function figureAt(at: HexPos): MovingFigure {
  const { x, z } = hexToWorld(at);
  const root = new THREE.Group();
  root.position.set(x, 0, z + 0.25);
  return { figure: {} as MovingFigure["figure"], root, size: 1.5, turn: 0, turnGoal: 0, lying: false, goal: root.position.clone(), path: [], kick: new THREE.Vector3(), stride: 0, bob: 0, kind: "fighter", head: 1.8, feet: root.position.clone() };
}

function stand(unit: MovingFigure) {
  let gone = false;
  const spot = (at: HexPos) => {
    const { x, z } = hexToWorld(at);
    return new THREE.Vector3(x, 0, z);
  };
  const host = {
    unit: (id: string) => (id === "ann" ? unit : undefined),
    now: () => 0,
    gone: () => gone,
    map: () => undefined,
    standAt: spot,
    bodyAt: (_kind: string, at: HexPos) => spot(at),
    setOff: () => {},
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
});
