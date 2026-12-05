// Hollis Crane's panel, opened from a word with him at his counter in Charter & Trade (KeeperView): trading materials at his board's
// prices (packages/world/src/dealer.ts), and his supply contracts. The server keeps what is traded and held
// (apps/game/src/server/dealer.ts).
//
// It stands on the same shelves as the other keepers' (ShopShelf.tsx): his face and his last word at the top with
// your gold, then a shelf of what he buys (each material at what he pays, sold to him from the counter), a shelf of
// what he sells (bought from him), and his slate of contracts. A material he is after wears a "Wanted" ribbon, and
// one he has too much of a "Cheap" one.

import { useCallback, useEffect, useState } from "react";
import { DEALER_BUY_DAILY, DEALER_KINDS, DEALER_SELL_DAILY, CONTRACTS_PER_DAY, DEALER, dueIn, type DealerKind } from "@gantt-quest/world";
import { api, type DealerView } from "../api";
import { RewardChips } from "../hutDrops";
import { label } from "../labels";
import { regularFace } from "../RegularPanel";
import { ShopShelf, type Said, type Shelf, type ShelfWare } from "../ShopShelf";
import { GOLD_ICON, ThingIcon, resourceIcon } from "../thingIcons";
import "./board.css";

export type DealerTab = "trade" | "contracts";

