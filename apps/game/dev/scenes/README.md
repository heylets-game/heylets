# Scenes: anything in the game, looked at on command

```bash
pnpm look chain_lightning     # opens it in the browser of whoever is at the machine, live and with its sounds
pnpm scene chain_lightning    # plays it unseen and saves one sheet of pictures of the moments along it
```

No login, server or database, and nothing to write first. The name can be:

| What | Such as | `look` opens | `scene` pictures |
| --- | --- | --- | --- |
| An ability, a hero's or an enemy's | `chain_lightning`, `"Cheap Shot"` | it being used | the same |
| A condition | `frozen` | it on a hero and an enemy, a round going by | the same |
| An enemy, class or townsperson | `ogre`, `mage` | the model preview | an enemy or class in a fight: walking, striking, struck, down |
| Armor, trinkets, off-hands | `buckler` | the wardrobe | |
| A catch | `goby` | the catch gallery | |
| A sound | `impact.slash` | the sound lab, searched for it | |
| `scenery` | | the scenery lab | |
| `models`, `models:<name>` | `models:bookcase` | the model lab: any model in the game held still and looked at closely (buildings, furniture, ships, scenery, figures, gear), as wires or by night, marked, or beside itself without something the renderer does (`COMPARISONS` in `ModelLab.tsx`) | |
| A kept scene | `hero-into-lava` | it | it |
| A scratch file | `./mine.ts` | it | it |

`ability:bite` says which, where one name is several things. `pnpm scene --list ability` lists every name of a kind, and `pnpm scene` alone lists every option.

**Agents:** when the owner asks to be shown or played something, run `pnpm look` with it. Take pictures (`pnpm scene`) only when asked to look at something yourself; otherwise say what has not been seen on screen. `--events` needs no asking: it shows nothing, and only says in words what happens.

## Looking closer

- `--by <class or enemy>`: who uses the ability. `--miss`, `--crit`: how it lands. `--rounds 2`: rounds that go by after, for what lasts.
- `--far 8`, `--on foe`: how far off the camera is, and whom it looks at (`ann`, `bob`, `foe`, `second`, `third`; an enemy's ability has `cat` too).
- `--at 0.6,1.2`: only these moments. `--around 1.2`: every frame about one, for what is there and gone.
- `--events`: what happens by the rules, in words, in a few seconds with no browser.
- `--out <folder>`: where the pictures go. `--url`: `look` says the address and opens nothing.

In the browser a scene waits for a click (a browser lets no sound out before one), then can be stopped, stepped a frame at a time, slowed, or played over and over.

## A scratch file

For anything the names above do not cover. It can be anywhere, so keep it out of the repo. `"scenes"` is [`board.ts`](board.ts), which says what each of these does:

```ts
import { at, field, fight, foe, hero, scene, strike, use } from "scenes";

export default scene({
  about: "A Peal, then a Cheap Shot back",
  look: at(7, 6),
  board() {
    const state = field();
    hero(state, "ann", "bard", at(6, 6), ["peal"]);
    foe(state, "bandit", "bandit", at(7, 6));
    return fight(state);
  },
  acts: [use("ann", "peal", { target: "bandit" }), strike("bandit", "cheap_shot", { target: "ann" })],
});
```

The hero called `ann` has to be there: it is her screen. The rules work out what comes of each act; give one an `until` (`told("sunk", "ann")`, `comesOut("miss", "peal")`) and the dice are thrown again till it is so. `make` and `put` change something with nobody doing it. One worth keeping goes in [`scenes.ts`](scenes.ts).

## How it works

- [`made.ts`](made.ts) makes the scene for an ability, condition or figure from the game's own data, so a new one has a scene at once. `test/scenes.test.ts` makes one for every one there is and plays each through the real playback with no screen.
- [`stage.ts`](stage.ts) puts a scene on the game's own renderer, on a clock the page holds ([`pageClock.ts`](pageClock.ts)). [`look.tsx`](look.tsx) opens the labs.
- `scripts/scene.ts` is the command. It starts a helper that keeps one headless browser for every session on the machine and a small server for each checkout. It goes away after ten minutes with nothing asked of it (four hours once a page has been opened by hand); `pnpm scene --stop` stops it now, and any page it opened stops loading.
- Pictures need the headless Chromium Playwright installs (`npx playwright install chromium`), or a Chrome named in `SCENE_BROWSER`. `SCENE_SOFTWARE=1` draws without the graphics card, far slower.

## What it does not show

The HUD, the ability bar and windows, a ship and what happens on one, and arms holding on (a Kraken's). For those, use the game.
