// What a hero carries with them into every place in town: their sea bag, their logbook, and the sheet of whoever's
// name was pressed. Which is open, how one leads to another, and drawing them.

import { useMemo, useState, type ComponentProps } from "react";
import type { Me } from "../api";
import { HeroSheet, useHeroSheet } from "../HeroSheet";
import { InventoryScreen } from "../InventoryScreen";
import { Logbook } from "../Logbook";

export function useHeroPanels(you: string) {
  const [bag, setBag] = useState(false);
  const [book, setBook] = useState(false);
  const sheet = useHeroSheet(you);
  const { close } = sheet;
  /** Shut the lot: the player has left. */
  const shutAll = useMemo(() => () => {
    setBag(false);
    setBook(false);
    close();
  }, [close]);
  return { bag, setBag, book, setBook, sheet, shutAll };
}
export type HeroPanels = ReturnType<typeof useHeroPanels>;

interface Props {
  me: Me;
  refresh(): Promise<unknown>;
  panels: HeroPanels;
  /** Whether the bag is up, where the place has more to say about it than the player's own opening it (a chest opens it too). */
  bagUp?: boolean;
  /** The bag was shut, where there is more to do about that than shutting it. */
  onBagShut?(): void;
  /** What the place adds to the bag (a chest beside it). */
  bagWith?: Partial<ComponentProps<typeof InventoryScreen>>;
}

/** The bag, the logbook and the sheet, whichever of them are open. */
export function HeroPanelsUp({ me, refresh, panels, bagUp = panels.bag, onBagShut, bagWith }: Props) {
  const { setBag, book, setBook, sheet } = panels;
  if (!me.character) return sheet.open ? <HeroSheet id={sheet.open} you={me.player.id} onClose={sheet.close} /> : null;
  const shutBag = onBagShut ?? (() => setBag(false));
  return (
    <>
      {bagUp && <InventoryScreen key={`bag:${me.player.id}`} me={me} refresh={refresh} onClose={shutBag} onLogbook={() => { shutBag(); setBook(true); }} {...bagWith} />}
      {book && <Logbook key={`book:${me.player.id}`} me={me} refresh={refresh} onClose={() => setBook(false)} />}
      {sheet.open && <HeroSheet id={sheet.open} you={me.player.id} onClose={sheet.close} logbook={{ hero: me.character, open: () => { sheet.close(); setBook(true); } }} />}
    </>
  );
}
