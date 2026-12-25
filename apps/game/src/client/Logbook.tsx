// The logbook: your hero, written up in an open book. The left-hand page is
// who they are (level, experience, what their gear adds up to, their Hero
// Tier: the highest tier of island they have helped clear); the
// right-hand page turns with the ribbons down its edge: Stats, where points
// are spent, and Skills, what the weapon in hand can do and the class
// abilities slotted on top, then the class passives picked at each level
// they open at, and the Bestiary, every enemy they have met
// (Bestiary.tsx). A last ribbon opens the Catch Book.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  abilityStats,
  ABILITIES,
  HERO_CLASSES,
  STAT_BLURB,
  STAT_KEYS,
  STAT_LABEL,
  ABILITY_SLOTS,
  abilitiesFor,
  classAbilitiesOf,
  parseAbilityLoadout,
  parsePassiveLoadout,
  passiveDef,
  passiveOptions,
  passiveSlotsOf,
  PASSIVE_LEVELS,
  poolFor,
  fedBy,
  loadoutOf,
  mealBonus,
  outfitOf,
  statBonusText,
  atMaxLevel,
  unlockedFor,
  unlockLevelOf,
  xpToNext,
} from "@heylets/world";
import type { BestiaryRecord } from "@heylets/world";
import { api, type Me, type StatKey } from "./api";
import { BestiaryPage, bestiaryNews } from "./Bestiary";
import { CatchBookPanel } from "./CatchBook";
import { useAct } from "./useAct";
import { PHONE_QUERY, useMedia } from "./useMedia";
import { retireWarning } from "./MainMenu";
import { MAIN_MENU_HASH } from "./OptionsMenu";
import { toOwned } from "./items";
import { blurb, label } from "./labels";
import { spriteDataUrl, withLook } from "./render/sprites";
import { NewsStar } from "./ui/NewsStar";
import "./book.css";

type Page = "stats" | "skills" | "bestiary";

type Hero = NonNullable<Me["character"]>;

/** The level the hero's class abilities and passives open at: their own, or every one open if the dev toolbox says so. */
export const openedLevel = (c: Pick<Hero, "level" | "dev_unlock_all">): number => unlockLevelOf(c.level, !!c.dev_unlock_all);

/**
 * Whether the logbook has something waiting: points to spend, a class ability slot left empty while
 * there is an opened ability to put in it, or a class ability or passive opened since the logbook was last
 * open here. Marks every way into the logbook.
 */
export function logbookNews(c: Hero): boolean {
  if (c.unspent_points > 0) return true;
  return abilitySlotOpen(c) || unlocksOf(c) > unlocksSeen(c);
}

/** How many class abilities and passive options the hero has opened. */
function unlocksOf(c: Hero): number {
  const level = openedLevel(c);
  const passives = PASSIVE_LEVELS.reduce((n, at, slot) => n + (level >= at ? passiveOptions(c.class_id, slot).length : 0), 0);
  return unlockedFor(c.class_id, level).length + passives;
}

// Kept in this browser, by hero (class and name: the sheet carries no id), as the bestiary's mark is.
const unlocksKey = (c: Hero) => `heylets.logbook.unlocks.${c.class_id}.${c.name}`;

/**
 * How many unlocks the logbook has shown this hero. A hero with nothing kept yet starts from what they have,
 * so heroes from before the mark existed don't all light up at once: the first read writes it.
 */
function unlocksSeen(c: Hero): number {
  try {
    const kept = localStorage.getItem(unlocksKey(c));
    if (kept !== null) return Number(kept) || 0;
    const now = unlocksOf(c);
    localStorage.setItem(unlocksKey(c), String(now));
    return now;
  } catch {
    // No storage (a private window): no mark for unlocks, only for points and empty slots.
    return Infinity;
  }
}

function markUnlocksSeen(c: Hero) {
  try {
    localStorage.setItem(unlocksKey(c), String(unlocksOf(c)));
  } catch {
    // No storage: nothing to clear.
  }
}

/** A class ability slot gives nothing while there is an opened ability not yet slotted. */
function abilitySlotOpen(c: Hero): boolean {
  const slotted = classAbilitiesOf(c.class_id, openedLevel(c), parseAbilityLoadout(c.ability_loadout));
  return slotted.length < Math.min(ABILITY_SLOTS, unlockedFor(c.class_id, openedLevel(c)).length);
}

