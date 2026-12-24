// The page a scene is seen on. Opened by hand it plays, stops, steps and starts over; asked by the scene tool
// (`__shoot`), it plays the scene once and gives back one picture of the moments along it.

import { clock, FRAME_MS } from "./pageClock";
import { audio } from "../../src/client/audio/engine";
import type { Scene } from "./board";
import { sceneFor, type Ask } from "./find";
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

/** What of a scene is pictured, and from where. */
interface Framing {
  /** The moments, in seconds; left out, spread evenly over it. */
  times?: number[];
  /** Every frame about this moment, in place of `times`: to see something that is there and gone. */
  around?: number;
  far?: number;
  /** Who the camera looks at, where they stand at the start. */
  on?: string;
}
const framed = (scene: Scene, { far, on }: Framing): Scene => {
  if (!on) return { ...scene, far: far ?? scene.far };
  const units = scene.board().units;
  const who = units.find((u) => u.id === on || u.name.toLowerCase() === on.toLowerCase());
  if (!who) throw new Error(`Nobody in it is called "${on}": there are ${units.map((u) => u.id).join(", ")}.`);
  return { ...scene, look: who.pos, far: far ?? scene.far };
};

/**
 * Play a scene through and lay moments of it out on a sheet: at `times` (seconds), or spread evenly over it. (How long it
 * takes is known only at its end: so one is taken every so often, and each time there are too many, every other is let go.)
 */
