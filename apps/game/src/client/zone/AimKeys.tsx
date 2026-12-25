// By finger, what Enter, the right button and Esc do while something is aimed: go with what is laid, take the last
// back, and put it away; with what to tap next, where that is not plain.

import { ABILITIES, COMMON_ACTIONS, THROWABLES } from "@heylets/world";
import { type Pick } from "./aiming";

interface Props {
  pick: Pick;
  /** What to tap next, for something picked in steps (aiming.ts aimHintFor). */
  hint: string | null;
  /** Hold to confirm is on (Options). */
  holdOn: boolean;
  fighting: boolean;
  /** The hero already holds a lit torch. */
  torch: boolean;
  onUndo(): void;
  onUse(): void;
  onCancel(): void;
}

export function AimKeys({ pick, hint, holdOn, fighting, torch, onUndo, onUse, onCancel }: Props) {
  const laid = pick.kind === "ability" ? (pick.placed?.length ?? 0) : 0;
  // The words are for what the picture cannot say: picks made in steps, and what a flask or a torch does on yourself.
  // The rest is told only with Hold to confirm on; with it off, holding the slot is what says what an ability is (ui/Hud.tsx).
  const aimWords = hint
      ?? (pick.kind === "item" && THROWABLES[pick.item].drink ? "Tap where to throw it, or yourself to drink it"
        : pick.kind === "item" && THROWABLES[pick.item].light && !torch ? "Tap where to throw it, or yourself to hold it lit"
        : holdOn ? (fighting ? "Hold a finger on the target" : "Tap a target") : null);
  return (
    <div className={`aim-keys timber ${aimWords ? "" : "bare"}`} role="group" aria-label="Aiming">
      {aimWords && (
        <span className="aim-what">
          {holdOn && <strong>{pick.kind === "ability" ? ABILITIES[pick.id].name : pick.kind === "item" ? THROWABLES[pick.item].name : COMMON_ACTIONS[pick.what].name}</strong>}
          <small>{aimWords}</small>
        </span>
      )}
      {pick.kind === "ability" && laid > 0 && (
        <>
          <button type="button" onClick={onUndo}>Undo</button>
          <button type="button" className="primary" onClick={onUse}>Use it</button>
        </>
      )}
      <button type="button" onClick={onCancel}>Cancel</button>
    </div>
  );
}
