// The ground and the air over it: weather, surfaces, mines and torches.

import { ABILITIES, WEATHER_INFO } from "@heylets/world";
import { hexToWorld } from "../../render/WorldRenderer";
import { detonationFor } from "../../render/moves";
import { moveInputFor } from "../moveInput";
import { blowName } from "../playHelpers";
import type { Handlers } from "./playing";

export const ground = {
  weather(ev, p) {
    const { leading, name, say, later, play } = p;
    const { i } = p.beat;
    // A move leading into it has the clock wait till it is ready to give way.
    const leads = leading.get(i);
    if (leads)
      later(() => {
        const release = play.hold();
        leads.whenReady(() => release());
      });
    say(ev.kind === "wall" ? "A wall goes up." : ev.kind === "mine" ? `${name(ev.by)} sets a mine.` : ev.kind === "quake" ? `The ground round ${name(ev.by)} cracks, and keeps shaking.` : ev.kind ? `${WEATHER_INFO[ev.kind].name} gathers.` : "The weather clears.");
  },
  surface(ev, p) {
    const { later, sounds } = p;
    if (ev.kind && ev.hexes[0]) later(() => sounds.surface(ev.kind!, hexToWorld(ev.hexes[0])));
  },
  detonated(ev, p) {
    const { draft, find, name, say, later, arrive, point, sounds } = p;
    const { renderer, spells, movers } = p.ctx;
    // A mine set off (a Depth Charge): a flash, debris and a ring of water thrown out over the hexes beside it.
    const at = ev.hexes[0] ? point(ev.hexes[0], 0.3) : null;
    // An ability whose file says how it goes off (render/moves `detonation`) plays that instead, over the hex and the six round it.
    const goesOff = detonationFor(ev.what);
    const maker = find(ev.by);
    const mine = ev.hexes[0];
    const round = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]] as const;
    const covered = mine ? [mine, ...round.map(([q, r]) => ({ q: mine.q + q, r: mine.r + r }))] : [];
    // It goes off once whoever was knocked, shoved or pulled into it has got there: every figure round it is waited for.
    arrive(draft.units.filter((u) => u.hp > 0 && covered.some((p) => p.q === u.pos.q && p.r === u.pos.r)).map((u) => u.id));
    if (goesOff && maker && mine && movers.current && renderer.current) {
      const run = movers.current.prepare(
        goesOff,
        moveInputFor({
          renderer: renderer.current,
          point,
          ability: { id: ev.what, name: ABILITIES[ev.what]?.name ?? ev.what, color: WEATHER_INFO[ev.kind].color },
          user: maker,
          units: [],
          results: new Map(),
          covered,
          aimed: mine,
          picked: [mine],
          holds: () => false,
        }),
      );
      later(() => run.start());
    } else
    later(() => {
      const fxs = spells.current;
      sounds.zone("burst", ev.hexes[0] && hexToWorld(ev.hexes[0]));
      if (!fxs || !at) return;
      fxs.flash(at, "#ffb347", 2.2);
      fxs.burst(at, "#ff7a2a", 14);
      fxs.splat(at, "#8fd3ff", 1.6);
      fxs.ring(at, 2.6, "#cfe8ff", 0.6);
    });
    say(`${name(ev.by)}'s ${blowName(ev.what)} goes off!`);
  },
  burst(ev, p) {
    const { say, later, sounds } = p;
    later(() => sounds.zone("burst", ev.hexes[0] && hexToWorld(ev.hexes[0])));
    say("The poison goes up in flame.");
  },
  light(ev, p) {
    const { events, say } = p;
    if (ev.on) return;
    // Gone from the ground because someone took it up is not burning out.
    const taken = events.some((e) => e.t === "took_torch" && e.at.q === ev.at.q && e.at.r === ev.at.r);
    if (!taken) say("A torch on the ground burns out.");
  },
  hull_crushed(ev, p) {
    const { name, say } = p;
    // Something beside her crushed her hull itself (a Kraken's Crushing Hold): how much, in the log.
    say(`${name(ev.id)}'s ${ev.name} takes ${ev.hull} off her hull.`, "bad");
  },
} satisfies Partial<Handlers>;
