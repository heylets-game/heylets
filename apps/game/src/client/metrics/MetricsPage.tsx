// The combat metrics page: every fight kept (server/metrics.ts), by the commit it was played on, added up by hero
// class, enemy kind and ability, to see how the numbers play. Opened from the dev toolbox's Metrics tab
// (DevToolbox.tsx), so it is there only on a development deployment, and loaded only when it is opened.
//
// Down the left, the commits fights were kept on: pick one or several (the one running now is marked). Along the top,
// what to count (fights with dev switches on, on uncommitted code, how they ended, the map's level) and how to put
// units together (by class or kind, with level, or each hero by name; each commit apart, to set them side by side).
// The tabs are the tables: heroes, their abilities, enemies, theirs, and the fights one by one. A column header sorts
// by it, and says what it is when hovered.
//
// Export: the fights as they were kept (JSON), one row a unit a fight or a unit's ability a fight (CSV, for a
// spreadsheet), or the table on screen (CSV). All of them take the filters as they stand.

import { useEffect, useMemo, useState } from "react";
import type { CommitRow } from "../../server/metrics";
import { api } from "../api";
import { label } from "../labels";
import {
  ABILITY_COLUMNS, DEFAULT_FILTERS, GROUP_COLUMNS, OUTCOMES, abilitiesCsv, format, groupAbilities, groupUnits, keep, rankOf, rankText, seenOf, tableCsv, unitsCsv,
  type AbilityRow, type Column, type Filters, type FightRow, type Group, type Grouping,
} from "./aggregate";
import "./metrics.css";

type View = "heroes" | "heroAbilities" | "enemies" | "enemyAbilities" | "fights";
const VIEWS: [View, string][] = [
  ["heroes", "Heroes"],
  ["heroAbilities", "Hero abilities"],
  ["enemies", "Enemies"],
  ["enemyAbilities", "Enemy abilities"],
  ["fights", "Fights"],
];
const GROUPINGS: [Grouping, string][] = [
  ["class", "Class / kind"],
  ["classLevel", "… and level or tier"],
  ["unit", "Each hero"],
];

interface Running {
  sha: string;
  branch: string | null;
  dirty: boolean;
}

/** A class's name for a hero, a kind's for an enemy (or a creature a hero called in). */
const nameOf = (side: string, kind: string): string => {
  if (side === "hero") {
    const cls = label("class", kind);
    if (cls !== kind) return cls;
  }
  return label("enemy", kind);
};

function download(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const short = (sha: string) => (sha === "nogit" ? "nogit" : sha.slice(0, 7));
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });

/** A column of names before a table's figures. `stick`: it stays in view as the figures scroll sideways (the first lead column when none says so). */
interface Lead<R> {
  label: string;
  value: (r: R) => string;
  title?: (r: R) => string;
  stick?: boolean;
}

/** Which of a table's lead columns stays in view: the one that says so, else the first. */
const stuckLead = <R,>(lead: Lead<R>[]): Lead<R> | undefined => lead.find((l) => l.stick) ?? lead[0];

