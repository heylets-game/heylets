// Rolls, and what lands: hits, misses, heals, harm over time, going down, and blows at a crate.

import * as THREE from "three";
import { hexDistance } from "@heylets/core";
import { ABILITIES, CONDITION_INFO, effectOf, SURFACE_INFO, tacticOf, type FieldKind, type ZoneEvent, TRAITS } from "@heylets/world";
import { FIELD_WHIPS } from "../../render/signatureMoves";
import { BARBS, FLOURISH, RICOCHETS, SOUND_KIND } from "../abilityFx";
import { RETORTS, enemyAbilityNamed, ownMove, ownRoute } from "../ownMoves";
import { CHAIN_HOP_MS, blowName, dwell, nextShown, raisedBy } from "../playHelpers";
import type { Handlers, Playing } from "./playing";

function blow(ev: Extract<ZoneEvent, { t: "hit" | "miss" }>, p: Playing) {
  const b = p.beat;
  const { events, draft, cards, outcomes, struck, find, name, later, point, sideOf, shotFrom, whenReached, leadsInto, play, sounds } = p;
  const { spells, logAdd, setRoll } = p.ctx;
  const { view, i, cast } = b;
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
  // How this blow gets there: thrown or struck all at once (the picture is already playing), flown, or dealt by hand.
  const mine = p.use && p.use.id === ev.actor ? p.use : null;
  // Weather (a Coral Field, a Snowstorm) hurting whoever is in it, or coral armor cutting whoever strikes it, is the
  // weather's or the coral's doing, not a blow by whoever made it: the victim
  // flinches, and nobody swings (when the field is first grown, the cast's own look plays as usual). So too on its
  // maker's own turn, from something else they did: a Depth Charge's mine going off as the Warden shoves someone into
  // it is the mine's blast (its own detonation look), not the Warden swinging at each one it catches.
  // And the shock of a blow on someone beside them (a Club Smash's pulse) is that one blow's doing: they are
  // jolted as it reaches them, and it is not swung again for each.
  // An enemy's move of its own (zone/ownMoves.ts): one at a single target is played as this blow, struck by hand
  // whatever its usual look (WorldRenderer.attack plays it); one round its user or at a spot was played as it was
  // used, and whoever it catches just flinches.
  const own = ev.actor && !(hit && ev.splash) && actor?.side === "enemy" && view?.ownsMove(ev.actor, what, ev.what) ? ownRoute(what, actor?.kind, ev.what) : null;
  // A retort (a slime's Acid Armor) from one that cannot play it (it has just been killed): the victim just flinches.
  // A field round an enemy biting whoever is in it (a Blizzard Aura) is the field's doing: nobody swings.
  const fielded = actor?.side === "enemy" && !!effectOf(enemyAbilityNamed(what, actor.kind, ev.what), "field");
  // What a trait of the striker's gear does of itself (Riposte, Arc of Lightning: TraitDef `reactions`) is not swung
  // at: whoever it reaches just flinches. Thorns has barbs of its own (BARBS).
  const traitHit = Object.hasOwn(TRAITS, ev.what) && !BARBS[ev.what];
  const passive = ((!mine || mine.what !== ev.what) && (!!effectOf(tacticOf(ev.what), "weather") || ev.what === "coral_armor")) || fielded || traitHit || (!own && RETORTS.has(ev.what)) || (hit && !!ev.splash) || own === "burst" || own === "at" || own === "dash";
  // Barbs out of armor (Barnacle Mail's Thorns) bite back at whoever struck its wearer: they burst out of the
  // wearer into the striker, and the wearer does not swing.
  const barbed = hit && !mine && ev.actor && ev.actor !== ev.target ? BARBS[ev.what] : undefined;
  // A blow turned aside (Deflect) is told as a hit by whoever turned it: a glint bounces off them onto the one it
  // lands on, and they do not swing.
  const glanced = hit && !mine && ev.actor && ev.actor !== ev.target ? RICOCHETS[ev.what] : undefined;
  // A knock into a wall (`shove`, whoever pushed) and a hero's Shove gone wide are not swung; an enemy's Shove gone
  // wide is (its id is the hero action's: an enemy only misses with "shove" when it is its own Shove).
  const knocked = ev.what === "shove" && (hit || actor?.side !== "enemy");
  const kind = barbed ? "barbs" : glanced ? "ricochet" : passive ? "ground" : own === "blow" ? "melee" : !ev.actor || ev.actor === ev.target || ev.what.startsWith("throw:") || knocked || ev.what === "fall" ? "none" : mine?.move && ev.what === mine.what ? (mine.move.def.gesture === "blow" ? "melee" : "move") : (mine?.look.kind ?? "melee");
  // The log's line for it: the roll that decided it (if it has a card), then what it did.
  const logged = () => {
    if (card) logAdd({ k: "roll", who: name(card.id), side: sideOf(card.id), roll: card, ...(card.target ? { target: name(card.target) } : {}) });
    if (ev.t === "hit") logAdd({ k: "hit", ...(ev.actor ? { actor: name(ev.actor) } : {}), side: sideOf(ev.actor), target: name(ev.target), what: ev.what === "fall" ? "the fall" : what, amount: ev.amount, ...(ev.dice ? { dice: ev.dice } : {}), ...(ev.crit ? { crit: true } : {}), ...(ev.blocked ? { blocked: ev.blocked } : {}), ...(ev.cut ? { cut: ev.cut } : {}), ...(ev.weak ? { weak: ev.weak } : {}) });
    else logAdd({ k: "miss", actor: name(ev.actor), side: sideOf(ev.actor), target: name(ev.target), what, ...(ev.saved ? { saved: true } : {}) });
  };
  const color = mine?.look.color ?? "#dfe9ff";
  const to = target ? point(target.pos, 0.8) : null;
  const from = actor ? point(actor.pos, 0.9) : null;
  const chained = mine?.last ?? from;
  if (mine && to) mine.last = to;
  // Anything that flies to them from further off than a hand reaches: the view takes in both ends till it lands.
  const shot = ev.actor && kind !== "melee" && kind !== "none" && kind !== "ground" && kind !== "barbs" ? shotFrom(ev.actor, target?.pos, ev.target) : null;
  // A blow of its own that leaves something lasting (a wall of vines) leads into it (SignatureMove `handsOver`).
  const left = own === "blow" && actor && ev.actor && ownMove(what, actor, ev.what)?.handsOver ? leadsInto(i, ev.actor) : undefined;
  const weather = left ? events[raisedBy(events, i, ev.actor!)] : undefined;
  const lays = left && weather?.t === "weather" ? { hexes: weather.hexes, handOver: (hide: () => void) => left.offer(hide) } : undefined;
  later(() => {
    b.framed = shot?.();
    const fxs = spells.current;
    // Whatever comes of the blow (the health it costs, the line in the log, the roll's card, and everything
    // after it) waits till it lands or goes wide: the clock stops until it does.
    const release = play.hold();
    const mark = () => {
      marked();
      logged();
      if (card) {
        sounds.zone("roll");
        setRoll(card);
      }
      // The wave's way here has been waited for by this: what it does next (a shove) does not wait for it again.
      release(kind === "wave" && mine?.wave && to ? p.reachedAt(mine.wave, to) : undefined);
    };
    // A class or weapon ability's blow is drawn in its own colour (a torch's swing in fire, a sea slash in sea).
    if (kind === "melee") {
      // And what the blow leaves besides its slash (FLOURISH): a shield on the striker hit or miss; sparks, or a
      // challenge taken up, on a hit.
      const flourish = mine ? FLOURISH[mine.what] : undefined;
      const landedBlow = () => {
        mark();
        // A move played over the blow (gesture "blow") begins as it lands; the blow was its strike.
        if (mine?.move && ev.what === mine.what) {
          mine.move.run.strikes.strikeAll();
          mine.move.run.start();
        }
        if (!fxs || !flourish) return;
        if (flourish === "shield" && actor) fxs.ward(point(actor.pos, 0.3), mine!.look.color);
        else if (through && flourish === "sparks" && to) fxs.sparks(to);
        else if (through && flourish === "brand" && target) fxs.brand(point(target.pos));
        else if (through && flourish === "coins" && to && actor) fxs.coins(to, () => view?.unitHead(ev.actor!)?.add(new THREE.Vector3(0, -0.6, 0)) ?? null);
        else if (through && flourish === "cross" && to) fxs.cross(to, mine!.look.color);
        else if (through && flourish === "thud" && to) fxs.slam(to, mine!.look.color);
        else if (through && flourish === "goad") {
          const head = view?.unitHead(ev.target);
          if (head) fxs.exclaim(head, mine!.look.color);
        }
      };
      if (!view) return mark();
      return view.blow(ev.actor!, ev.target, what, { crit: hit && ev.crit, landed: hit, onImpact: landedBlow, color: mine && ABILITIES[mine.what] ? mine.look.color : undefined, how, ...(lays ? { lays } : {}) });
    }
    if (kind === "move" && mine?.move) {
      // The move strikes each target on its own say (all together, for an area): the flinch, the number over their
      // head, the log's line and the sound come as it does. The clock is held (release) till then.
      mine.move.run.strikes.when(ev.target, () => {
        view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
        mark();
      });
      return;
    }
    if (fxs && from && to && barbed) {
      fxs.barbs(from, to, barbed, () => {
        view?.landed(ev.target, what, hit, false, ev.actor, how);
        mark();
      });
      return;
    }
    if (fxs && from && to && glanced) {
      fxs.ricochet(from, to, glanced, () => {
        view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
        mark();
      });
      return;
    }
    if (fxs && from && to && target && kind === "drench") {
      // A bolt of seawater, bursting on them and spraying whoever stands beside them.
      const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
      const beside = draft.units.filter((u) => u.side === target.side && u.id !== target.id && u.hp > 0 && hexDistance(u.pos, target.pos) === 1).map((u) => point(u.pos, 0.6));
      cast(ev.actor!, what, to.x, to.z, () =>
        fxs.launch("bolt", from, end, color, () => {
          view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
          mark();
          if (hit) fxs.drench(end, color, through ? beside : []);
        }),
      );
      return;
    }
    if (fxs && from && to && target && kind === "harpoon") {
      // Fired from the gun on a line: on a hit, Harpoon Shot's line goes taut and hauls them in, Barbed Line's barb
      // is reeled home; a miss stands in the ground beyond them.
      const haul = mine?.what === "harpoon_shot";
      const end = hit ? to : point(target.pos, 0.05).add(to.clone().sub(from).setY(0).normalize().multiplyScalar(1.1));
      const muzzle = () => view?.unitHead(ev.actor!)?.add(new THREE.Vector3(0, -0.6, 0)) ?? null;
      const caught = () => view?.unitFeet(ev.target)?.add(new THREE.Vector3(0, 0.6, 0)) ?? null;
      cast(ev.actor!, what, to.x, to.z, () =>
        fxs.harpoon(
          from,
          end,
          muzzle,
          !hit ? "stuck" : haul && through ? "haul" : "reel",
          () => {
            view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
            mark();
          },
          caught,
        ),
      );
      return;
    }
    if (fxs && from && to && target && kind === "hook") {
      // Thrown on a line from the hand, and yanked back home along it.
      const end = hit ? to : point(target.pos, 0.05).add(to.clone().sub(from).setY(0).normalize().multiplyScalar(0.6));
      const hand = () => view?.unitHead(ev.actor!)?.add(new THREE.Vector3(0, -0.7, 0)) ?? null;
      cast(
        ev.actor!,
        what,
        to.x,
        to.z,
        () =>
          fxs.hook(from, end, hand, () => {
            view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
            mark();
          }),
        true,
      );
      return;
    }
    if (fxs && from && to && target && kind === "pike") {
      // Hurled; on a hit, a rope stays strung from the thrower's hand to them as they are hauled in. A miss
      // flies past them and sticks in the ground beyond.
      const past = to.clone().sub(from).setY(0).normalize().multiplyScalar(1.1);
      const end = hit ? to : point(target.pos, 0.05).add(past);
      // The thrower's end at their hand; the caught end low on whoever it struck, from their feet, so it goes
      // down with them if they are knocked flat (their head's height does not, while they fall).
      const chest = (id: string) => () => view?.unitHead(id)?.add(new THREE.Vector3(0, -0.7, 0)) ?? null;
      const low = (id: string) => () => view?.unitFeet(id)?.add(new THREE.Vector3(0, 0.45, 0)) ?? null;
      cast(
        ev.actor!,
        what,
        to.x,
        to.z,
        () =>
          fxs.pike(
            from,
            end,
            () => {
              view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
              mark();
            },
            through ? { hand: chest(ev.actor!), caught: low(ev.target) } : undefined,
            !hit,
          ),
        true,
      );
      return;
    }
    if (fxs && from && to && (kind === "arrow" || kind === "bolt")) {
      // A miss flies wide of the mark.
      const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
      cast(ev.actor!, what, to.x, to.z, () =>
        fxs.launch(kind, from, end, color, () => {
          view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
          mark();
        }),
      );
      return;
    }
    if (fxs && from && to && (kind === "thunder" || kind === "blade" || kind === "sound")) {
      const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
      const land = () => {
        view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
        mark();
      };
      cast(ev.actor!, what, to.x, to.z, () =>
        kind === "thunder" ? fxs.thunder(from, end, color, land) : kind === "blade" ? fxs.blade(from, end, color, land) : fxs.sound(from, end, color, SOUND_KIND[mine?.what ?? ""] ?? "plain", land),
      );
      return;
    }
    if (fxs && from && to && target && (kind === "drain" || kind === "hex" || kind === "drown" || kind === "flask" || kind === "sink")) {
      // A curse flies (a bolt, or a flask of bilge breaking on them), or black water falls on them; what it
      // leaves (life drained, a sigil, a drowning spiral) follows if it took.
      const ground = point(target.pos, 0.05);
      const end = hit ? to : to.clone().add(new THREE.Vector3(0.7, 0.5, 0.5));
      const land = () => {
        view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
        mark();
      };
      const after = () => {
        land();
        if (kind === "drain" && hit) fxs.siphon(end, from, color);
        else if (!through) return;
        else if (kind === "hex") fxs.sigil(point(target.pos), color);
        else if (kind === "drown") fxs.drown(point(target.pos), color);
      };
      cast(ev.actor!, what, to.x, to.z, () => {
        if (kind === "sink") fxs.sink(hit ? end : end.clone().setY(end.y - 0.3), color, land);
        else if (kind === "flask") fxs.launch("flask", from, hit ? ground : ground.clone().add(new THREE.Vector3(0.7, 0, 0.5)), color, land);
        else fxs.launch("bolt", from, end, color, after);
      });
      return;
    }
    if (fxs && chained && to && target && (kind === "spark" || kind === "arc")) {
      const bolt = () => {
        const ground = point(target.pos, 0.05);
        const wide = new THREE.Vector3(0.6, 0, 0.5);
        if (kind === "arc") {
          // Lightning from whoever cast it to the first struck, and from each to the next (past them on a miss): none of it from the sky.
          fxs.spark([chained, hit ? to : to.clone().add(wide)], color);
          if (hit) fxs.ring(ground, 1.2, color, 0.3);
        } else {
          // Lightning comes down out of the sky onto each one struck (wide of it on a miss), and arcs on from the last.
          fxs.strike(hit ? ground : ground.add(wide), color);
          if (chained !== from) fxs.spark([chained, to], color);
        }
        if (mine) mine.hopAt = p.now();
        view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
        mark();
      };
      // Only the first is cast. The lightning leaps on from it by itself, each leap CHAIN_HOP_MS after the one
      // before (any chain-shaped spark: Chain Lightning, or whatever else leaps from foe to foe).
      if (chained === from || mine?.hopAt === undefined) cast(ev.actor!, what, to.x, to.z, bolt);
      else p.beside(bolt, Math.max(0, mine.hopAt + CHAIN_HOP_MS - p.now()));
      return;
    }
    whenReached(kind === "wave" && to ? mine?.wave : undefined, to ?? new THREE.Vector3(), () => {
      // A field that lashes (FIELD_WHIPS: Lashing Tendrils): a whip of it cracks from its bearer to whoever it catches.
      const whip = fielded ? FIELD_WHIPS[effectOf(enemyAbilityNamed(what, actor?.kind, ev.what), "field")?.field as FieldKind] : undefined;
      if (whip && fxs && from && to) fxs.whip(point(actor!.pos, 0.35), point(target!.pos, 0.55), whip.color, whip.strand);
      if (kind === "ground") view?.landed(ev.target, what, hit, false, null, how);
      else if (kind !== "none") view?.landed(ev.target, what, hit, hit && ev.crit, ev.actor, how);
      // Nothing swung or flew (a bomb thrown, a shove): its blow has no sound, but what its roll came to does.
      else if (how) sounds.rolled(how, to ? { x: to.x, z: to.z } : undefined);
      mark();
    });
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
        if (healed) spells.current?.motes(point(healed.pos, 0.3), use?.look.kind === "bless" || use?.look.kind === "way" || use?.look.kind === "starfire" || use?.look.kind === "splash" ? use.look.color : "#7dff9a", !!use?.look.notes);
        view?.glint(ev.target, "#7dff9a");
        view?.floatOver(ev.target, `+${ev.amount}`, "#7dff9a");
      };
      const mv = use?.move && use.id === ev.actor && use.what === ev.what ? use.move : undefined;
      if (mv) {
        // Healed as the move reaches them (all together, for an area).
        const release = play.hold();
        mv.run.strikes.when(ev.target, () => {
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
    const { draft, find, say, later, point, play, sounds } = p;
    const { spells } = p.ctx;
    const { view, cast } = p.beat;
    const box = draft.pois.find((poi) => poi.id === ev.poi);
    const shown = box ? { ...box } : null;
    // A blow by hand, a shot or a spark is shown reaching it; a blast, a bomb or the fire under it is already playing.
    const mine = p.use && p.use.id === ev.actor ? p.use : null;
    const look = !ev.actor || ev.what === "fire" || ev.what.startsWith("throw:") ? null : (mine?.look.kind ?? "melee");
    const what = blowName(ev.what);
    const actor = ev.actor ? find(ev.actor) : undefined;
    const from = actor ? point(actor.pos, 0.9) : null;
    later(() => {
      const fxs = spells.current;
      const at = shown ? view?.poiSpot(shown) : null;
      // The crate's damage, and what follows, wait for the blow to reach it.
      const release = play.hold();
      const impact = () => {
        release();
        sounds.zone("crate_hit", at ? { x: at.x, z: at.z } : undefined);
        view?.shakePoi(ev.poi, ev.amount >= 6 ? 1.4 : 1);
        view?.floatAt(ev.poi, `-${ev.amount}`, ev.what === "fire" ? "#ffa94d" : "#ff6b6b");
        if (at) fxs?.splinters(at, 5);
      };
      if (!at || !from || !look) return impact();
      if (look === "melee") return view ? view.strikeAt(ev.actor!, at, what, impact) : impact();
      if (fxs && (look === "arrow" || look === "bolt")) return cast(ev.actor!, what, at.x, at.z, () => fxs.launch(look, from, at, mine?.look.color ?? "#dfe9ff", impact));
      if (fxs && look === "spark") return cast(ev.actor!, what, at.x, at.z, () => { fxs.strike(at, mine?.look.color ?? "#dfe9ff"); impact(); });
      if (fxs && look === "arc") return cast(ev.actor!, what, at.x, at.z, () => { fxs.spark([from, at], mine?.look.color ?? "#dfe9ff"); impact(); });
      if (fxs && look === "thunder") return cast(ev.actor!, what, at.x, at.z, () => fxs.thunder(from, at, mine?.look.color ?? "#facc15", impact));
      if (fxs && look === "blade") return cast(ev.actor!, what, at.x, at.z, () => fxs.blade(from, at, mine?.look.color ?? "#dff4ff", impact));
      if (fxs && look === "sound") return cast(ev.actor!, what, at.x, at.z, () => fxs.sound(from, at, mine?.look.color ?? "#ffd23f", SOUND_KIND[mine?.what ?? ""] ?? "plain", impact));
      impact();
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
