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

import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CatchPanel } from "./CatchPanel";
import { DetailedStats } from "./DetailedStats";
import { LogbookButton, openedLevel } from "./Logbook";
import {
  CARRY_FORMULA,
  CHEST_COLS,
  FURNISHINGS,
  TRADE_CELLS,
  TRADE_ROWS,
  PACK_COLS,
  PACK_ROWS,
  RARITY_COLOR,
  SLOTS,
  SLOT_ICON,
  SLOT_LABEL,
  STACK_MAX,
  STALL_BUYS,
  GEM_PRICE,
  THROWABLES,
  addedSlots,
  canHide,
  carryProblem,
  equipProblem,
  outfitOf,
  itemCells,
  itemSize,
  loadoutOf,
  maxHpFor,
  heroExtras,
  parsePassiveLoadout,
  sellPrice,
  stackSlots,
  type Furnishing,
  type HutClientMessage,
  type ResourceKind,
  type Resources,
  type Slot,
  type Throwable,
  type TradeSide,
  modEffect,
  modName,
  modSide,
  charterName,
  type Charter,
  RESOURCE_KINDS,
  TOWN_STACK_MAX,
  TOWN_TAB_CELLS,
  gearPutProblem,
  stackPutProblem,
  stackSort,
  charterItem,
  charterKey,
  charterOfItem,
  statsFrom,
  isTwoHanded,
  comparedWith,
} from "@heylets/world";
import { api, type ChestView, type Hut, type InventoryItem, type Me } from "./api";
import { useAct } from "./useAct";
import { PHONE_QUERY, TOUCH_QUERY, useMedia } from "./useMedia";
import { frozenClass, keepWheel, useAltFrozen } from "./ui/altFreeze";
import { Icon, ItemDetail, ItemTile, TraitBadge, toOwned, type OwnedItem } from "./items";
import { label } from "./labels";
import { ThingIcon, furnishingIcon, resourceIcon } from "./thingIcons";
import { layoutPack, loadSaved, saveSaved, under, type Saved, type Shape, type Spot } from "./ui/packLayout";
import { DollChart, type ChartSlot } from "./ui/DollChart";
import { SplitPrompt, StackIcon, stackName, toStacks, type Stack } from "./ui/Slots";
import { ITEM_ICON, CHARTER_ICON } from "./zone/actionIcons";
import { uiZoom } from "./uiScale";
import { useMovable } from "./DragPanel";
import { BrassCorners } from "./ui/BrassCorners";
import { useDropTarget } from "./dragDrop";
import { giveProblem, partyCarry } from "./partyDrop";
import { PartyBags, moveInParty, readPartyPacks, thingOf, type PartyPack, type PartyThing } from "./PartyBags";
import { ownLook } from "./ownLook";
import { withLook } from "./render/sprites";
import { wornAhead, type WearChange } from "./wearAhead";
import "./ui/slots.css";

/** Where the pointer is, in screen pixels. */
type Point = { clientX: number; clientY: number };

/** A square of the pack's grid, in CSS pixels (slots.css reads it as --u). */
const U = 51;
/** How wide the bag is, and the gap kept between it and a chest (the camera's buttons stand in it): as slots.css. */
const BAG_W = U * PACK_COLS + 46;
const CHEST_GAP = 104;

/** Where each equipment slot sits over the grid's width, in squares. A hand's slot is as tall as the longest weapon. */
const DOLL: Record<Slot, { x: number; y: number; w: number; h: number }> = {
  main_hand: { x: 0.5, y: 1.9, w: 2, h: 4 },
  off_hand: { x: 9.5, y: 1.9, w: 2, h: 4 },
  helmet: { x: 5, y: 0.6, w: 2, h: 2 },
  amulet: { x: 7.5, y: 1.95, w: 1, h: 1 },
  body: { x: 5, y: 3.25, w: 2, h: 3 },
  ring: { x: 3.5, y: 3.75, w: 1, h: 1 },
  legs: { x: 2.7, y: 5.55, w: 2, h: 2 },
  boots: { x: 7.3, y: 5.55, w: 2, h: 2 },
};
/** The gear slot of the hand a lit torch is held in. */
const TORCH_SLOT: Slot = "off_hand";
const DOLL_ROWS = 8.3;
/** Every slot's place, for the chart behind them to be drawn round. */
const CHART_SLOTS: ChartSlot[] = Object.values(DOLL);

/**
 * How much room a narrow screen (a phone) leaves round the pack, in CSS pixels: the overlay's padding, the bag's
 * border and padding, and the pack's frame (slots.css). The bag's squares shrink until twelve of them fit across what
 * is left.
 */
const NARROW_SIDES = 2 * 6 + 2 * 3 + 2 * 6 + 2 * 4;
/** A screen no taller than this is short (slots.css says the same): the bag fills its height and scrolls. */
const SHORT_H = 520;
/** What a short screen's bag needs above what is worn, in CSS pixels: the overlay's padding, the bag's, and its top row. */
const SHORT_CHROME = 34 + 10 + 18 + 10 + 44 + 10;
/**
 * On a short screen wide enough for it the bag lies open: what is worn on the left, the pack beside it, both in sight
 * with nothing to scroll (slots.css `.wide`). What it needs across besides its two lots of twelve squares, and down
 * besides what is worn.
 */
const WIDE_CHROME = { x: 72, y: 34 + 10 + 28 + 46 + 18 };
/** The smallest a square of the bag is drawn, however narrow the screen. */
const MIN_U = 20;

/**
 * A window open beside the bag (a chest, the town chest, a trade, the party's packs) stands to its left where the view
 * has room for both. Where it has not (a phone, held either way), the two are laid out as a pair that fills the screen:
 * one over the other, or side by side, whichever lets the squares be drawn bigger. Paired, the bag is only its pack:
 * what is worn is left out unless there is height for it. slots.css (`.paired`) counts the same pixels.
 */
const PAIR_BELOW = 44 + BAG_W + 16 + 30 * CHEST_COLS + 46;
/** Of a pair, in CSS pixels: the overlay's padding across and down (less down on a short screen), and the gap between the two. */
const PAIR_PAD = { x: 12, y: 42, shortY: 16 };
const PAIR_GAP = 10;
/** A paired window's edge, padding and grid frame, across; and all the bag needs down the screen besides its squares. */
const PAIR_SIDES = 26;
const PAIR_BAG_CHROME = 80;
/** What each window beside the bag needs down the screen besides its squares, and how many rows of squares it should show. */
const PAIR_SIDE = {
  trade: { chrome: 172, rows: 0 },
  chest: { chrome: 84, rows: 0 },
  town: { chrome: 136, rows: TOWN_TAB_CELLS / CHEST_COLS },
  party: { chrome: 90, rows: 5 },
};
/** Paired, their side of a trade is drawn only this deep until they lay down more. */
const PAIR_THEIR_ROWS = 3;

/** How a pair is laid out on a view: side by side or not, how big its squares are (`u`, and the bag's own), and whether what is worn fits too. */
function pairLayout(viewW: number, viewH: number, side: { chrome: number; rows: number }): { abreast: boolean; u: number; bagU: number; doll: boolean } {
  const h = viewH - (viewH <= SHORT_H ? PAIR_PAD.shortY : PAIR_PAD.y);
  const w = viewW - PAIR_PAD.x;
  const acrossU = ((w - PAIR_GAP) / 2 - PAIR_SIDES) / PACK_COLS;
  const besideU = Math.min(acrossU, (h - side.chrome) / side.rows);
  const stackedU = Math.min((w - PAIR_SIDES) / PACK_COLS, (h - PAIR_GAP - side.chrome - PAIR_BAG_CHROME) / (side.rows + PACK_ROWS));
  const abreast = acrossU >= MIN_U && besideU > stackedU;
  const square = (px: number) => Math.max(MIN_U, Math.min(U, Math.floor(px)));
  const u = square(abreast ? besideU : stackedU);
  if (!abreast) return { abreast, u, bagU: u, doll: false };
  // Side by side the bag has a height of its own to fill: with what is worn over the pack, if that leaves the squares as big as the other window's.
  const bagRoom = h - PAIR_BAG_CHROME;
  const withDoll = (bagRoom - 28) / (DOLL_ROWS + PACK_ROWS);
  const doll = withDoll >= u;
  return { abreast, u, bagU: square(Math.min(acrossU, doll ? withDoll : bagRoom / PACK_ROWS)), doll };
}
/**
 * On a touchscreen a thing dragged rides this far above the fingertip (in CSS pixels, beyond half its own height),
 * so the finger does not hide it or the outline of where it will go.
 */
const FINGER_LIFT = 30;
/** How far a press has to travel before it is a drag and not a tap: a fingertip wobbles more than a mouse. */
const DRAG_START = { mouse: 6, touch: 10 };
/** A finger has no hover: a thing pressed this long (ms) opens its card over the whole screen, until it is closed. */
const HOLD_TO_READ = 300;

/** The square of a grid (a PackGrid's element) under a point on the screen, or null off it. */
function gridCell(grid: HTMLElement, x: number, y: number): Spot | null {
  const r = grid.getBoundingClientRect();
  const rows = Number(grid.dataset.rows);
  const cx = Math.floor(((x - r.left) / r.width) * PACK_COLS);
  const cy = Math.floor(((y - r.top) / r.height) * rows);
  return cx >= 0 && cx < PACK_COLS && cy >= 0 && cy < rows ? { x: cx, y: cy } : null;
}

const shapeOf = (s: Stack): Shape => ({ key: s.key, ...(s.t === "gear" ? itemSize(s.item) : { w: 1, h: 1 }) });
/** The biggest a square icon can be drawn in a footprint, on squares `u` pixels wide. */
const iconPx = (w: number, h: number, u = U) => Math.round(Math.min(w, h) * u * (Math.min(w, h) === 1 ? 0.82 : 0.9));

