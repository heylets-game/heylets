# TODO: UI

See [TODO.md](../../TODO.md) for how these lists are kept.

- Windows still in the old pixel frame and orange buttons: the party picker (`PartyPicker.tsx`, `panel`), the hero
  sheet (`HeroSheet.tsx`, `hs-sheet panel`), the sea bag's `primary` buttons (`InventoryScreen.tsx`). The party's
  packs window is done. Move them to the new wood (`ui/WoodWindow.tsx`, theme.css `.timber`), as the menus, the account
  window and the chat are.
- At phone width the logbook scrolls 14px sideways on every page: its close button (`book.css` `.book-close`,
  `right: -14px`) hangs outside the book, which then scrolls. Tuck it inside the book below 980px.
