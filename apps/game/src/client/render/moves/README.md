# Ability animations, sounds and condition looks

Every hero ability can have an animation of its own, and every condition a look of its own, each in **one file you
add and nobody else edits**. Nothing is registered anywhere: the files in this folder (and in
[`../conditions/`](../conditions/)) are found when the game starts (`import.meta.glob`), so three people can add
three moves at once without touching the same file.

- `render/moves/<ability id>.ts` is the move of one ability (the id is the one in `ABILITIES`, `chain_lightning`).
  It exports `move` (the animation) and/or `sounds` (what it sounds like).
- `render/conditions/<condition kind>.ts` is the look of one condition (`burning`, `frozen`, `black_spot`: the
  keys of `CONDITION_INFO`). It exports `look` and/or `sounds`.
- `index.ts` and `types.ts` in each folder are the plumbing, not moves. **A general piece a move needs goes in a new
  file under `render/fx/`** for others to reuse, never pasted into a move, and never in this folder (anything
  here is taken for a move).
- **Imports.** A move file imports only `three`, `@heylets/world`, `@heylets/core`, its folder's `types`,
  `../../audio/moveSounds`, other `../fx/*` helpers, and types. Never `SpellFx`, `WorldRenderer` or `ZoneView` at run
  time: these files are also read for their sounds alone (`audio/fightSounds.ts`), and that would pull the renderer in
  with them. A move gets the renderer, `SpellFx` and the particle system through `ctx`.

