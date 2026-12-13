// The chartmaker's bench (the chartmaker's, in the code: players see charters
// as charters): where a hero has the stones in their party's packs worked into
// the ones they want (packages/world/src/chartcraft.ts has the rules;
// server/charters.ts does the work and rolls what comes of it). It is in
// Charter & Trade, the shop on the Harbor's docks, and this is the
// charter part of what its keeper does for you (works/ChartmakerPanel.tsx
// shows it, under her and what you hold): stones are made ready here before a
// crew goes up to the atlas with them. A plain one, which carries nothing and
// only opens a place, is drawn up here from fur and wood.
//
// The four works are shown as Bind, Annotate, Seal and Redraw:
//
//   Fuse     three stones that carry the same number of things, into one
//            that carries one more.
//   Attune   one chosen thing added to a stone, for gold and its material.
//   Temper   one thing a stone carries raised a rank: dear, and takes gems.
//   Reroll   what a stone carries changed for as many other things, for gold.
//
// A peril (teal for the ground, red for the enemy) makes a place harder and
// its bounty bigger; a boon (gold) is more of one thing in the bounty.
//
// The stones in the party's packs are along the top; click one to lay it on the
// bench (three for fusing, one for the rest). What a stone carries is told
// by pointing at it, as everywhere.

import { useEffect, useState } from "react";
import { FUSE_COUNT, PLAIN_CHARTER_COST, CHARTER_MODS, ZONE_MOD_IDS, attuneCost, attuneProblem, fuseProblem, modEffect, modName, modOf, modSide, modToken, rerollCost, rerollProblem, charterKey, charterName, temperCost, temperProblem, type Charter, type ResourceKind, type ZoneModId } from "@heylets/world";
import { api, type Me } from "../api";
import { Icon } from "../items";
import { label } from "../labels";
import { CHARTER_ICON } from "../zone/actionIcons";
import "./bench.css";

type Work = "fuse" | "attune" | "temper" | "reroll";
const WORKS: { id: Work; name: string; blurb: string }[] = [
  { id: "fuse", name: "Bind", blurb: `Lay ${FUSE_COUNT} charters of the same length on the bench. They are bound into one that says one thing more, drawn from what they said.` },
  { id: "attune", name: "Annotate", blurb: "Lay one charter on the bench and choose one more thing to write into it. It costs gold and the makings of that thing: more the more the charter says already, and the rarer the thing." },
  { id: "temper", name: "Seal", blurb: "Lay one charter on the bench and set a seal on one thing it says, which raises it by a rank: a peril more perilous and better paid, a boon richer. It is dear, and takes gems." },
  { id: "reroll", name: "Redraw", blurb: "Lay one charter on the bench. For gold it is redrawn to say as many other things: never just what it said." },
];
const carries = (stone: Charter) => (stone.length === 0 ? "Says nothing: it only opens a place." : stone.map((id) => `${modName(id)}: ${modEffect(id).blurb}`).join("\n"));

function CharterTile({ stone, qty, dim, onClick, label: says }: { stone: Charter; qty?: number; dim?: boolean; onClick?(): void; label: string }) {
  const icon = CHARTER_ICON(stone.length);
  return (
    <button type="button" className={`bench-stone ${dim ? "dim" : ""}`} onClick={onClick} disabled={!onClick} aria-label={says} title={`${charterName(stone)}\n${carries(stone)}`}>
      <Icon name={icon.name} color={icon.color} size={34} />
      {qty !== undefined && <span className="bench-qty">{qty}</span>}
      {stone.length > 0 && <span className="bench-pips">{stone.map((id) => <i key={id} className={modEffect(id).kind} />)}</span>}
    </button>
  );
}

/**
 * The bench itself, to stand inside the chartmaker's panel. `onMade` is told what each piece of work made (a plain
 * stone cut is `[]`), so the keeper can have a word to say about it.
 */
