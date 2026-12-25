// The fight and its turns: who is in it, whose go it is, what is on them, and how it ends.

import { hexDistance } from "@heylets/core";
import { SPURS, CONDITION_INFO, unlooted, type Unit } from "@heylets/world";
import { HERO_JOIN_WORDS, JOIN_WORDS, bandName, heroJoinUnit, joinCauseUnit } from "../joinCause";
import { BELL_PAN_MS } from "../playHelpers";
import { stacksOf } from "../viewShared";
import type { Handlers } from "./playing";

export const turns = {
  seen(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    later(() => view?.floatOver(ev.id, "Seen!", CONDITION_INFO.unseen.color));
    say(`${name(ev.id)} gives themselves away.`);
  },
  condition(ev, p) {
    const { name, say, later, sounds } = p;
    const { renderer } = p.ctx;
    const { view } = p.beat;
    if (ev.spent) return;
    // (One use of it spent only counts its badge down, with nothing to say.)
    // A shield is no condition to be named: it goes up on the HP bars (and the ward's own effect plays), and the log says how big.
    if (ev.kind === "bolstered") {
      later(() => sounds.effect(ev.kind, view?.whereIs(ev.target)));
      say(`${name(ev.target)} has a shield of ${ev.amount ?? 0}.`, undefined, ev.mods);
    } else {
      const count = stacksOf({ kind: ev.kind, rounds: ev.rounds, amount: ev.amount });
      const stacks = count > 1 ? ` ×${count}` : "";
      const spurred = !!SPURS[ev.kind];
      const target = ev.target;
      later(() => {
        // Spurred on (a Frenzy from a Howl): a glow of its colour round their whole body, pulsing.
        if (spurred) renderer.current?.bodyGlow(target, CONDITION_INFO[ev.kind].color);
        sounds.effect(ev.kind, view?.whereIs(ev.target));
        view?.floatOver(ev.target, `${CONDITION_INFO[ev.kind].name}${stacks}`, CONDITION_INFO[ev.kind].color);
      });
      say(`${name(ev.target)} is ${CONDITION_INFO[ev.kind].name}${stacks}.`);
    }
  },
  stood(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    // Up off the ground before it does anything else.
    later(() => view?.floatOver(ev.id, "Gets up", CONDITION_INFO.prone.color));
    say(`${name(ev.id)} gets up.`);
  },
  reeled(ev, p) {
    const { find, name, say, later } = p;
    const { view } = p.beat;
    // Shaken by a heavy blow: the turn starts short.
    later(() => view?.floatOver(ev.id, `Reeling −${ev.ap} AP`, CONDITION_INFO.reeling.color));
    say(`${name(ev.id)} is Reeling and has ${ev.ap} less AP this turn.`, find(ev.id)?.side === "hero" ? "bad" : "good");
  },
  vigor(ev, p) {
    const { find, name, say, later } = p;
    const { view } = p.beat;
    // Vigor (Go for it!, Imbue Vigor): the turn starts with more to spend. It stays on until its turns run out.
    later(() => view?.floatOver(ev.id, `+${ev.ap} AP`, CONDITION_INFO.vigor.color));
    say(`${name(ev.id)} has Vigor and ${ev.ap} more AP this turn.`, find(ev.id)?.side === "hero" ? "good" : "bad");
  },
  laughed(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    // Tomfoolery: every hero who saw it fall laughs, each a stack of Fumbling on it.
    later(() => {
      for (const id of ev.by) view?.floatOver(id, "Ha!", CONDITION_INFO.fumbling.color);
    });
    say(`${ev.by.map(name).join(", ")} ${ev.by.length === 1 ? "laughs" : "laugh"} at ${name(ev.at)}.`);
  },
  skip(ev, p) {
    const { name, say } = p;
    say(`${name(ev.id)} is ${CONDITION_INFO[ev.kind].name} and loses the turn.`);
  },
  choked(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    later(() => view?.floatOver(ev.id, "No breath", CONDITION_INFO.drowning.color));
    say(`${name(ev.id)} chokes on seawater and loses its Action.`);
  },
  reaction(ev, p) {
    const { name, say, later, sounds } = p;
    const { view } = p.beat;
    p.reacting = ev.id;
    later(() => sounds.zone("reaction", view?.whereIs(ev.id)));
    say(`${name(ev.id)} strikes at ${name(ev.target)} as they leave reach.`);
  },
  alert(ev, p) {
    const { next, name, say, later } = p;
    const { view } = p.beat;
    // A band is in the fight: why it came in the log (zone/joinCause.ts), and a word over each of its heads.
    const words = JOIN_WORDS[ev.why.kind];
    const band = bandName(ev.units.map(name));
    // (None of it named: the blow that opened the fight felled them all.)
    if (words.line && ev.units.length > 0) say(words.line(band, ev.units.length > 1, name(joinCauseUnit(ev.why)), next.options.biome === "caves"), "bad");
    later(() => {
      for (const id of ev.units) view?.floatOver(id, words.float, "#ffb070");
    });
  },
  fight_start(ev, p) {
    const { find, later, sounds } = p;
    const { logAdd, announce } = p.ctx;
    const { view } = p.beat;
    // The view goes to the middle of it, and the screen says a fight is on while the dice come up.
    const fighters = ev.units.map(find).filter((u): u is Unit => !!u);
    const mid = fighters.length > 0 ? { q: fighters.reduce((n, u) => n + u.pos.q, 0) / fighters.length, r: fighters.reduce((n, u) => n + u.pos.r, 0) / fighters.length } : null;
    const centre = mid ? fighters.reduce((best, u) => (Math.hypot(u.pos.q - mid.q, u.pos.r - mid.r) < Math.hypot(best.pos.q - mid.q, best.pos.r - mid.r) ? u : best)).pos : null;
    later(() => {
      sounds.zone("initiative");
      announce("fight", "Combat", "Roll for initiative");
      logAdd({ k: "head", text: "Combat begins" });
      if (centre) view?.lookAt(centre, true);
    });
  },
  fight_join(ev, p) {
    const { find, name, say, later } = p;
    const { view } = p.beat;
    // Why they came in, as a band's coming is told (zone/joinCause.ts).
    const words = HERO_JOIN_WORDS[ev.why.kind];
    const other = heroJoinUnit(ev.why);
    if (words.line) say(words.line(name(ev.id), name(other), find(other ?? "")?.side === find(ev.id)?.side));
    later(() => view?.floatOver(ev.id, words.float, "#9fe8ff"));
  },
  round(ev, p) {
    const { later } = p;
    const { logAdd } = p.ctx;
    later(() => logAdd({ k: "head", text: `Round ${ev.n}` }));
  },
  turn(ev, p) {
    const { next, inFight, later, yours, sounds } = p;
    const { logAdd, announce, setSpot, setWatching } = p.ctx;
    const { view } = p.beat;
    if (ev.ids.some(yours)) {
      const mine = next.units.find((u) => ev.ids.includes(u.id) && yours(u.id));
      later(() => {
        sounds.zone("turn.yours");
        announce("yours", "Your turn", mine && (mine.id !== next.you || (next.party?.length ?? 0) > 0) ? mine.name : undefined);
        logAdd({ k: "turn", name: mine?.name ?? "You", side: "hero" });
        setSpot(null);
        setWatching(false);
        if (mine) view?.watch(mine.id);
      });
    } else if (inFight && ev.ids[0]) {
      // Another player's turn: the view goes with their hero as it goes with an enemy.
      const theirs = ev.ids[0];
      later(() => view?.watch(theirs));
    }
  },
  fled(ev, p) {
    const { name, say, later, yours, sounds } = p;
    const { announce } = p.ctx;
    const { view } = p.beat;
    later(() => {
      sounds.flee(true, view?.whereIs(ev.id));
      view?.floatOver(ev.id, "Got away", "#ffd98a");
      if (yours(ev.id)) announce("round", "You got away");
    });
    say(`${name(ev.id)} gets away from the fight.`);
  },
  fight_end(ev, p) {
    const { say, later, sounds } = p;
    const { movers, looks, announce } = p.ctx;
    const { view } = p.beat;
    later(() => {
      // Whatever a move left lasting (a ring that stayed while a condition did) and every condition's look is over with it.
      movers.current?.endLasting();
      looks.current?.clear();
      // Nobody's turn is followed now (following your own hero, if it is on, takes over).
      view?.watch(null);
      // Getting away was heard as it happened: no stinger for a fight nobody won.
      if (ev.outcome !== "fled") sounds.stinger(ev.outcome);
      announce(ev.outcome === "victory" ? "victory" : ev.outcome === "defeat" ? "defeat" : "round", ev.outcome === "victory" ? "Victory" : ev.outcome === "defeat" ? "Defeated" : "Got away", ev.outcome === "victory" ? "Search the fallen" : ev.outcome === "defeat" ? "You wake where you started" : undefined);
    });
    say(ev.outcome === "victory" ? "The fight is won." : ev.outcome === "defeat" ? "The fight is lost. You wake where you started." : "Nobody is left in the fight: it is over. The enemy go back to their posts and bind their wounds; those that fell stay fallen.");
  },
  joined(ev, p) {
    const { name, say } = p;
    say(`${name(ev.id)} arrives.`);
  },
  summoned(ev, p) {
    const { find, name, say } = p;
    // One flung from afar (KinCall `onto`: a Kraken's Squid Toss) is thrown, not called.
    const caller = find(ev.by);
    say(`${name(ev.by)} ${caller && hexDistance(caller.pos, ev.at) > 1 ? "throws" : "calls"} a ${name(ev.id)}.`);
  },
  dismissed(ev, p) {
    const { name, say } = p;
    say(`The ${name(ev.id)} is gone.`);
  },
  bell_goer(ev, p) {
    const { name, say } = p;
    say(`${name(ev.id)} makes for the alarm bell! Stop it before it rings.`, "bad");
  },
  bell(ev, p) {
    const { draft, name, say, later } = p;
    const { ringOut } = p.ctx;
    const { view } = p.beat;
    const bell = draft.pois.find((poi) => poi.id === ev.poi);
    const bellAt = bell?.pos;
    later(() => {
      // The camera swings over to it; then it swings hard, and waves of sound pulse out from it.
      if (bellAt) view?.lookAt(bellAt, true);
      p.beside(() => ringOut(ev.poi), bellAt ? BELL_PAN_MS : 0);
    });
    say(`${name(ev.id)} rings the alarm bell!`, "bad");
  },
  roused(ev, p) {
    const { say, later } = p;
    const { spells } = p.ctx;
    const { view } = p.beat;
    // The bell has rung: the rest of the place has heard it and is on its way. Each one hops, startled, with a "!".
    later(() => {
      for (const id of ev.units) {
        view?.hop(id, Math.random() * 0.2);
        const head = view?.unitHead(id);
        if (head) spells.current?.exclaim(head, "#ff4d4d");
      }
    });
    say(`The alarm is up. The whole place is roused: ${ev.units.length} more ${ev.units.length === 1 ? "is" : "are"} coming.`, "bad");
  },
  cleared(_, p) {
    const { next, say, later } = p;
    const { announce, setClearedAsk } = p.ctx;
    later(() => {
      announce("cleared", "Cleared", "Nothing else stirs here");
      // The Harbor's own cave: offer the way out (or a while longer to open what is left). A place on the atlas, a sea
      // cave among them, only says it is cleared (bounty, below).
      if (next.options.biome === "caves" && !next.options.tier) setClearedAsk(true);
    });
    say("Nothing else stirs here.");
  },
  bounty(ev, p) {
    const { next, say, later } = p;
    const { announce } = p.ctx;
    const { view } = p.beat;
    // A place on the atlas, cleared: its bounty has just been shared out (the spoils before this). The banner says so
    // and goes by itself, with nothing to press; the rest of what there is to know is in the log.
    later(() => announce("cleared", `${next.options.name ?? "It"} is cleared`, "Its spoils are yours to take"));
    const left = unlooted(next, next.you);
    say(
      [
        `${next.options.name ?? "This place"} is cleared, and the routes beyond it are open on the atlas. Its spoils are heaped up for the taking.`,
        left > 0 ? `${left === 1 ? "One thing here is" : `${left} things here are`} still to be searched, ringed in gold.` : "",
        next.options.biome === "caves" ? "The way out is back at the cave mouth." : "",
      ].filter(Boolean).join(" "),
      "good",
    );
    const heap = next.loot?.find((s) => s.id === ev.spot);
    if (heap) later(() => view?.lookAt(heap.pos, true));
  },
} satisfies Partial<Handlers>;
