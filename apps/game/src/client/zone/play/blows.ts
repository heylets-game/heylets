// Rolls, and what lands: hits, misses, heals, harm over time, going down, and blows at a crate.

import * as THREE from "three";
import type { HexPos } from "@heylets/core";
import { ABILITIES, CONDITION_INFO, effectOf, SURFACE_INFO, tacticOf, type FieldKind, type ZoneEvent, TRAITS } from "@heylets/world";
import type { MoveRun } from "../../render/fx/movePlayer";
import { ANSWERS, atThing } from "../../render/moves/looks";
import { swing } from "../../render/moves/looks/swung";
import type { MoveTarget } from "../../render/moves/types";
import { RETORTS } from "../../render/moves/enemies";
import { FIELD_WHIPS } from "../../render/fx/enemyFields";
import { moveInputFor } from "../moveInput";
import { enemyAbilityNamed, ownMove } from "../ownMoves";
import { CHAIN_HOP_MS, blowName, dwell, nextShown, raisedBy } from "../playHelpers";
import { makeGesture, sharedInput } from "./moves";
import type { Handlers, Playing } from "./playing";

/** A crate, as a move that is seen to reach one is told of it (MoveDef `things`): `at`, the middle of it. */
const thing = (id: string, hex: HexPos, at: THREE.Vector3): MoveTarget => ({
  id, name: "", side: "enemy", hex, ground: at, chest: at, shotAt: at, thing: true,
  outcome: "hit", crit: false, damage: 0, healed: 0, through: true, shove: null,
  follow: () => at.clone(), feet: () => at.clone(), head: () => at.clone(), anchors: () => null,
});

