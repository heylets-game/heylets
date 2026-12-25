// A hero's sheet, read-only: what opens on picking someone in the Crew
// panel (a tap on the map is for walking, never for this). Their
// level, HP and XP, the five stats with what gear adds, what they wear
// on the paper doll, their weapon's abilities, the class passive and what
// their hut gives them. Works for anyone in your crew, and for yourself.

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import {
  ABILITIES,
  DEFAULT_APPEARANCE,
  HERO_CLASSES,
  RARITY_COLOR,
  SLOT_ICON,
  SLOT_LABEL,
  STAT_BLURB,
  STAT_KEYS,
  STAT_LABEL,
  healthBand,
  loadoutOf, maxHpFor,
  mealStats,
  outfitOf,
  pubItem,
  statBonusText,
  atMaxLevel,
  xpToNext,
  type ItemDef,
  type PublicHero,
  type Slot, abilitiesFor, isTwoHanded, heroDefence, HERO_ROLLS, statsFrom, } from "@heylets/world";
import type { StatKey } from "@heylets/core";
import { api, type Me } from "./api";
import { LogbookButton } from "./Logbook";
import { ChangeLook, LOOK_CHANGED } from "./ChangeLook";
import { Icon, ItemDetail, ItemTile, abilityStatText } from "./items";
import { blurb, itemName, label } from "./labels";
import { spriteDataUrl, withLook } from "./render/sprites";
import "./heroSheet.css";
import { WoodWindow } from "./ui/WoodWindow";

const LEFT: Slot[] = ["helmet", "body", "amulet", "ring"];
const RIGHT: Slot[] = ["main_hand", "off_hand", "legs", "boots"];
/** A sheet fetched this recently is shown as it is; older ones are fetched again (gear changes). */
const FRESH_MS = 20_000;

const cache = new Map<string, { at: number; hero: PublicHero; yours: boolean }>();
// A look saved anywhere (the wardrobe at home, too) makes every kept sheet stale.
if (typeof window !== "undefined") window.addEventListener(LOOK_CHANGED, () => cache.clear());

/** `yours`: one of this account's own heroes (another of the party, say), whose look and name can be changed. */
function useHero(id: string | null, reload = 0): { hero: PublicHero | null; yours: boolean; error: string | null } {
  const [, bump] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setError(null);
    if (!id) return;
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < FRESH_MS && !reload) return;
    let live = true;
    api.hero(id).then(
      ({ hero, yours }) => {
        cache.set(id, { at: Date.now(), hero, yours: yours === true });
        if (live) bump((n) => n + 1);
      },
      (err: Error) => live && setError(err.message),
    );
    return () => {
      live = false;
    };
  }, [id, reload]);
  const hit = id ? cache.get(id) : undefined;
  return { hero: hit?.hero ?? null, yours: hit?.yours ?? false, error };
}

/** Whose sheet is open. Picking someone opens theirs; picking them again, or Close, shuts it. */
/**
 * Whose hero sheet is open. `self`: the hero being played (`me.player.id`): a sheet open on them follows when another
 * of the party is selected (party.ts), and one open on anyone else stays on them.
 */
export function useHeroSheet(self?: string) {
  const [open, setOpen] = useState<string | null>(null);
  const was = useRef(self);
  useEffect(() => {
    const before = was.current;
    was.current = self;
    if (self && before && before !== self) setOpen((o) => (o === before ? self : o));
  }, [self]);
  const toggle = useCallback((id: string) => setOpen((o) => (o === id ? null : id)), []);
  const close = useCallback(() => setOpen(null), []);
  return { open, toggle, close };
}

interface Props {
  id: string;
  /** The hero this tab is acting as (`me.player.id`): marked "(you)", and the one whose logbook the sheet opens. */
  you: string;
  onClose(): void;
  /** Your own hero as the logbook reads them, and how to open it: a button on your own sheet. */
  logbook?: { hero: NonNullable<Me["character"]>; open(): void };
}

