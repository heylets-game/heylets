// Anything in the game, looked at on command (dev/scenes, whose README.md says it all):
//   `pnpm scene chain_lightning` plays it in the game's own renderer and saves one sheet of the moments along it;
//   `pnpm look chain_lightning` opens it in the browser of whoever is at the machine, live and with its sounds.
//
// The browser, and a small server for each checkout's code, are kept by one helper left running in the background, shared
// by everyone on this machine: scenes are taken in turn, so any number of sessions cost one browser. It goes away by
// itself after a while with nothing asked of it.

import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Ask, Kind } from "../dev/scenes/find.ts";

/** What the helper is asked and answers: up by one when that changes, so that a checkout with an older one keeps its own. */
const VERSION = 2;
const PORT = Number(process.env.SCENE_PORT ?? 5190 + VERSION);
const HELPER = `http://127.0.0.1:${PORT}/`;
const IDLE_MS = 10 * 60_000;
/** Kept this long after a page is opened by hand, which may be looked at, and loaded again, for a good while. */
const SHOWN_MS = 4 * 60 * 60_000;
const SHOT_MS = Number(process.env.SCENE_LIMIT_S ?? 100) * 1000;
const GAME = fileURLToPath(new URL("..", import.meta.url));

type Framing = { times?: number[]; around?: number; far?: number; on?: string };
/** With no `scene`: only where its server is, for a page to be opened by hand. */
type Asked = { root: string; scene?: Ask; framing?: Framing };
type Shot = { about: string; sheet: string; told: string[]; seconds: number; spent: object };
type Answer = { shot?: Shot; url?: string; errors: string[]; error?: string };

// ---------- the helper ----------

/** The browser to use: SCENE_BROWSER, or the newest headless one Playwright has put on this machine. */
function browserPath(): string {
  if (process.env.SCENE_BROWSER) return process.env.SCENE_BROWSER;
  const kept = join(homedir(), ".cache/ms-playwright");
  const newest = (() => {
    try {
      return readdirSync(kept).filter((d) => d.startsWith("chromium_headless_shell-")).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]))[0];
    } catch {
      return undefined;
    }
  })();
  if (!newest) throw new Error("No browser found: set SCENE_BROWSER to a Chrome, or run `npx playwright install chromium`.");
  return join(kept, newest, "chrome-headless-shell-linux64/chrome-headless-shell");
}

