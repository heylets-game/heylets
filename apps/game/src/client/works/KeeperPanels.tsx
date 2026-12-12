// Dealing with the smith or the apothecary, standing in front of them in
// their shop (KeeperView), laid out on their shelves (ShopShelf.tsx): the
// apothecary sells from her own stock for gold and brews from what you bring;
// the smith raises the rarity of your gear and makes new pieces, at a price.
// (The galley's cook has a panel too, but nothing to sell.) The hotbar is put
// away meanwhile; "Step away" walks you back from the keeper and brings it back.
//
// At the apothecary anything with a gold price can be haggled over, once a day:
// pick how much to ask off, and the server rolls for whether she agrees. The
// smith does not haggle.
//
// What can be done is worked out here only to grey out buttons; the server
// checks every purchase, flask, upgrade, craft and haggle again.

import { useState } from "react";
import { FLASK_RECIPES, HAGGLE_ASKS, HERO_CLASSES, KEEPER_PLACES, RARITY_COLOR, SHELF_DAILY, SLOTS, SLOT_LABEL, THROWABLES, THROWABLE_KINDS, craftCost, craftable, flaskProblem, haggledPrice, smithyCraftProblem, type Deal, type HaggleAsk, type ItemDef, type KeeperShop, type Slot, type Throwable } from "@heylets/world";
import { api, type ApothecaryView, type HaggleResult, type KeeperWare, type Me, type SmithyItem, type SmithyView } from "../api";
import { CostChips, RewardChips } from "../hutDrops";
import { Icon, ItemDetail } from "../items";
import { ShopShelf, type Said, type ShelfTab, type ShelfWare } from "../ShopShelf";
import { itemName, label } from "../labels";
import { regularFace } from "../RegularPanel";
import { GOLD_ICON, ThingIcon } from "../thingIcons";
import { ITEM_ICON } from "../zone/actionIcons";
import "./works.css";

export type { Said } from "../ShopShelf";

/** A gold price, with the list price struck through beside it once it has been talked down. */
function Price({ list, price }: { list: number; price: number }) {
  return (
    <span className="keeper-price">
      <ThingIcon icon={GOLD_ICON} size={16} />
      {price < list && <s className="muted">{list}g</s>}
      <strong>{price}g</strong>
    </span>
  );
}

/** What came of haggling over something, as a small tag on its row. */
function DealTag({ deal }: { deal: Deal | null }) {
  if (!deal) return null;
  return deal.pct > 0 ? <span className="tag good" title="Talked down today. The price holds until the day turns.">{deal.pct}% off today</span> : <span className="tag" title="You asked, and the answer was no. Try again tomorrow.">Price holds today</span>;
}

/** The three things to ask for, each with what it takes off and the chance of it. Shown under the row being haggled over. */
function HaggleAsks({ list, chances, busy, onAsk, onCancel }: { list: number; chances: Record<HaggleAsk, number>; busy: boolean; onAsk(ask: HaggleAsk): void; onCancel(): void }) {
  return (
    <div className="keeper-asks" role="group" aria-label="Haggle">
      <span className="muted small-note">One try today. The more you ask, the less likely it lands.</span>
      <div className="keeper-ask-row">
        {HAGGLE_ASKS.map((a) => (
          <button key={a.id} className="small" disabled={busy} onClick={() => onAsk(a.id)} title={`${a.pct}% off: ${list}g down to ${haggledPrice(list, a.pct)}g. About a ${chances[a.id]}% chance.`}>
            {a.label}
            <span className="keeper-ask-odds">−{a.pct}% · {chances[a.id]}% chance</span>
          </button>
        ))}
        <button className="small" disabled={busy} onClick={onCancel}>Never mind</button>
      </div>
    </div>
  );
}

