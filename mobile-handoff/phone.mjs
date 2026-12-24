// Phone-emulating driver for The Harbor of Heylets. Real Chrome (headless, GPU), real touch events through CDP.
//   import { open, PORTRAIT, LANDSCAPE, SMALL } from ".../phone.mjs";
//   const w = await open("http://localhost:5201");
//   const ann = await w.player("Ann", "paladin"); await ann.found("Crewname"); await ann.harbor();
//   const bob = await w.player("Bob", "mage", { size: LANDSCAPE }); await bob.join(ann.crew); await bob.harbor();
import { chromium } from "playwright-core";
export const PORTRAIT = { width: 390, height: 844 };   // iPhone 14
export const SMALL = { width: 360, height: 640 };      // small Android / browser bars showing
export const LANDSCAPE = { width: 844, height: 390 };
export const SMALL_LANDSCAPE = { width: 667, height: 330 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let seq = 0;

export async function open(base) {
  const browser = await chromium.launch({ ...(process.env.PHONE_CHROME ? { executablePath: process.env.PHONE_CHROME } : { channel: "chrome" }), headless: true, args: ["--mute-audio", "--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--enable-gpu", "--use-angle=d3d11"] : ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]), "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
  return {
    browser,
    close: () => browser.close(),
    async player(name, classId, { size = PORTRAIT, touch = true, confirm = true } = {}) {
      const ctx = await browser.newContext({ viewport: size, screen: size, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2, ...(touch ? { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36" } : {}) });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      const errors = [];
      page.on("pageerror", (e) => errors.push("pageerror: " + e.message));
      page.on("console", (m) => m.type() === "error" && errors.push("console: " + m.text().slice(0, 300)));
      const pt = (x, y) => [{ x, y, radiusX: 8, radiusY: 8, force: 1, id: 1 }];
      const p = {
        page, ctx, cdp, errors, sleep, crew: null, name,
        /** Call the game's own HTTP API as this player. No body: GET. */
        api: (path, body) => page.evaluate(async ([path, body]) => { const r = await fetch(path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(path + " " + r.status + " " + JSON.stringify(j)); return j; }, [path, body]),
        async found(crewName) { p.crew = (await p.api("/api/crew", { name: crewName })).crew.id; return p.crew; },
        async join(code) { p.crew = (await p.api("/api/crew/join", { code })).crew.id; },
        /** Another hero of this account, put in the party. Call after found/join, in town. */
        async partyHero(heroName, cls) {
          const was = (await p.api("/api/me")).player.id;
          const { id } = await p.api("/api/heroes/new", {});
          await p.api("/api/character/roll", { classId: cls, name: `${heroName}${Date.now().toString(36).slice(-4)}${seq++}`.slice(0, 20) }); await p.api("/api/character/confirm", { picks: {} });
          await p.api("/api/heroes/choose", { id: was }); await p.api("/api/party/add", { id }); return id;
        },
        /** Go to a view by hash ("" is the Harbor, "#pub", "#atlas", "#zone/ABCD") with a full load. */
        async go(hash = "") { await page.goto(`${base}/?t=${Date.now()}${hash}`, { waitUntil: "load" }); await sleep(500); },
        async harbor() { await p.go(""); await page.waitForFunction(() => !!window.__harbor, null, { timeout: 60000 }); await sleep(1200); },
        /** A dev map of its own: options as in the dev toolbox's Maps tab (zoneOptions). */
        async map(options = {}) { const { code } = await p.api("/api/dev/zone", options); await p.go(`#zone/${code}`); await page.waitForFunction(() => !!window.__gqZone, null, { timeout: 60000 }); await sleep(1200); return code; },
        resize: (s) => page.setViewportSize(s),
        shot: (file) => page.screenshot({ path: file, scale: "css" }),
        // --- fingers. x,y are screen CSS pixels; or give a selector / locator, whose middle is used.
        async at(target) { if (Array.isArray(target)) return target; const l = typeof target === "string" ? page.locator(target).first() : target; const b = await l.boundingBox(); if (!b) throw new Error("not on screen: " + target); return [b.x + b.width / 2, b.y + b.height / 2]; },
        /** A tap where the thing is, whatever is on top (as a finger does). Use hit() to see what is on top. */
        async tap(target) { const [x, y] = await p.at(target); await page.touchscreen.tap(x, y); await sleep(350); },
        async hold(target, ms = 700) { const [x, y] = await p.at(target); await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(x, y) }); await sleep(ms); await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(350); },
        /** `hold`: ms kept down before letting go; `mid`: called with the finger still down, for a picture. */
        async drag(from, to, { steps = 14, mid, hold = 80 } = {}) {
          const [x0, y0] = await p.at(from), [x1, y1] = await p.at(to);
          await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: pt(x0, y0) }); await sleep(40);
          for (let i = 1; i <= steps; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: pt(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps) }); await sleep(16); }
          await sleep(hold); if (mid) await mid();
          await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(400);
        },
        /** Two fingers: from `a` px apart to `b` px apart about a point. */
        async pinch([cx, cy], a, b, steps = 14) { const two = (d) => [{ x: cx - d / 2, y: cy, id: 1 }, { x: cx + d / 2, y: cy, id: 2 }]; await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: two(a) }); for (let i = 1; i <= steps; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: two(a + ((b - a) * i) / steps) }); await sleep(16); } await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(300); },
        /** What a finger at the middle of the target would really land on. */
        async hit(target) { const [x, y] = await p.at(target); return page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.tagName}.${String(e.className?.baseVal ?? e.className)} "${(e.textContent ?? "").trim().slice(0, 40)}"` : null; }, [x, y]); },
        /** Buttons, links and fields that are off the screen, covered by something else, or too small for a finger; and sideways page scroll. Hints only: look at the picture too. */
        audit: (min = 32) => page.evaluate((min) => {
          const out = [], W = innerWidth, H = innerHeight;
          if (document.documentElement.scrollWidth > W + 1) out.push(`page scrolls sideways: ${document.documentElement.scrollWidth} > ${W}`);
          const scrolls = (e) => { for (let n = e.parentElement; n; n = n.parentElement) { const s = getComputedStyle(n); if (/(auto|scroll)/.test(s.overflowY + s.overflowX) && (n.scrollHeight > n.clientHeight + 1 || n.scrollWidth > n.clientWidth + 1)) return true; } return false; };
          for (const e of document.querySelectorAll("button, a[href], input, select, textarea, [role=button], [role=tab]")) {
            const r = e.getBoundingClientRect(), s = getComputedStyle(e); if (!r.width || !r.height || s.visibility === "hidden" || s.opacity === "0" || s.pointerEvents === "none") continue;
            const who = `<${e.tagName.toLowerCase()} .${String(e.className).trim().split(/\s+/).join(".")}> "${(e.getAttribute("aria-label") || e.textContent || e.title || "").trim().slice(0, 40)}" [${[r.x, r.y, r.width, r.height].map(Math.round)}]`;
            if (r.left < -1 || r.right > W + 1 || r.top < -1 || r.bottom > H + 1) { out.push(`${scrolls(e) ? "scrolled away" : "OFF SCREEN"}: ${who}`); continue; }
            const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
            if (t && t !== e && !e.contains(t) && !t.contains(e)) out.push(`COVERED by ${t.tagName.toLowerCase()}.${String(t.className?.baseVal ?? t.className).trim().split(/\s+/).join(".")}: ${who}`);
            if (Math.min(r.width, r.height) < min) out.push(`small: ${who}`);
          }
          return out;
        }, min),
      };
      await page.goto(`${base}/`, { waitUntil: "load" });
      await p.api("/api/me").catch(() => p.api("/api/auth/sign-in/anonymous", {}));
      if (classId) { await p.api("/api/character/roll", { classId, name: `${name} ${Date.now().toString(36).slice(-5)}${seq++}`.slice(0, 20) }); if (confirm) await p.api("/api/character/confirm", { picks: {} }); }
      return p;
    },
  };
}
