// More on a tooltip while Alt is held: a quiet "Hold Alt for more" line under what the tooltip always says, and in its
// place, while the key is down, whatever the tooltip keeps for a closer look (where an ability's numbers come from,
// what a piece of gear does for the hero). Anything with a tooltip can use it, by handing it what to show.
//
// Also here, the two lists such a closer look is made of: a number's parts (a BreakdownLine each), and what changes
// for the hero between two sets of gear (a FigureChange each). Both come worked out by the rules (@heylets/world).

import { Fragment, type ReactNode } from "react";
import type { BreakdownLine, FigureChange, SummonedBreakdown } from "@heylets/world";
import { altName, useHeldKey } from "../heldKey";
import { ChangeMark } from "./ChangeMark";
import "./altMore.css";

/**
 * What a tooltip shows while Alt is held (`more`, made only then), and the hint to hold it until it is. Nothing on a
 * touch screen, which has no Alt to hold (altMore.css). `what`: a few words for the hint ("where the numbers come from").
 */
export function AltMore({ more, what = "more" }: { more: () => ReactNode; what?: string }) {
  const held = useHeldKey("Alt");
  if (!held) return <span className="alt-hint">Hold <kbd>{altName}</kbd> for {what}</span>;
  return <div className="alt-more">{more()}</div>;
}

/** A number as a part reads: whole numbers bare, others to two places at most. */
const num = (n: number): string => String(Math.round(n * 100) / 100);
const signed = (n: number): string => `${n < 0 ? "−" : "+"}${num(Math.abs(n))}`;

/** Each number of an ability and what it is made of: its name and value, then a line for each part, the first unsigned. */
export function BreakdownList({ lines }: { lines: BreakdownLine[] }) {
  if (lines.length === 0) return <p className="alt-none">Nothing about it grows or changes.</p>;
  return (
    <div className="alt-lines">
      {lines.map((line) => (
        <div key={line.label} className="alt-line">
          <div className="alt-line-head"><span>{line.label}</span><b>{line.value}</b></div>
          {line.parts.map((p, i) => (
            <div key={`${p.name}${i}`} className="alt-part">
              <span>{p.name}</span>
              <span className={i === 0 || line.plain ? "" : p.n < 0 ? "bad" : "good"}>{i === 0 || line.plain ? num(p.n) : signed(p.n)}</span>
            </div>
          ))}
          {line.note && <div className="alt-note">{line.note}</div>}
        </div>
      ))}
    </div>
  );
}

/** One side of a change, as it reads: a range as it is, a multiplier after its ×, a bonus signed. */
const side = (c: FigureChange, n: number, range?: string): string =>
  range ?? (c.unit === "×" ? `×${num(n)}` : c.unit === "%" ? `${signed(n)}%` : `${num(n)}${c.unit}`);

/** What changes for the hero between two sets of gear: a row each, from → to, marked by how much better or worse it is for them (ChangeMark). */
export function FigureChangeList({ title, changes }: { title: string; changes: FigureChange[] }) {
  return (
    <div className="alt-lines">
      <div className="alt-line-head"><span>{title}</span></div>
      {changes.length === 0 && <p className="alt-none">Changes none of your figures.</p>}
      {changes.map((c, i) => {
        // A creature they call: under a heading of the ability that calls it, the first time it comes.
        const head = c.group && c.group !== changes[i - 1]?.group ? <div className="alt-summon-sub">{c.group}</div> : null;
        return (
          <Fragment key={`${c.group ?? ""}:${c.label}`}>
          {head}
          <div className="alt-part alt-change">
            <span>{c.label}</span>
            <span className="alt-from">{side(c, c.from, c.range?.from)} →</span>
            <ChangeMark from={c.from} to={c.to} unit={c.unit} higherIsBetter={c.higherIsBetter}>{side(c, c.to, c.range?.to)}</ChangeMark>
          </div>
          </Fragment>
        );
      })}
      {changes.some((c) => c.ofBase) && <div className="alt-note">Damage percentages are of each ability's base damage, before your stats grow it</div>}
    </div>
  );
}

/** The creatures a summoning ability calls: each one's numbers (its HP, Defence, moves, stats), then each of its attacks'. */
export function SummonList({ summons }: { summons: SummonedBreakdown[] }) {
  return (
    <>
      {summons.map((c) => (
        <div key={c.kind} className="alt-summon">
          <div className="alt-summon-head">{c.count > 1 ? `${c.count} × ${c.name}` : c.name}</div>
          <BreakdownList lines={c.lines} />
          {c.abilities.map((a) => (
            <div key={a.id} className="alt-summon-ability">
              <div className="alt-summon-sub">Its {a.name}</div>
              <BreakdownList lines={a.lines} />
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