/** The two grids a thing can lie in: the pack, and the one open beside it (a chest, or your side of a trade). */
type Zone = "pack" | "chest";
/** What is in hand, and where it was lifted from: a grid, or off the figure. */
type Held = { stack: Stack; from: Zone | "worn" };
type Verdict = "ok" | "swap" | "bad";
/** How things are handled between the bag and a chest, in the chest's foot. */
const CHEST_KEYS = { mouse: "Shift-click sends a thing across · right-click splits a stack", touch: "Tap a thing to pick it up · hold it to read or split it" };
/** Said when a potion or a flask is sent toward a chest or the trade table. */
const STAYS_IN_PACK = "Potions, flasks and bombs stay in your pack: they cannot be stowed or traded yet.";
const CHARTERS_STAY = "Charters are not stowed at home or traded hand to hand: the town chest, in the square, takes them, and the whole crew shares it.";
/** A stack that can be split, and so moved in part: a material's, or (at the town chest) charters'. */
type Splittable = Extract<Stack, { t: "mat" | "stone" }>;
/** What a stack is counted under on either side: a material's kind, or a charter's kind as an item. Gear is not counted. */
const countKey = (s: Stack): string => (s.t === "mat" ? s.kind : s.t === "stone" ? charterItem(s.stone) : s.t === "use" ? s.kind : "");
/** The first stack of a kind of thing, which is where it lies when it first arrives. */
const firstKey = (s: Splittable): string => (s.t === "mat" ? `mat:${s.kind}:0` : `stone:${charterKey(s.stone)}:0`);
/** Where a tab of the town chest keeps how its things lie, beside the chests of the hut (which are numbered from 1). */
const TOWN_SIDE = 1_000_000;
/** The charters tab's shelves: what a stone that carries so many is called. */
const CHARTER_SHELVES = ["Blank", "Faded", "Fine", "Sealed"];
/** A decoration kept in a chest lies on its grid too, a square each. */
const decorKey = (id: number) => `decor:${id}`;

/** A chest, crate or cupboard of the hut, open beside the bag. */
export interface OpenChest {
  box: Furnishing;
  /** Every furnishing of the hut: the decorations kept in the chest, and those that could be. */
  furnishings: Furnishing[];
  /** The owner's hut, for what its containers hold; null while it is being read. */
  own: Hut | null;
  send(message: HutClientMessage): void;
  /** Pick a decoration up to set it down in the room. */
  carry(id: number): void;
  onClose(): void;
}

/**
 * The town chest, open beside the bag: the tab of it that is being looked at. Each move asks the server and
 * settles once the chest has been read again; the screen shows it meanwhile, and re-reads the pack after.
 */
export interface OpenTown {
  /** The tab that is open; null while the chest is being read. */
  tab: ChestView["tabs"][number] | null;
  /** The tabs across the top: to pick one, name it again, or buy another. */
  bar: ReactNode;
  /** A piece of gear from the pack into this tab, or out of the chest into the pack. */
  stow(itemId: number): Promise<unknown>;
  unstow(itemId: number): Promise<unknown>;
  /** So many of a kind of stack (a material, a charter as an item) from the pack into this tab, or out of it. */
  put(kind: string, qty: number): Promise<unknown>;
  take(kind: string, qty: number): Promise<unknown>;
  onClose(): void;
}

/** The trade table, open beside the bag. Your side of it is the grid beside the pack; closing the screen cancels the trade. */
export interface OpenTrade {
  /** The other player's name. */
  with: string;
  /** Their side, as the server last listed it. */
  theirs: { gear: OwnedItem[]; resources: Resources; gold: number; ok: boolean; missing: number };
  /** Your side, and whether you have accepted the table as it stands. */
  mine: TradeSide;
  mineOk: boolean;
  /** Lay out your side afresh. */
  setMine(next: TradeSide): void;
  /** Why the table cannot be accepted as it stands, or null. */
  problem: string | null;
  /** What the server said about the last thing asked of it, if it refused. */
  note: string | null;
  /** A change or an answer is on its way. */
  busy: boolean;
  /** Accept the table, or take that back. */
  accept(ok: boolean): void;
}

/** On a map: how a potion or a flask is taken out of the bag to be used. */
export interface Usable {
  /** Take one in hand: the bag closes and the map asks where it goes. */
  use(kind: Throwable): void;
  /** Why it cannot be used just now, if it cannot. */
  blocked(kind: Throwable): string | undefined;
}

/**
 * On the atlas: the one slot of the place picked, which a charter from the bag is put into. The slot itself
 * is the atlas's (any element marked `data-stone-slot`): a stone dragged out of the bag and let go over it, or
 * picked up and clicked onto it, goes in. Nothing is spent until the crew sets out.
 */
export interface CharterSlot {
  put(stone: Charter): void;
  /** Why a stone cannot go in just now (no place picked, its map already made), if it cannot. */
  blocked(stone: Charter): string | undefined;
}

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
  /**
   * On a map, a lit torch held in the off hand: it is shown in that hand's slot, over what is worn there (set aside
   * while it is held). `stow` puts it out and back in the pack (absent when it cannot be done now;
   * `why` says why).
   */
  torch?: { rounds: number; stow?(): void; why?: string };
  /**
   * On a map: something dragged out of a loot window (zone/LootPanel.tsx, a "loot" drag in dragDrop.ts carrying its
   * index there, and its own number where it has one) was dropped anywhere on the bag. The server
   * decides where in the pack it lands.
   */
  onLootDrop?: (index: number, uid?: number) => void;
}

/**
 * One grid of squares with things lying on it at their own size: the pack, or a chest.
 * It reports the square under the pointer and what is done to each thing; the screen decides what that means.
 */
function PackGrid({ zone, name, u, rows, baseRows, stacks, decor = [], spots, held, target, lockedOf, onCell, onSetDown, onHover, onPress, onPick, onQuick, onSplit, splitCharters = false, onDecor, pickedDecor }: {
  /** "theirs" is the other player's side of a trade: there to be looked at, not handled. */
  zone: Zone | "theirs";
  name: string;
  /** A square, in CSS pixels. */
  u: number;
  /** Rows drawn, and how many of them the grid really has: the rest is spill. */
  rows: number;
  baseRows: number;
  stacks: Stack[];
  decor?: Furnishing[];
  spots: Map<string, Spot>;
  held: Held | null;
  /** Where the thing in hand would be set down here. */
  target: { at: Spot; w: number; h: number; verdict: Verdict } | null;
  lockedOf?(s: Stack): boolean;
  onCell(at: Spot | null): void;
  onSetDown(e: Point): void;
  onHover(key: string | null): void;
  onPress(s: Stack, e: Point): void;
  onPick(s: Stack, e: Point): void;
  onQuick(s: Stack): void;
  onSplit?(s: Splittable, at: { x: number; y: number }): void;
  /** Whether charters can be split here too (at the town chest), and not only materials. */
  splitCharters?: boolean;
  onDecor?(id: number): void;
  pickedDecor?: number | null;
}) {
  const grid = useRef<HTMLDivElement>(null);
  // A finger is followed by the screen itself (a touch goes on being sent to the thing first pressed, wherever it moves).
  const move = (e: ReactPointerEvent) => {
    if (e.pointerType !== "touch" && grid.current) onCell(gridCell(grid.current, e.clientX, e.clientY));
  };
  return (
    <div
      ref={grid}
      className="pack-grid-2"
      data-zone={zone}
      data-rows={rows}
      role="group"
      aria-label={name}
      style={{ height: rows * u, "--spill": `${baseRows * u}px` } as CSSProperties}
      onPointerMove={move}
      // A tap has no move before it: the square it lands on is where the thing in hand is set down.
      onPointerDown={(e) => e.pointerType === "touch" && grid.current && onCell(gridCell(grid.current, e.clientX, e.clientY))}
      onPointerLeave={(e) => {
        // A finger leaves as it lifts, before the tap's click: the square it tapped has to outlast that.
        if (e.pointerType !== "touch") onCell(null);
        onHover(null);
      }}
      onClick={(e) => held && onSetDown(e)}
    >
      {stacks.map((s) => {
        const at = spots.get(s.key);
        if (!at) return null;
        const { w, h } = shapeOf(s);
        const color = s.t === "gear" ? RARITY_COLOR[s.item.rarity] : undefined;
        return (
          <button
            key={s.key}
            className={`pack-item ${s.t} ${held?.from === zone && held.stack.key === s.key ? "lifted" : ""} ${lockedOf?.(s) ? "locked" : ""} ${at.y + h > baseRows ? "spilt" : ""}`}
            style={{ left: at.x * u, top: at.y * u, width: w * u, height: h * u, ...(color ? { "--tint": color } : {}) } as CSSProperties}
            aria-label={`${stackName(s)}${s.t !== "gear" ? `, ${s.qty}` : ""}`}
            onPointerEnter={() => !held && onHover(s.key)}
            onPointerDown={(e) => {
              if (!held && e.button === 0 && !e.shiftKey) onPress(s, e);
            }}
            onClick={(e) => {
              if (held) return; // The grid sets it down.
              e.stopPropagation();
              if (e.shiftKey) onQuick(s);
              else onPick(s, e);
            }}
            onContextMenu={(e: ReactMouseEvent) => {
              if (held || !onSplit || !(s.t === "mat" || (s.t === "stone" && splitCharters))) return;
              e.preventDefault();
              e.stopPropagation();
              onSplit(s, { x: e.clientX, y: e.clientY });
            }}
          >
            {s.t === "gear" ? <Icon name={s.item.icon} color={color!} size={iconPx(w, h, u)} /> : <StackIcon stack={s} size={iconPx(1, 1, u)} />}
            {s.t !== "gear" && <span className="badge br qty">{s.qty}</span>}
            {s.t === "gear" && <TraitBadge item={s.item} />}
          </button>
        );
      })}
      {decor.map((f) => {
        const at = spots.get(decorKey(f.id));
        if (!at) return null;
        return (
          <button
            key={decorKey(f.id)}
            className={`pack-item decor ${pickedDecor === f.id ? "picked" : ""} ${at.y + 1 > baseRows ? "spilt" : ""}`}
            style={{ left: at.x * u, top: at.y * u, width: u, height: u }}
            title={`${f.label}: a decoration kept in here`}
            aria-pressed={pickedDecor === f.id}
            onClick={(e) => {
              if (held) return;
              e.stopPropagation();
              onDecor?.(f.id);
            }}
          >
            <ThingIcon icon={furnishingIcon(f.defId)} size={iconPx(1, 1, u)} />
          </button>
        );
      })}
      {target && <span className={`pack-target ${target.verdict}`} style={{ left: target.at.x * u, top: target.at.y * u, width: target.w * u, height: target.h * u }} aria-hidden />}
    </div>
  );
}

