// The combat metrics from the command line: the fights kept (src/server/metrics.ts), read straight out of D1 with
// wrangler, with no game and no sign-in. The same sums as the dev tools' page (src/client/metrics/aggregate.ts).
//
//   pnpm --filter @heylets/game metrics <what> [options]
//
// Run with no arguments (or --help) for what it can print. Reads the local dev database unless told --remote.

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ABILITY_COLUMNS, DEFAULT_FILTERS, GROUP_COLUMNS, OUTCOMES, abilitiesCsv, groupAbilities, groupUnits, keep, seenOf, tableCsv, unitsCsv,
  type AbilityRow, type Filters, type Group, type Grouping,
} from "../src/client/metrics/aggregate.ts";
import type { FightRow } from "@heylets/world";
import { fightFromRow, type FightRowSql } from "../src/server/metricsRow.ts";

const GAME = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const HELP = `Combat metrics, read straight from D1.

  pnpm --filter @heylets/game metrics <what> [options]

What:
  commits            the commits fights were kept on (with their subjects, where git has them)
  fights             the fights, in full (JSON)
  units              a row a unit a fight, every figure (CSV)
  abilities          a row a unit's ability a fight (CSV)
  heroes, enemies    the page's tables: a row a class or kind (CSV)
  hero-abilities, enemy-abilities

Which fights (all of them unless told):
  --commit <sha>[,<sha>…]   by commit; a prefix will do, "head" is the one checked out
  --since <date>, --until <date>   an ISO date or epoch ms
  --outcome <o>[,<o>…]      ${OUTCOMES.join(", ")}
  --level <n> | <n>-<m>     the map's level
  --flagged                 count fights played with a dev switch on (left out otherwise, as on the page)
  --committed               leave out fights played on uncommitted code

How:
  --group class|level|hero  put units together by class or kind, with level, or each hero by name (default class)
  --by-commit               each commit apart
  --json                    the tables as JSON, not CSV
  --out <file>              write it there, not to the screen

Where:
  --remote                  the deployed database, not the local one (needs \`wrangler login\`)
  --env <name>              a wrangler environment (staging); production is the default
`;

interface Args {
  what: string;
  opts: Map<string, string | true>;
}

function parse(argv: string[]): Args {
  const opts = new Map<string, string | true>();
  let what = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--") && !["--flagged", "--committed", "--by-commit", "--json", "--remote", "--help"].includes(a)) opts.set(a.slice(2), argv[++i]);
      else opts.set(a.slice(2), true);
    } else if (!what) what = a;
  }
  return { what, opts };
}

function fail(why: string): never {
  process.stderr.write(`${why}\n`);
  process.exit(1);
}

const str = (v: string | true | undefined): string | undefined => (typeof v === "string" ? v : undefined);