/** The way into the logbook from another panel: "Assign skills and stats", with a star when something is waiting. */
export function LogbookButton({ hero, onOpen, wide = false }: { hero: Hero; onOpen(): void; /** Stretched across the panel it sits in. */ wide?: boolean }) {
  const news = logbookNews(hero);
  // Beside the bag's other buttons on a phone there is room for a word.
  const short = useMedia(PHONE_QUERY) && !wide;
  return (
    <button type="button" className={`small logbook-btn ${wide ? "wide" : ""}`} onClick={onOpen} title={news ? "Something to spend, pick or see in the logbook (L)" : "Open the logbook (L)"}>
      {short ? "Skills" : "Assign skills and stats"}{news && <NewsStar at="inline" />}
    </button>
  );
}

interface Props {
  me: Me;
  refresh(): Promise<unknown>;
  onClose(): void;
  /** Opened away from the Harbor: the hero cannot be re-rolled or leave the crew from here, and the class ability slots stay as they are (stat points can still be spent). The maps open it so. */
  onIsland?: boolean;
  /** The class ability slots and passives cannot be changed. Unless said, so on a map (`onIsland`) and not in the Harbor; the dev toolbox can open them on a map (ZoneDevState.slotsOnMap). */
  slotsLocked?: boolean;
}

