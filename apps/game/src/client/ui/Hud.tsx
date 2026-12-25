// The bottom bar: the one fixed piece of HUD every view shares. It is a
// board of the same tarred, lamplit timber as the fight's turn bar and the
// shops' shelves (zone/fight.css, shelf.css), trimmed in dull brass:
//
//                 where you stand .... what to do here
//        o o o          points          o o o o
//   +---------------------------------------------------------+
//   | [hand] |               (Lv 7)               | [   ] book |
//   | [    ] | [== health ==]      [== energy ==] | [   ]      |
//   | [hand] | ========== experience ============ | [bag] rest |
//   | [    ] | [ ][ ][ ][ ][ ][ ][ ][ ][ ][ ]     | [   ]      |
//   |        | [ ][ ][ ][ ][ ][ ][ ][ ][ ][ ]     | [   ] menu |
//   +---------------------------------------------------------+
//
// Left: what is in each hand (on a map, one over the other, as tall as the
// slots; elsewhere side by side). Brass corners, as on the logbook, finish
// the frame. In the middle: health, a plaque
// with the hero's level (it opens the logbook) and energy (gathering outings
// left today), the experience bar under them, and the slots under that.
// Right: the bag (I or B opens it too) with the gold in it under the bag's
// picture, and beside it a column of small tabs:
// the logbook, rest (or, in a fight, the emote wheel) and the menu. A view
// may hand the bar a turn (`turn`: the plaque is then its clock, pressed to
// end it) and points to show as pips over it (`pips`); none does now, a fight
// on the tiles having a turn bar of its own (zone/TurnBar.tsx). Nothing on the
// bar is labelled: pointing at a thing brings up a card over the bar saying
// what it is (a meter's numbers, an item's card as in the bag, what an
// ability does, a key).
//
// The slots are only there on a map (a zone), which hands them in as `slots`:
// two rows of ten, each something the hero can do in a fight (an ability, a
// common action, a thing from the pack), a button with its key (1 to 9 and 0
// for the top row, Shift with them for the bottom). Drag one onto another to
// swap them; a right-click chooses what goes there; the layout is kept per
// class (zone/hotbar.ts). Anywhere else (the Harbor, a hut, the pub, a shop)
// there is nothing to fight, so the bar is slim: the meters and the
// experience alone between the hands and the bag.
//
// I (or B) opens and closes the bag and L opens the logbook, unless you are
// typing. The bag's button does the same: press it again to put the bag away.
//
// A phone has no room for twenty slots across, nor keys to press them by. There the
// bar is laid out afresh (hud.css): the hands, the meters, the bag and its tabs in
// one row, experience under them, and under that one row of the slots at a time,
// as two lines of five big enough for a thumb, with a button beside them that
// switches to the other row. No keys are shown on it.

