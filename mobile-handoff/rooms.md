# Handoff: "rooms" (pub, hut, garden, keepers and shops, stall, fishing, felling, quarry)

Worktree `(local worktree) mobile-rooms`, branch `mobile-rooms`, port 5204. Read
`BRIEF.md` here first. Only the pub's bar, Tam's fish and records panels, and one dice game were looked at before the stop.
Everything else in the area is untouched. Typecheck passes on the last commit. No test suites run. Nothing pushed.
My dev server and browser are stopped. All paths below are under `apps/game/src/client/`.

Scripts are in `rooms/` (`lib.mjs` has the helpers: `p.pub()`, `p.walk(col,row)`, `p.four(name, sizes)`, `press`, `words`,
`sheet`, `run`). `lib.mjs` imports `../phone.mjs` (needs `playwright-core`: `npm install` in mobile-handoff if there is no
node_modules) and has port 5204 written in. Pub spots (col,row): bar 3,3; dice 7,5; Shoals 5,5; crew table 3,5; tide 7,7;
salesman 9,4; leaderboard 6,1.

## Done, in commits
- `2d19d9dc` The pub's panels (`.story.pub-bar`) used to sit over the top of an upright phone, with the camera on your own
  hero's back, and were a 160px slot on a phone on its side. Now docked along the bottom upright, and down the left on its
  side with "Back to ..." to the right (`pub.css`, about lines 105-122). Order buttons are 38px, the over-the-head button
  42px. The "Click to walk up" tip no longer sticks after a tap on any touch screen (`hut.css`; it was hidden by width only).
  - Seen: opened from Tam by touch and pictured at 390x844, 360x640, 844x390, 667x330; ordered a meal by touch at 390x844.
  - Not seen: two later tweaks (gap 58 to 62px; "Back to ..." kept on one line, because at 360x640 it wrapped onto the
    panel); the regulars', salesman's and leaderboard panels, which share the rule (their own phone rules were removed); the
    tip change at a landscape size; desktop.
- `64c24531` With a regular standing by the bar, two "Talk to" buttons were drawn on top of each other. Now one, the
  bar/salesman/board first, then the regular (`PubView.tsx`, `here`). The duplicate was seen as two buttons in the page; the
  bar's single button works by touch; the case with a regular beside you has NOT been seen since the change. It applies on desktop too.

## Half done: `9acf6c8a`, "WIP:", none of it seen in the browser
- `ShopShelf.tsx` (`Counter`, line 296) and `shelf.css` line 291 `.sc-detail`: `.shelf-card` is hidden on touch, and gear
  wares have `detail` but mostly no `brief`, so a phone player could not read them. The counter now shows the full detail, scrolling
  within 24vh. Next: open the market stall and a keeper's shop at all four sizes, check the counter does not squeeze out
  the shelves (likeliest at 667x330) and that the name is not shown twice.
- `shelf.css`: the side-by-side landscape layout now applies to every screen 520px or shorter (it needed 761px of width).
- `fishing.css` lines 101-115, `.catch-panel` (fish selling, crew records, wall fish, hut's Mount a trophy): the minimize
  button floated in the screen's corner and the panel ran off the bottom at 844x390 and 667x330 ("Sell" out of reach). Now
  `position: relative`, `max-height: 100%`, body scrolls, "Back to ..." hidden on short screens as Close does the same.
  `rooms/b-fish-sl.png` and `bar-and-fish-panels.png` show the fault BEFORE this. Next: rerun `b.mjs`.

## Found, not started
- Game tables, from the dice picture (`rooms/dice-table.png`): stake buttons, "Stand up" and "Forfeit and stand" are 27px
  high, the bid selects 26px, "How to play" 17px; the dock hides the folded pub chat when it is taller (stake row, rules); in
  landscape the card over the table is too small to read, and it is the only visible place the status is written (the dock's
  copy is for screen readers). I meant to add a `(pointer: coarse)` block to `table.css` for `.table-dock`, and show the
  status line in the dock on short screens. The dice game itself worked by touch: open free, sit, start, bid, raise, call.
- `works/smithy.css` lines 132-133: phone rules are by width only, so 844x390 gets the desktop layout; bottom is still 58px
  where the others are 62px. By reading only.
- Words for a mouse, by reading only: `HutView.tsx` 687, 753, 876, 881, 972; `FellingGame.tsx` 210, 225; `KeeperView.tsx`
  336; `PubView.tsx` 590. (`touchScreen()` in `holdTap.ts` tells a touch screen; `zone/LootPanel.tsx` already picks "Tap" or "Click".)
- The folded "Inside" roster in the pub draws its "+" outside its frame (`pub-room-before.png`); the roster is town's file.

## Not checked at all
Playing Shoals, Cargo and Krakens or Turn the Tide, or a dice game to its end; the stake field with a keyboard; regulars,
salesman, leaderboard; the hut (placing, turning, crafting, chest, plot, bin, finishes); garden and well; every keeper's room
and shop, works and shipyard; the market stall; fishing, bait and Catch Book; felling; quarry; second finger or slide in the
timed games; rotating with a window open (sizes were changed with the bar, fish and records panels open, nothing else);
anything at desktop size after these CSS changes.

## Still to write
No release notes file yet: `apps/game/release-notes/next/mobile-rooms.md` is needed for the commits above.
`docs/todo/ui.md` is unchanged.

## Files that may clash
- `styles.css` (one line by `.tile-action`) and `fishing.css`: town had uncommitted edits in both when I looked, to other
  lines (`.catch-book`, the 16px field rule, `touch-action`).
- `PubView.tsx`: town edits the chat and emote lines; mine are `here` and the `TileAction` lines.
- `dialogue.css`: `.talk-back` gained `white-space: nowrap`; dialogue is town's.
- `pub.css`'s dock rule reaches every `.pub-bar` panel, the shops and smithy included.
