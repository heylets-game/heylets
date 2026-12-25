import { pixelGlyphSvg, MORE_ICON, followIconSvg } from "../cameraFollow";
import type { CombatView } from "../cutaway";
import { cutawayButton } from "../cutaway";

/**
 * A touch screen's (or a phone-sized window's) camera buttons: follow your hero, and (on a battle map) the combat
 * view, folded away behind a button of three dots (in the top-left corner on a phone, half way down the right edge
 * on a bigger touch screen) that opens them, with the view's own (`rail`).
 * Two fingers turn and zoom the view, so there are no turning buttons; a computer has keys for all of it (Q E R F C
 * V, listed in the menu's Keys) and shows none of this column on a wide screen (camera.css).
 */
export class CameraButtons {
  readonly root = document.createElement("div");
  /**
   * A place in the column for a view's own buttons (a map's combat log and emotes, on a phone), opened and folded with
   * the camera's: a view draws into it (a React portal), and the column's look styles what is in it.
   */
  readonly rail = document.createElement("div");
  /** The same, for a view's buttons that stay out when the column is folded: just under its button (a map's magnifier, on a phone). */
  readonly pinned = document.createElement("div");
  private readonly followButton = document.createElement("button");
  /** The camera's own, hidden while a game is played in the world. */
  private readonly hidden: HTMLButtonElement[] = [];

  constructor(combat: CombatView, onFollow: () => void) {
    this.root.className = "camera-rotate";
    const fold = document.createElement("button");
    fold.type = "button";
    fold.className = "camera-fold";
    fold.title = "More";
    fold.setAttribute("aria-label", "More: the camera's buttons, and the view's own");
    fold.setAttribute("aria-expanded", "false");
    fold.appendChild(pixelGlyphSvg(MORE_ICON, 8));
    fold.addEventListener("click", () => fold.setAttribute("aria-expanded", String(this.root.classList.toggle("open"))));
    this.root.appendChild(fold);
    this.hidden.push(fold);
    this.pinned.className = "camera-pinned";
    this.root.appendChild(this.pinned);
    this.followButton.type = "button";
    this.followButton.className = "camera-follow";
    this.followButton.appendChild(followIconSvg());
    this.followButton.addEventListener("click", () => onFollow());
    this.root.appendChild(this.followButton);
    this.hidden.push(this.followButton);
    // And the combat view's, under Follow: there only on a battle map (see setCombat).
    this.root.appendChild(cutawayButton(combat));
    // And whatever the view puts in its rail, after the camera's own.
    this.rail.className = "camera-rail";
    this.root.appendChild(this.rail);
  }

  /** The follow button lit (and pressed) while following. */
  showFollow(on: boolean) {
    const b = this.followButton;
    const title = on ? "Following your hero; drag the map to look around (C)" : "Follow your hero (C)";
    b.setAttribute("aria-pressed", String(on));
    b.title = title;
    b.setAttribute("aria-label", "Follow your hero");
  }

  /** Show the camera's own buttons, or hide them (not what a view has put in the column). */
  show(on: boolean) {
    for (const b of this.hidden) b.style.visibility = on ? "" : "hidden";
  }
}
