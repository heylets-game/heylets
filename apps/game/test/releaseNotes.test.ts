// Release notes read out of git: a throwaway repository with a few tagged
// releases, and the rules for which commits make a line.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { comingFrom, noteFrom, notesFileText, notesFor, parseNotesFile, readReleases, releaseFrom, releaseMarkdown } from "../scripts/release-notes.ts";
import { hasUnseen, incomingNotes, releaseAreas, newestTagged, parseReleases, releaseTitle, releasesSince, unseenCount, type Release } from "../src/releases";

describe("noteFrom", () => {
  it("takes the area off the front and the PR number off the end", () => {
    expect(noteFrom("Felling: chops cut a notch, and splits fill a pile (#372)")).toEqual({ area: "Felling", text: "Chops cut a notch, and splits fill a pile" });
    expect(noteFrom("Buildings hide heroes standing behind them (#371)")).toEqual({ area: null, text: "Buildings hide heroes standing behind them" });
  });

  it("does not mistake a long lead-in for an area", () => {
    expect(noteFrom("When the tide is out and nobody is looking: fish bite")?.area).toBeNull();
  });
});

describe("notesFor", () => {
  const game = ["apps/game/src/client/App.tsx"];
  it("lists commits that change shipped game code", () => {
    expect(notesFor({ subject: "Quarry: gems (#1)", body: "", files: game })).toEqual([{ area: "Quarry", text: "Gems" }]);
    expect(notesFor({ subject: "Rules", body: "", files: ["packages/world/src/gather.ts"] })).toHaveLength(1);
  });

  it("leaves out tests, docs, CI and other apps", () => {
    for (const files of [["packages/world/src/gather.test.ts"], ["apps/game/test/art.test.ts"], ["docs/x.md"], [".github/workflows/ci.yml"], ["apps/web/src/main.tsx"]]) {
      expect(notesFor({ subject: "Something", body: "", files })).toEqual([]);
    }
  });

  it("follows Release-note trailers", () => {
    expect(notesFor({ subject: "Big change", body: "Words.\n\nRelease-note: skip\n", files: game })).toEqual([]);
    expect(notesFor({ subject: "Big change", body: "Release-note: Fishing: bigger fish\nrelease-note: Smaller boats\n", files: ["docs/x.md"] })).toEqual([
      { area: "Fishing", text: "Bigger fish" },
      { area: null, text: "Smaller boats" },
    ]);
  });

  describe("a squash-merged PR", () => {
    /** A squash message as GitHub writes it: the PR's own title, then a "* subject" section for each commit squashed. */
    const squash = (title: string, ...sections: [string, string?][]) =>
      [title, "", ...sections.flatMap(([subject, body]) => [`* ${subject}`, "", ...(body ? [body, ""] : []), "Co-Authored-By: Someone <x@y>", ""])].join("\n");

    it("leaves out only a section that says skip, and keeps the PR's title for the rest", () => {
      const body = squash("Enemies: every enemy reworked (#650)", ["Dev tools: a switch", "Release-note: skip"], ["Great Bear: its mane"]);
      expect(notesFor({ subject: "Enemies: every enemy reworked (#650)", body, files: game })).toEqual([{ area: "Enemies", text: "Every enemy reworked" }]);
    });

    it("takes the Release-note lines of the sections kept, and none from a skipped one", () => {
      const body = squash("Enemies: rework (#650)", ["Dev tools", "Release-note: skip\nRelease-note: Dev: hidden"], ["Pack Leader: Howl", "Release-note: Pack Leader: its Howl reaches 3 hexes"]);
      expect(notesFor({ subject: "Enemies: rework (#650)", body, files: game })).toEqual([{ area: "Pack Leader", text: "Its Howl reaches 3 hexes" }]);
    });

    it("is off the board when every section says skip, or the PR's own lines do", () => {
      const all = squash("Refactor (#9)", ["One", "Release-note: skip"], ["Two", "Release-note: skip"]);
      expect(notesFor({ subject: "Refactor (#9)", body: all, files: game })).toEqual([]);
      const own = squash("Refactor (#9)\n\nRelease-note: skip", ["One"], ["Two"]);
      expect(notesFor({ subject: "Refactor (#9)", body: own, files: game })).toEqual([]);
    });

    it("does not take a plain commit's bullet list for sections", () => {
      const body = "Tidy up\n\n* the hut\n* the pub\n\nRelease-note: skip\n";
      expect(notesFor({ subject: "Tidy up", body, files: game })).toEqual([]);
    });

    it("says nothing in the summary from a skipped section", () => {
      const body = squash("Hut: refit (#3)", ["Dev: x", "Release-note: skip\nRelease-summary: Hidden"], ["Hut: rail", "Release-summary: The hut's had a refit"]);
      expect(releaseFrom([{ subject: "Hut: refit (#3)", body, files: game }]).summary).toBe("The hut's had a refit.");
    });
  });

  it("takes an override for a commit already merged, over everything else", () => {
    const c = { hash: "abc123", subject: "Game: fix sign-in (#9)", body: "Release-note: skip", files: game };
    expect(notesFor(c, { abc123: ["Sign-in: fix sign-in"] })).toEqual([{ area: "Sign-in", text: "Fix sign-in" }]);
    expect(notesFor(c, { abc123: [] })).toEqual([]);
    expect(notesFor({ ...c, body: "" }, {})).toEqual([{ area: "Game", text: "Fix sign-in" }]);
  });

  it("leaves out reverts", () => {
    expect(notesFor({ subject: 'Revert "Quarry: gems"', body: "", files: game })).toEqual([]);
  });
});

