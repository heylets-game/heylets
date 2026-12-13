// A hero's full sheet in numbers, opened from the sea bag: every stat and what makes it up (the hero, their gear,
// today's meal), what those come to in a fight (hit points, Defence, initiative, saves, critical hits, throws and
// shoves), and each ability they fight with (to hit, the save DC it asks, its damage). Every number is worked out by
// the rules (herostats.ts heroFigures), so it says what a fight does.

import {
  STAT_LABEL,
  abilitiesFor,
  classAbilitiesOf,
  heroFigures,
  loadoutOf,
  mealBonus,
  parseAbilityLoadout,
  parsePassiveLoadout,
  heroExtras,
  type Figure,
  type ItemDef,
  type Part,
  type StatEdge,
} from "@heylets/world";
import type { Me } from "./api";
import { openedLevel } from "./Logbook";
import { WoodWindow } from "./ui/WoodWindow";
import "./detailedStats.css";

/** A number as it reads: whole numbers bare, a multiplier to two places. */
const num = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, ""));
const signed = (n: number): string => `${n < 0 ? "−" : "+"}${num(Math.abs(n))}`;

/** What a number is made of, as it reads under it: "10 base + 2 Agility + 1 gear". The first part has no sign. */
const partsText = (parts: Part[], unit = ""): string =>
  parts.map((p, i) => `${i === 0 ? num(p.n) : `${p.n < 0 ? "− " : "+ "}${num(Math.abs(p.n))}`}${unit} ${p.name.toLowerCase()}`).join(" ");

function Row({ name, value, figure, unit, note }: { name: string; value: string; figure?: Figure; unit?: string; note?: string }) {
  const how = figure && figure.parts.length > 1 ? partsText(figure.parts, unit) : undefined;
  return (
    <div className="ds-row">
      <span className="ds-name">{name}</span>
      <span className="ds-value">{value}</span>
      {(how || note) && <span className="ds-how">{[how, note].filter(Boolean).join(" · ")}</span>}
    </div>
  );
}

/** What each stat does on how blows land (herostats.ts `edges`): its name, whether it adds or takes away, and on what. */
const EDGE_ROWS: [edge: StatEdge, name: string, sign: 1 | -1, note: string][] = [
  ["crit", "Critical damage", 1, "Dexterity: of the ability's base damage, added to each of those"],
  ["weakHit", "Weak hit damage", 1, "Strength: of the ability's base damage, added when your attack falls short"],
  ["weakSave", "Saved damage", 1, "Intelligence: of the ability's base damage, added when an enemy saves against your damage"],
  ["dodge", "Weak hits taken", -1, "Agility: of the enemy ability's base damage, off when an attack on you falls short"],
  ["brace", "Saved damage taken", -1, "Wisdom: of the enemy ability's base damage, off when you save"],
];

export function DetailedStats({ me, worn, onClose }: { me: Me; worn: ItemDef[]; onClose(): void }) {
  const c = me.character!;
  const loadout = loadoutOf(worn);
  const weapon = worn.find((i) => i.slot === "main_hand");
  const classAbilities = classAbilitiesOf(c.class_id, openedLevel(c), parseAbilityLoadout(c.ability_loadout));
  // What their class passives add, beside their gear's.
  const extras = heroExtras(c.class_id, openedLevel(c), loadout, parsePassiveLoadout(c.passive_loadout));
  const f = heroFigures({
    base: { str: c.str, int: c.int, vit: c.vit, agi: c.agi, dex: c.dex, wis: c.wis },
    gear: loadout.bonus,
    meal: mealBonus(c, Date.now()),
    level: c.level,
    extras,
    abilities: [...abilitiesFor(weapon?.ref), ...classAbilities],
  });
  return (
    <div className="overlay ds-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <WoodWindow className="ds-window" plate="Detailed stats" onClose={onClose}>
        <header className="wood-head timber-head">
          <h2>{c.name}</h2>
          <p>Level {c.level} · as you set out, before anything a fight adds or takes away</p>
        </header>
        <div className="wood-body ds-body">
          <section>
            <h3 className="ds-title">Stats</h3>
            {f.stats.map((s) => <Row key={s.stat} name={STAT_LABEL[s.stat]} value={num(s.total)} figure={s} />)}
          </section>

          <section>
            <h3 className="ds-title">In a fight</h3>
            <Row name="Max HP" value={num(f.maxHp.total)} figure={f.maxHp} />
            <Row name="Defence" value={num(f.defence.total)} figure={f.defence} note="what a roll to hit you has to reach" />
            <Row name="Initiative" value={signed(f.initiative.total)} figure={f.initiative} note="on a d20, for your place in the turns" />
            <Row name="Save bonus" value={signed(f.saves.total)} figure={f.saves} note="on a d20, for every save you make" />
            <Row name="Critical hit" value={`×${num(f.crit.total)}`} figure={f.crit} note="what a natural 20 multiplies its damage by, and an enemy's natural 1 on a save against you" />
            {EDGE_ROWS.map(([edge, name, sign, note]) => <Row key={edge} name={name} value={f.edges[edge].total === 0 ? "0%" : `${signed(sign * f.edges[edge].total)}%`} figure={f.edges[edge]} note={note} />)}
            {f.healing.total !== 0 && <Row name="Healing" value={signed(f.healing.total)} note="added to every heal you make" />}
            <Row name="Move" value={`${num(f.move.total)} hexes`} note="for each AP" />
            <Row name="Throw" value={`${num(f.throwRange.total)} hexes`} figure={f.throwRange} />
            <Row name="Shove" value={`${num(f.shove.total)} ${f.shove.total === 1 ? "hex" : "hexes"}`} figure={f.shove} />
          </section>

          <section className="ds-abilities">
            <h3 className="ds-title">Abilities</h3>
            {f.abilities.length === 0 && <p className="muted">None to fight with.</p>}
            {f.abilities.map((a) => (
              <div key={a.id} className="ds-ability">
                <strong className="ds-ability-name">{a.name}</strong>
                <div className="ds-ability-nums">
                  {a.toHit && <span title={partsText(a.toHit.parts)}><small>To hit</small> {signed(a.toHit.total)}</span>}
                  {a.saveDc && <span title={partsText(a.saveDc.parts)}><small>Save DC</small> {num(a.saveDc.total)}</span>}
                  {a.damage && <span><small>Damage</small> {a.damage}</span>}
                  {a.heal && <span><small>Heal</small> {a.heal}</span>}
                  {!a.toHit && !a.saveDc && !a.damage && !a.heal && <span className="muted">No roll</span>}
                </div>
                {(a.toHit || a.saveDc) && (
                  <span className="ds-how">
                    {[a.toHit && a.toHit.parts.length > 1 && `To hit: ${partsText(a.toHit.parts)}`, a.saveDc && `Save DC: ${partsText(a.saveDc.parts)}`].filter(Boolean).join(" · ")}
                  </span>
                )}
              </div>
            ))}
          </section>
        </div>
      </WoodWindow>
    </div>
  );
}
