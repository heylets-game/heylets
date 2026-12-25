// What lies in the pack and in the grid open beside it (a chest, a tab of the town chest, your side of a trade), where on
// each grid, and moving things from one to the other. A move is shown at once and sent in its turn: the lists here are
// the server's with the moves still on their way already made.

import { useEffect, useMemo, useRef, useState } from "react";
import { CHEST_COLS, FURNISHINGS, TRADE_CELLS, TRADE_ROWS, PACK_ROWS, type ResourceKind, type Resources, TOWN_TAB_CELLS, stackSort, charterItem, charterOfItem } from "@heylets/world";
import { api, type InventoryItem, type Me } from "../api";
import { useAct } from "../useAct";
import { toOwned, type OwnedItem } from "../items";
import { layoutPack, loadSaved, saveSaved, type Saved, type Shape } from "../ui/packLayout";
import { toStacks, type Stack } from "../ui/Slots";
import { wornAhead, type WearChange } from "../wearAhead";
import { type OpenChest, type OpenTown, type OpenTrade } from "./open";
import { countKey, decorKey, firstKey, shapeOf, type Zone } from "./things";
import { CHARTERS_STAY, STAYS_IN_PACK, bagRules } from "./rules";

/** Where a tab of the town chest keeps how its things lie, beside the chests of the hut (which are numbered from 1). */
const TOWN_SIDE = 1_000_000;

interface Opened {
  me: Me;
  chest: OpenChest | null;
  town: OpenTown | null;
  trade: OpenTrade | null;
  /** Ask something of the server, and read everything again after (useAct). */
  act: ReturnType<typeof useAct>["act"];
  /** Say why a move was not even sent. */
  setRefused(why: string | null): void;
}

export function useContents({ me, chest, town, trade, act, setRefused }: Opened) {
  const [saved, setSaved] = useState<Saved>(() => loadSaved(me.player.id));
  /** Moves between the bag and a chest that are still on their way to the server: where each thing is shown meanwhile. */
  const [gearAt, setGearAt] = useState<Map<number, { item: OwnedItem; to: Zone; box: number; op: number }>>(() => new Map());
  /** The same for stacks (materials, and charters at the town chest), by what they are counted under: how many of a kind are shown on each side while a move of them is under way. */
  const [matAt, setMatAt] = useState<Map<string, { pack: number; chest: number; box: number; op: number }>>(() => new Map());
  /** Gear put on or taken off whose answer is still to come: each is shown as made meanwhile (wearAhead.ts). */
  const [wearing, setWearing] = useState<WearChange[]>([]);
  /** The moves go to the server one after another, so each answer is about a state the screen knows. */
  const sending = useRef<Promise<unknown>>(Promise.resolve());
  const opCount = useRef(0);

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
  // ---- their side of the trade: there to be looked at ----
  const theirStacks = useMemo(() => (trade ? toStacks(trade.theirs.gear, trade.theirs.resources) : []), [trade?.theirs.gear, trade?.theirs.resources]);
  const theirShapes = useMemo(() => theirStacks.map(shapeOf), [theirStacks]);
  /** Where their things lie, kept so they do not shuffle as more are laid down. */
  const [theirSaved, setTheirSaved] = useState<Saved>({});
  const theirLayout = useMemo(() => layoutPack(theirShapes, theirSaved, TRADE_ROWS), [theirShapes, theirSaved]);
  useEffect(() => {
    if (theirShapes.some((s) => !theirSaved[s.key])) setTheirSaved(Object.fromEntries(theirLayout.spots));
  }, [theirShapes, theirSaved, theirLayout]);

  /** The squares of the pack that are filled, as it is shown (the server's count runs behind while moves are under way). */
  const packUsed = shapes.reduce((n, s) => n + s.w * s.h, 0);
  const { fixed, fitsIn, inProblem, outProblem } = bagRules({ side: trade ? "trade" : town ? "town" : "chest", tab: tab?.kind ?? null, name: box?.label ?? "chest", kept, used: chestUsed, free: chestFree, packHeld, packUsed, limit: carry?.limit ?? null });
  const rules = { fixed, fitsIn, inProblem, outProblem };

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

  return {
    items, worn, wornStacks, stacks, layout, packHeld, packUsed, tab, own, box, gridded, sideOpen, kept, chestStacks, inside, looseDecor, chestTotal, chestRows, chestLayout, chestUsed, chestFree,
    theirStacks, theirShapes, theirLayout, rules, putAll, moveIn, moveOut, stacksOf, layoutOf, rememberIn, tidy,
    shapesOf: (z: Zone) => (z === "chest" ? chestShapes : shapes),
    /** Gear put on or taken off, shown as made while its answer is on the way. */
    wearing,
    wear: (itemId: number, on: boolean, run: () => Promise<unknown>) => send((op) => setWearing((was) => [...was, { op, itemId, on }]), run),
  };
}
export type BagContents = ReturnType<typeof useContents>;
