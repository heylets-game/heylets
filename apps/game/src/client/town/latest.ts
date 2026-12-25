/**
 * A set of callbacks that always calls the newest version of each: for handing to something made once (a renderer) by
 * something made again on every render (a view). Only the ones `first` has are there, so whoever asks whether a
 * callback was given is told the truth.
 */
export function throughLatest<T extends object>(first: T, now: () => T): T {
  const out: Record<string, unknown> = {};
  for (const [name, given] of Object.entries(first)) {
    if (typeof given === "function") out[name] = (...args: unknown[]) => (now() as Record<string, (...a: unknown[]) => unknown>)[name](...args);
  }
  return out as T;
}
