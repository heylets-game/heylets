# One ability engine for heroes and enemies: the plan

Status (2026-12-04): **built.** Phases 1 to 6 are done on the `progression-and-item-reworks` branch: one engine
(combat.ts `useAbility`) carries out every ability, either side's, and the differences between the sides converged on
one rule each, apart from R2, which stays a setting (see [Decisions](#decisions)). To add something an ability can do,
see [How to add an effect](#how-to-add-an-effect). The sections below are kept as the record of what was planned and why;
the "Why" describes the code as it was before the merge.

## Why

A hero's ability is an `AbilityDef` (content.ts) plus a `Tactic` (zone/kit.ts, 101 of them, about 80 optional flags).
An enemy's is an `EnemyAbilityDef` (zone/enemyabilities.ts, 65 of them, about 30 optional fields), built into an
`EnemyStrike`. Each side has its own engine in zone/combat.ts:

- heroes: `resolveAbility` picks one of 17 handlers from `ABILITY_KINDS` (`useSingle`, `useArea`, `useSupport`, …);
- enemies: `enemyAct` sends the non-attacks to their own functions (`howl`, `raiseField`, `callForKin`, `mendAllies`,
  `strikeHull`, `diveAcross`), and `enemyAttack` walks the rest in one 100-line function.

The two do the same things with separate code. A new effect (a pull, a tether, a splash) is written once a side, or
only one side gets it.

| What both do | Hero code | Enemy code |
| --- | --- | --- |
| A blow at one target: roll to hit, miss, damage, drain, thorns, conditions, ground under it, knockback | `strike` | the tail of `enemyAttack` |
| A blow only saved against | `strike` with `tactic.saved` | `enemyAttack` with `kit.saves` |
| An area everyone in saves against, then conditions and ground | `useArea`, `useSweep`, `useChain` (`chainSave`) | `enemyAttack` (`spread`, `burst`, `dash`) |
| What a blow leaves (`saveOr`, `bySave`, `byHit`) | `afflict` | `leave` inside `enemyAttack` |
| Damage dice | `rollDamage(damageRange(…))` | `rollShown(attack.dice)` |
| Healing its own side | `useSupport` (`heal`, `ripple`, `soothe`), `useSplash` | `mendAllies` |
| A call to its own side | `rally` (Rallied), `hide`, `shield` | `howl` (Frenzied) |
| Calling more of its side | `useSummon` (summon.ts, kit.ts SUMMONS) | `callForKin` (summon.ts callKin) |
| Moving the user | `blink`, `stride` | `dash`, `leap` (`lungeAt`) |
| Something it carries round it | `aura` (AURAS) | `field` (`raiseField`, `fieldsCatch`) |

Already shared: `land`, `saveAgainst`, `landing`, `saveRoll`, `attackRoll`, `splashAround`, `knockBack`, `push`,
`drainInto`, `arrive`, `placeSurface`, `inflictAll`, `leavesOn`, `attackMade` (spurs), the area shapes (`Spread`,
`spreadOver`).

## The shape we are heading for

**What an ability does is shared; how big its numbers are stays each side's own.** A hero's numbers grow with stats,
level and weapon (abilityscale.ts); an enemy's with tier (kit.ts `abilityStrikes`). That difference is real and stays.
Everything else is one engine.

```ts
/** What an ability does, for either side. Built from data, never from a side. */
interface AbilitySpec {
  id: string;
  name: string;
  cost: number;          // AP (ACTION_AP when not said)
  cooldown: number;      // the user's turns it is not ready for (0: every time the AP allow)
  reach: Reach;          // who or where it can be aimed at, and what it covers
  lands: Landing;        // how it lands on each one it reaches
  effects: Effect[];     // what it does, in order, by how it landed
}

type Reach =
  | { kind: "self" } | { kind: "ally"; range: number }
  | { kind: "single"; range: number; melee: boolean; leap?: boolean }
  | { kind: "adjacent" } | { kind: "arc" }
  | { kind: "chain"; range: number; jumps: number }
  | { kind: "area"; range: number; spread: Spread; who: "foes" | "all" }   // blast, cluster, cone, line, sweep, around the user
  | { kind: "dash"; range: number };

type Landing = { kind: "hit"; toHit?: number } | { kind: "save" } | { kind: "sure" } | { kind: "none" };

type Effect =                         // each one says whom it is for: the one reached, the user, the user's side, the ground
  | { kind: "damage" } | { kind: "drain"; share: number; unless?: Unless[] }
  | { kind: "leave"; saveOr?: Inflict; bySave?: ByLanding; byHit?: ByLanding; targetEffect?: Inflict }
  | { kind: "splash"; share?: number; dice?: number; save: boolean; minGap: 0 | 1 }
  | { kind: "push"; hexes: number; save?: boolean } | { kind: "pull"; hexes: number } | { kind: "sweep" }
  | { kind: "tether"; reach: number; turns: number; look?: TetherLook }
  | { kind: "ground"; surface?: SurfaceKind; rounds?: number; ignites?: boolean; chills?: boolean; underUser?: boolean }
  | { kind: "heal"; who: Who } | { kind: "shield"; who: Who; ... } | { kind: "condition"; who: Who; condition: Condition; ... }
  | { kind: "summon"; ... } | { kind: "move"; how: "blink" | "stride" | "dash" | "leap"; ... }
  | { kind: "field"; ... } | { kind: "weather"; ... } | { kind: "quake"; ... }
  | { kind: "special"; id: SpecialId };   // the one-offs (Constellation, New Moon, Chart a Course, Hull, Dive, …): a named handler each

/** Where an ability's numbers come from: the one place the two sides differ. */
interface Numbers {
  damage(ctx, user, spec, also?): Rolled;   // hero: rollDamage(damageRange) with the parts of the moment; enemy: rollShown(dice)
  heal(ctx, user, spec): Rolled;
  toHit(user, spec): number;               // hero: HERO_ROLLS.toHit + tactic.toHit; enemy: potency
  dc(user, spec): number;                  // hero: saveDcOf; enemy: strikeDc
  leaves(user, spec, on: Inflict): Inflict; // hero: grownInflict; enemy: as written (its ticks grown at build)
  ground(user, spec, kind): GroundPower | undefined;
}

function useAbility(ctx: Ctx, user: Unit, spec: AbilitySpec, aim: Aim): void;
```

`useAbility` takes the place of both `resolveAbility` and `enemyAct`. It says what was used, works out who and where the
reach covers, lands it on each (a roll to hit, their save, or sure), runs the effects in order on each by how it
landed, then the ground's, the user's and their side's. Last come the after-effects every ability has (spending a spur,
giving away the Unseen, spending Rallied).

The behaviour-based AI (behaviours.ts) then weighs an ability by its spec: its `reach` says where it can be used from,
its `effects` what it is worth (damage, a push toward a drop, a heal, a summon). `behaviour` goes away.

Every `Tactic` flag and `EnemyAbilityDef` field becomes one of these effects. Most map straight across. A few are
real one-offs, such as Constellation, New Moon, Chart a Course, Red Sky, Unholy Waters, Overwhelm, Binding Kelp and the
Kraken's hull, dive and grip. Those keep a named handler each, under `special`, and are not forced into a general shape.

## Decisions

The places the two sides differ today, and the rule the owner set for each (2026-12-04). Each change that moves a fight
is its own commit in phase 3: the golden recordings show exactly what moved, and a change players can notice gets a
release note.

### Rules of play (decided by the owner)

| # | Where | Heroes now | Enemies now | Decided |
| --- | --- | --- | --- | --- |
| R1 | Order of what a blow leaves | save against `saveOr` first, then `byHit` | `byHit` first, then the save against `saveOr` (and a tether) | **`byHit` first**, then the save, for both. Heroes change |
| R2 | Out of the fight | asked to save against what a blow leaves, though it cannot take hold | asked no save | **Kept as it is**: one function, with the difference as a setting each side passes. No change |
| R3 | Thorns (a retort, Coral Armor) | after the conditions, a pull or a push | before the conditions | **Before the conditions**, for both. Heroes change |
| R4 | Spurs (a Frenzy, Heartwood) | only an ability that does harm spends one | every attack spends one, a harmless one too (a shove, Spin Web); and a Frenzy's advantage helps every roll to hit, a shove's included (engine.ts attackContext) | **A spur helps, and is spent by, only an ability it does something for.** Each gift of SPURS says what it is for: advantage, Bleeding left and more damage are all for an ability that does harm. So a shove neither gets a Frenzy's advantage nor spends its charge. Enemies change |
| R5 | Crates | an ability that does harm breaks the crates it reaches, and what was in it is paid to the breaker | never touches crates | **Both sides break them.** A hero who breaks one is paid as now. What a crate an enemy breaks held is left on its hex as a loot spot, searched like a body (loot.ts), first come first served. Enemies change |
| R6 | Who an area catches | foes only, as it happens: every area that does harm is `foesOnly`, a chorus, a burst, a cone or a sweep. Weather and ground catch everyone | only the other side | **Foes only, unless the ability says it catches allies too** (one setting, either side, none set today). Ground an ability leaves still hurts whoever stands on it, as ground always does. No change |
| R6a | `away` heroes | caught by a hero's area (in principle: no harmful hero area catches heroes today) | never caught | **Never caught by anyone's area.** No change |
| R7 | The parts of the moment (Rallied, a Lively Shanty, Heartwood's damage) | added to the damage | none | **Added to either side's damage.** Nothing gives them to an enemy today (a shanty reaches only its bard's side, Rallied comes only from a hero's Hornpipe, Heartwood only from a hero's heal), so no change |
| R8 | Heroes using enemy abilities | never | never | **Possible**: the engine takes any spec from any user, and finds its foes by the user's side, not the ability's. No content uses it yet. When some does (a charmed foe, a summon), its numbers come from whatever the user grows by. That is decided with the content |

### Code only (my recommendation in brackets)

| # | Where | Now | Proposed |
| --- | --- | --- | --- |
| C1 | The "used" event | hero `{ what: id, name }`, enemy `{ what: "attack", name, ability: id }` | one shape `{ what: id, name, side }`. ZoneView.tsx, metrics.ts and weather.ts read it and move with it |
| C2 | The "miss" event | hero `what: id`, enemy `what: name, ability: id` | the same shape as `land`'s miss |
| C3 | A save asked by an enemy's blow | no `by` (so nothing answers a natural 1) | always pass `by`. No change today: enemies hold no gear |
| C4 | Bursts | a hero's burst (Bellows Blast, Stoke the Fire) is every hex round them, round corners; an enemy's (Slam, Wail) every hero within its range that it can see. A blast is the one thrown at a hex (radius 1: 7 hexes) | **Decided by the owner (2026-12-04): one burst, centred on its user, for both.** It reaches round corners unless its ability says it needs sight (`sight`, either side's data; none does). Done: enemies changed |
| C5 | Cost and cooldown | hero `Tactic.cost` / `cooldown`; enemy `EnemyAbilityDef.cost` / `cooldown` (ACTION_AP when not said) | one field each on the spec, with the same default |

The old design question about a hero's blast reaching hexes with no ground (`Spread.onMapOnly`) is gone: that setting no
longer exists.

## Phases

Each phase is one or more commits on a branch off `progression-and-item-reworks`, merged back after each commit as
usual. Each commit marked "no change" must replay the golden recordings exactly.

**The golden recordings** (zone/golden.test.ts, 213 cases: every enemy ability, every hero ability, enemy turns with
the AI on, terrain and forced moves, the parts of the moment) are recorded locally and are never committed:

```bash
cd packages/world
GOLDEN=1 npx vitest run src/zone/golden.test.ts -u   # record, on the commit a phase starts from
GOLDEN=1 npx vitest run src/zone/golden.test.ts      # after each change: any difference is a rule that moved
```

The first recording was made on f553c3fe. **Whenever newer work from `progression-and-item-reworks` is merged in,
record again on the merge before going on**: that branch still changes combat, and its changes are not ours to explain.

### Phase 1: shared pieces under both engines (done)

R1 and R3 came first, as their own commit, so the shared blow has one order and no setting for it. Neither moved a
recorded fight: no ability today has both kinds of leaving, and only a blow on a slime reads differently in the log.
Then, with no change:

1. `Numbers` (zone/numbers.ts): `heroNumbers` and `enemyNumbers`, how big a use of an ability is and how it is told.
   `rollDamage` is there too, and both sides roll with it (R7).
2. `leaveOn` (combat.ts): what an ability leaves, `byHit` then the save. It replaced `afflict` and enemyAttack's `leave`.
   R2 is Numbers `asksOutOfFight`.
3. `landBlow`: a blow at one target, by a roll to hit or a save: damage, drain, a retort, then leaveOn. What one side
   adds is passed in (`BlowWay`: a hero's moment parts and Bulwark, an enemy's splash and tether). `strike` and
   `enemyAttack`'s single blow use it.
4. `landArea`: a blast (saveAgainst, then leaveOn on each). `useArea`, `useSweep`, a saved chain, and every area of
   `enemyAttack` (burst, spread, dash) use it, and so does an enemy's `saves` blow, which rolls its damage before the
   save as a blast does. (A hero's `saved` blow, Vile Splash, rolls it after, through landBlow. Making them one is a
   change of dice order, left for phase 3.)

The after-effects of a use (a spur, the Unseen, Rallied) moved to phase 2: they belong in `useAbility`.

### Phase 2: specs built from today's data (no change)

Add `AbilitySpec`, `Effect` and `useAbility`. **The data stays as it is.** Two adapters build specs from it when a
fight loads: `specOfTactic(id)` and `specOfStrike(strike)`, both cached. `useAbility` does what every use does,
whatever the ability: says what was used, and after it spends a spur, gives away the Unseen and spends Rallied, each
side's rule passed in until phase 3 settles R4. Then move one kind of ability at a time:

1. ~~Enemy attacks: single, saved, then the areas (spread, burst, dash, quake).~~
2. ~~Enemy non-attacks: heal, rally, field, summon, then hull and dive as `special`.~~ Done: zone/spec.ts holds
   `AbilitySpec`, `Reach`, `Landing`, `Effect` and `specOfStrike`, and `enemyAct` is `useAbility` on it. The one-offs
   are effects of their own (`field`, `summon`, `hull`, `dive`, `quake`) on a `self` reach rather than one `special`.
   What a use leaves stays Numbers' (`hitLeaves`, `saveLeaves`), not an effect. How a use is told is Numbers `used`
   until C1, so each side keeps its event's shape.
3. ~~Hero single blows (`useSingle`, with every flag on it as an effect), then adjacent, arc and chain.~~ Done:
   `specOfTactic` turns each of the hero's flags into an effect, one single path in `useAbility` carries out both
   sides' blows (`blowAt`, a blow at a crate too), and `adjacent`, `arc` and `chain` are reaches of their own. Before every use, resolveAbility and enemyAct both go through `useAbility`, which does what every use
   does after it (what the user is left, a stride, giving away the Unseen, Rallied, a spur).
4. ~~Hero areas (`useArea`, `useSweep`)~~, then weather, red sky and unholy waters. Areas done: a hero's blast,
   burst, line, cone and wave are the `spread` reach an enemy's are, its shape from the tactic (spec.ts `aimSpread`, which
   `abilityArea` shows too). A chorus and a wave's sweep are effects. Every area catches foes only (R6); `catches: "all"`
   is there for an ability that says it catches allies too. Weather (Stone Wall too), Red Sky, Unholy Waters and
   Revitalizing Splash are done as well: a `hexes` reach, landing on nobody, with each as an effect on its hexes.
5. ~~`useSupport`, split into its effects (heal, ripple, soothe, shield, rally, hide, cleanse, tailwind, shanty, aura, …).~~
6. ~~The one-offs as `special`: constellation, new moon, chart, blink, summon, overwhelm, bind and crate.~~

Done. `resolveAbility` and `enemyAct` are thin wrappers over `useAbility`, and `enemyAttack`, `useSupport` and every
other `use*` are gone. What a hero's tactic does is all effects: the one-offs are effects of their own (`starStrike`,
`newMoon`, `callAlly`, `chart`, `blink`, `overwhelm`, `bind`) rather than one `special`, and a blow at a crate is the
single reach's. An ability for one (its user, or an ally: the `self` and `ally` reaches) does its effects in one fixed
order (combat.ts `SELF_STEPS`), either side's. (`ABILITY_KINDS`, which said which reach a hero's tactic has, went in
phase 5: spec.ts `reachOfTactic`.)

### Phase 3: converge (changes fights, one decision a commit)

One commit for each decision that changes a fight. The golden diff is read before it is re-recorded, and each change
players can notice gets its line in the branch's release notes file (`apps/game/release-notes/next/`).

1. ~~R1 and R3~~: done in phase 1.
2. ~~R4~~: done. Every SPURS gift is for an attack that does harm, so none needed its own setting: attackContext gives a
   spur's advantage only to a roll that is not `harmless` (attackRoll's `harms`), and an enemy's spec is an `attack`
   only when it does harm. (Enemies: a Frenzied shove or Spin Web neither gets the advantage nor spends a charge.)
3. ~~R5~~: done. An enemy's area, burst or swing that does harm breaks the crates it reaches, as a hero's does. A crate
   an enemy breaks leaves a loot spot of kind `crate` on its hex, what it held rolled as it breaks (crates.ts spill),
   searched like a body. The enemy AI does not aim at crates. A crate broken by nobody (ground) still pays nobody.
4. ~~A saved blow at one target rolls its damage at one point for both sides~~: done, after the save, as Vile Splash
   always has. Ghastly Fetter goes through the same blow (`blowAt`) now; its rolls come in a different order, nothing else.
5. ~~C4~~: done (the `around` reach, with `sight`). ~~C3~~: done (the only save an ability asked with no asker was a
   field's catch). ~~C5~~: done (`cost` and `cooldown` on the spec; a hero's use and an enemy's turn pay from it;
   the AI's choosing and the client still read each side's own fields until phase 5). C1–C2, each with the client
   and the metrics in the same commit where they read it.

R2, R6, R7 and R8 change no fight: they are built as settings and hooks in phases 1 and 2.

### Phase 4: the AI weighs specs (done)

Built: `behaviourOf` (behaviours.ts) picks the behaviour from the spec's effects and reach, each behaviour says how
far it can be worth anything (`furthest`) and whether its user's liking counts (`flat`), and `burnsOwn` counts the
user's own side caught by an area that catches either side. The behaviours still read the enemy's numbers (`EnemyStrike`)
for the rest until phase 5. Golden C replays unchanged.

behaviours.ts reads `reach` and `effects` instead of `behaviour`. Strike, burst and shove are where a spec can be used
from and what its damage and push are worth; rally, field, summon, mend, hull and dive are worth what their effect is.
`EnemyAbilityDef.behaviour` and `BehaviourId` go. The recorded enemy turns ("golden C") must replay unchanged.
An area that catches allies too (R6) costs its aim what it does to them, as harmful ground does now (behaviours.ts
FRIENDLY_FIRE): none does today, but the weighing is there when one comes.

### Phase 5: the data is written as specs

1. Write `ENEMY_ABILITIES` as `AbilitySpec`s with tier numbers beside them, and drop `specOfStrike`, the optional
   fields and `EnemyAttackKit`. **Done**: each entry is a `reach` (helpers `BY_HAND`, `shot`, `leapAt`, `around`,
   `onto`, `ownOnto`, `dashUpTo`, `allies`, `ALONE`), a `lands` and its `effects`, beside its numbers. An effect's own
   number (a mending's `hp`, a hull strike's, an aftershock's `damage`) is written at tier 1, and the enemy's
   `Numbers` hand over the grown one (`heals`, `hull`, `aftershock`). The strike carries its spec (`EnemyStrike.spec`).
   Every strike, behaviour, reach and bestiary line came out the same, bar a Dive's range (0, now 1: nothing reads it).
2. Write `TACTICS` the same way. **Done**, with one change from the plan: a hero's tactic keeps its *aim* (`reach`
   melee/ranged/spell, `shape`, `range`, `radius`, `length`, `jumps`, `cluster`, `sight`: what the fight screen lights
   up and lets the player pick), and says how it lands (`lands: "save" | "sure"`) and what it does (`effects`, the
   same Effect union enemies use) in place of its 80-odd flags. Aim and reach are not the same thing (a summon, a
   chart and New Moon are aimed at a hex but done by their user; weather is aimed at a hex and lands on nobody), so
   the reach is worked out from the aim and the effects by spec.ts `reachOfTactic`, and `ABILITY_KINDS` is gone.
   `specOfTactic` stays: a hero's numbers grow with their stats, so their spec is built for each use from the grown
   tactic (abilityscale.ts `tacticFor`), with the AbilityDef's own `drain`, `selfEffect` and `stat`. A growth path
   reaches into an effect by its kind: `"brace.shield"`, `"kindle.tick"`, `"shieldAllies.shield"`.
3. Move the readers. **Done**: the rules and the fight screen read what an ability does with `effectOf(tactic, kind)`;
   herostats.ts `abilityChecks` is worked out from the reach, `lands` and the effects. The client's targeting reads
   the aim, which stayed, so it did not move. abilityFx.ts, signatureMoves.ts and bestiary.ts read specs (5.1).

Each step changed no fight (golden), and every ability's checks, grown numbers and spec came out as they were. The
fight screen's reads of the old flags (reach labels, aiming a blink, a summon, a chart, North Star) moved to effects
and still need a check in the browser: aiming every shape, the previews, a second player.

### Phase 6: tidy up (done)

apps/game/README.md says where combat lives, this file says it is built and how to add an effect, and
docs/todo/combat.md has what is left.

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
   needs the client (ZoneView.tsx) and the metrics (metrics.ts) in the same change.
7. **Test it** for both sides if both can have it, and replay the golden recordings locally (`GOLDEN=1`) to show
   nothing else moved.

## Risks

- **The order of dice is part of the rules.** Moving a roll moves every roll after it, so a "no change" step that
  reorders anything shows up in the recordings. That is the point of them: fix the step, don't re-record.
- **`progression-and-item-reworks` keeps changing combat.** Merge it in often, in small pieces, and record again after
  each merge.
- **The events are what the client draws and what the metrics count.** C1 and C2 change them, so they come with the
  client and metrics changes in the same commit.
- **Hero summons fight with hero abilities** (kit.ts SUMMONS: the Sea Turtle's Bite uses `wading`). They move with
  the hero side, not the enemy side.
