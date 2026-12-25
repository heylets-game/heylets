// What is being aimed, drawn on the map as the pointer moves: the hexes it reaches and would cover, the line of a shot
// to where the pointer is, and whoever it would land on outlined.

import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import { posKey, type HexPos } from "@heylets/core";
import { effectOf, abilityArea, checkAbility, tacticOf, type Shown, type ZoneView as ZoneViewState, type Lean } from "@heylets/world";
import * as THREE from "three";
import { TacticsLayer, type Overlay } from "../render/TacticsLayer";
import { WorldRenderer } from "../render/WorldRenderer";
import { aimOverlays, aimedArc } from "./aiming";

interface AimShown extends Omit<Parameters<typeof aimOverlays>[0], "shown"> {
  shown: Shown | null;
  /** Exactly where on the ground the pointer is, for an ability whose shape turns with it: taken only when what it covers changes. */
  pointerSpot: Lean | null;
  setPointerSpot(at: Lean | null): void;
  /** Told by the renderer of every move of the pointer on the ground. */
  spotSeen: MutableRefObject<(at: Lean | null) => void>;
  hoverNow: MutableRefObject<HexPos | null>;
  mapNow: MutableRefObject<ZoneViewState["map"] | null>;
  point(pos: HexPos, lift?: number): THREE.Vector3;
  renderer: MutableRefObject<WorldRenderer | null>;
  layer: MutableRefObject<TacticsLayer | null>;
}

export function useAimShown({ state, shown, z, act, pick, hover, dev, foe, courseOnly, mover, reach, picking, selfId, tacticNow, leanIn, aimer, pointerSpot, setPointerSpot, spotSeen, hoverNow, mapNow, point, renderer, layer }: AimShown) {
  const { unitOn } = aimer;
  /** What the spot taken last covers, for spotSeen: kept while nothing it depends on changes. */
  const lastCover = useRef<{ key: string; z: unknown; cover: string } | null>(null);
  const overlays = useMemo<Overlay[]>(() => aimOverlays({ state, shown: shown!, z, act, pick, hover, dev, foe, courseOnly, mover, reach, picking, selfId, tacticNow, leanIn, aimer }), [state, shown, z, act, pick, hover, pointerSpot, dev.tool, foe, dev.anywhere, courseOnly, mover, reach, picking]);
  // The pointer moved on the ground: taken (setPointerSpot) only when it would change what an ability being aimed covers.
  spotSeen.current = (at) => {
    const over = hoverNow.current;
    if (!at || !over || !z || !act || pick?.kind !== "ability") return;
    const cover = (s: Lean | null) => (s ? abilityArea(z, act, pick.id, over, undefined, { q: s.q - over.q, r: s.r - over.r }) : []).map(posKey).sort().join(" ");
    // What the spot taken now covers is the same until the hex, the ability, the lean or the zone changes: kept, so each move of the pointer works out only its own.
    const key = `${over.q},${over.r}|${pick.id}|${act.id}|${pointerSpot ? `${pointerSpot.q},${pointerSpot.r}` : ""}`;
    let was = lastCover.current;
    if (!was || was.key !== key || was.z !== z) was = lastCover.current = { key, z, cover: cover(pointerSpot) };
    if (cover(at) !== was.cover) {
      lastCover.current = null;
      setPointerSpot(at);
    }
  };
  useEffect(() => layer.current?.setOverlays(overlays), [overlays]);

  // The line of a shot, a spell or a throw to where the pointer is: pale when it can be made, red when it cannot.
  useEffect(() => {
    const aimed = aimedArc({ z, act, pick, hover, mapNow, point, tacticNow, aimer });
    layer.current?.setArc(aimed);
    // Charting a course: a compass rose glowing over the hex the mark would go on.
    const charting = !!z && !!act && pick?.kind === "ability" && !!effectOf(tacticNow(pick.id), "chart") && !!hover;
    layer.current?.setCompass(charting ? { from: act!.pos, at: hover!, wrong: !!checkAbility(z!, act!, pick!.id, { at: hover! }) } : null);
  }, [z, act, pick, hover]);

  // Who the picked ability would land on, if clicked where the pointer is: outlined whole, so a blow that reaches
  // further than its hex shows (a Kraken's arm over the deck, struck from beside the friend it holds).
  useEffect(() => {
    const view = renderer.current;
    if (!view) return;
    const ability = pick?.kind === "ability" ? pick.id : null;
    const there = z && act && ability && hover ? unitOn(hover) : undefined;
    const tactic = ability ? tacticOf(ability) : undefined;
    const aimsAt = !!z && !!act && !!ability && !!there && !!tactic && tactic.shape !== "blast" && tactic.shape !== "self" && there.id !== act.id && !there.down;
    view.setAimGlow(aimsAt && !checkAbility(z, act, ability, { target: there.id }) ? there.id : null);
  }, [z, act, pick, hover]);
  useEffect(() => () => renderer.current?.setAimGlow(null), []);
}
