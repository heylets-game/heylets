// Shared item UI: the pixel-art icon, the item tile, and the detail panel with
// its comparison against what is equipped. Used by the inventory screen and
// the market stall.

import type { DragEvent, ReactNode } from "react";
import type { StatKey } from "@heylets/core";
import {
  abilityStats,
  ABILITIES,
  RARITY_COLOR,
  SLOT_LABEL,
  STAT_KEYS,
  STAT_LABEL,
  WEAPONS,
  equipProblem,
  EXTRA_LABEL,
  GEAR_EXTRAS,
  GEAR_PASSIVES,
  isTwoHanded,
  passiveOf,
  savedGear,
  typeBonusOf,
  typeBonusSummary,
  traitLines,
  type ItemDef,
  gearVerdict,
  comparedWith,
  figureChanges,
  type GearVerdict,
} from "@heylets/world";
import type { InventoryItem } from "./api";
import { itemArtUrl } from "./itemArt";
import { voxelIconUrl } from "./ui/voxel";
import { blurb, itemName, label } from "./labels";
import { useHeroGear, type HeroGear } from "./heroGear";
import { AltMore, FigureChangeList } from "./ui/AltMore";

/** An inventory row as the game rules see it, keeping its id and equipped flag. */
export type OwnedItem = ItemDef & { id: number; equipped: boolean };

export function toOwned(row: InventoryItem): OwnedItem {
  return {
    id: row.id,
    equipped: !!row.equipped,
    kind: row.kind,
    ref: row.ref,
    name: itemName(row),
    rarity: row.rarity,
    slot: row.slot,
    statBonus: JSON.parse(row.stat_bonus_json) as ItemDef["statBonus"],
    tier: row.tier,
    icon: row.icon,
    ...(row.hidden ? { hidden: true } : {}),
    ...savedGear(row),
  };
}

/**
 * A pixel-art item icon. `color` is the accent (the item's rarity colour).
 * Shown as the icon's 3D form (ui/voxel.ts) unless `flat` or a `silhouette` is asked for.
 */
export function Icon({ name, color, size = 36, silhouette = false, flat = false }: { name: string; color: string; size?: number; silhouette?: boolean; flat?: boolean }) {
  // A silhouette (an empty slot's hint) stays flat; everything else is shown as its little 3D model.
  if (silhouette || flat) return <img className="pixel-icon" aria-hidden alt="" draggable={false} width={size} height={size} src={itemArtUrl(name, color, silhouette)} />;
  return <img className="voxel-icon" aria-hidden alt="" draggable={false} width={size} height={size} src={voxelIconUrl(name, color)} />;
}


/** Every stat an ability grows with, as it heads its line ("Wisdom, Vitality · "), or nothing for one that grows with none (Take Aim). */
export const abilityStatText = (ability: string): string => {
  const stats = abilityStats(ability);
  return stats.length > 0 ? `${stats.map((k) => STAT_LABEL[k]).join(", ")} · ` : "";
};

/** A piece's stats, as they read ("+2 Strength, +1 Vitality"). Empty when it has none. */
export const statSummary = (item: Pick<ItemDef, "statBonus">): string =>
  STAT_KEYS.filter((k) => item.statBonus[k]).map((k) => `+${item.statBonus[k]} ${STAT_LABEL[k]}`).join(", ");

/** What a piece adds, on one line for a list: its stats, then its type bonus ("+2 Strength, +1 Defence"). Empty when nothing. */
export function bonusSummary(item: Pick<ItemDef, "statBonus" | "ref" | "rarity">): string {
  return [statSummary(item), typeBonusSummary(item)].filter(Boolean).join(", ");
}

/** A piece's stats and, in a box of its own below them, its type bonus: how an item card shows what it adds. */
export function ItemBonuses({ item }: { item: Pick<ItemDef, "statBonus" | "ref" | "rarity"> }) {
  const stats = statSummary(item);
  const type = typeBonusSummary(item);
  return (
    <>
      {stats && <p className="good">{stats}</p>}
      {type && (
        <div className="type-bonus">
          <span className="type-bonus-label">Type bonus</span>
          <span className="type-bonus-text">{type}</span>
        </div>
      )}
    </>
  );
}

/** A piece's traits by name, for a line about it ("✦ Spring heels · ✦ Swift"). Empty when it has none. */
export const traitBrief = (item: Pick<ItemDef, "traits" | "rarity">): string => traitLines(item).map((t) => `✦ ${t.name}`).join(" · ");