/** An open eye, or one struck through: whether a worn piece is shown on the hero. */
function EyeGlyph({ shut }: { shut: boolean }) {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z" />
      <circle cx="8" cy="8" r="2" fill={shut ? "none" : "currentColor"} />
      {shut && <path d="M2.5 13.5l11-11" />}
    </svg>
  );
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
      if (thing.kind === "party") void partyMove(thing.from, me.player.id, thing.thing);
    },
  );
  // The party's packs (PartyBags.tsx): read as the bag opens, so its Party button shows only for a hero with a party.
  const [partyPacks, setPartyPacks] = useState<PartyPack[] | null>(null);
  const [partyOpen, setPartyOpen] = useState(false);
  const [partyBusy, setPartyBusy] = useState(false);
  const [partyNote, setPartyNote] = useState<string | null>(null);
  /** What is pointed at in a party member's box, for its card. */
  const [partyHover, setPartyHover] = useState<{ pack: PartyPack; stack: Stack } | null>(null);
  /** The same, tapped by a finger: its card is over the whole screen until it is closed. */
  const [partySheet, setPartySheet] = useState<{ pack: PartyPack; stack: Stack } | null>(null);
  useEffect(() => {
    let live = true;
    readPartyPacks().then((p) => live && setPartyPacks(p)).catch(() => live && setPartyPacks([]));
    return () => {
      live = false;
    };
  }, [me.player.id]);
  /** Move one thing between two of the party, then read both packs again (this hero's with the rest of the bag). */
  const partyMove = async (from: string, to: string, thing: PartyThing) => {
    setPartyBusy(true);
    // What was pointed at may be gone from where it was.
    setPartyHover(null);
    const error = await moveInParty(from, to, thing);
    // Said in the party window; or, with that shut (let go over a hero's card on the view), in the bag.
    setPartyNote(error);
    setRefused(partyOpen ? null : error);
    await Promise.all([refresh(), readPartyPacks().then(setPartyPacks).catch(() => {})]);
    setPartyBusy(false);
  };
  /** A thing of this hero's given to a party member (let go over their box, or their card on the view), from the handlers that outlive a render. */
  const partyGive = useRef<(to: string, s: Stack, from: Held["from"]) => void>(() => {});
  partyGive.current = (to, s, from) => {
    // Nothing goes out of a chest or off a trade's table this way; what is worn is taken off first.
    if (from === "worn") return setRefused("Take it off first: what is worn cannot be handed over.");
    if (from === "pack" && !trade) void partyMove(me.player.id, to, thingOf(s));
  };
  /** The atlas's slot as it is now, for the handlers that outlive a render. */
  const charterSlot = useRef(stones);
  charterSlot.current = stones;
  /** Put a charter into the atlas's slot, or say why it will not go. True if it went. */
  const putCharter = (stone: Charter): boolean => {
    const slot = charterSlot.current;
    if (!slot) return false;
    const why = slot.blocked(stone);
    if (why) setRefused(why);
    else slot.put(stone);
    return !why;
  };
  const charterPut = useRef(putCharter);
  charterPut.current = putCharter;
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
  const [saved, setSaved] = useState<Saved>(() => loadSaved(me.player.id));
  /** What is in hand: lifted out of the pack or the chest, or off the figure. */
  const [held, setHeld] = useState<Held | null>(null);
  const [hover, setHover] = useState<{ zone: Zone | "worn" | "theirs"; key: string } | null>(null);
  const hoverNow = useRef(hover);
  hoverNow.current = hover;
  /** Whether the pointer now on the screen is a finger, whose card waits for a press and hold. */
  const finger = useRef(false);
  /** The thing a finger pressed and held: its card, over the whole screen, until its X is tapped. */
  const [sheet, setSheetState] = useState<{ zone: Zone | "worn" | "theirs"; key: string } | null>(null);
  /** The card was opened by the press still under way: its lift is not a tap on the thing. */
  const sheetByPress = useRef(false);
  const setSheet = (open: typeof sheet) => {
    sheetByPress.current = !!open;
    setSheetState(open);
  };
  const holdTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** The square under the pointer, and which grid it is in. */
  const [cell, setCell] = useState<(Spot & { zone: Zone }) | null>(null);
  /** A stack of material being split across to the other grid. */
  const [split, setSplit] = useState<{ stack: Splittable; into: boolean; at: { x: number; y: number } } | null>(null);
  /** The decoration in the chest that was last clicked, for its buttons under the grid. */
  const [pickedDecor, setPickedDecor] = useState<number | null>(null);
  const [addPiece, setAddPiece] = useState("");
  /** Moves between the bag and a chest that are still on their way to the server: where each thing is shown meanwhile. */
  const [gearAt, setGearAt] = useState<Map<number, { item: OwnedItem; to: Zone; box: number; op: number }>>(() => new Map());
  /** The same for stacks (materials, and charters at the town chest), by what they are counted under: how many of a kind are shown on each side while a move of them is under way. */
  const [matAt, setMatAt] = useState<Map<string, { pack: number; chest: number; box: number; op: number }>>(() => new Map());
  /** Gear put on or taken off whose answer is still to come: each is shown as made meanwhile (wearAhead.ts). */
  const [wearing, setWearing] = useState<WearChange[]>([]);
  /** The moves go to the server one after another, so each answer is about a state the screen knows. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const opCount = useRef(0);
  /** Why a move was not even sent: no room on the other side. */
  const [refused, setRefused] = useState<string | null>(null);
  const float = useRef<HTMLDivElement>(null);
  /** A press on a thing that may turn into a drag: where it began, and whether it has moved far enough to count. */
  const press = useRef<{ stack: Stack; from: Held["from"]; x: number; y: number; dragging: boolean } | null>(null);
  /** The newest of the handlers a drag's release calls, so the window's listeners need not be re-made every render. */
  const drop = useRef<{ onGrid(at: Point): void; onSlot(slot: Slot): void; onTown(): void }>({ onGrid: () => undefined, onSlot: () => undefined, onTown: () => undefined });
  /** The view's width in the screen's own pixels: a chest's squares shrink to fit beside the bag. */
  const [viewW, setViewW] = useState(() => innerWidth / uiZoom());
  const [viewH, setViewH] = useState(() => innerHeight / uiZoom());
  useEffect(() => {
    const on = () => (setViewW(innerWidth / uiZoom()), setViewH(innerHeight / uiZoom()));
    addEventListener("resize", on);
    return () => removeEventListener("resize", on);
  }, []);
  /** The bag's squares: full size, or on a phone as big as still lets the pack's twelve fit across the screen. */
  // On a short screen (a phone on its side, slots.css) they shrink too, until what is worn fits in the height
  // with the bag's top row above it; the pack is scrolled to under it.
  const alone = Math.max(MIN_U, Math.min(U, Math.floor((viewW - NARROW_SIDES) / PACK_COLS), viewH <= SHORT_H ? Math.floor((viewH - SHORT_CHROME) / DOLL_ROWS) : U));

  // What the hero has with them, with the changes of gear still on their way already made.
  const items = useMemo(() => wornAhead(me.inventory, wearing).map(toOwned), [me.inventory, wearing]);
  const carry = me.carry;
  const worn = useMemo(() => new Map(items.filter((i) => i.equipped).map((i) => [i.slot, i])), [items]);
  /** The pack as it is shown: what the server lists, with the moves still under way already made. */
  const packGear = useMemo(() => {
    const out = items.filter((i) => !i.equipped && gearAt.get(i.id)?.to !== "chest" && !trade?.mine.items.includes(i.id));
    for (const g of gearAt.values()) if (g.to === "pack" && !items.some((i) => i.id === g.item.id)) out.push(g.item);
    return out;
  }, [items, gearAt, trade?.mine.items]);
  const packMats = useMemo(() => {
    const out: Resources = { ...(me.materials ?? {}) };
    for (const [k, m] of matAt) if (stackSort(k) === "material") out[k as ResourceKind] = m.pack;
    // What is laid on the trade table is still yours, but it is on the table, not in the pack.
    for (const [k, n] of Object.entries(trade?.mine.resources ?? {}) as [ResourceKind, number][]) out[k] = Math.max(0, (out[k] ?? 0) - n);
    return out;
  }, [me.materials, matAt, trade?.mine.resources]);
  /** The charters in the pack as they are shown: the server's list, with the moves to and from the town chest already made. */
  const packCharters = useMemo(() => {
    const listed = me.charters ?? [];
    const moving = [...matAt].filter(([k]) => stackSort(k) === "charter");
    if (moving.length === 0) return listed;
    const out = listed.map((h) => ({ ...h, qty: matAt.get(charterItem(h.stone))?.pack ?? h.qty }));
    for (const [k, m] of moving) if (!listed.some((h) => charterItem(h.stone) === k)) out.push({ stone: charterOfItem(k)!, qty: m.pack });
    return out.filter((h) => h.qty > 0);
  }, [me.charters, matAt]);
  /** How many of each stack the pack holds, by what it is counted under. */
  const packHeld = useMemo(() => ({ ...(packMats as Record<string, number>), ...Object.fromEntries(packCharters.map((h) => [charterItem(h.stone), h.qty])) }), [packMats, packCharters]);
  const stacks = useMemo(() => toStacks(packGear, packMats, me.consumables, packCharters), [packGear, packMats, me.consumables, packCharters]);
  const shapes = useMemo(() => stacks.map(shapeOf), [stacks]);
  const layout = useMemo(() => layoutPack(shapes, saved), [shapes, saved]);
  const wornStacks = [...worn.values()].map((item): Stack => ({ t: "gear", key: `gear:${item.id}`, item }));

  // ---- the grid beside the pack: a chest's, when one is open, or your side of a trade ----
  const box = chest?.box ?? null;
  /** The tab of the town chest that is open, and whether it is a grid of squares (the materials and charters tabs are laid out their own way). */
  const tab = town?.tab ?? null;
  const gridded = !tab || tab.kind === "general";
  const boxId = box?.id ?? (tab ? TOWN_SIDE + tab.id : null);
  const own = chest?.own ?? null;
  /** Which grid is open beside the pack, for remembering where things lie in it: a chest's id, or -1 for the trade table. */
  const sideId = boxId ?? (trade ? -1 : null);
  const sideOpen = sideId !== null;
  /** The stacks in this chest, by what they are counted under: its materials, and in the town chest its charters. */
  const kept = useMemo(() => {
    const out: Record<string, number> = {};
    if (trade) return { ...trade.mine.resources } as Record<string, number>;
    for (const s of tab?.stacks ?? []) out[s.kind] = s.qty;
    for (const s of own?.stash ?? []) if (s.containerId === boxId) out[s.kind] = s.qty;
    for (const [k, m] of matAt) if (m.box === boxId) out[k] = m.chest;
    return out;
  }, [own, tab, boxId, matAt, trade?.mine.resources]);
  const chestStacks = useMemo(() => {
    // Your side of the table: the gear you laid on it, in the order it was laid, and the materials.
    if (trade) return toStacks(trade.mine.items.flatMap((id) => items.filter((i) => i.id === id && !i.equipped)), kept as Resources);
    if (boxId === null) return [];
    const listed = tab
      ? tab.gear.map((g) => toOwned({ ...g, equipped: 0 } as unknown as InventoryItem))
      : (own?.stowed ?? []).filter((g) => g.containerId === boxId).map((g) => toOwned({ ...g, id: g.itemId, equipped: 0 } as unknown as InventoryItem));
    const gear = listed.filter((i) => gearAt.get(i.id)?.to !== "pack");
    for (const g of gearAt.values()) if (g.to === "chest" && g.box === boxId && !listed.some((i) => i.id === g.item.id)) gear.push(g.item);
    const keptCharters = Object.entries(kept).flatMap(([k, qty]) => {
      const stone = qty > 0 ? charterOfItem(k) : null;
      return stone ? [{ stone, qty }] : [];
    });
    return toStacks(gear, kept as Resources, {}, keptCharters);
  }, [own, tab, boxId, kept, gearAt, trade?.mine.items, items]);
  const inside = useMemo(() => (boxId === null ? [] : (chest?.furnishings ?? []).filter((f) => f.inId === boxId)), [chest?.furnishings, boxId]);
  const looseDecor = boxId === null ? [] : (chest?.furnishings ?? []).filter((f) => f.q === null && f.inId === null && f.id !== boxId && !FURNISHINGS[f.defId]?.storage);
  const chestShapes = useMemo(() => (gridded ? [...chestStacks.map(shapeOf), ...inside.map((f): Shape => ({ key: decorKey(f.id), w: 1, h: 1 }))] : []), [chestStacks, inside, gridded]);
  const chestTotal = trade ? TRADE_CELLS : tab ? (gridded ? TOWN_TAB_CELLS : 0) : box ? FURNISHINGS[box.defId]?.storage ?? 0 : 0;
  const chestRows = Math.max(1, Math.ceil(chestTotal / CHEST_COLS));
  /** Where things lie in this chest: as last arranged here, or as remembered for it. */
  const [chestEdits, setChestEdits] = useState<{ id: number; saved: Saved } | null>(null);
  const chestSaved = useMemo(() => (sideId === null ? {} : chestEdits?.id === sideId ? chestEdits.saved : boxId === null ? {} : loadSaved(me.player.id, boxId)), [sideId, boxId, chestEdits, me.player.id]);
  const chestLayout = useMemo(() => layoutPack(chestShapes, chestSaved, chestRows), [chestShapes, chestSaved, chestRows]);
  const chestUsed = chestShapes.reduce((n, s) => n + s.w * s.h, 0);
  const chestFree = Math.max(0, chestTotal - chestUsed);
  /** The window beside the bag has no room there: the two are laid out as a pair (see pairLayout). */
  const beside = trade ? { ...PAIR_SIDE.trade, rows: PAIR_THEIR_ROWS + TRADE_ROWS } : town ? PAIR_SIDE.town : box ? { ...PAIR_SIDE.chest, rows: chestRows } : partyOpen ? PAIR_SIDE.party : null;
  const pair = beside && (viewW < PAIR_BELOW || viewH <= SHORT_H) ? pairLayout(viewW, viewH, beside) : null;
  /** The bag's own squares. */
  // Not on the atlas, nor beside something being searched: things are dragged between the bag and what it would cover.
  const wideRoom = Math.floor(Math.min((viewW - WIDE_CHROME.x) / (2 * PACK_COLS), (viewH - WIDE_CHROME.y) / DOLL_ROWS));
  const wide = !pair && !stones && !onLootDrop && viewH <= SHORT_H && wideRoom >= MIN_U;
  const bu = pair?.bagU ?? (wide ? Math.min(U, wideRoom) : alone);
  /** A chest's squares: the pack's size where the view is wide enough for both, smaller where it is not. */
  const wideU = Math.min(bu, Math.max(30, Math.min(U, Math.floor((viewW - 44 - BAG_W - CHEST_GAP - 16 - 46) / CHEST_COLS))));
  /** The trade table is two grids tall, so its squares also shrink to the height there is above the bottom bar. */
  const CU = pair ? pair.u : trade ? Math.max(28, Math.min(wideU, Math.floor((viewH - 188 - 290) / (TRADE_ROWS * 2)))) : wideU;

  // ---- their side of the trade: there to be looked at ----
  const theirStacks = useMemo(() => (trade ? toStacks(trade.theirs.gear, trade.theirs.resources) : []), [trade?.theirs.gear, trade?.theirs.resources]);
  const theirShapes = useMemo(() => theirStacks.map(shapeOf), [theirStacks]);
  /** Where their things lie, kept so they do not shuffle as more are laid down. */
  const [theirSaved, setTheirSaved] = useState<Saved>({});
  const theirLayout = useMemo(() => layoutPack(theirShapes, theirSaved, TRADE_ROWS), [theirShapes, theirSaved]);
  useEffect(() => {
    if (theirShapes.some((s) => !theirSaved[s.key])) setTheirSaved(Object.fromEntries(theirLayout.spots));
  }, [theirShapes, theirSaved, theirLayout]);

  /** What stays in the pack it is in: what there is to drink or throw, always; charters, anywhere but at the town chest. */
  const fixed = (s: Stack) => s.t === "use" || (s.t === "stone" && !tab);
  /** Whether a thing (or `n` of a stack) fits in the chest by the count of its squares. */
  const fitsIn = (s: Stack, n = s.t === "gear" ? 1 : s.qty) => !fixed(s) && (s.t === "gear" ? itemCells(s.item) : addedSlots(kept[countKey(s)] ?? 0, n)) <= chestFree;
  /** Why a thing (or `n` of a stack) cannot go into what is open beside the pack, or null. The town chest's tabs each take their own. */
  const inProblem = (s: Stack, n = s.t === "gear" ? 1 : s.qty): string | null =>
    fixed(s) ? (s.t === "stone" ? CHARTERS_STAY : STAYS_IN_PACK)
    : tab ? (s.t === "gear" ? gearPutProblem(tab.kind, chestUsed, itemCells(s.item)) : stackPutProblem(tab.kind, chestUsed, kept, countKey(s), n))
    : fitsIn(s, n) ? null
    : trade ? "That is more than fits on the table."
    : `The ${box?.label ?? "chest"} is too full for that.`;
  /** The squares of the pack that are filled, as it is shown (the server's count runs behind while moves are under way). */
  const packUsed = shapes.reduce((n, s) => n + s.w * s.h, 0);
  /** Why a thing cannot come out into the pack, or null. */
  const outProblem = (s: Stack, n = s.t === "gear" ? 1 : s.qty) => (trade || fixed(s) ? null : carry ? carryProblem({ carried: packUsed, limit: carry.limit }, s.t === "gear" ? itemCells(s.item) : addedSlots(packHeld[countKey(s)] ?? 0, n)) : null);

  /** Show a move at once, send it when the ones before it are done, and stop showing it over the server's lists once its own answer and the lists after it are in. */
  const send = (show: (op: number) => void, run: () => Promise<unknown>) => {
    const op = ++opCount.current;
    setRefused(null);
    show(op);
    const settled = <K, V extends { op: number }>(was: Map<K, V>) => ([...was.values()].some((v) => v.op === op) ? new Map([...was].filter(([, v]) => v.op !== op)) : was);
    sending.current = sending.current
      .then(() => act(run))
      .finally(() => {
        setGearAt(settled);
        setMatAt(settled);
        setWearing((was) => (was.some((w) => w.op === op) ? was.filter((w) => w.op !== op) : was));
      });
  };
  /** Across between the pack and the open chest: `to` is the side it goes to. */
  const moveTo = (to: Zone, s: Stack, n = s.t === "gear" ? 1 : s.qty) => {
    if (fixed(s)) return setRefused(s.t === "stone" ? CHARTERS_STAY : STAYS_IN_PACK);
    if (trade) {
      // Onto your side of the table, or back off it: nothing leaves the pack for real until the trade is settled.
      if (to === "chest" && !fitsIn(s, n)) return setRefused("That is more than fits on the table.");
      setRefused(null);
      const mine = trade.mine;
      if (s.t === "gear") {
        const others = mine.items.filter((id) => id !== s.item.id);
        return trade.setMine({ ...mine, items: to === "chest" ? [...others, s.item.id] : others });
      }
      if (s.t !== "mat") return;
      const laid = mine.resources[s.kind] ?? 0;
      const next = to === "chest" ? laid + Math.min(n, packMats[s.kind] ?? 0) : laid - Math.min(n, laid);
      const resources = { ...mine.resources };
      if (next > 0) resources[s.kind] = next;
      else delete resources[s.kind];
      return trade.setMine({ ...mine, resources });
    }
    if (boxId === null) return;
    const b = boxId;
    const problem = to === "chest" ? inProblem(s, n) : outProblem(s, n);
    if (problem) return setRefused(problem);
    if (s.t === "gear") {
      const item = s.item;
      send(
        (op) => setGearAt((was) => new Map(was).set(item.id, { item, to, box: b, op })),
        () => (town ? (to === "chest" ? town.stow(item.id) : town.unstow(item.id)) : api.stow(to === "chest" ? b : null, item.id)),
      );
    } else {
      const kind = countKey(s);
      const from = to === "chest" ? packHeld[kind] ?? 0 : kept[kind] ?? 0;
      const qty = Math.min(n, from);
      if (qty <= 0) return;
      const pack = (packHeld[kind] ?? 0) + (to === "chest" ? -qty : qty);
      const chest = (kept[kind] ?? 0) + (to === "chest" ? qty : -qty);
      send(
        (op) => setMatAt((was) => new Map(was).set(kind, { pack, chest, box: b, op })),
        () => (town ? (to === "chest" ? town.put(kind, qty) : town.take(kind, qty)) : api.stash(b, kind, to === "chest" ? qty : -qty)),
      );
    }
  };
  /** At the town chest: everything of a sort that is in the pack, into the tab that keeps that sort. */
  const putAll = (sort: "mat" | "stone") => {
    for (const s of stacks) if (s.t === sort && s.key === firstKey(s)) moveTo("chest", s, s.total);
  };
  const moveIn = (s: Stack, n?: number) => moveTo("chest", s, n);
  const moveOut = (s: Stack, n?: number) => moveTo("pack", s, n);

  const stacksOf = (z: Zone) => (z === "chest" ? chestStacks : stacks);
  const layoutOf = (z: Zone) => (z === "chest" ? chestLayout : layout);
  const rememberIn = (z: Zone, changes: Saved, forget: string[] = []) => {
    const next = new Map(layoutOf(z).spots);
    for (const k of forget) next.delete(k);
    for (const [k, at] of Object.entries(changes)) next.set(k, at);
    if (z === "pack") {
      saveSaved(me.player.id, next);
      setSaved(Object.fromEntries(next));
    } else if (sideId !== null) {
      if (boxId !== null) saveSaved(me.player.id, next, boxId);
      setChestEdits({ id: sideId, saved: Object.fromEntries(next) });
    }
  };
  const tidy = (z: Zone) => {
    const fresh = layoutPack([...(z === "chest" ? chestShapes : shapes)].sort((a, b) => b.h - a.h || b.w - a.w), {}, z === "chest" ? chestRows : PACK_ROWS);
    if (z === "pack") {
      saveSaved(me.player.id, fresh.spots);
      setSaved(Object.fromEntries(fresh.spots));
    } else if (sideId !== null) {
      if (boxId !== null) saveSaved(me.player.id, fresh.spots, boxId);
      setChestEdits({ id: sideId, saved: Object.fromEntries(fresh.spots) });
    }
  };

  // A thing that has just arrived is given the first gap, and then keeps it: what was already lying there does not
  // shuffle up when something else comes or goes.
  useEffect(() => {
    if (!shapes.some((s) => !saved[s.key])) return;
    saveSaved(me.player.id, layout.spots);
    setSaved(Object.fromEntries(layout.spots));
  }, [shapes, saved, layout, me.player.id]);
  useEffect(() => {
    if (sideId === null || !chestShapes.some((s) => !chestSaved[s.key])) return;
    if (boxId !== null) saveSaved(me.player.id, chestLayout.spots, boxId);
    setChestEdits({ id: sideId, saved: Object.fromEntries(chestLayout.spots) });
  }, [sideId, boxId, chestShapes, chestSaved, chestLayout, me.player.id]);

  // A finger reads a thing's card by pressing and holding it: the card opens over the whole screen, and stays open
  // until its X is tapped. The thing stays where it lies (the lift is not a tap). A quick tap picks it up, as a click
  // does, with no card.
  useEffect(() => {
    // Heard before any element's own handlers: a finger's hover, set as it lands, is not shown until it has held.
    const over = (e: PointerEvent) => {
      finger.current = e.pointerType === "touch";
    };
    const down = (e: PointerEvent) => {
      over(e);
      clearTimeout(holdTimer.current);
      if (finger.current) holdTimer.current = setTimeout(() => !press.current?.dragging && hoverNow.current && setSheet(hoverNow.current), HOLD_TO_READ);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      clearTimeout(holdTimer.current);
      if (!sheetByPress.current) return;
      sheetByPress.current = false;
      setHover(null);
      press.current = null;
      // The lift would otherwise count as a tap on the thing, and pick it up.
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, { capture: true }), 0);
    };
    // A long press is a right click to some phones: on a thing it is only the press that reads its card.
    const menu = (e: MouseEvent) => {
      if (!finger.current || !(e.target as Element | null)?.closest?.(".pack-item, .doll-slot, .town-place")) return;
      e.preventDefault();
      e.stopPropagation();
    };
    addEventListener("pointerover", over, { capture: true });
    addEventListener("pointerdown", down, { capture: true });
    addEventListener("pointerup", up, { capture: true });
    addEventListener("pointercancel", up, { capture: true });
    addEventListener("contextmenu", menu, { capture: true });
    return () => {
      clearTimeout(holdTimer.current);
      removeEventListener("pointerover", over, { capture: true });
      removeEventListener("pointerdown", down, { capture: true });
      removeEventListener("pointerup", up, { capture: true });
      removeEventListener("pointercancel", up, { capture: true });
      removeEventListener("contextmenu", menu, { capture: true });
    };
  }, []);

  // What is in hand follows the pointer. Escape puts it back, or closes the chest, or the bag.
  useEffect(() => {
    /** Where a thing dragged is: on the pointer, or, dragged by a finger, held up above it where it can be seen. */
    const aimAt = (e: PointerEvent, s: Stack): Point =>
      e.pointerType !== "touch" ? e : { clientX: e.clientX, clientY: e.clientY - ((shapeOf(s).h * bu) / 2 + FINGER_LIFT) * uiZoom() };
    /** The square under a finger, found here: a touch goes on being sent to the thing it first pressed, so no grid hears it move. */
    const touchCell = (at: Point) => {
      const grid = document.elementFromPoint(at.clientX, at.clientY)?.closest<HTMLElement>(".pack-grid-2");
      const zone = grid?.dataset.zone;
      const spot = grid && (zone === "pack" || zone === "chest") ? gridCell(grid, at.clientX, at.clientY) : null;
      setCell((was) => (!spot ? null : was && was.zone === zone && was.x === spot.x && was.y === spot.y ? was : { ...spot, zone: zone as Zone }));
    };
    const move = (e: PointerEvent) => {
      const p = press.current;
      // A press that has travelled a little is a drag: the thing comes up off the grid.
      if (p && !p.dragging && Math.hypot(e.clientX - p.x, e.clientY - p.y) > DRAG_START[e.pointerType === "touch" ? "touch" : "mouse"]) {
        p.dragging = true;
        lift(p.stack, p.from, aimAt(e, p.stack));
      }
      const carried = p?.dragging ? p.stack : held?.stack;
      if (!carried) return;
      const at = p?.dragging ? aimAt(e, carried) : e;
      if (e.pointerType === "touch") touchCell(at);
      if (!float.current) return;
      const z = uiZoom();
      float.current.style.left = `${at.clientX / z}px`;
      float.current.style.top = `${at.clientY / z}px`;
    };
    const up = (e: PointerEvent) => {
      const p = press.current;
      press.current = null;
      if (!p?.dragging) return;
      // Let go over a grid or a slot and it is set down there; anywhere else and it goes back.
      const at = aimAt(e, p.stack);
      const under = document.elementFromPoint(at.clientX, at.clientY);
      const slot = under?.closest<HTMLElement>(".doll-slot")?.dataset.slot as Slot | undefined;
      if (slot) drop.current.onSlot(slot);
      else if (under?.closest(".pack-grid-2")) drop.current.onGrid(at);
      else if (under?.closest("[data-town-drop]")) drop.current.onTown();
      else if (under?.closest("[data-party-drop]")) {
        // Out of the pack onto a party member's box, or their card on the view: theirs now.
        partyGive.current(under.closest<HTMLElement>("[data-party-drop]")!.dataset.partyDrop!, p.stack, p.from);
        setHeld(null);
      } else {
        // A charter let go over the slot of a place on the atlas goes into it.
        if (p.stack.t === "stone" && under?.closest("[data-stone-slot]")) charterPut.current(p.stack.stone);
        setHeld(null);
      }
      // The release would otherwise count as a click on whatever is under it.
      const swallow = (ev: MouseEvent) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener("click", swallow, { capture: true }), 0);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // The catch, open over the bag, shuts first.
      if (catchOpen) setCatchOpen(false);
      else if (statsOpen) setStatsOpen(false);
      else if (sheet) setSheet(null);
      else if (partySheet) setPartySheet(null);
      else if (held) setHeld(null);
      else if (chest) chest.onClose();
      else onClose();
    };
    // A charter picked up (not dragged) and then clicked onto the atlas's slot goes into it, too.
    const click = (e: MouseEvent) => {
      // Something picked up out of the pack and clicked onto a party member's box or card goes to them.
      const box = held && e.target instanceof Element ? e.target.closest<HTMLElement>("[data-party-drop]") : null;
      if (box && held) {
        e.stopPropagation();
        e.preventDefault();
        partyGive.current(box.dataset.partyDrop!, held.stack, held.from);
        setHeld(null);
        return;
      }
      if (held?.stack.t !== "stone" || !(e.target instanceof Element) || !e.target.closest("[data-stone-slot]")) return;
      e.stopPropagation();
      e.preventDefault();
      charterPut.current(held.stack.stone);
      setHeld(null);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    addEventListener("keydown", key);
    addEventListener("click", click, { capture: true });
    return () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      removeEventListener("pointercancel", up);
      removeEventListener("keydown", key);
      removeEventListener("click", click, { capture: true });
    };
  }, [held, onClose, catchOpen, statsOpen, chest, bu, sheet, partySheet]);
  // The rest of the party's cards on the view light up while something they could be given is in hand (partyDrop.ts),
  // and come out from under the bag, unless their packs are open beside it or a chest is what the thing is bound for.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!held || held.from === "chest" || trade || !partyPacks?.length) return partyCarry.set(null);
    partyCarry.set({
      to: new Map(partyPacks.map((p) => [p.id, giveProblem(held.stack, p, { worn: held.from === "worn", fighting: !!gearLocked })])),
      clearOf: partyOpen || sideOpen || held.from === "worn" ? null : (root.current?.querySelector<HTMLElement>(".bag") ?? null),
    });
  }, [held, trade, partyPacks, partyOpen, sideOpen, gearLocked]);
  useEffect(() => () => partyCarry.set(null), []);
  // A thing in hand that is no longer where it was lifted from (sold, stowed, traded away, its chest shut) is let go of.
  useEffect(() => {
    if (!held) return;
    const from = held.from === "worn" ? wornStacks : stacksOf(held.from);
    if (!from.some((s) => s.key === held.stack.key)) setHeld(null);
  });
  // A decoration that has left the chest has no buttons to show.
  useEffect(() => {
    if (pickedDecor !== null && !inside.some((f) => f.id === pickedDecor)) setPickedDecor(null);
  }, [pickedDecor, inside]);

  // A fight has the gear held as it is (the bag says so under the figure): nothing is worn or taken off.
  // Otherwise the change is shown at once and sent after any move still on its way. Only a piece the hero
  // can wear is shown worn: anything else is just sent, and the server says why not.
  const equip = (id: number) => {
    if (gearLocked) return;
    const item = items.find((i) => i.id === id && !i.equipped);
    if (!item || equipProblem(item, c.class_id, c.level)) return void act(() => api.equip(id));
    // Put into the off hand while a lit torch is in it, it is what the hand holds: the torch is put out and stowed.
    if (torch && item.slot === TORCH_SLOT) torch.stow?.();
    send((op) => setWearing((was) => [...was, { op, itemId: id, on: true }]), () => api.equip(id));
  };
  const unequip = (id: number) => {
    if (gearLocked) return;
    send((op) => setWearing((was) => [...was, { op, itemId: id, on: false }]), () => api.unequip(id));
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
  const lift = (stack: Stack, from: Held["from"], e: Point) => {
    setHeld({ stack, from });
    setHover(null);
    clearTimeout(holdTimer.current);
    setSheet(null);
    // Put the picture under the pointer at once, before it next moves.
    requestAnimationFrame(() => {
      if (!float.current) return;
      const z = uiZoom();
      float.current.style.left = `${e.clientX / z}px`;
      float.current.style.top = `${e.clientY / z}px`;
    });
  };

  // Where the thing in hand would be set down: centred on the pointer's square, kept inside that grid.
  const heldShape = held ? shapeOf(held.stack) : null;
  const aim = (() => {
    if (!held || !heldShape || !cell) return null;
    const z = cell.zone;
    const rows = z === "chest" ? chestRows : PACK_ROWS;
    const at = { x: Math.max(0, Math.min(PACK_COLS - heldShape.w, cell.x - Math.floor((heldShape.w - 1) / 2))), y: Math.max(0, Math.min(rows - heldShape.h, cell.y - Math.floor((heldShape.h - 1) / 2))) };
    const across = held.from !== z;
    // Coming from elsewhere it is a newcomer here, whatever shares its name: nothing under it is "itself".
    const hits = under(z === "chest" ? chestShapes : shapes, layoutOf(z).spots, across ? { ...heldShape, key: "" } : heldShape, at.x, at.y);
    const verdict: Verdict =
      heldShape.h > rows ? "bad"
      // Within a grid a thing may change places with one other (not a decoration, which stays put).
      : !across ? (hits.length === 0 ? "ok" : hits.length === 1 && !hits[0].startsWith("decor:") ? "swap" : "bad")
      : hits.length > 0 ? "bad"
      // Off the figure it goes into the pack; between the grids there has to be the room on the other side.
      : held.from === "worn" ? (z === "pack" ? "ok" : "bad")
      : z === "chest" ? (inProblem(held.stack) ? "bad" : "ok")
      : outProblem(held.stack) ? "bad" : "ok";
    return { zone: z, at, hits, verdict };
  })();
  const targetIn = (z: Zone) => (aim && aim.zone === z && heldShape ? { at: aim.at, w: heldShape.w, h: heldShape.h, verdict: aim.verdict } : null);

  const setDown = (e: Point) => {
    if (!held || !aim || aim.verdict === "bad") return;
    const { zone, at, hits } = aim;
    const s = held.stack;
    if (held.from === "worn") {
      rememberIn("pack", { [s.key]: at });
      setHeld(null);
      if (s.t === "gear") void unequip(s.item.id);
    } else if (held.from === zone) {
      if (aim.verdict === "swap") {
        const other = stacksOf(zone).find((o) => o.key === hits[0])!;
        rememberIn(zone, { [s.key]: at }, [other.key]);
        lift(other, zone, e);
      } else {
        rememberIn(zone, { [s.key]: at });
        setHeld(null);
      }
    } else {
      // Across to the other grid: it lies where it was put, if it is a thing of its own or the first of its kind there.
      if (s.t === "gear") rememberIn(zone, { [s.key]: at });
      else if ((s.t === "mat" || s.t === "stone") && !(zone === "chest" ? kept : packHeld)[countKey(s)]) rememberIn(zone, { [firstKey(s)]: at });
      setHeld(null);
      if (zone === "chest") moveIn(s);
      else moveOut(s);
    }
  };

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
  drop.current = { onGrid: setDown, onSlot: wearHeld, onTown: dropOnTown };

  /** A place in a tab of the town chest that is laid out its own way: one kind of thing, and how many of it the crew keeps. */
  const townPlace = (key: string, name: string, icon: ReactNode, total: number) => {
    const s = (chestStacks.find((o) => o.key === key) ?? null) as Splittable | null;
    return (
      <button
        key={key}
        className={`town-place ${s ? "" : "none"} ${s && held?.from === "chest" && held.stack.key === key ? "lifted" : ""}`}
        aria-label={`${name}, ${total}`}
        onPointerEnter={() => !held && s && setHover({ zone: "chest", key })}
        onPointerLeave={() => setHover(null)}
        onPointerDown={(e) => {
          if (!held && s && e.button === 0 && !e.shiftKey) press.current = { stack: s, from: "chest", x: e.clientX, y: e.clientY, dragging: false };
        }}
        onClick={(e) => {
          if (held || !s) return; // The tab takes what is in hand.
          e.stopPropagation();
          if (e.shiftKey) moveOut(s);
          else lift(s, "chest", e);
        }}
        onContextMenu={(e) => {
          if (held || !s) return;
          e.preventDefault();
          e.stopPropagation();
          setSplit({ stack: s, into: false, at: { x: e.clientX, y: e.clientY } });
        }}
      >
        <span className="town-place-icon">{icon}</span>
        <span className="town-place-name">{name}</span>
        <strong className="town-place-qty">{total}</strong>
      </button>
    );
  };

  /** What a grid needs to hear from the things on it. */
  const gridHandlers = (zone: Zone) => ({
    onCell: (at: Spot | null) => setCell((was) => (at ? (was?.zone === zone && was.x === at.x && was.y === at.y ? was : { ...at, zone }) : was?.zone === zone ? null : was)),
    onSetDown: setDown,
    onHover: (key: string | null) => setHover(key ? { zone, key } : null),
    onPress: (s: Stack, e: Point) => { press.current = { stack: s, from: zone, x: e.clientX, y: e.clientY, dragging: false }; },
    onPick: (s: Stack, e: Point) => lift(s, zone, e),
  });
  const putBack = (e: ReactMouseEvent) => {
    if (!held) return;
    e.preventDefault();
    setHeld(null);
  };

  const slotCell = (slot: Slot) => {
    const item = worn.get(slot);
    const at = DOLL[slot];
    const inHand = held?.stack.t === "gear" && held.from === "pack" ? held.stack.item : null;
    // The slot the thing in hand belongs in lights up; one it cannot be worn in at all is marked.
    const fits = inHand?.slot === slot;
    const cannot = fits && !!equipProblem(inHand!, c.class_id, c.level);
    // An empty off hand beside a two-handed weapon: the weapon is shown in it, ghosted on its rarity's colour, for it is held in both.
    const main = worn.get("main_hand");
    const both = slot === "off_hand" && !item && main && isTwoHanded(main.ref) ? main : null;
    const shown = item ?? both;
    const style: CSSProperties = { left: at.x * bu, top: at.y * bu, width: at.w * bu, height: at.h * bu, ...(shown ? ({ borderColor: RARITY_COLOR[shown.rarity], "--tint": RARITY_COLOR[shown.rarity] } as CSSProperties) : {}) };
    // A lit torch held in this hand, on a map: what is worn here is set aside while it is.
    const lit = torch && TORCH_SLOT === slot ? torch : null;
    const aside = !item ? "" : ` Your ${item.name} is set aside while you hold it.`;
    return (
      <Fragment key={slot}>
      <button
        className={`doll-slot ${item ? "" : both ? "both-hands" : "empty"} ${lit ? "aside" : ""} ${item?.hidden ? "unseen" : ""} ${fits ? (cannot ? "cannot" : "fits") : ""} ${held?.from === "worn" && held.stack.key === `gear:${item?.id}` ? "lifted" : ""}`}
        style={style}
        title={item ? undefined : both ? `${SLOT_LABEL[slot]}: your ${both.name} is held in both hands` : `${SLOT_LABEL[slot]}: empty`}
        onPointerEnter={() => !held && setHover(item ? { zone: "worn", key: `gear:${item.id}` } : null)}
        onPointerLeave={() => setHover(null)}
        data-slot={slot}
        onPointerDown={(e) => {
          if (!held && item && !gearLocked && e.button === 0 && !e.shiftKey) press.current = { stack: { t: "gear", key: `gear:${item.id}`, item }, from: "worn", x: e.clientX, y: e.clientY, dragging: false };
        }}
        onClick={(e) => {
          if (held) {
            wearHeld();
          } else if (item) {
            if (gearLocked) return;
            if (e.shiftKey) void unequip(item.id);
            else lift({ t: "gear", key: `gear:${item.id}`, item }, "worn", e);
          }
        }}
      >
        {item ? (
          <Icon name={item.icon} color={RARITY_COLOR[item.rarity]} size={iconPx(at.w, at.h, bu)} />
        ) : both ? (
          <Icon name={both.icon} color={RARITY_COLOR[both.rarity]} size={iconPx(at.w, at.h, bu)} />
        ) : (
          <Icon name={SLOT_ICON[slot]} color="#4a4336" size={iconPx(at.w, Math.min(at.h, at.w), bu)} silhouette />
        )}
        {!item && !both && <span className="slot-name">{SLOT_LABEL[slot]}</span>}
        {item && <TraitBadge item={item} />}
      </button>
      {/* Over the whole slot, not in it (a button cannot hold a button): the lit torch, as what this hand holds. A click puts it away. */}
      {lit && (
        <button
          className="doll-torch"
          style={{ left: at.x * bu, top: at.y * bu, width: at.w * bu, height: at.h * bu }}
          aria-label="Put away the lit torch in your off hand"
          aria-disabled={!lit.stow}
          title={`Lit torch, in your off hand: ${lit.rounds} round${lit.rounds === 1 ? "" : "s"} of light left.${aside} ${lit.stow ? `Click to put it out and stow it in your pack${item ? `, and take up your ${item.name} again` : ""}.` : (lit.why ?? "You cannot put it away now.")}`}
          onClick={() => lit.stow?.()}
        >
          <Icon name={ITEM_ICON.torch.name} color={ITEM_ICON.torch.color} size={iconPx(at.w, at.h, bu)} />
          <span className="doll-torch-text"><strong>Lit torch</strong>{lit.rounds} left</span>
        </button>
      )}
      {/* Beside the slot, not in it (a button cannot hold a button): show or hide the piece on the hero. It counts either way. Not for what is held in the hands. */}
      {item && canHide(slot) && (
        <button
          className="gear-eye"
          style={{ left: (at.x + at.w) * bu, top: at.y * bu }}
          aria-pressed={!!item.hidden}
          aria-label={item.hidden ? `Show ${item.name}` : `Hide ${item.name}`}
          title={item.hidden ? "Hidden: still worn and counted, but not shown on your hero. Click to show it." : "Hide it on your hero (it still counts)"}
          onClick={() => void setHidden(item.id, !item.hidden)}
        >
          <EyeGlyph shut={!!item.hidden} />
        </button>
      )}
      </Fragment>
    );
  };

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
  const picked = inside.find((f) => f.id === pickedDecor) ?? null;
  /** What stands in the way of the trade, or what was just refused, in red. */
  const tradeNote = trade ? (trade.note ?? refused ?? (trade.mineOk ? null : trade.problem)) : null;

  /**
   * What a shift-click does with a thing where it lies, as buttons for a finger: on its card (held open by a press),
   * and in the bag's strip with it in hand. `why` is why it cannot be done just now.
   */
  const actsOn = (zone: Zone | "worn" | "theirs" | "party", s: Stack): { verb: string; why?: string | null; run(): void }[] => {
    if (zone === "theirs" || zone === "party") return [];
    if (zone === "worn") return s.t === "gear" ? [{ verb: "Take off", why: gearLocked, run: () => unequip(s.item.id) }] : [];
    if (zone === "chest") return [{ verb: trade ? "Take back" : "Take out", why: outProblem(s), run: () => moveOut(s) }];
    const acts: ReturnType<typeof actsOn> = [];
    if (sideOpen && !fixed(s)) acts.push({ verb: trade ? "Offer" : tab ? "Put in" : "Stow", why: inProblem(s), run: () => moveIn(s) });
    if (s.t === "gear" && !trade) acts.push({ verb: "Wear", why: gearLocked ?? equipProblem(s.item, c.class_id, c.level), run: () => equip(s.item.id) });
    if (s.t === "use" && usable) acts.push({ verb: "Use", why: usable.blocked(s.kind), run: () => usable.use(s.kind) });
    if (s.t === "stone" && stones) acts.push({ verb: "Put in the slot", why: stones.blocked(s.stone), run: () => void putCharter(s.stone) });
    return acts;
  };

  /** A thing in a party member's pack (PartyBags.tsx): its usual card, which the party window shows beside itself. Gear is weighed for its holder. */
  const frozenParty = useAltFrozen(partyHover);
  const partyDetail = ({ pack, stack }: { pack: PartyPack; stack: Stack }) =>
    stack.t === "gear" ? <ItemDetail item={stack.item} current={null} equipped={false} classId={pack.classId} level={pack.level} hero={null} />
    : stack.t === "stone" ? <CharterDetail stone={stack.stone} total={stack.total} who={pack.name} how={touch ? PARTY_HOW.touch : PARTY_HOW.mouse} />
    : stack.t === "use" ? <ConsumableDetail kind={stack.kind} total={stack.total} who={pack.name} how={touch ? PARTY_HOW.touch : PARTY_HOW.mouse} />
    : <MaterialDetail kind={stack.kind} total={stack.total} where="party" who={pack.name} />;
  // A finger has no hover: it taps a thing there for its card, over the whole screen.
  const partyCard = frozenParty.value && !finger.current && !held && !split ? partyDetail(frozenParty.value) : null;
  const partySheetStack = partySheet?.stack ?? null;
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
      {partyOpen && !sideOpen && !trade && (
        <PartyBags packs={partyPacks} busy={partyBusy} note={partyNote} onMove={(from, to, thing) => void partyMove(from, to, thing)} onHover={setPartyHover} onTap={(pack, stack) => finger.current && setPartySheet({ pack, stack })} card={partyCard} cardFrozen={frozenParty.frozen} onClose={() => (setPartyOpen(false), setPartyHover(null))} />
      )}
      {trade && (
        <div className={`bag trade-window panel window timber ${held ? "holding" : ""}`} role="dialog" aria-label={`Trade with ${trade.with}`} style={{ "--u": `${CU}px` } as CSSProperties} onContextMenu={putBack}>
          <span className="win-plate">Trade</span>
          <BrassCorners />
          <button className="bag-close hud-btn" aria-label="Cancel the trade" title="Cancel the trade (Esc)" onClick={onClose}>×</button>
          <div className="trade-tabs"><span className="trade-tab">{trade.with}</span></div>

          {/* Each side's box is ringed in green once that player has accepted the table as it stands. */}
          <div className="trade-boxes">
            <section className={`trade-box ${trade.theirs.ok ? "ok" : ""}`} aria-label={`${trade.with}'s offer${trade.theirs.ok ? ", accepted" : ""}`}>
              <h3>{trade.with}'s offer{trade.theirs.ok && <span className="trade-said">Accepted</span>}</h3>
              <div className="pack-wrap">
                <PackGrid
                  zone="theirs"
                  name={`${trade.with}'s offer`}
                  u={CU}
                  rows={pair ? Math.max(PAIR_THEIR_ROWS, ...theirShapes.map((s) => (theirLayout.spots.get(s.key)?.y ?? 0) + s.h)) : theirLayout.rows}
                  baseRows={TRADE_ROWS}
                  stacks={theirStacks}
                  spots={theirLayout.spots}
                  held={null}
                  target={null}
                  onCell={() => undefined}
                  onSetDown={() => undefined}
                  onHover={(key) => setHover(key ? { zone: "theirs", key } : null)}
                  onPress={() => undefined}
                  onPick={() => undefined}
                  onQuick={() => undefined}
                />
              </div>
              <div className="trade-gold" title={`Gold ${trade.with} adds to the trade`}><Icon name="cash" color="#ffd23f" size={20} /><strong>{trade.theirs.gold}</strong><span className="muted">gold</span></div>
            </section>

            <section className={`trade-box ${trade.mineOk ? "ok" : ""}`} aria-label={`Your offer${trade.mineOk ? ", accepted" : ""}`}>
              <h3>Your offer{trade.mineOk && <span className="trade-said">Accepted</span>}</h3>
              <div className="pack-wrap">
                <PackGrid
                  zone="chest"
                  name="Your offer"
                  u={CU}
                  rows={chestLayout.rows}
                  baseRows={TRADE_ROWS}
                  stacks={chestStacks}
                  spots={chestLayout.spots}
                  held={held}
                  target={targetIn("chest")}
                  {...gridHandlers("chest")}
                  // Shift-click: back into the pack.
                  onQuick={(s) => moveOut(s)}
                  onSplit={(s, at) => setSplit({ stack: s, into: false, at })}
                />
              </div>
              <label className="trade-gold" title="Gold you add to the trade">
                <Icon name="cash" color="#ffd23f" size={20} />
                <input
                  type="number"
                  min={0}
                  max={c.gold}
                  step={1}
                  inputMode="numeric"
                  placeholder="0"
                  aria-label="Gold you offer"
                  value={trade.mine.gold || ""}
                  enterKeyHint="done"
                  // A phone's keyboard is put away by its Done key.
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  onChange={(e) => trade.setMine({ ...trade.mine, gold: Math.max(0, Math.min(c.gold, Math.floor(Number(e.target.value)) || 0)) })}
                />
                <span className="muted">{pair ? `of ${c.gold}` : `of your ${c.gold} gold`}</span>
              </label>
            </section>
          </div>

          {trade.theirs.missing > 0 && <p className="bad trade-note">{trade.with} no longer has {trade.theirs.missing === 1 ? "one of the things" : "some of the things"} they offered.</p>}
          {/* Paired with the bag there is no line to spare for it: it is said in the foot. */}
          {tradeNote && !pair && <p className="bad trade-note" role="status">{tradeNote}</p>}
          <footer className="bag-foot trade-foot">
            <button className={trade.mineOk ? "" : "primary"} disabled={trade.busy || (!trade.mineOk && !!trade.problem)} onClick={() => trade.accept(!trade.mineOk)}>
              {trade.mineOk ? "Cancel accept" : "Accept"}
            </button>
            <span className={`trade-state ${pair && tradeNote ? "bad" : "muted"}`} role={pair ? "status" : undefined}>
              {pair && tradeNote ? tradeNote : trade.mineOk && trade.theirs.ok ? "Trading…" : trade.mineOk ? `Waiting for ${trade.with} to accept.` : trade.theirs.ok ? `${trade.with} has accepted.` : touch ? "Tap or drag things over from your pack." : "Shift-click or drag things from your bag."}
            </span>
            <span className="spacer" />
            <button onClick={onClose}>Cancel</button>
          </footer>
        </div>
      )}
      {chest && box && (
        <div className={`bag chest-window panel window timber ${held ? "holding" : ""}`} role="dialog" aria-label={box.label} style={{ "--u": `${CU}px` } as CSSProperties} onContextMenu={putBack}>
          <span className="win-plate">{box.label}</span>
          <BrassCorners />
          <button className="bag-close hud-btn" aria-label={`Close the ${box.label}`} title="Close (Esc)" onClick={chest.onClose}>×</button>
          {!own ? <p className="muted chest-wait">Counting…</p> : (
            <div className="pack-wrap">
              <PackGrid
                zone="chest"
                name={`In the ${box.label}`}
                u={CU}
                rows={chestLayout.rows}
                baseRows={chestRows}
                stacks={chestStacks}
                decor={inside}
                spots={chestLayout.spots}
                held={held}
                target={targetIn("chest")}
                {...gridHandlers("chest")}
                // Shift-click: straight out into the pack. The server says why not, if the pack has no room.
                onQuick={(s) => moveOut(s)}
                onSplit={(s, at) => setSplit({ stack: s, into: false, at })}
                onDecor={(id) => setPickedDecor((was) => (was === id ? null : id))}
                pickedDecor={pickedDecor}
              />
            </div>
          )}

          {(picked || looseDecor.length > 0) && (
            <div className="chest-decor">
              {picked && (
                <div className="hut-box-row">
                  <span className="with-icon"><ThingIcon icon={furnishingIcon(picked.defId)} size={27} />{picked.label}</span>
                  <button className="small" onClick={() => chest.carry(picked.id)}>Set out</button>
                  <button className="small" onClick={() => chest.send({ type: "pick_up", id: picked.id })}>To storage</button>
                </div>
              )}
              {looseDecor.length > 0 && (
                <div className="row">
                  <select value={addPiece} onChange={(e) => setAddPiece(e.target.value)} aria-label="Decoration to put in">
                    <option value="">A decoration from storage…</option>
                    {looseDecor.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                  </select>
                  <button className="small" disabled={!addPiece || chestFree < 1} onClick={() => (chest.send({ type: "put_in", id: Number(addPiece), into: box.id }), setAddPiece(""))}>Put in</button>
                </div>
              )}
            </div>
          )}

          <footer className="bag-foot">
            <span
              className={`carry ${chestUsed > chestTotal ? "bad" : chestUsed === chestTotal ? "warn" : "muted"}`}
              title={`${CHEST_COLS} × ${chestRows} squares. Each thing takes its own footprint; a stack of up to ${STACK_MAX} of a material takes one, and so does a decoration. What is kept in here is used for crafting and building at home.`}
            >
              {chestUsed} / {chestTotal}{chestUsed > chestTotal ? " · over" : ""}
            </span>
            <span className="muted chest-keys">{touch ? CHEST_KEYS.touch : CHEST_KEYS.mouse}</span>
            <span className="spacer" />
            <button className="small" title="Pack everything tight, biggest first" onClick={() => tidy("chest")}>Tidy</button>
          </footer>
        </div>
      )}
      {town && (
        <div className={`bag chest-window town-window panel window timber ${held ? "holding" : ""}`} role="dialog" aria-label="The town chest" style={{ "--u": `${CU}px` } as CSSProperties} onContextMenu={putBack}>
          <span className="win-plate">Town Chest</span>
          <BrassCorners />
          <button className="bag-close hud-btn" aria-label="Close the town chest" title="Close (Esc)" onClick={town.onClose}>×</button>
          {town.bar}
          {/* Not read yet (the Harbor reads it ahead, so this is rare): the bare squares, which fill as it comes. */}
          {!tab ? <div className="pack-wrap"><div className="pack-grid-2" style={{ height: 8 * CU }} aria-hidden /></div> : tab.kind === "general" ? (
            <div className="pack-wrap">
              <PackGrid
                zone="chest"
                name={`In ${tab.name}`}
                u={CU}
                rows={chestLayout.rows}
                baseRows={chestRows}
                stacks={chestStacks}
                spots={chestLayout.spots}
                held={held}
                target={targetIn("chest")}
                {...gridHandlers("chest")}
                // Shift-click: straight out into the pack.
                onQuick={(s) => moveOut(s)}
                onSplit={(s, at) => setSplit({ stack: s, into: false, at })}
                splitCharters
              />
            </div>
          ) : (
            // A tab laid out its own way: what is in hand goes in wherever on it it is set down.
            <div className={`town-ledger ${tab.kind} ${held?.from === "pack" ? (inProblem(held.stack) ? "refuses" : "takes") : ""}`} data-town-drop role="group" aria-label={`In ${tab.name}`} onClick={() => held && dropOnTown()}>
              {tab.kind === "materials" ? (
                <div className="town-places">
                  {RESOURCE_KINDS.map((k) => townPlace(`mat:${k}:0`, label("resource", k), <ThingIcon icon={resourceIcon(k)} size={Math.round(CU * 0.9)} />, kept[k] ?? 0))}
                </div>
              ) : (
                CHARTER_SHELVES.map((shelf, n) => {
                  const here = Object.entries(kept).flatMap(([k, qty]) => {
                    const stone = qty > 0 ? charterOfItem(k) : null;
                    return stone && stone.length === n ? [{ stone, qty }] : [];
                  }).sort((a, b) => charterKey(a.stone).localeCompare(charterKey(b.stone)));
                  return (
                    <section key={shelf} className="town-shelf">
                      <h3>{shelf} <span className="muted">· {n === 0 ? "says nothing" : n === 1 ? "says one thing" : `says ${n} things`}</span></h3>
                      <div className="town-places">
                        {here.length === 0
                          ? <span className="muted town-none">None kept.</span>
                          : here.map((h) => townPlace(`stone:${charterKey(h.stone)}:0`, h.stone.length ? h.stone.map((id) => modName(id)).join(", ") : "Blank", <Icon name={CHARTER_ICON(n).name} color={CHARTER_ICON(n).color} size={Math.round(CU * 0.9)} />, h.qty))}
                      </div>
                    </section>
                  );
                })
              )}
            </div>
          )}

          <footer className="bag-foot">
            {tab?.kind === "general" ? (
              <>
                <span
                  className={`carry ${chestUsed > chestTotal ? "bad" : chestUsed === chestTotal ? "warn" : "muted"}`}
                  title={`${CHEST_COLS} × ${chestRows} squares. Each thing takes its own footprint; a stack of up to ${STACK_MAX} of a material or of charters takes one. Whatever one of the crew puts in, any of you may take out.`}
                >
                  {chestUsed} / {chestTotal}{chestUsed > chestTotal ? " · over" : ""}
                </span>
                <span className="muted chest-keys">{touch ? CHEST_KEYS.touch : CHEST_KEYS.mouse}</span>
                <span className="spacer" />
                <button className="small" title="Pack everything tight, biggest first" onClick={() => tidy("chest")}>Tidy</button>
              </>
            ) : tab ? (
              <>
                <span className="muted chest-keys">Drop {tab.kind === "materials" ? "materials" : "charters"} anywhere here · {touch ? "hold one to take part of it" : "shift-click takes a stack out · right-click takes part"}</span>
                <span className="spacer" />
                <button
                  className="small"
                  disabled={!stacks.some((s) => s.t === (tab.kind === "materials" ? "mat" : "stone"))}
                  title={tab.kind === "materials" ? "Every material in your pack, into the chest" : "Every charter in your pack, into the chest"}
                  onClick={() => putAll(tab.kind === "materials" ? "mat" : "stone")}
                >
                  Put in all you carry
                </button>
              </>
            ) : <span className="spacer" />}
          </footer>
        </div>
      )}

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
        {(!pair || pair.doll) && <div className={`bag-doll ${gearLocked ? "locked" : ""}`} style={{ height: DOLL_ROWS * bu }}>
          <DollChart slots={CHART_SLOTS} unit={bu} focus={{ x: DOLL.body.x + DOLL.body.w / 2, y: DOLL.body.y + DOLL.body.h / 2 }} pad={{ x: 3, y: 8 }} />
          {SLOTS.map(slotCell)}
        </div>}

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
              {!!partyPacks?.length && !sideOpen && !trade && (
                <button type="button" className="small" aria-pressed={partyOpen} title="Your party's packs, beside this one: drag things between them" onClick={() => setPartyOpen((o) => !o)}>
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
      {partySheet && partySheetStack && (
        <CardSheet
          label={stackName(partySheetStack)}
          onClose={() => setPartySheet(null)}
          acts={[{ verb: "Take it", why: partyBusy ? "Moving something else first…" : outProblem(partySheetStack), run: () => void partyMove(partySheet.pack.id, me.player.id, thingOf(partySheetStack)) }]}
        >
          {partyDetail(partySheet)}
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
          verb={split.into ? (trade ? "Offer" : tab ? "Put in" : "Stow") : trade ? "Take back" : "Take"}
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

/**
 * A thing's card, opened by a finger: over the whole screen until its X is tapped, with a button for each thing that can
 * be done with it. One that cannot be done just now says why under the buttons, as a finger has no tooltips.
 */
function CardSheet({ label, acts, onClose, children }: { label: string; acts: { verb: string; why?: string | null; run(): void }[]; onClose(): void; children: ReactNode }) {
  const whys = [...new Set(acts.flatMap((a) => (a.why ? [a.why] : [])))];
  return (
    <aside className="bag-card bag-sheet timber" role="dialog" aria-label={label}>
      <button className="bag-sheet-close hud-btn" aria-label="Close" onClick={onClose}>×</button>
      <div className="bag-sheet-body">{children}</div>
      {acts.length > 0 && (
        <div className="bag-sheet-foot">
          {whys.map((w) => <p key={w} className="muted">{w}</p>)}
          {acts.map((a, i) => (
            <button key={a.verb} className={i === acts.length - 1 ? "primary" : ""} disabled={!!a.why} onClick={() => (onClose(), a.run())}>{a.verb}</button>
          ))}
        </div>
      )}
    </aside>
  );
}

/** What a charter carries, how many there are, and what it is for. */
function CharterDetail({ stone, total, how, inChest = false, who }: { stone: Charter; total: number; how?: string; inChest?: boolean; /** Another hero of the party who carries it (PartyBags.tsx). */ who?: string }) {
  const icon = CHARTER_ICON(stone.length);
  return (
    <div className="mat-detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: "var(--line)" }}><Icon name={icon.name} color={icon.color} size={54} /></span>
        <div>
          <strong>{charterName(stone)}</strong>
          <div><span className="tag" style={{ marginLeft: 0 }}>for the atlas</span></div>
        </div>
      </div>
      {stone.length === 0 ? (
        <p className="muted">It says nothing: it opens a place and changes nothing about it.</p>
      ) : (
        <ul className="stone-carries">
          {stone.map((id) => (
            <li key={id}>
              <strong>{modName(id)}</strong> <span className="muted">· {modSide(id)}</span>
              <br />
              <span className="muted">{modEffect(id).blurb}</span>
            </li>
          ))}
        </ul>
      )}
      <p>{inChest ? "The crew keeps" : who ? `${who} carries` : "You carry"} <strong>{total}</strong>{inChest ? " here" : ""}. Put one into a place's slot on the atlas, opened aboard the ship at the pier, to set out for it: it is spent, and what it says is added to the place. Charters are drawn up and worked at Charter & Trade in the Harbor.</p>
      {how && <p className="muted">{how}</p>}
    </div>
  );
}

/** What a potion, a flask or a bomb does, how many there are, and how it is used from here. */
function ConsumableDetail({ kind, total, how, who }: { kind: Throwable; total: number; how: string; /** Another hero of the party who carries it. */ who?: string }) {
  const def = THROWABLES[kind];
  return (
    <div className="mat-detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: "var(--line)" }}><Icon name={ITEM_ICON[kind].name} color={ITEM_ICON[kind].color} size={54} /></span>
        <div>
          <strong>{def.name}</strong>
          <div><span className="tag" style={{ marginLeft: 0 }}>{def.drink ? "to drink or throw" : "to throw"}</span></div>
        </div>
      </div>
      <p className="muted">{def.blurb}</p>
      <p>{who ? `${who} carries` : "You carry"} <strong>{total}</strong>. Each one used is gone; the rest stay in {who ? "their" : "your"} pack from map to map.</p>
      <p className="muted">{how}</p>
    </div>
  );
}

/** How a thing in a party member's box is moved, on its card. */
const PARTY_HOW = {
  mouse: "Drag it onto your bag to take it, or onto another hero to give it to them.",
  touch: "Hold it a moment, then drag it onto your pack to take it, or onto another hero to give it to them.",
};

/** What a material is and where it goes. */
function MaterialDetail({ kind, total, where = "pack", who }: { kind: ResourceKind; total: number; where?: "pack" | "at-town" | "chest" | "town" | "offer" | "theirs" | "party"; /** Another hero of the party who carries it ("party"). */ who?: string }) {
  const touch = useMedia(TOUCH_QUERY);
  const price = (STALL_BUYS as Partial<Record<ResourceKind, number>>)[kind];
  return (
    <div className="mat-detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: "var(--line)" }}><ThingIcon icon={resourceIcon(kind)} size={54} /></span>
        <div>
          <strong>{label("resource", kind)}</strong>
          <div><span className="tag" style={{ marginLeft: 0 }}>material</span></div>
        </div>
      </div>
      {where === "town"
        ? <p>The crew keeps <strong>{total}</strong> in the town chest. Whatever one of you puts in, any of you may take out.</p>
        : <p>{where === "chest" ? "Kept in here:" : where === "offer" ? "You offer" : where === "theirs" ? "Offered to you:" : where === "party" ? `${who ?? "They"} carries` : "You carry"} <strong>{total}</strong>, {Math.ceil(total / STACK_MAX)} square{total > STACK_MAX ? "s" : ""} of up to {STACK_MAX}.</p>}
      <p className="muted">Spent from your pack on crafting, building, crew projects and the workshops. Inside your own hut, what is in its chests counts too.</p>
      {where === "chest" || where === "offer" || where === "town"
        ? <p className="muted">{touch ? "Take" : "Shift-click to take"} {where === "town" ? "a" : "the"} stack {where === "offer" ? "back" : "out"}{touch ? " from here, or split it to take part." : ", or right-click to take part of it."}</p>
        : where === "at-town" ? <p className="muted">{touch ? "Drag it into the town chest, or put it in from here; split it to put in part." : "Drag it into the town chest, or shift-click it; right-click to put in part of it."}</p>
        : where === "party" ? <p className="muted">{touch ? PARTY_HOW.touch : PARTY_HOW.mouse}</p>
        : where === "pack" && <p className="muted">Stow it in a chest in your hut to free the square, or hand it to a crewmate in a trade.</p>}
      {price && <p className="muted">The market stall buys it for {price}g each.</p>}
      {kind === "gem" && <p className="muted">Charter & Trade buys them for {GEM_PRICE}g each. Sealing a charter there takes gems, and so does annotating one with a boon.</p>}
    </div>
  );
}

// Kept for callers that list gear outside the bag.
export { ItemTile };
