// The stage every one of the town's places stands on (the Harbor, the pub, the huts, the keepers' shops): the view a
// place is drawn in, made once and kept while the place is, and how it is put away and brought back as the player
// goes from one to the next. What is on the stage (the scene) and what a click on it does belong to the place.
//
//   const renderer = useRef<WorldRenderer | null>(null);
//   const { mount, rail } = useStage({ view: renderer, scene, resting, handlers: { onHexClick, onHover }, putAway });
//   if (resting) return <PlaceShell className="pub-view" mount={mount} resting />;
//   return <PlaceShell className="pub-view" mount={mount}>...its panels...</PlaceShell>;
//
// `resting`: the player is somewhere else, and the place is kept, built but put away: not drawn, none of its panels
// up. It is made that way with the game (App's Buildings), so that walking in is at once. A place that is only made
// when it is walked into (a hut) leaves it out.

import { useEffect, useLayoutEffect, useRef, useState, type MutableRefObject, type ReactNode, type RefObject } from "react";
import { WorldRenderer, type RendererCallbacks, type RenderState } from "../render/WorldRenderer";
import { throughLatest } from "../latest";

export interface Stage {
  /** Where the view is kept once it is made. The place's own, for the hooks that need it before there is a scene. */
  view: MutableRefObject<WorldRenderer | null>;
  /** What the place is drawn from. Null while it is not known yet. */
  scene: RenderState | null;
  resting?: boolean;
  /** What clicks and the pointer do. The ones given on every later render are used, but which ones there are is settled by the first. */
  handlers: RendererCallbacks;
  /** Before the first scene is drawn: anything the place adds to the view for as long as there is one. Returns how to take it away. */
  onMade?(view: WorldRenderer): void | (() => void);
  /** The player has left: shut whatever was open or under way in here. */
  putAway?(): void;
  /** The player has walked in (or the place was made with them in it). */
  bringBack?(): void;
}

export function useStage(stage: Stage) {
  const { view, scene, resting = false } = stage;
  const latest = useRef(stage);
  latest.current = stage;
  const mount = useRef<HTMLDivElement>(null);
  /** The camera's rail, once the view is made: a phone's emote button goes in it (ChatInput). */
  const [rail, setRail] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const { handlers, resting: born } = latest.current;
    const made = new WorldRenderer(mount.current!, throughLatest(handlers, () => latest.current.handlers), { resting: born });
    view.current = made;
    setRail(made.rail);
    const taken = latest.current.onMade?.(made);
    if (latest.current.scene) made.setState(latest.current.scene);
    return () => {
      taken?.();
      made.dispose();
      view.current = null;
    };
  }, [view]);
  useEffect(() => {
    if (scene) view.current?.setState(scene);
  }, [view, scene]);
  // Put away as the player leaves: a layout effect, so before the next place's view is made, in the same pass.
  useLayoutEffect(() => {
    if (!resting) return;
    view.current?.setResting(true);
    latest.current.putAway?.();
  }, [view, resting]);
  // And brought back as they walk in, fading in over where they came from (render/handover.ts).
  useEffect(() => {
    if (resting) return;
    view.current?.setResting(false);
    latest.current.bringBack?.();
  }, [view, resting]);
  return { mount, rail };
}

/**
 * A place's outermost element: its stage, and over it everything else. Put away, only the stage is kept, with the view
 * built on it. (Return this from both branches of the place's render, and the stage is the same element either way and
 * keeps its canvas.)
 */
export function PlaceShell({ className, mount, resting = false, children }: { className: string; mount: RefObject<HTMLDivElement>; resting?: boolean; children?: ReactNode }) {
  return (
    <div className={`run ${className}`} style={resting ? { display: "none" } : undefined}>
      <div key="stage" className="stage" ref={mount} />
      {!resting && children}
    </div>
  );
}

/** Why the place cannot be used, and the way back out. */
export function PlaceRefused({ why, onLeave }: { why: string; onLeave(): void }) {
  return (
    <div className="hut-refused panel">
      <p>{why}</p>
      <button className="primary" onClick={onLeave}>Back to the Harbor</button>
    </div>
  );
}
