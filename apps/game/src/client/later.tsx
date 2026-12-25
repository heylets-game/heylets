// A screen that is not in the game's first download: fetched in the background once the game is up, or the moment
// it is opened if that comes first.
//
// Unlike React's `lazy`, a screen already fetched is drawn at once, with no moment of waiting in between, and a
// fetch that failed in the background is simply tried again when the screen is wanted.
//
// Its stylesheets do not come later with it: list them in sheets.ts.

import { useEffect, useState, type ComponentType } from "react";
import { holdPicture } from "./render/handover";

/** How long a screen may take to come before the wait is put into words, in milliseconds. */
const WORDS_MS = 400;

export type Later<P> = ComponentType<P> & {
  /** Fetch it now, ready for when it is opened. Never fails: what went wrong comes out when it is opened. */
  ahead(): Promise<void>;
};

/** A screen fetched by `load`, to be used like any other component. */
export function later<P extends object>(load: () => Promise<ComponentType<P>>): Later<P> {
  let got: ComponentType<P> | null = null;
  let coming: Promise<void> | null = null;
  const fetch = () =>
    (coming ??= load().then(
      (screen) => {
        got = screen;
      },
      (e: unknown) => {
        coming = null;
        throw e;
      },
    ));

  function Screen(props: P) {
    const [failed, setFailed] = useState<Error | null>(null);
    const [, setCame] = useState(false);
    useEffect(() => {
      if (got) return;
      let gone = false;
      fetch().then(
        () => gone || setCame(true),
        // Most often a tab from before the last release, asking for a file the server no longer has.
        (cause: unknown) => gone || setFailed(new Error("This part of the game could not be fetched.", { cause })),
      );
      return () => {
        gone = true;
      };
    }, []);
    if (failed) throw failed;
    const Got = got;
    return Got ? <Got {...props} /> : <Waiting />;
  }
  return Object.assign(Screen, { ahead: () => fetch().catch(() => {}) });
}

/** The picture of the last place stays up (render/handover.ts), with a word that the next is coming if it takes long. */
function Waiting() {
  const [long, setLong] = useState(false);
  useEffect(holdPicture, []);
  useEffect(() => {
    const t = setTimeout(() => setLong(true), WORDS_MS);
    return () => clearTimeout(t);
  }, []);
  // (Over the picture, which has a position of its own.)
  return long ? <div className="centre" style={{ position: "relative" }}><div className="panel" role="status">Setting out…</div></div> : null;
}
