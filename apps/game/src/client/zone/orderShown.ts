// The fight's order of turns as the strip along the top shows it (InitiativeStrip): everyone in the picture on screen, in order.

import type { ComponentProps } from "react";
import { FALLEN_INIT, shieldOf, type Shown } from "@heylets/world";
import { spriteDataUrl } from "../render/sprites";
import { InitiativeStrip } from "./InitiativeStrip";

/** `spot`: whoever the picture is showing act right now, if anyone: it is their turn as drawn, whoever the server waits on. */
export function orderShown(shown: Shown, shownFight: NonNullable<Shown["encounter"]>, spot: string | null, isMine: (id: string) => boolean): ComponentProps<typeof InitiativeStrip>["units"] {
  return shownFight.order.flatMap((id) => {
    const u = shown.units.find((x) => x.id === id);
    if (!u || u.lost) return [];
    const hidden = shown.dark.includes(id);
    return [{
      id, name: u.name, side: u.side, portrait: hidden ? "" : spriteDataUrl(u.kind, u.outfit, false, u.side === "hero" ? undefined : u.id), hp: u.hp, maxHp: u.maxHp, shield: shieldOf(u), init: shownFight.init[id] === FALLEN_INIT ? undefined : (shownFight.init[id] ?? 0), ...(shownFight.tie?.[id] !== undefined && Number.isInteger(shownFight.tie[id]) ? { tie: shownFight.tie[id] } : {}),
      turn: spot ? id === spot : shownFight.acting.includes(id) && !shownFight.done.includes(id), spent: !spot && shownFight.acting.includes(id) && shownFight.done.includes(id), down: u.down, mine: isMine(id), ...(hidden ? { hidden } : {}),
    }];
  });
}
