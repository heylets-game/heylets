// The page a scene is seen on. Opened by hand it plays, stops, steps and starts over; asked by the scene tool
// (`__shoot`), it plays the scene once and gives back one picture of the moments along it.

import { clock, FRAME_MS } from "./pageClock";
import { SCENES } from "./scenes";
import { setUp, spent, type Stage } from "./stage";

const el = (id: string) => document.getElementById(id)!;

/** What goes on after the last thing told is seen for this long. */
const TAIL_MS = 1200;
/** The most a scene is played for. */
const LONGEST_MS = 40_000;
/** The most pictures on one sheet with no times asked for; the size of one; and how many go side by side. */
const MOST = 16;
const SHOT = { w: 480, h: 330, across: 4, words: 34 };

interface Shot { at: number; picture: HTMLCanvasElement }

/**
 * Play a scene through and lay moments of it out on a sheet: at `times` (seconds), or spread evenly over it. (How long it
 * takes is known only at its end: so one is taken every so often, and each time there are too many, every other is let go.)
 */
async function shoot(name: string, times: number[] = []): Promise<{ sheet: string; told: string[]; seconds: number; spent: typeof spent }> {
  const s = await setUp(SCENES[name], el("view"));
  let shots: Shot[] = [];
  const wanted = times.map((t) => t * 1000).sort((a, b) => a - b);
  let every = 200;
  let next = 0;
  let quietFrom: number | null = null;
  const began = clock.now();
  const take = (at: number) => {
    const picture = document.createElement("canvas");
    picture.width = SHOT.w;
    picture.height = SHOT.h;
    picture.getContext("2d")!.drawImage(s.view.canvas, 0, 0, SHOT.w, SHOT.h);
    shots.push({ at, picture });
  };
  // How it stood before any of it.
  if (wanted.length === 0) {
    await s.step(true);
    take(0);
  }
  s.play();
  for (let n = 0; ; n++) {
    const at = clock.now() - began + FRAME_MS;
    const due = wanted.length > 0 ? at >= wanted[0] : at >= next;
    // (Drawn twice before one is kept: some of a frame, shadows and what is mirrored, is a frame behind.)
    const soon = wanted.length > 0 ? at + FRAME_MS >= wanted[0] : at + FRAME_MS >= next;
    await s.step(due || soon);
    if (due) {
      take(at);
      if (wanted.length > 0) wanted.shift();
      else {
        next = at + every;
        if (shots.length > MOST) {
          shots = shots.filter((_, i) => i % 2 === 0);
          every *= 2;
          next = shots[shots.length - 1].at + every;
        }
      }
    }
    if (n % 10 === 0) await new Promise((go) => clock.real.timeout(go as () => void, 0));
    quietFrom = s.over() ? (quietFrom ?? at) : null;
    if (times.length > 0 ? wanted.length === 0 : quietFrom !== null && at - quietFrom > TAIL_MS) break;
    if (at > LONGEST_MS) throw new Error(`Still playing after ${LONGEST_MS / 1000}s.`);
  }
  return { sheet: sheetOf(shots, s), told: s.told.map((t) => `${(t.at / 1000).toFixed(2)}s ${t.ev.t}`), seconds: (clock.now() - began) / 1000, spent };
}

/** The shots side by side, each with its time and what was told since the one before. */
function sheetOf(shots: Shot[], s: Stage): string {
  const sheet = document.createElement("canvas");
  const across = Math.min(SHOT.across, shots.length);
  sheet.width = across * SHOT.w;
  sheet.height = Math.ceil(shots.length / across) * (SHOT.h + SHOT.words);
  const ctx = sheet.getContext("2d")!;
  ctx.fillStyle = "#1f2640";
  ctx.fillRect(0, 0, sheet.width, sheet.height);
  shots.forEach((shot, i) => {
    const x = (i % across) * SHOT.w;
    const y = Math.floor(i / across) * (SHOT.h + SHOT.words);
    ctx.drawImage(shot.picture, x, y);
    const since = i > 0 ? shots[i - 1].at : -1;
    const told = s.told.filter((t) => t.at > since && t.at <= shot.at).map((t) => t.ev.t);
    ctx.fillStyle = "#e8dcc0";
    ctx.font = "bold 15px monospace";
    ctx.fillText(`${(shot.at / 1000).toFixed(2)}s`, x + 6, y + SHOT.h + 22);
    ctx.font = "13px monospace";
    ctx.fillText([...new Set(told)].join(" "), x + 70, y + SHOT.h + 22, SHOT.w - 78);
  });
  return sheet.toDataURL("image/png");
}

/** Opened by hand: ?scene=, and ?t= to have it stopped that many seconds in. */
async function show(name: string, stopAt: number | null) {
  const bar = el("bar");
  bar.textContent = "Setting up…";
  const s = await setUp(SCENES[name], el("view"));
  const began = clock.now();
  const seconds = () => (clock.now() - began) / 1000;
  s.play();
  while (stopAt !== null && seconds() < stopAt) await s.step(false);
  let speed = stopAt === null ? 1 : 0;
  bar.textContent = "";
  const button = (label: string, run: () => void) => Object.assign(bar.appendChild(document.createElement("button")), { textContent: label, onclick: run });
  const time = document.createElement("span");
  const go = (t?: number) => (location.search = `?scene=${name}${t === undefined ? "" : `&t=${Math.max(0, t).toFixed(2)}`}`);
  button("Start over", () => go());
  button("−0.2s", () => go(seconds() - 0.2));
  button("Stop", () => (speed = 0));
  button("One frame", () => { speed = 0; void s.step(true); });
  button("Quarter speed", () => (speed = 0.25));
  button("Play", () => (speed = 1));
  bar.appendChild(time);
  bar.appendChild(document.createTextNode(SCENES[name].about));
  let owed = 0;
  let last = clock.real.now();
  const tick = async () => {
    const now = clock.real.now();
    owed = Math.min(200, owed + (now - last) * speed);
    last = now;
    while (owed >= FRAME_MS) {
      owed -= FRAME_MS;
      await s.step(owed < FRAME_MS);
    }
    time.textContent = `${seconds().toFixed(2)}s`;
    clock.real.frame(() => void tick());
  };
  await s.step(true);
  void tick();
}

Object.assign(window, { __shoot: shoot, __spent: spent, __scenes: () => Object.entries(SCENES).map(([name, s]) => `${name}: ${s.about}`) });
const asked = new URLSearchParams(location.search);
const name = asked.get("scene");
if (!asked.has("tool")) {
  for (const n of Object.keys(SCENES)) el("list").appendChild(Object.assign(document.createElement("a"), { href: `?scene=${n}`, textContent: n }));
  if (name && SCENES[name]) void show(name, asked.has("t") ? Number(asked.get("t")) : null);
}