export function DealerPanel({ tab, refresh, onClose }: { tab: DealerTab; refresh(): Promise<unknown>; onClose(): void }) {
  const [view, setView] = useState<DealerView | null>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.dealer().then(setView, (e: Error) => setSaid({ text: e.message, tone: "bad" })), []);
  useEffect(() => {
    void load();
  }, [load]);
  // A contract that ran out of time is settled when next looked at: say so.
  useEffect(() => {
    if (view?.settled?.outcome === "lapsed") setSaid({ text: `Your contract ran out of time. He paid ${view.settled.paid} gold for what you had brought.`, tone: "plain" });
  }, [view?.settled]);

  /** Do something with him: the answer is said, and his board and your gold read again. Resolves true when it went through. */
  const act = async (run: () => Promise<{ view: DealerView; text: string }>): Promise<boolean> => {
    setBusy(true);
    try {
      const { view: next, text } = await run();
      setView(next);
      setSaid({ text, tone: "good" });
      await refresh();
      return true;
    } catch (e) {
      setSaid({ text: (e as Error).message, tone: "bad" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const trade = (side: "sell" | "buy", kind: DealerKind, qty: number) =>
    act(async () => {
      const r = await api.dealerTrade(side, kind, qty);
      const what = `${qty} ${label("resource", kind).toLowerCase()}`;
      return { view: r.view, text: side === "sell" ? `Sold ${what} for ${r.gold} gold.` : `Bought ${what} for ${r.gold} gold.` };
    });
  const contract = (action: "take" | "deliver" | "drop", offer?: string) =>
    act(async () => {
      const r = await api.dealerContract(action, offer);
      const d = r.done;
      const text = action === "take" ? "Contract taken. Bring it in as you gather; he keeps count."
        : action === "drop" ? (d.paid ? `Dropped. He paid ${d.paid} gold for what you had brought.` : "Dropped.")
        : d.paid !== undefined ? `Filled! ${d.paid} gold${d.xp?.granted ? ` and ${d.xp.granted} XP` : ""}${d.early ? ", with something extra for being quick about it" : ""}.`
        : "Handed in. He has marked it off.";
      return { view: r.view, text };
    });

  const now = Date.now();
  /** A material on one of his shelves: what he pays for it, or what he asks. */
  const ware = (side: "sell" | "buy", k: DealerKind): ShelfWare => {
    const v = view!;
    const icon = resourceIcon(k);
    const have = v.have[k] ?? 0;
    const t = v.traded[k];
    const wanted = v.board.wanted.includes(k);
    const cheap = v.board.glut === k;
    const name = label("resource", k);
    const gold = (n: number) => <><ThingIcon icon={GOLD_ICON} size={16} />{n}g</>;
    const corner = wanted ? <span className="ss-ribbon">Wanted</span> : cheap ? <span className="ss-ribbon">Cheap</span> : undefined;
    if (side === "sell") {
      const left = DEALER_BUY_DAILY - t.bought;
      const can = Math.min(have, left);
      const price = v.board.buys[k];
      return {
        key: `sell:${k}`,
        name,
        color: icon.color,
        art: <ThingIcon icon={icon} size={64} />,
        tag: <>Pays {gold(price)}</>,
        corner,
        facts: [`You carry ${have}`, `He takes ${left} more today`],
        brief: wanted ? "He is after this: he pays more for it today." : cheap ? "He has too much of this: he pays little for it today." : `What he pays for ${name.toLowerCase()} today.`,
        problem: left < 1 ? "He has bought all of this he will today." : have < 1 ? `You carry no ${name.toLowerCase()}.` : null,
        act: { label: `Sell 1 · ${price}g`, disabled: busy || can < 1, run: () => trade("sell", k, 1) },
        more: can > 1 ? <button className="small" disabled={busy} onClick={() => void trade("sell", k, can)}>Sell {can} · {price * can}g</button> : undefined,
      };
    }
    const left = DEALER_SELL_DAILY - t.sold;
    const price = v.board.sells[k];
    const can = Math.min(left, Math.floor(v.gold / price));
    return {
      key: `buy:${k}`,
      name,
      color: icon.color,
      art: <ThingIcon icon={icon} size={64} />,
      tag: gold(price),
      corner,
      facts: [`You carry ${have}`, `${left} left today`],
      brief: cheap ? "He has too much of this: he sells it cheap today." : wanted ? "He is short of this himself: it costs more today." : `What he asks for ${name.toLowerCase()} today.`,
      stamp: left < 1 ? "Sold out" : undefined,
      problem: can < 1 && left > 0 ? "You have not the gold." : null,
      act: { label: `Buy 1 · ${price}g`, disabled: busy || can < 1, run: () => trade("buy", k, 1) },
      more: can >= 5 ? <button className="small" disabled={busy} onClick={() => void trade("buy", k, 5)}>Buy 5 · {price * 5}g</button> : undefined,
    };
  };

  const slate = view && (
    <div className="dealer-body">
      {view.contract ? (
        <section className="dealer-held">
          <h3>Your contract</h3>
          <p>For {view.contract.offer.for}. Due {dueIn(view.contract.dueAt - now)}; pays <span className="gold-text">{view.contract.offer.gold}g</span> and XP, more XP if filled within a day.</p>
          <ul className="dealer-progress">
            {(Object.keys(view.contract.offer.wants) as DealerKind[]).map((k) => {
              const want = view.contract!.offer.wants[k]!;
              const got = view.contract!.delivered[k] ?? 0;
              return (
                <li key={k}>
                  <ThingIcon icon={resourceIcon(k)} size={20} /> {label("resource", k)}
                  <span className="dealer-bar"><span style={{ width: `${Math.round((got / want) * 100)}%` }} /></span>
                  {got} / {want} <span className="muted">(you carry {view.have[k] ?? 0})</span>
                </li>
              );
            })}
          </ul>
          <p className="row">
            <button className="primary" disabled={busy || !(Object.keys(view.contract.owed) as DealerKind[]).some((k) => (view.have[k] ?? 0) > 0)} onClick={() => void contract("deliver")}>Hand in what I carry</button>
            <span className="grow" />
            <button disabled={busy} onClick={() => confirm("Give up this contract? He pays for what you have brought, at his buying price.") && void contract("drop")}>Give it up</button>
          </p>
        </section>
      ) : (
        <p className="muted">Take one at a time, {CONTRACTS_PER_DAY} a day. Bring the goods in as you gather them; he pays for what you have brought if one runs out of time.</p>
      )}
      <ul className="dealer-offers">
        {view.offers.map((o) => (
          <li key={o.id} className={o.taken ? "taken" : ""}>
            <div className="grow">
              <div>For {o.for}, within {o.days} days:</div>
              <RewardChips resources={o.wants} />
            </div>
            <div className="dealer-pay">
              <span className="gold-text">{o.gold}g</span> + XP
              <button className="small primary" disabled={busy || o.taken || !!view.contract || view.takenToday >= CONTRACTS_PER_DAY} onClick={() => void contract("take", o.id)}>
                {o.taken ? "Taken" : "Take it"}
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );

  const shelves: Shelf[] = view
    ? [
        { id: "buys", title: "Sell materials", sub: `Up to ${DEALER_BUY_DAILY} of each a day · prices change ${dueIn(view.board.endsAt - now)}`, wares: DEALER_KINDS.map((k) => ware("sell", k)) },
        { id: "sells", title: "He sells", sub: `Up to ${DEALER_SELL_DAILY} of each a day`, wares: DEALER_KINDS.map((k) => ware("buy", k)) },
        { id: "contracts", title: `Contracts${view.contract ? " · 1 held" : ""}`, sub: "On his slate today", wares: [], body: slate },
      ]
    : [];
  // Asked for his contracts: his slate first.
  if (tab === "contracts") shelves.unshift(...shelves.splice(2, 1));

  return (
    <ShopShelf
      id="keeper.dealer"
      title={DEALER.name}
      className="dealer-panel"
      keeper={{ name: DEALER.name, trade: DEALER.trade, face: regularFace(DEALER.look) }}
      says={DEALER.line}
      said={said}
      onDone={onClose}
      purse={<RewardChips zeros gold={view?.gold ?? 0} resources={{}} />}
      loading={view ? null : "He finds the right page of his ledger…"}
      shelves={shelves}
      notes={<p>What he buys he pays for on the spot. A contract pays more than selling the same goods, and XP besides.</p>}
    />
  );
}
