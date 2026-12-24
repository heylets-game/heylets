// Something used: its gesture, its move or its look, and the clock held till what it lets go of has landed.

import * as THREE from "three";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, CONDITION_INFO, ENEMY_ABILITIES, effectOf, SUMMON_CALLS, spreadOf, clusterHexes, THROWABLES, abilityArea, shantyOf, constellationLinks, tacticOf, tileAt, span, type Throwable } from "@heylets/world";
import { GUARDS, SONG_MOOD, SUMMONS, THROW_COLOR, fxFor } from "../abilityFx";
import { enemyAbilityNamed, ownRoute } from "../ownMoves";
import { moveFor } from "../../render/moves";
import { leapOf, moveInputFor, resultsOf, shovesFrom, summonsFrom } from "../moveInput";
import { BUOY_COLOR, CAUSES, dwell, nextShown } from "../playHelpers";
import { asState } from "../viewShared";
import type { Handlers } from "./playing";

export const used = {
  used(ev, p) {
    const b = p.beat;
    const { next, events, draft, many, find, name, say, later, arrive, point, shotFrom, leadsInto, play, sounds } = p;
    const { renderer, spells, movers, shownNow } = p.ctx;
    const { view, i } = b;
    // Getting away has a line of its own (fled).
    if (ev.again) say(`The ground heaves: ${name(ev.id)}'s ${ev.name}.`);
    else if (ev.what !== "flee") say(`${name(ev.id)}: ${ev.name}${ev.target ? ` on ${name(ev.target)}` : ""}.`);
    const user = find(ev.id);
    const from = user ? point(user.pos, 0.9) : null;
    const thrown = ev.what.startsWith("throw:") ? (ev.what.slice(6) as Throwable) : null;
    // An enemy's ability (by its id, as a hero's is): it may have a move of its own (zone/ownMoves.ts).
    const foeMove = !!ENEMY_ABILITIES[ev.what];
    const look = fxFor(ev.what, foeMove && !ev.target);
    // Where each target of this use stood, so lightning can run from one to the next.
    // A wave strikes each one as it reaches them: when it set off is known once the gesture has let it go.
    let rolled: (t: number) => void = () => {};
    const wave = look.kind === "wave" && from ? { from, at: p.at, rolled: new Promise<number>((done) => (rolled = done)) } : undefined;
    // Held here for what is shown of it later, by when `p.use` is a later use of the same update.
    const use: NonNullable<typeof p.use> = { id: ev.id, what: ev.what, look, last: from, wave };
    p.use = use;
    // What it covers, for the things that come up out of the ground or roll across it.
    const covered = user && ABILITIES[ev.what] ? abilityArea(asState({ ...next, units: draft.units }), user, ev.what, ev.at, ev.target, ev.lean, ev.hexes, ev.leans) : [];
    // An ability with a move of its own (render/moves/<id>.ts) plays that in place of its usual look. Everything it
    // does to its targets then waits on the move's own say of when each is struck (Strikes), and is shown together.
    const moveDef = !foeMove && !thrown && !ev.tossed && ev.what !== "join" && !ev.what.startsWith("drink:") && user && ABILITIES[ev.what] && movers.current && renderer.current ? moveFor(ev.what) : undefined;
    if (moveDef && user && movers.current) {
      const results = resultsOf(events, i, ev.what, CAUSES);
      const call = effectOf(tacticOf(ev.what), "callAlly")?.call;
      const handOver = moveDef.handsOver ? leadsInto(i, ev.id) : undefined;
      const run = movers.current.prepare(
        moveDef,
        moveInputFor({
          renderer: renderer.current!,
          point,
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
          groundAt: (h) => ({ biome: tileAt(next.map, h)?.biome ?? "", surface: draft.surfaces[posKey(h)]?.kind ?? null }),
          summons: summonsFrom(events, i, ev.id, CAUSES, (id, nth) => next.units.find((u) => u.id === id)?.kind ?? (call ? SUMMON_CALLS[call][nth] : undefined)),
          shield: (uid) => shownNow.current?.units.find((u) => u.id === uid && u.hp > 0)?.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0,
          holds: (id, kind) => !!shownNow.current?.units.find((u) => u.id === id && u.hp > 0)?.conditions.some((c) => c.kind === kind),
          ...(handOver ? { handOver } : {}),
        }),
      );
      use.move = { def: moveDef, run };
      p.inMove = true;
    }
    // Whoever stands where it lands has got there before it is shown (see arrive).
    const aimed = ev.at ? [...covered, ev.at] : covered;
    arrive(draft.units.filter((u) => u.hp > 0 && aimed.some((p) => p.q === u.pos.q && p.r === u.pos.r)).map((u) => u.id));
    // Constellation: the lines of starlight, from the star it was cast at through each ally in turn, as they stood when it was cast.
    const links = user && ev.at && effectOf(tacticOf(ev.what), "starStrike") ? constellationLinks(asState({ ...next, units: draft.units }), user, ev.at).map((l) => [point(l.from, 0.9), point(l.to.pos, 0.9)] as const) : [];
    const said = p.named === ev.id;
    if (said) p.named = null;
    // A thunderclap that does no harm has no blow to ride on (Roar of Thunder Stuns and throws): it is played
    // here, at whoever it is aimed at, and what it does to them waits till it reaches them.
    const struckBy = look.kind === "thunder" && ev.target && !ABILITIES[ev.what]?.damage ? find(ev.target) : undefined;
    const clap = struckBy ? point(struckBy.pos, 0.8) : null;
    const gesture = b.cast;
    /**
     * When what comes of it would be shown had nothing been waited for: once it has landed, that pause is spent.
     * Not for a wave, whose reach along the ground is timed from when it set off (see shoved).
     */
    const due = wave ? undefined : p.at + dwell(ev, many[i], nextShown(events, i));
    // Shot or cast at someone or somewhere out of a hand's reach: the view takes in both ends from the wind-up on.
    const shot = shotFrom(ev.id, ev.target ? find(ev.target)?.pos : ev.at, ev.target);
    later(() => {
      b.framed = shot?.();
      const fxs = spells.current;
      if (!said) view?.floatOver(ev.id, ev.name, "#fff1c9");
      if (!fxs || !from || !user) return;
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
      const cast: typeof gesture = (id, name, x, z, go, thrown) => gesture(id, name, x, z, thenOn(go), thrown);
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
      // An ability with a move of its own: the caster's gesture, then the move. The clock waits (landing) for the
      // first target the move strikes; each hit, miss and heal after waits for its own target's strike (see hit).
      const mv = use.move;
      if (mv) {
        const strikes = mv.run.strikes;
        // A blow is swung by hand as usual, and the move plays over it as it lands (see hit): nothing to start here.
        if (mv.def.gesture === "blow") return;
        const down = landing();
        strikes.onFirst(() => down());
        const start = () => mv.run.start();
        const gesture = mv.def.gesture ?? "cast";
        // Toward what it is aimed at, or the middle of what it covers, or whoever it reaches.
        const toward = ev.at ? point(ev.at, 0.05) : covered[0] ? point(covered[0], 0.05) : (ev.target ? find(ev.target) : undefined) ? point(find(ev.target!)!.pos, 0.05) : from;
        if (!view || gesture === "none") start();
        else if (gesture === "burst") view.burst(ev.id, ev.name, mv.def.magic ?? false, thenOn(start));
        else cast(ev.id, ev.name, toward.x, toward.z, start);
        return;
      }
      // A star brought down on one target falls on where they stand.
      const struck = look.kind === "meteor" && !ev.at && ev.target ? find(ev.target)?.pos : undefined;
      const aim = ev.at ? point(ev.at, 0.05) : struck ? point(struck, 0.05) : null;
      // An enemy ability with a move of its own is played as that, whatever its usual look (zone/ownMoves.ts): round
      // its user, or at the spot it is thrown at, now; one at a single target, as the blow is told (see hit).
      const own = foeMove && view?.ownsMove(ev.id, ev.name, ev.what) ? ownRoute(ev.name, user?.kind, ev.what) : null;
      // Its second part (an Earthquake's heave) goes off from the middle of where its user stood when it was first
      // used: from the ground it cracked, not from wherever it is now.
      const centre = ev.again && ev.at && user ? span(user, ev.at).map((p) => point(p)).reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(span(user, ev.at).length) : undefined;
      // A call for more of its side (a Brood Swarm): where each it calls will stand, for its move to bring them there.
      // Where each was called, not where it is by the end of this: it may take its turn and walk off in it.
      const calls = events.flatMap((e) => (e.t === "summoned" && e.by === ev.id ? [point(e.at)] : []));
      if (own === "burst" && view) return void view.burst(ev.id, ev.name, false, thenOn(() => {}), !!ev.again, centre, calls);
      // One thrown onto a clump of hexes (`area`: an Acid Splash, an Immolate) lands in the middle of the clump, not
      // on the hex it was aimed at, which is at one edge of it.
      const spread = spreadOf(enemyAbilityNamed(ev.name, user?.kind, ev.what));
      const area = spread?.shape === "cluster" ? spread.size : undefined;
      const clump = own === "at" && area && ev.at && user ? clusterHexes({ map: next.map }, user.pos, ev.at, area) : [];
      const middle = clump.length > 0 ? clump.map((p) => point(p, 0.05)).reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(clump.length) : aim;
      // Everyone it catches: whoever is told struck by it, or saving against it, before its user does anything else.
      const rest = events.slice(i + 1);
      const upTo = rest.findIndex((e) => e.t === "used");
      const caughtBy = [...new Set((upTo < 0 ? rest : rest.slice(0, upTo)).flatMap((e) => ("target" in e && "actor" in e && "what" in e && e.actor === ev.id && e.what === ev.what && typeof e.target === "string" ? [e.target] : [])))];
      if (own === "at" && view && middle) return view.moveAt(ev.id, ev.name, middle, landing(), caughtBy);
      // A dash is played as its user is seen to go, from the dash it is told by (see jumped).
      if (own === "blow" || own === "dash") return;
      if (links.length > 0) {
        const star = links[0][0];
        cast(ev.id, ev.name, star.x, star.z, () => {
          // The star comes out first, the lines run from it one after another, and it fades once the last is drawn.
          fxs.star(star, look.color, 0.25 + links.length * 0.14 + 0.35);
          links.forEach(([a, b], i) => p.beside(() => fxs.beam(a, b, look.color), 250 + i * 140));
        });
        return;
      }
      // Stars brought down on several picked one by one (Star Cluster): one on each, close behind each other.
      if (look.kind === "meteor" && ev.hexes && ev.hexes.length > 0) {
        const spots = ev.hexes.map((p) => point(p, 0.05));
        cast(ev.id, ev.name, spots[0].x, spots[0].z, () => {
          const down = landing();
          spots.forEach((spot, i) =>
            p.beside(() => fxs.launch("meteor", from, spot, look.color, () => {
              if (i === 0) down();
              fxs.ring(spot, 1.8, look.color);
            }), i * 160),
          );
        });
      } else if (look.kind === "meteor" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => {
          const down = landing();
          fxs.launch("meteor", from, aim, look.color, () => {
            down();
            fxs.ring(aim, 2.6, look.color);
          });
        });
      } else if (look.kind === "storm" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => {
          fxs.strike(aim, look.color);
          fxs.ring(aim, 2.6, look.color);
        });
      } else if (look.kind === "rain" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => fxs.gather(aim, look.color));
      } else if (look.kind === "lob" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => {
          const down = landing();
          fxs.launch("bolt", from, aim, look.color, () => {
            down();
            fxs.ring(aim, 2.4, look.color);
          });
        });
      } else if (look.kind === "beam" && covered.length > 0) {
        const end = point(covered[covered.length - 1], 0.9);
        cast(ev.id, ev.name, end.x, end.z, () => fxs.beam(from, end, look.color));
      } else if (look.kind === "spot" && ev.target) {
        // The Black Spot: no blow to ride on (it does no harm of itself). Pressed on as the hand points, and held
        // over whoever carries it for as long as the picture shows them carrying it.
        const marked = ev.target;
        const on = find(marked);
        if (on) {
          const at = point(on.pos, 0.8);
          cast(ev.id, ev.name, at.x, at.z, () =>
            fxs.spot(
              {
                key: `spot:${marked}`,
                follow: () => renderer.current?.unitHead(marked) ?? null,
                holding: () => !!shownNow.current?.units.find((u) => u.id === marked && u.hp > 0)?.conditions.some((c) => c.kind === "black_spot"),
              },
              look.color,
            ),
          );
        }
      } else if (look.kind === "beacon" || look.kind === "aura") {
        // An aura taken up: played or cast, a ring out over its reach, and then its beams (a Beacon) or its ring (a
        // Healing Aura) on the user, following them, for as long as the picture shows them carrying it.
        view?.bless(ev.id, null);
        const holder = ev.id;
        const kind = look.kind === "beacon" ? "beacon" : "healing_aura";
        const holding = () => !!shownNow.current?.units.find((u) => u.id === holder && u.hp > 0)?.conditions.some((c) => c.kind === kind);
        p.beside(() => {
          fxs.ring(point(user.pos, 0.05), 3.4, look.color, 0.7);
          if (look.kind === "beacon") fxs.beacon({ key: `beacon:${holder}`, follow: () => renderer.current?.unitHead(holder) ?? null, holding }, look.color);
          else fxs.aura({ key: `healing_aura:${holder}`, follow: () => renderer.current?.unitFeet(holder) ?? null, holding }, look.color);
        }, 260);
      } else if (look.kind === "bolster") {
        // A great ward: up round the user and every ally within reach of it.
        view?.bless(ev.id, null);
        const shielded = draft.units.filter((u) => u.side === user.side && u.hp > 0 && hexDistance(u.pos, user.pos) <= 2).map((u) => u.pos);
        p.beside(() => {
          fxs.ring(point(user.pos, 0.05), 3.4, look.color, 0.6);
          for (const p of shielded) fxs.ward(point(p, 0.3), look.color);
        }, 260);
      } else if (look.kind === "nova") {
        // Flame bursts off them as the blow comes down.
        const go = () => fxs.nova(point(user.pos, 0.05), look.color);
        if (view) view.burst(ev.id, ev.name, false, thenOn(go));
        else go();
      } else if (look.kind === "sweep" && covered.length > 0) {
        // One wide swing through the hexes beside them, from one end of them to the other.
        const middle = point(user.pos);
        const angles = covered.map((p) => {
          const q = point(p);
          return Math.atan2(q.z - middle.z, q.x - middle.x);
        });
        const across = angles.reduce((v, a) => v.add(new THREE.Vector2(Math.cos(a), Math.sin(a))), new THREE.Vector2());
        const mid = Math.atan2(across.y, across.x);
        const half = Math.max(...angles.map((a) => Math.abs(Math.atan2(Math.sin(a - mid), Math.cos(a - mid))))) + 0.45;
        const go = () => fxs.sweep(point(user.pos, 0.8).setZ(middle.z), mid - half, mid + half, look.color, 1.35);
        if (view) view.burst(ev.id, ev.name, false, thenOn(go));
        else go();
      } else if (look.kind === "way" && ev.target) {
        // A path of light laid to them; the heal itself shows as it lands.
        const them = find(ev.target);
        view?.bless(ev.id, them ? point(them.pos) : null);
        if (them) p.beside(() => fxs.way(point(user.pos, 0.05), point(them.pos, 0.05), look.color), 260);
      } else if (look.kind === "snuff") {
        // Every light put out at once: a crescent moon over each that was lit.
        const lit = covered.map((p) => point(p));
        const toward = lit[0] ?? point(user.pos);
        cast(ev.id, ev.name, toward.x, toward.z, () => lit.forEach((spot, i) => p.beside(() => fxs.snuff(spot, look.color), i * 70)));
      } else if (look.kind === "gust" && covered.length > 0) {
        const over = covered.map((p) => point(p, 0.05));
        const mid = over[Math.floor(over.length / 2)];
        cast(ev.id, ev.name, mid.x, mid.z, () => fxs.gust(point(user.pos, 0.05), over, look.color));
      } else if (look.kind === "chart" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => fxs.chart(from, aim, look.color));
      } else if (look.kind === "starfire") {
        // Starfire on whoever it is for, for as long as the picture shows them carrying it.
        const holder = ev.target ?? ev.id;
        const them = find(holder);
        view?.bless(ev.id, holder !== ev.id && them ? point(them.pos) : null);
        const holding = () => !!shownNow.current?.units.find((u) => u.id === holder && u.hp > 0)?.conditions.some((c) => c.kind === "north_star");
        p.beside(() => fxs.starfire({ key: `star:${holder}`, follow: () => renderer.current?.unitHead(holder) ?? null, holding }, look.color, ev.what === "north_star"), 260);
      } else if (look.kind === "smuggle") {
        // What it smuggles tossed to the ally, and one popped into the user's own hand (both, if they keep both): a
        // fire bomb drawn as a bomb, anything else as a flask of its colour.
        const item = effectOf(tacticOf(ev.what), "smuggle")?.item ?? "fire";
        const flask = item === "fire" ? undefined : THROWABLES[item].color;
        const ally = ev.target && ev.target !== ev.id ? find(ev.target) : null;
        view?.bless(ev.id, ally ? point(ally.pos) : null);
        p.beside(() => {
          const hand = point(user.pos, 0.9);
          fxs.smuggle(hand, hand, flask);
          if (ally) fxs.smuggle(hand, point(ally.pos, 0.9), flask);
        }, 260);
      } else if (look.kind === "aim") {
        fxs.focus(point(user.pos, 0.05), look.color);
      } else if (look.kind === "taunt") {
        // A bellow, and a "!" over every enemy beside them that hears it.
        const near = draft.units.filter((u) => u.side !== user.side && u.hp > 0 && hexDistance(u.pos, user.pos) === 1).map((u) => u.id);
        const go = () => {
          fxs.shout(point(user.pos, 0.05), look.color);
          for (const id of near) {
            const head = view?.unitHead(id);
            if (head) fxs.exclaim(head, look.color);
          }
        };
        // The roar goes at once: a bellow has no wind-up, and it must come before the "Taunted" it causes. The
        // figure throws its arms wide and roars alongside it (its own gesture, not a blow).
        view?.roar(ev.id, ev.name);
        go();
      } else if (look.kind === "charge" && ev.target) {
        // Thrown bodily at them: the blow is the user's own weight, and it slams.
        const them = find(ev.target);
        if (them && view) {
          const at = point(them.pos, 0.8);
          view.strikeAt(ev.id, at, ev.name, thenOn(() => fxs.slam(at, look.color)));
        }
      } else if (look.kind === "whirl") {
        // Pull of the Deep: cast at the hexes aimed at, and one whirlpool opens over the middle of all of them, wide
        // enough to take them in.
        if (aim) {
          const spots = covered.map((p) => point(p, 0.05));
          const middle = spots.length > 0 ? spots.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(spots.length) : aim;
          const reach = Math.max(0, ...spots.map((p) => p.clone().sub(middle).setY(0).length()));
          cast(ev.id, ev.name, middle.x, middle.z, () => fxs.whirl(middle, look.color, Math.max(1.6, reach + 1)));
        }
        else {
          const go = () => fxs.whirl(point(user.pos, 0.05), look.color);
          if (view) view.burst(ev.id, ev.name, true, thenOn(go));
          else go();
        }
      } else if (look.kind === "omen" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => fxs.omen(aim, look.color));
      } else if (look.kind === "song") {
        // A shanty struck up: played, the song rolls out, and its notes keep coming off the singer for as long as
        // the picture shows them singing it.
        const mood = SONG_MOOD[ev.what] ?? "lively";
        const sing = () => {
          fxs.song(point(user.pos, 0.05), look.color, mood);
          fxs.serenade(
            {
              key: `song:${ev.id}`,
              follow: () => renderer.current?.unitFeet(ev.id) ?? null,
              holding: () => !!shownNow.current?.units.find((u) => u.id === ev.id && u.hp > 0)?.conditions.some((c) => c.kind === ev.what),
            },
            look.color,
            mood,
          );
        };
        if (view) view.burst(ev.id, ev.name, true, thenOn(sing));
        else sing();
      } else if (look.kind === "blast" && covered.length > 0) {
        const line = covered.map((p) => point(p, 0.9)).sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
        const end = line[line.length - 1];
        cast(ev.id, ev.name, end.x, end.z, () => fxs.blast(from, end, look.color));
      } else if (look.kind === "chorus" && aim) {
        cast(ev.id, ev.name, aim.x, aim.z, () => {
          const down = landing();
          fxs.chorus(from, aim, look.color, down);
        });
      } else if (clap) {
        cast(ev.id, ev.name, clap.x, clap.z, () => {
          const down = landing();
          fxs.thunder(from, clap, look.color, down);
        });
      } else if (look.kind === "blare") {
        // A chord blared from the squeeze box: the burst goes as the bellows close.
        const go = () => fxs.blare(point(user.pos, 0.05), look.color);
        if (view) view.burst(ev.id, ev.name, true, thenOn(go));
        else go();
      } else if (look.kind === "splash" && covered.length > 0) {
        // Lobbed onto the middle of what it covers: what it does to them waits till it bursts there.
        const spots = covered.map((p) => point(p));
        const middle = spots.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(spots.length);
        cast(ev.id, ev.name, middle.x, middle.z, () => {
          const down = landing();
          fxs.splash(from, spots, look.color, down);
        });
      } else if (look.kind === "wave" && covered.length > 0) {
        const line = covered.map((p) => point(p)).sort((a, b) => a.distanceTo(from) - b.distanceTo(from));
        const end = line[line.length - 1];
        cast(ev.id, ev.name, end.x, end.z, () => {
          rolled(p.now());
          fxs.wave(from, line, look.color);
        });
      } else if (look.kind === "erupt" && (covered.length > 0 || ev.target)) {
        // Over all it covers; or, struck at one (thorns, kelp), up out of the ground under them, and staying
        // wound round them, wherever they go, for as long as the picture shows them Slowed (or Stunned) by it.
        const under = covered.length > 0 ? covered : [find(ev.target!)?.pos].filter((p): p is HexPos => !!p);
        const caught = covered.length === 0 ? ev.target : undefined;
        const bind = caught
          ? {
              key: caught,
              follow: () => renderer.current?.unitFeet(caught) ?? null,
              holding: () => !!shownNow.current?.units.find((u) => u.id === caught && u.hp > 0)?.conditions.some((c) => c.kind === "slowed" || c.kind === "stunned"),
            }
          : undefined;
        if (under.length > 0) cast(ev.id, ev.name, point(under[0]).x, point(under[0]).z, () => fxs.erupt(under.map((p) => point(p)), look.color, look.style, bind));
      } else if (look.kind === "ring") {
        // Struck all round (a song, played): the ring goes out as the blow lands.
        const ring = () => fxs.ring(point(user.pos, 0.05), foeMove ? 3.6 : covered.length > 6 ? 3.6 : 1.9, look.color);
        if (view) view.burst(ev.id, ev.name, ["int", "wis"].includes(ABILITIES[ev.what]?.stat ?? ""), thenOn(ring));
        else ring();
      } else if (look.kind === "bless") {
        // A guard is braced behind; a heal or a blessing is played or cast, toward whoever it is for.
        const whom = ev.target && ev.target !== ev.id ? find(ev.target) : null;
        if (ev.what === "block" || ev.what === "against_the_waves" || ev.what === "stand_strong" || ev.what === "endure") view?.brace(ev.id);
        else view?.bless(ev.id, whom ? point(whom.pos) : null);
        // A heal shows as it lands (see heal). Anything else shows on whoever it is for as the gesture ends:
        // a guard as a ward round them, a slip out of sight as smoke, a call as water where it is called to.
        if (ABILITIES[ev.what]?.heal) return;
        const on = point((whom ?? user).pos, 0.3);
        p.beside(() => {
          if (GUARDS.has(ev.what)) {
            fxs.ward(on, look.color);
            // Against the Waves (the axe, id against_the_waves): the sea breaking on them.
            if (ev.what === "against_the_waves") fxs.breaker(on, look.color);
          }
          else if (ev.what === "sneak") {
            // Everyone it hides goes in smoke: the user, and every ally beside them.
            for (const u of draft.units.filter((x) => x.side === user.side && x.hp > 0 && hexDistance(x.pos, user.pos) <= 1)) fxs.puff(point(u.pos, 0.3));
          } else if (ev.what === "smugglers_route") fxs.puff(on);
          else if (aim && SUMMONS.has(ev.what)) fxs.erupt([aim], look.color, "water");
          else fxs.motes(on, look.color, !!look.notes);
          // A jig: their feet made light.
          if (ev.what === "hornpipe") fxs.jig(point((whom ?? user).pos, 0.05), look.color);
        }, 260);
      }
    });
  },
} satisfies Partial<Handlers>;
