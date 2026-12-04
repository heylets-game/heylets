# TODO: UI

See [TODO.md](../../TODO.md) for how these lists are kept.

- Still in the old pixel buttons: the sea bag's `primary` buttons (`InventoryScreen.tsx`: Use, Put in the slot), and
  with them every other button in the bag (Sell, Tidy, the × and the rest), as the bag is not `.timber`. Move them to
  the new wood (theme.css `.timber`), as the menus, the party picker, the hero sheet and the chat are.
- The crew chat, open, draws over the party picker's dimmed backdrop (`.party-ask`, z-index 40), so on a phone it
  covers the foot of the picker.
