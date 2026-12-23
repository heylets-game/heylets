// Renames old ids in the code to what they are now, from the one table in packages/world/src/oldids.ts.
// Run from the repo root on a branch that was made before the rename, then typecheck and read the diff:
//
//   node --experimental-strip-types apps/game/scripts/rename-ids.ts          rewrite the code and rename files
//   node --experimental-strip-types apps/game/scripts/rename-ids.ts --sql    print the migration that rewrites stored ids
//
// How an old id is found in code depends on what it looks like:
//   - one with an underscore (`qa_paladin`, `int_stat`) is unmistakable: renamed wherever it stands as a whole word,
//     and so is its kebab form (`pager-axe`, a picture's name);
//   - one that is also a plain word (`maul`, `alpha`, `mending`) only where it is written as an id: the whole of a
//     quoted string, a key (`maul:`) or a property (`.maul`). Prose about a maul is left alone;
//   - the charter words (lodestone, lapidary, lodebearing) everywhere, inside longer names too, keeping their case
//     (`partyLodestones` → `partyCharters`, `HARBOR_LAPIDARY` → `HARBOR_CHARTMAKER`), and in file names.
// Old migrations and the release notes already published are history, and never touched.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { RANKED_IDS, RENAMED_IDS } from "../../../packages/world/src/oldids.ts";

const SKIP = [/^apps\/game\/migrations\//, /^apps\/game\/scripts\/release-note-overrides\.ts$/, /^apps\/game\/scripts\/rename-ids\.ts$/, /^packages\/world\/src\/oldids(\.test)?\.ts$/, /^pnpm-lock\.yaml$/];
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|jsonc|md|css|html|yml|yaml|txt|snap)$/;
/** Renamed inside longer names, keeping their case. */
const EVERYWHERE = ["lodestones", "lodestone", "lodebearing", "lapidary"];
/** Files where a plain-word id is something else in code: `alpha` is a WebGL option and a graphics parameter there. */
const WORD_SKIP: Record<string, RegExp> = {
  alpha: /(FigurePreview\.tsx|render\/(catchArt|groundArt|mirror|portraits)\.ts|ui\/voxel\.ts|zone\/Voyage\.tsx)$/,
};
/**
 * Names in code only (never stored, so not in oldids.ts) that still called charters stones: functions, types,
 * constants and files. The `stone` fields of what is sent and saved are left as they are: in saved JSON `"stone"` is
 * also the material, so they cannot be told apart there.
 */
const CODE_RENAMES: Record<string, string> = {
  cleanStone: "cleanCharter", stoneKey: "charterKey", stoneItem: "charterItem", STONE_ITEM: "CHARTER_ITEM", stoneOfItem: "charterOfItem",
  stoneName: "charterName", stoneOn: "charterOn", STONE_MODS: "CHARTER_MODS", rollStone: "rollCharter", needsStone: "needsCharter",
  stoneChance: "charterChance", spoilStones: "spoilCharters", SPOIL_STONES: "SPOIL_CHARTERS", PLAIN_STONE_COST: "PLAIN_CHARTER_COST",
  fuseStones: "fuseCharters", temperStone: "temperCharter", attuneStone: "attuneCharter", rerollStone: "rerollCharter", cutStone: "cutCharter",
  HeldStone: "HeldCharter", holdingStone: "holdingCharter", spendStone: "spendCharter", splitStones: "splitCharters", putStone: "putCharter",
  packStones: "packCharters", giveStone: "giveCharter", gainStone: "gainCharter", StoneBench: "CharterBench", StoneTile: "CharterTile",
  stonePut: "charterPut", stonesTaken: "chartersTaken", keptStones: "keptCharters", STONES_STAY: "CHARTERS_STAY", STONE_ICON: "CHARTER_ICON",
  stoneStacks: "charterStacks", stoneDrop: "charterDrop", STONE_SHELVES: "CHARTER_SHELVES", stoneSlot: "charterSlot", StoneSlot: "CharterSlot",
  partyStones: "partyHeld", stoneBlocked: "charterBlocked", stonecraft: "chartcraft",
};
/** Old packages' scope. */
const SCOPE: [string, string] = ["@gantt-quest/", "@heylets/"];

const entries = Object.entries(RENAMED_IDS);
const isWord = (id: string) => !id.includes("_") && !EVERYWHERE.includes(id);
const tokens = entries.filter(([o]) => !isWord(o) && !EVERYWHERE.includes(o));
const words = entries.filter(([o]) => isWord(o));
const kebab = (s: string) => s.replace(/_/g, "-");
const alt = (list: string[]) => list.sort((a, b) => b.length - a.length).map((s) => s.replace(/[-]/g, "\\-")).join("|");