describe("readReleases", () => {
  let repo: string;
  const run = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
  const commit = (subject: string, file: string, body = "") => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), `${subject}\n${Math.random()}`);
    run("add", "-A");
    run("commit", "-q", "-m", subject, ...(body ? ["-m", body] : []));
  };

  beforeAll(() => {
    repo = mkdtempSync(join(tmpdir(), "release-notes-"));
    run("init", "-q", "-b", "main");
    run("config", "user.email", "test@example.com");
    run("config", "user.name", "Test");
    run("config", "commit.gpgsign", "false");
    run("config", "tag.gpgsign", "false");
    commit("The game", "apps/game/src/a.ts");
    run("tag", "game-v2026.11.12");
    commit("Fishing: bigger fish (#2)", "packages/world/src/fish.ts");
    commit("Tests for fish", "packages/world/src/fish.test.ts");
    run("tag", "game-v2026.11.13");
    commit("Docs only", "docs/readme.md");
    run("tag", "game-v2026.11.13.2");
    commit("Pub: a contract dealer (#3)", "apps/game/src/client/PubView.tsx");
    run("tag", "other-v1");
    commit("Stall: cheaper boots", "apps/game/src/b.ts", "Release-note: The stall sells boots for less.");
  });
  afterAll(() => rmSync(repo, { recursive: true, force: true }));

  it("makes one release per tag, newest first, from the commits since the last", () => {
    const list = readReleases({ cwd: repo });
    expect(list.map((r) => r.id)).toEqual(["game-v2026.11.13.2", "game-v2026.11.13", "game-v2026.11.12"]);
    expect(list[0].notes).toEqual([]);
    expect(list[1].notes).toEqual([{ area: "Fishing", text: "Bigger fish" }]);
    expect(list[2]).toMatchObject({ first: true, notes: [] });
  });

  it("adds what is not tagged yet only when asked", () => {
    const list = readReleases({ cwd: repo, unreleased: true });
    expect(list[0]).toMatchObject({ unreleased: true, notes: [{ area: "Pub", text: "A contract dealer" }, { area: null, text: "The stall sells boots for less." }] });
    expect(list[0].id).toMatch(/^next-[0-9a-f]+$/);
    expect(list).toHaveLength(4);
  });

  it("writes Markdown for a GitHub release", () => {
    const [, fish, first] = readReleases({ cwd: repo });
    expect(releaseMarkdown(fish)).toBe("- **Fishing:** Bigger fish\n");
    expect(releaseMarkdown(first)).toMatch(/first release/);
  });
});