/** What a keeper's panel shares: whether a request is out, the last word, and running one (reading the shop again when it fails). */
function useKeeperRun(reload: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);

  /** Run one request; on failure say why, and read the shop again in case it has changed. Resolves true when it went through. */
  const run = async (work: () => Promise<Said | void>): Promise<boolean> => {
    setBusy(true);
    setSaid(null);
    try {
      const done = await work();
      if (done) setSaid(done);
      return true;
    } catch (e) {
      setSaid({ text: (e as Error).message, tone: "bad" });
      void reload();
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, said, run };
}

/** What the haggling panels share: the request state, which row is being haggled over, and the haggle itself. */
function useDealing(shop: KeeperShop, reload: () => Promise<unknown>, refresh: () => Promise<unknown>, onSay: (text: string) => void) {
  const { busy, said, run } = useKeeperRun(reload);
  /** The key of the row whose asks are showing. */
  const [haggling, setHaggling] = useState<string | null>(null);

  const haggle = (key: string, ask: HaggleAsk) =>
    run(async () => {
      const res: HaggleResult = await api.haggle(shop, key, ask);
      setHaggling(null);
      onSay(res.line);
      await reload();
      return { text: `“${res.line}” ${res.won ? `${res.list}g comes down to ${res.price}g, for today.` : "The price holds, for today."}`, tone: res.won ? "good" : "plain" };
    });

  return { busy, said, haggling, setHaggling, run, haggle, refresh };
}

/** The Haggle button for a row, or nothing if it has been tried today or cannot be. */
function HaggleButton({ entry, deal, list, open, busy, disabled, onOpen }: { entry: string; deal: Deal | null; list: number; open: boolean; busy: boolean; disabled?: boolean; onOpen(key: string | null): void }) {
  if (deal || list <= 0) return null;
  return (
    <button className={`small keeper-haggle ${open ? "selected" : ""}`} disabled={busy || disabled} aria-expanded={open} title="Ask for something off the price. One try today." onClick={() => onOpen(open ? null : entry)}>
      Haggle
    </button>
  );
}

// ---------- the apothecary ----------

/** The Haggle button and, while it is open, the asks; or what came of haggling today. For the counter. */
function Haggling({ entry, deal, list, chances, d, disabled }: { entry: string; deal: Deal | null; list: number; chances: Record<HaggleAsk, number>; d: ReturnType<typeof useDealing>; disabled?: boolean }) {
  const open = d.haggling === entry;
  return (
    <>
      <DealTag deal={deal} />
      <HaggleButton entry={entry} deal={deal} list={list} open={open} busy={d.busy} disabled={disabled} onOpen={d.setHaggling} />
      {open && <HaggleAsks list={list} chances={chances} busy={d.busy} onAsk={(ask) => void d.haggle(entry, ask)} onCancel={() => d.setHaggling(null)} />}
    </>
  );
}

/** "−20%" for a price talked down today. */
const sealOf = (deal: Deal | null) => (deal && deal.pct > 0 ? `−${deal.pct}%` : undefined);

