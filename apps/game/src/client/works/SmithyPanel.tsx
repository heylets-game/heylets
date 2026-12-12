// The smith's room: her own bench, not a shelf of wares (the market's ShopShelf). Two modes, by the tabs at the top.
//
// - Upgrade: a list of the hero's gear, and the anvil for the piece picked: what it is now, what it becomes, what
//   changes, what it costs, and the one button. Once done, the piece as it came back.
// - Craft: a catalogue of what she can make, and the workbench for the piece picked: what every piece of it does, the
//   tier to ask for, the odds of each rarity, the traits it could carry, the price, and the one button.
//
// What can be done is worked out here only to say so and grey out the buttons (the rules are world/smithy.ts's:
// upgradePreview, craftOdds, craftTraits, smithyCraftProblem); the server checks every job again.

import { useState, type ReactNode } from "react";
import type { StatKey } from "@heylets/core";
import {
  CRAFT_RARITIES,
  HERO_CLASSES,
  KEEPER_PLACES,
  RARITIES,
  groupRarities,
  RARITY_COLOR,
  SLOTS,
  SLOT_ICON,
  SLOT_LABEL,
  STAT_KEYS,
  STAT_LABEL,
  WEAPONS,
  craftCost,
  craftRatings,
  craftOdds,
  craftTraits,
  craftTypeBonus,
  craftable,
  extraText,
  smithyCraftProblem,
  statSpreadOfRef,
  traitLines,
  traitReading,
  upgradePreview,
  type Craftable,
  type GearTrait,
  type ItemDef,
  type Rarity,
  type Slot,
} from "@heylets/world";
import { api, type Me, type SmithyItem, type SmithyView } from "../api";
import { DragPanel } from "../DragPanel";
import { CostChips, RewardChips } from "../hutDrops";
import { Icon, ItemDetail, PassiveLine, abilityStatText, toOwned, type OwnedItem } from "../items";
import { blurb, itemName, label } from "../labels";
import { regularFace } from "../RegularPanel";
import type { Said } from "../ShopShelf";
import "./smithy.css";

/** The word for a rarity, capitalised. */
const rarityWord = (r: Rarity): string => r.charAt(0).toUpperCase() + r.slice(1);

/** Which weapons the craft picker shows: the hero's own class (and ship's guns, which have none), or any. */
const ANY_CLASS = "any";

/** A smithy piece as the item card reads it. */
const asItemDef = (i: SmithyItem): ItemDef => ({ kind: i.kind, ref: i.ref, name: i.name, rarity: i.rarity, slot: i.slot, statBonus: i.statBonus, tier: i.tier, icon: i.icon, ...(i.traits ? { traits: i.traits } : {}), ...(i.rarityRaised ? { rarityRaised: true as const } : {}) });

// ---------- pieces that other benches could use ----------

/** A rarity as a coloured tag. */
export function RarityTag({ rarity }: { rarity: Rarity }) {
  const color = RARITY_COLOR[rarity];
  return <span className="rarity-tag" style={{ color, borderColor: color }}>{rarity}</span>;
}

/** A run of rarities as one label: "Rare" alone, "Common–Rare", or "Rare+" when it runs to the last rarity listed (`toEnd`). Each name in its rarity colour. */
export function RarityRange({ from, to, toEnd }: { from: Rarity; to: Rarity; toEnd?: boolean }) {
  const name = (r: Rarity) => <b style={{ color: RARITY_COLOR[r] }}>{rarityWord(r)}</b>;
  if (from === to) return name(from);
  if (toEnd) return <><b style={{ color: RARITY_COLOR[from] }}>{rarityWord(from)}+</b></>;
  return <>{name(from)}–{name(to)}</>;
}

/** What a piece is now and what it becomes, side by side with an arrow, in the rarity colours. */
export function RarityShift({ from, to }: { from: Rarity; to: Rarity }) {
  return (
    <div className="rarity-shift" aria-label={`${from} to ${to}`}>
      <RarityTag rarity={from} />
      <span className="rarity-arrow" aria-hidden>→</span>
      <RarityTag rarity={to} />
    </div>
  );
}