describe("what a player has seen", () => {
  const r = (id: string): Release => ({ id, date: "2026-11-13T00:00:00Z", notes: [] });
  const list = [r("game-v2026.11.13.3"), r("game-v2026.11.13.2"), r("game-v2026.11.13")];

  it("shows the mark until the newest is read", () => {
    expect(hasUnseen(null, list)).toBe(true);
    expect(hasUnseen("game-v2026.11.13", list)).toBe(true);
    expect(hasUnseen("game-v2026.11.13.3", list)).toBe(false);
    expect(hasUnseen(null, [])).toBe(false);
  });

  it("marks the releases since the one last read, or only the newest for a first read", () => {
    expect(unseenCount("game-v2026.11.13", list)).toBe(2);
    expect(unseenCount("game-v2026.11.13.3", list)).toBe(0);
    expect(unseenCount(null, list)).toBe(1);
    expect(unseenCount("gone", list)).toBe(1);
  });

  it("titles a release by its date and update number", () => {
    expect(releaseTitle(r("game-v2026.11.13.9"))).toBe("13 November 2026 · update 9");
    expect(releaseTitle(r("game-v2026.11.13"))).toBe("13 November 2026");
    expect(releaseTitle({ ...r("next-abc"), unreleased: true })).toBe("Coming next");
  });
});

describe("what a newer build brings", () => {
  const r = (id: string, ...lines: string[]): Release => ({ id, date: "2026-11-18T00:00:00Z", notes: lines.map((text) => ({ area: null, text })) });
  const next = (id: string, ...lines: string[]): Release => ({ ...r(id, ...lines), unreleased: true });
  // The newer build's list, as production has it: tagged releases only.
  const server = [r("game-v3", "Bigger fish", "Louder bells"), r("game-v2", "A dealer in the pub"), r("game-v1", "Gems in the quarry")];

  it("names the newest tagged release a build knows, past any untagged commits", () => {
    expect(newestTagged(server)).toBe("game-v3");
    expect(newestTagged([next("next-abc", "Something"), ...server])).toBe("game-v3");
    expect(newestTagged([])).toBeNull();
  });

  it("lists every release after the one the tab is on, newest first", () => {
    expect(releasesSince("game-v1", server).map((x) => x.id)).toEqual(["game-v3", "game-v2"]);
    expect(releasesSince("game-v2", server).map((x) => x.id)).toEqual(["game-v3"]);
  });

  it("lists nothing for a tab on the newest release", () => {
    expect(releasesSince("game-v3", server)).toEqual([]);
  });

  it("lists only the newest for a tab that names no release, or one no longer listed", () => {
    for (const since of [null, undefined, "", "game-v0"]) expect(releasesSince(since, server).map((x) => x.id)).toEqual(["game-v3"]);
    expect(releasesSince("game-v1", [])).toEqual([]);
  });

  it("leaves out lines a staging tab already shows as coming next, and releases with nothing left", () => {
    // The tab was built with one commit not yet tagged; the newer build has that commit under a tag, and two more after it.
    const mine = [next("next-abc", "Bigger fish"), ...server.slice(1)];
    const newer = [next("next-def", "Softer rain"), ...server];
    const incoming = incomingNotes(releasesSince(newestTagged(mine), newer), mine);
    expect(incoming.map((x) => [x.id, x.notes.map((n) => n.text)])).toEqual([["next-def", ["Softer rain"]], ["game-v3", ["Louder bells"]]]);
    // The same build on both sides: its own untagged commits are not news.
    expect(incomingNotes(releasesSince(newestTagged(mine), mine), mine)).toEqual([]);
    // A release with no player-facing lines says nothing.
    expect(incomingNotes([r("game-v4")], server)).toEqual([]);
  });

  it("reads another build's answer, keeping only what is a release", () => {
    const sent = JSON.parse(JSON.stringify([...server.slice(0, 1), { id: 7 }, null, { id: "game-vX", notes: [{ text: "Kept", area: "Pub" }, { text: 3 }, null, { area: "No text" }] }])) as unknown;
    expect(parseReleases(sent)).toEqual([server[0], { id: "game-vX", date: "", notes: [{ area: "Pub", text: "Kept" }] }]);
    for (const not of [undefined, null, "nope", { incoming: [] }]) expect(parseReleases(not)).toEqual([]);
  });
});

describe("releaseAreas", () => {
  it("counts lines by area, most first, ties in order, unnamed last", () => {
    const n = (area: string | null) => ({ area, text: "x" });
    expect(releaseAreas([n(null), n("Hut"), n("Fights"), n("Pub"), n("Fights"), n("Hut"), n("Fights")])).toEqual([
      { area: "Fights", count: 3 },
      { area: "Hut", count: 2 },
      { area: "Pub", count: 1 },
      { area: null, count: 1 },
    ]);
    expect(releaseAreas([])).toEqual([]);
  });
});

