# TODO: UI

See [TODO.md](../../TODO.md) for how these lists are kept.

- Nothing should be left in the old pixel frame (`panel`, theme.css `--frame-panel`, `--frame-window`) or the old
  block buttons: move every window to the new wood (`ui/WoodWindow.tsx`, theme.css `.timber`), as the menus, the
  account window, the chat, the party picker, the hero sheet and the sea bag (with its chest, town chest and trade
  windows) are. Still old, by file: the pub (`PubView`, `DiceTable`, `CrewTable`, `ShoalsTable`, `TideTable`,
  `PubLeaderboard`, `RegularPanel`), the hut (`HutView`), the keeper and shops (`KeeperView`, `ShopShelf`,
  `TradePanel`, `board/DealerPanel`, `board/NoticeBoard`, `works/WorksPanel`), fishing and gathering (`BaitPanel`,
  `CatchBook`, `CatchPanel`, `GatherPanel`), the Harbor's own (`HarborView`, `CrewRoster`, `ChangeLook`), the atlas
  (`atlas/AtlasView`, `atlas/Muster`), a map (`ZoneView`, `zone/LootPanel`, `zone/AbandonVote`), and the shared pieces
  (`DragPanel`, `ui/Ask`, `ui/Slots`, `audio/SoundButton`, `App`, `Crash`). Dev-only screens (admin, labs) last.
- The crew chat, open, draws over the party picker's dimmed backdrop (`.party-ask`, z-index 40), so on a phone it
  covers the foot of the picker.
- Phones, after the first pass (camera rail, one-row bar, compact roll): the "Your turn" banner (`TurnBanner`) still
  sweeps the middle of the screen at full size; the turn bar is two tall rows held upright (about 145px), so with the
  bar under it the map keeps only the top half; a turn order wider than the screen can only be slid with a mouse
  wheel (`InitiativeStrip` has no touch drag); the Harbor, huts and the pub still have the emote button by the chat.
- With a dev kit on (Maps tab), the hero bar's level badge still shows the sheet's level while the name plate shows
  the kit's.
- An enemy's shield is still not on the bar over its head: the scene hands it over (`zone/scene.ts` `SceneUnit`
  `shield`, `shieldPoints`), and `RenderUnit` and the enemy's plate in `render/WorldRenderer.ts` have to take them.
- A door opening changes the map's tiles (`packages/world/src/zone/doors.ts`), which the picture does not hold: the
  doorway is drawn, and seen through, as soon as the server says, before the door is seen to open.
