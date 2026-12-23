# Scenes

A scene is a small board and what is done on it, played by the game's own renderer with no login, server or database, and with the clock held by the tool. It shows what a fight or a door looks like without having to play up to it.

**Agents: take pictures only when the user has asked to have something looked at.** Otherwise say what has not been seen on screen.

## Taking pictures

```bash
pnpm scene                              # lists the scenes
pnpm scene hero-into-lava door-opens    # one sheet of pictures each
pnpm scene hero-into-lava --at 1.2,1.4  # only these moments, in seconds
pnpm scene door-opens --out /some/dir   # where the sheets go
pnpm scene --stop                       # stops the helper
```

Each sheet has the moments along the scene, with the time and what the rules said happened since the one before. The command prints where it saved the sheet, every event with its time, and any error on the page.

The first run starts a helper that keeps one browser for every session on the machine, and takes scenes in turn. It goes away after ten minutes with nothing asked of it. It needs the headless Chromium Playwright installs (`npx playwright install chromium`), or a Chrome named in `SCENE_BROWSER`. `SCENE_SOFTWARE=1` draws without the graphics card, far slower.

## Watching one by hand

From `apps/game`: `npx vite --config dev/scenes/vite.config.ts`, then open the address it gives and pick a scene. It can be stopped, stepped a frame at a time, slowed and started over. `?scene=hero-into-lava&t=1.4` opens it stopped at 1.4 seconds.

## Adding one

Add an entry to `SCENES` in `scenes.ts`:

- `board()` is how things stand at the start, made with the same helpers the rules' tests use.
- `acts` are the actions done, one after another. The rules work out what comes of each.
- `until` says what has to come of an act (`told("sunk", "ann")`). The dice are thrown again until it does.
- `look` and `far` place the camera.

`test/scenes.test.ts` checks that every scene still comes out as wanted, with no browser.

## What it does not show

The HUD, the ability bar and windows, and what `ZoneView` itself keeps on the board (auras, chains between units). For those, use the game.
