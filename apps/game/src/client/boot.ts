// The opening screen (index.html's #boot) is up from the page's first paint, moved by the browser itself so it
// goes on swinging while the game is busy loading. It is taken away here, once there is something to show in
// its place: the first view of the game, or a screen with no view to wait for.

let going = false;
/** What waits for the game to be on the screen. */
const waiting: (() => void)[] = [];

/** Do something once the opening screen has gone and the page has a moment to spare: work that must not hold it up. */
export function afterBoot(run: () => void) {
  if (going) spare(run);
  else waiting.push(run);
}

/** When the browser next has a moment (Safari cannot say, so there after a second). */
const spare = (run: () => void) => (typeof requestIdleCallback === "function" ? requestIdleCallback(run, { timeout: 3000 }) : setTimeout(run, 1000));

/** Fade the opening screen out and take it away. Nothing happens after the first call. */
export function dismissBoot() {
  if (going) return;
  going = true;
  for (const run of waiting.splice(0)) spare(run);
  const el = document.getElementById("boot");
  if (!el) return;
  el.style.transition = "opacity 280ms ease-out";
  el.style.opacity = "0";
  el.style.pointerEvents = "none";
  setTimeout(() => el.remove(), 340);
}

// Never left up: whatever has gone wrong, the page under it is shown after a while.
setTimeout(dismissBoot, 60_000);