export function Logbook({ me, refresh, onClose, onIsland = false, slotsLocked = onIsland }: Props) {
  const c = me.character!;
  const { busy, error, act } = useAct(refresh);
  /** Slots opened on a map by the dev toolbox: the server is told so, or it refuses (characters.ts setAbilitySlot). */
  const onMap = onIsland && !slotsLocked;
  const [page, setPage] = useState<Page>("stats");
  /** The right-hand page: on a phone, scrolled up to when a tab is picked. */
  const right = useRef<HTMLElement>(null);
  const [catches, setCatches] = useState(false);
  // The bestiary is fetched as the book opens, so its ribbon can say there is something new on it.
  const [beasts, setBeasts] = useState<BestiaryRecord[] | null>(null);
  const [beastsError, setBeastsError] = useState<string | null>(null);
  useEffect(() => {
    api.bestiary().then((b) => setBeasts(b.records), (e: Error) => setBeastsError(e.message));
  }, []);
  // Opening the book is seeing what has opened in it: the HUD's star for a new ability or passive goes.
  const unlocks = unlocksOf(c);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => markUnlocksSeen(c), [unlocks, c.class_id, c.name]);
  // Read as the ribbon is drawn: opening the page marks it seen, and the next draw finds it so.
  const beastNews = page !== "bestiary" && bestiaryNews(beasts, me.player.id);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && !catches && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose, catches]);

  const worn = useMemo(() => me.inventory.map(toOwned).filter((i) => i.equipped), [me.inventory]);
  const loadout = loadoutOf(worn);
  const cls = HERO_CLASSES.find((k) => k.id === c.class_id);
  // Today's pub meal counts beside the gear, as it does on the maps.
  const meal = mealBonus(c, Date.now());
  const fed = fedBy(c, Date.now());
  const total = (k: StatKey) => c[k] + (loadout.bonus[k] ?? 0) + (meal[k] ?? 0);
  const weapon = worn.find((i) => i.slot === "main_hand");
  const abilities = abilitiesFor(weapon?.ref);
  const slotted = parseAbilityLoadout(c.ability_loadout);
  const pool = poolFor(c.class_id);
  const equipped = classAbilitiesOf(c.class_id, openedLevel(c), slotted);
  const [pickSlot, setPickSlot] = useState<number | null>(null);
  /** An empty slot is marked while there is an opened ability left to put in it. */
  const slotOpen = abilitySlotOpen(c);
  /** The hero's own abilities that grow with each stat: their weapon's skills, then their slotted class abilities. */
  const grows = (k: StatKey): string[] => [...new Set([...abilities, ...equipped])].filter((id) => abilityStats(id).includes(k)).map((id) => label("ability", id));
  const next = xpToNext(c.level);

  return (
    <div className="overlay book-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="book" role="dialog" aria-label="Logbook">
        <button className="book-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
        {(["tl", "tr", "bl", "br"] as const).map((c) => <span key={c} className={`book-corner ${c}`} aria-hidden />)}
        <span className="book-marker" aria-hidden />

        <section className="book-page left">
          <h2>{c.name}</h2>
          <p className="book-sub">{c.title ? <>{c.title} · </> : null}{label("class", c.class_id)} · Level {c.level}</p>
          <div className="book-portrait"><img src={spriteDataUrl(c.class_id, withLook(outfitOf(worn), c.appearance), true)} alt="" /></div>
          <div className="book-xp" title={atMaxLevel(c.level) ? "As high as heroes go" : `${c.xp} of ${next} XP`}>
            <div style={{ width: `${atMaxLevel(c.level) ? 100 : (100 * c.xp) / next}%` }} />
            <span>{atMaxLevel(c.level) ? "Max level" : <>{c.xp} / {next} experience</>}</span>
          </div>
          {me.harborXp && (
            <p className="book-note" title="Gathering, the pub's tables, crafting, the Apothecary, the Smithy and crew projects each give a few XP. XP from the maps is not capped.">
              From Harbor pastimes today: {me.harborXp.cap - me.harborXp.left} of {me.harborXp.cap}.
            </p>
          )}
          <div className="book-tier" title="The highest tier of island you have helped clear">
            <span className="book-tier-name">Hero Tier</span>
            <span className="book-tier-n">{c.island_tier ?? 1}</span>
          </div>
          <p className="book-note book-tier-note">
            Clear islands of a higher tier to raise your Hero Tier. To count, be in the fight that clears the island. The shops stock gear of your Hero Tier.
          </p>
          {error && <p className="book-error">{error}</p>}
          {/* At the foot of the page, apart from the hero's figures: their class, and what they can do about the hero itself. */}
          <footer className="book-page-foot">
            {cls && <p className="book-note"><em>{cls.blurb}</em></p>}
            {!onIsland && (
              <p className="book-foot">
                <button className="book-link" disabled={busy} onClick={() => confirm(retireWarning(c.name)) && void act(() => {
                  // Off to the main menu, to choose another hero or make one.
                  location.hash = MAIN_MENU_HASH;
                  return api.retireHero(me.player.id);
                })}>Retire hero</button>
                <button className="book-link" disabled={busy} onClick={() => confirm("Leave this crew? You can rejoin with its invite code.") && void act(() => api.leaveCrew())}>Leave crew</button>
              </p>
            )}
          </footer>
        </section>

        <section className="book-page right" ref={right}>
          {page === "stats" && (
            <>
              <h3>Stats {c.unspent_points > 0 && <span className="book-new">{c.unspent_points} point{c.unspent_points > 1 ? "s" : ""} to spend</span>}</h3>
              {fed && <p className="book-note">Well fed on {label("pub", fed.id)}: {statBonusText(meal)} until the day turns.</p>}
              {STAT_KEYS.map((k) => (
                <div key={k} className="book-stat">
                  <strong>{STAT_LABEL[k]}</strong>
                  <span className="book-stat-n">{total(k)}{loadout.bonus[k] ? <small> (+{loadout.bonus[k]} gear)</small> : null}{meal[k] ? <small> (+{meal[k]} meal)</small> : null}</span>
                  {c.unspent_points > 0 && <button className="book-plus" disabled={busy} title={`Spend a point on ${STAT_LABEL[k]}`} onClick={() => act(() => api.spend(k))}>+</button>}
                  <p>{STAT_BLURB[k]}{grows(k).length > 0 && <> Your abilities that grow with it: {grows(k).join(", ")}.</>}</p>
                </div>
              ))}
            </>
          )}
          {page === "bestiary" && <BestiaryPage records={beasts} who={me.player.id} error={beastsError} />}
          {page === "skills" && (
            <>
              <h3>Skills</h3>
              <p className="book-note">{weapon ? <>What your <strong>{weapon.name}</strong> can do in a fight. A different weapon brings different skills.</> : "Nothing in hand: all you can do in a fight is punch. Put a weapon in your main hand for its skills."}</p>
              {abilities.map((id, i) => {
                const a = ABILITIES[id];
                return (
                  <div key={id} className="book-skill">
                    <span className="book-skill-n">{i + 1}</span>
                    <div>
                      <strong>{label("ability", id)}</strong>
                      {abilityStats(id).length > 0 && <small> {abilityStats(id).map((k) => STAT_LABEL[k]).join(", ")}</small>}
                      <p>{blurb("ability", id)}</p>
                    </div>
                  </div>
                );
              })}
              {pool.length > 0 && (
                <>
                  <h3>Class abilities</h3>
                  <p className="book-note">{slotsLocked ? "Your slots can only be changed in the Harbor." : <>Choose {ABILITY_SLOTS} from your class's abilities. They come with you on top of your weapon's skills. Change them in the Harbor.</>}</p>
                  <div className="book-slots">
                    {Array.from({ length: ABILITY_SLOTS }, (_, slot) => {
                      const id = slotted[slot];
                      // Something once slotted that has left the class's pool, or that their level no longer reaches: kept, but it does nothing.
                      const idle = !!id && !equipped.includes(id);
                      const entry = id ? pool.find((e) => e.id === id) : undefined;
                      return (
                        <button key={slot} className={`ability-slot ${pickSlot === slot ? "on" : ""} ${idle ? "idle" : ""}`} disabled={slotsLocked || busy} aria-pressed={pickSlot === slot} onClick={() => setPickSlot(pickSlot === slot ? null : slot)}>
                          <span className="book-skill-n">{slot + 1}</span>
                          {id ? <strong>{label("ability", id)}</strong> : <strong className="ability-empty">{slotsLocked ? "Empty" : "Empty - Click to pick an ability"}{slotOpen && <i className="news-diamond" aria-label="an ability to put here" />}</strong>}
                          {id && <small>{!idle ? blurb("ability", id) : entry ? `Opens at level ${entry.level}: does nothing until then.` : "No longer one of your class's abilities: does nothing."}</small>}
                        </button>
                      );
                    })}
                  </div>
                  {pickSlot !== null && (
                    <div className="book-pool">
                      {pool.map((e) => {
                        const locked = openedLevel(c) < e.level;
                        return (
                          <button key={e.id} className="book-pool-item" disabled={locked || busy} onClick={() => act(() => api.setAbility(pickSlot, e.id, onMap)).then(() => setPickSlot(null))}>
                            <strong>{label("ability", e.id)}</strong>
                            <small>{locked ? `Opens at level ${e.level}` : blurb("ability", e.id)}</small>
                          </button>
                        );
                      })}
                      {slotted[pickSlot] && <button className="book-pool-item" disabled={busy} onClick={() => act(() => api.setAbility(pickSlot, null, onMap)).then(() => setPickSlot(null))}><strong>Empty this slot</strong></button>}
                    </div>
                  )}
                </>
              )}
              <ClassPassives hero={c} locked={slotsLocked} busy={busy} pick={(slot, id) => act(() => api.setPassive(slot, id, onMap))} />
              {cls?.passive && <div className="book-skill"><span className="book-skill-n">✦</span><div><strong>Passive</strong><small> always on</small><p>{cls.passive}</p></div></div>}
            </>
          )}
        </section>

        <nav className="book-ribbons" aria-label="Pages">
          {([["stats", "Stats", c.unspent_points > 0], ["skills", "Skills", slotOpen], ["bestiary", "Bestiary", beastNews]] as const).map(([id, name, news]) => (
            <button key={id} className={`ribbon ${id} ${page === id ? "on" : ""}`} aria-pressed={page === id} onClick={() => {
              setPage(id);
              // On a phone the pages are one sheet, the tabs' page under the first: brought up to them.
              if (matchMedia(PHONE_QUERY).matches) requestAnimationFrame(() => right.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
            }}>
              {name}{news && <i aria-label="something waiting" />}
            </button>
          ))}
          {!onIsland && <button className="ribbon catch" title="Every kind you have caught, page by page" onClick={() => setCatches(true)}>Catch Book</button>}
        </nav>
      </div>
      {catches && <CatchBookPanel onClose={() => setCatches(false)} />}
    </div>
  );
}

