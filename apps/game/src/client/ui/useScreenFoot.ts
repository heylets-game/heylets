// How much of the bottom of the screen a piece takes: from its top to the foot of the window, in screen pixels, kept
// on the page as a CSS variable (`--<name>`) while it is drawn. Whatever floats over the view can then stand clear of
// it wherever its top is, however tall it grows (the turn bar, two rows on a phone: the camera's buttons and the combat
// log keep above it). Gone with the piece, so a rule can fall back to a default with var(--name, 0px).
//
// Measured on the screen, so a rule in the view's own (zoomed) pixels divides it by --ui-z, as --hud-h is.

import { useEffect, type RefObject } from "react";

/**
 * Calls `fn` with how much of the screen's foot is taken, in screen pixels, now and whenever it changes: the most of the
 * variables `names` (as useScreenFoot and the bar, Hud.tsx, keep them), a missing one counting as none.
 */
export function onScreenFoot(names: readonly string[], fn: (px: number) => void): () => void {
  const root = document.documentElement;
  let was = -1;
  const read = () => {
    const now = Math.max(0, ...names.map((n) => parseFloat(root.style.getPropertyValue(`--${n}`)) || 0));
    if (now !== was) fn((was = now));
  };
  read();
  const watch = new MutationObserver(read);
  watch.observe(root, { attributes: true, attributeFilter: ["style"] });
  return () => watch.disconnect();
}

export function useScreenFoot(ref: RefObject<HTMLElement | null>, name: string) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement.style;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      const value = `${Math.max(0, Math.round(innerHeight - top))}px`;
      // Set only when it changes: setting it is itself a change to the page's style, which is watched below.
      if (root.getPropertyValue(`--${name}`) !== value) root.setProperty(`--${name}`, value);
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    // It also moves without changing size when what it stands on does (the bar under the turn bar, whose height is kept
    // on the page's style as --hud-h): looked at again whenever that style changes.
    const moved = new MutationObserver(measure);
    moved.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
    addEventListener("resize", measure);
    return () => {
      watch.disconnect();
      moved.disconnect();
      removeEventListener("resize", measure);
      root.removeProperty(`--${name}`);
    };
  }, [ref, name]);
}