import { Children, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { dragSource, useDropTarget } from "../dragDrop";
import { ITEM_AP, RARITY_COLOR, heroExtras, isTwoHanded, loadoutOf, maxHpFor, parsePassiveLoadout, mealBonus, statsFrom, sumBonuses, atMaxLevel, xpToNext } from "@heylets/world";
import { api, type Me } from "../api";
import { Icon, ItemDetail, toOwned } from "../items";
import { PixelIcon } from "../PixelIcon";
import { NewsStar } from "./NewsStar";
import { BrassCorners } from "./BrassCorners";
import { AltMore } from "./AltMore";
import { LiquidMeter } from "./LiquidMeter";
import { ITEM_ICON } from "../zone/actionIcons";
import { logbookNews, openedLevel } from "../Logbook";
import { GOLD_ICON, ThingIcon } from "../thingIcons";
import { BAR_ROW } from "../zone/hotbar";
import { SEEN_MS, holdTap, type FingerPress } from "../holdTap";
import { PHONE_QUERY, TOUCH_QUERY, useMedia } from "../useMedia";
import { frozenClass, keepWheel, useAltFrozen } from "./altFreeze";
import "./hud.css";

/** A campfire: rest. */
const FIRE = ["....#.....", "....##....", "...###.#..", "..####.##.", "..#######.", ".###.####.", ".##...###.", "..##.###..", "#..####..#", ".########.", "#........#"];
/** A closed book, spine to the left: the logbook. */
const BOOK = [".#########", "#.########", "#.##....##", "#.########", "#.###..###", "#.########", "#.########", "#.########", "#.########", "#.#......#", ".#########"];
const HOURGLASS = ["########", ".#....#.", ".######.", "..####..", "...##...", "..#..#..", ".#.##.#.", ".######.", "########"];

/** A row of turn points: lit for those left, dark for those spent. */
export interface HudPips {
  label: string;
  now: number;
  max: number;
  kind: "ap" | "move" | "course";
  /** Said in the tooltip in place of "now of max left". */
  title?: string;
}

/** One of the nine slots, when the view fills them itself: something the hero can do now, by button or number key. */
/** How long a finger rests on a slot used by holding it (HudSlot.press) before it goes: as long as a hex's hold. */
const HOLD_USE_MS = 400;

export interface HudSlot {
  id: string;
  /** Its picture in the well (a name and accent colour from the item art); `flat` draws it as a flat glyph, not a little model. */
  icon: { name: string; color: string; flat?: boolean };
  name: string;
  /** What it costs and reaches, for the tooltip; and more about it. */
  line?: string;
  more?: string;
  /** A closer look, for its tooltip while Alt is held (AltMore): where an ability's numbers come from. Made only then. */
  detail?: () => ReactNode;
  /** How many are left of something that runs out. */
  count?: number;
  /** Turns until it can be used again. */
  wait?: number;
  /** Picked: waiting for its target. */
  picked?: boolean;
  /** Cannot be used right now: too few AP left, on cooldown, none to throw. */
  spent?: boolean;
  /** How a finger uses it, where a quick tap should not: by letting go after holding it, or
   *  by holding it until it goes (holdTap.ts). For what goes off at once in a fight, with nothing to aim. A held finger
   *  does not pick it up to move it then. None, or "tap": a tap uses it. */
  press?: FingerPress;
  /** A quick tap by finger on one that is held to be used (`press`): it did nothing, so say how it is used. */
  onQuickTap?(): void;
  run?(): void;
}

/** The meter on the right, across from health. Energy unless a view says otherwise. */
export interface HudMeter {
  /** What it counts, and (in `note`) a few words more, for its tooltip. */
  name: string;
  note?: string;
  now: number;
  max: number;
  kind: "focus" | "stamina";
}

interface Props {
  me: Me;
  /** One short line on where the hero stands, over the bar. */
  place?: ReactNode;
  /** The button for what can be done here. */
  children?: ReactNode;
  /** Hit points right now; omitted anywhere but on a map, where the hero is whole. `shield`: points of shield (Bolstered), shown after the HP. */
  hp?: { now: number; max: number; shield?: number };
  /** What the right-hand meter counts here. Left out, it is the hero's energy, read by the bar itself. */
  meter?: HudMeter;
  pips?: HudPips[];
  /** Small extras beside the points: "connecting…" while a place's connection is down, the keys held on a map. */
  chips?: ReactNode;
  /** The slots, on a map: two rows of ten, null for an empty one. Left out, the bar is slim, with no slots. */
  slots?: (HudSlot | null)[];
  /** Shown in place of the bottom row of slots, as tall as it (the combat sandbox's enemy being played): that row's slots are not drawn. */
  slotsBelow?: ReactNode;
  /** The player dragged slot `from` onto slot `to`. */
  onSlotMove?(from: number, to: number): void;
  /** The player asked to choose what goes in a slot (a right-click, or a click on an empty one). */
  onSlotMenu?(index: number): void;
  /** By finger: slot `index` was carried off the bar and let go. */
  onSlotOff?(index: number): void;
  /**
   * On a map, the off hand can hold a lit torch: rounds of light left on the one held (null with none), how many are
   * carried, `light` to light one into it, and `stow` to put the one held out and back in the pack (each absent when it cannot be done now; `why`
   * says why).
   */
  torch?: { rounds: number | null; carried: number; light?(): void; stow?(): void; why?: string };
  /** The turn: seconds left on it (null with no clock), and ending it when it is yours. */
  turn?: { seconds: number | null; onEnd?(): void; waitingFor?: string };
  /** In place of the hero's level on the crest (the combat sandbox's enemy): a number and its short tag ("T" for a tier), what it is, and what a press does. */
  plaque?: { tag: string; n: number; name: string; line: string; onClick(): void };
  /** Resting, where it can be done. */
  rest?: { run(): void; hint: string; disabled?: boolean };
  /** The emote wheel's button (EmoteWheel), in the lower tab off the left end: only where there is no resting (on a map, in a fight). */
  emote?: ReactNode;
  onBag?(): void;
  /** Why the bag cannot be opened right now. */
  bagBlocked?: string;
  onBook?(): void;
  /** The game menu's cog (an OptionsMenu). */
  menu: ReactNode;
}

/** Gold in a few characters, to fit under the bag: 950, 12.4k, 3.1m. */
export const shortGold = (n: number) => (n < 10_000 ? String(n) : n < 1_000_000 ? `${Math.floor(n / 100) / 10}k` : `${Math.floor(n / 100_000) / 10}m`);
const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]");