/** Run a program until it says something that matches, and give back what matched. */
function started(child: ChildProcess, says: RegExp, what: string): Promise<string> {
  return new Promise((done, fail) => {
    let said = "";
    const hear = (chunk: Buffer) => {
      said = (said + chunk.toString()).slice(-8000);
      // (Vite colours what it says.)
      const found = says.exec(said.replace(/\u001b\[[0-9;]*m/g, ""));
      if (found) done(found[1]);
    };
    child.stdout?.on("data", hear);
    child.stderr?.on("data", hear);
    child.once("error", fail);
    child.once("exit", (code) => fail(new Error(`${what} stopped (${code}): ${said.slice(-600)}`)));
    setTimeout(() => fail(new Error(`${what} never started: ${said.slice(-600)}`)), 40_000).unref();
  });
}

/** A browser, spoken to over its own debugging socket. */
class Browser {
  private ids = 0;
  /** The last it said for itself. */
  private said = "";
  private waiting = new Map<number, { done: (v: any) => void; fail: (e: Error) => void }>();
  private listening = new Set<(session: string, method: string, params: any) => void>();
  private readonly socket: WebSocket;
  private readonly child: ChildProcess;
  private readonly profile: string;
  private constructor(socket: WebSocket, child: ChildProcess, profile: string) {
    this.socket = socket;
    this.child = child;
    this.profile = profile;
    child.stderr?.on("data", (d) => (this.said = (this.said + d).slice(-4000)));
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(String(data));
      if (m.id === undefined) return this.listening.forEach((l) => l(m.sessionId, m.method, m.params));
      const w = this.waiting.get(m.id);
      this.waiting.delete(m.id);
      if (m.error) w?.fail(new Error(m.error.message));
      else w?.done(m.result);
    };
    socket.onclose = () => {
      const why = `The browser went away (${child.exitCode ?? child.signalCode ?? "still running"}): ${this.said.slice(-1500)}`;
      for (const w of this.waiting.values()) w.fail(new Error(why));
      this.waiting.clear();
    };
  }

  static async start(): Promise<Browser> {
    const profile = mkdtempSync(join(tmpdir(), "heylets-scenes-"));
    // The graphics card, where there is one to be had: many times faster than drawing in software. (Under WSL it is
    // reached through Mesa's d3d12 driver, which has to be asked for by name.) SCENE_SOFTWARE=1 does without.
    const wsl = existsSync("/dev/dxg");
    const card = !process.env.SCENE_SOFTWARE && (wsl || existsSync("/dev/dri"));
    const child = spawn(
      browserPath(),
      [
        "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--mute-audio", "--window-size=700,560", "--ignore-gpu-blocklist",
        // (No page of this is ever on a screen: none is to be slowed for it.)
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
        ...(card ? ["--use-gl=angle", "--use-angle=gl-egl"] : ["--enable-unsafe-swiftshader"]),
        "about:blank",
      ],
      { env: { ...process.env, ...(card && wsl ? { GALLIUM_DRIVER: "d3d12", MESA_LOADER_DRIVER_OVERRIDE: "d3d12" } : {}) } },
    );
    const url = await started(child, /DevTools listening on (ws:\S+)/, "The browser");
    const socket = new WebSocket(url);
    await new Promise((done, fail) => ((socket.onopen = done), (socket.onerror = () => fail(new Error("The browser would not talk.")))));
    return new Browser(socket, child, profile);
  }

  get alive() {
    return this.socket.readyState === WebSocket.OPEN;
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = ++this.ids;
    return new Promise((done, fail) => {
      this.waiting.set(id, { done, fail });
      this.socket.send(JSON.stringify({ id, method, params, sessionId }));
    });
  }

  /** Open a page, run `code` in it once it can, and give back what that comes to, with whatever went wrong on the page. */
  async run<T>(url: string, code: string, inPieces = false, limit = SHOT_MS): Promise<{ value: T; errors: string[] }> {
    const { targetId } = await this.send("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await this.send("Target.attachToTarget", { targetId, flatten: true });
    const errors: string[] = [];
    /** The last the page said it was at (console.debug), for one that gets stuck. */
    let at = "loading its code";
    const hear = (session: string, method: string, params: any) => {
      if (session !== sessionId) return;
      if (method === "Runtime.consoleAPICalled" && params.type === "debug") at = `${params.args[0]?.value} (${((Date.now() - began) / 1000).toFixed(1)}s in)`;
      if (method === "Runtime.exceptionThrown") errors.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
      if (method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(params.type)) errors.push(params.args.map((a: any) => a.value ?? a.description ?? "").join(" "));
    };
    const began = Date.now();
    this.listening.add(hear);
    try {
      await this.send("Runtime.enable", {}, sessionId);
      await this.send("Page.enable", {}, sessionId);
      const loaded = new Promise<void>((done) => this.listening.add(function once(session, method) {
        if (session === sessionId && method === "Page.loadEventFired") done();
      }));
      await this.send("Page.navigate", { url }, sessionId);
      await loaded;
      const evaluate = (expression: string) => this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      let timer: NodeJS.Timeout | undefined;
      const late = new Promise<never>((_, fail) => {
        timer = setTimeout(() => fail(new Error(`Not done after ${limit / 1000}s, last at: ${at}. The browser: ${this.said.slice(-800)}`)), limit);
      });
      const { result, exceptionDetails } = await Promise.race([evaluate(code), late]).finally(() => clearTimeout(timer));
      if (exceptionDetails) throw new Error([exceptionDetails.exception?.description ?? exceptionDetails.text, ...errors].join("\n"));
      return { value: (inPieces ? JSON.parse(await this.pieces(sessionId, result.value)) : result.value) as T, errors: [...new Set(errors)] };
    } finally {
      this.listening.clear();
      // (Not waited on: a page that is stuck does not close either.)
      this.send("Target.closeTarget", { targetId }).catch(() => {});
    }
  }

  /** An answer too long for one message (a picture): the page keeps it as `__answer`, and it is asked for a piece at a time. */
  private async pieces(sessionId: string, length: number): Promise<string> {
    const size = 400_000;
    let all = "";
    for (let at = 0; at < length; at += size) all += (await this.send("Runtime.evaluate", { expression: `__answer.slice(${at}, ${at + size})`, returnByValue: true }, sessionId)).result.value;
    return all;
  }

  stop() {
    this.child.once("exit", () => rmSync(this.profile, { recursive: true, force: true }));
    this.child.kill("SIGKILL");
  }
}

async function help() {
  let browser: Browser | null = null;
  const servers = new Map<string, { child: ChildProcess; url: Promise<string> }>();
  /** The server of one checkout's code. */
  const served = (root: string): Promise<string> => {
    const have = servers.get(root);
    if (have && have.child.exitCode === null) return have.url;
    const child = spawn(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "--config", join(root, "dev/scenes/vite.config.ts"), "--host", "127.0.0.1", "--port", "5200"], { cwd: root });
    const url = started(child, /(http:\/\/127\.0\.0\.1:\d+)\//, "The scenes' server");
    servers.set(root, { child, url });
    return url;
  };
  const stop = () => {
    browser?.stop();
    for (const s of servers.values()) s.child.kill();
    setTimeout(() => process.exit(0), 300);
  };
  let keep = IDLE_MS;
  const answer = async ({ root, scene, framing }: Asked): Promise<Answer> => {
    const at = await served(root);
    if (!scene) {
      keep = SHOWN_MS;
      return { url: at, errors: [] };
    }
    const url = `${at}/?tool`;
    if (!browser?.alive) browser = await Browser.start();
try {
      const { value, errors } = await browser.run<Shot>(url, `__shoot(${JSON.stringify(scene)}, ${JSON.stringify(framing ?? {})}).then((shot) => (globalThis.__answer = JSON.stringify(shot)).length)`, true);
      return { shot: value, errors };
    } catch (e) {
      // (Whatever it was left in, the next scene starts with a browser of its own.)
      browser.stop();
      browser = null;
      throw e;
    }
  };
  let idle = setTimeout(stop, IDLE_MS);
  /** One at a time, in the order asked. */
  let turn: Promise<unknown> = Promise.resolve();
  createServer((req, res) => {
    // (Asked by this script only: a page on the web cannot send this header here.)
    if (req.headers["x-scene"] !== "1") return void res.writeHead(403).end();
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const asked = body ? (JSON.parse(body) as Asked) : null;
      if (req.url === "/stop") return void (res.end("{}"), stop());
      if (!asked) return void res.end("{}");
      turn = turn.then(async () => {
        clearTimeout(idle);
        const said: Answer = await answer(asked).catch((e: Error) => ({ errors: [], error: e.message }));
        idle = setTimeout(stop, keep);
        res.end(JSON.stringify(said));
      });
    });
  }).on("error", () => process.exit(1)).listen(PORT, "127.0.0.1");
  process.on("SIGTERM", stop);
}

