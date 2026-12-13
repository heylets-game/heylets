// Release notes for the notice board: every `game-v*` tag is a release.
//
// Used two ways:
//   - by the Vite plugin below, which hands the list to the game as
//     `virtual:release-notes` (see src/releases.ts) at build and dev time;
//   - from the command line: to print what the board will say, to cut a
//     release's notes file, and, in the production deploy, to write the
//     GitHub release for a tag:
//       node apps/game/scripts/release-notes.ts --unreleased
//       node apps/game/scripts/release-notes.ts --cut game-v2026.12.20.1
//       node apps/game/scripts/release-notes.ts --markdown game-v2026.11.13.9
//
// ---------- the notes files (apps/game/release-notes/) ----------
//
// The notes are written as files in the repository, edited like any other
// file, so a line that stops being true is fixed by changing it:
//   - `next/<name>.md`: what one PR brings, written in that PR. One file a PR
//     (its own name, so PRs side by side never touch the same file).
//   - `<tag>.md`: a released version's notes, made by `--cut <tag>` from every
//     `next/` file (which it deletes), read over, then committed before the tag
//     is pushed. A release's file can still be corrected after it ships: the
//     board shows what the file says in whatever build is deployed.
// A file is a summary and a list:
//   Summary: The hut's had a refit, with every tool hung on a rail up top.
//
//   - Felling: chops cut a notch
//   - Fishing: a perfect catch pays a little more
// Each "- " line is a line on the board ("Area: text", as noteFrom reads it).
// "Summary:" lines are joined into the release's summary paragraph (AGENTS.md
// says how to write one). Anything else (a heading, a comment) is ignored.
//
// ---------- from git, for releases before the files ----------
//
// A release with no file of its own (every tag cut before the files existed)
// is read out of git as it always was: its notes are the commits between it
// and the tag before it. A commit makes a line when it changes code that ships
// in the game (the game's src, public and audio, and the world and core
// packages, tests left out); its subject is the line, without the "(#123)"
// GitHub adds, unless trailer lines in its message say better:
//   Release-note: Fishing pays out a little more on a perfect catch.
//   Release-note: skip
// A squash-merged PR's message is the messages of the commits squashed into
// it, a "* subject" section each: a "skip" there leaves out only its own
// section, and the PR goes off the board only when every section says skip,
// or the PR's own lines above them do (spokenFor). Release-summary: trailers
// make the summary, unless release-note-overrides.ts has one for the tag; its
// OVERRIDES correct those old commits by hash.
//
// The coming release (`--unreleased`, and "Coming next" on staging) is every
// `next/` file, then a line from git for each commit since the last tag that
// changed shipped code and wrote no notes file: a nudge that it has none, so
// it is not forgotten, and part of what `--cut` writes for whoever cuts the
// release to keep, reword or delete.
//
// Needs the whole history and the tags (actions/checkout with fetch-depth: 0).
// Without git it returns no releases rather than failing the build.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import type { Release, ReleaseNote } from "../src/releases.ts";
import { OVERRIDES, SUMMARIES } from "./release-note-overrides.ts";

const TAG_GLOB = "game-v*";
/** Code that ships in the game, from the repository root. */
const SHIPPED = /^(apps\/game\/(src|public|audio)\/|apps\/game\/index\.html$|packages\/(world|core)\/src\/)/;
const TEST = /(\.test\.[cm]?[jt]sx?$|(^|\/)(test|tests|__tests__)\/)/;
/** Where the notes files are, from the repository root. */
const NOTES_DIR = "apps/game/release-notes";
/** The most releases a build carries; older ones drop off the board. */
const KEEP = 40;

export interface ReadOptions {
  /** Any directory inside the repository. */
  cwd?: string;
  /** Add a "Coming next" release for shipped commits after the newest tag. */
  unreleased?: boolean;
}