const tokenMap = new Map(tokens);
const tokenRe = new RegExp(`(?<![A-Za-z0-9_])(${alt(tokens.map(([o]) => o))})(?![A-Za-z0-9_])`, "g");
const kebabMap = new Map(tokens.map(([o, n]) => [kebab(o), kebab(n)]));
const kebabRe = new RegExp(`(?<![A-Za-z0-9_-])(${alt([...kebabMap.keys()])})(?![A-Za-z0-9_-])`, "g");
const wordMap = new Map(words);
const wordAlt = alt(words.map(([o]) => o));
// The whole of a quoted string; a key (at the start of a line, or after `{`, `,` or `(`); a property.
const wordRes = [
  new RegExp(`(?<=["'\`])(${wordAlt})(?=["'\`])`, "g"),
  // (Not a parameter, `alpha: number`: a key is followed by its value, not a type.)
  new RegExp(`(?<=(?:^|[{,(])[ \\t]*)(${wordAlt})(?=\\??:(?!:)(?!\\s*(?:number|string|boolean)\\b))`, "gm"),
  new RegExp(`(?<=[A-Za-z0-9_\\])?]\\.)(${wordAlt})(?![A-Za-z0-9_(])`, "g"),
];
const cased = (from: string, to: string): [string, string][] => [
  [from, to],
  [from[0].toUpperCase() + from.slice(1), to[0].toUpperCase() + to.slice(1)],
  [from.toUpperCase(), to.toUpperCase()],
];
const everywhere = new Map(EVERYWHERE.flatMap((o) => cased(o, RENAMED_IDS[o])));
const everywhereRe = new RegExp(`(${alt([...everywhere.keys()])})`, "g");
const codeRe = new RegExp(`(?<![A-Za-z0-9_$])(${alt(Object.keys(CODE_RENAMES))})(?![A-Za-z0-9_$])`, "g");

export function renameCode(text: string, file = ""): string {
  const word = (m: string) => (WORD_SKIP[m]?.test(file) ? m : wordMap.get(m)!);
  return text
    .split(SCOPE[0]).join(SCOPE[1])
    .replace(tokenRe, (m) => tokenMap.get(m)!)
    .replace(kebabRe, (m) => kebabMap.get(m)!)
    .replace(wordRes[0], word)
    .replace(wordRes[1], word)
    .replace(wordRes[2], word)
    .replace(everywhereRe, (m) => everywhere.get(m)!)
    .replace(codeRe, (m) => CODE_RENAMES[m]);
}

/** A file's path renamed: only the charter words and names, the rest of the old ids are never in file names. */
const renamePath = (path: string) => path.replace(everywhereRe, (m) => everywhere.get(m)!).replace(/(stonecraft|StoneBench)(?=\.)/g, (m) => CODE_RENAMES[m]);

// ---------- the migration ----------

/** Columns that hold one id, or ids joined with `:`, `+` or `,`. */
const ID_COLUMNS: [table: string, column: string][] = [
  ["characters", "class_id"],
  ["inventory", "ref"], ["inventory", "icon"],
  ["town_gear", "ref"], ["town_gear", "icon"],
  ["consumables", "kind"], ["town_stacks", "kind"], ["stash", "kind"], ["town_tabs", "kind"],
  ["bestiary", "kind"],
  ["atlas_nodes", "charter"],
  ["content_overrides", "target"], ["content_override_log", "target"],
];
/** Columns that hold JSON: old ids in its strings and keys. */
const JSON_COLUMNS: [table: string, column: string][] = [
  ["characters", "ability_loadout"], ["characters", "traits"], ["characters", "appearance"],
  ["inventory", "stat_bonus_json"], ["inventory", "traits_json"],
  ["town_gear", "stat_bonus_json"], ["town_gear", "traits_json"],
  ["zones", "state_json"], ["zones", "options_json"],
  ["runs", "state_json"], ["runs", "bible_json"],
  ["run_actions", "action_json"],
  ["content_overrides", "value_json"], ["content_override_log", "old_json"], ["content_override_log", "new_json"],
  ["huts", "bin_json"],
  ["dealer_contracts", "offer_json"], ["dealer_contracts", "delivered_json"],
  ["errands", "errand_json"],
  ["trades", "give_json"], ["trades", "ask_json"],
  ["furnishings", "meta_json"],
  ["combat_fights", "record"],
];

const sq = (s: string) => `'${s.replace(/'/g, "''")}'`;
/**
 * What an old id is written as while the rest are renamed: a marker no id or stored text holds, so a chain
 * (`raise_guard` → `against_the_waves` → `endure`) moves each id once. What stood either side of the id stays outside
 * it, so a neighbour (`lodestone:lodebearing`) is still found by the next REPLACE.
 */
const marker = (i: number) => `'⟨${i}⟩'`;
const nested = (expr: string, pairs: [string, string][]) => pairs.reduce((out, [from, to]) => `REPLACE(${out}, ${from}, ${to})`, expr);
/**
 * A few old ids at a time, so no one statement grows too deep for D1, which refuses an expression more than 100 deep
 * (local SQLite allows 1000, so the tests measure it: renamedIds.test.ts). Six ids in eight forms, and a ranked id's
 * few more, nest some 60 REPLACEs.
 */
export const SQL_DEPTH_LIMIT = 100;
const BATCH = 6;
const batches = <T>(list: T[]) => Array.from({ length: Math.ceil(list.length / BATCH) }, (_, i) => list.slice(i * BATCH, (i + 1) * BATCH));
const numbered = entries.map(([o, n], i) => ({ o, n, i }));