/** Run one statement through wrangler, and hand back its rows. */
function query<T>(sql: string, where: { remote: boolean; env?: string }): T[] {
  const wrangler = createRequire(resolve(GAME, "package.json")).resolve("wrangler/bin/wrangler.js");
  const args = [wrangler, "d1", "execute", "DB", where.remote ? "--remote" : "--local", "--json", "--command", sql, ...(where.env ? ["--env", where.env] : [])];
  let out: string;
  try {
    out = execFileSync(process.execPath, args, { cwd: GAME, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    const e = err as { stderr?: string; stdout?: string };
    fail(`wrangler could not read the database:\n${e.stderr || e.stdout || String(err)}`);
  }
  const parsed = JSON.parse(out) as { results: T[] }[];
  return parsed.flatMap((p) => p.results);
}

const git = (args: string[]): string => execFileSync("git", args, { cwd: GAME, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** The fights asked for, newest first: read a page at a time, so a big read never overruns what wrangler hands back. */
function fights(where: { remote: boolean; env?: string }, opts: Args["opts"]): FightRow[] {
  const clauses: string[] = [];
  const commit = str(opts.get("commit"));
  if (commit) {
    const shas = commit.split(",").map((c) => (c.toLowerCase() === "head" ? git(["rev-parse", "HEAD"]) : c.toLowerCase()));
    for (const s of shas) if (!/^([0-9a-f]{4,40}|nogit)$/.test(s)) fail(`Not a commit: ${s}`);
    clauses.push(`(${shas.map((s) => `commit_sha LIKE '${s}%'`).join(" OR ")})`);
  }
  const time = (key: string) => {
    const v = str(opts.get(key));
    if (v === undefined) return undefined;
    const ms = /^\d+$/.test(v) ? Number(v) : Date.parse(v);
    if (!Number.isFinite(ms)) fail(`Not a date: ${v}`);
    return ms;
  };
  const since = time("since");
  const until = time("until");
  if (since !== undefined) clauses.push(`recorded_at >= ${since}`);
  if (until !== undefined) clauses.push(`recorded_at < ${until}`);
  const where_ = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const PAGE = 200;
  const out: FightRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const rows = query<FightRowSql>(`SELECT * FROM combat_fights ${where_} ORDER BY recorded_at DESC LIMIT ${PAGE} OFFSET ${offset}`, where);
    out.push(...rows.flatMap((r) => fightFromRow(r) ?? []));
    if (rows.length < PAGE) return out;
  }
}

function filtersOf(opts: Args["opts"]): Filters {
  const outcome = str(opts.get("outcome"));
  const level = str(opts.get("level"));
  let [minLevel, maxLevel]: (number | null)[] = [null, null];
  if (level) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(level);
    if (!m) fail(`Not a level or a range of them: ${level}`);
    minLevel = Number(m[1]);
    maxLevel = Number(m[2] ?? m[1]);
  }
  const outcomes = outcome ? new Set(outcome.split(",")) : DEFAULT_FILTERS.outcomes;
  for (const o of outcomes) if (!(OUTCOMES as readonly string[]).includes(o)) fail(`No such outcome: ${o}`);
  return { flagged: opts.has("flagged"), dirty: !opts.has("committed"), outcomes, minLevel, maxLevel, byCommit: opts.has("by-commit") };
}

const GROUPS: Record<string, Grouping> = { class: "class", kind: "class", level: "classLevel", hero: "unit", unit: "unit" };
/** No catalogue here (the rules are not loaded): a class or kind goes by its id. */
const nameOf = (_side: string, kind: string) => kind;

function tableJson<S>(columns: { id: string; value: (r: S) => number | null }[], lead: Record<string, (r: S) => string>, rows: S[]) {
  return rows.map((r) => ({ ...Object.fromEntries(Object.entries(lead).map(([k, f]) => [k, f(r)])), ...Object.fromEntries(columns.map((c) => [c.id, c.value(r)])) }));
}

function main(): void {
  const { what, opts } = parse(process.argv.slice(2));
  if (!what || opts.has("help")) {
    process.stdout.write(HELP);
    return;
  }
  const where = { remote: opts.has("remote"), env: str(opts.get("env")) };
  const json = opts.has("json");
  let text: string;

  if (what === "commits") {
    const rows = query<{ commit_sha: string; branch: string | null; fights: number; dirty_fights: number; first: number; last: number }>(
      "SELECT commit_sha, MAX(branch) AS branch, COUNT(*) AS fights, SUM(dirty) AS dirty_fights, MIN(recorded_at) AS first, MAX(recorded_at) AS last FROM combat_fights GROUP BY commit_sha ORDER BY last DESC",
      where,
    );
    const subject = (sha: string) => {
      try {
        return git(["show", "-s", "--format=%s", sha]);
      } catch {
        return "";
      }
    };
    const list = rows.map((r) => ({ commit: r.commit_sha, branch: r.branch, fights: r.fights, dirtyFights: r.dirty_fights, first: new Date(r.first).toISOString(), last: new Date(r.last).toISOString(), subject: subject(r.commit_sha) }));
    text = json
      ? JSON.stringify(list, null, 2) + "\n"
      : list.length === 0
        ? "No fights kept yet.\n"
        : list.map((c) => `${c.commit.slice(0, 10)}  ${String(c.fights).padStart(5)} fight${c.fights === 1 ? " " : "s"}${c.dirtyFights ? ` (${c.dirtyFights} uncommitted)` : ""}  ${c.last.slice(0, 16).replace("T", " ")}  ${c.branch ?? ""}  ${c.subject}`).join("\n") + "\n";
  } else {
    const all = fights(where, opts);
    const kept = keep(all, filtersOf(opts));
    const by = GROUPS[str(opts.get("group")) ?? "class"] ?? fail(`No such grouping: ${str(opts.get("group"))} (class, level or hero)`);
    const byCommit = opts.has("by-commit");
    const seen = () => seenOf(kept);
    if (what === "fights") text = JSON.stringify(kept, null, 1) + "\n";
    else if (what === "units") text = unitsCsv(kept);
    else if (what === "abilities") text = abilitiesCsv(kept);
    else if (what === "heroes" || what === "enemies") {
      const rows = groupUnits(seen(), what === "heroes" ? "hero" : "enemy", by, byCommit, nameOf);
      text = json ? JSON.stringify(tableJson(GROUP_COLUMNS, { who: (g: Group) => g.label }, rows), null, 1) + "\n" : tableCsv([{ label: "Who", value: (g: Group) => g.label }], GROUP_COLUMNS, rows);
    } else if (what === "hero-abilities" || what === "enemy-abilities") {
      const rows = groupAbilities(seen(), what === "hero-abilities" ? "hero" : "enemy", by, byCommit, nameOf);
      const lead = { who: (r: AbilityRow) => r.groupLabel, ability: (r: AbilityRow) => r.key, name: (r: AbilityRow) => r.label, putsOn: (r: AbilityRow) => Object.entries(r.a.conditions).map(([k, n]) => `${k} x${n}`).join(" ") };
      text = json
        ? JSON.stringify(tableJson(ABILITY_COLUMNS, lead, rows), null, 1) + "\n"
        : tableCsv(Object.entries(lead).map(([label, value]) => ({ label, value })), ABILITY_COLUMNS, rows);
    } else fail(`Nothing called "${what}" to print. Run with --help for what there is.`);
    process.stderr.write(`${kept.length} of ${all.length} fight${all.length === 1 ? "" : "s"} counted.\n`);
  }

  const out = str(opts.get("out"));
  if (out) {
    // From where it was run: pnpm runs it in apps/game, and says where it was asked from (INIT_CWD).
    const file = resolve(process.env.INIT_CWD ?? process.cwd(), out);
    writeFileSync(file, text);
    process.stderr.write(`Written to ${file}\n`);
  } else process.stdout.write(text);
}

main();