/** The chance of each rarity as one bar, with a line under it naming each. `odds` are 0..1; a rarity with none is left out. */
export function RarityOdds({ odds }: { odds: Partial<Record<Rarity, number>> }) {
  const shown = RARITIES.filter((r) => (odds[r] ?? 0) > 0);
  const pct = (r: Rarity) => Math.round((odds[r] ?? 0) * 1000) / 10;
  return (
    <div className="rarity-odds">
      <div className="rarity-odds-bar" role="img" aria-label={shown.map((r) => `${r} ${pct(r)}%`).join(", ")}>
        {shown.map((r) => <span key={r} style={{ flexGrow: odds[r], background: RARITY_COLOR[r] }} title={`${rarityWord(r)}: ${pct(r)}%`} />)}
      </div>
      <ul className="rarity-odds-key">
        {shown.map((r) => <li key={r}><i style={{ background: RARITY_COLOR[r] }} />{rarityWord(r)} <strong>{pct(r)}%</strong></li>)}
      </ul>
    </div>
  );
}

/**
 * A bar per stat: its label, a bar for its share of the points, the share as a percentage and, when `points` is given
 * (the points the piece carries in all), roughly how many of them that comes to. Any list of stat shares will do.
 * A bar's fill is its share of all the points (a full track is `max`, 1 by default); pass a smaller `max` to zoom in.
 * Any stat that can roll at all keeps a sliver showing.
 */
export function StatBars({ spread, points, max = 1 }: { spread: { stat: StatKey; share: number }[]; points?: number; max?: number }) {
  const fill = (share: number) => (share > 0 ? Math.max(Math.min(share / max, 1) * 100, 3) : 0);
  return (
    <ul className="stat-bars">
      {spread.map(({ stat, share }) => (
        <li key={stat}>
          <span className="stat-bar-name">{STAT_LABEL[stat]}</span>
          <span className="stat-bar-track" role="img" aria-label={`${STAT_LABEL[stat]} ${Math.round(share * 100)}%`}><i style={{ width: `${fill(share)}%` }} /></span>
          <strong className="stat-bar-pct">{Math.round(share * 100)}%</strong>
          {points !== undefined && <small className="stat-bar-pts muted">≈ {Math.round(share * points * 10) / 10}</small>}
        </li>
      ))}
    </ul>
  );
}

/** A trait as a small chip, its effect for a piece of this rarity and tier on hover. */
function TraitChip({ trait, rarity, tier, note }: { trait: GearTrait; rarity: Rarity; tier: number; note?: string }) {
  const t = traitReading(trait, rarity, tier);
  return <span className="trait-chip" title={t.blurb}>✦ {t.name}{note && <small> {note}</small>}</span>;
}

/** A titled block on a bench. */
function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="smithy-block">
      <h4>{title}</h4>
      {children}
    </section>
  );
}

// ---------- the panel ----------

/** What was just made or raised, for the reveal: the piece as it came back, and what it was (when it was raised). */
interface Reveal {
  before?: ItemDef;
  after: OwnedItem;
  /** What the smith says over it. */
  line: string;
}

