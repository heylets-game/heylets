// The sea bag: a window down the right-hand side of the view, as tall as
// what is in it and centred top to bottom, with the view still in sight
// beside it. At the top, the hero's eight equipment slots laid out as
// they are worn, each the size of what goes in it (a tall slot for each
// hand, helm over coat, the small things between). Under them the pack: a
// grid twelve squares across and five down, where every thing takes up its
// own footprint (a ring one square, a coat two by three, a staff two by
// four) and a material sits in stacks, a square a stack.
//
// A chest opened in the hut is a second window of the same screen: the same
// grid, twelve across and as many rows deep as the chest is big, in the
// middle of the view with the bag beside it. The two share one hand, so a
// thing lifted out of either can be set down in the other.
//
// The town chest, in the Harbor's square, is the same again: the crew's own
// store in the chest's place, with its tabs across the top (chest/TownChest.tsx
// reads it and draws them). A general tab is a grid like any chest's. The
// materials tab and the charters tab are laid out their own way, a place for
// each thing, and take what is dropped anywhere on them.
//
// A trade with a crewmate is a third window of the same screen, in the chest's
// place: their side of the table above, yours below. Your side is a grid
// like a chest's: things go onto it out of the pack and come back the same
// ways, and stay yours until both of you have accepted (TradePanel.tsx).
//
// A hero with a party has a Party button by their name: it opens a window in the
// chest's place with every other hero of the party's pack, each in a box of its
// own (PartyBags.tsx). Anything in the pack let go over a box goes to that hero;
// a thing dragged out of a box onto the bag comes into this one's pack. Their
// cards on the view (CrewRoster.tsx) take things out of the pack the same way,
// with no window open (partyDrop.ts).
//
// It is handled like a chest of real things:
//   click          pick a thing up; it follows the pointer
//   drag           the same in one move: press, carry, let go where it should lie
//   click again    set it down where the outline shows. Onto one other
//                  thing in the same grid, the two change places and you
//                  are left holding that one. Onto an equipment slot, it is worn.
//   shift + click  wear it, or take it off, straight away; with a chest
//                  open, send it across to the other grid instead
//   right click    put back what you are holding (so does Escape); with a
//                  chest open, on a stack of material: move part of it across
// Pointing at a thing shows its card, compared with what is worn. A strip
// between the gear and the pack names the hero and totals what the gear
// gives (hit points, armor, weapon power); with gear in hand it offers to
// sell it or send it home instead. Where
// things lie is remembered per browser (ui/packLayout.ts); the server only
// counts squares. Stats and skills are in the logbook (Logbook.tsx).
//
// A thing sent between the bag and a chest is drawn where it is going at
// once, before the server has answered: the moves are sent one at a time, in
// order, and each is shown over what the server last said until its answer
// (and the fresh lists after it) are in. A move the server refuses goes back.
//
// Gear put on or taken off is shown the same way (wearAhead.ts): the piece is
// in its slot, or back in the pack, at the click, and what it replaced has
// come off. The hero out in the view is drawn in it at once too (ownLook.ts).
// If the server refuses, the piece goes back and the bag says why.
//
// What there is to drink or throw (potions, flasks, bombs) lies in the pack in
// stacks like a material's, and stays in the pack: it is not stowed or
// traded. Opened on a map, one can be taken in hand out of the bag
// (shift-click it, or lift it and press Use): the bag closes and the map asks
// where it goes. While a fight is on the gear worn stays as it is; the pack
// can still be looked through.

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { CatchPanel } from "./CatchPanel";
import { DetailedStats } from "./DetailedStats";
import { LogbookButton, openedLevel } from "./Logbook";
import { CARRY_FORMULA, PACK_ROWS, RARITY_COLOR, STACK_MAX, THROWABLES, equipProblem, outfitOf, loadoutOf, maxHpFor, heroExtras, parsePassiveLoadout, sellPrice, stackSlots, charterName, type Charter, TOWN_STACK_MAX, statsFrom, comparedWith } from "@heylets/world";
import { api, type Me } from "./api";
import { useAct } from "./useAct";
import { PHONE_QUERY, TOUCH_QUERY, useMedia } from "./useMedia";
import { frozenClass, keepWheel, useAltFrozen } from "./ui/altFreeze";
import { Icon, ItemDetail, ItemTile } from "./items";
import { SplitPrompt, StackIcon, stackName, type Stack } from "./ui/Slots";
import { uiZoom } from "./uiScale";
import { useMovable } from "./DragPanel";
import { BrassCorners } from "./ui/BrassCorners";
import { useDropTarget } from "./dragDrop";
import { giveProblem, partyCarry } from "./partyDrop";
import { PartyBags, thingOf, type PartyPack } from "./PartyBags";
import { ownLook } from "./ownLook";
import { withLook } from "./render/sprites";
import "./ui/slots.css";
import { type CharterSlot, type OpenChest, type OpenTown, type OpenTrade, type Usable } from "./bag/open";
import { countKey, iconPx, type Held, type Splittable, type Zone } from "./bag/things";
import { bagLayout } from "./bag/sizes";
import { PackGrid } from "./bag/PackGrid";
import { CardSheet, CharterDetail, ConsumableDetail, MaterialDetail, PARTY_HOW } from "./bag/cards";
import { useContents } from "./bag/useContents";
import { SIDE_VERBS } from "./bag/rules";
import { useInHand } from "./bag/useInHand";
import { Doll, TORCH_SLOT, type LitTorch } from "./bag/Doll";
import { usePartyPacks } from "./bag/usePartyPacks";
import { TradeWindow } from "./bag/TradeWindow";
import { ChestWindow } from "./bag/ChestWindow";
import { TownWindow } from "./bag/TownWindow";