/** The ✦ badge on a piece with traits, naming them. */
export function TraitBadge({ item }: { item: Pick<ItemDef, "traits" | "rarity"> }) {
  const lines = traitLines(item);
  if (lines.length === 0) return null;
  return <span className="badge tr" title={lines.map((t) => t.name).join(", ")}>✦</span>;
}

interface TileProps {
  item: ItemDef;
  selected?: boolean;
  /** Dimmed: the viewer cannot equip it. */
  locked?: boolean;
  /** Glowing: it fits the slot the player just clicked. */
  match?: boolean;
  onClick?: () => void;
  onDragStart?: (e: DragEvent) => void;
  children?: ReactNode;
}

export function ItemTile({ item, selected, locked, match, onClick, onDragStart, children }: TileProps) {
  const color = RARITY_COLOR[item.rarity];
  return (
    <button
      className={`tile ${selected ? "selected" : ""} ${locked ? "locked" : ""} ${match ? "match" : ""}`}
      style={{ borderColor: color }}
      title={itemName(item)}
      draggable={!!onDragStart}
      onDragStart={onDragStart}
      onClick={onClick}
    >
      <Icon name={item.icon} color={color} size={36} />
      <span className="badge tl" title={`Tier ${item.tier}`}>T{item.tier}</span>
      <TraitBadge item={item} />
      {children}
    </button>
  );
}

type Verdict = GearVerdict;

/** What a candidate is measured against (comparedWith gives it): one piece, several (a two-handed weapon's main and off hand), or none. */
export type Compared = ItemDef | readonly ItemDef[] | null;
const asList = (current: Compared): readonly ItemDef[] => (current === null ? [] : Array.isArray(current) ? (current as readonly ItemDef[]) : [current as ItemDef]);

/** Row-by-row difference between a candidate and what would come off for it (added together), and how it stands against that by gear budget and rarity (gearVerdict). */
export function compare(candidate: ItemDef, current: Compared): { rows: { label: string; from: number; to: number }[]; verdict: Verdict } {
  const off = asList(current);
  const rows: { label: string; from: number; to: number }[] = [];
  for (const k of STAT_KEYS) {
    const from = off.reduce((n, i) => n + (i.statBonus[k] ?? 0), 0);
    const to = candidate.statBonus[k] ?? 0;
    if (from || to) rows.push({ label: STAT_LABEL[k as StatKey], from, to });
  }
  for (const k of GEAR_EXTRAS) {
    const from = off.reduce((n, i) => n + (typeBonusOf(i)[k] ?? 0), 0);
    const to = typeBonusOf(candidate)[k] ?? 0;
    if (from || to) rows.push({ label: EXTRA_LABEL[k], from, to });
  }
  return { rows: rows.filter((r) => r.from || r.to), verdict: gearVerdict(candidate, current) };
}

export function VerdictTag({ verdict }: { verdict: Verdict }) {
  return <span className={`verdict ${verdict.toLowerCase()}`}>{verdict}</span>;
}

/** What a piece does by being held, as it reads on it ("Off hand · Shield: Take 15% less damage…"), and whether it takes both hands. */
export function PassiveLine({ item }: { item: Pick<ItemDef, "ref" | "slot"> }) {
  const passive = passiveOf(item);
  const both = item.slot === "main_hand" && isTwoHanded(item.ref);
  if (!passive && !both) return null;
  const where = item.slot === "off_hand" ? "Off hand" : "Two-handed";
  return (
    <p className="trait-line">
      {passive ? <><strong>{where} · {GEAR_PASSIVES[passive].name}:</strong> {GEAR_PASSIVES[passive].blurb}</> : <strong>Two-handed: nothing can be held in the off hand with it</strong>}
    </p>
  );
}

/** A piece's traits, each as it reads on it: "✦ Spring heels: Jump reaches 2 hexes farther…". */
export function TraitLines({ item }: { item: ItemDef }) {
  return (
    <>
      {traitLines(item).map((line) => (
        <p key={line.trait} className="trait-line">
          <strong>✦ {line.name}:</strong> {line.blurb}
        </p>
      ))}
    </>
  );
}

interface DetailProps {
  item: ItemDef;
  /** What would come off for this item (comparedWith), or null. Omit to skip the comparison. */
  current?: Compared;
  equipped?: boolean;
  classId: string;
  level: number;
  /** Whose gear it would be, for what it does for them (held Alt: GearChanges). Left out, the player's own hero (HeroGearContext); null for a card about another hero's (a crewmate's pack). */
  hero?: HeroGear | null;
  children?: ReactNode;
}