// ---------- asking it ----------

const ask = async (path: string, body?: Asked): Promise<Answer> =>
  (await fetch(HELPER + path, { method: "POST", headers: { "x-scene": "1" }, body: body && JSON.stringify(body) })).json() as Promise<Answer>;
const up = () => ask("").then(() => true, () => false);

/** The scenes' code, asked here with no browser. */
async function inWords<T>(run: (text: typeof import("../dev/scenes/text.ts")) => Promise<T>): Promise<T> {
  // (The little of a page that some of it asks for as it is loaded.)
  Object.assign(globalThis, { location: { search: "", hostname: "localhost" }, document: { hidden: false, getElementById: () => null, querySelectorAll: () => [] } });
  const { createServer: vite } = await import("vite");
  const server = await vite({ configFile: join(GAME, "dev/scenes/vite.config.ts"), server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true, include: [] }, logLevel: "error" });
  try {
    return await run((await server.ssrLoadModule("/text.ts")) as typeof import("../dev/scenes/text.ts"));
  } finally {
    await server.close();
  }
}

/** Open an address in the browser of whoever is at the machine. */
function openPage(url: string): boolean {
  const with_ = process.platform === "darwin" ? "open" : existsSync("/dev/dxg") && existsSync("/usr/bin/wslview") ? "wslview" : "xdg-open";
  const child = spawn(with_, [url], { detached: true, stdio: "ignore" });
  child.on("error", () => {});
  child.unref();
  return child.pid !== undefined;
}