/** A table sorted by a column (clicked again: the other way), with the group's name in the lead columns. */
function SortTable<R>({ rows, columns, lead, rowKey }: { rows: R[]; columns: Column<R>[]; lead: Lead<R>[]; rowKey: (r: R) => string }) {
  const stuck = stuckLead(lead);
  const [sort, setSort] = useState<{ id: string; desc: boolean } | null>(null);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.id === sort.id);
    if (!col) return rows;
    return [...rows].sort((a, b) => {
      const [x, y] = [col.value(a), col.value(b)];
      if (x === null) return y === null ? 0 : 1;
      if (y === null) return -1;
      return sort.desc ? y - x : x - y;
    });
  }, [rows, columns, sort]);
  if (rows.length === 0) return <p className="muted metrics-none">Nothing to show: no fights kept here with these filters.</p>;
  return (
    <table className="metrics-table">
      <thead>
        <tr>
          {lead.map((l) => (
            <th key={l.label} className={l === stuck ? "lead stick" : "lead"}>{l.label}</th>
          ))}
          {columns.map((c) => (
            <th key={c.id} title={c.title} aria-sort={sort?.id === c.id ? (sort.desc ? "descending" : "ascending") : undefined}>
              <button type="button" onClick={() => setSort((s) => ({ id: c.id, desc: s?.id === c.id ? !s.desc : true }))}>
                {c.label}
                {sort?.id === c.id ? (sort.desc ? " ▾" : " ▴") : ""}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={rowKey(r)}>
            {lead.map((l) => (
              <td key={l.label} className={l === stuck ? "lead stick" : "lead"} title={l.title?.(r)}>{l.value(r)}</td>
            ))}
            {columns.map((c) => (
              <td key={c.id}>{format(c.value(r), c.fmt)}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const GROUP_LEAD: Lead<Group>[] = [{ label: "Who", value: (g) => g.label }];
// The ability's name stays in view, not whose it is: many rows share a unit, and the ability is what each row is about.
const ABILITY_LEAD: Lead<AbilityRow>[] = [
  { label: "Who", value: (r: AbilityRow) => r.groupLabel },
  { label: "Ability", value: (r: AbilityRow) => r.label, title: (r: AbilityRow) => r.key, stick: true },
  { label: "Puts on", value: (r: AbilityRow) => Object.entries(r.a.conditions).map(([k, n]) => `${label("effect", k)} ×${n}`).join(", ") },
];

function FightList({ rows }: { rows: FightRow[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (rows.length === 0) return <p className="muted metrics-none">Nothing to show: no fights kept here with these filters.</p>;
  return (
    <table className="metrics-table metrics-fights">
      <thead>
        <tr>
          <th className="lead stick">Ended</th>
          <th>Commit</th>
          <th>Outcome</th>
          <th>Rounds</th>
          <th>Map tier</th>
          <th>Heroes</th>
          <th>Enemies</th>
          <th>Switches</th>
        </tr>
      </thead>
      <tbody>
        {rows.flatMap((f) => [
          <tr key={f.id} className={`metrics-fight ${open === f.id ? "open" : ""}`} onClick={() => setOpen(open === f.id ? null : f.id)}>
            <td className="lead stick">{when(f.recordedAt)}</td>
            <td title={f.commit}>{short(f.commit)}{f.dirty ? "*" : ""}</td>
            <td>{f.outcome}</td>
            <td>{f.rounds}</td>
            <td>{f.level}</td>
            <td>{f.record.units.filter((u) => u.side === "hero" && !u.summonedBy).map((u) => `${u.name} (${nameOf("hero", u.kind)} ${u.level})`).join(", ")}</td>
            <td>{summarize(f.record.units.filter((u) => u.side === "enemy").map((u) => `${nameOf("enemy", u.kind)} T${rankOf(u)}`))}</td>
            <td>{f.flags.join(", ")}</td>
          </tr>,
          open === f.id && (
            <tr key={`${f.id}-units`} className="metrics-fight-units">
              <td colSpan={8}>
                <FightUnits fight={f} />
              </td>
            </tr>
          ),
        ])}
      </tbody>
    </table>
  );
}

/** "Bandit 3 ×2, Wolf 2" */
function summarize(names: string[]): string {
  const count = new Map<string, number>();
  for (const n of names) count.set(n, (count.get(n) ?? 0) + 1);
  return [...count].map(([n, k]) => (k > 1 ? `${n} ×${k}` : n)).join(", ");
}

/** One fight, each unit in it a row. */
function FightUnits({ fight }: { fight: FightRow }) {
  return (
    <table className="metrics-table metrics-inner">
      <thead>
        <tr>
          {["Unit", "Level / tier", "HP", "Dealt", "Taken", "Shield took", "Healed", "Shield given", "Attacks hit", "Weak hits", "Crits", "Saves made", "Kills", "Turns", "Down in round", "What it used"].map((h, i) => (
            <th key={h} className={i === 0 ? "stick" : undefined}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {fight.record.units.map((u) => (
          <tr key={u.id} className={u.side}>
            <td className="stick">{u.side === "hero" && !u.summonedBy ? `${u.name} (${nameOf("hero", u.kind)})` : nameOf(u.side, u.kind)}</td>
            <td>{rankText(u)}</td>
            <td>{`${u.endHp}/${u.maxHp} (low ${u.lowestHp})`}</td>
            <td>{u.dealt}</td>
            <td>{u.taken}</td>
            <td>{u.absorbed}</td>
            <td>{u.healingDone}</td>
            <td>{u.shieldingDone}</td>
            <td>{`${u.attack.hit}/${u.attack.made}`}</td>
            <td>{u.attack.weak ?? ""}</td>
            <td>{u.attack.crit}</td>
            <td>{`${u.saves.passed}/${u.saves.rolled}`}</td>
            <td>{u.kills}</td>
            <td>{u.turns}</td>
            <td>{u.downRound ?? ""}</td>
            <td>{Object.values(u.abilities).filter((a) => a.uses > 0).map((a) => `${a.name} ×${a.uses}${a.damage ? ` (${a.damage})` : ""}`).join(", ")}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function MetricsPage({ onClose }: { onClose(): void }) {
  const [running, setRunning] = useState<Running | null>(null);
  const [commits, setCommits] = useState<CommitRow[] | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [fights, setFights] = useState<FightRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [view, setView] = useState<View>("heroes");
  const [grouping, setGrouping] = useState<Grouping>("class");
  const [stamp, setStamp] = useState(0);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [onClose]);

  // The commits, and (the first time) which to show: the one running now if it has fights, else the latest played.
  useEffect(() => {
    let live = true;
    api.devMetricsCommits()
      .then((r) => {
        if (!live) return;
        setRunning(r.running);
        setCommits(r.commits);
        setPicked((p) => (p.length > 0 ? p : r.commits.some((c) => c.commit === r.running.sha) ? [r.running.sha] : r.commits.slice(0, 1).map((c) => c.commit)));
      })
      .catch((err: Error) => live && setError(err.message));
    return () => {
      live = false;
    };
  }, [stamp]);

  useEffect(() => {
    if (picked.length === 0) return setFights([]);
    let live = true;
    setLoading(true);
    api.devMetricsFights(picked)
      .then((r) => live && (setFights(r.fights), setError("")))
      .catch((err: Error) => live && setError(err.message))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [picked, stamp]);

  const kept = useMemo(() => keep(fights, filters), [fights, filters]);
  const seen = useMemo(() => seenOf(kept), [kept]);
  const heroes = useMemo(() => groupUnits(seen, "hero", grouping, filters.byCommit, nameOf), [seen, grouping, filters.byCommit]);
  const enemies = useMemo(() => groupUnits(seen, "enemy", grouping, filters.byCommit, nameOf), [seen, grouping, filters.byCommit]);
  const heroAbilities = useMemo(() => groupAbilities(seen, "hero", grouping, filters.byCommit, nameOf), [seen, grouping, filters.byCommit]);
  const enemyAbilities = useMemo(() => groupAbilities(seen, "enemy", grouping, filters.byCommit, nameOf), [seen, grouping, filters.byCommit]);

  const toggle = (sha: string, alone: boolean) => setPicked((p) => (alone ? [sha] : p.includes(sha) ? p.filter((x) => x !== sha) : [...p, sha]));
  const setFilter = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((f) => ({ ...f, [k]: v }));
  const level = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v));
  const stem = `combat-${picked.length === 1 ? short(picked[0]) : `${picked.length}-commits`}`;

  const exportTable = () => {
    if (view === "heroes" || view === "enemies") download(`${stem}-${view}.csv`, tableCsv(GROUP_LEAD, GROUP_COLUMNS, view === "heroes" ? heroes : enemies), "text/csv");
    else if (view === "heroAbilities" || view === "enemyAbilities") download(`${stem}-${view}.csv`, tableCsv(ABILITY_LEAD, ABILITY_COLUMNS, view === "heroAbilities" ? heroAbilities : enemyAbilities), "text/csv");
    else download(`${stem}-units.csv`, unitsCsv(kept), "text/csv");
  };

  return (
    <div className="metrics-page" role="dialog" aria-label="Combat metrics">
      <div className="metrics-box timber">
        <div className="metrics-head timber-head">
          <h2 className="metrics-title">Combat metrics</h2>
          {running && (
            <span className="muted" title={running.sha}>
              Running {short(running.sha)}
              {running.branch ? ` on ${running.branch}` : ""}
              {running.dirty ? ", with uncommitted changes" : ""}
            </span>
          )}
          <span className="metrics-gap" />
          <button className="small" onClick={() => setStamp((n) => n + 1)} title="Read the fights again">Refresh</button>
          <button className="small" disabled={kept.length === 0} onClick={exportTable} title="The table on screen, as CSV">Export table</button>
          <button className="small" disabled={kept.length === 0} onClick={() => download(`${stem}-units.csv`, unitsCsv(kept), "text/csv")} title="One row a unit a fight, every figure kept">Units CSV</button>
          <button className="small" disabled={kept.length === 0} onClick={() => download(`${stem}-abilities.csv`, abilitiesCsv(kept), "text/csv")} title="One row a unit's ability a fight">Abilities CSV</button>
          <button className="small" disabled={kept.length === 0} onClick={() => download(`${stem}.json`, JSON.stringify(kept, null, 1), "application/json")} title="The fights as they were kept, in full">JSON</button>
          <button className="metrics-close" aria-label="Close" title="Close (Esc)" onClick={onClose}>×</button>
        </div>
        <div className="metrics-main">
          <aside className="metrics-commits" aria-label="Commits">
            <h3>Commits</h3>
            <p className="muted">Click to show one; tick to add others.</p>
            {commits === null && !error && <p className="muted">Loading…</p>}
            {commits?.length === 0 && <p className="muted">No fights kept yet. Play one and it shows here when it ends.</p>}
            {commits?.map((c) => (
              <div key={c.commit} className={`metrics-commit ${picked.includes(c.commit) ? "on" : ""}`}>
                <input type="checkbox" checked={picked.includes(c.commit)} onChange={() => toggle(c.commit, false)} aria-label={`Include ${short(c.commit)}`} />
                <button type="button" className="metrics-commit-pick" onClick={() => toggle(c.commit, true)} title={c.commit}>
                  <span className="metrics-commit-sha">
                    {short(c.commit)}
                    {running?.sha === c.commit && <em> running</em>}
                  </span>
                  <span className="metrics-commit-subject">{c.subject ?? (c.branch ? `on ${c.branch}` : "")}</span>
                  <span className="muted">
                    {c.fights} fight{c.fights === 1 ? "" : "s"}
                    {c.dirtyFights > 0 ? `, ${c.dirtyFights} uncommitted` : ""} · {when(c.last)}
                  </span>
                </button>
              </div>
            ))}
          </aside>
          <section className="metrics-content">
            <div className="metrics-bar">
              <div className="metrics-tabs" role="tablist">
                {VIEWS.map(([id, name]) => (
                  <button key={id} role="tab" aria-selected={view === id} className="small" onClick={() => setView(id)}>{name}</button>
                ))}
              </div>
              {view !== "fights" && (
                <label>
                  Group{" "}
                  <select value={grouping} onChange={(e) => setGrouping(e.target.value as Grouping)}>
                    {GROUPINGS.map(([id, name]) => (
                      <option key={id} value={id}>{name}</option>
                    ))}
                  </select>
                </label>
              )}
              <label title="Each commit apart, to set them side by side">
                <input type="checkbox" checked={filters.byCommit} onChange={(e) => setFilter("byCommit", e.target.checked)} /> Split by commit
              </label>
              <label title="Fights played with a dev switch on: the sandbox, undying, AI off, heroes idle, no timer">
                <input type="checkbox" checked={filters.flagged} onChange={(e) => setFilter("flagged", e.target.checked)} /> Dev switches
              </label>
              <label title="Fights played on code with changes not yet committed">
                <input type="checkbox" checked={filters.dirty} onChange={(e) => setFilter("dirty", e.target.checked)} /> Uncommitted
              </label>
              {OUTCOMES.map((o) => (
                <label key={o}>
                  <input
                    type="checkbox"
                    checked={filters.outcomes.has(o)}
                    onChange={(e) => {
                      const next = new Set(filters.outcomes);
                      if (e.target.checked) next.add(o);
                      else next.delete(o);
                      setFilter("outcomes", next);
                    }}
                  />{" "}
                  {o}
                </label>
              ))}
              <label>
                Map tier <input className="metrics-level" type="number" min={0} placeholder="from" onChange={(e) => setFilter("minLevel", level(e.target.value))} />
                –<input className="metrics-level" type="number" min={0} placeholder="to" onChange={(e) => setFilter("maxLevel", level(e.target.value))} />
              </label>
              <span className="muted metrics-count">
                {loading ? "Loading…" : `${kept.length} of ${fights.length} fight${fights.length === 1 ? "" : "s"}`}
              </span>
            </div>
            {error && <p className="metrics-error">{error}</p>}
            <div className="metrics-table-wrap">
              {view === "heroes" && <SortTable rows={heroes} columns={GROUP_COLUMNS} lead={GROUP_LEAD} rowKey={(g) => g.key} />}
              {view === "enemies" && <SortTable rows={enemies} columns={GROUP_COLUMNS} lead={GROUP_LEAD} rowKey={(g) => g.key} />}
              {view === "heroAbilities" && <SortTable rows={heroAbilities} columns={ABILITY_COLUMNS} lead={ABILITY_LEAD} rowKey={(r) => `${r.group}::${r.key}`} />}
              {view === "enemyAbilities" && <SortTable rows={enemyAbilities} columns={ABILITY_COLUMNS} lead={ABILITY_LEAD} rowKey={(r) => `${r.group}::${r.key}`} />}
              {view === "fights" && <FightList rows={kept} />}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
