// Logins through Better Auth (src/server/auth.ts): a new visitor becomes a
// guest, a guest makes an account and keeps their character, an account logs
// back in, a forgotten password is set again with an emailed code, and a
// player from before the move keeps their character through their old cookie.

import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/server/db";
import { heroRoutes } from "../src/server/routes/heroes";
import { signInRoutes, signedInOnly } from "../src/server/routes/session";
import type { AppEnv } from "../src/server/routes/shared";
import { openDb, Stmt } from "./d1";

const ORIGIN = "http://localhost:5180";

function appFor(db: D1Database) {
  const app = new Hono<AppEnv>();
  signInRoutes(app);
  signedInOnly(app);
  app.get("/api/whoami", (c) => c.json(c.get("player")));
  heroRoutes(app);
  const env = { DB: db } as Env;

  // One browser: keeps the cookies it is given and sends them back.
  const jar = new Map<string, string>();
  const call = async (path: string, body?: unknown) => {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    const res = await app.request(
      `${ORIGIN}${path}`,
      {
        method: body === undefined ? "GET" : "POST",
        headers: { origin: ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      env,
      // Work left to run after the answer (a Harbor told of a change) is dropped: there are no Harbors here.
      { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext,
    );
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const eq = pair.indexOf("=");
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      if (!value || attrs.some((a) => /max-age=0\b/i.test(a.trim()))) jar.delete(name);
      else jar.set(name, value);
    }
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, data };
  };
  const whoami = async () => (await call("/api/whoami")).data as { id: string; name: string; email: string | null };
  /** What the client does on a first visit: carry over an old session, or else sign in as a new guest. */
  const visit = async () => {
    if ((await call("/api/auth/resume", {})).status !== 200) expect((await call("/api/auth/sign-in/anonymous", {})).status).toBe(200);
    return whoami();
  };
  return { call, whoami, visit, jar };
}

afterEach(() => vi.restoreAllMocks());

describe("logins", () => {
  it("makes a new visitor a guest, with a player of their own", async () => {
    const { db } = openDb();
    const browser = appFor(db);
    expect((await browser.call("/api/whoami")).status).toBe(401);
    const guest = await browser.visit();
    expect(guest.email).toBeNull();
    expect((await browser.whoami()).id).toBe(guest.id);
  });

  it("keeps a guest's player when they make an account, and logs back in to it", async () => {
    const { db, sql } = openDb();
    const browser = appFor(db);
    const guest = await browser.visit();

    expect((await browser.call("/api/auth/sign-up/email", { email: "Sailor@Example.com", password: "a long password", name: "sailor" })).status).toBe(200);
    const saved = await browser.whoami();
    expect(saved).toMatchObject({ id: guest.id, email: "sailor@example.com" });
    // The guest's account is gone; the player now belongs to the new one.
    expect(sql.prepare("SELECT COUNT(*) AS n FROM auth_user").get()).toEqual({ n: 1 });

    await browser.call("/api/auth/sign-out", {});
    expect((await browser.call("/api/whoami")).status).toBe(401);

    const other = appFor(db);
    expect((await other.call("/api/auth/sign-in/email", { email: "sailor@example.com", password: "wrong password" })).status).toBe(401);
    expect((await other.call("/api/auth/sign-in/email", { email: "sailor@example.com", password: "a long password" })).status).toBe(200);
    expect((await other.whoami()).id).toBe(guest.id);
  });

  it("leaves a guest's player behind when they log in to an account that has one", async () => {
    const { db } = openDb();
    const owner = appFor(db);
    await owner.call("/api/auth/sign-up/email", { email: "owner@example.com", password: "a long password", name: "owner" });
    const ownerPlayer = await owner.whoami();

    const browser = appFor(db);
    await browser.visit();
    expect((await browser.call("/api/auth/sign-in/email", { email: "owner@example.com", password: "a long password" })).status).toBe(200);
    expect((await browser.whoami()).id).toBe(ownerPlayer.id);
  });

  it("sets a new password with an emailed code", async () => {
    const { db } = openDb();
    const first = appFor(db);
    await first.call("/api/auth/sign-up/email", { email: "forgetful@example.com", password: "first password", name: "forgetful" });
    const player = await first.whoami();

    // Without a mail binding the code goes to the log.
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const browser = appFor(db);
    expect((await browser.call("/api/auth/email-otp/send-verification-otp", { email: "forgetful@example.com", type: "forget-password" })).status).toBe(200);
    const code = /code is (\d{6})/.exec(log.mock.calls.map((c) => String(c[0])).join("\n"))?.[1];
    expect(code).toMatch(/^\d{6}$/);

    expect((await browser.call("/api/auth/email-otp/reset-password", { email: "forgetful@example.com", otp: code === "000000" ? "111111" : "000000", password: "second password" })).status).toBe(400);
    expect((await browser.call("/api/auth/email-otp/reset-password", { email: "forgetful@example.com", otp: code, password: "second password" })).status).toBe(200);
    expect((await browser.call("/api/auth/sign-in/email", { email: "forgetful@example.com", password: "second password" })).status).toBe(200);
    expect((await browser.whoami()).id).toBe(player.id);
  });
});

/** A finished hero for a player row, as character creation leaves one. */
function giveHero(sql: DatabaseSync, playerId: string, name: string) {
  sql.prepare("INSERT INTO characters (player_id, name, class_id, status, level, str, int_stat, vit, agi, dex, gold, created_at) VALUES (?, ?, 'qa_paladin', 'active', 1, 5, 5, 5, 5, 5, 0, 0)").run(playerId, name);
}

describe("several heroes to an account", () => {
  it("makes a new hero, switches between them, and a second device takes the last played", async () => {
    const { db, sql } = openDb();
    const desk = appFor(db);
    await desk.call("/api/auth/sign-up/email", { email: "many@example.com", password: "a long password", name: "many" });
    const first = await desk.whoami();
    giveHero(sql, first.id, "First");

    const made = await desk.call("/api/heroes/new", {});
    expect(made.status).toBe(200);
    const second = await desk.whoami();
    expect(second.id).toBe(made.data.id);
    expect(second.id).not.toBe(first.id);
    // A slot with no hero yet is used again, not doubled.
    expect((await desk.call("/api/heroes/new", {})).data.id).toBe(second.id);
    giveHero(sql, second.id, "Second");

    const list = (await desk.call("/api/heroes")).data as { heroes: { id: string; name: string }[]; max: number };
    expect(list.heroes.map((h) => h.name).sort()).toEqual(["First", "Second"]);

    expect((await desk.call("/api/heroes/choose", { id: first.id })).status).toBe(200);
    expect((await desk.whoami()).id).toBe(first.id);

    // Another device has no hero cookie: it plays whichever was played last.
    const phone = appFor(db);
    await phone.call("/api/auth/sign-in/email", { email: "many@example.com", password: "a long password" });
    expect((await phone.whoami()).id).toBe(first.id);
  });

  it("refuses someone else's hero, and a seventh", async () => {
    const { db, sql } = openDb();
    const other = appFor(db);
    await other.call("/api/auth/sign-up/email", { email: "other@example.com", password: "a long password", name: "other" });
    const theirs = await other.whoami();

    const me = appFor(db);
    await me.call("/api/auth/sign-up/email", { email: "me@example.com", password: "a long password", name: "me" });
    expect((await me.call("/api/heroes/choose", { id: theirs.id })).status).toBe(404);

    giveHero(sql, (await me.whoami()).id, "Hero 1");
    for (let i = 2; i <= 6; i++) {
      const slot = await me.call("/api/heroes/new", {});
      expect(slot.status).toBe(200);
      giveHero(sql, slot.data.id as string, `Hero ${i}`);
    }
    expect((await me.call("/api/heroes/new", {})).status).toBe(409);
  });

  it("retires a hero to make room for a new one, who starts from nothing", async () => {
    const { db, sql } = openDb();
    const other = appFor(db);
    await other.call("/api/auth/sign-up/email", { email: "other3@example.com", password: "a long password", name: "other" });
    const theirs = await other.whoami();
    giveHero(sql, theirs.id, "Theirs");

    const me = appFor(db);
    await me.call("/api/auth/sign-up/email", { email: "full@example.com", password: "a long password", name: "me" });
    const ids = [(await me.whoami()).id];
    giveHero(sql, ids[0], "Hero 1");
    for (let i = 2; i <= 6; i++) {
      const slot = await me.call("/api/heroes/new", {});
      ids.push(slot.data.id as string);
      giveHero(sql, ids[i - 1], `Hero ${i}`);
    }
    expect((await me.call("/api/heroes/new", {})).status).toBe(409);
    // Hero 2 is in a world, and in the party.
    sql.prepare("INSERT INTO crews (id, name, created_by, created_at) VALUES ('CREW', 'Cove', ?, 0)").run(ids[1]);
    sql.prepare("INSERT INTO crew_members (crew_id, player_id, joined_at) VALUES ('CREW', ?, 0)").run(ids[1]);
    sql.prepare("UPDATE players SET current_crew_id = 'CREW', party = 1 WHERE id = ?").run(ids[1]);

    expect((await me.call("/api/heroes/retire", { id: theirs.id })).status).toBe(404);
    expect((await me.call("/api/heroes/retire", { id: ids[1] })).status).toBe(200);
    expect(sql.prepare("SELECT COUNT(*) AS n FROM characters WHERE player_id = ?").get(ids[1])).toEqual({ n: 0 });
    expect(sql.prepare("SELECT COUNT(*) AS n FROM crew_members WHERE player_id = ?").get(ids[1])).toEqual({ n: 0 });
    // Still the hero being played, and the retired one is off the list.
    expect((await me.whoami()).id).toBe(ids[5]);
    const list = (await me.call("/api/heroes")).data as { heroes: { name: string }[] };
    expect(list.heroes.map((h) => h.name)).not.toContain("Hero 2");
    expect(list.heroes).toHaveLength(5);
    // The new hero gets a slot of their own, not the retired one's.
    const fresh = await me.call("/api/heroes/new", {});
    expect(fresh.status).toBe(200);
    expect(ids).not.toContain(fresh.data.id);

    // Retiring the hero being played leaves the device on another of them.
    giveHero(sql, fresh.data.id as string, "Hero 7");
    expect((await me.call("/api/heroes/retire", { id: fresh.data.id })).status).toBe(200);
    expect(ids).toContain((await me.whoami()).id);
  });

  it("brings a guest's hero into the account they log in to, and keeps playing it", async () => {
    const { db, sql } = openDb();
    const owner = appFor(db);
    await owner.call("/api/auth/sign-up/email", { email: "owner2@example.com", password: "a long password", name: "owner" });
    giveHero(sql, (await owner.whoami()).id, "Owner's");

    const browser = appFor(db);
    const guest = await browser.visit();
    giveHero(sql, guest.id, "Guest's");
    expect((await browser.call("/api/auth/sign-in/email", { email: "owner2@example.com", password: "a long password" })).status).toBe(200);
    // The guest's hero was played most recently, so it is the one still being played.
    expect((await browser.whoami()).id).toBe(guest.id);
    const names = ((await browser.call("/api/heroes")).data as { heroes: { name: string }[] }).heroes.map((h) => h.name).sort();
    expect(names).toEqual(["Guest's", "Owner's"]);
  });
});

describe("players from before Better Auth", () => {
  /** A database at the migration before Better Auth, with an old player and session in it, then the rest applied. */
  function oldDatabase(setUp: (sql: DatabaseSync) => void) {
    const dir = new URL("../migrations/", import.meta.url);
    const files = readdirSync(dir).sort();
    const sql = new DatabaseSync(":memory:");
    const at = files.indexOf("0060_better_auth.sql");
    for (const file of files.slice(0, at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
    setUp(sql);
    for (const file of files.slice(at)) sql.exec(readFileSync(new URL(file, dir), "utf8"));
    const db = {
      prepare: (text: string) => new Stmt(sql, text),
      async exec(text: string) {
        sql.exec(text);
        return { count: 0, duration: 0 };
      },
      async batch(stmts: Stmt[]) {
        return stmts.map((s) => s.exec());
      },
    } as unknown as D1Database;
    return { sql, db };
  }

  it("keeps a guest's character through their old session cookie, once", async () => {
    const { db, sql } = oldDatabase((sql) => {
      sql.prepare("INSERT INTO players (id, name, created_at) VALUES ('old-guest', 'Guest', 1700000000000)").run();
      sql.prepare("INSERT INTO sessions (token, player_id, created_at) VALUES ('old-token', 'old-guest', 1700000000000)").run();
    });
    expect(sql.prepare("SELECT isAnonymous, emailVerified FROM auth_user WHERE id = 'old-guest'").get()).toEqual({ isAnonymous: 1, emailVerified: 0 });

    const browser = appFor(db);
    browser.jar.set("gq_session", "old-token");
    expect((await browser.call("/api/auth/resume", {})).status).toBe(200);
    expect(await browser.whoami()).toMatchObject({ id: "old-guest", email: null });
    expect(browser.jar.has("gq_session")).toBe(false);

    // The old token is spent: it carries nobody over a second time.
    const thief = appFor(db);
    thief.jar.set("gq_session", "old-token");
    expect((await thief.call("/api/auth/resume", {})).status).toBe(404);
  });

  it("lets a player who signed in by email set a password and keep their character", async () => {
    const { db } = oldDatabase((sql) => {
      sql.prepare("INSERT INTO players (id, name, email, created_at) VALUES ('old-sailor', 'Sailor', 'old@example.com', 1700000000000)").run();
    });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const browser = appFor(db);
    await browser.call("/api/auth/email-otp/send-verification-otp", { email: "old@example.com", type: "forget-password" });
    const code = /code is (\d{6})/.exec(log.mock.calls.map((c) => String(c[0])).join("\n"))?.[1];
    expect((await browser.call("/api/auth/email-otp/reset-password", { email: "old@example.com", otp: code, password: "a new password" })).status).toBe(200);
    expect((await browser.call("/api/auth/sign-in/email", { email: "old@example.com", password: "a new password" })).status).toBe(200);
    expect(await browser.whoami()).toMatchObject({ id: "old-sailor", email: "old@example.com" });
  });
});
