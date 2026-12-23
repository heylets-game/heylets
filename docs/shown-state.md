# The shown state

The server answers an action with the state it ended in and the events that got it there. The screen plays the events
out one at a time, so for a few seconds what is on it is behind the truth. Bugs came of anything drawn from the truth
meanwhile: a wall up before it was cast, a band's sight gone before the fight was seen to start, HP that jumped.

The rules that stop them:

1. **All that is drawn is read from one `Shown`** (`packages/world/src/zone/shown.ts`). The truth is read only for what
   a player may do: legality, reach, costs, what is under the pointer to click, AP left, the turn timer.
2. **An event changes the shown state in one place, `applyEvent`**, a pure function with no timing in it. When the change
   is seen is the playback's business (`apps/game/src/client/zone/playOut.tsx`), and what it looks like the moves'.
3. **Nothing drawn changes without an event.** What no event of its own tells is told by the general one, `changed`.
4. **Replaying a step's events over the state before it gives the state after it.** `shownDiff` says where it does not:
   a test asks it over whole fights, and a dev build after every update.

## Interface

In `packages/world/src/zone/shown.ts`, exported from `zone/index.ts`:

```ts
shownOf(view: ZoneView): Shown
/** Moves `shown` on by one event, in place. `then`: the state the whole update ends in, for what the event only names (a unit called up, a band's order). */
applyEvent(shown: Shown, ev: ZoneEvent, then: ZoneView): void
/** Where two shown states differ in anything drawn, a line each ("ann hp 12 / 20"). Empty: they agree. */
shownDiff(shown: Shown, truth: Shown): string[]
/** The events as everyone is sent them: nothing of a unit the dark hides out of a fight in a `changed`. */
eventsSent(state: ZoneState, hidden: readonly string[], events: ZoneEvent[]): ZoneEvent[]
```

And one new event in `ZoneEvent`:

```ts
/** What changed with nothing of its own to tell it: the state each thing is now in (null: it is gone). */
| { t: "changed"; units?: Record<string, Partial<Unit>>; surfaces?: Record<string, GroundSurface | null>;
    weather?: Weather[]; lights?: Record<string, { rounds: number; by: string | null } | null>;
    groups?: Record<string, { alerted: boolean }> }
```

It is written by a helper that wraps the code making the change, `quietly(ctx, () => { ... })`: it compares what is drawn
before and after, and pushes one `changed` with the difference, or nothing where there is none. `units` carries only the
fields of a unit that are drawn (`pos`, `hp`, `maxHp`, `down`, `lost`, `torch`, `conditions`), never its `sheet`, `items`
or `cooldowns`, and never loot. A field that has gone away is sent as null, since JSON drops `undefined`; `applyEvent`
deletes it.

## Work: the rules (branch `shown-rules`)

Owns `packages/world/**`, and in `apps/game/src/server/zone-room.ts` only the line in `broadcast` that sends `events`.

1. `applyEvent`, first as a straight port of what `playOut.tsx` does to its `draft` today (find each `draft.`,
   `u.pos =`, `u.hp =`, `conditions`, `lost`, `down`, `box`, `chest`, `bell`). **Commit this as soon as it typechecks,
   with the subject `Shown state: every event the picture knew has its rule`**: the other branch waits for it.
2. The events the picture ignored: `weather` (made: copied from `then.weather` where kind, maker and hexes match, or
   built from the event if it is gone by then; `kind: null`: taken off those hexes), `light`, `lit`, `torch_out`,
   `took_torch`, `torch_stowed`, `alert` (the group is alerted), `roused`, `fight_start`, `fight_join`, `round`, `began`,
   `turn`, `fled`, `fight_end` (the encounter goes), `skip`, `opened`, `foraged`, `door`, `bell`. `surface` takes the real
   surface from `then` where that is of the same kind. Where an event says too little (`fight_start` has no order), add
   an optional field to the event; do not guess.
3. `changed` and `quietly`, around everything that changes what is drawn and tells nobody: in `zone.ts` `settle()` the
   heroes healed, `leaveFight`, the enemies and heroes put back; `countDown` and the surfaces', weather's and torches'
   counting down; conditions taken off with no event; walls of the fight cleared. Place the event where a player should
   see it: the healing and the walk home come **after** `fight_end`. Look for more with the test, not by reading alone.
4. `eventsSent`, used in `broadcast`, with a test that a hidden unit's id is in no `changed`.
5. `shownDiff` and `zone/shown.test.ts`: whole fights with fixed seeds, several classes against several bands, won,
   lost and fled, each step replayed (`applyEvent` for every event over a clone of `shownOf` the view before) and
   compared with `shownOf` the view after. Use `zoneView` as the server does. Also every hero ability and every enemy
   ability once or more. What cannot agree (a unit coming into or out of sight) goes in one list, `EXEMPT`, each with
   its reason. A mismatch is a bug to fix in the rules or the reducer, never a line for that list to be quiet. The file
   should run in under 30 seconds.

Rules must not change: no dice rolled in another order, no number different. `quietly` must not touch `ctx.rng`.

## Work: the screen (branch `shown-screen`)

Owns `apps/game/src/client/**` and `apps/game/test/**`.

1. `Picture` becomes `Shown`. `settled.current`, `end` and the first picture are `shownOf(next)`.
2. Every read for drawing goes to the picture: in `ZoneView.tsx` the scene effect (loot, dark, lights, weather, charts,
   and `state.dark` in it), the initiative strip, the turn banner, the bell goer's mark, the hover card's ground and
   weather; in `zone/aiming.ts` the bands' sight and the ring round a fight under way. A read that decides what a click
   does stays on the truth, through `believe`. Heroes walked ahead of the server (`standing(ahead)`) must stay as they are.
   The hero's own legality (`fighting`, budgets, reach) stays on the truth. Pass both to a function that needs both,
   named `state` and `shown`.
