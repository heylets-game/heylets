// What can be open beside the bag, or lend it something to do: each is given to the bag by whoever opened it.

import type { ReactNode } from "react";
import { type Furnishing, type HutClientMessage, type Resources, type Throwable, type TradeSide, type Charter } from "@heylets/world";
import { type ChestView, type Hut } from "../api";
import { type OwnedItem } from "../items";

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
