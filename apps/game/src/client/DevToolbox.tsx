// The dev toolbox: a small spanner at the foot of the camera's buttons on the
// right edge of a map (in the bottom-right corner where there is none), there
// only on a development deployment (the worker's ENVIRONMENT is "dev":
// local and staging; see devTools.ts). It opens a window docked down the left
// side of the screen, top to bottom, and no wider than leaves the bottom bar
// and the turn bar over it clear (dockWidth), in the fight
// interface's timber (the combat log's: zone/fight.css): its name, its tabs
// and its close and minimize buttons stay put at the top, and only the tab
// under them scrolls. Minimized, it is that top alone. It has a tab for each
// kind of tool:
//
//   Audio/visual  open the model preview, a stage for trying any figure's
//                 animations (FigureLab.tsx), or the sound lab, every sound
//                 in the game to search and play (SoundLab.tsx), or (local dev only)
//                 go to the fight UI lab (zone/FightUiLab.tsx) or the
//                 wardrobe lab (WardrobeLab.tsx); hold the time of day and the
//                 weather where you want them, and see what the audio engine
//                 is doing. Your own tab only.
//   Characters/Items  set your hero's level (or the whole party's); add gold to your hero's purse, or take it away; put a
//                 chosen piece of gear, or some of a material, in your
//                 hero's pack, or take a material away.
//   Maps/combat   make a zone (a map to walk and fight on) and walk into it;
//                 while one is on screen, place enemies, paint the ground and
//                 the rest (zone/MapsTab.tsx).
//   Animations    every ability's own animation and every condition's own look, to play on demand in the fight on
//                 screen (zone/AnimationsTab.tsx).
//   Metrics       open the combat metrics: every fight played, by the commit
//                 it was played on, added up by class, enemy kind and
//                 ability, to look at and export (metrics/MetricsPage.tsx).
//
// Gold and items are changed on the server (server/dev.ts), which refuses
// outside a development deployment. They are your own hero's alone.
//
// T opens it in full (from shut or minimized), and shuts it when it is open.
//
// Open or shut, minimized or not, and the tab it was on, it stays that way
// from view to view and across a reload.

import { Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GEAR_BASES, HERO_CLASSES, MAX_LEVEL, RARITIES, RESOURCE_KINDS, SLOTS, SLOT_LABEL, WEAPONS, slotOfRef, type Rarity, type ResourceKind, type Slot } from "@heylets/world";
import { api, type Me } from "./api";
import { SkyControls, SoundReadout } from "./audio/SoundButton";
import { itemName, label } from "./labels";
import { PixelIcon } from "./PixelIcon";
import { BLOCKY_KEY } from "./render/figures";
import { DevSection } from "./DevSection";
import { WRENCH } from "./ui/menuIcons";
import { AnimationsTab } from "./zone/AnimationsTab";
import { MapsTab } from "./zone/MapsTab";

/** Loaded only when it is opened: it is a dev tool, and no part of the game. */
const FigureLab = lazy(() => import("./FigureLab"));
const SoundLab = lazy(() => import("./SoundLab"));
const MetricsPage = lazy(() => import("./metrics/MetricsPage"));

const OPEN_KEY = "gq.dev.readout";
const TAB_KEY = "gq.dev.tab";
const FOLDED_KEY = "gq.dev.folded";
const TABS = [
  ["av", "Audio/visual"],
  ["items", "Characters/Items"],
  ["maps", "Maps/combat"],
  ["anim", "Animations"],
  ["metrics", "Metrics"],
] as const;
type Tab = (typeof TABS)[number][0];

/** Tabs there once were, and where what was on them is now. */
const FORMER_TABS: Record<string, Tab> = { gold: "items", sky: "av", figures: "av" };

const recall = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Blocked storage: it stays as it is until the page is closed.
  }
};