3. `heldFight` goes: the fight's UI reads `picture.encounter`, which `fight_end` takes away.
4. Once `shown-rules` has its first commit (`git log shown-rules --oneline`), merge that branch in, and have `playOut.tsx`
   call `applyEvent(draft, ev, next)` once at the top of each event's turn in the loop **in place of** its own changes to
   `draft`. Where a branch needs what was so before the event (the HP before a hit, the place walked from), take it first.
   No line of `playOut.tsx` writes to `draft` after this.
5. What lies on the ground after a move (a wall, a siren, a mine) no longer has to be hidden: the weather is not in the
   picture until its event is seen. Take out `holdImage`, `revealImage`, `heldImages`, `revealKeys`, `IMAGE_HOLD`, `laysImage`,
   `imageHeld`, `laying` and `holdAt`. In their place a move that leads into what it leaves says when it is ready:
   `ctx.handOver(hide)`. The `weather` event of a move that has not handed over yet holds the clock till it does (with
   `play.hold`); once the picture with the weather in it has been drawn, `hide` is run and the move's own figure goes. If
   the move is ready before the event's turn has come, its figure stays until then. Where no weather follows (the dev
   toolbox's Animations tab), `ctx.leaves` is false and the move closes itself off. The four that use it: `stone_wall`,
   `sirens_call`, `depth_charge`, and `wall_of_vines` in `signatureMoves.ts`. No gap and no doubled figure as it changes over.
6. The end of `playOut` still puts the picture at the truth. In a dev build (`import.meta.env.DEV`), before it does and only
   if nothing newer has come in, `shownDiff(draft, shownOf(next))` is written to the console as one warning naming the
   update's events. It never throws.
7. `changed` has a `dwell` of 0 and names nobody in `involved`. HP that a `changed` gives back after `fight_end` shows as the bar
   filling: no number over the head.

## The second round

Starts once both branches above are merged: it is the same files. In this order, each a branch that can ship by itself.

1. **`playOut` in pieces.** One function of 1,700 lines, with a branch for each event and some 30 variables they share, that no test
   can run. Each event gets a handler in a table keyed by its type (`zone/play/<area>.ts`: walking, blows, ground, turns, loot),
   given one `Playing` object (the clock, the picture, the renderer, the log). The table is typed so that a new event without a
   handler does not compile. The renderer and the effects are reached through a small interface a test can stand in for, so a
   test plays a whole fight with no screen and asks: is everything shown once, in order, and does the clock never hang?
   Nothing should look different after this.
2. **The scene as a pure function.** What `ZoneView.tsx` builds for the renderer becomes `sceneOf(shown, ...)` in a file of its own
   that is never handed the server's state, so drawing from the truth by mistake is no longer possible. Tested. An enemy's shield
   goes to its bar here (it is left out today).
3. **One clock.** The 20 or so loose `setTimeout`s in the playback go on the main clock: they neither speed up when updates are waiting,
   nor wait when it is held, nor all stop with it. Then `dwell`, the table of guessed waits: where an animation can say when it
   landed and when it is over, that is waited for, and the guess stays only as the pause for reading.
4. **One kind of move.** There are three ways to draw an ability: a hero's `MoveDef` (`render/moves/`, a file each), an enemy's `SignatureMove`
   (`render/signatureMoves.ts`, 5,900 lines), and the older `FxKind` looks, drawn in the middle of the playback. Each says when it
   lands in its own way, so each timing bug has to be fixed three times. All become a `MoveDef`: first an adapter, so the
   playback has one path; then the enemies' moves into files of their own, a family at a time; then the older looks. How a move looks does not change.
5. **Every ability played, in a test**: each hero's and enemy's, as hit, miss, save and crit, through the stand-in renderer. One that
   shows nothing, never lands or is told before it lands fails. Focus Light's miss is expected to turn up here.
6. **`WorldRenderer.ts` in parts.** One class of some 6,400 lines and 230 fields, used by 88 files (the Harbor, the hut, the pub and the minigames as well
   as fights), with a frame loop of hundreds of lines. It becomes a thin `WorldRenderer` that keeps its public methods, so no user changes, over parts that each own
   their fields and have their own `setState`, `step(dt)` and `dispose`. One part a commit, moved and not rewritten, in this order:
   - **figures' motion** (`render/world/motion.ts`: walk, leap, dash, knock, fling, sink, blink, fall, `whenThere`). **Done early, before step 3**:
     when a figure has arrived or landed is what the one clock waits on, and a shoved hero hauled back up a ledge is in here.
   - **blows** (`blows.ts`: attack, cast, burst, lunge, pounce, recoil, arrows). Before step 4, which plugs into it.
   - **words and plates** (bubbles, floats, pickups, HP plates and their layout).
   - **ground and buildings** (terrain, walls, panes, props, places on the map).
   - **camera and pointer** (pan, turn, pinch, follow, shots, picking, hover).
   - **water and boats** (sea state, wakes, rowing), and **placing furniture** (the ghost and its aim).

   Nothing should look or feel different. After each part: a fight, the Harbor, the hut, the pub, a minigame and a voyage in the browser, and leaving and
   coming back to a map several times, since a part whose `dispose` misses something leaks.

So the whole order is: 1, 2, motion, 3, blows, 4, 5, then the rest of 6. The feedback list's other fixes are easier to make on top of this than under it.
