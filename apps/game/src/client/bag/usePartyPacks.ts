// The packs of the rest of the party (PartyBags.tsx), shown beside the bag: what is in them, what of it is being looked
// at, and moving a thing between two heroes.

import { useEffect, useState } from "react";
import { type Me } from "../api";
import { type Stack } from "../ui/Slots";
import { moveInParty, readPartyPacks, type PartyPack, type PartyThing } from "../PartyBags";

export function usePartyPacks({ me, refresh, setRefused }: { me: Me; refresh(): Promise<unknown>; setRefused(why: string | null): void }) {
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
  return { packs: partyPacks, open: partyOpen, setOpen: setPartyOpen, busy: partyBusy, note: partyNote, hover: partyHover, setHover: setPartyHover, sheet: partySheet, setSheet: setPartySheet, move: partyMove };
}