/** Each way an id stands in JSON: a whole string (or key), or a piece of one joined with `:` or `+`; and in JSON kept inside JSON. */
const JSON_SIDES: [string, string][] = [['"', '"'], ['"', ":"], [":", '"'], ['"', "+"], ["+", '"'], ["+", "+"], [":", "+"], ['\\"', '\\"']];
/** Each way one stands in a column of ids, once the value is wrapped in `|` so its ends read like the middle. */
const ID_SIDES: [string, string][] = [["|", "|"], ["|", ":"], [":", "|"], [":", ":"], ["|", "+"], ["+", "|"], ["+", "+"], [":", "+"]];

function rewrite(table: string, col: string, sides: [string, string][], wrap: boolean): string[] {
  const out: string[] = [];
  const any = (list: typeof numbered) => list.map(({ o }) => `instr(${col}, ${sq(o)}) > 0`).join(" OR ");
  if (wrap) out.push(`UPDATE ${table} SET ${col} = '|' || ${col} || '|' WHERE ${any(numbered)};`);
  for (const batch of batches(numbered)) {
    // An id stored with its rank after it (`lodebearing2`) is found by its left side and the digit.
    const ranks = (o: string) => Array.from({ length: Math.max(0, (RANKED_IDS[o] ?? 1) - 1) }, (_, k) => String(k + 2));
    const withRanks = (o: string): [string, string][] => [...sides, ...[...new Set(sides.map(([l]) => l))].flatMap((l) => ranks(o).map((d) => [l, d] as [string, string]))];
    const pairs = batch.flatMap(({ o, i }) => withRanks(o).map(([l, r]) => [sq(l + o + r), `${sq(l)}||${marker(i)}||${sq(r)}`] as [string, string]));
    out.push(`UPDATE ${table} SET ${col} = ${nested(col, pairs)} WHERE ${any(batch)};`);
  }
  for (const batch of batches(numbered)) {
    const pairs = batch.map(({ n, i }) => [marker(i), sq(n)] as [string, string]);
    out.push(`UPDATE ${table} SET ${col} = ${nested(col, pairs)} WHERE instr(${col}, '⟨') > 0;`);
  }
  if (wrap) out.push(`UPDATE ${table} SET ${col} = substr(${col}, 2, length(${col}) - 2) WHERE ${col} LIKE '|%|';`);
  return out;
}
const kebabEntries = tokens.filter(([o]) => o.includes("_")).map(([o, n]) => [kebab(o), kebab(n)] as [string, string]);

export function migrationSql(): string {
  const lines: string[] = [
    "-- Old ids renamed to what players see (packages/world/src/oldids.ts, the one table of them). Generated by",
    "-- `node --experimental-strip-types apps/game/scripts/rename-ids.ts --sql`: change the table or the script, not this.",
    "",
    "ALTER TABLE characters RENAME COLUMN int_stat TO int;",
    "ALTER TABLE atlas_nodes RENAME COLUMN stone TO charter;",
    "",
  ];
  for (const [t, c] of ID_COLUMNS) {
    lines.push(`-- ${t}.${c}`, ...rewrite(t, c, ID_SIDES, true));
    // Pictures are named in kebab case (`pager-axe`).
    if (c === "icon") for (const [o, n] of kebabEntries) lines.push(`UPDATE ${t} SET ${c} = ${sq(n)} WHERE ${c} = ${sq(o)};`);
  }
  for (const [t, c] of JSON_COLUMNS) lines.push(`-- ${t}.${c}`, ...rewrite(t, c, JSON_SIDES, false));
  lines.push("", "-- The town chest's charter tab, where nobody has named it themselves.", "UPDATE town_tabs SET name = 'Charters' WHERE kind = 'charters' AND name = 'Lodestones';", "");
  return lines.join("\n");
}

// ---------- run ----------

const run = (args: string[]) => execFileSync("git", args, { encoding: "utf8" });

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/rename-ids.ts")) {
  if (process.argv.includes("--sql")) {
    process.stdout.write(migrationSql());
  } else if (!readFileSync("packages/world/src/content.ts", "utf8").includes('id: "qa_paladin"')) {
    // Run twice, a chain moves on (`raise_guard` → `against_the_waves` → `endure`): only ever on code from before.
    console.error("This code has been renamed already (content.ts has no qa_paladin). Run it once, on a branch made before the rename.");
    process.exitCode = 1;
  } else {
    const files = run(["ls-files"]).split("\n").filter((f) => f && TEXT.test(f) && !SKIP.some((s) => s.test(f)));
    let changed = 0;
    for (const f of files) {
      const before = readFileSync(f, "utf8");
      const after = renameCode(before, f);
      if (after !== before) {
        writeFileSync(f, after);
        changed++;
      }
    }
    let moved = 0;
    for (const f of run(["ls-files"]).split("\n").filter((f) => f && !SKIP.some((s) => s.test(f)))) {
      const to = renamePath(f);
      if (to !== f) {
        run(["mv", f, to]);
        moved++;
      }
    }
    console.log(`Rewrote ${changed} files and renamed ${moved}. Now: pnpm install, typecheck, and read the diff.`);
  }
}
