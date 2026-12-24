# Fights, maps and the voyage on phones: handover

Worktree `(local worktree) mobile-fights`, branch `mobile-fights`, from main c39e338b.
Commits: `82fba54c` (nearly everything) and `ae7d7f25` ("Walk together"). Nothing uncommitted, pushed or merged. Typecheck passes on the last commit. No tests were run (as BRIEF.md asked).
Read `BRIEF.md` beside this first. Paths below are under `apps/game/src/client/`. Pictures and scripts are in `fights/`.

To run: `pnpm --filter @heylets/game exec vite --mode offline --port 5202` in the worktree, then `node <script>.mjs` in `fights/`. The scripts import `../phone.mjs`, which needs `playwright-core` (package.json is there, node_modules may need installing). `lib.mjs` has the helpers (`arena`, `foes`, `scr`, `dev`, `drawn`, `myTurn`); its `open` retries a sign-in race in phone.mjs. `myTurn` returns at once if called straight after tapping End Turn: wait for the enemy's turn first.

## Done, and how it was seen
By touch in headless Chrome at 390x844 or 360x640 unless a size is given.
- Turn bar: one 54px row, not two (`zone/fight.css`, `@container fight-turn`). Waiting shows who for; the pennant is hidden on your own turn. Seen at 390x844, 360x640, 844x390. Pictures b3, e5, b7; before: a4, a5-sland.
- "Your turn" and the other banners: a slim ribbon under the turn order. "Your turn" b3, an enemy's turn seen in the e run.
- Turn order wider than the screen slides by finger (`zone/InitiativeStrip.tsx`). Dragged: 0 to -29px, its full length. A tapped face now keeps its card up.
- Magnifier (b6, b7): tapping a face in the turn order fills its panel without walking up to the enemy; effects are always in full by finger; the panel sits below the turn order and is meant to scroll.
- The picture is centred over what the bars leave clear (`WorldRenderer.setClear` / `aimLens`, `rise` in `fightCamera.ts`, fed from ZoneView 771). Phones only.
- Aim buttons over the bar: Cancel, and Undo / Use it when several hexes are laid (ZoneView 1761, `.aim-keys`). One target, chain, areas and line picked; sliding off and Cancel spent no AP; Undo and Use it worked. Pictures c1b, d5, d7.
- Preview while the finger is down seen for one target (c1b), an area (d5) and a line (d7).
- Which-one menu: 40px rows, worked (e2). The card saying what a step costs sits above the finger and is kept on screen (e7).
- Hold to confirm, on: a tap only showed the hex, a hold walked.
- Potion drunk and fire bomb thrown out of a fight. Tap to walk, drag, pinch, twist and Follow all worked, none walked the hero by mistake.
- Combat log opened, read and scrolled at 360x640 (e5).
- Loot: title no longer cut off, Take all took everything and shut the window (g5, g6).
- Switching hero from the portraits out of a fight; in a fight the card says why not (g3). "Walk together" on the played hero's card: the other hero followed to the helm.
- A finger may wander 10px and still be a tap (was 6): not tested on its own.

## Half done
- "Click" to "tap" wording: done in ZoneView and aiming.ts. Still to do: `zone/Voyage.tsx` 2273 ("click a leak", "press Esc") and 2276 ("Point at the water"), the empty slot's card in `ui/Hud.tsx` near 416 ("Click to choose", "right-click one"). Next: use `useMedia(TOUCH_QUERY)` as ZoneView does.
- Combat log: 38px head, 36px field at 16px text were added after picture e5 and never looked at, nor with the keyboard up.
- Slot card raised clear of the aim buttons: seen in a fight (d1); the out-of-fight part was added after f4, which shows the fault, and not looked at since.
- Loot card for something that cannot be taken yet now hangs under the window: seen only after taking an item (f9), not in the blocked case.
- Not written: `apps/game/release-notes/next/mobile-fights.md`, and `docs/todo/ui.md` still lists the three known phone faults, now fixed (banner, turn bar, turn order; its emote-button remark is not mine).

## Found, not started
- On its side (667x330) the helm wheel covers the voyage bar's gauges (h4l). `ui/helmwheel.css` 54.
- Voyage bar upright: the magnifier and menu buttons and the portraits sit over the bar's ends (h3, h4). The "i" button is 22px.
- Below deck only the magnifier is left in the corner (h10); not looked into.
- Logbook and Menu tabs on the bar are 30x18 and 26x14 upright: `ui/hud.css`, shared with town.
- The loot window opens the bag behind it and covers much of it on a phone. That is how the code means it.
- With Hold to confirm off, a quick tap commits an aim with no preview unless the finger rests first. Changing that is the owner's decision; no todo line written.

## Not checked
- Harpoon: the walk to the gun worked, but my press on the water was off the screen, so nothing was fired. Firing the cannon, patching a leak, whether the ship turned after Port was tapped, a fight aboard, and the voyage's end.
- Disengage by holding it: tried, but the turn had already passed, so it shows nothing. Throwing or drinking in a fight, Flee, Jump, Shove, Help, shanty buttons.
- That HUD taps never act on the map: the hero did not move, but it was the enemy's turn, so it proves little. Repeat on your own turn.
- Abandon vote, the boat back to the Harbor, being downed for real, two players on one map.
- Reading a condition in the magnifier panel, scrolling a long panel, a cone, rolls on a phone on its side.
- Desktop (1440x900): not looked at once. Check the turn bar, banners, cursor card (now kept on screen), turn order wheel and loot card.
- Any real phone, and iOS.

## Shared files that may clash
`render/WorldRenderer.ts` (lens, setClear, tap slop: the lens code also serves minigames, not retried), `ui/hud.css` (one `.hud-tip` rule), `useMedia.ts` (`TOUCH_QUERY`), `ui/useScreenFoot.ts` (`onScreenFoot`), `ui/voyagebar.css`, and `ZoneView.tsx` (the bags agent may touch its trade and bag parts).