/** A scratch file as the page and the words import it (dev/scenes/vite.config.ts `scratch`). */
const scratchOf = (path: string) => `/scratch/${createHash("sha1").update(readFileSync(path)).digest("hex").slice(0, 12)}/${Buffer.from(path).toString("hex")}.ts`;

const KINDS: Kind[] = ["scene", "ability", "condition", "figure", "gear", "catch", "sound"];
const USAGE = `pnpm scene <name>...   a sheet of pictures of each
pnpm look <name>       opens it in your browser, live and with sound (--url: only say where)
  <name>: a scene, ability, condition, enemy, class, townsperson, piece of gear, catch or sound, by id or name
          ("ability:bite" where it is several things), "scenery", "models", or a scratch file (./mine.ts)
  --by <class or enemy>  who uses the ability     --miss, --crit    how it lands
  --rounds <n>           rounds that go by after  --far <n>         how far off the camera is (12)
  --on <who>             whom it looks at: ann, bob, foe...
pictures only:
  --at 0.6,1.2           these moments, in seconds
  --around 1.2           every frame about this one
  --out <folder>         where they go
pnpm scene <name> --events   what happens, in words, with no browser
pnpm scene --list <kind>     every name of a kind: ${KINDS.join(", ")}
pnpm scene --stop            stops the helper`;