interface Props {
  me: Me;
  refresh(): Promise<unknown>;
  onClose(): void;
  /** Open the logbook, from a button under the hero's name. No button without it. */
  onLogbook?(): void;
  /** On the atlas: a charter can be put from here into the slot of the place picked. */
  stones?: CharterSlot;
  /** Opened on a map: gear can be changed, but the catch stays at home. */
  onIsland?: boolean;
  /** A chest of the hut, open beside the bag. `refresh` must re-read the hut as well. */
  chest?: OpenChest | null;
  /** A trade with a crewmate, open beside the bag in a chest's place. */
  trade?: OpenTrade | null;
  /** The crew's town chest, open beside the bag in a chest's place. `refresh` re-reads the pack. */
  town?: OpenTown | null;
  /** On a map: what there is to drink or throw can be used from here. */
  usable?: Usable;
  /** Why the gear worn cannot be changed just now (a fight is on), if it cannot. */
  gearLocked?: string;
  /** On a map, a lit torch held in the off hand: it is shown in that hand's slot, over what is worn there (set aside while it is held). */
  torch?: LitTorch;
  /**
   * On a map: something dragged out of a loot window (zone/LootPanel.tsx, a "loot" drag in dragDrop.ts carrying its
   * index there, and its own number where it has one) was dropped anywhere on the bag. The server
   * decides where in the pack it lands.
   */
  onLootDrop?: (index: number, uid?: number) => void;
}

