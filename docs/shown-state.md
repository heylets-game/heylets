# The shown state

The server answers an action with the state it ended in and the events that got it there. The screen plays the events
out one at a time, so for a few seconds what is on it is behind the truth. Bugs came of anything drawn from the truth
meanwhile: a wall up before it was cast, a band's sight gone before the fight was seen to start, HP that jumped.

The rules that stop them:

1. **All that is drawn is read from one `Shown`** (`packages/world/src/zone/shown.ts`). The truth is read only for what
   a player may do: legality, reach, costs, what is under the pointer to click, AP left, the turn timer.
2. **An event changes the shown state in one place, `applyEvent`**, a pure function with no timing in it. When the change
   is seen is the playback's business (`apps/game/src/client/zone/playOut.tsx`, with a handler for each event's type in
   `zone/play/`, gathered by `zone/play/table.ts`: a new event does not compile without one), and what it looks like the moves'.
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
or `cooldowns`, and never loot. (`hpDrained` goes with them: max HP is
worked out from it.) A unit that is off the map altogether is `{ pos: null }`. A field that has gone away is sent as null, since JSON drops `undefined`; `applyEvent`
deletes it.

Events that bring someone into a fight (`alert`, `fight_start`, `fight_join`, `summoned`) carry its order as `seats`, and `began` and
`turn` their `turnNo`. The rules are a table keyed by the event's type, so a new event does not compile until it has its line there.

A move that leads into what it leaves on the ground (a wall, a siren, a mine) has `handsOver`, and gives way with `ctx.handOver(hide)`: the
`weather` event waits for it, and its figure goes in the frame the lasting thing is drawn (`client/render/fx/handOver.ts`).

`packages/world/src/test/replay.ts` runs whole fights and every ability, and replays each step; `zone/shown.test.ts` asks that nothing differs.

## The first round: built

All of the above. Not covered by the replay: what only happens on a voyage (harpoons, the hull). Still read from the server's state for drawing, for
step 2 below: the voyage's own screen (`state.voyage` is not in `Shown`), the torch slot, the move tip, other crew members' outfits in the roster.
Not tried in a browser: a move cut off by hiding the tab.

## The second round

In this order, each a branch that can ship by itself.

1. **`playOut` in pieces.** Built. `zone/playOut.tsx` keeps what every event shares (what waits for what, the picture moving on,
   the pace, the end of the update); each event is shown by its handler in `zone/play/<area>.ts`, given one `Playing`
   (`zone/play/playing.ts`), through narrow types of the renderer and effects that `test/playStandIn.ts` stands in for.
   `test/playOut.test.ts` plays fights with no screen.
2. **The scene as a pure function.** What `ZoneView.tsx` builds for the renderer becomes `sceneOf(shown, ...)` in a file of its own
   that is never handed the server's state, so drawing from the truth by mistake is no longer possible. Tested. An enemy's shield
   goes to its bar here (it is left out today). **Built:** `client/zone/scene.ts`, and the outlines of how things stand
   in `client/zone/aiming.ts`; an enemy's shield is on its bar.
3. **One clock.** The 20 or so loose `setTimeout`s in the playback go through one clock, the playback's own (`zone/playback.ts`). They keep
   time with the figures, not the story (`Asides`): a hold does not stop them, as it may be waiting on them, and a hurried pace does not
   hurry them, as it does not hurry the gesture they go with. They outlive their update unless it is cut short; before, the next update
   dropped them. **Built.** Of the guessed waits (`dwell`), a walk, a leap, a dive, a slide and a fall into a pit are waited for by the
   figure itself (`arrive`), whoever the next event is about; the rest are pauses for reading. A blow is waited for by its hold.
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
     when a figure has arrived or landed is what the one clock waits on, and a hero shoved into a pit is in here.
   - **blows** (`blows.ts`: attack, cast, burst, lunge, pounce, recoil, arrows). Before step 4, which plugs into it.
   - **words and plates** (bubbles, floats, pickups, HP plates and their layout).
   - **ground and buildings** (terrain, walls, panes, props, places on the map).
   - **camera and pointer** (pan, turn, pinch, follow, shots, picking, hover).
   - **water and boats** (sea state, wakes, rowing), and **placing furniture** (the ghost and its aim).

   Nothing should look or feel different. After each part: a fight, the Harbor, the hut, the pub, a minigame and a voyage in the browser, and leaving and
   coming back to a map several times, since a part whose `dispose` misses something leaks.

So the whole order is: 1, 2 and motion side by side (each has a file of its own: `playOut.tsx`, `ZoneView.tsx`, `WorldRenderer.ts`), 3, blows, 4, 5, then the rest of 6. The feedback list's other fixes are easier to make on top of this than under it.
