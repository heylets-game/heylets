// A zone: a map the party walks freely and fights on, turn by turn, on the
// tiles themselves. The rules are packages/world/src/zone; this is the
// picture of them and the hands on them.
//
// Out of a fight a click walks you there; a click on an enemy runs you up
// to it, and that is what starts a fight. In one, on your turn, the bar's
// slots are what you can do: pick one and the map shows how far it reaches
// and what it would cover; click a target and it is done. Movement is a
// click on any lit hex, in as many pieces as you like. Something from the
// pack is thrown where you click, or (a potion) drunk if you click yourself.
// In a delve a click on a chest opens it, a click on a crate breaks at it
// with your own blow, and a click on glowing mushrooms picks them (each walks
// you up to it first).
//
// The server answers each action with the whole state and a list of what
// happened. The state is believed at once by the bar (so you can keep
// acting), but the picture catches up one event at a time: a walk is
// walked, a blow lands, the bar over a head drops when it does.
//
// The answer takes a round trip, and a click that shows nothing until then
// feels slow. So what can be known at the click is shown at the click
// (zone/ahead.ts): a walk sets off along the way the server will find, an
// action's cost comes off the bar and the hero turns to what it was aimed
// at, a turn ended is ended. When the answer comes the picture is put right
// against it: a walk the server cut short or refused is cut back, and what
// was already shown is not played twice. Nothing with dice in it is guessed.

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { holdTap } from "./holdTap";
import { hexDistance, posKey, type HexPos } from "@heylets/core";
import { ABILITIES, COMMON_ACTIONS, CONDITION_INFO, conditionText, CRATE_HP, ENEMIES, enemyTraits, stationsOn, mastSteps, boardingHexes, ENEMY_ABILITIES, effectOf, SUMMON_CALLS, summonSpots, weatherRule, clusterHexes, retortDamage, unitTier, modsOf, strikeAim, unitStrike, FLEE_RANGE, FREE_WALK, pathIn, HARBOR_CAVE, HARBOR_SHIP, siteInside, zoneCleared, SURFACE_INFO, groundBonusText, WEATHER_INFO, THROWABLES, itemsHeld, abilityArea, damageRoll, healShown, abilityBreakdown, summonBreakdown, extraSources, joinable, chartOf, courseFor, courseMarks, CHART, checkAbility, goldPrice, FIGHTS_ONLY, onlyInFights, checkCommon, checkThrow, commonCost, commonCostFor, isBlink, AP_MAX, AP_TURN, SUMMON_AP_TURN, ITEM_AP, moveLeft, crateBlow, crateHp, defenceOf, shieldOf, formOf, rangeText, previewAttack, WEAK_SHARE, sameHex, lineThrough, HEX_DIRS, tacticFor, tacticOf, tileAt, FORCE_DC, BELL_AP, covers, nearOf, span, big, unopened, unlooted, lootIn, lootGroup, sharedLoot, checkLoot, shoveStep, heldAgainst, edgeDc, strikes, pitAt, propOf, unitsAt, SPOILS_ID, type LootSpot, zoneBlast, zoneReach, watchedHexes, shownOf, type Shown, type CommonAction, type Roll, type Throwable, type Budget, type Unit, type ZoneEvent, type ShantyKind, type ZoneState, type ZoneView as ZoneViewState, type Lean, carriesLantern, FIELD_KINDS, GUARDED_CUT_PCT } from "@heylets/world";
import "./zone/zone.css";
import "./zone/fight.css";
import { api, type Me } from "./api";
import { actAs, actingHero } from "./party";
import { CrewRoster, type RosterMember } from "./CrewRoster";
import { InventoryScreen } from "./InventoryScreen";
import { Logbook } from "./Logbook";
import { Trading } from "./TradePanel";
import { useAudioScene } from "./audio/useAudioScene";
import { sounds } from "./audio/gameSounds";
import { OptionsMenu } from "./OptionsMenu";
import { LEAVE } from "./ui/menuIcons";
import * as THREE from "three";
import { SpellFx } from "./render/SpellFx";
import { COIL, DREAD, FETTER, FIELD_LOOKS, fieldReach } from "./render/signatureMoves";
import { TacticsLayer, type Overlay } from "./render/TacticsLayer";
import { useVoyage, type VoyageHooks } from "./zone/Voyage";
import { spriteDataUrl } from "./render/sprites";
import { cameraStill } from "./render/cameraFollow";
import { WorldRenderer, hexToWorld, tileTop, type RenderState } from "./render/WorldRenderer";
import { HudBar, type HudSlot } from "./ui/Hud";
import { PixelIcon } from "./PixelIcon";
import { PHONE_QUERY, useMedia } from "./useMedia";
import { EmoteWheel } from "./EmoteWheel";
import { useZone, type ZoneSend } from "./useZone";
import { Icon, toOwned } from "./items";
import { BreakdownList, SummonList } from "./ui/AltMore";
import { label } from "./labels";
import { fxFor } from "./zone/abilityFx";
import { SEA_STATES } from "./render/seaState";
import { COMMON_ICON, ITEM_ICON, abilityIcon } from "./zone/actionIcons";
import { BAR_SLOTS, assignSlot, barChoices, loadBar, moveSlot, saveBar } from "./zone/hotbar";
import type { HandOver } from "./render/fx/handOver";
import { believe, believeShown, foreseeWalk, giveUp, settle, type Ahead, type Settled } from "./zone/ahead";
import { playback, type Playback } from "./zone/playback";
import { ParticleFx } from "./render/fx/particles";
import { MovePlayer } from "./render/fx/movePlayer";
import { ConditionLooks } from "./render/fx/lookFx";
import { moveFor } from "./render/moves";
import { moveInputFor } from "./zone/moveInput";
import { setFxDev, type FxDevHandle } from "./zone/fxDev";
import { Strikes } from "./render/fx/strikes";
import { NO_FLAGS, setZoneDev, useZoneDev } from "./zone/zoneDev";
import { SandboxEnemy, SandboxTier, sandboxFoe, sandboxSlots } from "./zone/SandboxEnemy";
import { CombatLog, RollToast, type LogEntry } from "./zone/CombatLog";
import { TimedTurnBar, type SongCall } from "./zone/TurnBar";
import { TurnBanner, type TurnBannerShow } from "./zone/TurnBanner";
import { InitiativeStrip } from "./zone/InitiativeStrip";
import { ABOARD_BODY, ABOARD_RAIL, BACKLOG_MAX, HOLD_REACHED, TORCH_IN_HAND, paceBehind, type Queued } from "./zone/playHelpers";
import { playOut, type PlayCtx } from "./zone/playOut";
import { aimHintFor, aimOverlays, aimedArc, laidAim, makeAimer, moveTipFor, reachLabel, cooldownText, shoveOutcome, type Pick } from "./zone/aiming";
import { asState, badgesOf, condLabel, countOf, ownHero, shownConditions, turnsOf } from "./zone/viewShared";
import { LootPanel } from "./zone/LootPanel";
import type { BackdropKind } from "./render/backdrop";
import { confirmAbandon } from "./abandonMap";
import { AbandonVote } from "./zone/AbandonVote";
import { joinOk } from "./joinWarning";
import { altName, useHeldKey } from "./heldKey";


/** How long a turn of yours lasts with the dev switch "heroes take no turns" on, once all before it has been shown. */
const IDLE_TURN_MS = 1000;
/** A magnifying glass, for the card saying what is under the pointer. */
/** A scroll, rolled at both ends, with lines written on it: the combat log's button in the camera's rail on a phone. */
const SCROLL = [".#########.", "#.........#", ".#########.", "..#.....#..", "..#.###.#..", "..#.....#..", "..#.###.#..", "..#.....#..", ".#########.", "#.........#", ".#########."];
const MAGNIFIER = ["..####.....", ".#....#....", "#..##..#...", "#.#....#...", "#......#...", "#......#...", ".#....#....", "..####.#...", ".......##..", "........##.", ".........##"];




/** What joining each shanty gives: the one who joins, then everyone in it until the Bard's next turn. */
const JOIN_LIFT: Record<ShantyKind, [string, string]> = {
  lively_shanty: ["You: advantage on your next attack", "Everyone in it: +1 to hit"],
  dour_shanty: [`You: Guarded (${GUARDED_CUT_PCT}% less damage)`, "Everyone in it: +1 Defence"],
  windgod_shanty: ["You: Disengage (no blows drawn moving away)", "Everyone in it: +1 movement for each AP"],
  revitalizing_shanty: ["You: healed at once", "Everyone in it: +1 to the shanty's regeneration"],
};

/** What joining a shanty does, in a few lines, for the Join button's tooltip. */
function joinTip(bard: string, kind: ShantyKind, summoned = false): string {
  const who = bard.split(" ")[0];
  const lift = JOIN_LIFT[kind];
  // A creature called into the fight gets its own lift, and nothing for the rest.
  if (summoned) return [`Join ${who}'s ${CONDITION_INFO[kind].name}`, `${COMMON_ACTIONS.join.cost} AP · once per shanty`, lift[0].replace(/^You/, "It"), "Called into the fight: the shanty reaches no further, and nobody else gets more of it"].join("\n");
  return [`Join ${who}'s ${CONDITION_INFO[kind].name}`, `${COMMON_ACTIONS.join.cost} AP · once per shanty`, lift[0], `${lift[1]}, until ${who}'s next turn`, "The shanty reaches 1 hex further"].join("\n");
}

/** How long a leave asked for mid-fight waits for the Flee before it is given up. */
const LEAVING_WAIT_MS = 6000;

/** How long something shown ahead of the server waits for its answer before it is taken back as lost. */
const AHEAD_WAIT_MS = 6000;




type CrewPlaces = Awaited<ReturnType<typeof api.crewPlaces>>["members"];