A file may also export `detonation` (a `defineMove`, `gesture: "none"`) for an ability that leaves something that goes
off later (a Depth Charge's mine, when someone is moved into it: the `detonated` event). It is played where the thing
stood, with `caster` the one who set it, `aimed` its hex, `covered` that hex and the six round it, and no `targets` (whoever
saves or is hurt is shown by the log's own events). Its sound cues are the file's `sounds.cues`. Without one the view's
own flash and ring are drawn. It is not in the dev toolbox's Animations tab (it plays from the detonation only).

**Every ability is played as a move**, a hero's or an enemy's. A file here is for one that has an animation of its own; the rest are
in two folders, and are the same `MoveDef`:

- [`looks/`](looks/): the shared looks of the hero abilities with no file of their own (a swing, a bolt, a heal), and a table in `index.ts`
  from the ability's id to its look and colour. An ability given a file keeps only its colour there.
- [`enemies/`](enemies/): the enemies' own abilities and retorts, a file a family (`bats.ts`), each a drawn figure's own performance. `index.ts`
  works out from the ability's shape how each is put on. They are watched one by one in the figure lab.

## House rules for every animation

1. **Show something occupying the whole affected area**, not just the hexes someone stands on: `ctx.area` is every hex the
   ability covers, exactly the highlighted area. Fill all of it (the particle shape `hexes` does it evenly).
2. **An area is struck all at once.** An ability that makes its targets save, or strikes an area, must never animate as
   a separate bolt or blow on each enemy in turn. Land everyone together with one `ctx.strikeAll()`. A wave sweeping
   across may reach hexes as it passes (`ctx.strike(target)` as it gets to each), but never a separate blow played one
   after another for each enemy.
3. **Even plain attacks should look somewhat unique.**
4. **Use particles where they fit** (`ctx.particles`).
5. **Never use the "bang" `FxKind`** (the exclamation point) in an attack. Make hits heavy with bursts, ground waves,
   streaks and debris instead.
6. **No blood, no gore.** Keep impacts stylised.
7. **Reuse the `SpellFx` pieces** (`ctx.fx`: `ring`, `burst`, `beam`, `launch`, `strike`, `erupt`, `wave`, `slam`,
   `flash`, `splash`...) and the helpers in `render/fx/`.
8. **Never edit a shared file from a move** unless there is no way round it.

## A move

```ts
// render/moves/cleave.ts
import { defineSounds } from "../../audio/moveSounds";
import { defineMove } from "./types";

export const move = defineMove({
  gesture: "burst", // how the caster is shown to make it (below); "cast" by default
  play(ctx) {
    // Embers over every hex the swing covers, then a ring out from the user.
    ctx.particles.emit({ shape: { kind: "hexes", centres: ctx.area }, texture: "ember", burst: 4, speed: [0.5, 1.5], rise: 2, lifetime: [0.4, 0.8], size: [0.2, 0.05], color: [ctx.color, "#ff5a1a"] });
    ctx.fx.ring(ctx.caster.ground, 2, ctx.color, 0.4);
    ctx.after(0.3, () => {
      ctx.sound("whoosh");
      ctx.strikeAll(); // everyone in the area is hit now, together
    });
  },
});

export const sounds = defineSounds({
  impact: { length: 0.3, render: (k) => k.noise(0, { filter: "bandpass", freq: 900 * k.wobble(0.2), decay: 0.2, gain: 0.5 }) },
  cues: { whoosh: { length: 0.4, render: (k) => k.noise(0, { filter: "lowpass", freq: 400, freqTo: 2400, attack: 0.15, decay: 0.2, gain: 0.4 }) } },
});
```

`defineMove` takes:

| field | meaning |
| --- | --- |
| `play(ctx)` | the animation. May return a function that cuts it short. |
| `gesture` | `"cast"` (default): the caster's cast or throw, and the move begins as it ends (a bow or a gun carried is loosed or fired instead, and the move begins as it goes off: see `scattershot.ts`). `"burst"`: arms flung wide (a wave or blast round the user; `magic: true` to draw on magic). `"blow"`: the usual swing at the target is played, and the move plays over it as it lands (its strike is the blow's own; for a melee ability's trail, sparks or ground wave). `"none"`: begins at once. |
| `strikes` | `"auto"` (default): everyone not struck by the move is struck together `lands` seconds (0.45) after it begins. `"manual"`: only what the move strikes; the rest are struck when `lasts` (3) runs out, so nothing waits for ever. |
| `each` | played once for each it strikes, with that one alone in `targets` (an arrow to each, a swing at each). Left out: once, for everyone. |
| `also` | other ability ids this file serves. |

The other gestures (`"throw"`, `"bless"`, `"brace"`, `"roar"`, `"charge"`), the other `strikes` (`"begins"`, `"never"`) and the rarer fields
(`faces`, `leaps`, `inTurn`, `rolls`, `rocks`, `holds`...) are described where they are declared, in [`types.ts`](types.ts).

### What `ctx` gives

- `id`, `name`, `color`: the ability, and its colour as the older kinds draw it.
- `renderer` (the `WorldRenderer`), `fx` (the `SpellFx`: bolts, rings, beams, eruptions, waves...), `particles` (below).
- `caster`: `{ id, name, hex, ground, hand, feet(), head(), anchors() }`. `ground` and `hand` are where they stood as it began (`hand` at the height of the creature's own core); `feet()`, `head()` and `anchors()` follow them now.
- `targets`: everyone it reaches, each `{ id, name, side, hex, ground, chest, outcome, crit, damage, healed, follow(), feet(), head(), anchors() }`. `chest` and `follow()` are at the creature's own core (a snake's is low, a gull's high); `head()` is its anchor's head, and `anchors()` gives its footprint, spots and body radius to spread an effect over. `outcome` is `"hit" | "crit" | "weak" | "saved" | "missed" | "healed" | "reached"` (`"reached"`: aimed at them, with nothing more told of it), so a move can look different on a save than on a hit. `follow()` is the middle of their body now, wherever they have got to. `damage` is the health it took off them.
- `aimed` / `aimedGround`: the hex aimed at, or null; when it was aimed at a unit, that unit's hex as it stood when used, not the hex under the pointer. `pointed` / `pointedGround`: the raw hex pointed at (a push's direction, a blink's destination). `picked` / `pickedGround`: every hex laid one by one for a placed ability (Star Cluster's stars), else the aimed hex alone.
- `covered` / `area` (same order): **every hex it covers**, as hexes and as ground points; `areaCentre`, `areaRadius`, `facing` (caster toward the aim).
- `hexPoint(hex, lift?)`, `arc(from, to, height, t)`.
- `strike(who)`, `strikeAll()`, `struck(who)`: see timing.
- `after(seconds, fn)`, `every((dt, age) => keepGoing)`, `add(object)` / `remove(object)`: timers, per-frame callbacks and scene objects that are all dropped if the move is cut off. (A mesh you `add` stays until you `remove` it or the move ends; dispose geometry and materials you made yourself.)
- `holds(unitId, condition)`, `lasting(until, build, grace?)`: see lasting looks.
- `sound(cue, at?, { gainDb?, delay? })`: play one of the move's own sound cues.

### Timing: when each target is struck

The target's flinch, the damage number over their head, the line in the log, the roll's card and the impact
sound are all shown **when the move strikes that target**, not before. The move says when:

- `ctx.strikeAll()`: every target, in the same frame. **Use this for an area, a blast, a save, a ring, a ground
  wave.** The playback shows all of them together, and does not queue their numbers and sounds one after another.
- `ctx.strike(target)`: one target, as a bolt arrives or a wave reaches them. For a chain or a sweep only.
- Say nothing and an `"auto"` move strikes everyone together `lands` seconds in (0.45 s unless the definition says).
- Whatever is left unstruck when a manual move's `lasts` runs out is struck anyway.

While the playback waits for the first strike it holds the fight's clock, so nothing after it is shown early.
Set `lands` (or call `strikeAll`) at the moment of impact in your animation, not at the end of it.

### Lasting looks

A ring that stays while a condition or the weather lasts: `lasting(until, build)` runs `build` now (it returns how to take
the look down) and takes it down when `until()` goes false (checked each frame after `grace` seconds, 2.5 by default,
since a condition is shown a beat after the cast that put it on), and always when the fight ends or the view is left:

```ts
play(ctx) {
  const caster = ctx.caster.id;
  ctx.lasting(() => ctx.holds(caster, "beacon"), () => {
    const ring = ctx.particles.emit({ shape: { kind: "ring", at: ctx.caster.ground, radius: 2 }, rate: 30, follow: ctx.caster.feet, lifetime: 0.8, size: 0.2 });
    return () => ring.stop();
  });
}
```

`ctx.lasting` hands `build`'s cleanup `ended`: true when `until` went false (the condition ran out, the shield broke), false
when it was cut short (the unit died, the fight ended): let a shield crack where a timed look would thaw. For a shield
use `ctx.whileShielded(who, build)`, which lasts until `ctx.shield(who)` is 0 (the shield points the picture shows).

A move that leads into something lasting the rules leave on the ground (a weather: Siren's Call's siren, a Stone Wall, a
Depth Charge's mine) sets `handsOver: true`. In a fight the picture has the lasting thing only once its event is seen, and
the move says when it is ready to give way: `ctx.handOver(hide)`, where `hide` takes the move's own figure away and is run
once the lasting one is drawn (keep the figure up until then), so there is never a gap or two of them. Where nothing
follows (the dev toolbox) `ctx.leaves` is false, so the move must finish its own figure there (sink it). An image with a front reads it from the weather's `toward` (the rules store it), so it faces the same for all.

### What else a move is told

Beyond the caster, targets and area, read the following from `ctx` instead of guessing it:

- `ctx.summons` / `ctx.summonArea`: the creatures a summon called, each with its hex, every hex it fills and their ground.
  A summon is cast round the user, so `covered` is only their own hex: use these for where the creature rises.
- `target.shove`: how the ability forced that target along (`from`, `to`, `path`, `dir`, `pulled`, `flung`), null if it did
  not or the toolbox plays it (then fall back to a straight line from the caster).
- `ctx.ground` (one per covered hex) and `ctx.groundAt(hex)`: the tile's `biome` and the `surface` on it (`water`, `ice`,
  `fire`...), as the picture showed them when it was used. Frost only the hexes with `surface === "water"`.
- `ctx.camera()`: where the camera is, to turn a flat shape to face the viewer rather than a unit.
- `ctx.onEvent(fn, until?)`: hear the fight's later events as they are shown (a mark claimed turns after, a ricochet, a
  regeneration tick, who laughed). `fn` gets every `ZoneEvent` and returns `false` to stop; it stops by itself when `until`
  goes false or the fight ends. It also gets what was shown since the move was made ready, so an event shown before the move
  began is not lost. By then the move's own run may be over, so draw with `ctx.fx` and `ctx.particles` and not `ctx.add` or
  `ctx.after`. `ctx.told` is false where no events come (the dev toolbox): show a stand-in then.
- A condition look has the same `onEvent`, `shield()` and `camera()` on its `LookCtx`.

## The particle system (`render/fx/particles.ts`)

`ctx.particles.emit(options)` starts an emitter and returns `{ stop(), dispose(), burst(n), setRate(n), stopped }`.
`stop()` stops making particles and lets live ones finish; `dispose()` takes them away at once. A batch is capped
(900 particles per blend, texture and orientation), so it can never cost more than that.

```ts
const e = ctx.particles.emit({
  shape: { kind: "disc", at: ground, radius: 1.5 },   // where they are born
  texture: "ember", blend: "add",                      // look: see below
  burst: 24, rate: 0, duration: 0, delay: 0,           // how many, at once and/or per second
  lifetime: [0.5, 1], speed: [1, 3],                   // seconds; world units a second
  direction: new THREE.Vector3(0, 1, 0), spread: 0.4,  // a cone round it; Math.PI is every way
  outward: [0, 2],                                     // horizontally out of the shape's middle (negative: in)
  gravity: 4, drag: 0.5, rise: 0, turbulence: 0.6,     // gravity pulls down, rise pushes up
  swirl: { speed: 3, pull: 0.5 },                      // orbit the middle (or `about`) about `axis`, drawn in by `pull`
  size: [0.18, 0.04], sizeJitter: 0.3,                 // across, over its life: a ramp of any length
  color: ["#fff1c9", "#ff8a3a", "#5a2a1a"],            // ramp over its life
  opacity: [1, 1, 0],                                  // ramp over its life (default: full, fading at the end)
  spin: [-3, 3], angle: 0,                             // radians a second; radians at birth
  flat: false,                                         // true: lie on the ground (ripples, scorch)
  follow: () => target.feet(),                         // ride something that moves (null stops it)
});
```

- **Shapes:** `point`, `sphere` (`shell`), `disc` (`inner`), `ring` (`width`), `line` (`from`, `to`), `hexes` (`centres`: fills every hex evenly, and `burst`/`rate` count **per hex**; `size` of the hex's face, `height` range), `body` (`feet`, `height`, `radius`: round a figure).
- **Textures:** `glow`, `sparkle`, `speck` and `pixels` (the game's pixel motes and sparkles), `flake`, `droplet`, `smoke`, `ember`, `bubble`, `leaf`, `feather`, `confetti`, `streak`, `ring`, `chip`. `texture` may also be a `THREE.Texture` of your own (paint it in a new file under `fx/` if others could use it).
- `blend: "add"` (default) is light, bloomed by Fancy graphics; `"normal"` lies over (smoke, leaves, chips).
- An emitter with only a `burst` ends after it. With a `rate` it runs until `duration` runs out or `stop()`.
- Ramps (`size`, `color`, `opacity`) are one value or a list spread evenly from birth to death.

## Sounds

A move file's `sounds` declares synth recipes (filtered noise and tones, rendered like the built-in sounds in
`audio/synth.ts`) and how they are played, and the engine finds them: `defineSounds({ attack, impact, miss, heal, cues })`.
Each is `{ length, takes?, render(k, take), play? }`; `k` has `noise(at, {...})`, `tone(at, {...})` (the same two
tools as the built-ins), `rnd()` and `wobble(spread)`, and `play` is the engine's `SoundEvent` fields
(`gainDb`, `pitch`, `volume`, `reverb`, `cooldown`...). A recording bounced to `apps/game/audio/sfx/moves/<id>_<cue>_<n>`
wins over the built-in take.

What a fight plays for an ability, and when (keys in `audio/names.ts`; a move supplies only the ones it declares, the rest fall back as before):

| cue | event | played |
| --- | --- | --- |
| `attack` | `attack.<slug>` | as the caster's gesture begins (the swing, the draw, the cast), from the caster |
| `impact` | `impact.<slug>` | when the move strikes a target it hurt, from the target (a weak hit plays `impact.weak.*` instead; a crit adds `impact.crit.*`) |
| `miss` | `miss.<slug>` | when the move strikes a target it missed or that saved, from the target |
| `heal` | `heal.<slug>` | when it strikes a target it heals |
| `cues.<cue>` | `<id>.<cue>` | when the move calls `ctx.sound("<cue>", at?)`; placed in the world by where it is from the camera |

`<slug>` is the ability's display name as a sound name ("Chain Lightning" is `chain_lightning`).

## A condition look

```ts
// render/conditions/burning.ts
import { defineLookSounds } from "../../audio/moveSounds";
import { defineLook } from "./types";

export const look = defineLook({
  attach(ctx) {
    // Embers rise off the body, more of them with more stacks. A `spots` shape is read off the creature's anchors, so it follows the figure by itself.
    const flames = ctx.emit({ shape: { kind: "spots", anchors: ctx.anchors }, texture: "ember", rate: 10 * ctx.stacks, rise: 3, size: [0.2, 0.04], color: ["#fff1c9", "#ff7a2a"], lifetime: [0.4, 0.8] });
    return { update: (stacks) => flames.setRate(10 * stacks) };
  },
});

export const sounds = defineLookSounds({ gain: { length: 0.3, render: (k) => k.tone(0, { type: "sawtooth", freq: 200, decay: 0.2, gain: 0.2 }) } });
```

`attach(ctx)` runs when a unit gets the condition on the picture on screen and returns `{ update?(stacks, rounds), stop?() }`. Without
`update`, a change in stacks begins the look again. The look is stopped when the condition ends, the unit dies or the fight ends.
`ctx` gives `unitId`, `kind`, `color` (the condition's colour), `stacks`, `rounds`, `renderer`, `fx`, `particles`, and:

- `group`: a `THREE.Group` kept at the unit's feet every frame (walking, knocked back, leaping, falling, lying), hidden while the figure is off the map. Add meshes to it in local coordinates (feet at 0, up is +y).
- `anchors()`: where effects go on this creature's body, in the world, this frame (see "Effect anchors"). Place a look by these, never by "feet to shoulders". `local(world)` turns a world point into `group`'s own coordinates.
- `feet()`, `head()`, `body()`, `height()`: the figure now (copies, read off the anchors: ground, head, core, how high the body stands).
- `emit(options)`: a particle emitter that rides the body (`follow` set for you); stopped when the look ends, disposed at once on a death or the fight's end.
- `every((dt, age) => ...)`, `sound(cue)`.

`sounds.gain` is played as the condition is put on (`effect.<kind>`, replacing the generic tell), and `cues` are played with
`ctx.sound(cue)` as `look.<kind>.<cue>`. Dispose the geometry and materials of meshes you made yourself in `stop()`.

## Effect anchors

A figure is not always a person: a sea snake lies along the ground, a gull hangs in the air, a slime is a heap, the sea monster fills three hexes.
So **every model declares where effects go on it** (`render/fx/anchors.ts`), in the figure's own space (model units, 22 to a person's height, nose
toward +z, so it scales and turns with the figure), and looks and moves place themselves by that, not by an assumed body "from feet to shoulders".

An anchor spec is `{ height, head, core, bodyRadius, ground: { rx, rz, at? }, spots: [...], afloat? }`: the top of the head, the middle of the body and its
radius, the ground footprint (an ellipse: `rx` across, `rz` along the way it faces), spots over the body to spread small effects over (along a snake's
spine, a beast's back and flanks, a flier's body and wings), and for a flier how high it hangs (ground effects stay on the ground under it).

**Rule for every new creature: give it anchors.** Pick a preset in `ANCHOR_PRESETS` (`upright`, `quadruped`, `serpent`, `flier`, `blob`, `mass`,
`column`, `crawler`) and add a line to `CREATURE_ANCHORS` (keyed by the kind `rigFor` in `figures.ts` builds), with what differs:
`anchorsOf("quadruped", { scale: [1.3, 1.25, 1.1] })` scales a preset (all of it, or `[across, up, along]`), and any field given replaces the preset's.
A kind left out is `upright`, so a creature that is not a person must not be. Each frame the figure's anchors are laid on the world
(`renderer.unitAnchors(id)`), turned and sized as the unit is, and lower as it lies.

Using them:

- In a look, `ctx.anchors()` gives the `WorldAnchors` (`ground`, `groundRx`, `groundRz`, `yaw`, `core`, `bodyRadius`, `head`, `height`, `afloat`, `spots[]`); it is one object refilled each frame, so read it in `every` and copy what you keep. `bodySize(a)` is the number to size an effect by (a person's height; a wide mass counts by breadth).
- Particle shapes that follow the body by themselves: `{ kind: "spots", anchors: ctx.anchors, spread? }` (each particle at one of the spots), `{ kind: "footprint", anchors: ctx.anchors, scale?, inner? }` (over the ground ellipse), `{ kind: "around", at: () => ctx.anchors()?.head ?? null, radius? }` (a ball round a point you pick). Do not give them a `follow`.
- Meshes go in `ctx.group` (at the feet, unturned): `mesh.position.copy(spot).sub(ctx.group.position)` each frame, or `ctx.local(point)`.
- In a move, `target.chest` / `follow()` / `head()` are already at the creature's own core and head, and `target.anchors()` / `caster.anchors()` give the rest: `{ kind: "spots", anchors: t.anchors }` makes a hit's sparks cover a snake's length. Do not use `feet() + height * 0.6` for "the chest".
- Try a new look on the dev toolbox's **Animations** tab, putting it on a snake, a gull, a slime and a sea monster as well as a hero.

## Trying it

In a fight (or any open map) on a development deployment, open the **dev toolbox** (the spanner, or `T`) and the **Animations** tab. It lists
every ability that has a move file and every condition that has a look. Hover a hex on the map, then press an ability: it is
played from your hero at that hex, on the units standing in what it covers (enemies, or allies for a heal), with the caster's
gesture, the strikes' flinch and impact sound, all purely visual (nothing goes to the server or the rules). Press **Put on** for a
condition to put its look on the unit at that hex (your hero if none), with the number of stacks chosen, and **Take off** or
**Take all off** to end it. 