function blow(ev: Extract<ZoneEvent, { t: "hit" | "miss" }>, p: Playing) {
  const b = p.beat;
  const { events, cards, outcomes, struck, find, name, later, point, sideOf, shotFrom, whenReached, leadsInto, play, sounds } = p;
  const { renderer, spells, movers, logAdd, setRoll } = p.ctx;
  const { view, i } = b;
  const hit = ev.t === "hit";
  if (hit && ev.actor && ev.actor !== ev.target) struck.set(ev.target, ev.actor);
  const target = find(ev.target);
  const actor = ev.actor ? find(ev.actor) : undefined;
  const blocked = hit && ev.blocked ? ev.blocked : 0;
  const card = cards.get(i);
  const how = outcomes.get(i);
  // A weak hit hurts, but nothing else comes of it: what an attack's picture does once it has got through waits on this.
  const through = hit && ev.dice?.weak !== "hit";
  const marked = !hit
    ? () => view?.floatOver(ev.target, ev.saved ? "unharmed" : "miss", "#c9d1e0")
    : blocked && ev.amount === 0
      ? () => view?.floatOver(ev.target, `blocked ${blocked}`, "#9ec9ff")
      : () => view?.floatOver(ev.target, blocked ? `-${ev.amount} (${blocked} blocked)` : `-${ev.amount}`, ev.crit ? "#ffd23f" : ev.dice?.weak ? "#d9a3a0" : "#ff6b6b");
  const what = blowName(ev.what);
  // How this blow gets there: struck all at once by what was used (its move is already playing), or by a move of its own.
  const mine = p.use && p.use.id === ev.actor ? p.use : null;
  // An enemy's move of its own (zone/ownMoves.ts): one at a single target is played as this blow; one round its user or at
  // a spot was played as it was used, and whoever it catches just flinches.
  const own = actor && !(hit && ev.splash) && actor.side === "enemy" && view?.canPerform(actor.id) ? ownMove(what, actor, ev.what) : undefined;
  // Weather (a Coral Field, a Snowstorm) hurting whoever is in it, or coral armor cutting whoever strikes it, is the
  // weather's or the coral's doing, not a blow by whoever made it: the victim
  // flinches, and nobody swings (when the field is first grown, the cast's own look plays as usual). So too on its
  // maker's own turn, from something else they did: a Depth Charge's mine going off as the Warden shoves someone into
  // it is the mine's blast (its own detonation look), not the Warden swinging at each one it catches.
  // And the shock of a blow on someone beside them (a Club Smash's pulse) is that one blow's doing: they are
  // jolted as it reaches them, and it is not swung again for each.
  // A retort (a slime's Acid Armor) from one that cannot play it (it has just been killed): the victim just flinches.
  // A field round an enemy biting whoever is in it (a Blizzard Aura) is the field's doing: nobody swings.
  const field = actor?.side === "enemy" ? effectOf(enemyAbilityNamed(what, actor.kind, ev.what), "field") : undefined;
  // What a trait of the striker's gear does of itself (Riposte, Arc of Lightning: TraitDef `reactions`) is not swung
  // at: whoever it reaches just flinches. Barbs out of armor (Thorns) and a blow turned aside (Deflect) are seen to come
  // out of whoever was struck, who does not swing either (ANSWERS).
  const answer = ANSWERS[ev.what];
  const traitHit = Object.hasOwn(TRAITS, ev.what) && ev.what !== "thorns";
  const passive = ((!mine || mine.what !== ev.what) && (!!effectOf(tacticOf(ev.what), "weather") || ev.what === "coral_armor")) || !!field || traitHit || (!own && RETORTS.has(ev.what)) || (hit && !!ev.splash) || own?.rocks === "still";
  // A knock into a wall (`shove`, whoever pushed) and a hero's Shove gone wide are not swung; an enemy's Shove gone
  // wide is (its id is the hero action's: an enemy only misses with "shove" when it is its own Shove).
  const knocked = ev.what === "shove" && (hit || actor?.side !== "enemy");
  /** Nothing is seen to deal it: the one struck just flinches ("still"), or not even that ("none"). */
  const unseen =
    hit && !mine && answer && ev.actor && ev.actor !== ev.target ? null : passive ? "still" : own ? null : !ev.actor || ev.actor === ev.target || ev.what.startsWith("throw:") || knocked || ev.what === "fall" ? "none" : null;
  // The move it is played as: that answer, its own, the one it was used as, or, with nothing used for it, a plain swing.
  const def = unseen ? undefined : hit && !mine && answer ? answer : (own ?? (mine ? (ev.what === mine.what ? mine.def : (atThing(mine.what) ?? mine.def)) : swing));
  // The log's line for it: the roll that decided it (if it has a card), then what it did.
  const logged = () => {
    if (card) logAdd({ k: "roll", who: name(card.id), side: sideOf(card.id), roll: card, ...(card.target ? { target: name(card.target) } : {}) });
    if (ev.t === "hit") logAdd({ k: "hit", ...(ev.actor ? { actor: name(ev.actor) } : {}), side: sideOf(ev.actor), target: name(ev.target), what: ev.what === "fall" ? "the fall" : what, amount: ev.amount, ...(ev.dice ? { dice: ev.dice } : {}), ...(ev.crit ? { crit: true } : {}), ...(ev.blocked ? { blocked: ev.blocked } : {}), ...(ev.cut ? { cut: ev.cut } : {}), ...(ev.weak ? { weak: ev.weak } : {}) });
    else logAdd({ k: "miss", actor: name(ev.actor), side: sideOf(ev.actor), target: name(ev.target), what, ...(ev.saved ? { saved: true } : {}) });
  };
  const to = target ? point(target.pos, 0.8) : null;
  // The last one a chain of it struck, for it to leap on from. (Everyone it strikes is one of the chain, however they fare.)
  const leaptFrom = mine?.last ?? null;
  if (mine && to) mine.last = to;
  // Anything that flies to them from further off than a hand reaches: the view takes in both ends till it lands.
  const swung = def?.gesture === "blow";
  const shot = ev.actor && def && !own && !swung && !def.unframed ? shotFrom(ev.actor, target?.pos, ev.target) : null;
  // One already playing, begun as it was used; or one of its own, for this one alone, made ready now.
  let run: MoveRun | undefined = def && def === mine?.def && ev.what === mine.what ? mine.run : undefined;
  const fresh = !!def?.each;
  if (def && fresh && actor && target && movers.current && renderer.current) {
    // A blow that leaves something lasting (a wall of vines) leads into it (MoveDef `handsOver`).
    const handOver = def.handsOver ? leadsInto(i, actor.id) : undefined;
    const weather = handOver ? events[raisedBy(events, i, actor.id)] : undefined;
    run = movers.current.prepare(
      def,
      moveInputFor({
        ...sharedInput(p),
        ability: { id: mine?.what ?? ev.what, name: what, color: mine?.color ?? "#dfe9ff" },
        user: actor,
        units: [target],
        results: new Map([[target.id, hit ? { outcome: ev.crit ? "crit" : ev.dice?.weak ? "weak" : "hit", crit: ev.crit, damage: ev.amount, healed: 0, through } : { outcome: ev.saved ? "saved" : "missed", crit: false, damage: 0, healed: 0 }]]),
        covered: [],
        aimed: null,
        picked: [],
        leaptFrom,
        ...(handOver ? { handOver } : {}),
        ...(weather?.t === "weather" ? { laid: weather.hexes } : {}),
      }),
    );
  }
  later(() => {
    b.framed = shot?.();
    // Whatever comes of the blow (the health it costs, the line in the log, the roll's card, and everything
    // after it) waits till it lands or goes wide: the clock stops until it does.
    const release = play.hold();
    const wave = def && mine?.wave && to ? mine.wave : undefined;
    const mark = () => {
      marked();
      logged();
      if (card) {
        sounds.zone("roll");
        setRoll(card);
      }
      // The wave's way here has been waited for by this: what it does next (a shove) does not wait for it again.
      release(wave && to ? p.reachedAt(wave, to) : undefined);
    };
    /** They are struck now, or it goes past them: their flinch, the sound of it, and all that is told of it. */
    const lands = () => {
      if (unseen === "still") view?.landed(ev.target, what, hit, false, null, how);
      else if (unseen !== "none") view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how, def?.rocks === "hard");
      // Nothing swung or flew (a bomb thrown, a shove): its blow has no sound, but what its roll came to does.
      else if (how) sounds.rolled(how, to ? { x: to.x, z: to.z } : undefined);
      mark();
    };
    if (swung) {
      if (!view) return mark();
      // The renderer's own swing, drawn in a class or weapon ability's own colour (a torch's in fire, a sea slash in sea),
      // and the move over it as it lands, for what the blow leaves besides its slash.
      return view.blow(ev.actor!, ev.target, what, {
        crit: hit && ev.crit,
        landed: hit,
        onImpact: () => {
          mark();
          run?.strikes.strikeAll();
          run?.start();
        },
        color: mine && ABILITIES[mine.what] ? mine.color : undefined,
        how,
      });
    }
    // A move strikes each target on its own say (all together, for an area): the flinch, the number over their head, the
    // log's line and the sound come as it does. The clock is held (release) till then.
    if (run) {
      run.strikes.when(ev.target, () => (wave ? whenReached(wave, to!, lands) : lands()));
      if (!fresh || !def || !actor || !to) return;
      const go = () => {
        if (mine) mine.hopAt = p.now();
        run.start();
      };
      // Of a chain, only the first is cast. It leaps on from each by itself, CHAIN_HOP_MS after the one before.
      if (def.leaps && leaptFrom && mine?.hopAt !== undefined) return p.beside(go, Math.max(0, mine.hopAt + CHAIN_HOP_MS - p.now()));
      return makeGesture(p, b, { def, id: actor.id, name: what, toward: to }, go);
    }
    // A field that lashes (FIELD_WHIPS: Lashing Tendrils): a whip of it cracks from its bearer to whoever it catches.
    const whip = field ? FIELD_WHIPS[field.field as FieldKind] : undefined;
    if (whip && actor && target) spells.current?.whip(point(actor.pos, 0.35), point(target.pos, 0.55), whip.color, whip.strand);
    whenReached(wave, to ?? new THREE.Vector3(), lands);
  });
}

