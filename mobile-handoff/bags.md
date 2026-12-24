# Handoff: "bags" (trade, sea bag, chests, party packs, hero sheet, logbook)

Worktree `(local worktree) mobile-bags`, branch `mobile-bags`, off main `c39e338b`. Two commits: the main one ("Phones: a trade, a chest ... as a pair") and one starting "WIP:". Typecheck passes on what is committed. Nothing pushed, no PR. No test suites were run. The dev server (port 5201) is stopped.

Scripts and pictures are in `bags/`. The scripts import `../phone.mjs` and expect the server on 5201; run from here they need playwright-core. They are `trade` (two players), `bag`, `town`, `hut`, `hero`, with `lib.mjs` as helpers. Start the server from the worktree with `pnpm --filter @heylets/game exec vite --mode offline --port 5201`. The audit lists things behind an open window, and things clipped by a scroller, as COVERED: mostly noise. In dev the wrench button sits over window corners; `lib.mjs` hides it.

## Done, and how it was seen
All by touch in headless Chrome emulating a phone.

- **Trade was off the screen on phones.** Cause: the overlay put the trade window in a row beside the bag, with no room. Now `pairLayout` (InventoryScreen.tsx, about line 217) lays out any window beside the bag as a pair, stacked or side by side, whichever draws bigger squares. CSS is `.paired` in ui/slots.css (about line 233). It is shared by trade, hut chest, town chest and party packs. It applies when the view is under 1124 CSS px wide or at most 520 high. Paired, the bag shows only its pack and a strip of buttons.
- **A whole trade between two players**, started from the crewmate's card in the Harbor: drag gear on, tap wood on, take it back by button, split by holding, type gold, accept, unaccept, accept again held sideways, complete. Checked over the API on both sides: Ann 500 to 620 gold, wood 20 to 10, stone 12 to 24, buckler gone; Bob the reverse. Looked at in all four sizes, and at 390x420 as a stand-in for a keyboard.
- **No finger equivalent of shift-click or right-click.** Holding a thing opens a card (`CardSheet`) with buttons (Offer, Stow, Take out, Wear, Take off, Use, Split); the paired strip has the same (`actsOn`, about line 1289). Hint words change on touch (`TOUCH_QUERY` in useMedia.ts). Used by touch: Offer, Take back, Stow, Take out, Take off, Split, Take it, Sell. Not pressed: Wear on the card, Use, Put in the slot.
- **"Wants to trade" notice** is timber, with its buttons under the words. The later change that keeps it clear of the portraits (trade.css) was not looked at.
- **Sea bag:** header fits one row ("Skills", "Stats"); on screens 760 high or less it covers the bottom bar so the whole pack shows (seen at 360x640). Held sideways it lies open, gear left and pack right (`wide`, about line 721), seen at 844x390 and 667x330. Tap, drag, wear, take off, sell, minimise and close worked; Tidy and Your catch were tapped.
- **Party packs:** give by tap and by drag, take by the card's button; checked over the API.
- **Town chest:** drag gear in, split, rename and recolour a tab, buy a tab, materials in and out, put in all. The selected tab was unreadable under a tap's leftover hover; fixed in townchest.css.
- **Hut chest:** stow by tap and by button, split out, drag out sideways, close.
- **Hero sheet, Change look, logbook:** opened, renamed, a look saved, a class ability slot opened. Nothing in these is fixed yet, except the shorter "Skills" button label.

## Half done
- In the WIP commit, not looked at in the browser: the chest's decoration row kept on one line (slots.css about 202) and the materials tab at four columns when paired (about 256). The WIP commit's third change, the open bag's grid rows (about 168), was seen working.
- Release notes not written: `apps/game/release-notes/next/mobile-bags.md`.
- `docs/todo/ui.md` not updated: `TradePanel`'s notice and the split prompt (`ui/Slots`) have left the old pixel frame.

## Found, not started
I had written an edit for the first five; it never ran, so none of it is in the branch.
- HeroSheet.tsx: tapping a worn piece opens its card below the sheet's edge (`hsitem.png`). Meant to scroll it into view when `picked` changes.
- heroSheet.css: buttons are 24px high, the close button 30px, and the rename field 14px, so iOS will zoom. Meant 36px, 38px and 16px under `(pointer: coarse)`.
- builder.css: Change look held sideways hides "What they wear" and "Surprise me" under the footer (`look-l.png`). Meant a 130px figure with its buttons beside it under `(max-height: 520px) and (min-width: 641px)`; also `100dvh` for `100vh`, and 36px chips on touch.
- book.css: a tapped ability slot keeps the orange hover, hard to read (`slot.png`). Meant a paper-coloured hover under `(hover: none)`.
- The logbook's close button is 30px.
- ui/Hud.tsx: the "Sea bag" tip stays up after tapping the bag button (`bag2-p.png`). Touch tips there are kept on purpose (`pressTip`).
- CatchPanel ("Your catch") is still the old pixel frame.
- The hero sheet's stat explanations are `title` only, so a finger cannot read them.

## Not checked
- **Desktop (1440x900) after the shared CSS and InventoryScreen changes.** Not looked at at all. Tablets neither, though pairing now applies below 1124px.
- A trade on a map; the bag on a map (Use, torch, gear locked in a fight); the bag beside a loot window; the bag on the atlas with charters.
- Cancelling a trade by its button, "No thanks", a trade refused for lack of room, a full trade table.
- Moving charters in the town chest; dragging tabs; decorations in a hut chest.
- Dragging a thing out of a party box; giving by letting go on a party portrait.
- Choosing a passive: they open at level 10 and the test hero was 6. `hero.mjs` tapped an ability from the pool but nothing confirmed that it was saved; the script then stopped on a missing picture.
- Rotating with a thing in hand. UI scale other than 1. A real phone, iOS, or a real on-screen keyboard.

## Shared files that may clash
`InventoryScreen.tsx` (large), `ui/slots.css`, `ui/Slots.tsx`, `useMedia.ts` (new `TOUCH_QUERY`), `theme.css` (three lines removed: two `.trade-notice.incoming`, one `.split-prompt`), `Logbook.tsx` (`LogbookButton`). Also changed: `trade.css`, `TradePanel.tsx`, `PartyBags.tsx`, `partyBags.css`, `chest/`.
