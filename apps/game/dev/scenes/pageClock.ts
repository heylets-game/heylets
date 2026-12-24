// The page's time, run by hand. Imported before anything else of the page, so that the renderer, the effects and the
// playback all read this clock and set their timers and frames on it, without knowing: a scene can then be stopped at
// any moment, and plays the same way every time, however long a frame takes to draw.

const real = {
  now: performance.now.bind(performance),
  timeout: window.setTimeout.bind(window),
  frame: window.requestAnimationFrame.bind(window),
};
let now = 1000;
let ids = 1_000_000;
const timers = new Map<number, { at: number; run: () => void; every?: number }>();
let frames = new Map<number, (now: number) => void>();

performance.now = () => now;
Date.now = () => now;
const add = (run: TimerHandler, ms = 0, args: unknown[] = [], every?: number) => {
  // (In whole ms, and never none, as a browser has it: time has to pass for one that sets itself again.)
  timers.set(++ids, { at: now + Math.max(1, Math.ceil(ms)), run: () => (run as (...a: unknown[]) => void)(...args), every });
  return ids;
};
const drop = (id?: number) => void timers.delete(id ?? -1);
Object.assign(window, {
  setTimeout: (run: TimerHandler, ms?: number, ...args: unknown[]) => add(run, ms, args),
  setInterval: (run: TimerHandler, ms = 0, ...args: unknown[]) => add(run, ms, args, Math.max(1, ms)),
  clearTimeout: drop,
  clearInterval: drop,
  requestAnimationFrame: (run: (now: number) => void) => (frames.set(++ids, run), ids),
  cancelAnimationFrame: (id: number) => void frames.delete(id),
});

/** One frame's worth of time, in ms. */
export const FRAME_MS = 1000 / 30;

export const clock = {
  now: () => now,
  /** The page's own clock and timers, for what should go on in real time. */
  real,
  /** On by one frame: every timer due by then, in order, and then the frame. What waits on a promise is let run after. */
  async step(ms = FRAME_MS) {
    const until = now + ms;
    for (let n = 0; ; n++) {
      if (n > 5000) throw new Error(`Timers go round and round at ${now} ms.`);
      let due: [number, { at: number; run: () => void; every?: number }] | undefined;
      for (const t of timers) if (t[1].at <= until && (!due || t[1].at < due[1].at)) due = t;
      if (!due) break;
      now = Math.max(now, due[1].at);
      if (due[1].every) due[1].at = now + due[1].every;
      else timers.delete(due[0]);
      due[1].run();
      await null;
    }
    now = until;
    const wanted = frames;
    frames = new Map();
    for (const run of wanted.values()) run(now);
    await null;
  },
  /** Math.random from here on gives the same numbers every time. */
  seed(seed: number) {
    let a = seed;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  },
};
