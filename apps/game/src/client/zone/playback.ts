// Playing out what happened in a fight: each thing is shown at its time on a clock that stops while a blow
// is on its way. A swing, a shot or a spell takes as long as the figure and the effect take to get there,
// which only the renderer knows; so whatever comes of it (the health on the bars, the line in the log, the
// roll's card, whoever falls, and everything after) waits for the blow to land, and not for a guess at it.

/** The clock and timers a playback runs on: the page's, or a test's. */
export type PlaybackClock = {
  now(): number;
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
};

export const PAGE: PlaybackClock = {
  now: () => performance.now(),
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * What goes on beside the playback, in time with the figures and effects and not with the story: a ring that spreads as a
 * gesture ends, the next star of several. A blow holding the playback does not stop these (it may be waiting on them),
 * and a hurried playback does not hurry them, as it does not hurry the gesture. They outlive the update they came of,
 * unless it is cut short.
 */
export type Asides = {
  readonly clock: PlaybackClock;
  /** Run `run` after `ms`. `keep`: even if its update is cut short (someone out of sight has to be seen again). */
  after(ms: number, run: () => void, keep?: boolean): void;
  /** The update being shown is cut short: what is waiting is dropped, but for what is to be kept. `all`: that too. */
  drop(all?: boolean): void;
};

export function asides(clock: PlaybackClock = PAGE): Asides {
  const waiting = new Map<object, { handle: unknown; keep: boolean }>();
  return {
    clock,
    after(ms, run, keep = false) {
      const key = {};
      const handle = clock.set(() => {
        waiting.delete(key);
        run();
      }, Math.max(0, ms));
      waiting.set(key, { handle, keep });
    },
    drop(all = false) {
      for (const [key, w] of waiting) {
        if (w.keep && !all) continue;
        clock.clear(w.handle);
        waiting.delete(key);
      }
    },
  };
}

/** The longest one hold stops the clock for: a blow that never lands (a hidden tab draws nothing) is not waited on for ever. */
export const HOLD_MAX_MS = 2500;

export type Playback = {
  /** Run `run` once the clock reaches `at` ms. Times are asked for in order (never earlier than the last). */
  at(at: number, run: () => void): void;
  /**
   * Stop the clock until the function returned is called (once is enough; later calls do nothing). Called with
   * `upTo`, the clock also jumps ahead to that time if it is short of it: a pause already spent waiting is not waited again.
   * `max`: the longest it is held for, if not the playback's own.
   */
  hold(max?: number): (upTo?: number) => void;
  /**
   * How fast the clock runs from now on: 1 as asked, 2 twice as fast (more is waiting to be shown after this). Only the
   * times between things are hurried: a hold still lasts as long as what it waits on.
   */
  rate(speed: number): void;
  /** Everything not yet shown is dropped. */
  stop(): void;
};

export function playback(clock: PlaybackClock = PAGE, holdMax = HOLD_MAX_MS): Playback {
  const queue: { at: number; run: () => void }[] = [];
  let next = 0;
  /** How far the clock has got, in ms, as of `since` (real time). */
  let reached = 0;
  let since = clock.now();
  let holds = 0;
  let running = false;
  let stopped = false;
  let timer: unknown = null;
  let speed = 1;

  const tick = () => {
    if (holds === 0) reached += (clock.now() - since) * speed;
    since = clock.now();
  };
  const pump = () => {
    if (timer !== null) clock.clear(timer);
    timer = null;
    if (stopped || running) return;
    running = true;
    tick();
    // One at a time: any of them may stop the clock, and what comes after it waits.
    while (holds === 0 && !stopped && next < queue.length && queue[next].at <= reached) queue[next++].run();
    running = false;
    if (holds === 0 && !stopped && next < queue.length) timer = clock.set(pump, (queue[next].at - reached) / speed);
  };

  return {
    at(at, run) {
      queue.push({ at, run });
      // Never run there and then, even at 0: only the first waiting thing has a timer, and the rest are reached in turn.
      if (next === queue.length - 1 && !running && holds === 0 && !stopped && timer === null) timer = clock.set(pump, 0);
    },
    hold(max = holdMax) {
      if (stopped) return () => {};
      tick();
      holds++;
      let done = false;
      const release = (upTo?: number) => {
        if (done) return;
        done = true;
        clock.clear(limit);
        tick();
        if (upTo !== undefined) reached = Math.max(reached, upTo);
        holds--;
        if (holds === 0) pump();
      };
      const limit = clock.set(() => release(), max);
      return release;
    },
    rate(to) {
      if (!(to > 0) || to === speed) return;
      tick();
      speed = to;
      // The timer set for the next thing was set at the old speed.
      if (timer !== null && !running) pump();
    },
    stop() {
      stopped = true;
      if (timer !== null) clock.clear(timer);
      timer = null;
    },
  };
}