async function main(args: string[]) {
  if (args[0] === "--helper") return help();
  if (args[0] === "--stop") return void (await ask("stop").catch(() => {}));
  const option = (name: string): string | undefined => {
    const i = args.indexOf(name);
    if (i < 0) return undefined;
    if (i + 1 >= args.length) throw new Error(`${name} wants something after it.`);
    return args.splice(i, 2)[1];
  };
  const flag = (name: string) => args.includes(name) && args.splice(args.indexOf(name), 1).length > 0;
  const number = (name: string) => {
    const said = option(name);
    if (said !== undefined && !(Number(said) >= 0)) throw new Error(`${name} wants a number.`);
    return said === undefined ? undefined : Number(said);
  };
  // (pnpm runs this from apps/game: a path is meant from where the command was typed.)
  const typedIn = process.env.INIT_CWD ?? ".";
  const list = option("--list");
  if (list) {
    if (!KINDS.includes(list as Kind)) throw new Error(`--list wants one of ${KINDS.join(", ")}.`);
    return console.log((await inWords((w) => w.listed(list as Kind))).join("\n"));
  }
  const show = flag("--look");
  const urlOnly = flag("--url");
  const events = flag("--events");
  const how: Omit<Ask, "name"> = { by: option("--by"), rounds: number("--rounds"), outcome: flag("--miss") ? "miss" : flag("--crit") ? "crit" : undefined };
  const framing: Framing = { times: option("--at")?.split(",").map(Number), around: number("--around"), far: number("--far"), on: option("--on") };
  const out = resolve(typedIn, option("--out") ?? join(tmpdir(), "heylets-scenes"));
  if (framing.times?.some((t) => !(t >= 0))) throw new Error("--at wants seconds, as in --at 0.6,1.2");
  const stray = args.find((a) => a.startsWith("--"));
  if (stray) throw new Error(`There is no ${stray}.\n${USAGE}`);
  if (args.length === 0) return console.log(USAGE);
  const asks = args.map((name): Ask => {
    const path = resolve(typedIn, name);
    if (!name.endsWith(".ts")) return { name, ...how };
    if (!existsSync(path)) throw new Error(`There is no file ${path}.`);
    return { name, file: scratchOf(path), ...how };
  });

  if (events) {
    for (const lines of await inWords((w) => asks.reduce(async (all, a) => [...(await all), await w.tell(a)], Promise.resolve([] as string[][])))) console.log(lines.join("\n"));
    return;
  }
  if (!(await up())) {
    spawn(process.execPath, ["--experimental-strip-types", fileURLToPath(import.meta.url), "--helper"], { detached: true, stdio: "ignore" }).unref();
    for (let n = 0; !(await up()); n++) {
      if (n > 100) throw new Error(`The scene helper did not start (port ${PORT}).`);
      await new Promise((go) => setTimeout(go, 100));
    }
  }
  if (show) {
    const pages = await inWords((w) =>
      Promise.all(asks.map(async (a) => {
        if (a.file) return w.pageFor(a);
        if (a.name === "scenery") return "/look.html?what=scenery";
        const model = /^models(?::(.+))?$/.exec(a.name);
        if (model) return `/look.html?${new URLSearchParams({ what: "models", ...(model[1] ? { start: model[1] } : {}) })}`;
        const hit = await w.lookUp(a.name);
        if ("near" in hit) throw new Error(`Nothing is called "${a.name}".${hit.near.length > 0 ? ` Did you mean ${hit.near.map((f) => `${f.kind}:${f.id}`).join(", ")}?` : ""}`);
        console.log(`${hit.found.name}, ${hit.found.kind}${hit.also.length > 0 ? ` (there is also ${hit.also.map((f) => `${f.kind}:${f.id}`).join(", ")})` : ""}`);
        return w.pageFor(a, hit.found);
      })),
    );
    const { url, error } = await ask("scene", { root: GAME });
    if (!url) throw new Error(error);
    for (const page of pages) {
      const more = new URLSearchParams([["far", framing.far], ["on", framing.on], ["t", framing.times?.[0]]].filter(([, v]) => v !== undefined).map(([k, v]) => [String(k), String(v)])).toString();
      const at = `${url.replace("127.0.0.1", "localhost")}${page}${more && `&${more}`}`;
      if (!urlOnly) openPage(at);
      console.log(at);
    }
    return;
  }
  mkdirSync(out, { recursive: true });
  for (const scene of asks) {
    const began = Date.now();
    const { shot, errors, error } = await ask("scene", { root: GAME, scene, framing });
    if (!shot) {
      console.error(`${scene.name}: ${error}`);
      process.exitCode = 1;
      continue;
    }
    const file = join(out, `${scene.name.replace(/^.*\//, "").replace(/\.ts$/, "").replace(/[^\w-]+/g, "_")}${scene.outcome ? `-${scene.outcome}` : ""}.png`);
    writeFileSync(file, Buffer.from(shot.sheet.split(",")[1], "base64"));
    console.log(`${file}\n  ${shot.about}\n  ${shot.seconds.toFixed(1)}s of play, taken in ${((Date.now() - began) / 1000).toFixed(0)}s\n  ${shot.told.join(", ")}`);
    if (errors.length > 0) console.log(`  The page said:\n    ${errors.join("\n    ")}`);
  }
}

main(process.argv.slice(2)).catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