export function ZoneView({ code, me, refresh, onLeave }: { code: string; me: Me; refresh(): Promise<unknown>; onLeave(): void }) {
  const mount = useRef<HTMLDivElement>(null);
  const renderer = useRef<WorldRenderer | null>(null);
  const layer = useRef<TacticsLayer | null>(null);
  const spells = useRef<SpellFx | null>(null);
  /** The particle system, the player of each ability's own move (render/moves), and the condition looks (render/conditions): all drawn beside the spells. */
  const particles = useRef<ParticleFx | null>(null);
  const movers = useRef<MovePlayer | null>(null);
  const looks = useRef<ConditionLooks | null>(null);
  /** The map as the effects need it: the middle of a hex's top, `lift` above it. */
  const mapNow = useRef<ZoneViewState["map"] | null>(null);
  /** Your own hero's id, as the map last said: your lines of chat are marked as yours in the log. */
  const youNow = useRef("");
  const point = (pos: HexPos, lift = 0) => {
    const { x, z } = hexToWorld(pos);
    return new THREE.Vector3(x, tileTop(mapNow.current ? tileAt(mapNow.current, pos) : undefined) + lift, z + (lift > 0 ? 0.25 : 0));
  };
  const [picture, setPicture] = useState<Shown | null>(null);
  /** The picture on screen, for effects that last as long as something shown in it (vines round the Slowed). */
  const shownNow = useRef<Shown | null>(null);
  /** Where each one Fettered has its chain drawn to (by unit, "q,r"), to draw it again when the spot moves. */
  const chainedAt = useRef(new Map<string, string>());
  shownNow.current = picture;
  /** The fight's log (zone/CombatLog.tsx): everything said and every roll, oldest first, for as long as the map is open. */
  const [log, setLog] = useState<LogEntry[]>([]);
  // Shut on a phone, where an open log would cover the fight. There it is not drawn at all while shut: a button in the
  // camera's rail opens it (`rail`), as it does the emote wheel.
  const [logOpen, setLogOpen] = useState(() => !window.matchMedia(PHONE_QUERY).matches);
  const phone = useMedia(PHONE_QUERY);
  /** The camera column's places for the view's own buttons (WorldRenderer `rail`, and `pinned`: out when it is folded), once the renderer is made. */
  const [rail, setRail] = useState<{ rail: HTMLElement; pinned: HTMLElement } | null>(null);
  /** On a phone the panel on what is under the finger (the magnifier's) is put away until its button asks for it. */
  const [looking, setLooking] = useState(false);
  // The same function every time, so the log is drawn again only when it has something new to show.
  const toggleLog = useCallback(() => setLogOpen((o) => !o), []);
  const logSeq = useRef(0);
  /** Add to the log. `id` is given here; the last few hundred lines are kept. */
  const logAdd = (entry: LogEntry extends infer E ? (E extends { id: number } ? Omit<E, "id"> : never) : never) =>
    setLog((l) => [...l, { ...entry, id: ++logSeq.current } as LogEntry].slice(-400));
  /** What is being searched: a fallen enemy, an open chest or the spoils (a LootSpot's id), with its window open. */
  const [looting, setLooting] = useState<string | null>(null);
  /** The same, for what hears the map's news between renders. */
  const lootingNow = useRef(looting);
  lootingNow.current = looting;
  /** Something clicked to be searched from further off than arm's length: the hero is walking up to it, and looks once there. */
  const lootNext = useRef<string | null>(null);
  /** The landing (the longboat) clicked from further off than beside it: the hero is walking up to it, and leaves once there. Its hex. */
  const gateNext = useRef<HexPos | null>(null);
  const [roll, setRoll] = useState<Roll | null>(null);
  /** What is being announced across the screen (zone/TurnBanner.tsx): a fight breaking out, whose turn it is, how it ended. */
  const [bannerShow, setBannerShow] = useState<TurnBannerShow | null>(null);
  const bannerSeq = useRef(0);
  const announce = (kind: TurnBannerShow["kind"], title: string, sub?: string) => setBannerShow({ id: ++bannerSeq.current, kind, title, ...(sub ? { sub } : {}) });
  /** The last enemy in a cave has fallen: ask whether to climb out now. */
  const [clearedAsk, setClearedAsk] = useState(false);
  /** A place on the crew's atlas has been cleared and its bounty paid: ask whether to go back to the atlas. */
  const [chartAsk, setChartAsk] = useState(false);
  const [pick, setPick] = useState<Pick | null>(null);
  const [hover, setHover] = useState<HexPos | null>(null);
  const voyageNow = useRef<VoyageHooks | null>(null);
  // The hex under the pointer as soon as the renderer says, before the state catches up: for spotSeen.
  const hoverNow = useRef<HexPos | null>(null);
  /** The last hex the pointer was over: the dev toolbox's Animations tab plays at it (the pointer has left the map to press a button there). */
  const lastHover = useRef<HexPos | null>(null);
  /** The dev toolbox's turn of a pushed target: each press of a forced-movement move turns the way they are sent by half a hex direction. */
  const devTurn = useRef(0);
  /**
   * Exactly where on the ground the pointer is (fractions of a hex, see RendererCallbacks.onHoverSpot), for an ability
   * whose shape turns with it (clusterHexes). Only taken when the hexes it would cover change, so it does not draw the
   * view again on every move of the mouse.
   */
  const [pointerSpot, setPointerSpot] = useState<Lean | null>(null);
  const spotSeen = useRef<(at: Lean | null) => void>(() => {});
  /** What the spot taken last covers, for spotSeen: kept while nothing it depends on changes. */
  const lastCover = useRef<{ key: string; z: unknown; cover: string } | null>(null);
  /** Where in the hex `at` the pointer is, for a shape that turns with it. */
  const leanIn = (at: HexPos | undefined): Lean | undefined => (at && pointerSpot ? { q: pointerSpot.q - at.q, r: pointerSpot.r - at.r } : undefined);
  // Alt (Option) held: the card for whoever is under the pointer says what each effect on them does, in full.
  const closer = useHeldKey("Alt");
  // Whoever of the party was selected before coming onto the map is played first (party.ts).
  const [playAs, setPlayAs] = useState<string | null>(actingHero);
  /** More of your own selected to walk with the one being played, out of a fight: shift-click on the roster, or P for everyone. */
  const [group, setGroup] = useState<string[]>([]);
  /** The bar's eighteen slots, by key (zone/hotbar.ts), and the slot whose contents are being chosen. */
  const [bar, setBar] = useState<string[]>([]);
  const [barMenu, setBarMenu] = useState<number | null>(null);
  /** The crew and where each of them is, asked for every few seconds; and who the trade table is open with. */
  const [crew, setCrew] = useState<CrewPlaces>([]);
  const [tradeWith, setTradeWith] = useState<string | null>(null);
  /** The sea bag, open over the map. */
  const [bag, setBag] = useState(false);
  /** The logbook, opened from the HUD or the bag: read-only for class abilities on a map (`onIsland`) unless the dev toolbox opens them (slotsOnMap), but stat points can be spent. */
  const [book, setBook] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  /** Whoever the picture is showing act right now (an enemy mid-turn, while the server already waits on you). */
  const [spot, setSpot] = useState<string | null>(null);
  /** The enemy's turn is still being shown, though the server may already be waiting on you: not yours to play yet. */
  const [watching, setWatching] = useState(false);
  /** The label that rides beside the pointer: moved by hand, so the whole view is not drawn again for every pixel. */
  const cursor = useRef<HTMLDivElement>(null);
  /** Where the pointer last went down, on the screen: a menu opened by the click it began is put there. */
  const pointerAt = useRef({ x: 0, y: 0 });
  /** More than one there to aim at on the hex clicked: which of them is meant, asked in a little menu at the pointer. */
  /** The which-one menu: `over` when x, y is the point above the figures' heads it hangs from, else the pointer it opens beside. */
  const [whichOne, setWhichOne] = useState<{ pos: HexPos; ids: string[]; x: number; y: number; over?: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    const ask = () => api.crewPlaces().then((r) => live && setCrew(r.members), () => undefined);
    ask();
    const t = setInterval(ask, 6000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 3500);
    return () => clearTimeout(t);
  }, [note]);
  /** Go to where a crewmate is: their map (beside them), or the Harbor if they are not out on one. */
  const teleportTo = (id: string) => {
    api.teleport(id).then(async (went) => {
      const to = went.zone;
      if (!to) return onLeave();
      if (!(await joinOk(went))) return;
      try {
        sessionStorage.setItem("gq.zone.near", id);
      } catch {
        // Storage is off: they arrive at the map's start.
      }
      location.hash = `zone/${to}`;
    }, (e: Error) => setNote(e.message));
  };
  const names = useRef(new Map<string, string>());
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** The update being played out (zone/playback.ts): its clock stops while a blow is on its way. */
  const playing = useRef<Playback | null>(null);
  /** Moves waiting to give way to what they leave on the ground (zone/playOut.tsx). */
  const handOvers = useRef(new Set<HandOver>());
  const settled = useRef<Shown | null>(null);
  /** An update is being played out, its last step (the picture it ends on) still to come. */
  const replaying = useRef(false);
  /** Updates that came while another was being played out, in the order they came: each is played out in turn (playNext). */
  const backlog = useRef<Queued[]>([]);
  /** Units with a move still to be shown from the update being played out: nothing is shown ahead for them until it has been. */
  const owed = useRef(new Set<string>());
  /**
   * The walks and leaps of the update being played out that the renderer has not been given yet, in order. If the
   * playback is cut short (another update arrives), they are given to it then: a unit whose picture is moved to
   * where it ended with no walk to get there is seen to jump across the map.
   */
  const unwalked = useRef(new Set<() => void>());
  /**
   * What has been done and shown but not yet answered (zone/ahead.ts), in the order sent: kept in a ref for
   * the connection's handlers, which must read the newest, and in state for everything drawn from it.
   */
  const aheadNow = useRef<Ahead[]>([]);
  const [ahead, setAheadShown] = useState<Ahead[]>([]);
  const setAhead = (next: Ahead[]) => {
    aheadNow.current = next;
    setAheadShown(next);
  };
  /** Walks shown ahead that did not happen as shown: each hero is sent back to where they really got to. */
  const takeBack = (told: { walk: { unit: string; back: HexPos | null } | null; recall: { unit: string; to: HexPos }[] }) => {
    for (const r of told.recall) renderer.current?.stopWalkAt(r.unit, r.to);
    if (told.walk?.back) renderer.current?.stopWalkAt(told.walk.unit, told.walk.back);
  };
  /**
   * The hero whose last walk out of a fight may still be called off part of the way, by clicking somewhere else while it
   * plays (walkTo): nothing has come of it but the walk, as far as has been heard. The server has the last word.
   */
  const strolling = useRef(new Set<string>());
  /**
   * A walk shown setting off from part of the way along the one before (walkTo) was answered: if the server did not
   * call the one before off there after all, the hero walks the rest of it first, and the server's walk goes on from its end.
   */
  const uncut = (entry: Ahead | null, events: readonly ZoneEvent[], ok: boolean) => {
    if (entry?.kind !== "walk" || !entry.cut || entry.off) return;
    if (ok && events.some((ev) => ev.t === "moved" && ev.id === entry.unit && ev.cut)) return;
    renderer.current?.stopWalkAt(entry.unit, entry.from);
    renderer.current?.walkUnit(entry.unit, entry.cut);
  };
  const dev = useZoneDev();

  // ---------- the connection, and playing out what happened ----------

  /** What playing out an update reaches for (zone/playOut.ts). */
  const play: PlayCtx = {
    renderer, layer, spells, movers, looks, voyageNow, shownNow, names, timers, playing, handOvers, settled, replaying, backlog, owed, unwalked, lootingNow,
    point, logAdd, announce, ringOut: (poiId) => ringOut(poiId), refresh,
    setPicture, setSpot, setWatching, setRoll, setNote, setClearedAsk, setChartAsk, setLooting,
  };
  const zone = useZone(code, { onRefused: (n) => {
    // Refused: whatever was shown for it is taken back, and the bar has its Action again.
    const told = settle(aheadNow.current, n, false, []);
    takeBack(told);
    uncut(told.entry, [], false);
    setAhead(told.ahead);
  }, onVoteEnded: (why) => setNote(why), onAbandoned: (place) => {
    // The crew has let this map go: home to the Harbor, with no map to sail back out to.
    letGo.current = true;
    goHome.current();
    setNote(`${place} is let go: the crew starts it afresh next time.`);
  }, onSaid: (id, who, text) => {
    // Over the speaker's head for a few seconds, and in the log for good.
    renderer.current?.say(id, text);
    logAdd({ k: "chat", who, text, ...(id === youNow.current ? { mine: true } : {}) });
  }, onUpdate: (next, events, prev, ack) => {
    for (const u of next.units) names.current.set(u.id, u.name);
    mapNow.current = next.map;
    youNow.current = next.you;
    // The answer to something of your own that was shown ahead of it: what of that stood, and what is taken back.
    // Settled as it comes, even if it is played out later: the state believed (believe) is the newest the server
    // has sent with what is still unanswered on top, and an answered thing left on top would be counted twice.
    const told = ack !== undefined ? settle(aheadNow.current, ack, true, events) : null;
    if (told) {
      takeBack(told);
      uncut(told.entry, events, true);
      setAhead(told.ahead);
      // Something came of a walk (a band took notice, the ground acted): it is not to be called off part of the way.
      const entry = told.entry;
      if (entry?.kind === "walk" && !events.every((ev) => ev.t === "moved" && ev.id === entry.unit)) strolling.current.delete(entry.unit);
    }
    // An update with nothing to show (a pack sent again, someone away or back) does not wait its turn: it is where
    // the picture ends up once the one being shown has played out (its last step takes settled.current).
    if (events.length === 0 && !told && replaying.current && backlog.current.length === 0) {
      settled.current = shownOf(next);
      return;
    }
    // In a fight, one that comes while another is being shown waits for it to finish (playNext), and the one being
    // shown goes a little faster for each waiting: turns are seen one after another. Out of one, nothing waits its
    // turn (a group walking together is a walk each, and all set off at once): each cuts short the one before, as
    // does each when too many are behind, or in a hidden tab that draws nothing; only the last is played out in full.
    const fighting = !!next.encounter || (!!prev && !!asState(prev).encounter);
    backlog.current.push({ next, events, prev, told });
    if (!replaying.current || !fighting || document.hidden || backlog.current.length > BACKLOG_MAX) {
      while (backlog.current.length > 0) playOut(backlog.current.shift()!, play);
    } else playing.current?.rate(paceBehind(backlog.current.length));
  } });


  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      playing.current?.stop();
      backlog.current = [];
    },
    [],
  );

  // The connection dropped with answers still owed: they will not come. What was shown for them is taken
  // back, and the state the new connection is sent says where everything really is.
  useEffect(() => {
    if (zone.status === "open" || aheadNow.current.length === 0) return;
    takeBack({ walk: null, recall: giveUp(aheadNow.current) });
    setAhead([]);
  }, [zone.status]);
  // And an answer that never comes at all is not waited on for ever.
  useEffect(() => {
    if (ahead.length === 0) return;
    const oldest = ahead[0].n;
    const t = setTimeout(() => {
      if (aheadNow.current[0]?.n !== oldest) return;
      takeBack({ walk: null, recall: giveUp(aheadNow.current) });
      setAhead([]);
    }, AHEAD_WAIT_MS);
    return () => clearTimeout(t);
  }, [ahead]);

  // The state as it is believed to be: the server's last, with what has been done since and not yet answered.
  const state = useMemo(() => (zone.state ? believe(zone.state, ahead) : null), [zone.state, ahead]);
  // Everything drawn reads this (docs/shown-state.md): the picture, which lags the state while events play out, with
  // what has been shown ahead laid over it. The state itself is read only for what a player may do. (Until there is
  // a picture, before the first update has been taken in, what is drawn is the state's own.)
  const shown = useMemo(() => (picture ? believeShown(picture, ahead) : state ? shownOf(state) : null), [picture, state, ahead]);
  /** The fight as drawn: there from when its start is seen until its end is. */
  const shownFight = shown?.encounter ?? null;
  /** The fight's round now, for what lasts so many rounds (an arm round her mast: Unit `grip`). */
  const roundNow = useRef(-1);
  roundNow.current = shownFight?.round ?? -1;
  /** Her deck at sea, for where her masts are drawn (a grip's coils go round the drawn mast, not its hex). */
  const shipNow = useRef(state?.options.voyage);
  shipNow.current = state?.options.voyage;
  /** Whoever the view has been told holds something (WorldRenderer.setHolding), so each is told when it lets go. */
  const holdersNow = useRef(new Set<string>());
  /** The map as it is, for where something great hauls itself aboard (voyage.ts boardingHexes). */
  const deckNow = useRef(state?.map);
  deckNow.current = state?.map;
  // The fight as it stands, for what may be done in it (drawn: shownFight).
  const enc = state?.encounter ?? null;
  // Which of your own you are playing: your hero, one of your party, or a stand-in or creature whose turn it is.
  // In the combat sandbox (dev toolbox), every hero in the fight is yours to play too.
  const sandboxed = (u: Unit) => !!state?.sandbox && !!state.encounter?.order.includes(u.id);
  const mine = useMemo(() => state?.units.filter((u) => u.side === "hero" && (ownHero(state, u.id) || ownHero(state, u.controller) || sandboxed(u))) ?? [], [state]);
  // The Maps tab (dev toolbox) can change these: it is told who they are and what they have.
  const mineKey = mine.map((u) => `${u.id}:${u.kind}:${u.level}:${u.outfit?.main_hand?.ref}:${u.abilities.join(",")}`).join("|");
  useEffect(() => {
    setZoneDev({ heroes: mine.filter((u) => !u.summon && !!state && (ownHero(state, u.id) || ownHero(state, u.controller))).map((u) => ({ id: u.id, name: u.name, classId: u.kind, level: u.level, weapon: u.outfit?.main_hand?.ref, abilities: u.abilities })) });
  }, [mineKey]);
  const flags = { aiOff: !!state?.aiOff, undying: !!state?.undying, calmSea: !!state?.calmSea, timerOff: !!state?.timerOff, heroesIdle: !!state?.heroesIdle, sandbox: !!state?.sandbox };
  useEffect(() => setZoneDev({ flags }), [flags.aiOff, flags.undying, flags.calmSea, flags.timerOff, flags.heroesIdle, flags.sandbox]);
  // In the sandbox, anyone in the fight may act whenever the dev likes.
  const ready = (u: Unit) => !!enc && !u.down && (sandboxed(u) || (enc.acting.includes(u.id) && !enc.done.includes(u.id)));
  const act = mine.find((u) => u.id === playAs && (!enc || !enc.order.includes(u.id) || ready(u))) ?? mine.find(ready) ?? mine.find((u) => u.id === state?.you) ?? mine[0];
  // An ability as the hero being played has it: its range, reach, cost and the rest grown by their stats and level (abilityscale.ts).
  const tacticNow = (ability: string) => (act ? tacticFor(act, ability) : tacticOf(ability));
  // The hero of yours being played (party.ts): `act` itself, or whose stand-in or creature it is. Their sheet, bag and
  // share of the loot are what the screen shows, and what they carry comes out of their own pack.
  const selfId = !state ? "" : act && ownHero(state, act.id) ? act.id : act && act.controller && ownHero(state, act.controller) ? act.controller : state.you;
  const self = state?.units.find((u) => u.id === selfId);
  useEffect(() => {
    if (state) actAs(selfId !== state.you ? selfId : null);
  }, [selfId, state?.you]);
  // What the hero carries comes out of their pack: when the count on the map changes, the pack is read again.
  const carried = JSON.stringify(self?.items ?? null);
  useEffect(() => {
    if (carried !== "null") void refresh();
  }, [carried]);
  const fighting = !!act && !!enc?.order.includes(act.id);
  /** Whether the one being played is in the fight as drawn. */
  const shownFighting = !!act && !!shownFight?.order.includes(act.id);
  // Each condition's look (render/conditions) on whoever carries it in the picture on screen, for as long as the fight lasts.
  useEffect(() => {
    looks.current?.sync(!shownFighting || !picture ? [] : picture.units.map((u) => ({ id: u.id, alive: u.hp > 0 && !u.down, shield: u.conditions.find((c) => c.kind === "bolstered")?.amount ?? 0, conditions: shownConditions(u).map((c) => ({ kind: c.kind, stacks: countOf(c) ?? 1, rounds: turnsOf(c) })) })));
  }, [picture, shownFighting]);
  // The rest of the group who walk with the one being played: only out of a fight, and only those up and out of one.
  const followers = !act || fighting ? [] : mine.filter((u) => u.id !== act.id && group.includes(u.id) && !u.down && !enc?.order.includes(u.id));
  /** A roster click: plain plays that one alone, shift adds them to the group, alt (Option on a Mac) takes them out of it. */
  const pickHero = (id: string, how: "only" | "add" | "drop" = "only") => {
    if (how === "only") {
      setPlayAs(id);
      return setGroup([]);
    }
    if (how === "add") return setGroup((g) => (g.includes(id) ? g : [...g, id]));
    // Taking the one being played out of the group: the next of it leads instead.
    if (id === act?.id) {
      const next = followers[0];
      if (!next) return;
      setPlayAs(next.id);
      return setGroup((g) => g.filter((x) => x !== id && x !== next.id));
    }
    setGroup((g) => g.filter((x) => x !== id));
  };
  /** P: everyone of yours selected, to walk together. */
  const selectAll = useRef(() => {});
  selectAll.current = () => setGroup(mine.filter((u) => u.id !== act?.id).map((u) => u.id));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)))) return;
      if (e.key === "p" || e.key === "P") selectAll.current();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  // While an enemy's turn is still being shown the turn is not yet yours to play, though the server already
  // waits on you: what they did is seen through, and the health it cost is on the bars, before you answer it.
  const myTurn = !!act && fighting && ready(act) && !watching;
  /** A unit as the picture shows it now: its health moves as each blow and heal lands, not ahead of them. */
  const seen = (u: Unit) => shown?.units.find((x) => x.id === u.id) ?? u;
  const budget = act && enc ? enc.budgets[act.id] : undefined;
  // The enemy the combat sandbox has the dev playing, if any (zone/SandboxEnemy.tsx): it is who walks, and whose way is shown.
  const foe = sandboxFoe(state ? asState(state) : null, dev);
  const mover = foe ?? act;
  // The sandbox's enemy's tier, open to change (its tier plaque on the bar).
  const [tierOf, setTierOf] = useState<string | null>(null);
  const moverBudget = foe ? enc?.budgets[foe.id] : budget;
  // Whether the one who walks may walk now: the enemy being played always may.
  const moverTurn = foe ? true : myTurn;
  // The turn bar keeps what it last showed on your turn while what came after it is watched through: the fresh AP of
  // your next turn go up when that turn is seen to start, not the moment the server has dealt them.
  const heldBudget = useRef<{ id: string; budget: Budget } | null>(null);
  if (myTurn && act && budget) heldBudget.current = { id: act.id, budget };
  // (So too while a fight that has ended is still being shown: there is no budget left to read.)
  const shownBudget = (watching || !budget) && act && heldBudget.current?.id === act.id ? heldBudget.current.budget : budget;

  // The bar is the one this class was last left with, made to fit the abilities in hand.
  const barFor = act ? `${act.kind}|${act.abilities.join(",")}` : "";
  useEffect(() => {
    if (act) setBar(loadBar(act.kind, act.abilities));
    setBarMenu(null);
  }, [barFor]);
  const arrange = (next: string[]) => {
    setBar(next);
    if (act) saveBar(act.kind, next);
  };

  // The combat sandbox (dev toolbox) is no fight to score: the map's own sound plays on.
  // A fight takes the sound of where it is: at sea, under the rocks (no sky to hear), or out on the land.
  const underground = state?.options.biome === "caves" || !!(state?.scene && siteInside(state.scene.site));
  const inFight = mine.some((u) => shownFight?.order.includes(u.id)) && !state?.sandbox;
  useAudioScene(state?.options.voyage ? (inFight ? "sea_battle" : "voyage") : underground ? (inFight ? "cave_battle" : "caverns") : inFight ? "battle" : "island");

  // ---------- the renderer ----------

  /** A click on a hex, on the figure `unit` if one was clicked; `chosen` when the figure was picked from the which-one menu. */
  const click = useRef<(pos: HexPos, unit?: string, chosen?: boolean) => void>(() => {});
  useEffect(() => {
    const view = new WorldRenderer(
      mount.current!,
      {
        onHexClick: (pos, _place, unit) => click.current(pos, unit),
        onHover: (p) => {
          hoverNow.current = p;
          if (p) lastHover.current = p;
          setHover(p);
        },
        onHoverSpot: (at) => spotSeen.current(at),
        // A right-click on the map lets go of the pick; a right-drag only turns the view and keeps it.
        // Laying hexes one at a time, it takes back the last one laid instead, and lets go once none are left.
        onRightClick: () => setPick((p) => (p?.kind === "ability" && p.placed?.length ? { ...p, placed: p.placed.slice(0, -1), leans: p.leans?.slice(0, -1), targets: p.targets?.slice(0, -1) } : null)),
      },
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
  // The setting for a camera that never moves of itself (Settings, Interface).
  const cameraHeld = useSyncExternalStore(cameraStill.subscribe, cameraStill.get);
  useEffect(() => renderer.current?.setStill(cameraHeld), [cameraHeld]);
  // The dev toolbox's sea: pushed all the way to one kind of weather's, or left to the sky.
  useEffect(() => renderer.current?.pushSea(dev.sea ? SEA_STATES[dev.sea] : null), [dev.sea]);

  // The dev toolbox's way in: while this zone is on screen it can send dev actions and arm a tool.
  const send = zone.send;
  // A ship at sea: its drift field, its stations and its strip (zone/Voyage.tsx). Nothing, on any other map.
  // How the voyage strip leaves the map: the map's own way home (`leave`, below), once it is known.
  const goHome = useRef<() => void>(() => {});
  const voyage = useVoyage(renderer, state, self, send, code, () => goHome.current());
  // (The update handler is made once: it reaches the voyage's latest through this.)
  voyageNow.current = voyage;
  useEffect(() => {
    setZoneDev({ open: { code, send: (op) => send({ type: "dev", dev: op }) } });
    return () => setZoneDev({ open: null, tool: null, heroes: [], flags: NO_FLAGS, picked: null });
  }, [code, send]);

  /** An alarm bell rung where it stands: it swings, waves of sound pulse out of it, and its toll is heard. */
  const ringOut = (poiId: string) => {
    const view = renderer.current;
    if (!view) return;
    view.ringBell(poiId);
    const top = view.poiPoint(poiId, new THREE.Vector3(0, 0.95, 0));
    if (top) spells.current?.alarm(top);
    // Heard across the whole map, not from where it stands: it is an alarm, and it is often far from your hero.
    sounds.zone("bell");
  };

  // In a dev build, the state and a way to act on it, for the console.
  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__gqZone = { state: zone.state, believed: state, ahead, send, layer: layer.current, view: renderer.current, fx: spells.current, click: (pos: HexPos) => click.current(pos) };
  }, [zone.state, state, ahead, send]);

  // The dev toolbox's Animations tab (zone/fxDev.ts): every ability's move and every condition's look, played on request
  // from your hero at the last hex hovered. Purely visual: nothing goes to the server and no rule is touched.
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
          ability: { id, name, color: fxFor(id, false).color },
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

  const picking = !!pick || !!dev.tool;
  const reach = useMemo(() => {
    if (!state || !mover || mover.down || picking || (fighting && !moverTurn)) return new Map();
    return zoneReach(asState(state), mover, moverBudget ? moveLeft(moverBudget) : FREE_WALK, undefined, courseFor(asState(state), mover, moverBudget));
  }, [state, mover, picking, fighting, moverTurn, moverBudget]);
  // The course charted for this turn's walk (Chart a Course), and the hexes only it brings within reach: shown apart, in the mark's red.
  const course = state && act && budget ? courseFor(asState(state), act, budget) : undefined;
  const courseOnly = useMemo(() => {
    if (!state || !act || !budget || !course || reach.size === 0) return [];
    const plain = zoneReach(asState(state), act, moveLeft(budget));
    return [...reach.values()].filter((r) => r.stop && !plain.has(posKey(r.pos))).map((r) => r.pos);
    // `reach` is remade whenever the state, the hero or the budget changes, and `course` is new each render: reach alone keys it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reach]);

  useEffect(() => {
    const view = renderer.current;
    if (!view || !state || !shown) return;
    const inFight = (id: string) => !!shownFight?.order.includes(id);
    const turn = (id: string) => !!shownFight && shownFight.acting.includes(id) && !shownFight.done.includes(id);
    const scene: RenderState = {
      code: `zone:${code}`,
      ...(state.options.biome === "caves" ? { kind: "caverns" as const } : {}),
      you: act?.id ?? state.you,
      // Chests and crates as the picture has them: thrown open, or knocked about and broken, as each is shown.
      // The spoils of a place cleared stand as an open hoard where they were heaped.
      map: { ...state.map, pois: [...shown.pois, ...shown.loot.filter((s) => s.kind === "spoils").map((s) => ({ id: s.id, kind: "cache" as const, pos: s.pos, hidden: false, cleared: true, usedBy: [], enemies: [], loot: "hoard" as const }))] },
      // What lies round the land: the sea, or a void it floats over.
      backdrop: (state.scene?.backdrop as BackdropKind | undefined) ?? "sea",
      // A lit torch is held in the off hand, where a shield would be.
      // One in a form (Water Elemental Form) is drawn as the form, and what is left of its HP shows as a shield.
      // (It has no outfit then: the figure builder dresses anyone who has one as a person, never as a creature.)
      heroes: shown.units.filter((u) => u.side === "hero").map((u) => ({ id: u.id, classId: formOf(u)?.kind ?? u.kind, pos: u.pos, name: u.name, outfit: formOf(u) ? undefined : u.torch ? { ...u.outfit, off_hand: TORCH_IN_HAND } : u.outfit, torch: !!u.torch || u.conditions.some((c) => c.kind === "beacon") || carriesLantern(u), effects: badgesOf(u), level: u.level, hp: u.hp, maxHp: u.maxHp, shield: shieldOf(u) + (formOf(u)?.amount ?? 0), down: u.down, ...(u.summon ? { fleeting: true } : {}), prone: u.conditions.some((c) => c.kind === "prone"), unseen: u.conditions.some((c) => c.kind === "unseen"), active: turn(u.id) })),
      // What the dark hides is not drawn: out of a fight the server does not even send it.
      // The fallen lie where they fell, to be searched (the picture's own, while it still has them, are drawn over these).
      // One lost to a pit is not drawn at all.
      units: [
        ...shown.loot.filter((s) => s.kind === "body" && s.unit && !shown.units.some((u) => u.id === s.id)).map((s) => ({ id: s.id, kind: s.unit!, pos: s.pos, name: s.name, down: true })),
        ...shown.units.filter((u) => u.side === "enemy" && !u.lost && !shown.dark.includes(u.id)).map((u) => ({ id: u.id, kind: u.kind, pos: u.pos, name: u.name, hp: inFight(u.id) || u.hp < u.maxHp ? u.hp / u.maxHp : undefined, down: u.down, prone: u.conditions.some((c) => c.kind === "prone"), active: u.id === spot, hostile: inFight(u.id), effects: badgesOf(u) })),
      ],
      // Lit tiles are a turn's movement; walking freely, nothing is lit.
      freeRoam: !fighting || !shownFighting,
      // At sea: the open sea round her, and the camera starting as low as it goes, looking out over her deck.
      ...(state.options.voyage ? { openSea: true, lowView: true } : {}),
      // Underground, light comes only from torches (held, or lying where they were thrown) and fire.
      lights: state.options.biome === "caves" ? Object.keys(shown.lights).map((k) => { const [q, r] = k.split(",").map(Number); return { q, r }; }) : undefined,
      reach,
    };
    view.setState(scene);
    layer.current?.setMap(state.map);
    layer.current?.setSurfaces(shown.surfaces);
    layer.current?.setWeather(shown.weather);
    layer.current?.setCharts(shown.units.flatMap((u) => { const mark = u.down ? undefined : chartOf(u); return mark ? [mark] : []; }));
  }, [state, shown, reach, act?.id, fighting, shownFighting, code, spot]);
  // The combat view (render/cutaway.ts): the renderer is told whether your hero is in a fight, once that is known.
  // It turns the view on and off round the fight, and has the button and the key (V) for switching it by hand.
  const known = !!state;
  useEffect(() => {
    if (known) renderer.current?.setCombat(shownFighting, code);
  }, [known, shownFighting, code]);
  // Hold to confirm (Options, on a touch screen): in a fight, a tap on the map only shows the hex until it is held.
  const holdOn = useSyncExternalStore(holdTap.subscribe, holdTap.get);
  useEffect(() => {
    renderer.current?.setHoldToTap(fighting && holdOn);
  }, [fighting, holdOn]);

  // What lasts as long as something on the map does, drawn whenever it is shown and nothing draws it yet (so too after
  // a reload, for a latecomer, or once it comes back into view): the dread round one with a Terror Aura (an `aura`
  // ability, for as long as it stands), a field round one that raised it (a Slowing Field's ring, a Blizzard Aura's
  // storm, a Lashing Tendrils' writhing strands: FIELD_LOOKS), and the chain holding one Fettered to their spot.
  useEffect(() => {
    const keep = () => {
      const fxs = spells.current;
      const shown = shownNow.current;
      if (!fxs || !shown) return;
      // Asked of the picture on screen when it is called, not this one: an effect started now asks it for as long as it
      // lasts, and has to see its bearer fall.
      const standing = (id: string) => shownNow.current?.units.find((u) => u.id === id && u.hp > 0 && !u.down);
      for (const u of shown.units) {
        if (u.down || u.hp <= 0) continue;
        const id = u.id;
        const follow = () => renderer.current?.unitFeet(id) ?? null;
        for (const ability of u.side === "enemy" ? u.abilities : []) {
          const aura = ENEMY_ABILITIES[ability]?.aura;
          const key = `dread:${id}:${ability}`;
          if (!aura || fxs.holds(key) || !follow()) continue;
          fxs.dread({ key, follow, holding: () => !!standing(id) }, DREAD.color, DREAD.deep, (aura.radius + 0.5) * Math.sqrt(3));
        }
        for (const kind of FIELD_KINDS) {
          const reach = u.conditions.find((c) => c.kind === kind)?.amount;
          const key = `field:${id}:${kind}`;
          if (reach === undefined || fxs.holds(key) || !follow()) continue;
          const bind = { key, follow, holding: () => !!standing(id)?.conditions.some((c) => c.kind === kind) };
          const color = CONDITION_INFO[kind].color;
          if (FIELD_LOOKS[kind] === "storm") fxs.storm(bind, color, fieldReach(reach));
          else if (FIELD_LOOKS[kind] === "tendrils") fxs.tendrils(bind, color, fieldReach(reach));
          else fxs.aura(bind, color, fieldReach(reach));
        }
        // One chain for each of them, ever: fettered again somewhere else, a new one is driven in there, and drawing it
        // takes the old one away (SpellFx.fetter, under the same key).
        const held = u.conditions.find((c) => c.kind === "fettered" && c.at);
        const spot = held?.at;
        const key = `fetter:${id}`;
        const where = spot ? `${spot.q},${spot.r}|${held?.by ?? ""}` : "";
        if (spot && (!fxs.holds(key) || chainedAt.current.get(id) !== where) && follow()) {
          chainedAt.current.set(id, where);
          const bind = { key, follow, holding: () => !!standing(id)?.conditions.some((c) => c.kind === "fettered") };
          // Held by an arm (a Kraken's Constrict): its coils round them, reaching from where it stands. Else a chain to a stake.
          const holder = held?.by;
          // Its coils show only once the arm has stretched right out to them (WorldRenderer.holdReached), not while it is still reaching.
          if (held?.look === "coil" && holder) fxs.coil({ ...bind, ready: () => (renderer.current?.holdReached(holder) ?? 1) >= HOLD_REACHED }, COIL);
          else fxs.fetter(bind, point(spot), FETTER.iron, FETTER.glow);
        }
      }
    };
    // Whoever holds someone in its coils (a Kraken's arm) stays reached out to them until they are free or it wears off.
    // (Who was told to hold is kept from one picture to the next, so one let go between them is told so: holdersNow.)
    const holders = holdersNow.current;
    const keepHolds = () => {
      const shown = shownNow.current;
      const view = renderer.current;
      if (!shown || !view) return;
      // Who holds what: a hero in its coils, or her mast it has wrapped itself round (Mast Grip, while it lasts); and
      // one hauled up onto her rail by its arms on her mast (EnemyDef `climbs`), what it is hauled to.
      type Point = { x: number; y: number; z: number };
      const now = new Map<string, { at: Point; from?: Point }>();
      for (const u of shown.units) {
        const c = !u.down && u.hp > 0 ? u.conditions.find((c) => c.kind === "fettered" && c.look === "coil" && c.by) : undefined;
        const feet = c?.by ? view.unitFeet(u.id) : null;
        if (c?.by && feet) now.set(c.by, { at: { x: feet.x, y: feet.y, z: feet.z } });
      }
      const round = roundNow.current;
      const grips = (u: (typeof shown.units)[number]) => !u.down && !!u.grip && round <= u.grip.until;
      /** Where each band's climber has its body, hauled up on her rail: its arms on her mast run from there. */
      const bodies = new Map<string, Point>();
      const deck = deckNow.current;
      for (const u of shown.units) {
        if (u.down || !u.group || !ENEMIES[u.kind]?.climbs || !deck || !shown.units.some((o) => o.group === u.group && grips(o))) continue;
        // To the rail where it comes aboard (the middle of the hexes it comes up on), at her deck's height.
        const landing = boardingHexes(deck, u.pos).map((p) => hexToWorld(p));
        if (landing.length === 0) continue;
        const mid = landing.reduce((m, p) => ({ x: m.x + p.x / landing.length, z: m.z + p.z / landing.length }), { x: 0, z: 0 });
        const me = hexToWorld(u.pos);
        const len = Math.hypot(me.x - mid.x, me.z - mid.z) || 1;
        const [dx, dz] = [(me.x - mid.x) / len, (me.z - mid.z) / len];
        const top = view.groundAt(mid.x, mid.z)?.top ?? 0;
        const rail = { x: mid.x + dx * ABOARD_RAIL, y: top, z: mid.z + dz * ABOARD_RAIL };
        now.set(u.id, { at: rail });
        bodies.set(u.group, { x: rail.x + dx * ABOARD_BODY.out, y: top + ABOARD_BODY.up, z: rail.z + dz * ABOARD_BODY.out });
      }
      const fxs = spells.current;
      for (const u of shown.units) {
        if (!grips(u) || !u.grip || now.has(u.id)) continue;
        // A mast is stepped between two rows (voyage.ts mastSteps): halfway between the hexes either side of it.
        const step = shipNow.current ? mastSteps(shipNow.current).find((m) => m.aft.q === u.grip!.at.q && m.aft.r === u.grip!.at.r) : undefined;
        const a = hexToWorld(u.grip.at);
        const b = step ? hexToWorld(step.fore) : a;
        const at = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const mast = { x: at.x, y: view.groundAt(a.x, a.z)?.top ?? 0, z: at.z };
        // The arm reaches for the middle of its coils, not the deck at the mast's foot: from the water where it stands, or
        // from its band's body hauled up on her rail.
        const body = u.group ? bodies.get(u.group) : undefined;
        now.set(u.id, { at: { ...mast, y: mast.y + 0.58 }, ...(body ? { from: body } : {}) });
        // Its coils round the mast, for as long as it holds on.
        const key = `grip:${u.id}`;
        const id = u.id;
        if (fxs && !fxs.holds(key)) {
          const gripping = () => {
            const me = shownNow.current?.units.find((x) => x.id === id && !x.down);
            return !!me?.grip && roundNow.current <= me.grip.until;
          };
          fxs.coil({ key, follow: () => new THREE.Vector3(mast.x, mast.y + 0.35, mast.z), holding: gripping, ready: () => (renderer.current?.holdReached(id) ?? 1) >= HOLD_REACHED }, COIL);
        }
      }
      for (const [by, { at, from }] of now) view.setHolding(by, at, from);
      for (const by of holders) if (!now.has(by)) view.setHolding(by, null);
      holders.clear();
      for (const by of now.keys()) holders.add(by);
    };
    const keepAll = () => {
      keep();
      keepHolds();
    };
    keepAll();
    const every = setInterval(keepAll, 700);
    return () => clearInterval(every);
  }, [picture]);

  // ---------- what a pick reaches, and what it would cover ----------

  const z = state ? asState(state) : null;
  // The enemy the combat sandbox has the dev playing, if any (zone/SandboxEnemy.tsx).
  // Your hero looks toward the pointer only while it is them being played.
  const elsewhere = !!foe || (!!act && !!state && act.id !== state.you);
  useEffect(() => renderer.current?.setGazeHeld(elsewhere), [elsewhere]);
  const aimer = makeAimer({ state, z, act, selfId });
  const { unitOn, crateOn, within, inArm, unitFor, carriable, aimsAt, bodyOn, lootOn } = aimer;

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

  // ---------- what a move would cost, at the pointer ----------

  // Further than this turn's movement reaches: how far it would be, so the way can be shown in red.
  // It is the same from every hex out there, so it is worked out when the pointer leaves the reach, not for each hex it then crosses.
  const hoverBeyond = !!hover && !reach.has(posKey(hover));
  const far = useMemo(() => {
    if (!z || !mover || !moverBudget || !moverTurn || picking || !hoverBeyond) return null;
    return zoneReach(z, mover, moveLeft(moverBudget) + 18, undefined, courseFor(z, mover, moverBudget));
  }, [z, mover, moverBudget, moverTurn, picking, hoverBeyond, reach]);
  /**
   * The card by the pointer (what a step there costs, what to pick) goes where the pointer is over the map itself, and
   * only there: a finger's hex stays shown after it lifts, and the card with it, by that hex, not wherever the next
   * press lands (a slot on the bar). A finger has no move before it, so its press places the card.
   */
  const placeCursor = (e: { clientX: number; clientY: number; target: EventTarget }) => {
    if (!cursor.current || !mount.current?.contains(e.target as Node) || (e.target as Element).tagName !== "CANVAS") return;
    cursor.current.style.transform = `translate(${e.clientX + 18}px, ${e.clientY + 14}px)`;
  };
  const moveTip = useMemo(() => moveTipFor({ state, enc, mover, moverBudget, moverTurn, picking, hover, reach, far }), [state, enc, mover, moverBudget, moverTurn, picking, hover, reach, far]);
  useEffect(() => layer.current?.setPath(moveTip && !moveTip.none ? moveTip.steps : []), [moveTip]);
  /** What to click next, for an ability aimed in two clicks (a blink). */
  const aimHint = aimHintFor(pick, tacticNow, state);

  // A marker over whoever's turn it is: gold for yours, pale for a crewmate's, red for the enemy's.
  useEffect(() => {
    const marks: { id: string; color: string }[] = [];
    if (shownFight && shown) {
      if (spot) marks.push({ id: spot, color: shown.units.find((u) => u.id === spot)?.side === "enemy" ? "#ff4d4d" : "#fff1c9" });
      else for (const id of shownFight.acting) if (!shownFight.done.includes(id)) marks.push({ id, color: mine.some((u) => u.id === id) ? "#ffd23f" : "#fff1c9" });
    }
    // Out of a fight, a group selected to walk together: a marker over each of them, gold over the one being played.
    if (!fighting && act && followers.length > 0) {
      marks.push({ id: act.id, color: "#ffd23f" });
      for (const u of followers) marks.push({ id: u.id, color: "#7dff9a" });
    }
    layer.current?.setTurnMarkers(marks);
  }, [shownFight, shown, spot, mine, fighting, act?.id, followers.map((u) => u.id).join()]);

  // A big red arrow over the enemy running for the alarm bell, while the bell is still there to ring.
  const bellGoer = shownFight?.bell?.goer && shown?.pois.some((p) => p.kind === "bell" && !p.cleared) && shown.units.some((u) => u.id === shownFight.bell!.goer && !u.down) ? shownFight.bell.goer : null;
  useEffect(() => layer.current?.setBellGoer(bellGoer), [bellGoer]);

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

  // ---------- acting ----------

  /** Whether the turn has this left to spend. Out of a fight everything is free. */
  const canPay = (cost: number) => !fighting || (myTurn && (budget?.ap ?? 0) >= cost);

  /**
   * Send a walk, and show at once as much of it as can be foreseen (zone/ahead.ts): the hero sets off at the
   * click, along the way the server will find. Nothing is shown ahead for a hero who still has a move to be
   * played out, or whose earlier walk was called off: where they really stand is not yet on screen.
   *
   * Out of a fight, a click while the hero is still walking (and nothing came of that walk) calls it off: they stop
   * on the hex they are stepping onto, and set off from there for the new one. The server says whether it stands.
   */
  const walkTo = (to: HexPos) => {
    if (!act || !state) return;
    // What the enemy did is still being shown: nothing is sent into the middle of it. (The server already waits on
    // you and would take it, and its answer would cut short everything not yet shown.)
    if (fighting && watching) return;
    const shown: Ahead[] = [];
    walkOne(act, to, shown);
    // The rest of the group, out of a fight: never where a band that has noticed nobody would see them (only the lead
    // may walk into sight). Each goes to the free hex nearest where the lead is going, or, if the lead's way goes into
    // sight, nearest the last hex of it before that: they follow right up to the edge. Their walks are sent `wary`, so
    // the server finds them a way round as well.
    const claimed: HexPos[] = [to];
    const s = asState(state);
    const leadWay = followers.length > 0 ? (pathIn(zoneReach(s, act, FREE_WALK, undefined, courseFor(s, act, null)), to) ?? []) : [];
    for (const f of followers) {
      const watched = watchedHexes(s, f);
      watched.delete(posKey(f.pos));
      let aim = to;
      let before = act.pos;
      for (const p of leadWay) {
        if (watched.has(posKey(p))) {
          aim = before;
          break;
        }
        before = p;
      }
      const theirs = zoneReach(s, f, FREE_WALK, watched, courseFor(s, f, null));
      const spot = [...theirs.values()]
        .filter((r) => r.stop && !claimed.some((c) => sameHex(c, r.pos)))
        .sort((a, b) => hexDistance(a.pos, aim) - hexDistance(b.pos, aim) || a.cost - b.cost)[0];
      if (!spot) continue;
      claimed.push(spot.pos);
      if (!sameHex(spot.pos, f.pos)) walkOne(f, spot.pos, shown, true);
    }
    if (shown.length > 0) setAhead([...aheadNow.current, ...shown]);
  };
  /** One hero's walk (walkTo), with what can be foreseen of it put in `shown`. `wary`: round where a band would see them (ZoneAction move). */
  const walkOne = (unit: Unit, to: HexPos, shown: Ahead[], wary = false) => {
    if (!state) return;
    const view = renderer.current;
    const unsure = owed.current.has(unit.id) || aheadNow.current.some((a) => a.kind === "walk" && a.off && a.unit === unit.id);
    const free = !state.encounter?.order.includes(unit.id) && strolling.current.has(unit.id);
    const left = !unsure && free && view ? view.walkLeft(unit.id) : [];
    const held = (pos: HexPos) => state.units.some((u) => u.id !== unit.id && !(u.down && u.side === "enemy") && covers(u, pos));
    const cut = left.length > 1 && !held(left[0]) ? left[0] : null;
    const from = cut ? { ...state, units: state.units.map((u) => (u.id === unit.id ? { ...u, pos: cut } : u)) } : state;
    const seen = unsure ? null : foreseeWalk(from, unit.id, to, wary);
    const n = zone.send({ type: "move", unit: unit.id, to, ...(cut ? { from: cut } : {}), ...(wary ? { wary } : {}) });
    strolling.current.add(unit.id);
    if (n === null) return;
    if (cut) view?.stopWalkAt(unit.id, cut);
    if (!seen) return;
    view?.walkUnit(unit.id, seen.path);
    shown.push({ n, kind: "walk", unit: unit.id, from: cut ?? unit.pos, path: seen.path, cost: seen.cost, at: performance.now(), ...(cut ? { cut: left.slice(1) } : {}) });
  };

  /**
   * Send something whose result is the server's to say, and show at once that it has been asked for: what it
   * costs comes off the bar, its slot is shown taken, the hero turns to what it is aimed at, and (`name`) its
   * name goes up over them. None of what comes of it is shown until the answer says. `sure` is false when the
   * client can already see it will be refused: then it is only sent, for the server to say why.
   */
  const declare = (action: ZoneSend, sure: boolean, shown: { cost: number; gain?: "disengage"; slot?: string; name?: string; toward?: HexPos | null }) => {
    // (Nor into the middle of an enemy's turn still being shown: see walkTo.)
    if (!act || (fighting && watching)) return;
    // Done something besides walking: the walk before it is no longer to be called off.
    strolling.current.delete(act.id);
    const n = zone.send(action);
    if (n === null || !sure || !canPay(shown.cost)) return;
    const view = renderer.current;
    if (shown.toward && !sameHex(shown.toward, act.pos)) {
      const spot = point(shown.toward);
      view?.ready(act.id, spot.x, spot.z);
    }
    if (shown.name) view?.floatOver(act.id, shown.name, "#fff1c9");
    setAhead([...aheadNow.current, { n, kind: "act", unit: act.id, cost: fighting ? shown.cost : null, gain: shown.gain, slot: shown.slot, named: !!shown.name }]);
  };
  /** Where something aimed at a unit, a crate or a hex is aimed. */
  const aimedAt = (aim: { target?: string; at?: HexPos; hexes?: HexPos[] }) => aim.at ?? aim.hexes?.[0] ?? state?.units.find((u) => u.id === aim.target)?.pos ?? state?.map.pois.find((p) => p.id === aim.target)?.pos ?? null;

  const use = (ability: string, aim: { target?: string; at?: HexPos; hexes?: HexPos[]; leans?: (Lean | null)[]; targets?: string[] } = {}) => {
    if (!act || !z) return;
    const sure = !checkAbility(z, act, ability, aim) && !(fighting && (act.cooldowns[ability] ?? 0) > 0);
    // Aimed at a hex: where in it, for a shape that turns with the pointer (what was lit up is what is sent).
    const lean = leanIn(aim.at);
    declare({ type: "use", unit: act.id, ability, ...aim, ...(lean ? { lean } : {}) }, sure, { cost: tacticNow(ability).cost, slot: `ab:${ability}`, name: ABILITIES[ability]?.name, toward: aimedAt(aim) });
    setPick(null);
  };
  const common = (what: CommonAction, aim: { target?: string; at?: HexPos } = {}) => {
    if (!act || !z) return;
    const sure = !checkCommon(z, act, what, aim, fighting ? (budget ?? null) : null);
    declare({ type: "common", unit: act.id, what, ...aim }, sure, { cost: commonCostFor(act, what, what === "jump" && isBlink(z, act, aim.at)), gain: what === "disengage" ? what : undefined, slot: `do:${what}`, name: COMMON_ACTIONS[what].name, toward: aimedAt(aim) });
    setPick(null);
  };
  /** The small things done to what is beside you (a chest, a door, a torch, mushrooms): the cost shows at once, and the hero turns to it. */
  const reachFor = (action: ZoneSend, cost: number, toward: HexPos | null) => declare(action, true, { cost, toward });
  const endTurn = () => {
    if (!act) return;
    const n = zone.send({ type: "end_turn", unit: act.id });
    if (n !== null) setAhead([...aheadNow.current, { n, kind: "end", unit: act.id }]);
  };
  // Dev switch "heroes take no turns": a turn of yours ends of itself, a moment after everything before it has been shown
  // (not on a timer of the server's, which would cut short the enemy turns still playing). Not in the sandbox.
  const idleTurn = !!z?.heroesIdle && !z.sandbox && myTurn;
  useEffect(() => {
    if (!idleTurn) return;
    const t = setTimeout(endTurn, IDLE_TURN_MS);
    return () => clearTimeout(t);
  }, [idleTurn, act?.id, enc?.turnNo]);
  /** Whether it has nothing to aim, and goes off as soon as it is chosen. A blink is aimed, at where to go; a creature
   *  called, at where it stands. */
  const atOnce = (ability: string) => {
    const tactic = tacticNow(ability);
    return (tactic.shape === "self" && !effectOf(tactic, "blink") && !effectOf(tactic, "callAlly")) || tactic.shape === "adjacent" || tactic.shape === "burst";
  };
  const choose = (ability: string) => {
    if (atOnce(ability)) return use(ability);
    // Chosen again with hexes laid: it goes off on those, fewer than it could take.
    if (pick?.kind === "ability" && pick.id === ability && pick.placed?.length) return use(ability, laidAim(pick));
    setPick((p) => (p?.kind === "ability" && p.id === ability ? null : { kind: "ability", id: ability }));
  };

  /** Look into something lootable from where your own hero stands (the server says no from too far off, or in a fight). */
  const search = (spot: LootSpot) => {
    if (!state) return;
    lootNext.current = null;
    // What is known to be in it already: a body's or a chest's once anyone has looked, the spoils' once you have.
    const known = lootIn(spot, selfId);
    if (known?.length === 0 && lootGroup(state, spot).every((s) => lootIn(s, selfId)?.length === 0)) return setNote(sharedLoot(spot) ? `There is nothing left ${spot.kind === "body" ? "on" : "in"} it.` : "You have taken all of your share.");
    if (known) setLooting(spot.id);
    zone.send({ type: "loot", unit: selfId, spot: spot.id });
  };

  click.current = (pos, clicked, chosen) => {
    // On a voyage a tap on the water is a harpoon's, not a walk's: unless something is being aimed or placed, or someone
    // is there (a squid come up beside her stands on the water, and a click on it is an attack).
    const someoneThere = !!z && unitsAt(z, pos).some((u) => !u.lost && !u.down);
    if (!clicked && !pick && !dev.tool && !someoneThere && voyage.click(pos)) return;
    // Any click is a new order: a walk up to the landing (or to something to search) that was under way no longer ends there.
    gateNext.current = null;
    lootNext.current = null;
    setWhichOne(null);
    if (!state || !act) return;
    // The combat sandbox: any enemy in the fight is the dev's to play too (zone/SandboxEnemy.tsx). A click on one picks
    // it; with one picked, a click aims the ability armed for it, or walks it to open ground, or (on a hero) goes back to them.
    if (state.sandbox && !pick && z && (!dev.tool || dev.tool.tool === "strike")) {
      const there = unitsAt(z, pos).filter((u) => !u.lost && !u.down && !state.dark?.includes(u.id));
      if (dev.tool?.tool === "strike" && foe) {
        const attack = unitStrike(z, foe, dev.tool.ability);
        if (!attack) return setZoneDev({ tool: null });
        const target = there.find((u) => u.side !== foe.side);
        dev.open?.send({ op: "strike", unit: foe.id, ability: attack.id, ...(strikeAim(attack) === "unit" ? (target ? { target: target.id } : {}) : { at: pos }), ...(dev.anywhere ? { anywhere: true } : {}) });
        return setZoneDev({ tool: null });
      }
      const enemyThere = there.find((u) => u.side === "enemy" && enc?.order.includes(u.id));
      if (enemyThere) return setZoneDev({ picked: enemyThere.id, tool: null });
      if (foe) {
        const heroThere = there.find((u) => u.side === "hero" && mine.some((m) => m.id === u.id));
        if (heroThere) {
          setZoneDev({ picked: null });
          return pickHero(heroThere.id);
        }
        zone.send({ type: "move", unit: foe.id, to: pos });
        return;
      }
    }
    const want = pick?.kind === "ability" ? aimsAt(tacticNow(pick.id)) : pick?.kind === "common" ? (pick.what === "help" ? "friend" : "foe") : "any";
    // Aiming at someone on a hex where more than one could be meant: ask which, rather than guess.
    if (!chosen && z && !dev.tool) {
      const tactic = pick?.kind === "ability" ? tacticNow(pick.id) : null;
      const atUnit = pick?.kind === "ability"
        ? effectOf(tactic, "blink") ? !!effectOf(tactic, "blink")!.carry || !pick.first : !effectOf(tactic, "callAlly") && (tactic!.shape === "single" || tactic!.shape === "chain" || tactic!.shape === "ally" || tactic!.shape === "unit" || (tactic!.shape === "placed" && tactic!.picks === "foes"))
        : pick?.kind === "common" && pick.what !== "jump";
      if (atUnit) {
        // (A blink that carries someone along takes an ally it could carry, or yourself to go alone; one that strikes takes an enemy.)
        const suits = (u: Unit) => (effectOf(tactic, "blink")?.carry ? u.id === act.id || carriable(u) : want === "either" ? u.id !== act.id && !u.down : want === "friend" ? u.side === act.side : u.side !== act.side && !u.down);
        const ids = unitsAt(z, pos).filter((u) => !u.lost && !state.dark?.includes(u.id) && suits(u)).map((u) => u.id);
        if (ids.length > 1) {
          // The menu hangs over their heads, so both of them stay in sight; by the pointer if they are not on screen.
          const above = renderer.current?.screenAboveUnits(ids);
          const stage = mount.current?.getBoundingClientRect();
          return setWhichOne({ pos, ids, ...(above && stage ? { x: stage.left + above.x, y: stage.top + above.y, over: true } : pointerAt.current) });
        }
      }
    }
    const there = unitFor(pos, want, clicked);
    if (dev.tool?.tool === "spawn") return dev.open?.send({ op: "spawn", kinds: dev.tool.kinds, at: pos, ...(dev.tool.tier !== undefined ? { tier: dev.tool.tier } : {}) });
    if (dev.tool?.tool === "paint") return dev.open?.send({ op: "paint", kind: dev.tool.surface, hexes: dev.tool.wide ? zoneBlast(state.map, pos, 1) : [pos] });
    if (dev.tool?.tool === "place") return dev.open?.send({ op: "place", unit: foe?.id ?? act.id, at: pos });
    if (!pick) {
      // A click on a torch burning on the ground right beside you takes it up; from further off, it is walked to.
      if (state.lights?.[posKey(pos)] && hexDistance(pos, act.pos) <= 1) return reachFor({ type: "pickup", unit: act.id, at: pos }, ITEM_AP.pickup, pos);
      // A click on a locked door works it from beside it (a key if there is one, else a shoulder), or walks up to it first.
      const door = state.map.pois.find((p) => p.kind === "gate" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
      if (door) {
        if (hexDistance(door.pos, act.pos) <= 1) return reachFor({ type: "unlock", unit: act.id, poi: door.id }, ITEM_AP.unlock, door.pos);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, door.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) walkTo(beside.pos);
        return;
      }
      // A click on the landing, out of a fight, is the way back to the ship and town: from beside it, or a walk up to
      // it first and through it on getting there, with nothing more to click.
      if (tileAt(state.map, pos)?.prop === "landing" && !state.encounter?.order.includes(act.id)) {
        if (hexDistance(pos, act.pos) <= 1) return leave();
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) {
          if (act.id === selfId) gateNext.current = pos;
          walkTo(beside.pos);
        }
        return;
      }
      // A click on a chest opens it from beside it, or walks up to it first.
      const chest = state.map.pois.find((p) => p.kind === "cache" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
      if (chest) {
        if (hexDistance(chest.pos, act.pos) <= 1) return reachFor({ type: "open", unit: act.id, poi: chest.id }, ITEM_AP.open, chest.pos);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, chest.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) walkTo(beside.pos);
        return;
      }
      // A click on a crate breaks at it with your own blow, if anything of yours reaches it; else it walks you up to it.
      const box = crateOn(pos);
      if (box) {
        const blow = crateBlow(asState(state), act, box.id);
        if (blow) return use(blow, { target: box.id });
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, box.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside && beside.cost > 0) walkTo(beside.pos);
        return;
      }
      // A click on something to search (a fallen enemy, a chest standing open, the spoils) looks into it from
      // beside it, or walks up to it first and looks on getting there. In the middle of a fight there is no
      // searching at all: a click there is a click on the ground, and walks you onto it like any other.
      const spot = fighting ? undefined : lootOn(pos);
      if (spot && !(there && !there.down && there.side === "enemy")) {
        if (act.id !== selfId) return setNote("Only your own hero can search it.");
        if (hexDistance(spot.pos, act.pos) <= 1) return search(spot);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, spot.pos) <= 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) {
          lootNext.current = spot.id;
          walkTo(beside.pos);
        }
        return;
      }
      // A click on an enemy means "go up to it": the nearest hex beside it that can be reached.
      if (there && there.side === "enemy" && !there.down) {
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, there.pos) === 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside && beside.cost > 0) walkTo(beside.pos);
        return;
      }
      // A click on glowing mushrooms picks them from beside them (or among them), or walks up to them first.
      const patch = state.map.pois.find((p) => p.kind === "glowcap" && !p.cleared && p.pos.q === pos.q && p.pos.r === pos.r);
      if (patch) {
        if (hexDistance(patch.pos, act.pos) <= 1) return reachFor({ type: "forage", unit: act.id, poi: patch.id }, ITEM_AP.forage, patch.pos);
        const beside = [...reach.values()].filter((r) => r.stop && hexDistance(r.pos, patch.pos) <= 1).sort((a, b) => a.cost - b.cost)[0];
        if (beside) walkTo(beside.pos);
        return;
      }
      return walkTo(pos);
    }
    if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "push")?.aimed) {
      // Dashed Upon the Rocks: the enemy first, then the way to throw them (a click back on them puts them down again).
      if (!pick.first) {
        if (there && !checkAbility(asState(state), act, pick.id, { target: there.id })) setPick({ ...pick, first: there.id });
        return;
      }
      const first = state.units.find((u) => u.id === pick.first);
      if (!first || sameHex(pos, first.pos)) return setPick({ ...pick, first: undefined });
      return use(pick.id, { target: pick.first, at: pos });
    }
    if (pick.kind === "ability" && effectOf(tacticNow(pick.id), "blink")) {
      const self = tacticNow(pick.id).shape === "self";
      const onSelf = pos.q === act.pos.q && pos.r === act.pos.r;
      if (self) {
        // Smuggler's Route: who goes first (an ally beside you comes along; yourself, or that ally again, and you go alone), then where to.
        if (there && carriable(there) && effectOf(tacticNow(pick.id), "blink")!.carry) return setPick({ ...pick, first: pick.first === there.id ? undefined : there.id });
        if (onSelf) return setPick({ ...pick, first: undefined });
        return use(pick.id, { at: pos, ...(pick.first ? { target: pick.first } : {}) });
      }
      // Tactical Retreat: the enemy first, then where to go after the blow; yourself to stay put.
      if (!pick.first) {
        if (there && !checkAbility(asState(state), act, pick.id, { target: there.id })) setPick({ ...pick, first: there.id });
        return;
      }
      return use(pick.id, onSelf ? { target: pick.first } : { target: pick.first, at: pos });
    }
    if (pick.kind === "ability" && tacticNow(pick.id).shape === "placed") {
      // A hex laid is taken back with a click on it; any other is laid, if it may be, and the last one laid sets it off.
      // Foes picked one at a time: the foe clicked (asked which, where two share a hex), and a click on one picked takes it back.
      const placed = pick.placed ?? [];
      const leans = placed.map((_, i) => pick.leans?.[i] ?? null);
      const foes = tacticNow(pick.id).picks === "foes";
      const targets = foes ? placed.map((_, i) => pick.targets?.[i] ?? "") : undefined;
      const laidAt = foes ? (there ? targets!.indexOf(there.id) : -1) : placed.findIndex((p) => sameHex(p, pos));
      if (laidAt >= 0) return setPick({ ...pick, placed: placed.filter((_, i) => i !== laidAt), leans: leans.filter((_, i) => i !== laidAt), targets: targets?.filter((_, i) => i !== laidAt) });
      const moreTargets = targets && there ? [...targets, there.id] : undefined;
      const wrong = checkAbility(z ?? asState(state), act, pick.id, { hexes: [...placed, pos], ...(moreTargets ? { targets: moreTargets } : {}) });
      if (wrong) return setNote(wrong);
      const next = { ...pick, placed: [...placed, pos], leans: [...leans, leanIn(pos) ?? null], ...(moreTargets ? { targets: moreTargets } : {}) };
      if (next.placed.length >= (tacticNow(pick.id).places ?? 1)) return use(pick.id, laidAim(next));
      return setPick(next);
    }
    if (pick.kind === "ability") {
      const shape = tacticNow(pick.id).shape;
      if (effectOf(tacticNow(pick.id), "callAlly")) return use(pick.id, { at: pos });
      if (shape === "blast" || shape === "line" || shape === "arc" || shape === "cone") return use(pick.id, { at: pos });
      // An ally ability goes only on an ally clicked (yourself among them, on your own hex): open ground is no one,
      // and the pick stays up to be aimed again.
      if (shape === "ally") return there ? use(pick.id, { target: there.id }) : setNote(tacticNow(pick.id).others ? "Pick an ally." : "Pick an ally, or yourself.");
      if (shape === "unit") return there && there.id !== act.id ? use(pick.id, { target: there.id }) : setNote("Pick an ally or an enemy.");
      const box = crateOn(pos);
      if (there) use(pick.id, { target: there.id });
      else if (box && (shape === "single" || shape === "chain")) use(pick.id, { target: box.id });
      else if (shape === "single" || shape === "chain") setNote("Pick an enemy.");
    } else if (pick.kind === "item") {
      // Clicked on yourself, something drinkable is drunk and a torch is lit to hold; anywhere else it is thrown there.
      const onSelf = pos.q === act.pos.q && pos.r === act.pos.r;
      const def = THROWABLES[pick.item];
      if (def.drink && onSelf) declare({ type: "drink", unit: act.id, item: pick.item }, itemsHeld(act, pick.item) > 0, { cost: ITEM_AP.drink, slot: `it:${pick.item}`, name: def.name });
      else if (def.light && onSelf && !act.torch) declare({ type: "light", unit: act.id }, (act.items.torch ?? 0) > 0, { cost: ITEM_AP.light, slot: `it:${pick.item}` });
      else declare({ type: "throw", unit: act.id, item: pick.item, at: pos }, !checkThrow(asState(state), act, pick.item, pos), { cost: ITEM_AP.throw, slot: `it:${pick.item}`, name: def.name, toward: pos });
      setPick(null);
    } else if (pick.what === "jump") common("jump", { at: pos });
    else if (there) common(pick.what, { target: there.id });
    else setNote(want === "friend" ? "Pick an ally." : "Pick an enemy.");
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Escape shuts the which-one menu first, and only then lets go of the pick.
      if (e.key === "Escape" && whichOne) {
        e.stopPropagation();
        setWhichOne(null);
      } else if (e.key === "Escape" && pick) {
        e.stopPropagation();
        setPick(null);
      } else if (e.key === "Enter" && pick?.kind === "ability" && pick.placed?.length) {
        // Hexes laid one at a time: it goes off on those laid so far.
        e.stopPropagation();
        e.preventDefault();
        use(pick.id, laidAim(pick));
      }
    };
    addEventListener("keydown", onKey, true);
    return () => removeEventListener("keydown", onKey, true);
  }, [pick, whichOne]);
  // A pick does not outlive the turn it was made on, or the unit it was made for.
  useEffect(() => setPick(null), [act?.id, myTurn]);
  // Nor does the which-one menu outlive the pick it was asked for.
  useEffect(() => setWhichOne(null), [pick, act?.id, myTurn]);
  // A figure lit from the menu goes dark with it.
  useEffect(() => {
    if (!whichOne) renderer.current?.setUnitGlow(null);
  }, [whichOne]);
  // Walked up to something to search it: once there (and the walk answered), look into it. A fight breaking out calls it off.
  const ownAt = self?.pos;
  const ownFighting = !!state && !!enc?.order.includes(selfId);
  useEffect(() => {
    const id = lootNext.current;
    if (!id || !state || !ownAt) return;
    const spot = state.loot?.find((s) => s.id === id);
    if (!spot || ownFighting) return void (lootNext.current = null);
    if (ahead.length === 0 && hexDistance(ownAt, spot.pos) <= 1) search(spot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownAt?.q, ownAt?.r, ownFighting, ahead.length, state?.loot]);
  // The window shuts when its hero walks off, a fight starts, or what it was open on is gone.
  useEffect(() => {
    if (!looting || !state) return;
    const spot = state.loot?.find((s) => s.id === looting);
    // (Or once it has been emptied: there is nothing more to look at.)
    const group = spot ? lootGroup(state, spot) : [];
    if (!spot || !ownAt || ownFighting || !group.some((s) => hexDistance(ownAt, s.pos) <= 1) || group.every((s) => lootIn(s, selfId)?.length === 0)) setLooting(null);
  }, [looting, state, ownAt, ownFighting]);
  // With something open to search, the sea bag is open beside it: what is taken goes there.
  useEffect(() => {
    if (looting) setBag(true);
  }, [looting]);
  useEffect(() => {
    if (!zone.error) return;
    const t = setTimeout(zone.clearError, 3500);
    return () => clearTimeout(t);
  }, [zone.error, zone.clearError]);

  /** The crew let this map go (abandonHere): leaving it does not leave it to sail back out to. */
  const letGo = useRef(false);
  /** Back up to the Harbor: out of a cave, standing at its mouth. From a place on the atlas, back to the atlas. */
  const leave = () => {
    if (state?.options.tier) {
      // Off an atlas map by the longboat it was come ashore in: back aboard the ship, at her pier in the Harbor, which will take you out again.
      try {
        sessionStorage.setItem("gq.harborAt", `${HARBOR_SHIP.q},${HARBOR_SHIP.r}`);
        if (letGo.current || zoneCleared(asState(state))) sessionStorage.removeItem("gq.atlas.zone");
        else sessionStorage.setItem("gq.atlas.zone", code);
      } catch {
        // Storage is off: the middle of the square it is.
      }
    } else if (state?.options.biome === "caves") {
      try {
        sessionStorage.setItem("gq.harborAt", `${HARBOR_CAVE.q},${HARBOR_CAVE.r}`);
      } catch {
        // Storage is off: the usual spot it is.
      }
    }
    onLeave();
  };
  goHome.current = leave;
  /**
   * Abandon this map: asked first. Alone on it, that is done at once; with crewmates here, it is put to a vote of the crew
   * on the map (the room counts it: vote.ts), and carrying it takes everyone home (`onAbandoned`, above).
   */
  const abandonHere = async () => {
    // Who is here is asked afresh (the list kept is up to a few seconds old): it decides whether this is a vote or done at once.
    const here = await api.crewPlaces().then((r) => r.members, () => crew);
    const others = here.some((m) => m.zone?.code === code && m.id !== selfId && !mine.some((u) => u.id === m.id));
    if (await confirmAbandon(state?.options.name ?? `Map ${code}`, others)) zone.ballot("call");
  };
  // Walked up to the landing to leave by it: once beside it and standing still (and the walk answered), away,
  // with nothing more to click. A fight breaking out calls it off, and so does any other click (see `click`).
  const leaveNow = useRef(leave);
  leaveNow.current = leave;
  useEffect(() => {
    const gate = gateNext.current;
    if (!gate || !state || !ownAt) return;
    if (ownFighting) return void (gateNext.current = null);
    if (ahead.length > 0 || hexDistance(ownAt, gate) > 1) return;
    const you = selfId;
    const through = () => {
      if (gateNext.current !== gate) return clearInterval(tick);
      // Still on the way: the walk is being played, or is waiting its turn to be.
      if (owed.current.has(you) || renderer.current?.isWalking(you)) return;
      clearInterval(tick);
      gateNext.current = null;
      leaveNow.current();
    };
    // (Not looked at in the same moment the answer came: the walk it brought may not have been handed to the renderer yet.)
    const first = setTimeout(through, 0);
    const tick = setInterval(through, 60);
    return () => {
      clearTimeout(first);
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownAt?.q, ownAt?.r, ownFighting, ahead.length]);
  // The landing lights up under the pointer (a glowing outline, and a hand for the pointer) whenever a click on it
  // would take the hero to it and through: out of a fight, with nothing picked to aim. Like the town's.
  const overGate = !!hover && !!state && !!act && !pick && !dev.tool && tileAt(state.map, hover)?.prop === "landing" && !state.encounter?.order.includes(act.id);
  // On a ship, a gun or the helm lights up under the pointer the same way: a click walks your hero to it.
  const overStation = !overGate && !!hover && !!state?.options.voyage && !!act && !pick && !dev.tool && !state.voyage?.outcome
    ? stationsOn(state.options.voyage).find((s) => s.pos.q === hover.q && s.pos.r === hover.r && !(act.pos.q === s.pos.q && act.pos.r === s.pos.r))
    : undefined;
  useEffect(() => {
    renderer.current?.setGlow(overGate ? hover : overStation ? { stand: overStation.id } : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overGate, overStation?.id, hover?.q, hover?.r]);
  /**
   * Going somewhere from the middle of a fight (off the map, or to a crewmate): the hero flees it first, and
   * goes once the server has them out of it, or stays if it says no. Nobody leaves a hero behind in a fight.
   * It is meant for that moment only: if they are not out of it soon after (an enemy came close enough to draw
   * them straight back in), it is dropped, and does not go off whenever the fight happens to end.
   */
  const [leaving, setLeaving] = useState<{ go: () => void } | null>(null);
  useEffect(() => {
    if (!leaving) return;
    // (Once out of it, and seen to be: getting away is played out before the map is left.)
    if (!fighting && !shownFighting) {
      setLeaving(null);
      leaving.go();
    } else if (zone.error) setLeaving(null);
  }, [leaving, fighting, shownFighting, zone.error]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => setLeaving(null), LEAVING_WAIT_MS);
    return () => clearTimeout(t);
  }, [leaving]);

  if (!state || !act || !shown) {
    return (
      <div className="run zone-view">
        <div className="stage" ref={mount} />
        <div className="centre"><div className="panel">{zone.error ?? "Finding the way…"}{zone.error && <p><button onClick={onLeave}>Back to the Harbor</button></p>}</div></div>
      </div>
    );
  }

  // ---------- the bar ----------

  const costName = (cost: number) => `${cost} AP`;
  /** Why the AP are not there for something that costs `cost`, in words. */
  const short = (cost: number) => `That takes ${cost} AP, and you have ${budget?.ap ?? 0} left.`;
  // Getting away: on your turn, with the AP for it, and no enemy in the fight within FLEE_RANGE.
  const fleeCost = commonCost("flee");
  const fleeBlock = !fighting ? "That is for a fight." : !myTurn ? "Wait for your turn." : !canPay(fleeCost) ? short(fleeCost) : checkCommon(asState(state), act, "flee", {}, budget ?? null);
  // Disengage is once a fight.
  const disengaged = !!state.encounter?.disengaged?.includes(act.id);
  /** From the middle of a fight: flee it, then `go` once out of it. */
  const fleeThen = (go: () => void) => {
    zone.clearError();
    setLeaving({ go });
    common("flee");
  };
  const fleeAndLeave = () => fleeThen(leave);
  /** The slots something was just done from, and not yet answered: each is shown taken until it is. */
  const taken = new Set(ahead.flatMap((a) => (a.kind === "act" && a.slot ? [a.slot] : [])));
  /** Everything that could be on the bar, by key, as it stands right now. */
  const entries: Record<string, HudSlot> = {};
  for (const id of act.abilities) {
    const def = ABILITIES[id];
    const tactic = tacticNow(id);
    const wait = act.cooldowns[id] ?? 0;
    // Paid from the party's gold between them, which is what `me` has (server/purse.ts). The server has the last word.
    const price = goldPrice(act, id);
    const poor = price > (me.character?.gold ?? 0);
    const reachText = reachLabel(tactic);
    // As this hero would roll it now: the ability's range grown by their stats, and what the moment adds.
    const dice = def.damage ? `${rangeText(damageRoll(asState(state), act, def))} damage` : def.heal ? `heals ${rangeText(healShown(act, def))}` : "";
    entries[`ab:${id}`] = {
      id: `ab:${id}`,
      icon: { ...abilityIcon(id), flat: true },
      name: def.name,
      line: [costName(tactic.cost), price > 0 ? `${price} gold` : "", cooldownText(tactic.cooldown ?? 0), reachText, dice].filter(Boolean).join(" · "),
      more: [def.blurb, !fighting && onlyInFights(def) ? FIGHTS_ONLY : "", poor ? `You have ${me.character?.gold ?? 0} gold.` : ""].filter(Boolean).join(" "),
      // Where each of its numbers comes from, with what the hero wears named piece by piece.
      // A summon's, the creatures it calls too: their numbers and how they grow with yours.
      detail: () => (
        <>
          <BreakdownList lines={abilityBreakdown(act, id, { state: asState(state), sources: extraSources(me.inventory.map(toOwned).filter((i) => i.equipped), act.passives ?? []) })} />
          <SummonList summons={summonBreakdown(act, id)} />
        </>
      ),
      wait: wait || undefined,
      picked: (pick?.kind === "ability" && pick.id === id) || taken.has(`ab:${id}`),
      // One for fights alone (onlyInFights) is shown spent out of one, while no fight is on for it to reach a friend in.
      spent: !canPay(tactic.cost) || poor || (fighting && wait > 0) || (!fighting && onlyInFights(def) && !state.encounter),
      // Hold to confirm, in a fight: what goes off at once is held to use, as a hex is held to act on.
      hold: holdOn && fighting && atOnce(id),
      run: () => choose(id),
    };
  }
  for (const what of Object.keys(COMMON_ICON) as CommonAction[]) {
    const cost = commonCostFor(act, what);
    const needsFight = what === "disengage" || what === "flee";
    entries[`do:${what}`] = {
      id: `do:${what}`,
      icon: { ...COMMON_ICON[what], flat: true },
      name: COMMON_ACTIONS[what].name,
      line: costName(cost),
      more: what === "flee" && myTurn && fleeBlock ? `${COMMON_ACTIONS[what].blurb} ${fleeBlock}` : what === "disengage" && disengaged ? `${COMMON_ACTIONS[what].blurb} You have already disengaged this fight.` : COMMON_ACTIONS[what].blurb,
      picked: (pick?.kind === "common" && pick.what === what) || taken.has(`do:${what}`),
      spent: !canPay(cost) || (needsFight && !fighting) || (what === "flee" && !!fleeBlock) || (what === "disengage" && disengaged),
      hold: holdOn && fighting && needsFight,
      run: () => (needsFight ? common(what) : setPick((p) => (p?.kind === "common" && p.what === what ? null : { kind: "common", what }))),
    };
  }
  for (const item of Object.keys(ITEM_ICON) as Throwable[]) {
    const def = THROWABLES[item];
    // What Contraband smuggled in is used before the pack's own.
    const have = itemsHeld(act, item);
    // A torch lit in the hand can be thrown with none left in the pack.
    const held = !!def.light && (act.torch ?? 0) > 0;
    entries[`it:${item}`] = {
      id: `it:${item}`,
      icon: ITEM_ICON[item],
      name: held ? `${def.name} (lit, ${act.torch} rounds left)` : def.name,
      line: def.drink ? `Throw it (${ITEM_AP.throw} AP), or click yourself to drink it (${ITEM_AP.drink} AP)` : def.light ? (held ? `Throw the lit torch down where it should burn (${ITEM_AP.throw} AP)` : `Throw it lit (${ITEM_AP.throw} AP), or click yourself to light it to hold (${ITEM_AP.light} AP)`) : `Throw it (${ITEM_AP.throw} AP)`,
      more: def.blurb,
      count: have,
      picked: (pick?.kind === "item" && pick.item === item) || taken.has(`it:${item}`),
      // Thrown for more AP than a potion is drunk, or a torch lit, for: those can still be done with too few left to throw.
      spent: (have <= 0 && !held) || !(canPay(ITEM_AP.throw) || ((!!def.drink || (!!def.light && !held)) && canPay(ITEM_AP.drink))),
      run: () => setPick((p) => (p?.kind === "item" && p.item === item ? null : { kind: "item", item })),
    };
  }
  // Playing an enemy in the combat sandbox: its abilities are the bar, in its own order.
  const foeSlots = foe && z ? sandboxSlots(z, foe, dev) : null;
  const slots = foeSlots ? Array.from({ length: BAR_SLOTS }, (_, i) => foeSlots[i] ?? null) : Array.from({ length: BAR_SLOTS }, (_, i) => entries[bar[i] ?? ""] ?? null);

  // Whoever is being shown acting, while the enemy's turn plays out; otherwise whoever the server waits on.
  // (Those sharing the turn who have ended theirs are not waited on; with nobody left, the turn is passing on.)
  const still = shownFight ? shownFight.acting.filter((id) => !shownFight.done.includes(id)) : [];
  const waitingFor = shownFight && !myTurn ? (watching && spot ? (names.current.get(spot) ?? "someone") : still.length > 0 ? still.map((id) => names.current.get(id) ?? "someone").join(" and ") : "the next turn") : undefined;
  // A torch is lit into a hand, or put away from one, freely out of a fight; in one, for AP on your turn.
  const handFree = canPay(ITEM_AP.light);
  const handWhy = fighting && !myTurn ? "Wait for your turn." : !handFree ? short(ITEM_AP.light) : undefined;
  const stowTorch = act && act.torch && !act.down && canPay(ITEM_AP.stow) ? () => reachFor({ type: "stow", unit: act.id }, ITEM_AP.stow, null) : undefined;
  // A torch burning on the ground within reach, to pick up.
  const torchBeside = act && state.lights ? Object.keys(state.lights).map((k) => { const [q, r] = k.split(",").map(Number); return { q, r }; }).find((p) => hexDistance(p, act.pos) <= 1) : undefined;
  // A locked door within reach, and the keys on the party's ring.
  const doorBeside = act ? state.map.pois.find((p) => p.kind === "gate" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  const keys = state.keys ?? 0;
  const keysText = keys === 1 ? "1 key" : `${keys} keys`;
  // A cave's chests, and its way out.
  const caves = state.options.biome === "caves";
  const chestBeside = act ? state.map.pois.find((p) => p.kind === "cache" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  const chestName = (p: { loot?: string }, cap = false) => {
    const n = p.loot === "hoard" ? "the hoard" : p.loot === "vault" ? "the strongbox" : "the chest";
    return cap ? n.charAt(0).toUpperCase() + n.slice(1) : n;
  };
  const chestGuarded = (p: { guard?: string }) => !!p.guard && state.units.some((u) => u.group === p.guard && !u.down);
  // A crate beside you, and what of yours would break at it.
  const crateBeside = act ? state.map.pois.find((p) => p.kind === "crate" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  const crateHit = crateBeside ? crateBlow(asState(state), act, crateBeside.id) : null;
  // Glowing mushrooms within reach, to pick.
  const glowBeside = act ? state.map.pois.find((p) => p.kind === "glowcap" && !p.cleared && hexDistance(p.pos, act.pos) <= 1) : undefined;
  // The way out: the cave's mouth, or (should a cave ever come without one) where heroes arrive.
  const mouthAt = state.map.pois.find((p) => p.kind === "landing")?.pos ?? state.start;
  const atMouth = caves && !!act && hexDistance(mouthAt, act.pos) <= 1;
  const place: ReactNode = pick
    ? <>{pick.kind === "ability" ? ABILITIES[pick.id].name : pick.kind === "item" ? THROWABLES[pick.item].name : COMMON_ACTIONS[pick.what].name} <span className="muted">· {pick.kind === "item" && THROWABLES[pick.item].drink ? "click where to throw it, or yourself to drink it" : pick.kind === "item" && THROWABLES[pick.item].light && !act?.torch ? "click where to throw it, or yourself to light it to hold" : "click a target on the map"}, or Esc to put it back</span></>
    : dev.tool
      ? <>Dev tool <span className="muted">· {dev.tool.tool === "spawn" ? "click a hex to place the group" : dev.tool.tool === "place" ? `click a hex to put ${foe?.name ?? act?.name ?? "them"} there` : dev.tool.tool === "strike" ? `click to aim ${foe?.name ?? "its"}'s ${ENEMY_ABILITIES[dev.tool.ability]?.name ?? "ability"}, or Esc` : "click hexes to paint"}</span></>
      : (!shownFight || !shownFighting) && doorBeside
        ? <>A locked door <span className="muted">· {keys > 0 ? `${keysText} on the ring: one opens it` : "no key: it can be forced, but not quietly"}</span></>
      : (!shownFight || !shownFighting) && chestBeside
        ? <>{chestName(chestBeside, true)} <span className="muted">· {chestGuarded(chestBeside) ? "its guards still stand over it" : "right beside you"}</span></>
        : (!shownFight || !shownFighting) && atMouth
          ? <>The way out <span className="muted">· the cave mouth, back up to the Harbor</span></>
          : shownFight && !shownFighting && shownFight.fled?.includes(act.id)
            ? <>Got away <span className="muted">· the fight goes on; an enemy in it coming within {FLEE_RANGE} hexes brings you back</span></>
          : !shownFight || !shownFighting
        ? <>Exploring <span className="muted">· click a hex to walk{shownFight ? ". A fight is on nearby: walk in to join it" : ""}</span></>
        : myTurn
          ? <>{mine.length > 1 ? `${act.name}'s turn` : "Your turn"} <span className="muted">· round {shownFight.round}</span></>
          : <>Round {shownFight.round} <span className="muted">· waiting for {waitingFor}</span></>;

  // ---------- what is under the pointer ----------

  const under = unitOn(hover);
  // The card is drawn from the picture: who is seen on the hex, and what is searched there (`under` is for what a pick would do).
  const seenView = { ...state, units: shown.units, loot: shown.loot };
  const seenZone = asState(seenView);
  const seenAimer = makeAimer({ state: seenView, z: seenZone, act, selfId });
  const seenUnder = seenAimer.unitOn(hover);
  // Whoever else is on the same hex (two of a side can share one; the two sides never do).
  const alsoHere = hover && seenUnder ? unitsAt(seenZone, hover).filter((u) => !u.lost && u.id !== seenUnder.id) : [];
  // The "hold Alt" hint goes on the first card with effects only, not on each.
  const hintFor = seenUnder ? [seenUnder, ...alsoHere].find((u) => shownConditions(u).length > 0)?.id : undefined;
  // One creature's part of the hover card: name and numbers, its effects (each in full while Alt is held),
  // an enemy's moves and its passive. Used for the one under the pointer and for anyone sharing its hex.
  const unitCard = (u: NonNullable<typeof under>) => u.down && u.side === "enemy" ? (
    // A fallen enemy is out of it: nothing about it matters now but that it is down.
    <><strong>{u.name}</strong> <span className="muted">· down</span></>
  ) : (
    <>
      <strong>{u.name}</strong> <span className="muted">{u.side === "enemy" ? ` · Tier ${unitTier(u)}` : ""} · {u.hp}/{u.maxHp} HP{shieldOf(u) > 0 ? ` + ${shieldOf(u)} shield` : ""} · Defence {defenceOf(u, state)}{u.down ? " · down" : ""}</span>
      {shownConditions(u).length > 0 && (closer ? (
        // Held Alt: each effect on its own line, with what it does to them, in their numbers.
        <div className="zone-conds-full">
          {shownConditions(u).map((c) => (
            <div key={c.kind} className="zone-cond-full">
              <span className="zone-cond" style={{ color: CONDITION_INFO[c.kind].color }}>{condLabel(c)}</span>
              <span className="muted">{conditionText(c, (id) => names.current.get(id))}</span>
            </div>
          ))}
        </div>
      ) : (
        <div>
          {shownConditions(u).map((c) => <span key={c.kind} className="zone-cond" style={{ color: CONDITION_INFO[c.kind].color }} title={conditionText(c, (id) => names.current.get(id))}>{condLabel(c)}</span>)}
          {u.id === hintFor && <span className="zone-cond-hint muted">hold {altName} for more</span>}
        </div>
      ))}
      {u.side === "enemy" && <div className="muted">{u.abilities.map((id) => ENEMY_ABILITIES[id]?.name ?? id).join(", ")}</div>}
      {/* What it is weak to and how it mends (EnemyDef weakTo, regen), as the bestiary says it. */}
      {u.side === "enemy" && ENEMIES[u.kind.split("|")[0]] && enemyTraits(ENEMIES[u.kind.split("|")[0]], unitTier(u)).map((t) => (
        <div key={t.id} className="zone-tip-trait" title={t.text}>
          <strong>{t.name}</strong> <span className="muted">· {t.text}</span>
        </div>
      ))}
      {/* Its passive that bites back (EnemyDef retort), with what it hurts for at its level. */}
      {u.side === "enemy" && ENEMIES[u.kind]?.retort && (() => {
        const retort = ENEMIES[u.kind]!.retort!;
        return <div className="muted"><strong>{retort.name}</strong>: {retort.blurb} ({rangeText(retortDamage(retort, unitTier(u), modsOf(asState(state).options).edge))})</div>;
      })()}
      {/* Ground that does nothing to it (EnemyDef groundImmune). */}
      {u.side === "enemy" && ENEMIES[u.kind]?.groundImmune?.length ? (
        <div className="muted"><strong>Unharmed by</strong>: {ENEMIES[u.kind]!.groundImmune!.map((k) => SURFACE_INFO[k].name.toLowerCase()).join(", ")} on the ground</div>
      ) : null}
    </>
  );
  const ground = hover ? tileAt(state.map, hover) : undefined;
  // What a shove would do to whoever is under the pointer, while Shove is picked and they are in arm's length.
  const { shoveInto, shoveBlocked } = shoveOutcome(state, act, pick, under);
  // What stands on the hex, whether it is a pit, and what there is to search on it.
  const hoverProp = propOf(ground);
  const hoverPit = hover && ground ? pitAt(state.map, hover) : null;
  const hoverLoot = seenAimer.lootOn(hover);
  /** How far down the biggest drop beside a hex is, when it is one someone could be shoved over (two levels or more): 0 otherwise. */
  const edgeBelow = (pos: HexPos): number => {
    const here = tileAt(state.map, pos)?.elev ?? 0;
    const drops = [[1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1]].map(([q, r]) => tileAt(state.map, { q: pos.q + q, r: pos.r + r })).filter((t) => !!t && t.biome !== "water" && !propOf(t)?.blocks).map((t) => here - (t!.elev ?? 0));
    const most = Math.max(0, ...drops);
    return most >= 2 ? most : 0;
  };
  // What is open to be searched, why nothing can be taken from it just now (if so), and how much is left on the map for you.
  const lootSpot = looting ? state.loot?.find((s) => s.id === looting) : undefined;
  const lootBlocked = lootSpot && self ? checkLoot(asState(state), self, lootSpot) : null;
  // What is open: the body clicked and every other beside it (lootGroup), in the one window.
  const lootSpots = lootSpot ? lootGroup(state, lootSpot) : [];
  // What is in them: everyone's, if it is a body or a chest (and going as others take it); your own share of the spoils.
  // Each thing with the one it is in, and where in that one's list it is.
  const lootRows = lootSpots.flatMap((spot) => (lootIn(spot, selfId) ?? []).map((item, at) => ({ spot, item, at })));
  const lootItems = lootRows.map((r) => r.item);
  /** Take one thing, from whichever it is in, named by its own number: a click that lands after someone else's never takes whatever has moved into its place. */
  const takeOne = (index: number, uid = lootItems[index]?.uid) => {
    const row = lootRows[index];
    if (row) zone.send({ type: "take", unit: selfId, spot: row.spot.id, ...(uid !== undefined ? { uid } : { index: row.at }) });
  };
  const takeAll = () => {
    for (const spot of lootSpots) if ((lootIn(spot, selfId)?.length ?? 0) > 0) zone.send({ type: "take", unit: selfId, spot: spot.id });
  };
  // Several searched at once: each name, with how many of it ("Giant Spider x2 · Dire Wolf").
  const lootTitle = (() => {
    const count = new Map<string, number>();
    for (const s of lootSpots) count.set(s.name, (count.get(s.name) ?? 0) + 1);
    return [...count].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(" · ");
  })();
  const leftToSearch = unlooted(state, selfId);
  // The crew who are online (on a map, this one or another, or in the Harbor) and not among your own here. Nobody offline.
  const crewOnline = crew.filter((m) => !mine.some((u) => u.id === m.id) && (m.zone || m.town));
  const spoilsSpot = state.loot?.find((s) => s.id === SPOILS_ID);
  const hoverTorch = hover ? shown.lights[posKey(hover)] : undefined;
  const hoverDoor = hover ? shown.pois.find((p) => p.kind === "gate" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverChest = hover ? shown.pois.find((p) => p.kind === "cache" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverCrate = hover ? shown.pois.find((p) => p.kind === "crate" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverMouth = !!hover && caves && state.map.pois.some((p) => p.kind === "landing" && p.pos.q === hover.q && p.pos.r === hover.r);
  const hoverGlow = hover ? shown.pois.find((p) => p.kind === "glowcap" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const hoverBell = hover ? shown.pois.find((p) => p.kind === "bell" && p.pos.q === hover.q && p.pos.r === hover.r) : undefined;
  const preview = under && z && pick?.kind === "ability" && under.side !== act.side ? previewAttack(z, act, pick.id, under) : null;
  const surface = hover ? shown.surfaces[posKey(hover)] : undefined;
  const weather = hover ? shown.weather.filter((w) => w.hexes.some((p) => p.q === hover.q && p.r === hover.r)) : [];
  // Weather and a surface on the hovered hex, in one shape for the hover card (rounds left, unless it lasts).
  const hexEffects: { key: string; name: string; color: string; rounds?: number; blurb: string }[] = [
    ...weather.map((w, i) => ({ key: `w${i}`, name: WEATHER_INFO[w.kind].name, color: WEATHER_INFO[w.kind].color, rounds: weatherRule(w.kind).lasts ? undefined : w.rounds, blurb: WEATHER_INFO[w.kind].blurb })),
    // A surface's own line, and what whoever laid it grew it by (shown with it while Alt is held).
    ...(surface ? [{ key: "s", name: SURFACE_INFO[surface.kind].name, color: SURFACE_INFO[surface.kind].color, rounds: surface.lasting ? undefined : surface.rounds, blurb: [SURFACE_INFO[surface.kind].blurb, groundBonusText(surface)].filter(Boolean).join(" ") }] : []),
  ];

  // The shanties an ally is singing that the hero stands in and has not joined: each a call of its own over the turn bar.
  const joinCost = commonCost("join");
  const songCalls: SongCall[] = fighting && myTurn
    ? joinable(asState(state), act).map((s) => ({
        key: s.bard.id,
        bard: s.bard.name,
        song: CONDITION_INFO[s.song.kind].name,
        color: CONDITION_INFO[s.song.kind].color,
        cost: joinCost,
        ...(canPay(joinCost) ? {} : { blocked: `You have too few AP left for it (${budget?.ap ?? 0}).` }),
        // Its first line names the shanty, which the card says already.
        tip: joinTip(s.bard.name, s.song.kind, !!act.summon).split("\n").slice(1),
        onJoin: () => common("join", { target: s.bard.id }),
      }))
    : [];

  // What can be done right here, as buttons: over the rack out of a fight, over the turn bar in one.
  const quick = (
    <>
        {!shownFighting && !act.down && !phone && <EmoteWheel onEmote={zone.emote} />}
        {torchBeside && (!fighting || myTurn) && (
          <button className="small" disabled={!canPay(ITEM_AP.pickup)} title={fighting ? costName(ITEM_AP.pickup) : undefined} onClick={() => reachFor({ type: "pickup", unit: act.id, at: torchBeside }, ITEM_AP.pickup, torchBeside)}>
            {act.torch ? "Stow the torch" : "Pick up the torch"}
          </button>
        )}
        {doorBeside && (!fighting || myTurn) && (
          <button className="small primary" disabled={!canPay(ITEM_AP.unlock)} title={`${fighting ? `${costName(ITEM_AP.unlock)}. ` : ""}${keys > 0 ? "Uses a key off the ring" : `A roll of ${FORCE_DC} or better. Loud: the nearest band within earshot will come.`}`} onClick={() => reachFor({ type: "unlock", unit: act.id, poi: doorBeside.id }, ITEM_AP.unlock, doorBeside.pos)}>
            {keys > 0 ? "Unlock the door" : "Force the door"}
          </button>
        )}
        {chestBeside && (!fighting || myTurn) && (
          <button className="small primary" disabled={chestGuarded(chestBeside) || !canPay(ITEM_AP.open)} title={chestGuarded(chestBeside) ? "Its guards still stand over it" : fighting ? costName(ITEM_AP.open) : undefined} onClick={() => reachFor({ type: "open", unit: act.id, poi: chestBeside.id }, ITEM_AP.open, chestBeside.pos)}>
            Open {chestName(chestBeside)}
          </button>
        )}
        {glowBeside && (!fighting || myTurn) && (
          <button className="small" disabled={!canPay(ITEM_AP.forage)} title={fighting ? costName(ITEM_AP.forage) : "Mushrooms for the apothecary. Picked, they stop glowing."} onClick={() => reachFor({ type: "forage", unit: act.id, poi: glowBeside.id }, ITEM_AP.forage, glowBeside.pos)}>
            Pick the mushrooms
          </button>
        )}
        {/* At a cave's mouth, out of a fight, the way up is a button of its own (a map is left from the options menu,
            and fleeing a fight is on the hotbar). */}
        {atMouth && !fighting && !act.down && (
          <button className="small primary" title="Back up to the Harbor. The cave stays as you left it." onClick={leave}>Climb out</button>
        )}
        {crateBeside && (!fighting || myTurn) && (
          <button className="small" disabled={!crateHit || !canPay(tacticNow(crateHit).cost)} title={crateHit ? `${ABILITIES[crateHit].name}${fighting ? `, for ${costName(tacticNow(crateHit).cost)}` : ""}: every blow at a crate lands` : "Nothing you have reaches it"} onClick={() => crateHit && use(crateHit, { target: crateBeside.id })}>
            Break the crate
          </button>
        )}
    </>
  );

  return (
    <div
      className={`run zone-view ${picking ? "picking" : ""} ${shownFighting ? "in-fight" : ""} ${myTurn ? "my-turn" : ""}`}
      // A right-click off the map (on the hotbar, say) lets go of the pick. On the map the renderer says (onRightClick,
      // above), since only it knows whether the press turned the view, and this event comes before that is known.
      onContextMenu={(e) => {
        if (!pick) return;
        e.preventDefault();
        if (!mount.current?.contains(e.target as Node)) setPick(null);
      }}
      onPointerMove={(e) => placeCursor(e)}
      onPointerDownCapture={(e) => {
        placeCursor(e);
        pointerAt.current = { x: e.clientX, y: e.clientY };
        // A press anywhere but on the which-one menu lets it go (a click on the map then aims afresh).
        if (whichOne && !(e.target as Element).closest?.(".zone-which")) setWhichOne(null);
      }}
    >
      <div className="stage" ref={mount} />
      {voyage.hud}
      {/* The edge of the screen while a fight is on: red while you wait, gold when it is yours. */}
      <div className="zone-frame" aria-hidden />

      {/* More than one there to aim at on the hex clicked: which of them is meant. */}
      {whichOne && (
        <div
          className="zone-which panel"
          role="menu"
          aria-label="Which one?"
          style={whichOne.over
            // Centred over the heads, its foot just above the highest, and kept on screen.
            ? { left: Math.max(8, Math.min(whichOne.x - 95, innerWidth - 198)), top: Math.max(8, Math.min(whichOne.y - (34 + whichOne.ids.length * 30), innerHeight - 30 - whichOne.ids.length * 30)) }
            : { left: Math.min(whichOne.x + 8, innerWidth - 190), top: Math.min(whichOne.y + 8, innerHeight - 30 - whichOne.ids.length * 30) }}
          onPointerLeave={() => renderer.current?.setUnitGlow(null)}
        >
          <div className="zone-which-head">Which one?</div>
          {whichOne.ids.map((id) => {
            const u = state.units.find((x) => x.id === id);
            if (!u) return null;
            return (
              <button
                key={id}
                role="menuitem"
                className={`small zone-which-${u.side}`}
                onClick={() => click.current(whichOne.pos, id, true)}
                onPointerEnter={() => renderer.current?.setUnitGlow(id)}
                onFocus={() => renderer.current?.setUnitGlow(id)}
              >
                <span className="zone-which-name">{u.name}{u.id === act.id ? " (you)" : ""}</span>
                <span className="zone-which-hp">{seen(u).down ? "down" : `${seen(u).hp}/${u.maxHp}`}</span>
              </button>
            );
          })}
        </div>
      )}

      <TurnBanner show={bannerShow} />

      <div ref={cursor} className={`zone-cursor ${moveTip || aimHint ? "" : "off"} ${moveTip && (moveTip.none || moveTip.beyond || moveTip.taken) ? "bad" : ""}`} aria-hidden>
        {moveTip && (moveTip.none ? (
          <><strong>{moveTip.chained ? "Fettered" : "No way there"}</strong>{moveTip.why && <span className="zone-cursor-note">{moveTip.why}</span>}</>
        ) : (
          <>
            {/* Your own movement, and beside it (a course charted) the course's: what of each the way takes. */}
            <span className="zone-cursor-cost">
              {moveTip.ap !== null ? <><strong>{moveTip.ap} AP</strong> · {moveTip.cost} hex{moveTip.cost === 1 ? "" : "es"}</> : <><strong>{moveTip.cost}</strong> / {moveTip.left}</>}
              {moveTip.courseLeft > 0 && <span className="course" title="Charted course: movement for steps toward the red X"> · <strong>{moveTip.courseUsed}</strong> / {moveTip.courseLeft}</span>}
            </span>
            <span className="zone-cursor-note">{moveTip.beyond || moveTip.ap === null ? `${moveTip.cost - moveTip.left} too far` : moveTip.taken ? "someone is standing there" : `${moveTip.apLeft} AP left after`}</span>
            {moveTip.drawn > 0 && <span className="zone-cursor-warn">Draws {moveTip.drawn === 1 ? "an attack" : `${moveTip.drawn} attacks`} as you leave</span>}
            {moveTip.ground.map((k) => <span key={k} className="zone-cursor-warn" style={{ color: SURFACE_INFO[k].color }}>Through {SURFACE_INFO[k].name.toLowerCase()}</span>)}
          </>
        ))}
        {!moveTip && aimHint && <span className="zone-cursor-note">{aimHint}</span>}
      </div>

      {/* The order of turns along the top: one fighter to a turn, whoever's it is hung out below the rest. */}
      {shownFight && (
        <InitiativeStrip
          round={shownFight.round}
          units={shownFight.order.flatMap((id) => {
            const u = shown.units.find((x) => x.id === id);
            if (!u || u.lost) return [];
            const hidden = shown.dark.includes(id);
            return [{
              id, name: u.name, side: u.side, portrait: hidden ? "" : spriteDataUrl(u.kind, u.outfit, false, u.side === "hero" ? undefined : u.id), hp: u.hp, maxHp: u.maxHp, shield: shieldOf(u), init: shownFight.init[id] ?? 0, ...(shownFight.tie?.[id] !== undefined && Number.isInteger(shownFight.tie[id]) ? { tie: shownFight.tie[id] } : {}),
              turn: spot ? id === spot : shownFight.acting.includes(id) && !shownFight.done.includes(id), spent: !spot && shownFight.acting.includes(id) && shownFight.done.includes(id), down: u.down, mine: mine.some((m) => m.id === id), ...(hidden ? { hidden } : {}),
            }];
          })}
          onPick={(id) => {
            const u = state.units.find((x) => x.id === id);
            if (!u) return;
            renderer.current?.lookAt(u.pos);
            // In the combat sandbox: their turn, now, and theirs to play.
            if (!state.sandbox || u.down) return;
            dev.open?.send({ op: "set_turn", unit: id });
            if (u.side === "enemy") return setZoneDev({ picked: id, tool: null });
            setZoneDev({ picked: null, tool: dev.tool?.tool === "strike" ? null : dev.tool });
            if (mine.some((m) => m.id === id)) pickHero(id);
          }}
        />
      )}

      {/* Everything that happens, and every roll: the whole fight, to read back through. */}
      {/* On a phone only while open: its button is in the camera's rail, with the emote wheel's. */}
      {(!phone || logOpen) && <CombatLog entries={log} open={logOpen} onToggle={toggleLog} onSay={zone.say} className={phone ? "sheet" : undefined} />}
      {phone && rail && createPortal(
        <>
          <button type="button" className="camera-log" title="Combat log" aria-label="Combat log" aria-pressed={logOpen} onClick={toggleLog}>
            <PixelIcon rows={SCROLL} size={20} />
          </button>
          {!act.down && <EmoteWheel onEmote={zone.emote} tab />}
        </>,
        rail.rail,
      )}
      {/* And the magnifier, pinned under the column's button: it shows and hides the panel on what was last tapped. */}
      {phone && rail && createPortal(
        <button type="button" className="camera-look" title="What is there" aria-label="Show what is under your finger" aria-pressed={looking} onClick={() => setLooking((on) => !on)}>
          <PixelIcon rows={MAGNIFIER} size={20} />
        </button>,
        rail.pinned,
      )}

      {lootSpot && me.character && (
        <LootPanel
          title={lootTitle}
          share={sharedLoot(lootSpot) ? "shared" : "own"}
          kind={lootSpot.kind}
          items={lootItems}
          sources={lootRows.map((r) => r.spot.id)}
          blocked={lootBlocked ?? undefined}
          onTake={(index) => takeOne(index)}
          onTakeAll={takeAll}
          onClose={() => setLooting(null)}
          viewer={{ classId: me.character.class_id, level: me.character.level }}
        />
      )}

      {clearedAsk && caves && !fighting && (
        // The last of them is down: point the way out (the mouth), or look round first.
        <div className="zone-ask">
          <div className="panel">
            <h3>The cave is clear</h3>
            <p>{unopened(state) > 0 ? `${unopened(state) === 1 ? "A chest is" : `${unopened(state)} chests are`} still unopened down here.` : "Everything down here has been found."} The way out is back at the cave mouth.</p>
            <p className="zone-ask-buttons">
              <button className="primary" onClick={() => { renderer.current?.lookAt(mouthAt); setClearedAsk(false); }}>Show the way out</button>
              <button onClick={() => setClearedAsk(false)}>Keep exploring</button>
            </p>
          </div>
        </div>
      )}

      {chartAsk && !fighting && (
        // Cleared: back to the atlas, where the routes beyond it are now open. A sea cave is left by its mouth.
        <div className="zone-ask">
          <div className="panel">
            <h3>{state.options.name ?? "This place"} is cleared</h3>
            <p>
              The routes beyond it are open on the atlas, and its spoils are heaped up for the taking.{" "}
              {leftToSearch > 0 ? `There ${leftToSearch === 1 ? "is one thing" : `are ${leftToSearch} things`} here you have not searched yet (each is ringed in gold): leave when you have what you came for.` : "You have searched everything here."}
              {caves && !atMouth ? " The way out is back at the cave mouth." : ""}
            </p>
            <p className="zone-ask-buttons">
              {spoilsSpot && (lootIn(spoilsSpot, selfId)?.length ?? 1) > 0 && <button className="primary" onClick={() => { renderer.current?.lookAt(spoilsSpot.pos); setChartAsk(false); }}>Show me the spoils</button>}
              {caves && !atMouth
                ? <button onClick={() => { renderer.current?.lookAt(mouthAt); setChartAsk(false); }}>Show the way out</button>
                : <button className={leftToSearch > 0 ? "" : "primary"} onClick={leave}>Back to the atlas</button>}
              <button onClick={() => setChartAsk(false)}>Stay a while</button>
            </p>
          </div>
        </div>
      )}

      {/* The roll that has just decided something, large, as it lands: the die, the sum and how it came out. */}
      <RollToast roll={roll} who={roll ? names.current.get(roll.id) : undefined} />

      {hover && ground && (!phone || looking) && (
        <div className="zone-tip panel">
          {/* A magnifying glass on its corner: this is what the pointer is over, looked at closely. */}
          <span className="zone-tip-glass" aria-hidden><PixelIcon rows={MAGNIFIER} size={13} /></span>
          {seenUnder ? (
            <>
              {unitCard(seenUnder)}
              {/* Everyone else on the hex gets the same card: stats, effects (in full on Alt), moves and passive. */}
              {alsoHere.map((u) => <div key={u.id} className="zone-tip-also">{unitCard(u)}</div>)}
              {/* Where a shove would send them: over an edge, into a pit, or only back a hex. */}
              {/* One that stands on more than one hex: nothing moves it. */}
              {under && span(under).length > 1 && (shoveInto || shoveBlocked) && <div className="muted">Too heavy to shove, pull or knock back.</div>}
              {under && shoveInto && span(under).length === 1 && <div style={{ color: shoveInto.how === "open" ? undefined : "#ffb070" }} className={shoveInto.how === "open" ? "muted" : ""}>{shoveInto.how === "pit" ? `Shoved from here they go ${shoveInto.pit === "lava" ? "into the lava" : shoveInto.pit === "water" ? "into deep water" : "off the edge of the land"}, and are lost, unless they catch the edge (they roll ${edgeDc(act)} or better).` : shoveInto.how === "drop" ? `Shoved from here they go over a drop of ${shoveInto.levels} levels (${shoveInto.levels - 1}d4 and Prone), unless they catch the edge (they roll ${edgeDc(act)} or better).` : (act.extras?.shove ?? 0) > 0 ? `Shoved from here they go back up to ${1 + act.extras!.shove!} hexes.` : "Shoved from here they go back a hex."}</div>}
              {under && shoveBlocked && span(under).length === 1 && <div className="muted">Shoved from here they have nowhere to go{heldAgainst(asState(state), shoveStep(nearOf(act, under.pos), under.pos), under.side) ? " (one of yours is in the way)" : ""}: a knock, and Prone.</div>}
              {preview && (
                <div className="zone-chance">
                  <strong>{Math.round(preview.chance * 100)}% to hit</strong> <span className="muted">· d20 {preview.bonus >= 0 ? "+" : "−"} {Math.abs(preview.bonus)} against {preview.vs}</span>
                  {pick?.kind === "ability" && !!ABILITIES[pick.id]?.damage && <div className="muted">Short of that, a weak hit: {WEAK_SHARE * 100}% damage (nothing on a natural 1)</div>}
                  {preview.notes.map((n) => <div key={n} className="muted">{n}</div>)}
                </div>
              )}
            </>
          ) : hoverTorch ? (
            <>
              <strong>A burning torch</strong>{" "}
              <span className="muted">· {hoverTorch.rounds} round{hoverTorch.rounds === 1 ? "" : "s"} of light left{act && hexDistance(hover!, act.pos) <= 1 ? " · click to pick it up" : ""}</span>
            </>
          ) : hoverDoor ? (
            <>
              <strong>A locked door</strong>{" "}
              <span className="muted">· {hoverDoor.cleared ? "standing open" : keys > 0 ? `${keysText} on the ring` : "no key: force it (loud)"}{!hoverDoor.cleared && act && hexDistance(hoverDoor.pos, act.pos) <= 1 ? " · click to open it" : ""}</span>
            </>
          ) : hoverCrate ? (
            <>
              <strong>{hoverCrate.cleared ? "A broken crate" : "Crate"}</strong>{" "}
              <span className="muted">
                {hoverCrate.cleared
                  ? "· splinters, nothing left in it"
                  : `· ${crateHp(hoverCrate)}/${hoverCrate.maxHp ?? CRATE_HP} HP · ${pick?.kind === "ability" ? "every blow at it lands" : crateBlow(asState(state), act, hoverCrate.id) ? "click to break it open" : "click to walk up to it"}`}
              </span>
              {!hoverCrate.cleared && <div className="muted">Old boards: wood inside, and maybe a few coins, a potion or a torch.</div>}
            </>
          ) : hoverGlow ? (
            <>
              <strong>{hoverGlow.cleared ? "Picked mushrooms" : "Glowing mushrooms"}</strong>{" "}
              <span className="muted">· {hoverGlow.cleared ? "only the stalks are left" : `pick them for mushrooms · ${hexDistance(hoverGlow.pos, act.pos) <= 1 ? "click to pick them" : "click to walk up to them"}`}</span>
              {!hoverGlow.cleared && <div className="muted">They light the rock round them until they are picked.</div>}
            </>
          ) : hoverChest ? (
            <>
              <strong>{chestName(hoverChest, true)}</strong>{" "}
              <span className="muted">· {hoverChest.cleared ? "emptied" : chestGuarded(hoverChest) ? "guarded: its band still stands" : hexDistance(hoverChest.pos, act.pos) <= 1 ? "click to open it" : "click to walk up to it"}</span>
            </>
          ) : hoverBell ? (
            <>
              <strong>Alarm bell</strong>{" "}
              <span className="muted">· {hoverBell.cleared ? "rung: it rings no more" : `an enemy beside it can ring it, for ${BELL_AP} AP`}</span>
              {!hoverBell.cleared && <div className="muted">Rung, it calls every band in the place that hasn't noticed you into the fight.</div>}
            </>
          ) : hoverMouth ? (
            <>
              <strong>The cave mouth</strong> <span className="muted">· the way out, back up to the Harbor</span>
            </>
          ) : (
            <>
              <strong>{hoverProp ? hoverProp.name : hoverPit === "lava" ? "Lava" : ground.biome === "plains" ? "Open ground" : ground.biome === "forest" ? "Trees" : ground.biome === "undergrowth" ? "Thick undergrowth" : ground.biome === "cave" ? "Cave floor" : ground.biome === "rock" ? "Rock" : ground.biome === "water" ? "Deep water" : ground.biome === "paved" ? "Paved stone" : ground.biome === "dock" ? "Planking" : ground.biome === "sand" ? "Sand" : "Ground"}</strong>
              <span className="muted">
                {(ground.elev ?? 0) > 0 ? ` · ${ground.elev} up` : ""}
                {hoverProp ? `${hoverProp.blocks ? " · bars the way" : ""}${hoverProp.hides ? " · blocks the view" : ""}` : ground.biome === "undergrowth" ? " · 2 to cross" : ground.biome === "rock" ? " · blocks the way and the view" : ""}
                {hoverPit ? " · nobody walks in: whoever is knocked in is lost, unless they catch the edge" : ""}
              </span>
              {hoverProp && <div className="muted">{hoverProp.blurb}</div>}
              {overGate && <div style={{ color: "#ffd23f" }}>{hexDistance(hover, act.pos) <= 1 ? "Click to step through" : "Click to walk up to it and step through"}</div>}
              {ground.ladder ? <div className="muted">A ladder stands here: the way up the cliff beside it (a step more for each level climbed).</div> : null}
              {hoverLoot && <div style={{ color: "#ffd23f" }}>{hoverLoot.name} <span className="muted">· {(lootIn(hoverLoot, selfId)?.length ?? 1) > 0 ? (shownFighting ? "to be searched once the fight is over" : hexDistance(hoverLoot.pos, act.pos) <= 1 ? "click to search" : "click to walk up and search") : sharedLoot(hoverLoot) ? "nothing left in it" : "you have emptied it"}</span></div>}
              {hover && act && !seenUnder && edgeBelow(hover) > 0 && <div className="muted">An edge: {edgeBelow(hover)} levels down on one side. Whoever is shoved off it falls.</div>}
            </>
          )}
          {/* What lies on the hex itself (weather, a surface), under its own divider: shown like a creature's effects,
              names and rounds left, and what each does only while Alt is held. */}
          {hexEffects.length > 0 && (
            <div className="zone-tip-also">
              {closer ? (
                <div className="zone-conds-full">
                  {hexEffects.map((e) => (
                    <div key={e.key} className="zone-cond-full">
                      <span className="zone-cond" style={{ color: e.color }}>{e.name}{e.rounds !== undefined && <> <span className="zone-cond-time">⌛{e.rounds}</span></>}</span>
                      <span className="muted">{e.blurb}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div>
                  {hexEffects.map((e) => <span key={e.key} className="zone-cond" style={{ color: e.color }} title={e.blurb}>{e.name}{e.rounds !== undefined && <> <span className="zone-cond-time">⌛{e.rounds}</span></>}</span>)}
                  {hintFor === undefined && <span className="zone-cond-hint muted">hold {altName} for more</span>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {zone.vote && selfId && <AbandonVote vote={zone.vote} you={state?.you ?? selfId} place={state?.options.name ?? `Map ${code}`} ballot={zone.ballot} />}
      {zone.error && <div className="toast">{zone.error}</div>}
      {note && !zone.error && <div className="toast note">{note}</div>}

      {/* Your party (and any stand-in or creature of yours) first, with their health: click one to play them. Then whoever
          of the crew is online, here or elsewhere. The party is changed in town. */}
      <div className="zone-crew roster-panel crew-cards party-roster">
        <CrewRoster
          you={selfId}
          heading={<>{mine.length > 1 ? "Your party" : "You"}{crewOnline.length > 0 ? <> · {crewOnline.filter((m) => m.zone?.code === code).length} of the crew here</> : null}</>}
          members={[
            ...mine.map((u): RosterMember => ({ id: u.id, name: u.name, classId: u.kind, level: u.level, here: true, outfit: u.outfit, hp: { now: seen(u).hp, max: u.maxHp, shield: shieldOf(seen(u)) || undefined } })),
            ...crewOnline.map((m): RosterMember => ({ id: m.id, name: m.name, classId: m.classId, level: m.level, here: m.zone?.code === code, outfit: state.units.find((u) => u.id === m.id)?.outfit, tags: m.zone?.fighting ? ["in a fight"] : m.zone && m.zone.code !== code ? ["on another map"] : m.town ? ["in the Harbor"] : undefined })),
          ]}
          foldId="zone"
          avatarsOnPhone
          party={{
            ids: mine.map((u) => u.id),
            acting: act.id,
            onPick: pickHero,
            selected: followers.map((u) => u.id),
            blocked: (id) => {
              const u = mine.find((x) => x.id === id);
              return !u ? undefined : u.down ? `${u.name} is down.` : enc?.order.includes(u.id) && !ready(u) ? `It is not ${u.name}'s turn.` : undefined;
            },
          }}
          menu={(m) => {
            if (mine.some((u) => u.id === m.id)) return [];
            const where = crew.find((x) => x.id === m.id)?.zone;
            return [
              { label: "Trade", run: () => setTradeWith(m.id) },
              {
                label: where ? "Teleport to them" : "Go to the Harbor",
                blocked: where?.fighting && where.code !== code ? "In a fight" : where?.code === code ? "Already on this map" : !where && caves && !atMouth ? "Walk back to the cave mouth to leave" : fighting && fleeBlock ? `You are in a fight. ${fleeBlock}` : undefined,
                // From the middle of a fight of your own, you flee it first.
                run: () => (fighting ? fleeThen(() => teleportTo(m.id)) : teleportTo(m.id)),
              },
            ];
          }}
        />
      </div>
      {book && me.character && <Logbook key={me.player.id} me={me} onIsland slotsLocked={!dev.slotsOnMap} refresh={() => refresh().then(() => zone.resheet(dev.slotsOnMap))} onClose={() => setBook(false)} />}
      {me.character && <Trading me={me} partners={crew.filter((m) => m.id !== selfId)} withId={tradeWith} onWith={setTradeWith} refresh={refresh} nudge={zone.trades} />}
      {bag && !tradeWith && me.character && (
        <InventoryScreen
          // Whose bag it is: another of the party selected opens theirs in its place.
          key={me.player.id}
          // A lit torch is shown in the off hand's slot, and put away from there. Your own hero's only: the bag is theirs.
          torch={act.id === selfId && act.torch ? { rounds: act.torch, stow: stowTorch, why: handWhy } : undefined}
          me={me}
          onIsland
          // Gear changed here is gear changed on the map: the server reads the hero again (and leaves them be in a fight).
          refresh={() => refresh().then(() => zone.resheet())}
          onClose={() => setBag(false)}
          onLogbook={() => { setBag(false); setBook(true); }}
          gearLocked={enc?.order.includes(selfId) ? "A fight is on: what you are wearing stays as it is until it is over." : undefined}
          // Something dragged out of what is being searched and dropped on the bag is taken.
          onLootDrop={lootSpot && !lootBlocked ? (index, uid) => takeOne(index, uid) : undefined}
          usable={{
            use: (item) => {
              setBag(false);
              setPick({ kind: "item", item });
            },
            // The bag is your own hero's: a stand-in you are playing carries its own.
            blocked: (item) =>
              act.id !== selfId ? `This is ${self?.name ?? "your hero"}'s pack. Play them to use what is in it.`
              : itemsHeld(act, item) <= 0 ? "You have none left."
              : !entries[`it:${item}`]?.spent ? undefined
              : fighting && !myTurn ? "It is not your turn."
              : `You have too few AP left for it this turn (${budget?.ap ?? 0}).`,
          }}
        />
      )}

      {foe && tierOf === foe.id && <SandboxTier key={foe.id} foe={foe} onClose={() => setTierOf(null)} />}

      {barMenu !== null && (
        <div className="zone-barmenu panel" role="dialog" aria-label="Choose what goes in this slot">
          <div className="zone-barmenu-head">
            <strong>Slot {barMenu < 9 ? barMenu + 1 : `Shift ${barMenu - 8}`}</strong>
            <span className="muted">Pick what goes here. Drag slots on the bar to swap them.</span>
            <button className="link" onClick={() => setBarMenu(null)}>Close</button>
          </div>
          <div className="zone-barmenu-list">
            {barChoices(act.abilities).map((key) => {
              const entry = entries[key];
              if (!entry) return null;
              return (
                <button key={key} className={`zone-barmenu-item ${bar[barMenu] === key ? "selected" : ""}`} title={entry.more} onClick={() => { arrange(assignSlot(bar, barMenu, key)); setBarMenu(null); }}>
                  <Icon name={entry.icon.name} color={entry.icon.color} size={27} flat={entry.icon.flat} />
                  <span>{entry.name}{entry.count !== undefined ? ` × ${entry.count}` : ""}</span>
                </button>
              );
            })}
            <button className="zone-barmenu-item" onClick={() => { arrange(assignSlot(bar, barMenu, "")); setBarMenu(null); }}><span>Leave it empty</span></button>
          </div>
        </div>
      )}

      {/* In a fight: the turn's Action Points and movement, whose turn it is, and the way to end it, over the bar. */}
      {shownFight && shownFighting && (
        <TimedTurnBar
          myTurn={myTurn}
          actor={act.name}
          waitingFor={waitingFor}
          round={shownFight.round}
          ap={shownBudget?.ap ?? 0}
          apMax={AP_MAX}
          apTurn={act.summon ? SUMMON_AP_TURN : AP_TURN}
          apCost={!myTurn ? null : pick ? (pick.kind === "ability" ? tacticNow(pick.id).cost : pick.kind === "item" ? ITEM_AP.throw : commonCostFor(act, pick.what, pick.what === "jump" && !!hover && isBlink(asState(state), act, hover))) : moveTip && !moveTip.none ? moveTip.ap : null}
          move={shownBudget?.move ?? 0}
          stride={shownBudget?.stride ?? 0}
          moveCost={myTurn && moveTip && !moveTip.none ? moveTip.cost : null}
          course={shownBudget?.course !== undefined && courseMarks(asState(state), act).length > 0 ? { now: shownBudget.course, max: Math.max(shownBudget.course, CHART.speed) } : undefined}
          deadline={enc?.deadline}
          onEnd={myTurn ? endTurn : undefined}
          extra={<>{pick || dev.tool ? <span className="hud-place">{place}</span> : null}{quick}</>}
          songs={songCalls}
        />
      )}

      <HudBar
        me={me}
        place={shownFight && shownFighting ? undefined : place}
        hp={foe ? { now: seen(foe).hp, max: foe.maxHp, shield: shieldOf(seen(foe)) } : { now: seen(act).hp, max: act.maxHp, shield: shieldOf(seen(act)) }}
        // The keys the party has found, on its one ring.
        chips={keys > 0 ? <span className="hud-chip" title="Keys to locked doors: any key opens any door">{keysText}</span> : undefined}
        slots={slots}
        // The combat sandbox's enemy being played: who it is, in the bottom row (its abilities are the top).
        slotsBelow={foe ? <SandboxEnemy foe={foe} /> : undefined}
        plaque={foe ? { tag: "T", n: unitTier(foe), name: `${foe.name}, tier ${unitTier(foe)}`, line: "Click to change its tier", onClick: () => setTierOf((open) => (open === foe.id ? null : foe.id)) } : undefined}
        onSlotMove={foe ? undefined : (from, to) => arrange(moveSlot(bar, from, to))}
        onSlotMenu={foe ? undefined : (index) => setBarMenu((open) => (open === index ? null : index))}
        // The off hand takes a lit torch: put one there to light it.
        torch={{
          rounds: act.torch ?? null,
          carried: act.items.torch ?? 0,
          light: !act.torch && (act.items.torch ?? 0) > 0 && !act.down && handFree ? () => reachFor({ type: "light", unit: act.id }, ITEM_AP.light, null) : undefined,
          stow: stowTorch,
          why: handWhy,
        }}
        // While the trade table is open it has the bag beside it already.
        onBag={() => !tradeWith && setBag((open) => !open)}
        onBook={() => !tradeWith && setBook((open) => !open)}
        // In a fight the emote wheel hangs off the side of the hotbar (out of one it is with the quick buttons).
        emote={shownFighting && !act.down && !phone ? <EmoteWheel onEmote={zone.emote} tab /> : undefined}
        menu={<OptionsMenu mainMenuBlocked={fighting ? "You're in a fight: win it or flee first." : caves && !atMouth ? "Walk back to the cave mouth first." : undefined} title={state.options.name ?? `Map ${code}`} subtitle={<>{state.options.biome} · {state.options.size}{state.options.tier ? ` · ${state.options.tier} ${state.options.tier === 1 ? "ring" : "rings"} out` : ""}</>} actions={[caves
          ? {
              label: "Climb out",
              icon: LEAVE,
              hint: !atMouth ? "The way out is the cave mouth: walk back to it to leave." : !fighting ? "Back up to the Harbor. The cave stays as you left it." : fleeBlock ? `In a fight: you can leave once you could flee it. ${fleeBlock}` : "Flee the fight and climb back up to the Harbor.",
              disabled: !atMouth || (fighting && !!fleeBlock),
              run: fighting ? fleeAndLeave : leave,
            }
          : {
              label: "Leave the map",
              icon: LEAVE,
              hint: !fighting ? "Back to the Harbor. The map stays as you left it." : fleeBlock ? `In a fight: you can leave once you could flee it. ${fleeBlock}` : "Flee the fight and go back to the Harbor.",
              disabled: fighting && !!fleeBlock,
              run: fighting ? fleeAndLeave : leave,
            },
        // A map the crew's own, not one from the dev toolbox: let go of it, to start the place afresh another time.
        ...(state.options.tier || state.options.voyage || caves
          ? [{
              label: crew.some((m) => m.zone?.code === code && m.id !== selfId && !mine.some((u) => u.id === m.id)) ? "Vote to abandon" : caves ? "Abandon the cave" : "Abandon this map",
              icon: LEAVE,
              tone: "danger" as const,
              hint: fighting || state.encounter ? "You can't let it go in a fight: see it through, or flee it first." : caves && !atMouth ? "Walk back to the cave mouth first." : "Give this map up and go back to the Harbor. With crewmates here, the crew votes on it. The place stays on the atlas, but is started afresh next time.",
              disabled: fighting || !!state.encounter || !!zone.vote || (caves && !atMouth),
              run: () => void abandonHere(),
            }]
          : [])]} />}
      >
        {shownFight && shownFighting ? null : quick}
      </HudBar>
    </div>
  );
}
