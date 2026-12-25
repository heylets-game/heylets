// Getting about: walks, leaps, blinks, forced movement, and going over an edge.

import type { HexPos } from "@heylets/core";
import { gaitOf } from "../../render/moves/enemies";
import { blinkLookFor } from "../../render/fx/blinkLooks";
import { DIVE } from "../../render/WorldRenderer";
import { SEA_FOAM, dwell, lungeBlow, nextShown, shoveLands } from "../playHelpers";
import { moveInputFor } from "../moveInput";
import { ownMove } from "../ownMoves";
import { sharedInput } from "./moves";
import type { Handlers } from "./playing";

export const walking = {
  moved(ev, p) {
    const { later, owe } = p;
    const { renderer, unwalked } = p.ctx;
    const { already } = p.beat;
    const rest = ev.path.slice(already);
    if (rest.length > 0) {
      // Given to the renderer at its time, or at once should this playback be cut short before then (see unwalked).
      // A walk that calls off the one before it part of the way sets off from there (unless that is already shown).
      const go = () => {
        if (ev.cut && already === 0) renderer.current?.stopWalkAt(ev.id, ev.cut);
        renderer.current?.walkUnit(ev.id, rest, gaitOf(ev.via));
      };
      unwalked.current.add(go);
      later(() => unwalked.current.delete(go) && go());
      owe(ev.id);
    }
  },
  jumped(ev, p) {
    const { events, find, later, sounds, owe } = p;
    const { renderer, movers, unwalked } = p.ctx;
    const { i } = p.beat;
    // A leap, not a walk; the view sounds it, timed to the landing. The leap of a Lunge is held for its blow,
    // which carries the leaper there itself (MoveDef `carries`), and the blow's sound is its own.
    const lunge = lungeBlow(events, i, find);
    // A dash (a Cave Bat's Fell Swoop) is its ability's own move, if it has one, played as it goes and carrying it there.
    const dash = ev.dash;
    const user = find(ev.id);
    const own = dash && user ? ownMove(dash.name, user) : undefined;
    const dashed =
      dash && user && own?.dashes && movers.current && renderer.current
        ? movers.current.prepare(own, moveInputFor({ ...sharedInput(p), ability: { id: dash.name, name: dash.name, color: "" }, user, units: [], results: new Map(), covered: dash.through, aimed: ev.to, picked: [] }))
        : undefined;
    const go = () =>
      renderer.current
        ? lunge
          ? renderer.current.lungeFrom(ev.id)
          : dash
            ? dashed ? dashed.start() : renderer.current.dashUnit(ev.id, ev.to, dash.name, dash.through)
            : renderer.current.leapUnit(ev.id, ev.to)
        : lunge || dash || sounds.zone("jump");
    unwalked.current.add(go);
    later(() => unwalked.current.delete(go) && go());
    owe(ev.id);
  },
  blinked(ev, p) {
    const { later, point, sounds, owe } = p;
    const { spells } = p.ctx;
    const { view, stoodAt } = p.beat;
    // How it looks is its own ability's, or Phase Treads', or else a puff of smoke (render/fx/blinkLooks.ts).
    const look = blinkLookFor(ev);
    later(() =>
      look.play({
        id: ev.id,
        from: stoodAt,
        to: ev.to,
        fx: () => spells.current,
        view,
        point,
        sound: () => sounds.zone("jump"),
        after: (run, ms) => p.beside(run, ms, true),
      }),
    );
    owe(ev.id);
  },
  dived(ev, p) {
    const { name, say, later, point, sounds, owe } = p;
    const { spells } = p.ctx;
    const { view } = p.beat;
    // Under the water and up across her (a Kraken's Dive): a heave of sea where it goes down, and where it comes up.
    later(() => {
      view?.diveUnit(ev.id, ev.to);
      const fx = spells.current;
      const splash = (p: HexPos) => {
        const at = point(p, 0.15);
        fx?.ring(at, 1.4, SEA_FOAM, 0.6);
        fx?.burst(at, SEA_FOAM, 12);
        sounds.sea("splash", { x: at.x, z: at.z });
      };
      splash(ev.from);
      p.beside(() => splash(ev.to), DIVE.s * 1000 * 0.55, true);
    });
    say(`${name(ev.id)} dives under her, and comes up on her other side.`);
    owe(ev.id);
  },
  dragged(ev, p) {
    const { name, say, later, sounds, owe } = p;
    const { unwalked } = p.ctx;
    const { view } = p.beat;
    // Backs away along `path` with `target` hauled along behind it over `trail`, both at once and neither struck at.
    const go = () => {
      // The one dragging scrabbles backward (by its ability's gait); the one dragged is slid along on their feet, heels dug in.
      view?.haul(ev.id, ev.path, ev.target, ev.trail, gaitOf(ev.via));
      sounds.zone("shove", view?.whereIs(ev.target));
    };
    unwalked.current.add(go);
    later(() => unwalked.current.delete(go) && go());
    owe(ev.id);
    owe(ev.target);
    say(`${name(ev.id)} drags ${name(ev.target)} away.`);
  },
  shoved(ev, p) {
    const { events, many, name, say, later, point, sounds, owe } = p;
    const { view, i } = p.beat;
    const to = ev.to;
    // Swept away by a wave: not till it reaches them. Everything after waits too, so the picture never has them
    // at the end of the line before the wave gets there.
    const wave = p.use && p.use.id === ev.id ? p.use.wave : undefined;
    // (The clock stood still through the gesture that sent it: only its roll across the ground is waited for.)
    if (wave) p.at = Math.max(p.at, p.reachedAt(wave, point(ev.from)));
    owe(ev.target);
    // The slide runs once, start to finish, with whatever the hexes on its way do shown as it passes them (events after it
    // marked `along`, played above): the clock stays at its start while they are, and is carried to its end after the last.
    if (to) p.slide = { ev, start: p.at, end: p.at + dwell(ev, many[i], nextShown(events, i)) };
    later(() => {
      // Flung back and off their feet; with nowhere to go, flattened where they stand. Hauled in on a line, they stay on their feet.
      sounds.zone("shove", view?.whereIs(ev.target));
      if (to && ev.flung) view?.fling(ev.target, to);
      else if (to) view?.knock(ev.target, ev.path ?? to, !ev.pulled);
      else view?.floor(ev.target, undefined, ev.id);
      if (!ev.pulled) p.beside(() => sounds.zone("fall", view?.whereIs(ev.target)), shoveLands(ev));
    });
    // One forced movement is one event, however far it goes (combat.ts Force): said once.
    say(ev.flung && to ? `${name(ev.target)} is thrown up into the air.` : !to ? `${name(ev.id)} shoves ${name(ev.target)}, who has nowhere to go and falls.` : ev.pulled ? `${name(ev.id)} hauls ${name(ev.target)} in.` : wave ? `${name(ev.target)} is swept away.` : `${name(ev.id)} shoves ${name(ev.target)} back.`);
  },
  fell(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    // Over an edge and down: the knock that sent them is already under way, and the harm of it follows.
    later(() => view?.floatOver(ev.id, ev.levels >= 3 ? "A long fall!" : "Falls!", "#ffb070"));
    say(`${name(ev.id)} falls ${ev.levels} levels.`, "bad");
  },
  held(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    later(() => {
      view?.floatOver(ev.id, "Catches the edge!", "#9fe8ff");
      view?.floor(ev.id);
    });
    say(`${name(ev.id)} catches the edge, and does not go over.`);
  },
  sunk(ev, p) {
    const { find, name, say, later, sounds, owe } = p;
    const { spells } = p.ctx;
    const { view } = p.beat;
    // An enemy that goes in is not seen again.
    const gone = find(ev.id)?.side === "enemy";
    owe(ev.id);
    later(() => {
      sounds.zone("shove", view?.whereIs(ev.id));
      // (Not run for the void, which has no surface to meet.)
      view?.sink(ev.id, ev.into, ev.pit, !!gone, (at) => {
        sounds.surface(ev.pit === "lava" ? "fire" : "water", { x: at.x, z: at.z });
        spells.current?.ring(at, 2.2, ev.pit === "lava" ? "#ff8a3a" : "#7dd3fc");
      });
    });
    // (That they are down is its own event's to say: something may have kept them up.)
    const falls = p.events.slice(p.beat.i + 1).some((e) => e.t === "down" && e.id === ev.id);
    const where = ev.pit === "lava" ? "into the lava" : ev.pit === "water" ? "into the deep water" : "over the edge";
    say(gone ? `${name(ev.id)} goes ${where}, and is gone.` : `${name(ev.id)} goes ${where}.${falls ? " An ally can still reach them from the edge." : ""}`, gone ? "good" : "bad");
  },
  heavy(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    // Something tried to move one bigger than a hex, or one who holds what keeps them put: it stays put, and says why.
    const why = ev.why;
    later(() => view?.floatOver(ev.id, why ? `${why}!` : "Too Heavy!", "#e6e1d6"));
    say(why ? `${name(ev.id)} holds their ground (${why}).` : `${name(ev.id)} is too heavy to move.`);
  },
} satisfies Partial<Handlers>;