async function shoot(ask: Ask, framing: Framing = {}): Promise<{ about: string; sheet: string; told: string[]; seconds: number; spent: typeof spent }> {
  const scene = framed(await sceneFor(ask), framing);
  const { around } = framing;
  const times = around === undefined ? (framing.times ?? []) : Array.from({ length: MOST }, (_, i) => around + ((i - MOST / 2) * FRAME_MS) / 1000).filter((t) => t >= 0);
  const s = await setUp(scene, el("view"));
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
  return { about: scene.about, sheet: sheetOf(shots, s), told: s.told.map((t) => `${(t.at / 1000).toFixed(2)}s ${t.ev.t}`), seconds: (clock.now() - began) / 1000, spent };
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

/**
 * Gone through once unseen, for the sounds it asks for, and put back: they can then be had ready before it is played. (One
 * asked for that is still to be loaded comes too late, and is not heard.)
 */
async function heardIn(s: Stage): Promise<(string | string[])[]> {
  const heard: (string | string[])[] = [];
  const play = audio.play;
  audio.play = (names) => void heard.push(names);
  s.play();
  for (let after = 0; after < TAIL_MS; after = s.over() ? after + FRAME_MS : 0) await s.step(false);
  audio.play = play;
  await s.again();
  return heard;
}

/** Opened by hand: `t` has it stopped that many seconds in. It waits for a click to begin, as a browser lets no sound out before one. */
async function show(scene: Scene, stopAt: number | null) {
  document.body.classList.add("shown");
  const bar = el("bar");
  bar.textContent = "Setting up…";
  const s = await setUp(scene, el("view"));
  const heard = await heardIn(s);
  let began = clock.now();
  const seconds = () => (clock.now() - began) / 1000;
  /** How fast time goes: 0, stopped. */
  let speed = 0;
  let started = false;
  let over = false;
  /** Time is being gone through at once, and not to be stepped by the page's frames as well. */
  let busy = false;
  /** What was asked for while it was busy: done next, the last of it only. */
  let wanted: (() => void) | null = null;
  let ended = 0;
  /** Whatever goes wrong is said, rather than leaving buttons that do nothing. */
  const wrong = (e: unknown) => {
    speed = 0;
    time.textContent = `It broke: ${e instanceof Error ? e.message : String(e)}`;
    console.error(e);
  };
  const from = async (t: number, then: number) => {
    if (busy) return void (wanted = () => void from(t, then));
    busy = true;
    document.getElementById("begin")?.remove();
    try {
      if (started) await s.again();
      started = true;
      over = false;
      began = clock.now();
      s.play();
      while (seconds() < t) await s.step(false);
      await s.step(true);
      go(then);
    } catch (e) {
      wrong(e);
    } finally {
      busy = false;
    }
    const next = wanted;
    wanted = null;
    next?.();
  };
  /** Nothing of it is playing: not begun, or played right through. */
  const idle = () => !started || (over && seconds() > ended + TAIL_MS / 1000);
  bar.textContent = "";
  const button = (label: string, run: () => void) => Object.assign(bar.appendChild(document.createElement("button")), { textContent: label, onclick: run });
  const time = document.createElement("span");
  /** Go on at this speed, the button for it marked. */
  const go = (at: number) => {
    speed = at;
    for (const [b, its] of [[stop, 0], [quarter, 0.25], [play, 1]] as const) b.classList.toggle("on", its === at);
  };
  /** Go on at this speed from where it is; from the start, if there is nothing of it left to play. */
  const goOn = (at: number) => (idle() || busy ? void from(0, at) : go(at));
  button("Start over", () => void from(0, speed || 1));
  button("−0.2s", () => void from(Math.max(0, seconds() - 0.2), 0));
  const stop = button("Stop", () => go(0));
  button("One frame", () => {
    if (idle()) return void from(0, 0);
    go(0);
    if (!busy) s.step(true).catch(wrong);
  });
  const quarter = button("Quarter speed", () => goOn(0.25));
  const play = button("Play", () => goOn(1));
  s.view.canvas.addEventListener("webglcontextlost", () => wrong(new Error("the browser dropped its picture (too many scenes open at once?). Close some and reload this one.")));
  const loop = Object.assign(document.createElement("input"), { type: "checkbox" });
  const label = bar.appendChild(document.createElement("label"));
  label.appendChild(loop);
  label.appendChild(document.createTextNode(" Over and over"));
  bar.appendChild(time);
  bar.appendChild(document.createTextNode(scene.about));
  let owed = 0;
  let last = clock.real.now();
  const tick = async () => {
    const now = clock.real.now();
    owed = Math.min(200, owed + (now - last) * speed);
    last = now;
    while (owed >= FRAME_MS && !busy) {
      owed -= FRAME_MS;
      await s.step(owed < FRAME_MS).catch(wrong);
    }
    if (started && !busy && speed > 0) time.textContent = `${seconds().toFixed(2)}s`;
    if (started && s.over() && !over) {
      over = true;
      ended = seconds();
    }
    if (loop.checked && over && !busy && seconds() > ended + TAIL_MS / 1000) void from(0, speed || 1);
    clock.real.frame(() => void tick());
  };
  await s.step(true);
  if (stopAt !== null) await from(stopAt, 0);
  else {
    const begin = Object.assign(el("view").appendChild(document.createElement("button")), { id: "begin", textContent: "▶ Play" });
    begin.onclick = async () => {
      begin.textContent = "Loading its sounds…";
      // (Not for ever: with no sound to be had, it is still to be seen.)
      await Promise.race([audio.ready(heard), new Promise((go) => clock.real.timeout(go as () => void, 5000))]);
      // (Unless a button below has begun it meanwhile.)
      if (!started) void from(0, 1);
    };
  }
  void tick();
}

Object.assign(window, { __shoot: shoot });
const asked = new URLSearchParams(location.search);
const said = (key: string) => asked.get(key) ?? undefined;
const name = said("name") ?? said("file");
if (!asked.has("tool")) {
  for (const n of Object.keys(SCENES)) el("list").appendChild(Object.assign(document.createElement("a"), { href: `?name=${n}`, textContent: n }));
  if (name)
    sceneFor({ name, file: said("file"), by: said("by"), outcome: said("outcome") as Ask["outcome"], rounds: said("rounds") ? Number(said("rounds")) : undefined })
      .then((scene) => show(framed(scene, { on: said("on"), far: said("far") ? Number(said("far")) : undefined }), said("t") ? Number(said("t")) : null))
      .catch((e: Error) => (el("bar").textContent = e.message));
}