describe("release summaries", () => {
  const game = ["apps/game/src/client/App.tsx"];
  const pr = (subject: string, body = "") => ({ subject, body, files: game });

  it("joins the Release-summary trailers of commits that make lines, each once", () => {
    const r = releaseFrom([
      pr("Hut: a bar across the top", "Release-note: Hut: Leave is up top\nRelease-summary: The hut's had a refit"),
      pr("Pub: dice", "Release-summary: The dice are rolling at the pub!"),
      { subject: "Docs: readme", body: "Release-summary: Nobody hears this", files: ["README.md"] },
      pr("Hut: again", "Release-summary: The hut's had a refit"),
    ]);
    expect(r.summary).toBe("The hut's had a refit. The dice are rolling at the pub!");
    expect(r.notes).toHaveLength(3);
  });

  it("says nothing for a skipped commit, and has no summary when none is written", () => {
    expect(releaseFrom([pr("Hut: x", "Release-note: skip\nRelease-summary: Hidden")]).summary).toBeUndefined();
    expect(releaseFrom([pr("Hut: x")]).summary).toBeUndefined();
  });

  it("takes a summary written for the tag over the trailers", () => {
    const r = releaseFrom([pr("Hut: x", "Release-summary: From the trailer")], "game-v1", { "game-v1": "From the overrides." });
    expect(r.summary).toBe("From the overrides.");
  });

  it("takes a summary written for the newest of its commits that has one, before and after the tag", () => {
    const list = [
      { ...pr("Hut: x", "Release-summary: From the trailer"), hash: "aaa" },
      { ...pr("Pub: y"), hash: "bbb" },
      { ...pr("Menu: z"), hash: "ccc" },
    ];
    const written = { aaa: "Older.", bbb: "Newer." };
    expect(releaseFrom(list, undefined, written).summary).toBe("Newer.");
    expect(releaseFrom(list, "game-v1", written).summary).toBe("Newer.");
    expect(releaseFrom(list, "game-v1", { ...written, "game-v1": "For the tag." }).summary).toBe("For the tag.");
  });

  it("puts the summary over the list in the GitHub release, and keeps it through another build's answer", () => {
    const r: Release = { id: "game-v1", date: "", notes: [{ area: "Hut", text: "Leave is up top" }], summary: "A refit." };
    expect(releaseMarkdown(r)).toBe("A refit.\n\n- **Hut:** Leave is up top\n");
    expect(parseReleases([r])[0].summary).toBe("A refit.");
    expect(parseReleases([{ ...r, summary: 3 }])[0].summary).toBeUndefined();
  });
});

describe("notes files", () => {
  const file = "# A heading\n<!-- a comment -->\nSummary: The hut's had a refit\nSummary: and the pub too.\n\n- Hut: every tool hangs up top\n* A line with no area\nloose words\n";

  it("reads its lines and joins its summary lines, leaving out everything else", () => {
    expect(parseNotesFile(file)).toEqual({
      notes: [{ area: "Hut", text: "Every tool hangs up top" }, { area: null, text: "A line with no area" }],
      summary: "The hut's had a refit. and the pub too.",
    });
    expect(parseNotesFile("- Pub: dice\r\n").summary).toBeUndefined();
  });

  it("writes what it reads", () => {
    const r = { notes: [{ area: "Hut", text: "Up top" }, { area: null, text: "Plain" }], summary: "A refit." };
    expect(notesFileText(r)).toBe("Summary: A refit.\n\n- Hut: Up top\n- Plain\n");
    expect(parseNotesFile(notesFileText(r))).toEqual(r);
  });

  it("takes the coming release from the files, then from commits that wrote none", () => {
    const game = ["apps/game/src/a.ts"];
    const coming = comingFrom(["Summary: From a file.\n- Hut: from a file\n"], [
      { subject: "Hut: the commit that wrote the file", body: "", files: [...game, "apps/game/release-notes/next/hut.md"] },
      { subject: "Pub: forgot its file", body: "", files: game },
      { subject: "Docs", body: "", files: ["docs/x.md"] },
      { subject: "Dock: an old trailer", body: "Release-note: Dock: an old line\nRelease-summary: An old summary.", files: game },
    ]);
    expect(coming.notes).toEqual([{ area: "Hut", text: "From a file" }, { area: "Pub", text: "Forgot its file" }, { area: "Dock", text: "An old line" }]);
    expect(coming.summary).toBe("From a file.");
  });
});
