# One ability engine for heroes and enemies

What an ability does is written once and carried out by one engine, whoever uses it. This says how that is laid out, the
rules the owner set where the two sides used to differ, and how to add something new an ability can do.

## How it is laid out

**What an ability does is shared; how big its numbers are stays each side's own.** A hero's numbers grow with stats, level
and weapon; an enemy's with its tier. Everything else is the same. All of it is in `packages/world/src/zone/`:

- **`spec.ts`: what an ability does.** An `AbilitySpec` has a cost and a cooldown, a `reach` (who or where it can be aimed at and
  what it covers), how it `lands` on each (a roll to hit, their save, sure, or on nobody) and its `effects`, in order.
- **`combat.ts`: `useAbility` carries it out**, for either side: it says what was used, works out who the reach covers, lands it on
  each, runs the effects, and then does what every use does after it (a spur spent, the Unseen given away, Rallied spent).
- **`numbers.ts`: `Numbers`**, the one place the sides differ: damage, healing, to hit, the save's DC, what is left behind.
- **`enemyabilities.ts`: an enemy's abilities are written as specs**, with their numbers at tier 1 beside them.
- **`kit.ts`: a hero's are `TACTICS`**: how the ability is *aimed* (what the fight screen lights up and lets the player pick), how it
  lands and its effects. Aim and reach are not the same thing (a summon is aimed at a hex and done by its user; weather is aimed at
  a hex and lands on nobody), so `reachOfTactic` works the reach out. `specOfTactic` builds the spec for each use, as a hero's numbers grow.
- **`behaviours.ts`: the enemies' AI weighs an ability by its spec**: where its reach lets it be used from, and what its effects are worth.

The rules, the fight screen and the bestiary all read what an ability does with `effectOf(spec, kind)`.

**The order of the dice is part of the rules.** Moving a roll moves every roll after it, so a change that reorders anything changes fights.

## Decisions

Decided by the owner (2026-12-04). The code names them by number.

| # | Where | Rule, for both sides |
| --- | --- | --- |
| R1 | What a blow leaves | What the hit leaves (`byHit`) first, then the save against the rest (`saveOr`) |
| R2 | Out of the fight | The one difference kept: a hero out of it is still asked to save against what a blow leaves, though it cannot take hold; an enemy is not (`Numbers` `asksOutOfFight`) |
| R3 | Thorns (a retort, Coral Armor) | Before the conditions, a pull or a push |
| R4 | Spurs (a Frenzy, Heartwood) | A spur helps, and is spent by, only an ability it does something for. All of them are for one that does harm, so a shove neither gets a Frenzy's advantage nor spends it |
| R5 | Crates | An ability that does harm breaks the crates it reaches. A hero who breaks one is paid; what an enemy's held is left on its hex to be searched, first come first served. The AI does not aim at crates, and one broken by nobody (ground) pays nobody |
| R6 | Who an area catches | Foes only, unless the ability says it catches allies too (`catches: "all"`; none does today). Ground an ability leaves hurts whoever stands on it |
| R6a | `away` heroes | Never caught by anyone's area |
| R7 | The parts of the moment (Rallied, a Lively Shanty, Heartwood's damage) | Added to either side's damage. Nothing gives them to an enemy today |
| R8 | Heroes using enemy abilities | Possible: the engine takes any spec from any user, and finds foes by the user's side. No content uses it yet; where its numbers come from is decided with the content |
| C1, C2 | The "used" and "miss" events | One shape: `what` is the ability's id, whichever side used it |
| C3 | A save an ability asks for | Always says who asked it (`by`) |
| C4 | Bursts | One burst, centred on its user, reaching round corners unless its ability says it needs sight (`sight`; none does) |
| C5 | Cost and cooldown | One field each on the spec, with the same default (`ACTION_AP`) |

## How to add an effect

Something new an ability can do, for either side, is one effect:

1. **Say what it is**: a new member of the `Effect` union in `packages/world/src/zone/spec.ts`, with a comment saying
   what it does, and its kind in `EFFECT_ORDER` (where it comes among an ability's effects). Its numbers are fields
   of it, written at tier 1 for an enemy and as the hero's base for a hero.
2. **Carry it out once**, in `combat.ts`, where in a use it happens:
   - on the one an ability is for (its user, or an ally: the `self` and `ally` reaches), as a step of `SELF_STEPS`
     and a case of `forOneStep`;
   - with a blow at one target (`blowAt`), or where `reachAndLand` lands it on whoever its reach covers (an area's
     hexes, a chain, a pickpocket's or a shove's one target): read it there with `effectOf(spec, kind)`.
   Find foes by the user's side, never the ability's (R8), and catch the user's own side only where the effect says so.
3. **Grow its numbers** if they grow: an enemy's from its `Numbers` (numbers.ts, by tier), a hero's by a growth path to
   it (`"kind.field"` in the ability's `scales`: abilityscale.ts `tacticFor` grows it before the spec is built).
4. **Let the AI weigh it** if an enemy is to use it well: behaviours.ts `behaviourOf` picks a behaviour from the spec's
   effects and reach.
5. **Give it to abilities**: an enemy ability lists it in its `effects` (enemyabilities.ts); a hero ability in its
   tactic's `effects` (kit.ts TACTICS). If it changes who or where a hero's ability reaches (it is laid on the hexes
   aimed at, or done by its user wherever it is aimed), add its kind to `LAID_ON_HEXES` or `DONE_BY_USER` in spec.ts.
6. **Show it**: the fight log and the picture read events, which name the ability by id (`what`); a new kind of event
   needs its line in `applyEvent` ([shown-state.md](shown-state.md)), its handler in the client (`zone/play/`) and the metrics
   (metrics.ts) in the same change.
7. **Test it** for both sides if both can have it.

## Still to check

- In the browser, since the fight screen came to read effects: aiming every shape, the previews (reach labels, aiming a blink, a
  summon, a chart, North Star), and the same seen by a second player.