export function SmithyKeeperPanel({ me, view, setView, reload, refresh, onSay, onDone }: {
  me: Me;
  view: SmithyView;
  setView(view: SmithyView): void;
  reload(): Promise<unknown>;
  refresh(): Promise<unknown>;
  onSay(text: string): void;
  onDone(): void;
}) {
  const { keeper, title } = KEEPER_PLACES.smithy;
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said | null>(null);
  const [mode, setMode] = useState<"upgrade" | "craft">("upgrade");
  const [reveal, setReveal] = useState<Reveal | null>(null);

  /** Run one job; on failure say why, and read the shop again in case it has changed. */
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setSaid(null);
    try {
      await work();
    } catch (e) {
      setSaid({ text: (e as Error).message, tone: "bad" });
      void reload();
    } finally {
      setBusy(false);
    }
  };
  const switchTo = (m: "upgrade" | "craft") => {
    setMode(m);
    setReveal(null);
  };

  const common = { me, view, busy, reveal, setReveal };
  const upgrade = (item: SmithyItem) =>
    run(async () => {
      const res = await api.smithUpgrade(item.id);
      setView(res);
      void refresh(); // Gold and the pack changed on the character sheet too.
      const line = `There. ${res.upgraded}.`;
      onSay(line);
      setSaid({ text: `The smith hands it back: ${res.upgraded}.`, tone: "good" });
      setReveal({ before: asItemDef(item), after: toOwned(res.item), line });
    });
  const craft = (ref: string, tier: number) =>
    run(async () => {
      const res = await api.smithCraft(ref, tier);
      setView(res);
      void refresh();
      const line = `Made to order: ${res.made}.`;
      onSay(line);
      setSaid({ text: `The smith hands it over, still warm: ${res.made}. It is in your pack.`, tone: "good" });
      setReveal({ after: toOwned(res.item), line });
    });

  const purse = {
    iron: view.resources.iron ?? 0, fur: view.resources.fur ?? 0, wood: view.resources.wood ?? 0, bone: view.resources.bone ?? 0, cloth: view.resources.cloth ?? 0,
    glass: view.resources.glass ?? 0, precious_metal: view.resources.precious_metal ?? 0, gem: view.resources.gem ?? 0,
  };

  return (
    <DragPanel id="keeper.smithy" title={title} className="story panel pub-bar smithy-panel timber">
      <header className="smithy-crown timber-head">
        <span className="smithy-face"><img src={regularFace(keeper.look)} alt="" /></span>
        <div className="smithy-who">
          <h3>{keeper.name} <small>{keeper.trade}</small></h3>
          <p className={`smithy-says ${said?.tone ?? ""}`} role="status" key={said?.text ?? "says"}>{said ? said.text : `“${keeper.line}”`}</p>
        </div>
        <button className="small" onClick={onDone} title="Put the smithy away">Step away</button>
      </header>
      <div className="smithy-purse"><RewardChips zeros gold={view.gold} resources={purse} /></div>
      <nav className="smithy-tabs" role="tablist" aria-label="The smith's work">
        <button role="tab" aria-selected={mode === "upgrade"} onClick={() => switchTo("upgrade")} title="Have a piece of your gear raised one rarity">Upgrade</button>
        <button role="tab" aria-selected={mode === "craft"} onClick={() => switchTo("craft")} title="Have a new piece made">Craft</button>
      </nav>
      {mode === "upgrade" ? <UpgradeMode {...common} upgrade={upgrade} /> : <CraftMode {...common} craft={craft} />}
    </DragPanel>
  );
}

interface ModeProps {
  me: Me;
  view: SmithyView;
  busy: boolean;
  reveal: Reveal | null;
  setReveal(r: Reveal | null): void;
}

// ---------- upgrade ----------

