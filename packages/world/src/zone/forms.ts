// Forms: a unit changed into something else for a while (Water Elemental Form). A form is a condition by its name
// (kit.ts FORMS), laid by a `form` effect (combat.ts). While it lasts, the unit's abilities are the form's, its own put
// away (Unit `formerAbilities`); it has HP of its own that blows take before the unit's (`amount`), a Defence in place of
// its own and more on its saves (`carried`: engine.ts defenceOf, saveMods), and the form's abilities grow with the
// stats its maker lent it (`carried`, by stat: abilityscale.ts grower). It ends when its turns run out, its HP is
// gone, or the fight is over, and the unit's own abilities come back (endForm).
//
// Nothing here reaches into the engine: the engine calls it.

import type { StatKey } from "@heylets/core";
import { FORMS } from "./kit";
import type { FormKind, Unit, UnitCondition } from "./types";

/** Whether a condition is a form. */
export const isForm = (kind: string): kind is FormKind => kind in FORMS;

/** The form a unit is in, as the condition that holds it, if it is in one. */
export const formOf = (unit: Pick<Unit, "conditions">): UnitCondition | undefined => unit.conditions.find((c) => isForm(c.kind));

/**
 * A unit whose form has gone (its turns run out, its HP spent, the fight over) has its own abilities back. Safe to call
 * on anyone, at any time: it does nothing to a unit still in a form, or never in one.
 */
export function endForm(unit: Unit): void {
  if (!unit.formerAbilities || formOf(unit)) return;
  unit.abilities = unit.formerAbilities;
  delete unit.formerAbilities;
}

/**
 * A unit in a form takes `amount` of damage on the form's HP first. Returns how much the form took; one whose HP is
 * spent is over (endForm), and the rest of the blow is the unit's own to take.
 */
export function soakForm(unit: Unit, amount: number): number {
  const form = formOf(unit);
  if (!form || amount <= 0) return 0;
  const took = Math.min(form.amount ?? 0, amount);
  form.amount = (form.amount ?? 0) - took;
  if (form.amount <= 0) {
    unit.conditions = unit.conditions.filter((c) => c !== form);
    endForm(unit);
  }
  return took;
}

/**
 * The stats a unit's form lends `ability` (FORMS `lends`, as its maker had them when they laid it), if it is one of the
 * form's own abilities. Undefined for any other: what the unit holds of its own grows with its own stats.
 */
export function lentStats(unit: Partial<Pick<Unit, "conditions">>, ability: string): Partial<Record<StatKey, number>> | undefined {
  const form = unit.conditions?.find((c) => isForm(c.kind));
  const def = form && FORMS[form.kind as FormKind];
  if (!def || !def.abilities.includes(ability)) return undefined;
  const out: Partial<Record<StatKey, number>> = {};
  for (const k of def.lends) if (form.carried?.[k] !== undefined) out[k] = form.carried[k];
  return out;
}
