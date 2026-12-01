// The commit the game is running from, for whatever has to be tagged with it (the combat metrics: src/server/metrics.ts).
//
// The Vite plugin hands it to the client and the Worker as `virtual:build-commit`: the full hash, the branch, and
// whether code that ships (the paths release-notes.ts reads, tests and all) had changes not yet committed.
//
// A build reads it once. The dev server keeps it true while it runs: the main checkout's branch moves under a running
// dev server as work is merged into it, so the plugin watches the checkout's HEAD log (written on every commit, merge,
// checkout and reset) and reloads the Worker when it changes, and reads the uncommitted state again whenever a file
// that ships changes.

import { execFileSync } from "node:child_process";
import { unwatchFile, watchFile } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin, ViteDevServer } from "vite";

const HERE = dirname(fileURLToPath(import.meta.url));
const VIRTUAL = "virtual:build-commit";
const RESOLVED = "\0" + VIRTUAL;

/** What ships, from the repo's root: a change under any of these makes a checkout dirty. */
const SHIPS = ["apps/game/src", "apps/game/public", "apps/game/audio", "apps/game/index.html", "packages/world/src", "packages/core/src"];

export interface BuildCommit {
  /** The full hash of HEAD, or "nogit" outside a checkout. */
  sha: string;
  /** The branch checked out, or null when HEAD is detached (CI builds a tag) or there is no checkout. */
  branch: string | null;
  /** Code that ships had changes not yet committed when it was read. */
  dirty: boolean;
  /** The last RECENT commits up to HEAD, newest first: [full hash, subject, ISO date]. The metrics page names commits by them. */
  recent: [string, string, string][];
}

/** How many commits back `recent` goes. */
const RECENT = 300;

const git = (args: string[], cwd: string): string => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** Whatever `fn` gives, or `fallback` if git fails (mid-commit, it may hold its locks for a moment). */
function or<T>(fallback: T, fn: () => T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/** The commit checked out. Only the hash has to be read for it to count: a branch, dirty state or history that cannot be read is left out. */
export function readCommit(cwd = HERE): BuildCommit {
  const sha = or("nogit", () => git(["rev-parse", "HEAD"], cwd));
  if (sha === "nogit") return { sha, branch: null, dirty: false, recent: [] };
  // Detached: no branch.
  const branch = or(null, () => git(["symbolic-ref", "--short", "-q", "HEAD"], cwd) || null);
  const dirty = or(false, () => git(["status", "--porcelain", "--", ...SHIPS], git(["rev-parse", "--show-toplevel"], cwd)) !== "");
  const recent = or<[string, string, string][]>([], () =>
    git(["log", `-${RECENT}`, "--format=%H%x09%cI%x09%s"], cwd)
      .split("\n")
      .filter(Boolean)
      .map((line): [string, string, string] => {
        const [hash, date, ...subject] = line.split("\t");
        return [hash, subject.join("\t"), date];
      }),
  );
  return { sha, branch, dirty, recent };
}

/** The HEAD log of the checkout this file is in (a worktree's own), and the root of the checkout. Null outside one. */
function gitPaths(cwd = HERE): { headLog: string; root: string } | null {
  try {
    const dir = git(["rev-parse", "--git-dir"], cwd);
    return { headLog: join(isAbsolute(dir) ? dir : resolve(cwd, dir), "logs", "HEAD"), root: git(["rev-parse", "--show-toplevel"], cwd) };
  } catch {
    return null;
  }
}

/** Mark the module stale in every environment (the client's and the Worker's), so the next import reads git again. */
function invalidate(server: ViteDevServer): void {
  for (const env of Object.values(server.environments)) {
    const mod = env.moduleGraph.getModuleById(RESOLVED);
    if (mod) env.moduleGraph.invalidateModule(mod);
  }
}

/** The Vite plugin: `import { BUILD_COMMIT } from "virtual:build-commit"`. */
export function buildCommit(): Plugin {
  let read: BuildCommit | null = null;
  return {
    name: "gantt-quest:build-commit",
    resolveId: (id) => (id === VIRTUAL ? RESOLVED : undefined),
    load(id) {
      if (id !== RESOLVED) return undefined;
      // A read that failed is not kept: the next import tries again.
      const now = read ?? readCommit();
      if (now.sha !== "nogit") read = now;
      return `export const BUILD_COMMIT = ${JSON.stringify(now)};`;
    },
    configureServer(server) {
      // Not for a server with no HTTP side (the tests'): nothing runs long enough under it for git to move.
      const paths = server.httpServer ? gitPaths() : null;
      if (!paths) return;
      const ships = (file: string) => {
        const rel = relative(paths.root, file).replace(/\\/g, "/");
        return SHIPS.some((p) => rel === p || rel.startsWith(p + "/"));
      };
      // An edit to code that ships: read again on the next import (the edit itself reloads whatever imports it).
      server.watcher.on("all", (_event, file) => {
        if (!ships(file)) return;
        read = null;
        invalidate(server);
      });
      // A commit, merge, checkout or reset. Vite's own watcher leaves .git alone, so the HEAD log is watched here. It
      // changes no file Vite serves, so the Worker is told to start again (it reloads its rooms from D1 and storage,
      // as after any edit).
      // A moment after it, so git has let go of its locks.
      let timer: ReturnType<typeof setTimeout> | undefined;
      const moved = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          read = null;
          invalidate(server);
          for (const env of Object.values(server.environments)) if (env.name !== "client") env.hot.send({ type: "full-reload" });
        }, 750);
      };
      watchFile(paths.headLog, { interval: 1000 }, moved);
      server.httpServer?.once("close", () => unwatchFile(paths.headLog, moved));
    },
  };
}