/** A tooltip's words: what the thing is, a line about it, more if there is more, the key that works it, and a closer look while Alt is held (`detail`). */
function Tip({ name, line, more, keys, detail }: { name: string; line?: string; more?: string; keys?: string; detail?: () => ReactNode }) {
  return (
    <div className="hud-tip-text">
      <strong>{name}{keys && <kbd>{keys}</kbd>}</strong>
      {line && <span>{line}</span>}
      {more && <span className="muted">{more}</span>}
      {detail && <AltMore what="where the numbers come from" more={detail} />}
    </div>
  );
}

export function HudBar({ me, place, children, hp, meter: given, pips = [], chips, slots, slotsBelow, plaque, onSlotMove, onSlotMenu, onSlotOff, torch, turn, rest, emote, onBag, bagBlocked, onBook, menu }: Props) {
  const c = me.character;
  // The pack is read out of its stored form (each row's JSON) when it changes, not every time the bar is drawn.
  const items = useMemo(() => me.inventory.map(toOwned), [me.inventory]);
  const worn = items.filter((i) => i.equipped);
  const weapon = worn.find((i) => i.slot === "main_hand");
  const offhand = worn.find((i) => i.slot === "off_hand");

  /** What the pointer is over on the bar, and where along it (in the board's own pixels), for the card that explains it. */
  const [tip, setTip] = useState<{ x: number; node: ReactNode; kept?: boolean } | null>(null);
  // A card a finger brought up goes at the next press anywhere (a press on the bar brings up its own).
  const kept = !!tip?.kept;
  // Holding Alt keeps the card that was up, to move onto and scroll (altFreeze.ts).
  const shownTip = useAltFrozen(tip);
  useEffect(() => {
    if (!kept) return;
    const close = () => setTip(null);
    addEventListener("pointerdown", close, { capture: true });
    return () => removeEventListener("pointerdown", close, { capture: true });
  }, [kept]);
  /** A finger down on a slot that a tap does not use (HudSlot.press): which, and the wait for it to go of itself. */
  const held = useRef<{ id: string; timer: number; used: boolean; since: number } | null>(null);
  const [holding, setHolding] = useState<string | null>(null);
  /** With Hold to confirm off, a finger brings up a slot's card only by holding the slot, and only while it does: a tap
   *  uses the slot and shows nothing. With it on, a tap shows the card, as on the rest of the bar. */
  const holdOn = useSyncExternalStore(holdTap.subscribe, holdTap.get);
  const reading = useRef(0);
  const letGo = () => {
    if (held.current) clearTimeout(held.current.timer);
    setHolding(null);
    if (!reading.current) return;
    clearTimeout(reading.current);
    reading.current = 0;
    setTip(null);
  };
  useEffect(() => () => clearTimeout(reading.current), []);
  const board = useRef<HTMLDivElement>(null);
  // React passes pointer events up out of a portal as if it were inside the thing that drew it (the menu's window is
  // the cog's), though on screen it is not: over one of those, the pointer is not over the thing at all.
  const inside = (e: ReactPointerEvent<HTMLElement>) => e.currentTarget.contains(e.target as Node);
  /** The card for `node`, over `thing`. `kept` (a finger's tap): it stays up until the next press anywhere. */
  const tipOver = (thing: HTMLElement, node: ReactNode, kept = false) => {
    const el = board.current;
    if (!el) return;
    const at = el.getBoundingClientRect();
    const r = thing.getBoundingClientRect();
    // The view may be zoomed (the UI scale): measured on the screen, placed in the board's own pixels.
    const zoom = at.width / (el.offsetWidth || at.width);
    setTip({ x: (r.left + r.width / 2 - at.left) / zoom, node, kept });
  };
  /** Pressing something on the bar: a finger's press shows its card (there is no hovering a touch screen), any other hides it. */
  const pressTip = (e: ReactPointerEvent<HTMLElement>, node: ReactNode) => (e.pointerType === "touch" ? tipOver(e.currentTarget, node, true) : setTip(null));
  /** Pressing a slot: a finger has to rest on it for its card to come up (letGo takes it away again). */
  const pressSlot = (e: ReactPointerEvent<HTMLElement>, node: ReactNode) => {
    if (holdOn || e.pointerType !== "touch") return pressTip(e, node);
    const thing = e.currentTarget;
    clearTimeout(reading.current);
    reading.current = window.setTimeout(() => tipOver(thing, node, true), SEEN_MS);
  };
  const hover = (node: ReactNode) => ({
    onPointerEnter: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.pointerType !== "touch" && inside(e)) tipOver(e.currentTarget, node);
    },
    // A finger lifting leaves the thing too: its card stays, until the next press.
    onPointerLeave: (e: ReactPointerEvent<HTMLElement>) => e.pointerType !== "touch" && setTip(null),
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => pressTip(e, node),
    // Onto the menu's window (or anything else it drew elsewhere): gone, as it would be on leaving.
    onPointerOver: (e: ReactPointerEvent<HTMLElement>) => !inside(e) && setTip(null),
  });

  /** The same for an empty slot, whose card a finger brings up as a filled one's. */
  const slotHover = (node: ReactNode) => ({ ...hover(node), onPointerDown: (e: ReactPointerEvent<HTMLElement>) => pressSlot(e, node), onPointerUp: letGo, onPointerCancel: letGo });

  // Energy (gathering outings left today) is always on the right. A view that keeps its own count (the Harbor, a
  // hut) hands it in, fresh after each outing or rest; anywhere else the bar reads it once, on the way in.
  const [energy, setEnergy] = useState<{ left: number; max: number } | null>(null);
  const heroId = me.character ? me.player.id : null;
  useEffect(() => {
    if (given || !heroId) return;
    let live = true;
    api.energy().then((e) => live && setEnergy(e)).catch(() => {});
    return () => {
      live = false;
    };
  }, [!!given, heroId]);
  const meter: HudMeter | undefined = given ?? (energy ? { name: "Energy", note: "gathering outings left today", now: energy.left, max: energy.max, kind: "stamina" } : undefined);

  // On a phone, one row of the slots is shown at a time: which one (0 the top row, 1 the bottom).
  const phone = useMedia(PHONE_QUERY);
  const finger = useMedia(TOUCH_QUERY);
  const [row, setRow] = useState(0);

  // The newest slots, for the key handler, which is not rebound each time they change.
  const slotsNow = useRef(slots);
  slotsNow.current = slots;

  // How much of the bottom of the screen the bar takes (its board and the pips over it, not the "here" strip), as
  // --hud-h on the page: whatever a view floats over the bottom (a minigame's controls) sits clear above it.
  // --hud-all-h is the same with the "here" strip counted in: what must clear that as well (the talk).
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const shown = [...el.children].filter((k) => k.getBoundingClientRect().height > 0);
      const tops = shown.filter((k) => !k.classList.contains("hud-here")).map((k) => k.getBoundingClientRect().top);
      if (tops.length === 0) return;
      const all = shown.map((k) => k.getBoundingClientRect().top);
      document.documentElement.style.setProperty("--hud-h", `${Math.max(0, Math.round(innerHeight - Math.min(...tops)))}px`);
      document.documentElement.style.setProperty("--hud-all-h", `${Math.max(0, Math.round(innerHeight - Math.min(...all)))}px`);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      removeEventListener("resize", measure);
      document.documentElement.style.removeProperty("--hud-h");
      document.documentElement.style.removeProperty("--hud-all-h");
    };
  }, [c === null, !!slots]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if ((k === "b" || k === "i") && onBag && !bagBlocked) onBag();
      if (k === "l" && onBook) onBook();
      // A map's slots answer to their numbers, 1 to 9 and then 0: the top row plain, the bottom row with Shift.
      const digit = /^Digit([0-9])$/.exec(e.code)?.[1];
      const col = digit === undefined ? -1 : (Number(digit) + 9) % 10;
      const slot = col >= 0 && col < BAR_ROW ? slotsNow.current?.[col + (e.shiftKey ? BAR_ROW : 0)] : undefined;
      if (slot?.run && !slot.spent) slot.run();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [onBag, onBook, bagBlocked]);

  // Dragging one slot of the bar onto another swaps them; the torch dragged onto the off hand lights one there.
  // What the slots hold is only known further down, so the targets read it from here when something is dropped.
  const rack = useRef<{ shown: (HudSlot | null)[]; move(from: number, to: number): void; light?: () => void }>({ shown: [], move: () => {} });
  const slotDrop = useDropTarget(
    (thing, el) => thing.kind === "slot" && Number(el.dataset.rack) !== thing.index,
    (thing, el) => thing.kind === "slot" && rack.current.move(thing.index, Number(el.dataset.rack)),
  );
  const handDrop = useDropTarget(
    (thing) => thing.kind === "slot" && rack.current.shown[thing.index]?.id === "it:torch" && !!rack.current.light,
    () => rack.current.light?.(),
  );
  /** A slot as something to drag: pressing it also hides its tip (a finger resting on it shows it, until it is carried
   *  off or let go). One used by holding it or letting go of it (HudSlot.press) is not picked up by a finger. */
  const slotDrag = (i: number, s: HudSlot | null, tip: ReactNode) => {
    const d = dragSource({ kind: "slot", index: i }, { onLift: () => { letGo(); setTip(null); held.current = null; }, still: !holdOn, onMiss: (over) => !root.current?.contains(over) && onSlotOff?.(i) });
    return {
      ...d,
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        pressSlot(e, tip);
        held.current = null;
        if (e.pointerType !== "touch") return d.onPointerDown?.(e);
        if (!s?.press || s.press === "tap") {
          // Letting go after reading its card uses it, as a tap does: a browser may not count so long a press as a click.
          if (!holdOn && s) held.current = { id: s.id, used: false, timer: 0, since: e.timeStamp };
          return d.onPointerDown?.(e);
        }
        if (!s.run || s.spent) return;
        const run = s.run;
        if (s.press === "release") {
          held.current = { id: s.id, used: false, timer: 0, since: e.timeStamp };
          return;
        }
        const press = { id: s.id, used: false, since: e.timeStamp, timer: window.setTimeout(() => {
          press.used = true;
          setHolding(null);
          setTip(null);
          navigator.vibrate?.(15);
          run();
        }, HOLD_USE_MS) };
        held.current = press;
        setHolding(s.id);
      },
      onPointerUp: (e: ReactPointerEvent<HTMLElement>) => {
        letGo();
        const press = held.current;
        if (!s || s.press === "hold" || !press || press.id !== s.id || press.used) return;
        // A finger's press stays with the slot it began on: slid off it, letting go calls it off.
        if (!e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) return;
        if (e.timeStamp - press.since < SEEN_MS && s.press === "release") return s.onQuickTap?.();
        press.used = true;
        setTip(null);
        if (!s.spent) s.run?.();
      },
      onPointerCancel: letGo,
    };
  };
  if (!c) return <div className="hud slim" ref={root}><div className="hud-rack"><span className="hud-caps">{children}{menu}</span></div></div>;

  /**
   * A hand's slot: what it holds, with its card. On a map, the off hand's shows a lit torch there (a click puts it away,
   * and a shield is taken up again); or, carrying torches, the bar's torch dropped on it lights one into it. A
   * plain click never does: it would set a shield aside unasked.
   */
  const handSlot = (hand: "main" | "off") => {
    const worn = hand === "main" ? weapon : offhand;
    const slot = hand === "main" ? "main_hand" : "off_hand";
    if (torch && torch.rounds !== null && hand === "off") {
      const line = `${torch.rounds} rounds of light left.${offhand ? " Your shield is set aside while you hold it." : ""}`;
      const back = worn ? `take up your ${worn.name} again` : "free the hand";
      const away = torch.stow ? `Click to put it out, stow it in your pack and ${back}. ${ITEM_AP.stow} AP in a fight.` : `${torch.why ?? "You cannot put it away now."} Putting it away takes ${ITEM_AP.stow} AP in a fight.`;
      return (
        <button
          key={slot}
          className={`hud-slot hand lit ${torch.stow ? "" : "spent"}`}
          aria-label="Put away the lit torch in your off hand"
          aria-disabled={!torch.stow}
          onClick={() => torch.stow?.()}
          {...hover(<Tip name="Lit torch" line={line} more={`${away} It burns down only while a fight goes on. Throw it from the bar to leave it burning on the ground.`} />)}
        >
          <Icon name={ITEM_ICON.torch.name} color={ITEM_ICON.torch.color} size={34} />
          <span className="hud-count">{torch.rounds}</span>
        </button>
      );
    }
    // An empty off hand beside a two-handed weapon: the weapon, ghosted, for it is held in both (as in the bag).
    const both = hand === "off" && !worn && weapon && isTwoHanded(weapon.ref) ? weapon : null;
    const card = worn ? <ItemDetail item={worn} equipped classId={c.class_id} level={c.level} /> : both ? <Tip name="Off hand" line={`Your ${both.name} is held in both hands.`} /> : hand === "main" ? <Tip name="Nothing in hand" line="Bare fists: all you can do in a fight is punch." /> : <Tip name="Off hand" line="Empty." />;
    const icon = worn ? <Icon name={worn.icon} color={RARITY_COLOR[worn.rarity]} size={40} /> : both ? <Icon name={both.icon} color={RARITY_COLOR[both.rarity]} size={40} /> : null;
    if (torch && torch.rounds === null && torch.carried > 0 && hand === "off") {
      // What the hand holds, as anywhere else; and the bar's torch dragged here lights one into it.
      const what = `hold it up${offhand ? " (your shield set aside)" : ""}`;
      const hint = torch.light ? `Drag the torch here from the bar to light one and ${what}. ${ITEM_AP.light} AP in a fight.` : (torch.why ?? "You cannot light one now.");
      return (
        <span key={slot} className={`hud-slot hand ${both ? "both-hands" : ""}`} {...handDrop} {...hover(<>{card}<Tip name="A torch" line={hint} more={`${torch.carried} carried.`} /></>)}>
          {icon}
        </span>
      );
    }
    return (
      <span key={slot} className={`hud-slot hand ${both ? "both-hands" : ""}`} {...hover(card)}>
        {icon}
      </span>
    );
  };

  const shown = slots ?? [];
  rack.current = { shown, move: (from, to) => onSlotMove?.(from, to), light: torch?.light };

  // Gear, and today's pub meal, as the maps count them.
  const loadout = loadoutOf(worn);
  const bonus = sumBonuses(loadout.bonus, mealBonus(c, Date.now()));
  const stats = statsFrom((k) => c[k] + (bonus[k] ?? 0));
  const maxHp = hp?.max ?? maxHpFor(stats, c.level, heroExtras(c.class_id, openedLevel(c), loadout, parsePassiveLoadout(c.passive_loadout)));
  const nowHp = hp?.now ?? maxHp;
  const next = xpToNext(c.level);
  const news = logbookNews(c);
  const pipRow = (p: HudPips) => (
    <span key={p.label} className={`hud-pips ${p.kind}`} title={p.title ?? `${p.label}: ${p.now} of ${p.max} left`}>
      {Array.from({ length: Math.max(p.max, p.now) }, (_, i) => <i key={i} className={i < p.now ? "on" : ""} />)}
    </span>
  );

  /** One of a map's slots: what the hero can do, a button with its key; any of them can be dropped on and asked to hold something else. */
  const slotButton = (s: HudSlot | null, i: number) => {
    const lower = i >= BAR_ROW;
    const digit = ((i % BAR_ROW) + 1) % 10;
    const keys = `${lower ? "Shift " : ""}${digit}`;
    const arrange = {
      "data-rack": i,
      ...slotDrop,
      onContextMenu: (e: MouseEvent) => {
        e.preventDefault();
        // A long press on a phone is also a right-click: not while it is bringing up the slot's card.
        if (!reading.current) onSlotMenu?.(i);
      },
    };
    if (!s) {
      return <button key={`empty${i}`} className="hud-slot act empty" aria-label={`Empty slot ${keys}`} onClick={() => onSlotMenu?.(i)} {...arrange} {...slotHover(<Tip name="Empty slot" line={onSlotMenu ? `${finger ? "Tap" : "Click"} to choose what goes here.` : "Drag a slot here to move it."} more={onSlotMenu ? finger ? "Hold a slot and drag it onto another to swap them, or off the bar to change it." : "Drag a slot onto another to swap them; right-click one to change it." : undefined} keys={keys} />)} />;
    }
    const tip = <Tip name={s.name} line={s.line} more={finger && s.press && s.press !== "tap" ? [s.more, s.press === "hold" ? "Hold it to use it." : "Hold it, then let go to use it."].filter(Boolean).join(" ") : s.more} keys={keys} detail={s.detail} />;
    return (
      <button
        key={s.id}
        className={`hud-slot act ${s.picked ? "picked" : ""} ${s.spent ? "spent" : ""} ${s.wait ? "cooling" : ""} ${holding === s.id ? "holding" : ""}`}
        style={{ "--hold-ms": `${HOLD_USE_MS}ms` } as CSSProperties}
        aria-label={s.name}
        aria-pressed={!!s.picked}
        aria-disabled={!s.run || !!s.spent}
        onClick={(e) => {
          // A finger's press on one a tap does not use: it only showed its card (or has used it already).
          const press = held.current;
          held.current = null;
          // (A click from the keyboard, `detail` 0, is no finger's.)
          if (press?.id === s.id && e.detail > 0) return;
          if (!s.spent) s.run?.();
        }}
        {...arrange}
        onContextMenu={(e: MouseEvent) => {
          // A long press on a phone is also a right-click: not when it has just been held to use.
          if (held.current?.id === s.id) return e.preventDefault();
          arrange.onContextMenu(e);
        }}
        {...hover(tip)}
        onPointerLeave={(e: ReactPointerEvent<HTMLElement>) => {
          letGo();
          if (e.pointerType !== "touch") setTip(null);
        }}
        {...slotDrag(i, s, tip)}
      >
        <Icon name={s.icon.name} color={s.icon.color} size={30} flat={s.icon.flat} />
        {s.wait ? <span className="hud-wait" aria-label={`${s.wait} turn${s.wait === 1 ? "" : "s"} to wait`}>{s.wait}</span> : s.count !== undefined && <span className="hud-count">{s.count}</span>}
        <span className="hud-key">{lower ? "⇧" : ""}{digit}</span>
      </button>
    );
  };

  return (
    <div className={`hud ${slots ? "full" : "slim"}`} ref={root} role="toolbar" aria-label="Your hero">
      {(place || Children.toArray(children).length > 0) && (
        <div className="hud-here">
          {place && <span className="hud-place">{place}</span>}
          {children}
        </div>
      )}

      <div className="hud-points">
        <span className="hud-points-side">{pips.map(pipRow)}</span>
        <span className="hud-points-side end">{chips}</span>
      </div>

      <div className="hud-rack" ref={board} onPointerLeave={(e) => e.pointerType !== "touch" && setTip(null)}>
        {/* Brass corners, as on the logbook's cover. */}
        <BrassCorners />
        {/* Left: weapon and shield. */}
        <span className="hud-side">
          {/* Each with the card it has in the bag. On a map the off hand can take a lit torch instead. */}
          <span className="hud-hands">
            {handSlot("main")}
            {handSlot("off")}
          </span>
        </span>

        <span className="hud-core">
          {/* The level on a crest of brass and wood with a ribbon behind it, standing over the board's top edge: it opens the
              logbook (or, handed a turn, it is the turn's clock). */}
          <span className="hud-crest">
            <i className="hud-crest-tail l" aria-hidden />
            <i className="hud-crest-tail r" aria-hidden />
            {turn ? (
              <button
                className={`hud-plaque turn ${turn.onEnd ? "mine" : ""} ${turn.seconds !== null && turn.seconds <= 15 ? "low" : ""}`}
                aria-label={turn.onEnd ? "End turn" : "Waiting"}
                disabled={!turn.onEnd}
                onClick={turn.onEnd}
                {...hover(<Tip name={turn.onEnd ? "End your turn" : `Waiting for ${turn.waitingFor ?? "the others"}`} line={turn.seconds !== null ? `${turn.seconds} seconds left on the turn` : undefined} />)}
              >
                <PixelIcon rows={HOURGLASS} size={12} />
                {turn.seconds !== null ? <span>{turn.seconds}</span> : <span>{turn.onEnd ? "End" : "…"}</span>}
              </button>
            ) : plaque ? (
              <button className="hud-plaque" aria-label={`${plaque.name}: ${plaque.line}`} onClick={plaque.onClick} {...hover(<Tip name={plaque.name} line={plaque.line} />)}>
                <small>{plaque.tag}</small>
                <span>{plaque.n}</span>
              </button>
            ) : (
              <button className={`hud-plaque ${news ? "news" : ""}`} aria-label="Logbook" disabled={!onBook} onClick={onBook} {...hover(<Tip name={`${c.name}, level ${c.level}`} line={news ? "Something to spend, pick or see in the logbook" : "Open the logbook"} keys="L" />)}>
                <small>Lv</small>
                <span>{c.level}</span>
              </button>
            )}
            {/* Beside the plaque, not in it: the plaque is cut to its octagon, and would cut the star off. */}
            {!turn && !plaque && news && <NewsStar at="point" />}
          </span>
          {/* Health and energy, end to end: tall at the outer ends, tapering to meet under the crest, each filling from its
              outer end. Their numbers are in their tooltips. */}
          <span className="hud-gauges">
            <span className="hud-meter" {...hover(<Tip name="Health" line={`${nowHp} of ${maxHp} hit points${hp?.shield ? `, and a shield of ${hp.shield}` : ""}`} />)}>
              <LiquidMeter kind="hp" now={nowHp} max={maxHp} shield={hp?.shield} w={60} h={6} />
            </span>
            {meter ? (
              <span className="hud-meter" {...hover(<Tip name={meter.name} line={`${meter.now} of ${meter.max}${meter.note ? ` · ${meter.note}` : ""}`} />)}>
                <LiquidMeter kind={meter.kind} now={meter.now} max={meter.max} w={60} h={6} />
              </span>
            ) : (
              <span className="hud-meter none" aria-hidden />
            )}
          </span>

          {/* Experience, right under the meters. */}
          <span className="hud-xp" {...hover(<Tip name="Experience" line={atMaxLevel(c.level) ? "Max level: as high as heroes go" : `${c.xp} of ${next} to level ${c.level + 1}`} />)}>
            <i style={{ width: `${atMaxLevel(c.level) ? 100 : (100 * c.xp) / next}%` }} />
          </span>

          {/* On a map: what the hero can do, two rows of ten. */}
          {slots && (phone && !slotsBelow ? (
            // A phone: one row at a time, and the button that switches to the other.
            <span className="hud-slots one-row" style={{ "--cols": BAR_ROW } as CSSProperties}>
              {shown.slice(row * BAR_ROW, (row + 1) * BAR_ROW).map((s, k) => slotButton(s, row * BAR_ROW + k))}
              <button type="button" className="hud-row-switch" aria-label={row === 0 ? "Show the bottom row of the bar" : "Show the top row of the bar"} onClick={() => setRow((r) => 1 - r)}>
                <i className={row === 0 ? "on" : ""} aria-hidden />
                <span className="hud-row-arrows" aria-hidden />
                <i className={row === 1 ? "on" : ""} aria-hidden />
              </button>
            </span>
          ) : (
            <span className="hud-slots" style={{ "--cols": BAR_ROW } as CSSProperties}>
              {shown.slice(0, BAR_ROW * (slotsBelow ? 1 : 2)).map(slotButton)}
              {slotsBelow && <span className="hud-slots-below">{slotsBelow}</span>}
            </span>
          ))}
        </span>

        {/* Right: the bag, and beside it the tabs for the logbook, rest (or, in a fight, the emote wheel) and the menu. */}
        <span className="hud-side end">
          <button
            className="hud-slot bag"
            aria-label="Sea bag"
            disabled={!onBag || !!bagBlocked}
            onClick={onBag}
            {...hover(<Tip name="Sea bag" line={bagBlocked ?? `${c.gold} gold${me.carry ? ` · ${me.carry.carried} of ${me.carry.limit} squares filled` : ""}`} keys="I" />)}
          >
            {/* The sea bag itself, as a thing: drawn in the round like everything that goes in it. */}
            <Icon name="sea-bag" color="#e0b12e" size={40} />
            {/* And the gold in it, under it. */}
            <span className="hud-gold" aria-label={`${c.gold} gold`}>
              <ThingIcon icon={GOLD_ICON} size={16} />
              <span>{shortGold(c.gold)}</span>
            </span>
          </button>
          <span className="hud-tabs">
            <button className={`hud-tab ${news ? "news" : ""}`} aria-label="Logbook" disabled={!onBook} onClick={onBook} {...hover(<Tip name="Logbook" line={news ? "Something to spend, pick or see" : "Your hero, stats and skills"} keys="L" />)}>
              <PixelIcon rows={BOOK} size={11} />
            </button>
            {rest && (
              <button className="hud-tab" aria-label="Rest" disabled={rest.disabled} onClick={rest.run} {...hover(<Tip name="Rest" line={rest.hint} />)}>
                <PixelIcon rows={FIRE} size={11} />
              </button>
            )}
            {!rest && emote && (
              <span className="hud-tab emote" {...hover(<Tip name="Emotes" line="Wave, cheer, bow, dab, floss, dance, do the running man, breakdance or sit down. It costs nothing and takes no turn." keys="G" />)}>
                {emote}
              </span>
            )}
            <span className="hud-tab cog" {...hover(<Tip name="Menu" line="Settings, your account and the way out" keys="Esc" />)}>{menu}</span>
          </span>
        </span>

        {/* What the pointer is over, explained: a card over the bar, above that thing. */}
        {shownTip.value && <div className={`hud-tip timber ${frozenClass(shownTip.frozen)}`} style={{ left: `clamp(150px, ${shownTip.value.x}px, calc(100% - 150px))` }} role="tooltip" onWheel={keepWheel}>{shownTip.value.node}</div>}
      </div>
    </div>
  );
}

/** For views (or moments) with no bottom bar: the cog and a few chips, tucked into the top-right corner. */
export function HudCorner({ children, menu }: { children?: ReactNode; menu: ReactNode }) {
  return <div className="hud-corner">{children}{menu}</div>;
}