/**
 * The camera's column of buttons on the map on screen (render/WorldRenderer.ts builds it, outside React), so the
 * spanner can sit in it. `column` is null on a screen with no map, and on a desktop, where the column is hidden
 * (render/camera.css): a window's view in a hut is drawn by a renderer of its own, with a column nobody sees, so only
 * one that is laid out counts. `onMap` says a map is up all the same, for the spanner to go to the top-left corner.
 */
function useCameraColumn(): { column: HTMLElement | null; onMap: boolean } {
  const [column, setColumn] = useState<HTMLElement | null>(null);
  const [onMap, setOnMap] = useState(false);
  useEffect(() => {
    const find = () => {
      const all = [...document.querySelectorAll<HTMLElement>(".camera-rotate")];
      const shown = all.filter((el) => el.getClientRects().length > 0);
      const next = shown[shown.length - 1] ?? null;
      setColumn((prev) => (prev === next ? prev : next));
      setOnMap(all.length > 0);
    };
    find();
    // Looked for again once a frame at most, however much of the page changes in it.
    let frame = 0;
    const watch = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), find()));
    });
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);
  return { column, onMap };
}

/** The panel in the top-left corner of a map: a walk-in place's name and buttons, or a voyage's bar. */
const CORNER_PANEL = ".top-bar > :first-child, .voyage-bar > :first-child";
const SPANNER_GAP = 6;

/**
 * Where the spanner sits on a map with no camera column: just below the corner's panel, at its left edge, measured on
 * the screen (the panel's height changes with its name and the UI scale), looked at twice a second and on resizing.
 * Null: no panel on screen, so the spanner keeps the corner itself.
 */
function useBelowCornerPanel(on: boolean): { top: number; left: number } | null {
  const [at, setAt] = useState<{ top: number; left: number } | null>(null);
  useEffect(() => {
    if (!on) return setAt(null);
    const measure = () => {
      const r = [...document.querySelectorAll<HTMLElement>(CORNER_PANEL)].map((el) => el.getBoundingClientRect()).find((b) => b.width > 0);
      const next = r ? { top: Math.round(r.bottom + SPANNER_GAP), left: Math.round(r.left) } : null;
      setAt((prev) => (prev?.top === next?.top && prev?.left === next?.left ? prev : next));
    };
    measure();
    const timer = setInterval(measure, 500);
    addEventListener("resize", measure);
    return () => {
      clearInterval(timer);
      removeEventListener("resize", measure);
    };
  }, [on]);
  return at;
}

/** The bottom bar and the turn bar over it: the toolbox stays to the left of both. */
const BARS = ".hud.full .hud-rack, .fight-turn-bar";
/** The toolbox's widest, and the gap it keeps from the bars. */
const DOCK_MAX = 500;
const DOCK_GAP = 10;

/**
 * How wide the docked toolbox may be: DOCK_MAX, or less where the bars on screen come nearer the left edge than
 * that. Measured on the screen (the toolbox is outside the views the UI scale zooms), looked at again twice a
 * second and on resizing, as the bars come and go with fights. Null: as wide as it likes.
 */
function useDockWidth(): number | null {
  const [width, setWidth] = useState<number | null>(null);
  useEffect(() => {
    const measure = () => {
      const lefts = [...document.querySelectorAll<HTMLElement>(BARS)].map((el) => el.getBoundingClientRect()).filter((r) => r.width > 0).map((r) => r.left);
      const room = lefts.length > 0 ? Math.floor(Math.min(...lefts)) - 8 - DOCK_GAP : null;
      const next = room === null || room >= DOCK_MAX ? null : Math.max(260, room);
      setWidth((prev) => (prev === next ? prev : next));
    };
    measure();
    const timer = setInterval(measure, 500);
    addEventListener("resize", measure);
    return () => {
      clearInterval(timer);
      removeEventListener("resize", measure);
    };
  }, []);
  return width;
}