/**
 * What a piece does to its hero's figures (herostats.ts figureChanges), for its card held Alt over: worn, what they have
 * with it against without it; not worn, what they would have in it in place of what it would take off (comparedWith).
 */
function GearChanges({ item, equipped, hero }: { item: ItemDef; equipped?: boolean; hero: HeroGear }) {
  const id = (item as Partial<OwnedItem>).id;
  const worn = hero.worn;
  // The piece itself among what they wear: by its id, or, for a card of a worn piece that has none (a hero sheet's), by where it is worn and what it is.
  const self = worn.find((w) => (id !== undefined ? w.id === id : !!equipped && w.slot === item.slot && w.ref === item.ref));
  if (self) return <FigureChangeList title="What it gives you" changes={figureChanges(hero.basis, worn.filter((w) => w !== self), worn)} />;
  const off = comparedWith(item, (slot) => worn.find((w) => w.slot === slot));
  const title = off.length > 0 ? `Worn in place of ${off.map(itemName).join(" and ")}` : "If you wore it";
  return <FigureChangeList title={title} changes={figureChanges(hero.basis, worn, [...worn.filter((w) => !off.includes(w)), item])} />;
}

/** Everything about one item, plus how it stacks up against the equipped one. */
export function ItemDetail({ item, current, equipped, classId, level, hero: given, children }: DetailProps) {
  const color = RARITY_COLOR[item.rarity];
  // What it does for the hero it is shown to: the player's own, unless the card says whose it is. Not for a card
  // about another class's gear, which is another hero's.
  const own = useHeroGear();
  const hero = given === undefined ? own : given;
  const mine = hero && hero.basis.classId === classId ? hero : null;
  const problem = equipProblem(item, classId, level);
  const diff = current !== undefined && !equipped ? compare(item, current) : null;
  const abilities = item.kind === "weapon" ? (WEAPONS[item.ref]?.abilities ?? []) : [];
  return (
    <div className="detail">
      <div className="detail-head">
        <span className="detail-icon" style={{ borderColor: color }}><Icon name={item.icon} color={color} size={54} /></span>
        <div>
          <strong style={{ color }}>{itemName(item)}</strong>
          <div>
            <span className="tag" style={{ color, borderColor: color, marginLeft: 0 }}>{item.rarity}</span>
            {equipped && <span className="tag">equipped</span>}
            {item.rarityRaised && <span className="tag" title="The smith has raised this piece's rarity once. She cannot do it twice.">raised by the smith</span>}
          </div>
        </div>
      </div>
      <p className="muted">
        {SLOT_LABEL[item.slot]} · Tier {item.tier}
      </p>
      <ItemBonuses item={item} />
      <TraitLines item={item} />
      <PassiveLine item={item} />
      {abilities.length > 0 && (
        <ul className="abilities">
          {abilities.map((id) => {
            const a = ABILITIES[id];
            return <li key={id}><strong>{label("ability", id)}</strong> <span className="muted">{abilityStatText(id)}{blurb("ability", id)}</span></li>;
          })}
        </ul>
      )}
      {item.kind === "trinket" && !bonusSummary(item) && traitLines(item).length === 0 && <p className="muted">A plain keepsake.</p>}
      {problem && <p className="bad">{problem}</p>}
      {diff && (
        <div className={`diff ${diff.verdict.toLowerCase()}`}>
          <div className="diff-head">
            <span className="muted">vs {current && asList(current).length > 0 ? asList(current).map(itemName).join(" + ") : "empty slot"}</span>
            <VerdictTag verdict={diff.verdict} />
          </div>
          {diff.rows.map((r) => (
            <div key={r.label} className="diff-row">
              <span>{r.label}</span>
              <span className="muted">{r.from} → {r.to}</span>
              <span className={r.to > r.from ? "good" : r.to < r.from ? "bad" : "muted"}>
                {r.to > r.from ? `▲ ${r.to - r.from}` : r.to < r.from ? `▼ ${r.from - r.to}` : "·"}
              </span>
            </div>
          ))}
        </div>
      )}
      {mine && <AltMore what="what it does for you" more={() => <GearChanges item={item} equipped={equipped} hero={mine} />} />}
      {children && <div className="row detail-actions">{children}</div>}
    </div>
  );
}
