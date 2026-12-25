// Something used: its gesture, its move or its look, and the clock held till what it lets go of has landed.

import * as THREE from "three";
import { ABILITIES, CONDITION_INFO, ENEMY_ABILITIES, effectOf, SUMMON_CALLS, spreadOf, clusterHexes, abilityArea, shantyOf, constellationLinks, tacticOf, span, type Throwable } from "@heylets/world";
import { SONG_MOOD, lookFor } from "../../render/moves/looks";
import { leapOf, moveInputFor, resultsOf, shovesFrom, summonsFrom } from "../moveInput";
import { enemyAbilityNamed, ownMove } from "../ownMoves";
import { BUOY_COLOR, CAUSES, THROW_COLOR, dwell, nextShown } from "../playHelpers";
import { asState } from "../viewShared";
import { makeGesture, sharedInput, toldOf, turnsTo } from "./moves";
import type { Handlers } from "./playing";

export const used = {
  used(ev, p) {
    const b = p.beat;
    const { next, events, draft, many, find, name, say, later, arrive, point, shotFrom, leadsInto, play, sounds } = p;
    const { renderer, spells, movers } = p.ctx;
    const { view, i } = b;
    // Getting away has a line of its own (fled).
    if (ev.again) say(`The ground heaves: ${name(ev.id)}'s ${ev.name}.`);
    else if (ev.what !== "flee") say(`${name(ev.id)}: ${ev.name}${ev.target ? ` on ${name(ev.target)}` : ""}.`);
    const user = find(ev.id);
    const from = user ? point(user.pos, 0.9) : null;
    const thrown = ev.what.startsWith("throw:") ? (ev.what.slice(6) as Throwable) : null;
    // (A hero's ability and an enemy's may share an id: whose it is says which.)
    const foes = !!ENEMY_ABILITIES[ev.what] && (!ABILITIES[ev.what] || user?.side === "enemy");
    // Every ability is played as a move: an enemy's own (zone/ownMoves.ts), or its file's, or a look it shares. A thing
    // thrown or drunk, a buoy tossed and a shanty joined are none, and are shown below.
    const ability = foes || !!ABILITIES[ev.what];
    const own = foes && user && view?.canPerform(ev.id) ? ownMove(ev.name, user, ev.what) : undefined;
    const look = lookFor(ev.what, foes && !ev.target);
    const def = own ?? look.move;
    // Where each target of this use stood, so lightning can run from one to the next.
    // A wave strikes each one as it reaches them: when it set off is known once the gesture has let it go.
    let rolled: (t: number) => void = () => {};
    const wave = ability && def.rolls && from ? { from, at: p.at, rolled: new Promise<number>((done) => (rolled = done)) } : undefined;
    // Held here for what is shown of it later, by when `p.use` is a later use of the same update.
    const use: NonNullable<typeof p.use> = { id: ev.id, what: ev.what, color: look.color, def, last: null, wave };
    p.use = use;
    const believed = () => asState({ ...next, units: draft.units });
    // What it covers, for the things that come up out of the ground or roll across it. For an enemy's thrown onto a clump of
    // hexes (an Acid Splash, an Immolate), the clump: it lands in the middle of that, not on the hex it was aimed at.
    const spread = foes ? spreadOf(enemyAbilityNamed(ev.name, user?.kind, ev.what)) : undefined;
    const covered = !user ? [] : !foes && ABILITIES[ev.what] ? abilityArea(believed(), user, ev.what, ev.at, ev.target, ev.lean, ev.hexes, ev.leans) : own && spread?.shape === "cluster" && ev.at ? clusterHexes({ map: next.map }, user.pos, ev.at, spread.size) : [];
    const links = user && ev.at && !foes && effectOf(tacticOf(ev.what), "starStrike") ? constellationLinks(believed(), user, ev.at).map((l) => [l.from, l.to.pos] as const) : [];
    // Played now, once, for all it reaches: everything it does to them then waits on the move's own say of when each is
    // struck (Strikes). One played for each blow is made ready as that blow is told (see hit), and a dash as its user is
    // seen to go (see jumped).
    if (ability && !ev.tossed && user && movers.current && renderer.current && !def.each && !def.dashes) {
      const results = resultsOf(events, i, ev.what, CAUSES);
      // An enemy's is for everyone told to come of it too, though no harm came to them (a save against a fright).
      if (foes) for (const id of toldOf(events, i, ev.id, ev.what)) if (!results.has(id)) results.set(id, { outcome: "reached", crit: false, damage: 0, healed: 0 });
      const call = effectOf(tacticOf(ev.what), "callAlly")?.call;
      const handOver = def.handsOver ? leadsInto(i, ev.id) : undefined;
      // Its second part (an Earthquake's heave) goes off from the middle of where its user stood when it was first
      // used: from the ground it cracked, not from wherever it is now.
      const stood = ev.again && ev.at ? span(user, ev.at).map((h) => point(h)) : [];
      const run = movers.current.prepare(
        def,
        moveInputFor({
          ...sharedInput(p),
          ability: { id: ev.what, name: ev.name, color: look.color },
          user,
          units: draft.units,
          results,
          covered,
          aimed: ev.at ?? null,
          aimedAt: ev.target,
          picked: ev.hexes ?? (ev.at ? [ev.at] : []),
          shoves: shovesFrom(events, i, CAUSES),
          leapsTo: leapOf(events, i, ev.id, CAUSES),
          summons: summonsFrom(events, i, ev.id, CAUSES, (id, nth) => next.units.find((u) => u.id === id)?.kind ?? (call ? SUMMON_CALLS[call][nth] : undefined)),
          links,
          ...(stood.length > 0 ? { again: stood.reduce((a, h) => a.add(h), new THREE.Vector3()).divideScalar(stood.length) } : {}),
          ...(handOver ? { handOver } : {}),
        }),
      );
      use.run = run;
      p.inMove = !def.inTurn;
    }
    // Whoever stands where it lands has got there before it is shown (see arrive).
    const aimed = foes ? (ev.at ? [ev.at] : []) : ev.at ? [...covered, ev.at] : covered;
    arrive(draft.units.filter((u) => u.hp > 0 && aimed.some((p) => p.q === u.pos.q && p.r === u.pos.r)).map((u) => u.id));
    const said = p.named === ev.id;
    if (said) p.named = null;
    /**
     * When what comes of it would be shown had nothing been waited for: once it has landed, that pause is spent.
     * Not for a wave, whose reach along the ground is timed from when it set off (see shoved).
     */
    const due = wave ? undefined : p.at + dwell(ev, many[i], nextShown(events, i));
    // Shot or cast at someone or somewhere out of a hand's reach: the view takes in both ends from the wind-up on.
    const shot = shotFrom(ev.id, ev.target ? find(ev.target)?.pos : ev.at, ev.target);
    const whom = ev.target ? find(ev.target) : undefined;
    const toward = from && turnsTo(def, { at: ev.at, whom: whom?.pos, covered, links, from, point });
    later(() => {
      b.framed = shot?.();
      const fxs = spells.current;
      if (!said) view?.floatOver(ev.id, ev.name, "#fff1c9");
      if (!fxs || !from || !toward || !user) return;
      // Joining a shanty: a few notes in its colour rise off the one who joins, and nothing is swung at the Bard.
      if (ev.what === "join") {
        const bard = ev.target ? find(ev.target) : undefined;
        const kind = bard ? shantyOf(bard)?.kind : undefined;
        if (kind) fxs.chime(point(user.pos, 0.05), CONDITION_INFO[kind].color, SONG_MOOD[kind] ?? "lively");
        return;
      }
      // What comes of it (the blows it lands, the ground it changes, whoever it moves) waits till it leaves the
      // hand or the blow comes down, and, flung or fallen from the sky, till it lands: the clock stops till then.
      const release = play.hold();
      let held = false;
      /** `go`, as the gesture lets it go, and the clock on after it. */
      const thenOn = (go: () => void) => {
        held = true;
        return () => {
          go();
          release(due);
        };
      };
      /** Something in flight: the clock waits on till the function returned is called as it lands. */
      const landing = () => {
        const down = play.hold();
        return () => down(due);
      };
      const cast: typeof b.cast = (id, name, x, z, go, thrown) => b.cast(id, name, x, z, thenOn(go), thrown);
      // Nothing let go of (a guard, a blessing, a drink): the clock goes on as soon as it is shown.
      queueMicrotask(() => {
        if (!held) release();
      });
      if (thrown && ev.at) {
        sounds.zone("throw", view?.whereIs(ev.id));
        const land = point(ev.at, 0.05);
        cast(
          ev.id,
          ev.name,
          land.x,
          land.z,
          () => {
            const down = landing();
            fxs.launch("flask", from, land, THROW_COLOR[thrown], () => {
              down();
              sounds.zone("shatter", { x: land.x, z: land.z });
              fxs.ring(land, 2.4, THROW_COLOR[thrown]);
              // Acid leaves nothing lying on the ground: it eats into it, fizzing and fuming, and is spent.
              if (thrown === "acid") fxs.fizz(land, THROW_COLOR.acid);
            });
          },
          true,
        );
        return;
      }
      // A buoy thrown to a fallen ally out of arm's reach (the Lifebuoy): it sails over, and they are hauled up as it lands.
      const caught = ev.tossed && ev.target ? find(ev.target) : undefined;
      if (caught) {
        sounds.zone("throw", view?.whereIs(ev.id));
        const land = point(caught.pos, 0.3);
        cast(ev.id, ev.name, land.x, land.z, () => {
          const down = landing();
          fxs.launch("buoy", from, land, BUOY_COLOR, down);
        }, true);
        return;
      }
      if (ev.what.startsWith("drink:")) return fxs.motes(point(user.pos, 0.3), "#7dff9a");
      const { run } = use;
      if (!run) return;
      // A blow is swung by hand as usual, and the move plays over it as it lands (see hit): nothing to start here.
      if (def.gesture === "blow") return;
      // The clock waits for the first target the move strikes; each hit, miss and heal after waits for its own target's
      // strike (see hit). One that strikes as it begins, or that nobody waits for, has nothing in flight.
      if (def.strikes !== "begins" && def.strikes !== "never") run.strikes.onFirst(landing());
      const start = () => {
        rolled(p.now());
        run.start();
      };
      // (Nobody waits even for the gesture of one that is only given or put up.)
      makeGesture(p, b, { def, id: ev.id, name: ev.name, toward, whom: whom && whom.id !== ev.id ? whom.pos : null }, def.strikes === "never" ? start : thenOn(start));
    });
  },
} satisfies Partial<Handlers>;