export function ApothecaryKeeperPanel({ view, setView, reload, refresh, onSay, onDone }: {
  view: ApothecaryView;
  setView(view: ApothecaryView): void;
  /** Fetch the shop again. */
  reload(): Promise<unknown>;
  /** Fetch the hero again (gold, the pack). */
  refresh(): Promise<unknown>;
  /** The keeper says something out loud, over his head. */
  onSay(text: string): void;
  /** Step back from the keeper, which puts the panel away. */
  onDone(): void;
}) {
  const d = useDealing("apothecary", reload, refresh, onSay);
  const { keeper, title } = KEEPER_PLACES.apothecary;

  const buy = (ware: KeeperWare) =>
    d.run(async () => {
      const res = await api.buyFromApothecary(ware.key);
      setView(res);
      void refresh();
      return { text: `${res.got} goes into your pack, for ${ware.price}g.`, tone: "good" };
    });
  const brewFlask = (kind: Throwable) =>
    d.run(async () => {
      const res = await api.brewFlask(kind);
      setView(res);
      void refresh();
      return { text: `${THROWABLES[kind].name}: one more in your pack, ${res.carried[kind] ?? 1} in all.${res.xp?.text ? ` ${res.xp.text}` : ""}`, tone: "good" };
    });

  const shelf: ShelfWare[] = view.wares.flatMap((w) => {
    if (w.goods.kind !== "flask") return [];
    const kind = w.goods.flask;
    const def = THROWABLES[kind];
    const icon = ITEM_ICON[kind];
    return [{
      key: w.key,
      name: `${def.name}${w.goods.qty > 1 ? ` × ${w.goods.qty}` : ""}`,
      color: icon.color,
      art: <Icon name={icon.name} color={icon.color} size={68} />,
      tag: <Price list={w.list} price={w.price} />,
      seal: sealOf(w.deal),
      facts: [`You carry ${view.carried[kind] ?? 0}`, w.left > 0 ? `${w.left} left today` : "None left today"],
      brief: def.blurb,
      stamp: w.left <= 0 ? "Sold out" : undefined,
      problem: w.problem,
      act: { label: `Buy · ${w.price}g`, title: w.problem ?? `Buy for ${w.price} gold`, disabled: d.busy || !!w.problem, run: () => buy(w) },
      more: <Haggling entry={w.key} deal={w.deal} list={w.list} chances={view.chances} d={d} disabled={w.left <= 0} />,
    }];
  });
  const brews: ShelfWare[] = THROWABLE_KINDS.map((kind) => {
    const def = THROWABLES[kind];
    const icon = ITEM_ICON[kind];
    const problem = flaskProblem(kind, view);
    return {
      key: `brew:${kind}`,
      name: def.name,
      color: icon.color,
      art: <Icon name={icon.name} color={icon.color} size={68} />,
      tag: <CostChips cost={FLASK_RECIPES[kind]} have={view.resources} />,
      facts: [`You carry ${view.carried[kind] ?? 0}`, "No charge but the makings"],
      brief: def.blurb,
      problem,
      act: { label: "Brew one", title: problem ?? `Brew one more ${def.name.toLowerCase()}`, disabled: d.busy || !!problem, run: () => brewFlask(kind) },
    };
  });

  return (
    <ShopShelf
      id="keeper.apothecary"
      title={title}
      className="keeper-apothecary"
      keeper={{ name: keeper.name, trade: keeper.trade, face: regularFace(keeper.look) }}
      says={keeper.line}
      said={d.said}
      onDone={onDone}
      purse={<RewardChips zeros gold={view.gold} resources={{ herbs: view.resources.herbs ?? 0, mushrooms: view.resources.mushrooms ?? 0, bone: view.resources.bone ?? 0, wood: view.resources.wood ?? 0, copper: view.resources.copper ?? 0, fur: view.resources.fur ?? 0, slime: view.resources.slime ?? 0 }} />}
      shelves={[
        { id: "shelf", title: "On the shelf", sub: `Ready-made, for gold · ${SHELF_DAILY} of each a day · dearer the better your gear`, wares: shelf },
        { id: "brew", title: "Brewed from what you bring", sub: "For your pack · no charge but the makings", wares: brews },
      ]}
    />
  );
}

// ---------- the smithy ----------

/** The smith's two counters. */
const SMITHY_TABS: ShelfTab[] = [
  { id: "upgrade", label: "Upgrade", title: "Have a piece of your gear raised one rarity" },
  { id: "craft", label: "Craft", title: "Have a new piece made" },
];

/** Which weapons the craft picker shows: the hero's own class (and ship's guns, which have none), or any. */
const ANY_CLASS = "any";

/** A smithy piece as the item card reads it. */
const asItemDef = (i: SmithyItem): ItemDef => ({ kind: i.kind, ref: i.ref, name: i.name, rarity: i.rarity, slot: i.slot, statBonus: i.statBonus, tier: i.tier, icon: i.icon, ...(i.traits ? { traits: i.traits } : {}), ...(i.rarityRaised ? { rarityRaised: true as const } : {}) });

