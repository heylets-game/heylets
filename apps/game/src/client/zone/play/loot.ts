// Things found, taken and paid for, doors and torches in the pack.

import { lootIn, lootGroup, sharedLoot, modName, charterName } from "@heylets/world";
import { label } from "../../labels";
import { lootLine, ownHero } from "../viewShared";
import type { Handlers } from "./playing";

export const loot = {
  looked(ev, p) {
    const { next, later } = p;
    const { setNote, setLooting } = p.ctx;
    // Your own look into something (or one of your party's): its window opens. Anyone else's is their own business.
    if (ownHero(next, ev.id)) {
      const found = next.loot?.find((s) => s.id === ev.spot);
      // Nothing there (it had nothing on it, or someone has had it all already): said, with no window opened on nothing.
      // A body is searched with those beside it (lootGroup): nothing on any of them.
      if (found && lootGroup(next, found).every((s) => lootIn(s, ev.id)?.length === 0)) later(() => setNote(`There is nothing ${found.kind === "body" ? "on" : "in"} it.`));
      else later(() => setLooting(ev.spot));
    }
  },
  took(ev, p) {
    const { next, name, say, later } = p;
    const { lootingNow, setNote, refresh } = p.ctx;
    const { view } = p.beat;
    // Said to everyone, with where it came out of: a body or a chest is first come, first served, and the rest should know what has gone.
    const from = next.loot?.find((s) => s.id === ev.spot);
    const where = !from ? "" : from.kind === "spoils" ? " from their share of the spoils" : from.kind === "chest" ? ` from ${from.chest === "hoard" ? "the hoard" : from.chest === "vault" ? "the strongbox" : "the chest"}` : from.kind === "crate" ? " from a broken crate" : ` from the fallen ${from.name}`;
    say(`${name(ev.id)} takes ${ev.items.map(lootLine).join(", ")}${where}.`, "good");
    // Someone else has had the last of what you were looking into: its window shuts, and this is why.
    if (from && !ownHero(next, ev.id) && lootingNow.current === ev.spot && sharedLoot(from) && from.shared?.length === 0) setNote(`${name(ev.id)} took the last of it.`);
    later(() => view?.pickups(ev.id, ev.items.map((item) => ({ text: `+${lootLine(item)}`, color: item.t === "gold" ? "#ffd23f" : item.t === "gear" ? "#c4b5fd" : item.t === "stone" ? "#7fd0ff" : "#e8dcc0" }))));
    if (ownHero(next, ev.id)) later(() => void refresh());
  },
  spoils(ev, p) {
    const { next, name, say, later } = p;
    const { refresh } = p.ctx;
    const { view } = p.beat;
    const found = [
      ...(ev.gold ? [`${ev.gold} gold`] : []),
      ...Object.entries(ev.resources).filter(([, n]) => n).map(([kind, n]) => `${n} ${label("resource", kind).toLowerCase()}`),
      ...(ev.item ? [ev.item] : []),
      ...(ev.potions ? [ev.potions === 1 ? "a healing potion" : `${ev.potions} healing potions`] : []),
      ...(ev.torches ? [ev.torches === 1 ? "a torch" : `${ev.torches} torches`] : []),
      ...(ev.blueprint ? ["a blueprint"] : []),
      ...(ev.furnishing ? [ev.furnishing] : []),
      ...(ev.stone ? [`a ${charterName(ev.stone).toLowerCase()} (${ev.stone.map((id) => modName(id)).join(", ")}) for the crew's case`] : []),
    ];
    // A crate pays no XP: only what was in it is told.
    if (ev.xp > 0) say(`${name(ev.id)} earns ${ev.xp} XP${found.length > 0 ? ` and takes ${found.join(", ")}` : ""}.`);
    else if (found.length > 0) say(`${name(ev.id)} takes ${found.join(", ")}.`);
    // And over their head, one thing at a time: gold first, then the XP, then whatever else.
    const pops = [
      ...(ev.gold ? [{ text: `+${ev.gold} gold`, color: "#ffd23f" }] : []),
      ...(ev.xp > 0 ? [{ text: `+${ev.xp} XP`, color: "#ffe27a", xp: ev.xp }] : []),
      ...Object.entries(ev.resources).filter(([, n]) => n).map(([kind, n]) => ({ text: `+${n} ${label("resource", kind).toLowerCase()}`, color: "#e8dcc0" })),
      ...(ev.item ? [{ text: `+${ev.item}`, color: "#c4b5fd" }] : []),
      ...(ev.potions ? [{ text: ev.potions === 1 ? "+1 healing potion" : `+${ev.potions} healing potions`, color: "#ff8a8a" }] : []),
      ...(ev.torches ? [{ text: ev.torches === 1 ? "+1 torch" : `+${ev.torches} torches`, color: "#ffb070" }] : []),
      ...(ev.blueprint ? [{ text: "+a blueprint", color: "#9fd8ff" }] : []),
      ...(ev.furnishing ? [{ text: `+${ev.furnishing}`, color: "#9fd8ff" }] : []),
      ...(ev.stone ? [{ text: `+${charterName(ev.stone)}`, color: "#7fd0ff" }] : []),
    ];
    if (pops.length > 0) later(() => view?.pickups(ev.id, pops));
    // Your own level, XP and materials as the server now has them (the hero acted as: the others are read on switching to them).
    if (ownHero(next, ev.id)) later(() => void refresh());
  },
  key(ev, p) {
    const { next, name, say, later } = p;
    const { view } = p.beat;
    // On the ring: over whoever found it, or (from a beaten band) your own hero, as the ring is everyone's.
    const finder = ev.id ?? next.you;
    later(() => view?.pickups(finder, [{ text: "+1 key", color: "#ffd98a" }]));
    say(ev.from === "chest" ? `${ev.id ? name(ev.id) : "Someone"} finds a key in it. (${ev.keys} on the ring)` : `A key falls from the beaten band. (${ev.keys} on the ring)`);
  },
  foraged(ev, p) {
    const { name, say } = p;
    say(`${name(ev.id)} picks the glowing mushrooms.`);
  },
  door(ev, p) {
    const { name, say } = p;
    say(ev.how === "key" ? `${name(ev.id)} unlocks the door.` : ev.how === "opened" ? `${name(ev.id)} opens the door.` : ev.how === "forced" ? `${name(ev.id)} forces the door: it gives way with a crash.` : `${name(ev.id)} throws a shoulder at the door: it holds.`);
  },
  opened(ev, p) {
    const { draft, name, say, later, sounds } = p;
    const { spells } = p.ctx;
    const { view } = p.beat;
    const chest = draft.pois.find((poi) => poi.id === ev.poi);
    later(() => {
      const top = chest ? view?.poiSpot(chest) : null;
      sounds.zone("chest_open", top ? { x: top.x, z: top.z } : undefined);
      view?.openChest(ev.poi);
      // The glints spill out once the lid is a little way up.
      if (top) p.beside(() => spells.current?.spill(top, ev.loot === "hoard"), 110);
    });
    say(`${name(ev.id)} opens ${ev.loot === "hoard" ? "the hoard" : ev.loot === "vault" ? "the strongbox" : "a chest"}.`);
  },
  paid(ev, p) {
    const { next, name, say, later } = p;
    const { refresh } = p.ctx;
    const { view } = p.beat;
    say(`${name(ev.id)} pays ${ev.gold} gold.`);
    later(() => view?.pickups(ev.id, [{ text: `-${ev.gold} gold`, color: "#ffd23f" }]));
    if (ownHero(next, ev.id)) later(() => void refresh());
  },
  stowed(ev, p) {
    const { say } = p;
    say(ev.place === "storage" ? `${ev.item} goes home to the storage chest: the pack is full.` : `${ev.item} is crammed into the pack, over what it holds.`);
  },
  lit(ev, p) {
    const { name, say } = p;
    say(`${name(ev.id)} lights a torch.`);
  },
  torch_out(ev, p) {
    const { name, say } = p;
    say(`${name(ev.id)}'s torch gutters out.`);
  },
  took_torch(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    if (ev.stowed) later(() => view?.pickups(ev.id, [{ text: "+1 torch", color: "#ffb070" }]));
    say(ev.stowed ? `${name(ev.id)} puts out a torch and stows it in the pack.` : `${name(ev.id)} picks up a burning torch.`);
  },
  torch_stowed(ev, p) {
    const { name, say, later } = p;
    const { view } = p.beat;
    later(() => view?.pickups(ev.id, [{ text: "+1 torch", color: "#ffb070" }]));
    say(`${name(ev.id)} puts out the torch and stows it in the pack.`);
  },
} satisfies Partial<Handlers>;
