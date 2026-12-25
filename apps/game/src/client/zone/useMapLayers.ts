// What the map is drawn with: the renderer, and what is drawn over its ground and its figures. Made once, when the map
// comes on screen, and put away with it.

import { useEffect, useRef, useState, type MutableRefObject, type RefObject } from "react";
import { throughLatest } from "../latest";
import { CONDITION_INFO } from "@heylets/world";
import { SpellFx } from "../render/SpellFx";
import { TacticsLayer } from "../render/TacticsLayer";
import { WorldRenderer, type RendererCallbacks } from "../render/WorldRenderer";
import { ParticleFx } from "../render/fx/particles";
import { MovePlayer } from "../render/fx/movePlayer";
import { ConditionLooks } from "../render/fx/lookFx";

/** `heard`: what the pointer does on the map, told to whatever it holds at the time. */
export function useMapLayers(mount: RefObject<HTMLDivElement | null>, heard: MutableRefObject<RendererCallbacks>) {
  const renderer = useRef<WorldRenderer | null>(null);
  const layer = useRef<TacticsLayer | null>(null);
  const spells = useRef<SpellFx | null>(null);
  /** The particle system, the player of each ability's own move (render/moves), and the condition looks (render/conditions): all drawn beside the spells. */
  const particles = useRef<ParticleFx | null>(null);
  const movers = useRef<MovePlayer | null>(null);
  const looks = useRef<ConditionLooks | null>(null);
  /** The camera column's places for the view's own buttons (WorldRenderer `rail`, and `pinned`: out when it is folded), once the renderer is made. */
  const [rail, setRail] = useState<{ rail: HTMLElement; pinned: HTMLElement } | null>(null);
  useEffect(() => {
    const view = new WorldRenderer(
      mount.current!,
      throughLatest(heard.current, () => heard.current),
      { grow: true },
    );
    renderer.current = view;
    setRail({ rail: view.rail, pinned: view.pinned });
    layer.current = new TacticsLayer(view);
    spells.current = new SpellFx(view);
    particles.current = new ParticleFx(view);
    movers.current = new MovePlayer(view, spells.current, particles.current);
    looks.current = new ConditionLooks(view, spells.current, particles.current, (kind) => CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.color ?? "#ffffff");
    return () => {
      looks.current?.dispose();
      looks.current = null;
      movers.current?.dispose();
      movers.current = null;
      particles.current?.dispose();
      particles.current = null;
      layer.current?.dispose();
      layer.current = null;
      spells.current?.dispose();
      spells.current = null;
      renderer.current = null;
      setRail(null);
      view.dispose();
    };
  }, []);
  return { renderer, layer, spells, particles, movers, looks, rail };
}
