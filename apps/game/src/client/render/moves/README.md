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
  time: the audio manifest loads these files too (for their sounds), and that would pull the renderer into the sound
  engine. A move gets the renderer, `SpellFx` and the particle system through `ctx`.

A file may also export `detonation` (a `defineMove`, `gesture: "none"`) for an ability that leaves something that goes
off later (a Depth Charge's mine, when someone is moved into it: the `detonated` event). It is played where the thing
stood, with `caster` the one who set it, `aimed` its hex, `covered` that hex and the six round it, and no `targets` (whoever
saves or is hurt is shown by the log's own events). Its sound cues are the file's `sounds.cues`. Without one the view's
own flash and ring are drawn. It is not in the dev toolbox's Animations tab (it plays from the detonation only).

If an ability has a move, it is played **instead of** the usual look for that ability (`zone/abilityFx.ts`). Nothing
else changes: aim arcs, icons, enemy effects and every ability without a move play as they did. Enemy abilities
and thrown things cannot have a move yet.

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
| `gesture` | `"cast"` (default): the caster's cast or throw, and the move begins as it ends. `"burst"`: arms flung wide (a wave or blast round the user; `magic: true` to draw on magic). `"blow"`: the usual swing at the target is played, and the move plays over it as it lands (its strike is the blow's own; for a melee ability's trail, sparks or ground wave). `"none"`: begins at once. |
| `strikes` | `"auto"` (default): everyone not struck by the move is struck together `lands` seconds (0.45) after it begins. `"manual"`: only what the move strikes; the rest are struck when `lasts` (3) runs out, so nothing waits for ever. |
| `also` | other ability ids this file serves. |

### What `ctx` gives

- `id`, `name`, `color`: the ability, and its colour as the older kinds draw it.
- `renderer` (the `WorldRenderer`), `fx` (the `SpellFx`: bolts, rings, beams, eruptions, waves...), `particles` (below).
- `caster`: `{ id, name, hex, ground, hand, feet(), head() }`. `ground` and `hand` are where they stood as it began; `feet()` and `head()` follow them now.
- `targets`: everyone it reaches, each `{ id, name, side, hex, ground, chest, outcome, crit, damage, healed, follow(), feet(), head() }`. `outcome` is `"hit" | "crit" | "weak" | "saved" | "missed" | "healed"`, so a move can look different on a save than on a hit. `follow()` is the middle of their body now, wherever they have got to. `damage` is the health it took off them.
- `aimed` / `aimedGround`: the hex aimed at, or null. `picked` / `pickedGround`: every hex laid one by one for a placed ability (Star Cluster's stars), else the aimed hex alone.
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
    // Embers rise off the body, more of them with more stacks. `ctx.emit` follows the figure by itself.
    const flames = ctx.emit({ shape: { kind: "body", feet: ctx.feet() ?? ctx.group.position }, texture: "ember", rate: 10 * ctx.stacks, rise: 3, size: [0.2, 0.04], color: ["#fff1c9", "#ff7a2a"], lifetime: [0.4, 0.8] });
    return { update: (stacks) => flames.setRate(10 * stacks) };
  },
});

export const sounds = defineLookSounds({ gain: { length: 0.3, render: (k) => k.tone(0, { type: "sawtooth", freq: 200, decay: 0.2, gain: 0.2 }) } });
```

`attach(ctx)` runs when a unit gets the condition on the picture on screen and returns `{ update?(stacks, rounds), stop?() }`. Without
`update`, a change in stacks begins the look again. The look is stopped when the condition ends, the unit dies or the fight ends.
`ctx` gives `unitId`, `kind`, `color` (the condition's colour), `stacks`, `rounds`, `renderer`, `fx`, `particles`, and:

- `group`: a `THREE.Group` kept at the unit's feet every frame (walking, knocked back, leaping, falling, lying), hidden while the figure is off the map. Add meshes to it in local coordinates (feet at 0, up is +y).
- `feet()`, `head()`, `body()`, `height()`: the figure now.
- `emit(options)`: a particle emitter that rides the body (`follow` set for you); stopped when the look ends, disposed at once on a death or the fight's end.
- `every((dt, age) => ...)`, `sound(cue)`.

`sounds.gain` is played as the condition is put on (`effect.<kind>`, replacing the generic tell), and `cues` are played with
`ctx.sound(cue)` as `look.<kind>.<cue>`. Dispose the geometry and materials of meshes you made yourself in `stop()`.

## Trying it

In a fight (or any open map) on a development deployment, open the **dev toolbox** (the spanner, or `T`) and the **Animations** tab. It lists
every ability that has a move file and every condition that has a look. Hover a hex on the map, then press an ability: it is
played from your hero at that hex, on the units standing in what it covers (enemies, or allies for a heal), with the caster's
gesture, the strikes' flinch and impact sound, all purely visual (nothing goes to the server or the rules). Press **Put on** for a
condition to put its look on the unit at that hex (your hero if none), with the number of stacks chosen, and **Take off** or
**Take all off** to end it. 
