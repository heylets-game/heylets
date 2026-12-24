// "Show rolls large in fights": the card that comes up over the turn bar with the die tumbling (CombatLog.tsx
// RollToast). Off, no card is drawn and the fight gives it no time of its own; every roll is still in the combat log,
// and still heard. On unless the player turns it off, remembered on this device.

import { deviceSwitch } from "../deviceSwitch";

export const rollStrip = deviceSwitch("gq.rollStrip", true);