function downOrUp(ev: Extract<ZoneEvent, { t: "down" | "up" }>, p: Playing) {
  const b = p.beat;
  const { events, many, lastFall, struck, find, name, say, play, sounds } = p;
  const { view, i } = b;
  const u = find(ev.id);
  if (u && ev.t === "down") {
    const by = struck.get(ev.id);
    // Once the picture has them down: they fall then, limp and away from the blow, and nothing more is shown
    // till they are down on the ground (the last of several struck down at once, for them all). The pause
    // after a fall is spent falling.
    const due = p.at + dwell(ev, many[i], nextShown(events, i));
    const wait = lastFall.has(i);
    b.afterShown = () => {
      sounds.down({ side: u.side, kind: u.kind }, view?.whereIs(ev.id));
      const release = wait ? play.hold() : null;
      if (!view) return release?.();
      view.fell(ev.id, by, release ? () => release(due) : undefined);
    };
  }
  say(ev.t === "down" ? `${name(ev.id)} is down.` : `${name(ev.id)} is back up.`);
}

export const blows = {
  roll(ev, p) {
    const { many, carried, name, later, sideOf, sounds } = p;
    const { logAdd, setRoll } = p.ctx;
    const { view, i } = p.beat;
    const rolled = ev.roll;
    if (rolled.kind === "attack") p.attacked = true;
    const entry = { k: "roll" as const, who: name(rolled.id), side: sideOf(rolled.id), roll: rolled, ...(rolled.target ? { target: name(rolled.target) } : {}) };
    if (ev.roll.kind === "initiative") {
      // Each fighter's roll comes up over their head, one after another.
      later(() => {
        sounds.zone("roll");
        view?.floatOver(ev.roll.id, ev.roll.label === "Tie-break" ? `tie: ${ev.roll.total}` : String(ev.roll.total), "#ffe9a8");
        logAdd(entry);
      });
    } else if (!carried.has(ev.roll)) {
      // One of several struck at once has no card of its own: the numbers over their heads say how each fared.
      // One a blow decides comes up as that blow lands (see hit), not before the swing. A save against what an
      // attack did (an effect it leaves, an edge after a shove) is not queued after the attack's card: the attack's
      // is the one shown. Every one is in the log.
      const afterAttack = p.attacked && rolled.kind === "save";
      later(() => {
        logAdd(entry);
        if (many[i] || afterAttack) return;
        sounds.zone("roll");
        setRoll(ev.roll);
      });
    }
  },
  heal(ev, p) {
    const { find, name, later, point, whenReached, play, sounds } = p;
    const { spells, logAdd } = p.ctx;
    const { view } = p.beat;
    // The use it comes of, taken now: by the time it is shown, `p.use` is a later one of the same update.
    const { use } = p;
    later(() => {
      logAdd({ k: "heal", ...(ev.actor ? { actor: name(ev.actor) } : {}), target: name(ev.target), what: blowName(ev.what.replace(/^(drink|throw):/, "")), amount: ev.amount, ...(ev.dice ? { dice: ev.dice } : {}), ...(ev.regen ? { regen: true as const } : {}) });
      const healed = find(ev.target);
      const heard = () => sounds.heal(blowName(ev.what), view?.whereIs(ev.target));
      // A wave of healing heals each as it reaches them.
      const go = () => {
        if (healed) spells.current?.motes(point(healed.pos, 0.3), use?.def.heals ? use.color : "#7dff9a", use?.def.heals === "sung");
        view?.glint(ev.target, "#7dff9a");
        view?.floatOver(ev.target, `+${ev.amount}`, "#7dff9a");
      };
      const run = use && use.id === ev.actor && use.what === ev.what ? use.run : undefined;
      if (run && !use?.wave) {
        // Healed as the move reaches them (all together, for an area).
        const release = play.hold();
        run.strikes.when(ev.target, () => {
          heard();
          go();
          release();
        });
        return;
      }
      heard();
      if (use?.wave && healed) whenReached(use.wave, point(healed.pos), go);
      else go();
    });
  },
  tick(ev, p) {
    const { name, later, sounds } = p;
    const { logAdd } = p.ctx;
    const { view } = p.beat;
    const what = ev.kind in SURFACE_INFO ? SURFACE_INFO[ev.kind as keyof typeof SURFACE_INFO].name : CONDITION_INFO[ev.kind as keyof typeof CONDITION_INFO].name;
    later(() => {
      sounds.tick(ev.kind, view?.whereIs(ev.target));
      view?.floatOver(ev.target, `-${ev.amount}`, "#ffa94d");
    });
    // As a hit with no one behind it (as a fall is), so a shield's share and a weakness show as on any hit.
    later(() => logAdd({ k: "hit", side: "none", target: name(ev.target), what, amount: ev.amount, ...(ev.cut ? { cut: ev.cut } : {}), ...(ev.weak ? { weak: ev.weak } : {}) }));
  },
  crate_hit(ev, p) {
    const { draft, find, say, later, play, sounds } = p;
    const { renderer, spells, movers } = p.ctx;
    const b = p.beat;
    const { view } = b;
    const box = draft.pois.find((poi) => poi.id === ev.poi);
    const shown = box ? { ...box } : null;
    // A blow by hand, a shot or a spark is shown reaching it; a blast, a bomb or the fire under it is already playing.
    const mine = p.use && p.use.id === ev.actor ? p.use : null;
    const def = !ev.actor || ev.what === "fire" || ev.what.startsWith("throw:") ? undefined : mine ? (atThing(mine.what) ?? mine.def) : swing;
    const what = blowName(ev.what);
    const actor = ev.actor ? find(ev.actor) : undefined;
    const at = shown ? (view?.poiSpot(shown) ?? null) : null;
    const run =
      def?.things && at && actor && shown && movers.current && renderer.current
        ? movers.current.prepare(def, { ...moveInputFor({ ...sharedInput(p), ability: { id: mine?.what ?? ev.what, name: what, color: mine?.color ?? "#dfe9ff" }, user: actor, units: [], results: new Map(), covered: [], aimed: shown.pos, picked: [] }), targets: [thing(ev.poi, shown.pos, at)] })
        : undefined;
    later(() => {
      const fxs = spells.current;
      // The crate's damage, and what follows, wait for the blow to reach it.
      const release = play.hold();
      const impact = () => {
        release();
        sounds.zone("crate_hit", at ? { x: at.x, z: at.z } : undefined);
        view?.shakePoi(ev.poi, ev.amount >= 6 ? 1.4 : 1);
        view?.floatAt(ev.poi, `-${ev.amount}`, ev.what === "fire" ? "#ffa94d" : "#ff6b6b");
        if (at) fxs?.splinters(at, 5);
      };
      if (!at || !actor || !def) return impact();
      if (def.gesture === "blow") return view ? view.strikeAt(actor.id, at, what, impact) : impact();
      if (!run) return impact();
      run.strikes.when(ev.poi, impact);
      makeGesture(p, b, { def, id: actor.id, name: what, toward: at }, () => run.start());
    });
    say(`The crate takes ${ev.amount}${ev.what === "fire" ? " from the fire" : ""}.`);
  },
  crate_broken(ev, p) {
    const { name, say, later, sounds } = p;
    const { spells } = p.ctx;
    const { view, whole } = p.beat;
    later(() => {
      const at = whole ? view?.poiSpot(whole) : null;
      sounds.zone("crate_break", at ? { x: at.x, z: at.z } : undefined);
      if (at) spells.current?.splinters(at, 18, true);
    });
    say(ev.id ? `${name(ev.id)} breaks the crate open.` : "The crate burns through and falls apart.");
  },
  hit: blow,
  miss: blow,
  down: downOrUp,
  up: downOrUp,
} satisfies Partial<Handlers>;