/**
 * The class passives: a row for each level they open at, with that level's options side by side and the one held
 * marked. Until a pick is made the first is held. Picked in the Harbor only; nothing shows for a class with none yet.
 */
function ClassPassives({ hero: c, locked: slotsLocked, busy, pick }: { hero: Hero; locked: boolean; busy: boolean; pick(slot: number, id: string): unknown }) {
  const options = PASSIVE_LEVELS.map((_, slot) => passiveOptions(c.class_id, slot));
  if (options.every((o) => o.length === 0)) return null;
  const held = passiveSlotsOf(c.class_id, openedLevel(c), parsePassiveLoadout(c.passive_loadout));
  return (
    <>
      <h3>Class passives</h3>
      <p className="book-note">{slotsLocked ? "Your passives can only be changed in the Harbor." : "At each of these levels you hold one of its passives. Swap between them in the Harbor."}</p>
      <div className="book-passives">
        {PASSIVE_LEVELS.map((level, slot) => {
          if (options[slot].length === 0) return null;
          const locked = openedLevel(c) < level;
          return (
            <div key={level} className={`book-passive-row ${locked ? "locked" : ""}`}>
              <span className="book-passive-level">Level {level}</span>
              <div className="book-passive-options">
                {options[slot].map((e) => {
                  const def = passiveDef(e.id);
                  const on = held[slot] === e.id;
                  return (
                    <button key={e.id} className={`book-pool-item book-passive ${on ? "on" : ""}`} disabled={locked || slotsLocked || busy || on} aria-pressed={on} onClick={() => pick(slot, e.id)}>
                      <strong>{def?.name ?? e.id}</strong>
                      <small>{def?.blurb}</small>
                    </button>
                  );
                })}
              </div>
              {locked && <small className="book-passive-lock">Opens at level {level}</small>}
            </div>
          );
        })}
      </div>
    </>
  );
}