export function CharterBench({ me, refresh, onMade }: { me: Me; refresh(): Promise<unknown>; onMade?(stone: Charter, how: Work | "cut"): void }) {
  const [work, setWork] = useState<Work>("fuse");
  /** The stones laid on the bench, out of the pack: not used up until the work is done. */
  const [laid, setLaid] = useState<Charter[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Charter | null>(null);
  // The charters and materials of the whole party: the bench works with any of them (server/purse.ts).
  const held = me.purse?.charters ?? me.charters ?? [];
  const room = work === "fuse" ? FUSE_COUNT : 1;
  useEffect(() => setLaid([]), [work]);

  /** How many of a kind of stone are in the pack and not on the bench. */
  const left = (stone: Charter) => (held.find((h) => charterKey(h.stone) === charterKey(stone))?.qty ?? 0) - laid.filter((s) => charterKey(s) === charterKey(stone)).length;
  // Whatever is on the bench is still in the pack: something else may have used it meanwhile.
  const bench = laid.filter((s, i) => (held.find((h) => charterKey(h.stone) === charterKey(s))?.qty ?? 0) > laid.slice(0, i).filter((o) => charterKey(o) === charterKey(s)).length);
  const lay = (stone: Charter) => {
    setMade(null);
    setError(null);
    setLaid((was) => (was.length >= room ? [...was.slice(1), stone] : [...was, stone]));
  };
  const one = bench[0] ?? null;
  const gold = me.character?.gold ?? 0;
  const has = (kind: string, n: number) => ((me.purse?.materials ?? me.materials)?.[kind as ResourceKind] ?? 0) >= n;

  const run = async (how: Work, go: () => Promise<{ made: Charter }>) => {
    setBusy(true);
    setError(null);
    try {
      const done = await go();
      setMade(done.made);
      setLaid([]);
      await refresh();
      onMade?.(done.made, how);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const cutCost = Object.entries(PLAIN_CHARTER_COST) as [string, number][];
  const canCut = cutCost.every(([kind, n]) => has(kind, n));
  const cut = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.cutCharter();
      setMade(null);
      await refresh();
      onMade?.([], "cut");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const fuseWhy = work === "fuse" ? (bench.length < FUSE_COUNT ? `Lay ${FUSE_COUNT - bench.length} more on the bench.` : fuseProblem(bench)) : null;

  return (
    <div className="stone-bench">
      <p className="bench-do">
        <button className="small primary" disabled={busy || !canCut} onClick={() => void cut()} title={canCut ? "Into your pack" : "Your party's packs have not the materials between them"}>
          Draw up a blank charter <span className="bench-cost">· {cutCost.map(([kind, n]) => `${n} ${label("resource", kind).toLowerCase()}`).join(", ")}</span>
        </button>
        <span className="muted small-note">It says nothing: it only opens a place.</span>
      </p>

      <div className="bench-tabs" role="tablist" aria-label="Work at the bench">
        {WORKS.map((w) => (
          <button key={w.id} role="tab" aria-selected={w.id === work} className={w.id === work ? "on" : ""} onClick={() => (setWork(w.id), setMade(null), setError(null))}>{w.name}</button>
        ))}
      </div>
      <p className="muted small-note">{WORKS.find((w) => w.id === work)!.blurb}</p>

      <h5>In your party's packs</h5>
      {held.length === 0 ? (
        <p className="muted">Your party carries no charters.</p>
      ) : (
        <div className="bench-row">
          {held.map(({ stone, qty }) => (
            <CharterTile key={charterKey(stone)} stone={stone} qty={left(stone)} dim={left(stone) <= 0} onClick={left(stone) > 0 ? () => lay(stone) : undefined} label={`${charterName(stone)}, ${qty} in your party's packs: lay it on the bench`} />
          ))}
        </div>
      )}

      <h5>On the bench</h5>
      <div className="bench-row bench-slots">
        {Array.from({ length: room }, (_, i) =>
          bench[i] ? (
            <CharterTile key={i} stone={bench[i]} onClick={() => setLaid((was) => was.filter((_, at) => at !== i))} label={`${charterName(bench[i])}: take it off the bench`} />
          ) : (
            <span key={i} className="bench-stone empty" aria-hidden />
          ),
        )}
        {made && (
          <span className="bench-made">
            <span className="bench-arrow" aria-hidden>→</span>
            <CharterTile stone={made} label={charterName(made)} />
            <span><strong>{charterName(made)}</strong><br /><span className="muted small-note">{made.map((id) => modName(id)).join(", ")}</span></span>
          </span>
        )}
      </div>

      {error && <p className="bad" role="alert">{error}</p>}

      {work === "fuse" && (
        <p className="bench-do">
          <button className="primary" disabled={busy || !!fuseWhy} onClick={() => void run("fuse", () => api.benchFuse(bench.map(charterKey)))}>Bind them</button>
          {fuseWhy && <span className="muted">{fuseWhy}</span>}
        </p>
      )}

      {work === "attune" && (
        one ? (
          one.length >= CHARTER_MODS ? (
            <p className="muted">It says all a charter can.</p>
          ) : (
            <ul className="bench-mods">
              {ZONE_MOD_IDS.filter((id) => !attuneProblem(one, id)).map((id: ZoneModId) => {
                const cost = attuneCost(one, id);
                const needs = Object.entries(cost.resources) as [string, number][];
                const can = gold >= cost.gold && needs.every(([kind, n]) => has(kind, n));
                return (
                  <li key={id} className={modEffect(id).kind}>
                    <span>
                      <strong>{modName(id)}</strong> <span className="muted">· {modSide(id)}</span>
                      <br />
                      <span className="small-note">{modEffect(id).blurb}</span>
                    </span>
                    <button className="small" disabled={busy || !can} title={can ? "It is spent from your party's packs" : "Your party's packs have not the gold and materials for it between them"} onClick={() => void run("attune", () => api.benchAttune(charterKey(one), id))}>
                      {cost.gold} gold, {needs.map(([kind, n]) => `${n} ${label("resource", kind).toLowerCase()}`).join(", ")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : (
          <p className="muted">Lay a charter on the bench.</p>
        )
      )}

      {work === "temper" && (
        one ? (
          one.some((id) => !temperProblem(one, id)) ? (
            <ul className="bench-mods">
              {one.filter((id) => !temperProblem(one, id)).map((id) => {
                const cost = temperCost(id);
                const needs = Object.entries(cost.resources) as [string, number][];
                const can = gold >= cost.gold && needs.every(([kind, n]) => has(kind, n));
                const next = modToken(modOf(id)!.id, modOf(id)!.rank + 1);
                return (
                  <li key={id} className={modEffect(id).kind}>
                    <span>
                      <strong>{modName(id)} → {modName(next)}</strong> <span className="muted">· {modSide(id)}</span>
                      <br />
                      <span className="small-note">{modEffect(next).blurb}</span>
                    </span>
                    <button className="small" disabled={busy || !can} title={can ? "It is spent from your party's packs" : "Your party's packs have not the gold and materials for it between them"} onClick={() => void run("temper", () => api.benchTemper(charterKey(one), id))}>
                      {cost.gold} gold, {needs.map(([kind, n]) => `${n} ${label("resource", kind).toLowerCase()}`).join(", ")}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="muted">{one.length === 0 ? "A blank charter says nothing to seal." : "Nothing it says can be raised any further."}</p>
          )
        ) : (
          <p className="muted">Lay a charter on the bench.</p>
        )
      )}

      {work === "reroll" && (
        <p className="bench-do">
          <button className="primary" disabled={busy || !one || !!rerollProblem(one) || gold < rerollCost(one)} onClick={() => one && void run("reroll", () => api.benchReroll(charterKey(one)))}>
            Redraw it{one && !rerollProblem(one) ? ` · ${rerollCost(one)} gold` : ""}
          </button>
          <span className="muted">{!one ? "Lay a charter on the bench." : rerollProblem(one) ?? (gold < rerollCost(one) ? "You have not the gold." : "")}</span>
        </p>
      )}
    </div>
  );
}