function UpgradeMode({ me, view, busy, reveal, setReveal, upgrade }: ModeProps & { upgrade(item: SmithyItem): Promise<void> }) {
  const c = me.character!;
  const [pickedId, setPickedId] = useState<number | null>(null);
  const worn = view.items.filter((i) => i.equipped);
  const pack = view.items.filter((i) => !i.equipped);
  // The first piece that can be raised, to begin with.
  const picked = view.items.find((i) => i.id === pickedId) ?? view.items.find((i) => i.next && !i.rarityRaised) ?? view.items[0];
  const pick = (i: SmithyItem) => {
    setPickedId(i.id);
    setReveal(null);
  };

  const group = (name: string, items: SmithyItem[]) =>
    items.length > 0 && (
      <>
        <h4 className="smithy-group">{name}</h4>
        <ul className="smithy-list">
          {items.map((i) => {
            const done = !i.cost;
            return (
              <li key={i.id}>
                <button className={`smithy-row ${picked?.id === i.id ? "picked" : ""} ${done ? "dim" : ""}`} aria-pressed={picked?.id === i.id} onClick={() => pick(i)}>
                  <Icon name={i.icon} color={RARITY_COLOR[i.rarity]} size={30} />
                  <span className="smithy-row-text">
                    <strong style={{ color: RARITY_COLOR[i.rarity] }}>{itemName(i)}</strong>
                    <small>Tier {i.tier} · {SLOT_LABEL[i.slot]}</small>
                  </span>
                  {done && <span className="smithy-badge">{i.rarityRaised ? "Raised" : "Finest"}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </>
    );

  return (
    <div className="smithy-body">
      <div className="smithy-side">
        {view.items.length === 0 && <p className="smithy-empty">You have no weapons or armour with you.</p>}
        {group("Worn", worn)}
        {group("In your pack", pack)}
      </div>
      <div className="smithy-bench">
        {reveal ? <Revealed reveal={reveal} classId={c.class_id} level={c.level} onBack={() => setReveal(null)} back="Back to the anvil" />
          : picked ? <Anvil item={picked} view={view} busy={busy} classId={c.class_id} level={c.level} upgrade={upgrade} />
          : <p className="smithy-empty">Nothing to work on.</p>}
      </div>
    </div>
  );
}

/** The anvil: the piece picked, what raising it changes, what that costs, and the button. */
function Anvil({ item, view, busy, classId, level, upgrade }: { item: SmithyItem; view: SmithyView; busy: boolean; classId: string; level: number; upgrade(item: SmithyItem): Promise<void> }) {
  const def = asItemDef(item);
  const pv = upgradePreview(def);
  const current = traitLines(def);
  return (
    <>
      {pv ? (
        <header className="anvil-head">
          <RarityShift from={item.rarity} to={pv.to} />
          <h3 style={{ color: RARITY_COLOR[pv.to] }}>{pv.name}</h3>
        </header>
      ) : (
        <header className="anvil-head">
          <RarityTag rarity={item.rarity} />
          <p className="muted">{item.rarityRaised ? "The smith has raised this piece once already, and she will not do it twice." : "This piece is as rare as the smith can make it."}</p>
        </header>
      )}
      <div className="smithy-card"><ItemDetail item={def} equipped={item.equipped} classId={classId} level={level} /></div>
      {pv && item.cost && (
        <>
          <Block title="What changes">
            <ul className="anvil-changes">
              <li>
                <strong className="good">{pv.addedPoints > 0 ? `+${pv.addedPoints} stat points` : "No more stat points"}</strong>
                <small>{pv.addedPoints > 0 ? "They land where this piece's make favours: rolled when it is done." : "It already holds as many as the new rarity gives."}</small>
              </li>
              <li>
                <strong>{pv.keepsTrait ? "Keeps its trait, stronger" : current.length > 0 ? `${current.map((t) => t.name).join(", ")} → a new ${pv.to} trait` : pv.traitPool.length > 0 ? `A new ${pv.to} trait` : "No trait"}</strong>
                <span className="trait-chips">
                  {pv.keepsTrait && <TraitChip trait={pv.keepsTrait} rarity={pv.to} tier={item.tier} />}
                  {pv.traitPool.map((t) => <TraitChip key={t} trait={t} rarity={pv.to} tier={item.tier} />)}
                </span>
                {!pv.keepsTrait && pv.traitPool.length > 0 && <small>One of these, drawn when it is done.</small>}
                {!pv.keepsTrait && pv.traitPool.length === 0 && <small>A piece of its kind carries none.</small>}
              </li>
            </ul>
          </Block>
          <Block title="The smith asks">
            <CostChips counts cost={item.cost.resources} have={view.resources} gold={item.cost.gold} haveGold={view.gold} />
          </Block>
          <p className="smithy-note">Once only for each piece, and never past {SMITHY_TOP}.</p>
          <button className="primary smithy-go" disabled={busy || !!item.problem} title={item.problem ?? `Raise it to ${pv.to}, once only`} onClick={() => void upgrade(item)}>Raise to {pv.to}</button>
          {item.problem && <p className="smithy-problem">{item.problem}</p>}
        </>
      )}
    </>
  );
}

/** The top rarity the smith works to, as a word: the one a piece is last raised to. */
const SMITHY_TOP = CRAFT_RARITIES[CRAFT_RARITIES.length - 1];

// ---------- the reveal ----------

/** What a stat-by-stat change reads as ("+2 Strength, +1 Vitality"), or empty. */
function gained(before: ItemDef, after: ItemDef): string {
  return STAT_KEYS.filter((k) => (after.statBonus[k] ?? 0) > (before.statBonus[k] ?? 0)).map((k) => `+${(after.statBonus[k] ?? 0) - (before.statBonus[k] ?? 0)} ${STAT_LABEL[k]}`).join(", ");
}

/** The piece as the smith handed it back: what is new on it picked out, then its card. */
function Revealed({ reveal, classId, level, onBack, back }: { reveal: Reveal; classId: string; level: number; onBack(): void; back: string }) {
  const { before, after } = reveal;
  const color = RARITY_COLOR[after.rarity];
  const stats = before ? gained(before, after) : "";
  const oldTraits = new Set(before ? traitLines(before).map((t) => t.trait) : []);
  const newTraits = traitLines(after).filter((t) => before && !oldTraits.has(t.trait));
  return (
    <div className="smithy-reveal">
      <span className="spark s1" aria-hidden /><span className="spark s2" aria-hidden /><span className="spark s3" aria-hidden />
      <header className="anvil-head">
        {before ? <RarityShift from={before.rarity} to={after.rarity} /> : <RarityTag rarity={after.rarity} />}
        <h3 style={{ color }}>{itemName(after)}</h3>
        <p className="smithy-line">“{reveal.line}”</p>
      </header>
      {before && (stats || newTraits.length > 0) && (
        <ul className="reveal-new">
          {stats && <li className="smithy-new">{stats}</li>}
          {newTraits.map((t) => <li key={t.trait} className="smithy-new">✦ New trait, {t.name}: {t.blurb}</li>)}
        </ul>
      )}
      {!before && <p className="smithy-note">It is in your pack.</p>}
      <div className="smithy-card"><ItemDetail item={after} equipped={after.equipped} classId={classId} level={level} /></div>
      <button className="smithy-go" onClick={onBack}>{back}</button>
    </div>
  );
}

// ---------- craft ----------

/** The slots the catalogue is split by, with the name on each tab. */
const SLOT_TAB: Record<Slot, string> = { main_hand: "Weapons", off_hand: "Off hand", body: "Body", helmet: "Helmet", legs: "Legs", boots: "Boots", ring: "Ring", amulet: "Amulet" };

const pieceName = (p: Craftable): string => label(p.kind === "weapon" ? "weapon" : "gear", p.ref);

function CraftMode({ me, view, busy, reveal, setReveal, craft }: ModeProps & { craft(ref: string, tier: number): Promise<void> }) {
  const c = me.character!;
  const [slot, setSlot] = useState<Slot>("main_hand");
  const [classId, setClassId] = useState<string>(c.class_id);
  const [search, setSearch] = useState("");
  const [pickedRef, setPickedRef] = useState<string | null>(null);
  // The tier asked for: the hero's own highest, to begin with.
  const [tierAsked, setTierAsked] = useState(view.heroTier);
  const tier = Math.max(1, Math.min(tierAsked, view.heroTier));

  const needle = search.trim().toLowerCase();
  const picks = craftable().filter((p) =>
    p.slot === slot
    // A weapon of another class is hidden unless any class is asked for; a ship's gun has no class and is always shown.
    && (p.kind !== "weapon" || !p.classId || classId === ANY_CLASS || p.classId === classId)
    && (!needle || pieceName(p).toLowerCase().includes(needle)));
  const picked = picks.find((p) => p.ref === pickedRef) ?? picks[0];

  return (
    <div className="smithy-body">
      <div className="smithy-side">
        <div className="smithy-slots" role="tablist" aria-label="Slot">
          {SLOTS.map((s) => (
            <button key={s} role="tab" aria-selected={slot === s} className="small smithy-slot" title={SLOT_TAB[s]} onClick={() => { setSlot(s); setReveal(null); }}>
              <Icon name={SLOT_ICON[s]} color="#e8d6b0" size={22} flat />
              <span>{SLOT_TAB[s]}</span>
            </button>
          ))}
        </div>
        <div className="smithy-filters">
          {slot === "main_hand" && (
            <select value={classId} aria-label="Class" onChange={(e) => setClassId(e.target.value)}>
              {HERO_CLASSES.map((k) => <option key={k.id} value={k.id}>{k.id === c.class_id ? `${label("class", k.id)} (yours)` : label("class", k.id)}</option>)}
              <option value={ANY_CLASS}>Any class</option>
            </select>
          )}
          <input type="search" value={search} placeholder="Find a piece" aria-label="Find a piece" onChange={(e) => setSearch(e.target.value)} />
        </div>
        {picks.length === 0 ? <p className="smithy-empty">The smith makes nothing like that.</p> : (
          <ul className="smithy-grid">
            {picks.map((p) => (
              <li key={p.ref}>
                <button className={`smithy-tile ${picked?.ref === p.ref ? "picked" : ""}`} aria-pressed={picked?.ref === p.ref} title={pieceName(p)} onClick={() => { setPickedRef(p.ref); setReveal(null); }}>
                  <Icon name={p.icon} color={RARITY_COLOR.common} size={40} />
                  <span>{pieceName(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="smithy-bench">
        {reveal ? <Revealed reveal={reveal} classId={c.class_id} level={c.level} onBack={() => setReveal(null)} back="Back to the bench" />
          : picked ? <Workbench piece={picked} tier={tier} setTier={setTierAsked} view={view} busy={busy} craft={craft} />
          : <p className="smithy-empty">Pick something for the smith to make.</p>}
      </div>
    </div>
  );
}

const extrasText = (extras: Record<string, number>): string => Object.entries(extras).map(([k, n]) => extraText(k as Parameters<typeof extraText>[0], n)).join(", ");

/** What every piece of this make does, whatever its rarity: its weapon's abilities, its type bonus by rarity, and what it holds. */
function BaseSheet({ piece }: { piece: Craftable }) {
  const abilities = piece.kind === "weapon" ? (WEAPONS[piece.ref]?.abilities ?? []) : [];
  const bonus = Object.entries(craftTypeBonus(piece.ref)) as [Rarity, Record<string, number>][];
  return (
    <>
      {abilities.length > 0 && (
        <ul className="abilities smithy-abilities">
          {abilities.map((id) => <li key={id}><strong>{label("ability", id)}</strong> <span className="muted">{abilityStatText(id)}{blurb("ability", id)}</span></li>)}
        </ul>
      )}
      {bonus.length > 0 && (
        <div className="type-bonus">
          <span className="type-bonus-label">Type bonus</span>
          <span className="type-bonus-text">
            {groupRarities(bonus, (extras) => extrasText(extras)).map((g) => <span key={g.from} className="smithy-bonus"><RarityRange from={g.from} to={g.to} toEnd={g.toEnd} /> {extrasText(g.value)}</span>)}
          </span>
        </div>
      )}
      <PassiveLine item={{ ref: piece.ref, slot: piece.slot }} />
    </>
  );
}

/** What a rarity's traits read as (ids, names with their numerals, and effects), so equal neighbours can share a line. */
const traitsKey = (t: { own?: GearTrait; pool: GearTrait[] }, rarity: Rarity, tier: number): string => (t.own ? [t.own] : t.pool).map((tr) => JSON.stringify(traitReading(tr, rarity, tier))).join("|") + (t.own ? "own" : "");

/** The workbench: the piece picked, the tier, the odds, the traits, the price, and the button. */
function Workbench({ piece, tier, setTier, view, busy, craft }: { piece: Craftable; tier: number; setTier(n: number): void; view: SmithyView; busy: boolean; craft(ref: string, tier: number): Promise<void> }) {
  const name = pieceName(piece);
  const cost = craftCost(piece.ref, tier);
  const problem = smithyCraftProblem(piece.ref, tier, { built: view.built, gold: view.gold, resources: view.resources, maxTier: view.heroTier });
  const traits = Object.entries(craftTraits(piece.ref)) as [Rarity, { own?: GearTrait; pool: GearTrait[] }][];
  const spread = statSpreadOfRef(piece.ref);
  const ratings = craftRatings(piece.ref, tier);
  return (
    <>
      <header className="bench-head">
        <span className="bench-icon"><Icon name={piece.icon} color={RARITY_COLOR.common} size={54} /></span>
        <div>
          <h3>{name}</h3>
          <p className="muted">{SLOT_LABEL[piece.slot]} · {label("resource", piece.material)}</p>
        </div>
      </header>
      <Block title="What every one of them does">
        <BaseSheet piece={piece} />
      </Block>
      <Block title="Tier">
        <div className="tier-stepper">
          <button className="small" disabled={tier <= 1} aria-label="One tier lower" onClick={() => setTier(tier - 1)}>−</button>
          <strong>Tier {tier}</strong>
          <button className="small" disabled={tier >= view.heroTier} aria-label="One tier higher" onClick={() => setTier(tier + 1)}>+</button>
          <small className="muted">up to {view.heroTier}, your own</small>
        </div>
      </Block>
      <Block title="Its rarity is rolled">
        <RarityOdds odds={craftOdds()} />
      </Block>
      <Block title="Its stat points">
        <p className="stat-totals">
          {CRAFT_RARITIES.map((r) => <span key={r}><b style={{ color: RARITY_COLOR[r] }}>{rarityWord(r)}</b> {ratings[r] ?? 0}</span>)}
        </p>
        {spread.length > 0 ? <StatBars spread={spread} points={ratings.uncommon} /> : <span className="muted">It carries none.</span>}
        <small className="muted">Each point goes to a stat at random, weighted as shown; the points are an uncommon piece's. The type bonus is on top.</small>
      </Block>
      <Block title="Traits it could come with">
        <ul className="bench-traits">
          {groupRarities(traits.map(([r, t]) => [r, { ...t, key: traitsKey(t, r, tier) }] as const), (t) => t.key).map((g) => (
            <li key={g.from}>
              <RarityRange from={g.from} to={g.to} toEnd={g.toEnd} />
              <span className="trait-chips">
                {g.value.own ? <TraitChip trait={g.value.own} rarity={g.from} tier={tier} note="its own" /> : g.value.pool.map((tr) => <TraitChip key={tr} trait={tr} rarity={g.from} tier={tier} />)}
              </span>
            </li>
          ))}
          {traits.length === 0 && <li className="muted">A piece of its kind carries none.</li>}
          <li className="muted">A common piece has none.</li>
        </ul>
      </Block>
      <Block title="The smith asks">
        {cost ? <CostChips counts cost={cost.resources} have={view.resources} gold={cost.gold} haveGold={view.gold} /> : <span className="muted">She cannot make that.</span>}
      </Block>
      <button className="primary smithy-go" disabled={busy || !!problem} title={problem ?? `Have the smith make a tier ${tier} ${name.toLowerCase()}`} onClick={() => void craft(piece.ref, tier)}>Craft · tier {tier}</button>
      {problem && <p className="smithy-problem">{problem}</p>}
      <p className="smithy-note">It goes in your pack. Its stats and trait are rolled with its rarity.</p>
    </>
  );
}
