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
