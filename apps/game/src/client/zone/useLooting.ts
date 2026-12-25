// Searching what the fallen leave, chests and the spoils: walking up to it and looking once there, the window it opens
// with the sea bag beside it, taking things out of it, and when it shuts.

import { useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { hexDistance } from "@heylets/core";
import { lootIn, lootGroup, sharedLoot, checkLoot, type LootSpot, type Unit, type ZoneView as ZoneViewState } from "@heylets/world";
import type { ZoneSend } from "../useZone";
import { asState } from "./viewShared";

interface Looting {
  state: ZoneViewState | null;
  /** The hero of yours being played: it is they who search. */
  self: Unit | undefined;
  selfId: string;
  /** What is being searched (a LootSpot's id), with its window open. */
  looting: string | null;
  setLooting(spot: string | null): void;
  /** Nothing can be done just now: a fight's end is still being shown. */
  blocked: boolean;
  /** That hero is in a fight. */
  fighting: boolean;
  /** Everything done has been answered by the server, so where they stand is where they are. */
  settled: boolean;
  bag: boolean;
  setBag: Dispatch<SetStateAction<boolean>>;
  send(action: ZoneSend): unknown;
  setNote(text: string): void;
}

export function useLooting({ state, self, selfId, looting, setLooting, blocked, fighting, settled, bag, setBag, send, setNote }: Looting) {
  /** Something clicked to be searched from further off than arm's length: the hero is walking up to it, and looks once there. */
  const lootNext = useRef<string | null>(null);

  /** Look into something lootable from where your own hero stands (the server says no from too far off, or in a fight). */
  const search = (spot: LootSpot) => {
    if (!state || blocked) return;
    lootNext.current = null;
    // What is known to be in it already: a body's or a chest's once anyone has looked, the spoils' once you have.
    const known = lootIn(spot, selfId);
    if (known?.length === 0 && lootGroup(state, spot).every((s) => lootIn(s, selfId)?.length === 0)) return setNote(sharedLoot(spot) ? `There is nothing left ${spot.kind === "body" ? "on" : "in"} it.` : "You have taken all of your share.");
    if (known) setLooting(spot.id);
    send({ type: "loot", unit: selfId, spot: spot.id });
  };

  // Walked up to something to search it: once there (and the walk answered), look into it. A fight breaking out calls it off.
  const ownAt = self?.pos;
  useEffect(() => {
    const id = lootNext.current;
    if (!id || !state || !ownAt) return;
    const spot = state.loot?.find((s) => s.id === id);
    if (!spot || fighting) return void (lootNext.current = null);
    if (settled && hexDistance(ownAt, spot.pos) <= 1) search(spot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ownAt?.q, ownAt?.r, fighting, settled, state?.loot]);
  // The window shuts when its hero walks off, a fight starts, or what it was open on is gone.
  useEffect(() => {
    if (!looting || !state) return;
    const spot = state.loot?.find((s) => s.id === looting);
    // (Or once it has been emptied: there is nothing more to look at.)
    const group = spot ? lootGroup(state, spot) : [];
    if (!spot || !ownAt || fighting || !group.some((s) => hexDistance(ownAt, s.pos) <= 1) || group.every((s) => lootIn(s, selfId)?.length === 0)) setLooting(null);
  }, [looting, state, ownAt, fighting]);
  // With something open to search, the sea bag is open beside it: what is taken goes there.
  // Opened for that, it goes away again with the loot window, however that shuts (closed, emptied, walked away from);
  // one that was open already goes only when the loot window is closed by hand (closeLoot).
  const bagForLoot = useRef(false);
  useEffect(() => {
    if (looting) {
      if (!bag) bagForLoot.current = true;
      setBag(true);
    } else if (bagForLoot.current) {
      bagForLoot.current = false;
      setBag(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looting]);
  const closeLoot = () => {
    setLooting(null);
    setBag(false);
  };

  // What is open to be searched, and why nothing can be taken from it just now (if so).
  const spot = looting ? state?.loot?.find((s) => s.id === looting) : undefined;
  const whyNot = state && spot && self ? checkLoot(asState(state), self, spot) : null;
  // What is open: the body clicked and every other beside it (lootGroup), in the one window.
  const spots = state && spot ? lootGroup(state, spot) : [];
  // What is in them: everyone's, if it is a body or a chest (and going as others take it); your own share of the spoils.
  // Each thing with the one it is in, and where in that one's list it is.
  const rows = spots.flatMap((one) => (lootIn(one, selfId) ?? []).map((item, at) => ({ spot: one, item, at })));
  const items = rows.map((r) => r.item);
  /** Take one thing, from whichever it is in, named by its own number: a click that lands after someone else's never takes whatever has moved into its place. */
  const takeOne = (index: number, uid = items[index]?.uid) => {
    const row = rows[index];
    if (row) send({ type: "take", unit: selfId, spot: row.spot.id, ...(uid !== undefined ? { uid } : { index: row.at }) });
  };
  const takeAll = () => {
    for (const one of spots) if ((lootIn(one, selfId)?.length ?? 0) > 0) send({ type: "take", unit: selfId, spot: one.id });
  };
  // Several searched at once: each name, with how many of it ("Webweaver x2 · Dire Wolf").
  const title = () => {
    const count = new Map<string, number>();
    for (const s of spots) count.set(s.name, (count.get(s.name) ?? 0) + 1);
    return [...count].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(" · ");
  };

  return {
    search,
    /** Look into it on getting to it, or (null) no longer. */
    searchOnArrival: (id: string | null) => void (lootNext.current = id),
    /** The window on what is being searched, if it is there to be. */
    window: spot && { spot, title: title(), items, sources: rows.map((r) => r.spot.id), blocked: whyNot ?? undefined, takeOne, takeAll, close: closeLoot },
  };
}
