# Mobile pass, area "town": handoff

Stopped part way because the owner asked for the work to move to another session.

- Worktree `(local worktree) mobile-town`, branch `mobile-town`, 5 commits on top of `origin/main` as it was (c39e338b). Not pushed, no PR, not merged. Working tree clean.
- Typecheck of `@heylets/game` passes on the last commit. **No test suite has been run** (the brief said not to).
- My dev server (port 5203) and browser are stopped.
- Scope: from opening the game to setting sail: main menu, hero creation, the Harbor, hero bar and top bar (shown everywhere), game menu and settings, chat, emotes, crew corner, party picker, logbook, notice board, atlas, muster, dialogue, and the page itself.
- Sizes looked at: 360x640 and 667x330 for most things; 390x844 and 844x390 for the Harbor and one map only. All in desktop Chrome with emulated touch: **no real phone, no iOS Safari, no real on-screen keyboard** (keyboards were imitated by a shorter window).

Paths below are under `apps/game/src/client/` unless said otherwise.

## Done, and how it was seen to work

**85bf3574 main menu and creation** (`MainMenu.tsx`, `mainmenu.css`, `CharacterCreation.tsx`, `builder.css`)
- Creation did not fit: now a small hero picture on top (left when on its side), the step scrolls inside its panel, the footer buttons always show. Tapped through steps 1 to 3 at 360x640 and 667x330, and at 360x380 for a keyboard.
- Menu sub pages (join, settings, account) hide the big title so they fit; on its side the home page has two columns. Looked at in both sizes. Bigger chips, swatches, steppers and back links.

**a55f825f hero bar, top bar, game menu** (`ui/hud.css`, `ui/topbar.css`, `ui/wood.css`)
- Menu was 13x10px and Logbook/Rest 17x14px. They are now a row of 38x44 at the css size; measured on screen at about 34x40, because the UI is zoomed. Tapped in the Harbor; looked at in the Harbor, on one map (all four sizes) and in the pub (both small sizes): nothing cut off.
- On the slim bar (off a map) the two hands are hidden at 560px wide and under, to make room. This is a visible trade-off the owner has not been asked about.
- Game menu entries 42px, bigger back button, choices, steppers. Sound sliders were 18px tall; now measured at 32px (360x640 and 667x330).
- `.wood-close` (the X of every wood window) is bigger on touch.

**e6e49fe9 chat, emotes, crew corner, party picker** (`ChatInput.tsx`, `HarborView.tsx`, `HutView.tsx`, `PubView.tsx`, `CrewRoster.tsx`, `party.css`, `roster.css`, `theme.css`)
- Chat header is a 40px strip that drags, with a 44x40 fold button. Opened, typed, sent, folded and dragged by touch. Say keeps the field focused; before that the layout moved under the finger and the message was not sent. Seen sent at 667x190.
- On a phone the emote button is in the camera buttons at top left (the three-dot button), as on a map. An emote was played in the Harbor; in the pub the wheel was opened, no emote sent.
- The party picker was under the chat and the bar, because the crew corner's layer held it down. It and the crewmate card are now portaled into `.run`. Picker opened and closed by touch over the chat. The card in landscape (it was cut by the bar) was pictured whole after the fix at 667x330.

**f3ea320f the page itself, logbook, Catch Book** (`apps/game/index.html`, `styles.css`, `fishing.css`, `book.css`)
- No page zoom by pinch (page zoom stayed 1 after pinching over the bar and the view), no pull-to-refresh rule, text fields at least 16px on touch so iOS should not zoom in. The iOS parts are untested.
- `interactive-widget=resizes-content` so Android's keyboard shrinks the page. Untested with a real keyboard.
- The Catch Book was cut off with no way to scroll; it scrolls now (seen at 360x640 and 667x330). Logbook tabs read whole; Stats, Skills and Bestiary looked at, and a stat point spent by touch.

## Half done (commit bd774518, "WIP")

1. `atlas/atlas.css:133`: on its side, the panel of a picked place was drawn under the three-dot button and the top bar. I moved it to 62px from the top and shortened it to match. **The move has not been looked at since.** Check 667x330 and 844x390, and that "Set out" can be scrolled to. Run `r.mjs`.
   The rest of the atlas edits (40px "Set out", 36px X, 42px charter button, the breakpoint moved from 761 to 561px) were seen at 360x640 and 667x330: tapped a place, laid a charter, tapped Set out.
