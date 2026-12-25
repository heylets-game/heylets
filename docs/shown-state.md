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

Not covered by the replay: what only happens on a voyage (harpoons, the hull). Still read from the server's state for drawing: the voyage's
own screen (`state.voyage` is not in `Shown`), the torch slot, the move tip, other crew members' outfits in the roster.

## How the screen keeps to it

- **What the renderer is handed is a pure function of `Shown`**: `sceneOf` (`client/zone/scene.ts`), and the outlines of how things stand in
  `client/zone/aiming.ts`. Neither is given the server's state, so drawing from the truth by mistake is not possible.
- **There is one clock**, the playback's own (`client/zone/playback.ts`); no loose `setTimeout`s. What only goes on beside the story (`Asides`)
  keeps time with the figures: a hold does not stop it, as it may be waiting on it, a hurried pace does not hurry it, and it outlives its
  update unless that is cut short.
- **What a figure does is waited for by the figure.** A walk, a leap, a dive, a slide and a fall into a pit are waited for until it is there
  (`arrive`), whoever the next event is about, and a blow until it lands. The other waits (`dwell`) are pauses for reading.
- **Every ability is one kind of move**, a `MoveDef` (`client/render/moves/`), a hero's or an enemy's, with its own file or a shared look. The
  move says when it lands, so there is one place to look when something is told too early or too late.
