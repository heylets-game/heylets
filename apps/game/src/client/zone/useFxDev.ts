// The dev toolbox's Animations tab (zone/fxDev.ts): every ability's move and every condition's look, played on request
// from your hero at the last hex hovered. Purely visual: nothing goes to the server and no rule is touched.

import type { MutableRefObject } from "react";
import { useEffect, useRef } from "react";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, CONDITION_INFO, effectOf, SUMMON_CALLS, summonSpots, abilityArea, sameHex, lineThrough, HEX_DIRS, tacticOf, tileAt, type Shown, type Unit, type ZoneView as ZoneViewState } from "@heylets/world";
import * as THREE from "three";
import { WorldRenderer } from "../render/WorldRenderer";
import { lookFor } from "../render/moves/looks";
import { MovePlayer } from "../render/fx/movePlayer";
import { ConditionLooks } from "../render/fx/lookFx";
import { moveFor } from "../render/moves";
import { moveInputFor } from "./moveInput";
import { setFxDev, type FxDevHandle } from "./fxDev";
import { Strikes } from "../render/fx/strikes";
import { asState } from "./viewShared";

interface Stage {
  state: ZoneViewState | null;
  /** The hero being played: who it is played from. */
  act: Unit | undefined;
  renderer: MutableRefObject<WorldRenderer | null>;
  movers: MutableRefObject<MovePlayer | null>;
  looks: MutableRefObject<ConditionLooks | null>;
  /** The last hex the pointer was over: it has left the map to press a button in the toolbox. */
  lastHover: MutableRefObject<HexPos | null>;
  shownNow: MutableRefObject<Shown | null>;
  /** The middle of a hex's top in the world, `lift` above it. */
  point(pos: HexPos, lift?: number): THREE.Vector3;
}