2. `atlas/muster.css:63`: on its side the muster window sits at the top and scrolls. Seen at 667x330 on the asked player's phone. In `r.mjs` the asked player's portrait picture showed no muster window and the landscape one a moment later did: probably just timing, not confirmed. The asker's own muster window was never seen, and whether Ready up works by touch was not checked (`r-said.png` was not looked at).
3. `board/board.css:18`: bigger Close and links on the notice board and dealer. **Not looked at since the edit.**
4. The small fold button (`.min-btn`), 20x20 because `theme.css:184` beats the 32px touch rule in `styles.css:315`. Seen as a stray "+" floating outside the pub's folded "Inside" panel, and as a stray "–" at the corner of the notice board and Catch Book. I meant to size it for touch in `theme.css` and place it inside the folded panel. Not started in code.
5. Release notes: `apps/game/release-notes/next/mobile-town.md` is **not written**. The commits need it.
6. `docs/todo/ui.md`: not edited. Lines 14-15 (chat over the party picker) are done and can go; so can the end of line 19 ("the Harbor, huts and the pub still have the emote button by the chat"), once the hut is looked at.

## Found, not started

- With the three-dot buttons opened in portrait and the phone then turned to 667x330 in the pub, only the three-dot button showed, not the ones under it (`v.png`, fourth picture). It may only fold on turning, or the emote button may be out of reach there. Not looked into.
- The pub's top bar covers the "Leave" label and some names at 667x330.
- The pub's "Inside" panel, notice board and Catch Book are still in the old pixel frame.
- `.new-version-more` link is 20px high; Catch Book page buttons are 30px; the notice board's date wraps narrowly at 360.
- `100vh` still used in heroSheet.css (bags area), shelf.css, smithy.css, pub.css, finishes.css (rooms), fight.css, altFreeze.css (fights).
- Words like "Shift-click" are still shown on touch in the inventory screen (bags).
- Creation's line "The % is your chance per die…" looks out of date. Dead `.hud-left` CSS.
- `viewport-fit=cover` is not set, so iOS should keep the page clear of the notch by itself. Untested.

## Not checked

- **Desktop at 1440x900 with a mouse: not looked at after any of these changes.** Shared CSS changed, so do this before merging: menu, creation, Harbor, a map's bar.
- Tablets, and the UI size setting at its largest and smallest on a phone.
- Huts: `HutView.tsx` was edited but no hut was opened.
- Chat on a map: my script could not find it there (timed out), cause unknown.
- Townsfolk dialogue in landscape, to its end, and its "Ask anything" field with a keyboard. Only opening it by tap was seen; the last script failed to find a townsperson.
- Toasts; the Welcome and invite pages; Continue and the list of heroes; the account window inside the Harbor; the change-look window (shares `builder.css`); the dealer; turning the phone with windows open, beyond the resizes in the scripts.

## Shared files that may clash with other areas

`styles.css`, `theme.css`, `ui/hud.css`, `ui/topbar.css`, `ui/wood.css`, `ChatInput.tsx`, `CrewRoster.tsx`, `index.html` (all areas); `HutView.tsx`, `PubView.tsx`, `fishing.css` (rooms: small edits). `styles.css` also adds `.catch-book` to three `:where(...)` lists, and sets touch fields to 16px with `!important`.

## Scripts and pictures (`town/` beside this file)

- Scripts import `../phone.mjs`, which is in this folder. They need the dev server of the mobile-town worktree on 5203: `pnpm --filter @heylets/game exec vite --mode offline --port 5203`.
- `lib.mjs` helpers; `b.mjs` menus and creation; `h.mjs` Harbor; `n.mjs` pinch, Catch Book, notice board, new-version notice; `r.mjs` atlas and muster with two players; `t.mjs` map, pub, crew card; `u.mjs` pub wheel, sound page, dialogue (dialogue part fails). `sheet.mjs out a b c` joins pictures.
- `h-s.png`, `h-sl.png` Harbor; `t.png`, `t1.png`, `t2.png` map, menu, pub, card; `v.png` pub emotes and sound; `s1.png` atlas and muster on its side, **before** the panel was moved; `c-1*.png`, `m-home*.png` creation and menu; `n-catch.png`, `n-notice.png` (before its last edit), `k-card.png`.
