// The table of a trade, open beside the bag: the other player's side to look at, your own to lay things on, and accepting it.

import { type CSSProperties } from "react";
import { TRADE_ROWS } from "@heylets/world";
import { Icon } from "../items";
import { label } from "../labels";
import { BrassCorners } from "../ui/BrassCorners";
import { type OpenTrade } from "./open";
import { type Splittable } from "./things";
import { PAIR_THEIR_ROWS } from "./sizes";
import { PackGrid } from "./PackGrid";
import { type BagContents } from "./useContents";
import { type InHand } from "./useInHand";

export function TradeWindow({ trade, gold, bag, hand, u, pair, touch, note: tradeNote, onSplit, onClose }: {
  trade: OpenTrade;
  /** The gold you have to offer. */
  gold: number;
  bag: BagContents;
  hand: InHand;
  /** A square, in CSS pixels. */
  u: number;
  /** A finger is what points here: the words say tap and hold. */
  touch: boolean;
  /** Laid out as a pair with the bag: there is less room for words. */
  pair: boolean;
  /** What stands in the way of the trade, or what was just refused. */
  note: string | null;
  /** Ask how much of a stack to take back out. */
  onSplit(s: Splittable, at: { x: number; y: number }): void;
  onClose(): void;
}) {
  const { chestStacks, chestLayout, theirStacks, theirShapes, theirLayout, moveOut } = bag;
  const { held, setHover, targetIn, gridHandlers, putBack } = hand;
  return (
    <div className={`bag trade-window panel window timber ${held ? "holding" : ""}`} role="dialog" aria-label={`Trade with ${trade.with}`} style={{ "--u": `${u}px` } as CSSProperties} onContextMenu={putBack}>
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
              u={u}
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
              u={u}
              rows={chestLayout.rows}
              baseRows={TRADE_ROWS}
              stacks={chestStacks}
              spots={chestLayout.spots}
              held={held}
              target={targetIn("chest")}
              {...gridHandlers("chest")}
              // Shift-click: back into the pack.
              onQuick={(s) => moveOut(s)}
              onSplit={onSplit}
            />
          </div>
          <label className="trade-gold" title="Gold you add to the trade">
            <Icon name="cash" color="#ffd23f" size={20} />
            <input
              type="number"
              min={0}
              max={gold}
              step={1}
              inputMode="numeric"
              placeholder="0"
              aria-label="Gold you offer"
              value={trade.mine.gold || ""}
              enterKeyHint="done"
              // A phone's keyboard is put away by its Done key.
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onChange={(e) => trade.setMine({ ...trade.mine, gold: Math.max(0, Math.min(gold, Math.floor(Number(e.target.value)) || 0)) })}
            />
            <span className="muted">{pair ? `of ${gold}` : `of your ${gold} gold`}</span>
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
  );
}
