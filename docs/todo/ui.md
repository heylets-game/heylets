# TODO: UI

See [TODO.md](../../TODO.md) for how these lists are kept.

- Nothing should be left in the old pixel frame (`panel`, theme.css `--frame-panel`, `--frame-window`) or the old
  block buttons: move every window to the new wood (`ui/WoodWindow.tsx`, theme.css `.timber`), as the menus, the
  account window, the chat, the party picker, the hero sheet and the sea bag (with its chest, town chest and trade
  windows) are. Still old, by file: the pub (`PubView`, `DiceTable`, `CrewTable`, `ShoalsTable`, `TideTable`,
  `PubLeaderboard`, `RegularPanel`), the hut (`HutView`), the keeper and shops (`KeeperView`, `ShopShelf`,
  `board/DealerPanel`, `board/NoticeBoard`, `works/WorksPanel`), fishing and gathering (`BaitPanel`,
  `CatchBook`, `CatchPanel`, `GatherPanel`), the Harbor's own (`HarborView`, `CrewRoster`, `ChangeLook`), the atlas
  (`atlas/AtlasView`, `atlas/Muster`), a map (`ZoneView`, `zone/LootPanel`, `zone/AbandonVote`), and the shared pieces
  (`DragPanel`, `ui/Ask`, `ui/Slots`, `audio/SoundButton`, `App`, `Crash`). Dev-only screens (admin, labs) last.
- Phones: checked in Chromium with touch emulated, never on a real phone or in iOS Safari. Not tried by touch: patching
  a leak below deck, picking passives (level 10), Shoals, Cargo and Krakens, and Tide past their opening screens, a
  tablet's size, and UI scales other than the default.
- With a dev kit on (Maps tab), the hero bar's level badge still shows the sheet's level while the name plate shows
  the kit's.
- Talking to a townsperson who stands behind a tree can put the camera inside its leaves.
- A 2D canvas shown on the page itself and drawn only when something changes (`ui/DollChart.tsx`, `InkEditor.tsx`) stays blank after the browser
  drops the page's graphics memory, until it is next drawn: draw it again on the canvas's `contextrestored`.
- Hero portraits (`render/portraits.ts`) remake a lost renderer but can still keep an empty picture in the half second
  after the browser's graphics process dies: draw them through `pictureRenderer` and `isEmptyPicture` (`render/graphics.ts`).
- Glass, cloth and precious metal have no low-poly model (`render/gearModels.ts`), so they show as blocks beside the
  other materials.