export function DevToolbox({ me, refresh }: { me: Me; refresh(): Promise<void> }) {
  const { column, onMap } = useCameraColumn();
  const [open, setOpen] = useState(() => recall(OPEN_KEY) === "1");
  // (Gold, Sky & sound and Figures had tabs of their own once: they are on Items and Audio/visual now.)
  const [tab, setTab] = useState<Tab>(() => TABS.find(([id]) => id === (FORMER_TABS[recall(TAB_KEY) ?? ""] ?? recall(TAB_KEY)))?.[0] ?? "av");
  const [lab, setLab] = useState(false);
  const [soundLab, setSoundLab] = useState(false);
  const [metrics, setMetrics] = useState(false);
  // The old box people had a switch here once; with it gone, nobody is left stuck with them (from the next reload).
  useEffect(() => {
    if (recall(BLOCKY_KEY) === "1") remember(BLOCKY_KEY, null);
  }, []);
  const width = useDockWidth();
  const [folded, setFolded] = useState(() => recall(FOLDED_KEY) === "1");
  const fold = (on: boolean) => {
    remember(FOLDED_KEY, on ? "1" : null);
    setFolded(on);
  };
  // T: open in full, from shut or minimized; open, shut. Not while typing, or with a modifier held.
  const shown = open && !folded;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "t" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const at = e.target as HTMLElement | null;
      if (at?.closest?.("input, textarea, select, [contenteditable]")) return;
      e.preventDefault();
      if (shown) return show(false);
      fold(false);
      show(true);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [shown]);
  const show = (on: boolean) => {
    remember(OPEN_KEY, on ? "1" : null);
    setOpen(on);
  };
  const pick = (id: Tab) => {
    remember(TAB_KEY, id);
    setTab(id);
  };
  const below = useBelowCornerPanel(!column && onMap);
  // The spanner is zoomed by the UI scale (sound.css), so its own top and left are in zoomed pixels.
  const zoomed = (px: number) => `calc(${px}px / var(--ui-z, 1))`;
  const spanner = (
    <button type="button" className={`dev-corner ${column ? "in-column" : onMap ? "on-map" : ""} ${open ? "selected" : ""}`} style={!column && below ? { top: zoomed(below.top), left: zoomed(below.left) } : undefined} title="Dev toolbox (T)" aria-label="Dev toolbox" aria-keyshortcuts="T" aria-pressed={open} onClick={() => show(!open)}>
      <PixelIcon rows={WRENCH} size={column ? 18 : 14} />
    </button>
  );
  return (
    <>
      {column ? createPortal(spanner, column) : spanner}
      {open && (
        <aside className={`dev-dock timber ${folded ? "folded" : ""}`} role="dialog" aria-label="Dev toolbox" style={width ? { width } : undefined}>
          {/* Stays put while the tab under it scrolls. */}
          <div className="dev-dock-top timber-head">
            <strong className="dev-dock-title">Dev toolbox</strong>
            {/* Minimized, the name and the two buttons are all there is. */}
            {folded ? <span className="dev-dock-gap" /> : (
              <div className="dev-tabs" role="tablist" aria-label="Dev tools">
                {TABS.map(([id, name]) => (
                  <button key={id} role="tab" aria-selected={tab === id} className={`small ${tab === id ? "selected" : ""}`} onClick={() => (pick(id), fold(false))}>
                    {name}
                  </button>
                ))}
              </div>
            )}
            <button className="dev-dock-btn" aria-expanded={!folded} aria-label={folded ? "Show the dev toolbox" : "Minimize the dev toolbox"} title={folded ? "Show" : "Minimize"} onClick={() => fold(!folded)}>
              {folded ? "+" : "–"}
            </button>
            <button className="dev-dock-btn" aria-label="Close" title="Close" onClick={() => show(false)}>×</button>
          </div>
          {!folded && (
            <div className="dev-dock-body">
          {tab === "av" && (
            <div className="dev-seed">
              <DevSection id="av.models" title="Model preview" open>
                <p className="muted">A stage for any hero, townsperson or enemy: walk, strike, shoot, sit, row, slowed or a frame at a time.</p>
                <div className="dev-row">
                  <button className="small primary" onClick={() => setLab(true)}>Open the model preview</button>
                </div>
              </DevSection>
              {/* The lab is built into local dev alone (App.tsx), not staging, where this toolbox is too. */}
              {import.meta.env.DEV && (
                <DevSection id="av.fightui" title="Fight interface" open>
                  <p className="muted">The turn bar, turn order, combat log, roll card and loot window with made-up data, and a button for each state they can be in.</p>
                  <div className="dev-row">
                    <button className="small primary" onClick={() => (location.hash = "#lab/fightui")}>Open the fight UI lab</button>
                  </div>
                </DevSection>
              )}
              {/* Like the fight UI lab, built into local dev alone (App.tsx). */}
              {import.meta.env.DEV && (
                <DevSection id="av.wardrobe" title="Wardrobe" open>
                  <p className="muted">Every armor and trinket piece on a hero beside its icons, slot by slot, to hold each look up against its name.</p>
                  <div className="dev-row">
                    <button className="small primary" onClick={() => (location.hash = "#lab/wardrobe")}>Open the wardrobe lab</button>
                  </div>
                </DevSection>
              )}
              <DevSection id="av.sound" title="Sound" open>
                <p className="muted">Every sound in the game, to search and play at will: each event as the game plays it, each of its takes, and all the music and atmosphere.</p>
                <div className="dev-row">
                  <button className="small primary" onClick={() => setSoundLab(true)}>Open the sound lab</button>
                </div>
                <SoundReadout />
              </DevSection>
              <DevSection id="av.sky" title="Sky" open>
                <SkyControls />
              </DevSection>
            </div>
          )}
          {tab === "metrics" && (
            <div className="dev-seed">
              <DevSection id="metrics.combat" title="Combat metrics" open>
                <p className="muted">
                  Every fight is kept when it ends, tagged with the commit the server was running: each hero's and enemy's damage by ability, hits and
                  misses both ways, crits, saves, healing, shields, kills and turns. Look at them by commit, class, enemy kind and ability, and export them.
                </p>
                <div className="dev-row">
                  <button className="small primary" onClick={() => setMetrics(true)}>Open combat metrics</button>
                </div>
              </DevSection>
            </div>
          )}
          {tab === "anim" && <AnimationsTab />}
          {tab === "maps" && (me.character?.status === "active" ? <MapsTab /> : <p className="muted">Create a character first: there is no hero to walk in.</p>)}
          {tab === "items" && <Seeding key="items" me={me} refresh={refresh}>{(seed) => (
            <>
              <h4>Level</h4>
              <LevelSeed me={me} seed={seed} />
              <h4>Gold</h4>
              <GoldSeed me={me} seed={seed} />
              <ItemSeed me={me} seed={seed} />
            </>
          )}</Seeding>}
            </div>
          )}
        </aside>
      )}
      {lab && (
        <Suspense fallback={null}>
          <FigureLab me={me} onClose={() => setLab(false)} />
        </Suspense>
      )}
      {soundLab && (
        <Suspense fallback={null}>
          <SoundLab onClose={() => setSoundLab(false)} />
        </Suspense>
      )}
      {metrics && (
        <Suspense fallback={null}>
          <MetricsPage onClose={() => setMetrics(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Run one seeding call, then read the hero again so the bar and the bag show it. `said` turns the answer into a line. */
type Seed = <T>(call: () => Promise<T>, said: (result: T) => string) => void;

/** A seeding tab: its controls, and under them what the last press did, or why it did nothing. It needs a hero to give things to. */
function Seeding({ me, refresh, children }: { me: Me; refresh(): Promise<void>; children(seed: Seed): ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; bad?: boolean } | null>(null);
  if (me.character?.status !== "active") return <p className="muted">Create a character first: there is no hero to give things to yet.</p>;
  const seed: Seed = (call, line) => {
    setBusy(true);
    call()
      .then(async (result) => {
        await refresh();
        setSaid({ text: line(result) });
      })
      .catch((err: Error) => setSaid({ text: err.message, bad: true }))
      .finally(() => setBusy(false));
  };
  return (
    <fieldset className="dev-seed" disabled={busy}>
      {children(seed)}
      <p className={`dev-said ${said?.bad ? "bad" : "muted"}`} role="status">
        {said?.text}
      </p>
    </fieldset>
  );
}

const count = (n: number) => n.toLocaleString("en");
/** A whole number above nothing from a field, or null if it is not one. */
const wholeOf = (text: string) => (/^\d+$/.test(text.trim()) && Number(text) > 0 ? Number(text) : null);

/**
 * Take the hero straight to a level, or every hero in their party with them. Up, as levelling would (their class stat
 * and free points for each level); down, those taken back off (or their stats reset, if they placed more free points
 * than the level gives). XP starts the level over. A map they are on reads them again, though not in a fight.
 */
function LevelSeed({ me, seed }: { me: Me; seed: Seed }) {
  const c = me.character!;
  const [level, setLevel] = useState(String(c.level));
  const n = wholeOf(level);
  const ok = n !== null && n <= MAX_LEVEL;
  const set = (party: boolean) =>
    seed(() => api.devLevel(n!, party), (r) => `${r.heroes.map((h) => h.name).join(", ")} ${r.heroes.length === 1 ? "is" : "are"} now level ${r.heroes[0]?.level ?? n}.`);
  return (
    <>
      <p>
        {c.name} is level <strong>{c.level}</strong>.
      </p>
      <div className="dev-row">
        <input type="number" min={1} max={MAX_LEVEL} value={level} aria-label="Level" onChange={(e) => setLevel(e.target.value)} />
        <button className="small primary" disabled={!ok} onClick={() => set(false)}>
          Set
        </button>
        <button className="small" disabled={!ok} onClick={() => set(true)} title="This hero and every hero in their party">
          Set whole party
        </button>
      </div>
      <label className="dev-row" title="Every class ability and passive can be slotted and works in fights, whatever this hero's level. Turned off, what their level does not reach stays slotted but does nothing. This hero alone.">
        <input
          type="checkbox"
          checked={!!c.dev_unlock_all}
          onChange={(e) => {
            const on = e.target.checked;
            seed(() => api.devUnlockAll(on), () => (on ? `Every class ability and passive is open to ${c.name}.` : `${c.name}'s class abilities and passives open by level again.`));
          }}
        />{" "}
        Every class ability and passive open, whatever the level
      </label>
    </>
  );
}

function GoldSeed({ me, seed }: { me: Me; seed: Seed }) {
  const c = me.character!;
  const [amount, setAmount] = useState("1000");
  const n = wholeOf(amount);
  const give = (by: number) => seed(() => api.devGold(by), (r) => `${by > 0 ? "Added" : "Took"} ${count(Math.abs(by))} gold. The purse holds ${count(r.gold)}.`);
  return (
    <>
      <p>
        {c.name} has <strong>{count(c.gold)}</strong> gold.
      </p>
      <div className="dev-row">
        <input type="number" min={1} step={100} value={amount} aria-label="Gold" onChange={(e) => setAmount(e.target.value)} />
        <button className="small primary" disabled={!n} onClick={() => give(n!)}>
          Add
        </button>
        <button className="small" disabled={!n || c.gold === 0} onClick={() => give(-Math.min(n!, c.gold))}>
          Take
        </button>
      </div>
      <div className="dev-row">
        {[100, 1000, 10_000, 100_000].map((by) => (
          <button key={by} className="small" onClick={() => give(by)}>
            +{count(by)}
          </button>
        ))}
      </div>
    </>
  );
}

/** Every piece of gear there is, grouped for the picker: each class's weapons, then the armor and trinkets slot by slot. */
const GEAR_GROUPS: ({ classId: string; refs: string[] } | { slot: Slot; refs: string[] })[] = [
  ...HERO_CLASSES.map((c) => ({ classId: c.id, refs: Object.values(WEAPONS).filter((w) => w.classId === c.id).map((w) => w.id) })),
  ...SLOTS.filter((s) => s !== "main_hand").map((slot) => ({ slot, refs: GEAR_BASES.filter((b) => slotOfRef(b.ref) === slot).map((b) => b.ref) })),
].filter((g) => g.refs.length > 0);

function ItemSeed({ me, seed }: { me: Me; seed: Seed }) {
  const c = me.character!;
  // The hero's own first weapon to start with, so the first press gives something they can use.
  const [ref, setRef] = useState(() => HERO_CLASSES.find((h) => h.id === c.class_id)?.weapons[0] ?? GEAR_GROUPS[0].refs[0]);
  const [rarity, setRarity] = useState<Rarity>("rare");
  const [level, setLevel] = useState(String(c.level));
  const [kind, setKind] = useState<ResourceKind>("wood");
  const [qty, setQty] = useState("10");
  const lv = wholeOf(level);
  const n = wholeOf(qty);
  const held = me.materials?.[kind] ?? 0;
  const material = label("resource", kind).toLowerCase();
  const giveMaterial = (by: number) => seed(() => api.devMaterial(kind, by), (r) => `${by > 0 ? "Added" : "Took"} ${count(Math.abs(by))} ${material}. The pack holds ${count(r.qty)}.`);
  return (
    <>
      {me.carry && (
        <p className="muted">
          Pack: {me.carry.carried} of {me.carry.limit} squares filled.
        </p>
      )}
      <h4>Gear</h4>
      <div className="dev-row">
        <select value={ref} aria-label="Gear" onChange={(e) => setRef(e.target.value)}>
          {GEAR_GROUPS.map((g) =>
            "classId" in g ? (
              <optgroup key={g.classId} label={`${label("class", g.classId)}${g.classId === c.class_id ? " (your class)" : ""}`}>
                {g.refs.map((r) => (
                  <option key={r} value={r}>
                    {label("weapon", r)}
                  </option>
                ))}
              </optgroup>
            ) : (
              <optgroup key={g.slot} label={SLOT_LABEL[g.slot]}>
                {g.refs.map((r) => (
                  <option key={r} value={r}>
                    {label("gear", r)}
                  </option>
                ))}
              </optgroup>
            ),
          )}
        </select>
      </div>
      <div className="dev-row">
        <select value={rarity} aria-label="Rarity" onChange={(e) => setRarity(e.target.value as Rarity)}>
          {RARITIES.map((r) => (
            <option key={r} value={r}>
              {r[0].toUpperCase() + r.slice(1)}
            </option>
          ))}
        </select>
        <label>
          Level <input type="number" min={1} max={50} value={level} onChange={(e) => setLevel(e.target.value)} />
        </label>
        <button className="small primary" disabled={!lv} onClick={() => seed(() => api.devGear(ref, rarity, lv!), (r) => `${itemName(r.item)} is in the pack.`)}>
          Add to pack
        </button>
      </div>
      <h4>Materials</h4>
      <div className="dev-row">
        <select value={kind} aria-label="Material" onChange={(e) => setKind(e.target.value as ResourceKind)}>
          {RESOURCE_KINDS.map((k) => (
            <option key={k} value={k}>
              {label("resource", k)}
            </option>
          ))}
        </select>
        <input type="number" min={1} value={qty} aria-label="How many" onChange={(e) => setQty(e.target.value)} />
        <button className="small primary" disabled={!n} onClick={() => giveMaterial(n!)}>
          Add
        </button>
        <button className="small" disabled={!n || held === 0} onClick={() => giveMaterial(-Math.min(n!, held))}>
          Take
        </button>
        <span className="muted">{count(held)} in the pack</span>
      </div>
    </>
  );
}