export function SmithyKeeperPanel({ me, view, setView, reload, refresh, onSay, onDone }: {
  me: Me;
  view: SmithyView;
  setView(view: SmithyView): void;
  reload(): Promise<unknown>;
  refresh(): Promise<unknown>;
  onSay(text: string): void;
  onDone(): void;
}) {
  const c = me.character!;
  const { busy, said, run } = useKeeperRun(reload);
  const { keeper, title } = KEEPER_PLACES.smithy;
  const [tab, setTab] = useState("upgrade");
  // The craft picker: what is shown, and the tier asked for (the hero's own highest to begin with).
  const [slot, setSlot] = useState<Slot | "all">("all");
  const [classId, setClassId] = useState<string>(c.class_id);
  const [search, setSearch] = useState("");
  const [tierAsked, setTierAsked] = useState(view.heroTier);
  const tier = Math.max(1, Math.min(tierAsked, view.heroTier));

  const upgrade = (item: SmithyItem) =>
    run(async () => {
      const res = await api.smithUpgrade(item.id);
      setView(res);
      // Gold and the pack changed on the character sheet too.
      void refresh();
      onSay(`There. ${res.upgraded}.`);
      return { text: `The smith hands it back: ${res.upgraded}.`, tone: "good" };
    });
  const craft = (ref: string) =>
    run(async () => {
      const res = await api.smithCraft(ref, tier);
      setView(res);
      void refresh();
      onSay(`Made to order: ${res.made}.`);
      return { text: `The smith hands it over, still warm: ${res.made}. It is in your pack.`, tone: "good" };
    });

  // Worn first, then the pack, in the server's order.
  const gear = [...view.items].sort((a, b) => Number(b.equipped) - Number(a.equipped));
  const anvil: ShelfWare[] = gear.map((item) => {
    const color = RARITY_COLOR[item.rarity];
    const done = !item.cost;
    return {
      key: `up:${item.id}`,
      name: itemName(item),
      color,
      art: <Icon name={item.icon} color={color} size={68} />,
      tag: item.cost ? <CostChips counts cost={item.cost.resources} have={view.resources} gold={item.cost.gold} haveGold={view.gold} /> : item.rarityRaised ? "Raised once" : "Finest",
      corner: item.equipped ? <span className="ss-ribbon">Worn</span> : undefined,
      facts: [`Tier ${item.tier}`, item.next ? `${item.rarity} to ${item.next}` : item.rarity],
      brief: item.next ? `Raised to ${item.next}, once only: its stats are topped up to match, and its trait is rolled again.` : (item.problem ?? "The smith cannot raise this piece."),
      detail: <ItemDetail item={asItemDef(item)} equipped={item.equipped} classId={c.class_id} level={c.level} />,
      stamp: done ? (item.rarityRaised ? "Raised" : "Finest") : undefined,
      owned: done,
      problem: done ? null : item.problem,
      act: done ? undefined : { label: `Raise to ${item.next}`, title: item.problem ?? `Raise it to ${item.next}, once only. Its trait is rolled again.`, disabled: busy || !!item.problem, run: () => upgrade(item) },
      more: done ? undefined : <span className="muted small-note">Once only for each piece, and it goes no higher than epic.</span>,
    };
  });

  // What can be made, by the filters.
  const needle = search.trim().toLowerCase();
  const picks = craftable().filter((p) =>
    (slot === "all" || p.slot === slot)
    // A weapon of another class is hidden unless any class is asked for; a ship's gun has no class and is always shown.
    && (p.kind !== "weapon" || !p.classId || classId === ANY_CLASS || p.classId === classId)
    && (!needle || label(p.kind === "weapon" ? "weapon" : "gear", p.ref).toLowerCase().includes(needle) || p.name.toLowerCase().includes(needle)));
  const ctx = { built: view.built, gold: view.gold, resources: view.resources, maxTier: view.heroTier };
  const bench: ShelfWare[] = picks.map((p) => {
    const cost = craftCost(p.ref, tier);
    const problem = smithyCraftProblem(p.ref, tier, ctx);
    const color = RARITY_COLOR.common;
    const name = label(p.kind === "weapon" ? "weapon" : "gear", p.ref);
    return {
      key: `craft:${p.ref}`,
      name,
      color,
      art: <Icon name={p.icon} color={color} size={68} />,
      tag: cost ? <CostChips counts cost={cost.resources} have={view.resources} gold={cost.gold} haveGold={view.gold} /> : "Cannot be made",
      facts: [SLOT_LABEL[p.slot], label("resource", p.material), `Tier ${tier}`],
      brief: "Its rarity is rolled, from common to epic, and so are its stats and trait. It goes in your pack.",
      problem,
      act: { label: `Craft · tier ${tier}`, title: problem ?? `Have the smith make a tier ${tier} ${name.toLowerCase()}`, disabled: busy || !!problem, run: () => craft(p.ref) },
    };
  });
  const filters = (
    <>
      <label>Slot
        <select value={slot} onChange={(e) => setSlot(e.target.value as Slot | "all")}>
          <option value="all">All</option>
          {SLOTS.map((s) => <option key={s} value={s}>{s === "main_hand" ? "Weapons" : SLOT_LABEL[s]}</option>)}
        </select>
      </label>
      {(slot === "all" || slot === "main_hand") && (
        <label>Class
          <select value={classId} onChange={(e) => setClassId(e.target.value)}>
            {HERO_CLASSES.map((k) => <option key={k.id} value={k.id}>{k.id === c.class_id ? `${label("class", k.id)} (yours)` : label("class", k.id)}</option>)}
            <option value={ANY_CLASS}>Any class</option>
          </select>
        </label>
      )}
      <label>Tier
        <select value={tier} onChange={(e) => setTierAsked(Number(e.target.value))}>
          {Array.from({ length: Math.max(1, view.heroTier) }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
        </select>
      </label>
      <label>Find
        <input type="search" value={search} placeholder="Name" onChange={(e) => setSearch(e.target.value)} />
      </label>
    </>
  );

  return (
    <ShopShelf
      id="keeper.smithy"
      title={title}
      className="keeper-smithy"
      keeper={{ name: keeper.name, trade: keeper.trade, face: regularFace(keeper.look) }}
      says={keeper.line}
      said={said}
      onDone={onDone}
      purse={<RewardChips zeros gold={view.gold} resources={{ iron: view.resources.iron ?? 0, copper: view.resources.copper ?? 0, gem: view.resources.gem ?? 0, wood: view.resources.wood ?? 0, fur: view.resources.fur ?? 0, bone: view.resources.bone ?? 0, glass: view.resources.glass ?? 0, cloth: view.resources.cloth ?? 0, precious_metal: view.resources.precious_metal ?? 0 }} />}
      tabs={SMITHY_TABS}
      tab={tab}
      onTab={setTab}
      shelves={tab === "upgrade"
        ? [{ id: "anvil", title: "Raise your gear", sub: "One rarity step, once for each piece, never past epic · worn or in your pack · its trait is rolled again", wares: anvil, empty: "You have no weapons or armour with you." }]
        : [{ id: "bench", title: "Made to order", sub: `Any tier up to ${view.heroTier} · rarity, stats and trait are rolled · common to epic`, head: filters, wares: bench, empty: "The smith makes nothing like that." }]}
    />
  );
}

// ---------- the galley ----------

/** The cook has nothing to sell and makes nothing: his shelf says so, and lets you step away. */
export function GalleyKeeperPanel({ onDone }: { onDone(): void }) {
  const { keeper, title } = KEEPER_PLACES.galley;
  return (
    <ShopShelf
      id="keeper.galley"
      title={title}
      className="keeper-galley"
      keeper={{ name: keeper.name, trade: keeper.trade, face: regularFace(keeper.look) }}
      says={keeper.line}
      said={null}
      onDone={onDone}
      purse={null}
      shelves={[{ id: "galley", title: "The galley", wares: [], empty: "The cook has nothing to sell and nothing to cook for you." }]}
    />
  );
}