export function InventoryScreen({ me, refresh, onClose, onLogbook, onIsland = false, chest = null, trade = null, town = null, usable, gearLocked, stones, torch, onLootDrop }: Props) {
  /** Loot dragged from a body or chest is dropped on the bag: it is taken. The bag lights up while it is over it. */
  // The bag is moved by its frame: its plate, its top and bottom rows and the strip between the gear and the pack,
  // never from the gear or the pack, where a press picks something up.
  const move = useMovable<HTMLDivElement>("bag", (target, panel) => target === panel || !!target.closest(".win-plate, .bag-top, .bag-strip, .bag-foot"));
  const lootDrop = useDropTarget(
    (thing) => (thing.kind === "loot" && !!onLootDrop) || (thing.kind === "party" && thing.from !== me.player.id),
    (thing) => {
      // The thing's own number, as it was when the drag began: the list may have moved under it since.
      if (thing.kind === "loot") onLootDrop?.(thing.index, thing.uid);
      // Out of a party member's pack (PartyBags.tsx), into this hero's.
      if (thing.kind === "party") void party.move(thing.from, me.player.id, thing.thing);
    },
  );
  /** Why a move was not even sent: no room on the other side. */
  const [refused, setRefused] = useState<string | null>(null);
  /** The party's packs, open beside the bag or not (bag/usePartyPacks.ts). */
  const party = usePartyPacks({ me, refresh, setRefused });
  /** A thing of this hero's given to a party member (let go over their box, or their card on the view). */
  const partyGive = (to: string, s: Stack, from: Held["from"]) => {
    // Nothing goes out of a chest or off a trade's table this way; what is worn is taken off first.
    if (from === "worn") return setRefused("Take it off first: what is worn cannot be handed over.");
    if (from === "pack" && !trade) void party.move(me.player.id, to, thingOf(s));
  };
  /** Put a charter into the atlas's slot, or say why it will not go. */
  const putCharter = (stone: Charter) => {
    if (!stones) return;
    const why = stones.blocked(stone);
    if (why) setRefused(why);
    else stones.put(stone);
  };
  const c = me.character!;
  const { busy, error, act } = useAct(refresh);
  const [catchOpen, setCatchOpen] = useState(false);
  /** Minimized to its title, as the other windows can be. Only while it is open: it opens again whole. */
  const [folded, setFolded] = useState(false);
  /** A finger is what points here: the words say tap and hold, not shift-click and right-click. */
  const touch = useMedia(TOUCH_QUERY);
  /** A phone, held either way: some buttons are cut to a word. */
  const phone = useMedia(PHONE_QUERY);
  /** The detailed stats window, open over the bag. */
  const [statsOpen, setStatsOpen] = useState(false);
  /** A stack of material being split across to the other grid. */
  const [split, setSplit] = useState<{ stack: Splittable; into: boolean; at: { x: number; y: number } } | null>(null);
  /** The view's width in the screen's own pixels: a chest's squares shrink to fit beside the bag. */
  const [viewW, setViewW] = useState(() => innerWidth / uiZoom());
  const [viewH, setViewH] = useState(() => innerHeight / uiZoom());
  useEffect(() => {
    const on = () => (setViewW(innerWidth / uiZoom()), setViewH(innerHeight / uiZoom()));
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);

  /** What lies in the pack and in the window beside it, and moving things between them (bag/useContents.ts). */
  const bag = useContents({ me, chest, town, trade, act, setRefused });
  const { items, worn, wornStacks, stacks, layout, packHeld, packUsed, tab, own, box, gridded, sideOpen, kept, chestStacks, inside, looseDecor, chestTotal, chestRows, chestLayout, chestUsed, chestFree, theirStacks, theirShapes, theirLayout, rules, wearing, wear, putAll, moveIn, moveOut, stacksOf, layoutOf, shapesOf, rememberIn, tidy } = bag;
  const { fixed, inProblem, outProblem } = rules;
  const carry = me.carry;
  const verbs = SIDE_VERBS[trade ? "trade" : town ? "town" : "chest"];
  /** How big everything is drawn, and whether the bag shares the screen with what is beside it as a pair (bag/sizes.ts). */
  const { pair, wide, bagU: bu, sideU: CU } = bagLayout({ w: viewW, h: viewH }, trade ? { kind: "trade" } : town ? { kind: "town" } : box ? { kind: "chest", rows: chestRows } : party.open ? { kind: "party" } : null, {
    // Not on the atlas, nor beside something being searched: things are dragged between the bag and what it would cover.
    open: !stones && !onLootDrop,
  });

  /** What is in hand, what is pointed at, and lifting, dragging and setting down (bag/useInHand.ts). */
  const hand = useInHand({ bag, bu, unequip: (id) => unequip(id) });
  const { held, setHeld, hover, finger, sheet, setSheet, float, heldShape, targetIn, letGo, gridHandlers, putBack } = hand;
  // Escape puts back what is in hand, or closes the chest, or the bag: whatever is uppermost.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The catch, open over the bag, shuts first.
      if (catchOpen) setCatchOpen(false);
      else if (statsOpen) setStatsOpen(false);
      else if (sheet) setSheet(null);
      else if (party.sheet) party.setSheet(null);
      else if (held) setHeld(null);
      else if (chest) chest.onClose();
      else onClose();
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [held, onClose, catchOpen, statsOpen, chest, sheet, party.sheet]);

  // The rest of the party's cards on the view light up while something they could be given is in hand (partyDrop.ts),
  // and come out from under the bag, unless their packs are open beside it or a chest is what the thing is bound for.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!held || held.from === "chest" || trade || !party.packs?.length) return partyCarry.set(null);
    partyCarry.set({
      to: new Map(party.packs.map((p) => [p.id, giveProblem(held.stack, p, { worn: held.from === "worn", fighting: !!gearLocked })])),
      clearOf: party.open || sideOpen || held.from === "worn" ? null : (root.current?.querySelector<HTMLElement>(".bag") ?? null),
    });
  }, [held, trade, party.packs, party.open, sideOpen, gearLocked]);
  useEffect(() => () => partyCarry.set(null), []);
  // A fight has the gear held as it is (the bag says so under the figure): nothing is worn or taken off.
  // Otherwise the change is shown at once and sent after any move still on its way. Only a piece the hero
  // can wear is shown worn: anything else is just sent, and the server says why not.
  const equip = (id: number) => {
    if (gearLocked) return;
    const item = items.find((i) => i.id === id && !i.equipped);
    if (!item || equipProblem(item, c.class_id, c.level)) return void act(() => api.equip(id));
    // Put into the off hand while a lit torch is in it, it is what the hand holds: the torch is put out and stowed.
    if (torch && item.slot === TORCH_SLOT) torch.stow?.();
    wear(id, true, () => api.equip(id));
  };
  const unequip = (id: number) => {
    if (gearLocked) return;
    wear(id, false, () => api.unequip(id));
  };
  // The hero out in the view wears what the bag shows, while the room they stand in has yet to hear of it.
  const lookAhead = useRef(false);
  useEffect(() => {
    const outfit = withLook(outfitOf(items.filter((i) => i.equipped)), c.appearance);
    if (wearing.length > 0) ownLook.show(outfit);
    else if (lookAhead.current) ownLook.settle(outfit);
    lookAhead.current = wearing.length > 0;
  }, [items, wearing, c.appearance]);
  // The bag shut on a change still on its way: what was shown stands a little longer, and then the room's word does.
  useEffect(() => () => {
    if (lookAhead.current) ownLook.settle();
  }, []);
  const setHidden = (id: number, hidden: boolean) => act(() => api.hideGear(id, hidden));
  /** Set what is in hand on the figure: gear from the pack is worn (the server puts it in its own slot); anything else is put back. */
  const wearHeld = () => {
    const inHand = held?.stack.t === "gear" && held.from === "pack" ? held.stack.item : null;
    if (inHand && !equipProblem(inHand, c.class_id, c.level)) void equip(inHand.id);
    // The shield worn in the hand a lit torch is held in, lifted and set back there: it is taken up again, and the
    // torch put out and stowed. (Otherwise it would just go back where it was, still set aside.)
    const back = held?.stack.t === "gear" && held.from === "worn" ? held.stack.item : null;
    if (back && torch && back.slot === TORCH_SLOT) torch.stow?.();
    setHeld(null);
  };
  /** Set what is in hand down on a tab of the town chest that has no squares: out of the pack it goes in; out of the tab itself it goes back. */
  const dropOnTown = () => {
    if (held?.from === "pack") moveIn(held.stack);
    setHeld(null);
  };
  letGo.current = { onSlot: wearHeld, onTown: dropOnTown, onParty: partyGive, onCharter: putCharter };

  // What the gear worn adds up to, for the strip under it.
  const loadout = loadoutOf([...worn.values()]);
  const bonus = loadout.bonus;
  const stats = statsFrom((k) => c[k] + (bonus[k] ?? 0));
  /** Whose card is up: what a finger opened over the screen, or else what the pointer is on. */
  const frozenLook = useAltFrozen(sheet ?? hover);
  const look = frozenLook.value;
  const shown = look ? (look.zone === "worn" ? wornStacks : look.zone === "theirs" ? theirStacks : stacksOf(look.zone)).find((s) => s.key === look.key) ?? null : null;
  /** The stack on the open sheet, if it could be split across as a right click on it would (the grids' onSplit, below). */
  const sheetSplit: Splittable | null =
    !sheet || !shown || !(shown.t === "mat" || (shown.t === "stone" && tab)) ? null
    : sheet.zone === "chest" || (sheet.zone === "pack" && sideOpen) ? shown : null;
  // The thing on the sheet is gone (sold, sent, taken by a crewmate): the sheet goes with it.
  const sheetGone = !!sheet && !shown;
  useEffect(() => {
    if (sheetGone) setSheet(null);
  }, [sheetGone]);
  const holding = held?.stack.t === "gear" && held.from === "pack" ? held.stack.item : null;
  /** A potion or a flask in hand, and why it cannot be used from here just now (if this is a map at all). */
  const holdingUse = held?.stack.t === "use" ? held.stack : null;
  const holdingCharter = held?.stack.t === "stone" ? held.stack : null;
  const charterBlocked = holdingCharter && stones ? stones.blocked(holdingCharter.stone) : undefined;
  const useBlocked = holdingUse && usable ? usable.blocked(holdingUse.kind) : undefined;
  /** What stands in the way of the trade, or what was just refused, in red. */
  const tradeNote = trade ? (trade.note ?? refused ?? (trade.mineOk ? null : trade.problem)) : null;

  /**
   * What a shift-click does with a thing where it lies, as buttons for a finger: on its card (held open by a press),
   * and in the bag's strip with it in hand. `why` is why it cannot be done just now.
   */
  const actsOn = (zone: Zone | "worn" | "theirs" | "party", s: Stack): { verb: string; why?: string | null; run(): void }[] => {
    if (zone === "theirs" || zone === "party") return [];
    if (zone === "worn") return s.t === "gear" ? [{ verb: "Take off", why: gearLocked, run: () => unequip(s.item.id) }] : [];
    if (zone === "chest") return [{ verb: verbs.out, why: outProblem(s), run: () => moveOut(s) }];
    const acts: ReturnType<typeof actsOn> = [];
    if (sideOpen && !fixed(s)) acts.push({ verb: verbs.in, why: inProblem(s), run: () => moveIn(s) });
    if (s.t === "gear" && !trade) acts.push({ verb: "Wear", why: gearLocked ?? equipProblem(s.item, c.class_id, c.level), run: () => equip(s.item.id) });
    if (s.t === "use" && usable) acts.push({ verb: "Use", why: usable.blocked(s.kind), run: () => usable.use(s.kind) });
    if (s.t === "stone" && stones) acts.push({ verb: "Put in the slot", why: stones.blocked(s.stone), run: () => putCharter(s.stone) });
    return acts;
  };

  /** A thing in a party member's pack (PartyBags.tsx): its usual card, which the party window shows beside itself. Gear is weighed for its holder. */
  const frozenParty = useAltFrozen(party.hover);
  const partyDetail = ({ pack, stack }: { pack: PartyPack; stack: Stack }) =>
    stack.t === "gear" ? <ItemDetail item={stack.item} current={null} equipped={false} classId={pack.classId} level={pack.level} hero={null} />
    : stack.t === "stone" ? <CharterDetail stone={stack.stone} total={stack.total} who={pack.name} how={touch ? PARTY_HOW.touch : PARTY_HOW.mouse} />
    : stack.t === "use" ? <ConsumableDetail kind={stack.kind} total={stack.total} who={pack.name} how={touch ? PARTY_HOW.touch : PARTY_HOW.mouse} />
    : <MaterialDetail kind={stack.kind} total={stack.total} where="party" who={pack.name} />;
  // A finger has no hover: it taps a thing there for its card, over the whole screen.
  const partyCard = frozenParty.value && !finger.current && !held && !split ? partyDetail(frozenParty.value) : null;
  const partySheetStack = party.sheet?.stack ?? null;
  const charterHow = (stone: Charter, inChest: boolean) =>
    stones ? (stones.blocked(stone) ?? (touch ? "Drag it onto the place's slot, or put it in from here." : "Drag it onto the place's slot, or shift-click it."))
    : !tab ? undefined
    : inChest ? (touch ? "Take a stack out from here, or split it to take part." : "Shift-click to take a stack out, or right-click to take part of it.")
    : touch ? "Drag it into the town chest, or put it in from here."
    : "Drag it into the town chest, or shift-click it.";

  const carryCount = carry && (
    <span
      className={`carry ${packUsed > carry.limit ? "bad" : packUsed === carry.limit ? "warn" : "muted"}`}
      title={`The pack is ${CARRY_FORMULA}. Each thing takes its own footprint; a stack of up to ${STACK_MAX} of a material takes one.${carry.hasHome ? ` ${carry.room} free squares in the chests at home.` : " No storage yet: build a shack on a plot in the Harbor for a chest."}`}
    >
      {packUsed} / {carry.limit}{packUsed > carry.limit ? " · over" : ""}
    </span>
  );
  const tidyPack = <button className="small" title="Pack everything tight, biggest first" onClick={() => tidy("pack")}>Tidy</button>;

  // The card stands out to the bag's left. With a chest open there, it lies over the gear instead, clear of both grids
  // (unless it is the gear being looked at). Opened by a finger's press and hold it is a CardSheet, drawn outside the
  // bag: a bag that has been moved would be the frame of anything fixed inside it.
  const detail = shown && look && !held && !split && (sheet || !finger.current) && (
    shown.t === "gear"
      ? <ItemDetail item={shown.item} current={comparedWith(shown.item, (s) => worn.get(s))} equipped={shown.item.equipped} classId={c.class_id} level={c.level} />
      : shown.t === "stone"
      ? <CharterDetail stone={shown.stone} total={shown.total} inChest={look.zone === "chest"} how={charterHow(shown.stone, look.zone === "chest")} />
      : shown.t === "use"
      ? <ConsumableDetail kind={shown.kind} total={shown.total} how={usable ? (usable.blocked(shown.kind) ?? (touch ? "Take it in hand from here, then tap where it goes." : "Shift-click to take it in hand, then click where it goes.")) : "Used on a map: thrown, or drunk."} />
      : <MaterialDetail kind={shown.kind} total={shown.total} where={look.zone === "theirs" ? "theirs" : look.zone === "chest" ? (trade ? "offer" : tab ? "town" : "chest") : tab ? "at-town" : "pack"} />
  );
  const card = detail && !sheet && look && (
    <aside className={`bag-card panel ${sideOpen && look.zone !== "worn" ? "over-doll" : ""} ${frozenClass(frozenLook.frozen)}`} onWheel={keepWheel}>{detail}</aside>
  );

  return (
    <div ref={root} className={`overlay inv-overlay bag-overlay ${sideOpen ? "with-chest" : ""} ${pair ? `paired ${pair.abreast ? "abreast" : "stacked"}` : ""}`} style={pair ? ({ "--u": `${pair.u}px` } as CSSProperties) : undefined}>
      {party.open && !sideOpen && !trade && (
        <PartyBags packs={party.packs} busy={party.busy} note={party.note} onMove={(from, to, thing) => void party.move(from, to, thing)} onHover={party.setHover} onTap={(pack, stack) => finger.current && party.setSheet({ pack, stack })} card={partyCard} cardFrozen={frozenParty.frozen} onClose={() => (party.setOpen(false), party.setHover(null))} />
      )}
      {trade && <TradeWindow trade={trade} gold={c.gold} bag={bag} hand={hand} u={CU} pair={!!pair} touch={touch} note={tradeNote} onSplit={(s, at) => setSplit({ stack: s, into: false, at })} onClose={onClose} />}
      {chest && box && <ChestWindow chest={chest} bag={bag} hand={hand} u={CU} touch={touch} onSplit={(s, at) => setSplit({ stack: s, into: false, at })} />}
      {town && <TownWindow town={town} bag={bag} hand={hand} u={CU} touch={touch} onDrop={dropOnTown} onSplit={(s, at) => setSplit({ stack: s, into: false, at })} />}

      <div
        // Paired with another window it is laid out with that one, wherever it was left when alone, and cannot be moved or minimized.
        {...(pair ? { ref: move.bind.ref } : move.bind)}
        className={`bag panel window timber ${held ? "holding" : ""} ${move.dragging ? "dragging" : ""} ${folded && !pair ? "folded" : wide ? "wide" : ""}`}
        role="dialog"
        aria-label="Sea bag"
        style={{ ...(pair ? {} : move.bind.style), "--u": `${bu}px` } as CSSProperties}
        onContextMenu={putBack}
        {...lootDrop}
      >
        <span className="win-plate">Sea Bag</span>
        <BrassCorners />
        {/* The close button and the one that minimizes it, and the way into the logbook beside them. Minimized, the
            bag is only this row: whatever was in hand goes back where it was. */}
        {!pair && <div className="bag-top">
          <button className="bag-close hud-btn" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
          <button
            className="bag-close bag-min hud-btn"
            aria-expanded={!folded}
            aria-label={folded ? "Show the sea bag" : "Minimize the sea bag"}
            title={folded ? "Show" : "Minimize"}
            // The bag grows and shrinks around this button: it stays where it is on screen, and the × beside it.
            onClick={(e) => (move.keep.before(e.currentTarget), setHeld(null), setFolded((f) => !f))}
          >
            {folded ? "+" : "–"}
          </button>
          {folded && <span className="bag-folded-name">Sea Bag</span>}
          {onLogbook && <LogbookButton hero={c} onOpen={onLogbook} />}
          {!folded && <button type="button" className="small ds-open" title="Every number of your hero's, and what makes it up" onClick={() => setStatsOpen(true)}>{phone ? "Stats" : "Detailed stats"}</button>}
        </div>}
        {(error ?? (trade ? null : refused)) && <div className="banner error">{error ?? refused}</div>}

        {/* What is worn and what is carried: on a short screen (a phone on its side) this scrolls, the bag's top staying put. */}
        <div className="bag-body">
        {(!pair || pair.doll) && <Doll hero={c} bag={bag} hand={hand} u={bu} torch={torch} locked={!!gearLocked} wearHeld={wearHeld} unequip={unequip} setHidden={(id, hidden) => void setHidden(id, hidden)} />}

        {/* Between the gear and the pack: who this is and what the gear adds up to; or, with a thing in hand, what can be done with it. */}
        <div className="bag-strip">
          {pair && held && held.from !== "worn" ? (
            <>
              <strong className="bag-who" style={held.stack.t === "gear" ? { color: RARITY_COLOR[held.stack.item.rarity] } : undefined}>{stackName(held.stack)}</strong>
              <span className="spacer" />
              {actsOn(held.from, held.stack).map((a) => (
                <button key={a.verb} className="small" disabled={!!a.why} title={a.why ?? undefined} onClick={() => { setHeld(null); a.run(); }}>{a.verb}</button>
              ))}
              <button className="small" onClick={() => setHeld(null)}>Put back</button>
            </>
          ) : pair ? (
            <>
              <strong className="bag-who">Your pack</strong>
              {carryCount}
              <span className="spacer" />
              {tidyPack}
            </>
          ) : holding ? (
            <>
              <strong className="bag-who" style={{ color: RARITY_COLOR[holding.rarity] }}>{holding.name}</strong>
              <span className="spacer" />
              {!trade && <button className="small" disabled={busy} onClick={() => { setHeld(null); void act(() => api.sell(holding.id)); }}>Sell · {sellPrice(holding)}g</button>}
              {!sideOpen && (
                <button
                  className="small"
                  disabled={busy || !carry?.hasHome || carry.room <= 0}
                  title={!carry?.hasHome ? "You have no storage yet. Build a shack on a plot in the Harbor." : carry.room <= 0 ? "Every chest at home is full." : "Off to a chest in your hut. Take it back from inside the hut."}
                  onClick={() => { setHeld(null); void act(() => api.store(holding.id)); }}
                >
                  {phone ? "Store" : "Send to storage"}
                </button>
              )}
            </>
          ) : holdingUse ? (
            <>
              <strong className="bag-who">{THROWABLES[holdingUse.kind].name}</strong>
              <span className="muted">× {holdingUse.total}</span>
              <span className="spacer" />
              {usable
                ? <button className="small primary" disabled={!!useBlocked} title={useBlocked ?? "Take it in hand: the bag closes, and you click where it goes"} onClick={() => { setHeld(null); usable.use(holdingUse.kind); }}>Use</button>
                : <span className="muted">Used on a map</span>}
            </>
          ) : holdingCharter ? (
            <>
              <strong className="bag-who">{charterName(holdingCharter.stone)}</strong>
              <span className="muted">× {holdingCharter.total}</span>
              <span className="spacer" />
              {stones
                ? <button className="small primary" disabled={!!charterBlocked} title={charterBlocked ?? "Into the slot of the place picked. Or drop it there yourself."} onClick={() => { setHeld(null); putCharter(holdingCharter.stone); }}>Put in the slot</button>
                : <span className="muted">For a place's slot, on the atlas</span>}
            </>
          ) : (
            <>
              <strong className="bag-who">{c.name}</strong>
              {!!party.packs?.length && !sideOpen && !trade && (
                <button type="button" className="small" aria-pressed={party.open} title="Your party's packs, beside this one: drag things between them" onClick={() => party.setOpen((o) => !o)}>
                  Party
                </button>
              )}
              <span className="spacer" />
              <span className="bag-stat" title="Hit points when you set out"><Icon name="crowned-heart" color="#d8342a" size={18} flat />{maxHpFor(stats, c.level, heroExtras(c.class_id, openedLevel(c), loadout, parsePassiveLoadout(c.passive_loadout)))}</span>
            </>
          )}
        </div>

        {gearLocked && <div className="bag-locked" role="note">{gearLocked}</div>}
        <div className="pack-wrap">
          <PackGrid
            zone="pack"
            name="Your pack"
            u={bu}
            rows={layout.rows}
            baseRows={PACK_ROWS}
            stacks={stacks}
            spots={layout.spots}
            held={held}
            target={targetIn("pack")}
            lockedOf={(s) => s.t === "gear" && !!equipProblem(s.item, c.class_id, c.level)}
            {...gridHandlers("pack")}
            // Shift-click: into the chest, or onto the trade table, while one is open; otherwise gear is worn.
            onQuick={(s) => {
              if (s.t === "use") {
                // On a map, straight into the hand. Anywhere else there is nothing to do with it.
                if (usable && !usable.blocked(s.kind)) usable.use(s.kind);
              } else if (s.t === "stone" && stones) {
                // On the atlas, straight into the slot of the place picked.
                putCharter(s.stone);
              } else if (sideOpen) moveIn(s);
              else if (s.t === "gear" && !equipProblem(s.item, c.class_id, c.level)) void equip(s.item.id);
            }}
            onSplit={sideOpen ? (s, at) => setSplit({ stack: s, into: true, at }) : undefined}
            splitCharters={!!tab}
          />
        </div>

        {!pair && <footer className="bag-foot">
          <span className="gold" title="Gold"><Icon name="cash" color="#ffd23f" size={18} /> {c.gold}</span>
          {carryCount}
          <span className="spacer" />
          {tidyPack}
          {!onIsland && <button className="small" onClick={() => setCatchOpen(true)} title="The icebox and the trophy chest">Your catch</button>}
        </footer>}
        </div>

        {!sheet && card}
      </div>
      {sheet && detail && shown && (
        <CardSheet
          label={stackName(shown)}
          onClose={() => setSheet(null)}
          acts={[
            ...(sheetSplit ? [{ verb: "Split…", run: () => setSplit({ stack: sheetSplit, into: sheet.zone === "pack", at: { x: innerWidth / 2, y: innerHeight / 3 } }) }] : []),
            ...actsOn(sheet.zone, shown),
          ]}
        >
          {detail}
        </CardSheet>
      )}
      {party.sheet && partySheetStack && (
        <CardSheet
          label={stackName(partySheetStack)}
          onClose={() => party.setSheet(null)}
          acts={[{ verb: "Take it", why: party.busy ? "Moving something else first…" : outProblem(partySheetStack), run: () => void party.move(party.sheet!.pack.id, me.player.id, thingOf(partySheetStack)) }]}
        >
          {partyDetail(party.sheet)}
        </CardSheet>
      )}

      {/* Drawn into the view itself, not the bag's layer: it rides over the party's cards too, wherever it is carried. */}
      {held && createPortal(
        <div ref={float} className="held-float" aria-hidden>
          {held.stack.t === "gear"
            ? <Icon name={held.stack.item.icon} color={RARITY_COLOR[held.stack.item.rarity]} size={iconPx(heldShape!.w, heldShape!.h, bu)} />
            : <StackIcon stack={held.stack} size={iconPx(1, 1, bu)} />}
        </div>,
        root.current?.closest(".run") ?? document.body,
      )}
      {split && (
        <SplitPrompt
          name={stackName(split.stack)}
          // Into the chest: as many as fit in its free squares (topping up a part-full stack first). Out: the stack.
          // A tab of the town chest with no squares takes all there is of a kind up to its limit, and gives out as many as are asked for.
          max={
            tab && !gridded
              ? (split.into ? Math.min(packHeld[countKey(split.stack)] ?? 0, TOWN_STACK_MAX - (kept[countKey(split.stack)] ?? 0)) : split.stack.total) || 1
              : split.into ? Math.min(split.stack.qty, chestFree * STACK_MAX + (stackSlots(kept[countKey(split.stack)] ?? 0) * STACK_MAX - (kept[countKey(split.stack)] ?? 0))) || 1
              : split.stack.qty
          }
          at={split.at}
          verb={split.into ? verbs.in : verbs.part}
          onPick={(n) => {
            (split.into ? moveIn : moveOut)(split.stack, n);
            setSplit(null);
          }}
          onClose={() => setSplit(null)}
        />
      )}
      {catchOpen && <CatchPanel buyer={null} onClose={() => setCatchOpen(false)} />}
      {statsOpen && <DetailedStats me={me} worn={[...worn.values()]} onClose={() => setStatsOpen(false)} />}
    </div>
  );
}

// Kept for callers that list gear outside the bag.
export { ItemTile };