export function useFxDev({ state, act, renderer, movers, looks, lastHover, shownNow, point }: Stage) {
  /** The turn of a pushed target: each press of a forced-movement move turns the way they are sent by half a hex direction. */
  const devTurn = useRef(0);
  const devFx = useRef<FxDevHandle | null>(null);
  devFx.current = {
    aim: () => {
      const at = lastHover.current;
      return `${act ? act.name : "no hero of yours on the map"}, ${at ? `hex ${at.q},${at.r}` : "no hex hovered yet (move the pointer over the map)"}`;
    },
    playMove: (id) => {
      const view = renderer.current;
      const mover = movers.current;
      const def = moveFor(id);
      if (!view || !mover || !def) return "Nothing to play it on.";
      if (!state || !act) return "No hero of yours on the map.";
      const z = asState(state);
      const user = z.units.find((u) => u.id === act.id) ?? act;
      const at = lastHover.current ?? undefined;
      let covered: HexPos[];
      try {
        covered = abilityArea(z, user, id, at, undefined, undefined, at ? [at] : [], at ? [null] : []);
      } catch {
        covered = at ? [at] : [];
      }
      const ability = ABILITIES[id];
      // A summon: the creatures it would call, on the hexes they would take (what the fight's own events tell it).
      const call = effectOf(tacticOf(id), "callAlly")?.call;
      const spots = call && at ? summonSpots(z, user, call, at) : null;
      const summons = call && spots ? spots.map((hex, n) => ({ id: `dev${n}`, kind: SUMMON_CALLS[call][n] ?? "", at: hex })) : [];
      const wanted = (u: { side: string }) => (ability?.heal ? u.side === user.side : u.side !== user.side);
      const reached = z.units.filter((u) => u.hp > 0 && u.id !== user.id && wanted(u) && [...covered, ...(at ? [at] : [])].some((p) => p.q === u.pos.q && p.r === u.pos.r));
      const results = new Map(reached.map((u) => [u.id, { outcome: ability?.heal ? ("healed" as const) : ("hit" as const), crit: false, damage: 0, healed: 0 }]));
      const name = ability?.name ?? id;
      // A move that forces its target along (a push) is told, as in a fight, the hexes it crossed, which the toolbox works out
      // here: the hovered enemy, or else the nearest, sent along a line (lineThrough) that turns by 30 degrees each press, or
      // toward the hovered hex when that is not the enemy's own. (No rule is run: only the line and the hexes it is open on.)
      const pushed = effectOf(tacticOf(id), "push");
      const shoves = new Map<string, { from: HexPos; to: HexPos | null; path: HexPos[] }>();
      if (pushed && !ability?.heal) {
        const foe = reached[0] ?? z.units.filter((u) => u.hp > 0 && u.side !== user.side).sort((a, b) => hexDistance(a.pos, user.pos) - hexDistance(b.pos, user.pos))[0];
        if (foe) {
          if (!reached.includes(foe)) {
            reached.push(foe);
            results.set(foe.id, { outcome: "hit" as const, crit: false, damage: 0, healed: 0 });
          }
          const turn = devTurn.current++ % 12;
          const a = HEX_DIRS[Math.floor(turn / 2)];
          const b = HEX_DIRS[(Math.floor(turn / 2) + (turn % 2)) % 6];
          const toward = at && !sameHex(at, foe.pos) ? at : { q: foe.pos.q + (a.q + b.q) * 3, r: foe.pos.r + (a.r + b.r) * 3 };
          const path: HexPos[] = [];
          for (const h of lineThrough(foe.pos, toward, pushed.hexes)) {
            if (!tileAt(z.map, h) || z.units.some((u) => u.hp > 0 && u.id !== foe.id && sameHex(u.pos, h))) break;
            path.push(h);
          }
          if (path.length > 0) shoves.set(foe.id, { from: foe.pos, to: path[path.length - 1]!, path });
        }
      }
      const startedAt = performance.now();
      const run = mover.prepare(
        def,
        moveInputFor({
          renderer: view,
          point,
          ability: { id, name, color: lookFor(id).color },
          user,
          units: reached,
          results,
          covered,
          aimed: at ?? null,
          picked: at ? [at] : [],
          groundAt: (h) => ({ biome: tileAt(z.map, h)?.biome ?? "", surface: (shownNow.current?.surfaces ?? z.surfaces)[posKey(h)]?.kind ?? null }),
          summons,
          shoves,
          told: false,
          // (No shield is really laid here: the toolbox shows one for five seconds, then breaks it.)
          shield: (uid) => (uid === (reached[0] ?? user).id && performance.now() - startedAt < 5000 ? 1 : 0),
          holds: (uid, kind) => !!shownNow.current?.units.find((u) => u.id === uid && u.hp > 0)?.conditions.some((c) => c.kind === kind),
          strikes: new Strikes(),
        }),
      );
      // What the playback does as each target is struck, so the timing can be judged: the flinch and the sound of landing.
      for (const u of reached) run.strikes.when(u.id, () => (ability?.heal ? view.glint(u.id, "#7dff9a") : view.landed(u.id, name, true, false, user.id)));
      const toward = point(at ?? user.pos, 0.05);
      const start = () => run.start();
      const gesture = def.gesture ?? "cast";
      if (gesture === "none") start();
      else if (gesture === "burst") view.burst(user.id, name, def.magic ?? false, start);
      else if (gesture === "blow" && reached[0]) view.blow(user.id, reached[0].id, name, { landed: true, onImpact: () => (run.strikes.strikeAll(), start()) });
      else if (gesture === "blow") start();
      else view.cast(user.id, name, toward.x, toward.z, start);
      return `${name}: played from ${user.name}${at ? ` at hex ${at.q},${at.r}` : ""}, covering ${covered.length} hex${covered.length === 1 ? "" : "es"} and ${reached.length} ${reached.length === 1 ? "unit" : "units"}.`;
    },
    applyLook: (kind, stacks) => {
      const at = lastHover.current;
      const on = (state ? asState(state).units.find((u) => u.hp > 0 && at && u.pos.q === at.q && u.pos.r === at.r) : undefined) ?? act;
      if (!on || !looks.current) return "No unit to put it on.";
      looks.current.force(on.id, kind, Math.max(1, stacks));
      return `${CONDITION_INFO[kind as keyof typeof CONDITION_INFO]?.name ?? kind}: on ${on.name}, ×${Math.max(1, stacks)}.`;
    },
    removeLook: (kind) => {
      const at = lastHover.current;
      const on = (state ? asState(state).units.find((u) => u.hp > 0 && at && u.pos.q === at.q && u.pos.r === at.r) : undefined) ?? act;
      if (!on || !looks.current) return "No unit to take it off.";
      looks.current.remove(on.id, kind);
      return `${kind}: taken off ${on.name}.`;
    },
    clearLooks: () => {
      looks.current?.clearForced();
      return "Every look put on by hand is taken off.";
    },
  };
  useEffect(() => {
    setFxDev({ aim: () => devFx.current!.aim(), playMove: (id) => devFx.current!.playMove(id), applyLook: (k, n) => devFx.current!.applyLook(k, n), removeLook: (k) => devFx.current!.removeLook(k), clearLooks: () => devFx.current!.clearLooks() });
    return () => setFxDev(null);
  }, []);
}