function git(cwd: string | undefined, args: string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One line from a commit subject or a Release-note trailer. */
export function noteFrom(line: string): ReleaseNote | null {
  const text = line.replace(/\s*\(#\d+\)\s*$/, "").trim();
  if (!text) return null;
  // "Felling: chops cut a notch" names its area; a long run-up before the colon is a sentence, not an area.
  const m = /^([A-Za-z][\w' -]{0,23}):\s+(.+)$/.exec(text);
  if (m && m[1].trim().split(/\s+/).length <= 3) return { area: m[1].trim(), text: capital(m[2].trim()) };
  return { area: null, text: capital(text) };
}

interface Commit {
  /** Full hash, to look up an override. */
  hash?: string;
  subject: string;
  body: string;
  files: string[];
}

const noteTrailers = (text: string) => [...text.matchAll(/^Release-note:[ \t]*(.*)$/gim)].map((m) => m[1].trim());
const skips = (text: string) => noteTrailers(text).some((t) => /^skip\.?$/i.test(t));

/**
 * The squash sections of a commit message: where GitHub joins the messages of the commits a PR is squashed from, each
 * begins with a "* subject" line standing alone between blank lines. Null unless there are two or more, so a plain
 * commit's own bullet list is not taken for them. `before`: what comes first (the PR's own title and lines).
 */
export function sectionsOf(body: string): { before: string; sections: string[] } | null {
  const lines = body.split("\n");
  const blank = (i: number) => i < 0 || i >= lines.length || lines[i].trim() === "";
  const heads = lines.flatMap((l, i) => (/^\* \S/.test(l) && blank(i - 1) && blank(i + 1) ? [i] : []));
  if (heads.length < 2) return null;
  return {
    before: lines.slice(0, heads[0]).join("\n"),
    sections: heads.map((h, k) => lines.slice(h, heads[k + 1] ?? lines.length).join("\n")),
  };
}

/**
 * What of a commit's message speaks for it on the board, its Release-note and Release-summary lines read from it: the
 * whole of it, or none (null) if it says skip. A squash-merged PR's: its own lines and every section that does not
 * say skip, or none if its own lines say it or every section does.
 */
export function spokenFor(body: string): string | null {
  const cut = sectionsOf(body);
  if (!cut) return skips(body) ? null : body;
  if (skips(cut.before)) return null;
  const kept = cut.sections.filter((s) => !skips(s));
  return kept.length > 0 ? [cut.before, ...kept].join("\n") : null;
}

/** What one commit adds to its release's notes: nothing, its subject, or its Release-note lines. */
export function notesFor(c: Commit, overrides: Record<string, string[]> = OVERRIDES): ReleaseNote[] {
  const fixed = c.hash ? overrides[c.hash] : undefined;
  if (fixed) return fixed.map(noteFrom).filter((n): n is ReleaseNote => !!n);
  if (/^(Revert|Merge|Bump) /.test(c.subject)) return [];
  const spoken = spokenFor(c.body);
  if (spoken === null) return [];
  const trailers = noteTrailers(spoken);
  if (trailers.length > 0) return trailers.map(noteFrom).filter((n): n is ReleaseNote => !!n);
  if (!c.files.some((f) => SHIPPED.test(f) && !TEST.test(f))) return [];
  const note = noteFrom(c.subject);
  return note ? [note] : [];
}

/** A commit's Release-summary trailers, when it makes lines: a commit (or a squashed section) left off the board says nothing in the summary either. */
export function summariesFor(c: Commit, notes: readonly ReleaseNote[]): string[] {
  if (notes.length === 0) return [];
  return [...(spokenFor(c.body) ?? "").matchAll(/^Release-summary:[ \t]*(.+)$/gim)].map((m) => m[1].trim()).filter(Boolean);
}

/** Ends a sentence that has no stop of its own. */
const sentence = (s: string) => (/[.!?…]["'”’)]?$/.test(s) ? s : `${s}.`);

/** What a notes file says: its "- " lines, and its "Summary:" lines joined (none if it has none). */
export function parseNotesFile(text: string): Pick<Release, "notes" | "summary"> {
  const notes: ReleaseNote[] = [];
  const said: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const item = /^[-*]\s+(.+)$/.exec(line);
    if (item) {
      const note = noteFrom(item[1]);
      if (note) notes.push(note);
      continue;
    }
    const summary = /^Summary:\s*(.+)$/i.exec(line);
    if (summary) said.push(summary[1].trim());
  }
  const summary = said.map(sentence).join(" ");
  return summary ? { notes, summary } : { notes };
}

/** A release's notes in a notes file's form: what `--cut` writes. */
export function notesFileText(r: Pick<Release, "notes" | "summary">): string {
  const head = r.summary ? `Summary: ${r.summary}\n\n` : "";
  return head + r.notes.map((n) => `- ${n.area ? `${n.area}: ` : ""}${n.text}`).join("\n") + "\n";
}

/** The notes folder in the repository `cwd` is in. */
const notesDir = (cwd: string | undefined) => join(git(cwd, ["rev-parse", "--show-toplevel"]).trim(), NOTES_DIR);

/** A tagged release's notes file, read and parsed, or null if it has none (it is read out of git). */
function taggedFile(dir: string, tag: string): Pick<Release, "notes" | "summary"> | null {
  const file = join(dir, `${tag}.md`);
  return existsSync(file) ? parseNotesFile(readFileSync(file, "utf8")) : null;
}

/** The `next/` files, by name. */
function nextFiles(dir: string): string[] {
  const next = join(dir, "next");
  return existsSync(next) ? readdirSync(next).filter((f) => f.endsWith(".md")).sort().map((f) => join(next, f)) : [];
}

/** A commit that wrote or changed a notes file speaks through it, not through git. */
const wroteNotes = (c: Commit) => c.files.some((f) => f.startsWith(`${NOTES_DIR}/`));

/**
 * The coming release: every `next/` file's notes and summary (`texts`, what each file says), then git's line for each
 * commit in it that changed shipped code and wrote no notes file. The summary is the files' alone: a commit's old
 * Release-summary lines are left out of it, or a branch deployed to staging unsquashed shows every one of them.
 */
export function comingFrom(texts: readonly string[], list: readonly Commit[]): Pick<Release, "notes" | "summary"> {
  const parts = texts.map(parseNotesFile);
  const fromGit = releaseFrom(list.filter((c) => !wroteNotes(c)));
  const notes = [...parts.flatMap((p) => p.notes), ...fromGit.notes];
  const summary = parts.flatMap((p) => (p.summary ? [p.summary] : [])).join(" ");
  return summary ? { notes, summary } : { notes };
}

/**
 * A release's lines and its summary, from its commits. A summary written in
 * release-note-overrides.ts wins: one for the tag, or else one for the newest of
 * its commits that has one (so a release can have its summary before it is
 * tagged, and keep it once it is). Otherwise the commits' Release-summary
 * trailers make it, each once, in order.
 */
export function releaseFrom(list: readonly Commit[], tag?: string, summaries: Record<string, string> = SUMMARIES): Pick<Release, "notes" | "summary"> {
  const notes: ReleaseNote[] = [];
  const said: string[] = [];
  for (const c of list) {
    const lines = notesFor(c);
    notes.push(...lines);
    for (const s of summariesFor(c, lines)) if (!said.includes(s)) said.push(s);
  }
  const byCommit = [...list].reverse().find((c) => c.hash && summaries[c.hash]);
  const summary = (tag && summaries[tag]) || (byCommit?.hash && summaries[byCommit.hash]) || said.map(sentence).join(" ");
  return summary ? { notes, summary } : { notes };
}

/** Commits in a range, oldest first. */
function commits(cwd: string | undefined, range: string): Commit[] {
  // Each commit: RS, hash, US, subject, US, body, GS, then --name-only's file list.
  const out = git(cwd, ["log", "--no-merges", "--reverse", "--name-only", "--format=%x1e%H%x1f%s%x1f%B%x1d", range]);
  return out
    .split("\x1e")
    .slice(1)
    .map((chunk) => {
      const [head, files = ""] = chunk.split("\x1d");
      const [hash, subject, body = ""] = head.split("\x1f");
      return { hash: hash.trim(), subject: subject.trim(), body, files: files.split("\n").map((f) => f.trim()).filter(Boolean) };
    });
}

/** Every release reachable from HEAD, newest first. */
export function readReleases(opts: ReadOptions = {}): Release[] {
  const { cwd } = opts;
  const tags = git(cwd, ["tag", "--list", TAG_GLOB, "--merged", "HEAD", "--sort=v:refname"]).split("\n").map((t) => t.trim()).filter(Boolean);
  const dateOf = (ref: string) => git(cwd, ["log", "-1", "--format=%cI", ref]).trim();

  const dir = notesDir(cwd);
  const releases: Release[] = tags.map((tag, i) =>
    i === 0
      ? { id: tag, date: dateOf(tag), notes: [], first: true }
      : { id: tag, date: dateOf(tag), ...(taggedFile(dir, tag) ?? releaseFrom(commits(cwd, `${tags[i - 1]}..${tag}`), tag)) },
  );

  if (opts.unreleased) {
    const next = comingRelease(cwd, tags);
    if (next.notes.length > 0) {
      const head = git(cwd, ["rev-parse", "--short", "HEAD"]).trim();
      releases.push({ id: `next-${head}`, date: dateOf("HEAD"), ...next, unreleased: true });
    }
  }
  return releases.reverse().slice(0, KEEP);
}

/** The release not yet tagged, from the `next/` files and the commits since the newest tag (`tags`, oldest first). */
function comingRelease(cwd: string | undefined, tags?: readonly string[]): Pick<Release, "notes" | "summary"> {
  const all = tags ?? git(cwd, ["tag", "--list", TAG_GLOB, "--merged", "HEAD", "--sort=v:refname"]).split("\n").map((t) => t.trim()).filter(Boolean);
  const range = all.length > 0 ? `${all.at(-1)}..HEAD` : "HEAD";
  return comingFrom(nextFiles(notesDir(cwd)).map((f) => readFileSync(f, "utf8")), commits(cwd, range));
}

/**
 * Cuts the coming release's notes into `<tag>.md` and deletes the `next/` files they came from. Nothing is committed:
 * whoever cuts it reads the file over, fixes what reads badly, and commits it before pushing the tag. Returns the file.
 */
export function cutRelease(tag: string, cwd?: string): string {
  if (!/^game-v/.test(tag)) throw new Error(`${tag} is not a game-v* tag`);
  const dir = notesDir(cwd);
  const file = join(dir, `${tag}.md`);
  if (existsSync(file)) throw new Error(`${file} is there already`);
  const coming = comingRelease(cwd);
  mkdirSync(dir, { recursive: true });
  writeFileSync(file, notesFileText(coming));
  for (const f of nextFiles(dir)) rmSync(f);
  return file;
}

/** readReleases, or none (with a warning) when there is no git or no history to read. */
export function readReleasesSafely(opts: ReadOptions = {}, warn: (msg: string) => void = console.warn): Release[] {
  try {
    return readReleases(opts);
  } catch (e) {
    warn(`release notes: could not read git history, so the notice board will be empty (${(e as Error).message.split("\n")[0]})`);
    return [];
  }
}

/** One release as Markdown, for a GitHub release. */
export function releaseMarkdown(r: Release): string {
  if (r.first) return "The first release of The Harbor of Heylets.\n";
  if (r.notes.length === 0) return "Fixes and small changes behind the scenes.\n";
  const list = r.notes.map((n) => `- ${n.area ? `**${n.area}:** ` : ""}${n.text}`).join("\n") + "\n";
  return r.summary ? `${r.summary}\n\n${list}` : list;
}

const VIRTUAL = "virtual:release-notes";
/** This script's folder: inside the repository wherever the build runs from. */
const HERE = fileURLToPath(new URL(".", import.meta.url));

/**
 * The Vite plugin: `import { RELEASES } from "virtual:release-notes"` in the
 * client or the Worker. Development and staging builds also list the commits
 * not yet tagged, as "Coming next"; production lists tagged releases only.
 */
export function releaseNotes(opts: { unreleased?: boolean } = {}): Plugin {
  const resolved = "\0" + VIRTUAL;
  let json: string | null = null;
  return {
    name: "heylets:release-notes",
    resolveId: (id) => (id === VIRTUAL ? resolved : undefined),
    load(id) {
      if (id !== resolved) return undefined;
      json ??= JSON.stringify(readReleasesSafely({ cwd: HERE, unreleased: opts.unreleased ?? process.env.CLOUDFLARE_ENV !== "production" }, (m) => this.warn(m)));
      return `export const RELEASES = ${json};`;
    },
  };
}

// ---------- command line ----------

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--markdown");
  const cut = args.indexOf("--cut");
  if (cut >= 0) {
    const file = cutRelease(args[cut + 1] ?? "", HERE);
    process.stdout.write(`Wrote ${file}. Read it over as a player would, fix what reads badly, and commit it before you push the tag.\n`);
  } else if (at >= 0) {
    const tag = args[at + 1];
    // Fails loudly here: a deploy that cannot read the history should say so.
    const release = readReleases({ cwd: HERE }).find((r) => r.id === tag);
    if (!release) {
      console.error(`No release ${tag} reachable from HEAD.`);
      process.exit(1);
    }
    process.stdout.write(releaseMarkdown(release));
  } else {
    process.stdout.write(JSON.stringify(readReleases({ cwd: HERE, unreleased: args.includes("--unreleased") }), null, 2) + "\n");
  }
}