export function HeroSheet({ id, you, onClose, logbook }: Props) {
  // Bumped after they save a new look, to read their sheet again (with any starting clothes they were given).
  const [reload, setReload] = useState(0);
  const { hero, yours, error } = useHero(id, reload);
  const [picked, setPicked] = useState<Slot | null>(null);
  const [changing, setChanging] = useState(false);
  /** Their new name while they are typing it (your own sheet only); null when not renaming. */
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  useEffect(() => {
    setPicked(null);
    setRenaming(null);
  }, [id]);
  useEffect(() => {
    // While their look is being changed or they are renaming, Escape is for that (see ChangeLook).
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !changing && renaming === null && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, changing, renaming]);

  /** The picked piece's card, brought into view: on a phone the sheet is short, and it would open below its edge. */
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picked) card.current?.scrollIntoView({ block: "nearest" });
  }, [picked]);
  /** The stat whose explanation is open: a finger cannot hover for it. */
  const [stat, setStat] = useState<StatKey | null>(null);

  const startRename = (name: string) => {
    setRenameError(null);
    setRenaming(name);
  };
  const saveName = async () => {
    if (renaming === null || savingName) return;
    setSavingName(true);
    setRenameError(null);
    try {
      await api.rename(renaming, hero?.id);
      // The same as a new look: kept sheets are dropped and the room (Harbor, hut) re-reads the hero for everyone.
      window.dispatchEvent(new Event(LOOK_CHANGED));
      setRenaming(null);
      setReload((n) => n + 1);
    } catch (err) {
      setRenameError(err instanceof Error ? err.message : "Could not rename them.");
    } finally {
      setSavingName(false);
    }
  };

  if (!hero) {
    return (
      <WoodWindow className="hs-sheet" plate="Hero" onClose={onClose}>
        <p className="muted">{error ?? "Looking them over…"}</p>
      </WoodWindow>
    );
  }

  const worn = new Map<Slot, ItemDef>(hero.gear.map((g) => [g.slot, g]));
  const total = (k: StatKey) => hero.base[k] + (hero.bonus[k] ?? 0);
  /** The pub meal they ate today: its stat points are already in `hero.bonus`. */
  const fedOn = hero.fed ? pubItem(hero.fed) : undefined;
  const stats = statsFrom(total);
  // Seen in town, everyone is rested: full HP.
  const extras = loadoutOf(hero.gear).extras;
  const maxHp = maxHpFor(stats, hero.level, extras);
  const hp = maxHp;
  const need = xpToNext(hero.level);
  const cls = HERO_CLASSES.find((c) => c.id === hero.classId);
  const weapon = worn.get("main_hand");
  const abilities = abilitiesFor(weapon?.kind === "weapon" ? weapon.ref : null);
  const pickedItem = picked ? worn.get(picked) : undefined;

  const slot = (s: Slot) => {
    const item = worn.get(s);
    // An empty off hand beside a two-handed weapon: the weapon, ghosted, for it is held in both.
    const main = worn.get("main_hand");
    const both = s === "off_hand" && !item && main && isTwoHanded(main.ref) ? main : null;
    return (
      <div key={s} className="hs-slot">
        {item ? (
          <ItemTile item={item} selected={picked === s} onClick={() => setPicked(picked === s ? null : s)} />
        ) : both ? (
          <span className="tile both-hands" style={{ "--tint": RARITY_COLOR[both.rarity] } as CSSProperties} title={`${SLOT_LABEL[s]}: ${both.name} is held in both hands`}><Icon name={both.icon} color={RARITY_COLOR[both.rarity]} size={36} /></span>
        ) : (
          <span className="tile empty" title={`${SLOT_LABEL[s]}: empty`}><Icon name={SLOT_ICON[s]} color="#4a4570" size={36} silhouette /></span>
        )}
      </div>
    );
  };

  return (
    <WoodWindow className="hs-sheet" plate="Hero" label={`${hero.name}'s sheet`} onClose={onClose}>
      <div className="hs-body">
        <header className="hs-head">
          <img className="hs-face" src={spriteDataUrl(hero.classId, withLook(outfitOf(hero.gear), hero.appearance))} alt="" />
          <div className="hs-title">
            {renaming !== null ? (
              <form
                className="hs-rename"
                onSubmit={(e) => {
                  e.preventDefault();
                  void saveName();
                }}
              >
                <input
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  value={renaming}
                  maxLength={20}
                  autoComplete="nickname"
                  aria-label="New name"
                  onChange={(e) => setRenaming(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") {
                      e.preventDefault();
                      e.stopPropagation();
                      setRenaming(null);
                    }
                  }}
                />
                <button type="submit" className="small primary" disabled={savingName || renaming.trim().length < 2}>
                  {savingName ? "…" : "Save"}
                </button>
                <button type="button" className="small" onClick={() => setRenaming(null)} disabled={savingName} aria-label="Cancel rename">
                  ✕
                </button>
              </form>
            ) : (
              <strong className="hs-name">
                <span className="hs-name-text">{hero.name}</span>
                {hero.id === you && <span className="muted hs-you">(you)</span>}
              </strong>
            )}
            {renameError && <span className="error hs-rename-error">{renameError}</span>}
            <span className="muted">{label("class", hero.classId)} · <span className="hs-level">Lv {hero.level}</span></span>
          </div>
        </header>
        {/* The look and name of any of your own heroes can be changed here: the one you are acting as, or another of your party. */}
        {(hero.id === you || yours) && (
          <div className="hs-own-actions">
            <button type="button" className="small" onClick={() => setChanging(true)}>
              Change look
            </button>
            <button type="button" className="small" onClick={() => startRename(hero.name)} disabled={renaming !== null}>
              Change name
            </button>
          </div>
        )}
        {changing && (
          <ChangeLook
            hero={hero}
            look={hero.appearance ?? DEFAULT_APPEARANCE}
            onClose={() => setChanging(false)}
            onSaved={() => {
              setChanging(false);
              setReload((n) => n + 1);
            }}
          />
        )}

        <div className="hs-bars">
          <div className="bar" title="Rested: every map starts at full HP">
            <div className={`bar-fill hs-hp ${healthBand(hp / maxHp)}`} style={{ width: `${(100 * hp) / maxHp}%` }} />
            <span>{hp} / {maxHp} HP</span>
          </div>
          <div className="bar" title={atMaxLevel(hero.level) ? "As high as heroes go" : `${need - hero.xp} XP to level ${hero.level + 1}`}>
            <div className="bar-fill xp" style={{ width: `${atMaxLevel(hero.level) ? 100 : Math.min(100, (100 * hero.xp) / need)}%` }} />
            <span>{atMaxLevel(hero.level) ? "Max level" : <>{hero.xp} / {need} XP</>}</span>
          </div>
        </div>
        {/* Your own sheet: the way into the logbook, under the XP it is spent from. */}
        {hero.id === you && logbook && <LogbookButton hero={logbook.hero} onOpen={logbook.open} wide />}

        <div className="hs-doll">
          <div className="hs-col">{LEFT.map(slot)}</div>
          <div className="hs-numbers">
            <div title="How hard they are to hit: the same for every hero, and what their gear adds"><strong>{heroDefence() + (extras.defence ?? 0)}</strong><span>Defence</span></div>
            <div title="Added to their initiative roll: the same for every hero, and what their gear adds"><strong>+{HERO_ROLLS.initiative + (extras.initiative ?? 0)}</strong><span>Initiative</span></div>
          </div>
          <div className="hs-col">{RIGHT.map(slot)}</div>
        </div>
        <div ref={card}>{pickedItem && <ItemDetail item={pickedItem} equipped classId={hero.classId} level={hero.level} hero={hero.id === you ? undefined : null} />}</div>

        <div className="hs-stats">
          {STAT_KEYS.map((k) => (
            <div key={k} className="hs-stat" title={STAT_BLURB[k]} onClick={() => setStat(stat === k ? null : k)}>
              <span>{STAT_LABEL[k]}</span>
              <strong>{total(k)}</strong>
              <span className={hero.bonus[k] ? "good" : "muted"}>{hero.bonus[k] ? `(${hero.base[k]} +${hero.bonus[k]})` : ""}</span>
              {stat === k && <small className="hs-stat-more muted">{STAT_BLURB[k]}</small>}
            </div>
          ))}
        </div>
        {fedOn && <p className="hs-fed" title="A meal at the pub: it lasts until the day turns">Well fed on {label("pub", fedOn.id)}: {statBonusText(mealStats(fedOn))} today</p>}

        {weapon && (
          <section>
            <h4 style={{ color: RARITY_COLOR[weapon.rarity] }}>{itemName(weapon)}</h4>
            {abilities.length > 0 ? (
              <ul className="abilities">
                {abilities.map((a) => ABILITIES[a] && (
                  <li key={a}><strong>{label("ability", a)}</strong> <span className="muted">{abilityStatText(a)}{blurb("ability", a)}</span></li>
                ))}
              </ul>
            ) : <p className="muted">No abilities.</p>}
          </section>
        )}
        {cls?.passive && (
          <section>
            <h4>Passive</h4>
            <p className="muted">{cls.passive}</p>
          </section>
        )}
      </div>
    </WoodWindow>
  );
}
