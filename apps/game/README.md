# The Harbor of Heylets (`apps/game`)

A live co-op game. A crew shares **the Harbor** (a walkable town where you see each other). From their ship at the pier they open **the atlas**, the crew's chart of places, and sail out to **a map** (a zone: one seeded hex map), where they walk freely, fight turn by turn on the tiles, and bring XP and loot home.

It's live at https://harbor.heylets.party, with staging at https://harbor-staging.heylets.party. For setting up and deploying production, see [`docs/game-production-checklist.md`](../../docs/game-production-checklist.md); the [root README](../../README.md) has the deploy steps for both.

## Run it locally

No Cloudflare resources are needed.

```bash
pnpm install
cp apps/game/wrangler.example.jsonc apps/game/wrangler.jsonc
pnpm --filter @heylets/game db:migrate:local
pnpm --filter @heylets/game dev
```

Open http://localhost:5180, create a character and found a crew. To play two players on one machine, open a second tab at http://localhost:5180/?p=2 — the `p` parameter gives that tab its own guest account — and join the crew with its invite code. Background tabs do not animate (browsers pause rendering), so bring a tab to the front to watch it.

### Logging in

Logins are [Better Auth](https://better-auth.com) (`src/server/auth.ts`). Players start as guests and make an account with an email and password to keep their character. A forgotten password is set again with an emailed six-digit code. Locally there is no mail binding, so the code is printed in the dev server's output as `[email/dev] to=… Your Harbor of Heylets code is …`. Use any made-up address. Locally the login cookies are signed with a fixed secret; a deployed Worker needs the `BETTER_AUTH_SECRET` secret.

To send real mail (staging does), the environment needs a `send_email` binding named `EMAIL` and a `MAIL_FROM_ADDRESS` var on a domain onboarded for Email Sending; see the staging block in `wrangler.example.jsonc`.

### AI: mock or live

`AI_MODE` in `wrangler.jsonc` controls the model calls.

- `"mock"` (the default in the example): a scripted stand-in. The barkeep answers from a few canned lines, and a new hero's name comes from a stock list.
- `"live"`: real Workers AI. Requires `wrangler login`. AI bindings always call the remote service, so this uses your account's Workers AI allocation.

## Staging

A test copy runs as the `gantt-quest-game-staging` Worker with its own D1 database and live Workers AI. It is defined as the `staging` environment in `wrangler.jsonc` (put the real database id in your local, gitignored copy).

CI deploys it on every merge to `main` that touches the game, and production from a `game-v*` tag, with no approval step; the root README has the steps. To deploy staging by hand instead (the fallback):

```bash
pnpm --filter @heylets/game exec wrangler d1 migrations apply DB --remote --env staging
CLOUDFLARE_ENV=staging pnpm --filter @heylets/game build
pnpm --filter @heylets/game exec wrangler deploy
```

Apply the migrations first and confirm they are recorded (`SELECT name FROM d1_migrations ORDER BY id DESC LIMIT 1`) before deploying, so new code never runs against the old schema. A new Durable Object class (as `PubRoom` was) also needs its binding and a migration tag in your local `wrangler.jsonc`, for each environment.

Build before deploying: `wrangler deploy` ships whatever the last build produced, for whichever environment it was built for. Sign-in is an ungated guest account, so anyone with the URL can use the Workers AI allocation.

## Release notes

Every `game-v*` tag is a release, and the game pins its notes on the Harbor's notice board, which wears a bouncing "!" until a player has read the newest. Production deploys also write the tag's GitHub release from the same notes. Development and staging builds add a "Coming next" entry for what is not yet tagged.

The notes are files in [`release-notes/`](release-notes/README.md), read at build time by `scripts/release-notes.ts`:

- `release-notes/next/<name>.md`: one per PR, written in that PR. A `Summary:` line and a `- Area: text` line per change a player would notice.
- `release-notes/<tag>.md`: a released version's notes, made by `--cut <tag>` from every `next/` file, read over and committed before the tag is pushed. It can still be corrected after it ships.

"Coming next" is every `next/` file, then a line from the subject of each commit since the last tag that changed code that ships (`src`, `public`, `audio` and `index.html` here, and `packages/world/src` and `packages/core/src`; tests left out) and wrote no notes file. That last part is a safety net for a forgotten file, not a way to write notes.

Releases cut before the files existed have no file, and are still read out of git as before: their commits' subjects and `Release-note:`/`Release-summary:` lines, corrected by hash in `scripts/release-note-overrides.ts`. Nothing new goes in that file.

The root README and [`AGENTS.md`](../../AGENTS.md) have the steps for a PR and for cutting a release, and what a good note looks like.

A tab left open on an older build is told when a newer one is out (`src/client/NewVersion.tsx`), with a "What's in this release?" link that lists the notes for every release it is behind. The tab names the newest release it knows when it asks `GET /api/version?since=…`, and the Worker answers with the releases after it from its own list, so the link and the board show the same notes. With no notes to show there is no link. In local dev, add `?stale` to the address to see the notice as a tab left open one release back would (`?stale=game-v2026.11.17.7` names the release).

## Where things live

| Path | What |
|---|---|
| `packages/world/src/` | All game rules. Pure and deterministic, no I/O. Start here. |
| `…/zone/` | Fights and walking on a map's tiles. `zone.ts` is the reducer: `stepZone(state, action)` → new state and events. Everything a player can do is an entry in `actions.ts` (`PLAYER_ACTIONS`: how it is read out of a client's message, what may stop it, its AP, what it does), and adding one is its shape in `types.ts` and its entry there: the server and the reducer both go by the table, and one with a part left out does not compile. The dev toolbox's orders are read in `devops.ts`. `fighting.ts` is who is in the fight and how they come to be, `turns.ts` whose turn it is and what they have to spend, `sea.ts` a voyage's part, `strolls.ts` a walk called off part of the way. What units can do is in layers, each reading the ones before it (one engine for both sides; the same order is in the header of `combat.ts`): the data, `kit.ts` (`TACTICS` the heroes' abilities, tables for everything else a unit can do), `enemyabilities.ts` (the enemies') and `spec.ts` (what an ability does as its reach, how it lands and its effects), with `conditiontext.ts` the words for each condition and `enemystats.ts` an enemy's attacks, Defence, saves and HP at a tier; then `unitstate.ts`, a unit's state read off it (conditions held, Defence, saves, shield, advantage) with no dice and no events; then `engine.ts`, the primitives that change a fight and tell of it (damage, heals, shields, conditions, saves, attack rolls); then `aim.ts`, where an action can be aimed and whether it can be done (the hexes of each shape, the spots a blink or a leap may end on, `checkAbility`, `checkCommon`, `checkThrow`); then `movement.ts`, a unit moved or placed (falls, shoves, pulls, knockbacks, blinks, the AP a walk buys); and last `combat.ts`, which resolves an action (`useAbility` carries out any ability of either side, walking and the blows it draws, common actions, throwing, an enemy's attacks), with `numbers.ts` for how big each side's numbers are. A few cycles stay, functions only with nothing run at load: `unitstate.ts` reads `passivehooks.ts`, whose hooks call the engine, and the engine calls back out to `traitreactions.ts`, `drowning.ts`, `surfaces.ts` and `weather.ts` (a hit can set a unit burning or knock it back); how to add an effect is in [docs/combat-effects-design.md](../../docs/combat-effects-design.md#how-to-add-an-effect)), `abilityscale.ts` how a hero's abilities grow with their stats, level and weapon, `conditions.ts` what each condition does (what it blocks, clears, is kept off by, how it changes a turn's stride, what it takes more or less of, the advantage it gives an attack: one entry per kind in `CONDITION_RULES`, which `engine.ts`, the turn and the AI ask instead of naming kinds), `passivehooks.ts` the same for the passives held in the hand (`PASSIVE_HOOKS`: which engine moments each hooks and what it does there, run by `hooksOf`; class passives are fields of their definition in `classpassives.ts`), `rules.ts` the dice, `ai.ts` the enemy's turn, `geometry.ts` and `light.ts` where things are and what can be seen, `surfaces.ts` and `weather.ts` the ground and the air, `loot.ts` and `spoils.ts` what there is to take |
| `…/zone/gen.ts`, `lay.ts`, `indoors.ts`, `sites.ts`, `props.ts`, `mods.ts` | Making a map from a seed and options: its site, its ground and what stands on it, the bands that hold it, and a charter's modifiers. `delve.ts` (with `…/caverns.ts`) lays the caverns under the Harbor |
| `…/atlas.ts`, `atlasMap.ts`, `muster.ts` | The crew's chart of places, how it is drawn as a map of its own, and asking the crew who is coming |
| `…/voyage/ships.ts` | The crew's ships as data (`SHIPS`): each one's deck, hull, hold, how many heroes she carries and how far out on the atlas she sails; which one a crew sails; mending a hull |
| `…/charter.ts`, `chartcraft.ts`, `chartmaker.ts`, `townchest.ts` | Charters (charters, in the code and in stored data), working them at Charter & Trade (the Chartmaker, in the code), what its keeper pays for gems, and the crew's shared chest |
| `…/map.ts` | Tiles, places (`Poi`) and weighted pathfinding, shared by every map |
| `…/harbor.ts` | The Harbor map, path check and message types |
| `…/zone/metrics.ts`, `apps/game/src/server/metrics.ts`, `src/client/metrics/` | The combat metrics: each fight tallied from its events as it goes (`tallyStep`, kept on the state as `tally`, never sent to a client), handed to the server when it ends (`ZoneStep.fights`), kept in D1 (`combat_fights`) with the commit the server was running (`scripts/build-commit.ts`, `virtual:build-commit`), and read on the dev toolbox's Metrics tab (`MetricsPage.tsx`, sums and exports in `aggregate.ts`), or from the command line with no game running: `pnpm --filter @heylets/game metrics --help` (`scripts/metrics.ts`, through wrangler; `--remote` for a deployed database) |
| `…/hero.ts`, `progression.ts`, `classabilities.ts`, `content.ts` | A hero as a fight sees one, levelling, class abilities, and the tables of weapons, abilities and enemies |
| `…/carry.ts` | The pack and what fits in it |
| `…/gear/` | The gear rules, one job to a file, each using only the files above it in this list: `rarity.ts` (the rarities, their colours and odds), `round.ts` (rounding, not exported), `extras.ts` (the numbers a piece adds besides stats, and type bonuses), `tuning.ts` (`GEAR_TUNING`, the numbers gear is made with), `traits.ts` (what each trait is and does, its strength by rarity and tier), `profile.ts` (`GearProfile`, the armor shapes, class builds, trait pools by shape), `roll.ts` (spending a rating on stats, drawing a trait, picking a drop: every RNG draw of a piece's making), `item.ts` (`ItemDef`, slots, kinds, materials, tiers and who can wear what, how a row saves a piece), `outfit.ts` (what a hero is seen wearing), `passives.ts` (what a piece does by being held: `GEAR_PASSIVES`), `weapons.ts` (`WEAPON_GEAR`, every weapon's profile), `bases.ts` (`BASES`, every armor and trinket base), `garb.ts` (starting clothes, the lantern helm), `refs.ts` (a piece looked up by its ref), `make.ts` (`rollItem`, `itemOfRef`, the starting gear), `wear.ts` (what a piece gives its wearer: `loadoutOf`), `compare.ts` (`gearVerdict`), `shop.ts` (prices and the stall's stock), `smithy.ts` (the smith's raises and crafting; the smithy room is `keepers.ts`) and `reroll.ts` (old gear made again from its profile). `…/index.ts` exports each |
| `…/hut.ts`, `…/hutroom.ts` | Hut materials, furnishings and tiers; the walk-in room, placement and its message types |
| `…/drops.ts` | What a searched cache gives for the hut |
| `…/bestiary.ts` | The logbook's bestiary: every enemy kind written up from the enemy tables (`bestiaryEntry`), and what a step of a map adds to whose book (`bestiaryMarks`: faced and killed). `apps/game/src/server/bestiary.ts` keeps it in D1, one book to an account; `client/Bestiary.tsx` is the page |
| `…/gather.ts` | Fishing, felling and the quarry: outings, timing, payouts, stamina and resting |
| `…/fishing.ts`, `fishingholes.ts`, `fishfight.ts`, `sitting.ts`, `fishcatalog.ts`, `fishmarket.ts`, `catchbook.ts`, `fishmonger.ts` | Fishing: a sitting anywhere along the shore or afloat, bait (what it does, what it costs, when it is used up), the crew's fishing holes (where the fish are, by the clock and the weather), the fight with one fish, the catalogue of what can be caught, selling it, the Catch Book, and Bram the fishmonger at the shack, who buys the catch and sells the bait |
| `…/felling.ts`, `mine.ts` | Felling's two rounds, and the quarry's rock face |
| `…/timing.ts` | The timed stop used on the splitting block (and by the older gathering outings): markers, grades and how a stat eases them |
| `…/projects.ts` | Crew projects: the town's buildings, and groups of projects shown together (`PROJECT_GROUPS`: the shipyard's ships) |
| `…/pub.ts`, `regulars.ts`, `salesman.ts` | The pub's room and its menu of meals; its regulars and their errands; the traveling salesmen |
| `…/keepers.ts`, `apothecary.ts`, `galley.ts` | The rooms you walk into with a keeper inside (smithy, apothecary, galley, Charter & Trade), their keepers, the apothecary's stock and haggling, and the smith's rarity upgrades and made-to-order gear (no stock, no haggling) |
| `…/gameclock.ts` | The Harbor's clock and weather, from the wall clock alone, so every browser and the server agree |
| `…/dice.ts`, `shoals.ts`, `tide.ts`, `crew.ts`, `stakes.ts` | The pub's table games, each a pure reducer with a per-player view, and the stake they are played for |
| `…/trade.ts` | Offers between crewmates and their validation |
| `apps/game/dev/scenes/`, `scripts/scene.ts` | Anything in the game looked at on command: `pnpm look <name>` opens an ability, condition, enemy, piece of gear or sound in your browser, `pnpm scene <name>` saves pictures of it. See its [README](dev/scenes/README.md) |
| `apps/game/src/releases.ts`, `scripts/release-notes.ts`, `release-notes/` | Release notes on the Harbor's notice board: the notes files, read at build time |
| `apps/game/src/worker.ts`, `server/routes/` | The HTTP API and the WebSocket routes: a module to each feature in `routes/` (`pub.ts`, `huts.ts`, `atlas.ts` and so on), each registering its own routes, called in order by `worker.ts`. A middleware covers only what is registered after it, so the order matters |
| `apps/game/src/server/zone-room.ts`, `zones.ts`, `atlas.ts` | One Durable Object per map: persist, broadcast, timers; maps and the crew's chart in D1 |
| `apps/game/src/server/walk-room.ts` | What every walk-in room shares: who is here, walking, looking, chat, taking over an older tab. A new room builds on it |
| `apps/game/src/server/harbor-room.ts` | One Durable Object per crew: presence, walking, chat and the muster |
| `apps/game/src/server/party.ts`, `partybags.ts`, `src/client/PartyBags.tsx` | A party: several of an account's heroes played together; their packs, and things moved between them straight away (the sea bag's Party window) |
| `apps/game/src/server/hut-room.ts` | One Durable Object per hut (its owner in one world: each world is its own home): presence, walking, chat and furniture |
| `apps/game/src/server/pub-room.ts` | One Durable Object per crew for the pub: presence, walking, chat and the game tables |
| `apps/game/src/server/stake-table.ts` | A game table for any stake game: antes, prize, per-player views, forfeits |
| `apps/game/src/server/gather.ts`, `fishing.ts`, `bait.ts`, `projects.ts`, `trade.ts`, `workshops.ts`, `chartmaker.ts`, `townchest.ts`, `charters.ts` | D1 work for each of those |
| `apps/game/src/server/db/ships.ts` | The crew's ship in D1: which one it sails (the best it has built), her hull (`crew_ships`), and mending it |
| `apps/game/src/server/ai.ts` | Prompts and the Workers AI calls (and the mock): the barkeep, and naming a hero |
| `apps/game/src/server/db/`, `db.ts` | D1 access, a module to each domain: players and sign-in, characters, inventory, the market stall, crews, plots, huts and their containers, spending, rewards. `db.ts` only passes on what they export, so everything is still imported from `./db` |
| `apps/game/src/server/auth.ts` | Logins (Better Auth): accounts, guests, sessions, and the player behind a request |
| `apps/game/src/server/email.ts` | Sending the codes for a new password |
| `apps/game/src/client/render/` | Three.js renderer (`WorldRenderer.ts`), the model of every kind of place on a map, a function to each kind (`places/`: `index.ts` lists them and says how to add one, `placing.ts` says how big each is drawn), the heroes and enemies as figures (`figures/`: one file per part and per creature, `index.ts` lists what it offers; and `gearModels.ts`), the crew's ship's hull and rig built from her deck (`shipHull.ts`: round a voyage's deck by `zone/voyage/hull.ts`, with foam at her bow from `bowWave.ts` and her wake from `wake.ts`, on an open sea of waves and whitecaps that `water.ts` draws from the weather's sea state, `seaState.ts`; scaled to the Harbor by `ship.ts`, moored and on the slipway by `places/shipyard.ts`), the fountain in the square (`fountain.ts`), a map's scenery and backdrop (`zoneScenery.ts`, `backdrop.ts`), spell effects (`SpellFx.ts`), a particle system and the helpers moves share (`fx/`), each ability's own animation and sounds (`moves/`: one file per ability id, found by itself; `moves/README.md` is the how-to, with the condition looks in `conditions/` and the dev toolbox's Animations tab), furniture models (`props.ts`), what keeps touching faces from flickering (`apart.ts`), the sky, weather, shadows and moving decoration (`ambience.ts`), the gathering stages (`FishingStage.ts`, `MineStage.ts`, `fellingScene.ts`), the pub's tables (`TableStage.ts`), and a map's combat view (`cutaway.ts`: on by itself in a fight, or with its button or V, walls and rock in the way sink to a kerb and trees thin to ghosts, all in the scenery's own shaders) |
| `apps/game/src/client/*.tsx` | The main menu (`MainMenu.tsx`: continue, create or join a world, settings, account), character creation (`CharacterCreation.tsx`), the settings shared with the game menu (`Settings.tsx`), the Harbor, huts, the pub, keeper rooms, notice board (`board/`), works (`works/`), the atlas (`atlas/`), the town chest (`chest/`), gathering, trading, inventory, market stall, and a map and its fights (`ZoneView.tsx`, `zone/`) |
| `…/client/later.tsx`, `…/client/sheets.ts`, `…/client/audio/fightSounds.ts` | What is not in the first download. `later()` makes a screen that is fetched once the game is up, or when it is opened: the map screen and the atlas, and with them every fight's animations and sounds (`fightSounds.ts`, added to the engine with `audio.add`). `sheets.ts` lists every stylesheet in reading order, so a screen that comes late does not change how others look. `test/firstLoad.test.ts` fails if any of these finds its way back into the start |
| `…/client/ZoneView.tsx`, `…/client/zone/` | The map screen: `ZoneView.tsx` holds what is open and picked and puts the pieces together. `zone/clickOnMap.ts` is what a click means, `actOn.ts` what it does (sent, and shown at once: `useShownAhead.ts`), `aiming.ts` and `useAimShown.ts` what is being aimed; `usePlayedOut.ts` takes in the updates, `useMapLayers.ts` makes what it is drawn with; `useLooting.ts` and `useLeaving.ts` are searching and leaving; `barEntries.tsx`, `BarMenu.tsx`, `AimKeys.tsx`, `QuickButtons.tsx`, `PointerCard.tsx`, `useStepCard.tsx` and `WhichOneMenu.tsx` are the bar, its buttons and the cards. |
| `…/client/zone/Voyage.tsx`, `…/client/zone/voyage/` | A voyage on the map screen. `Voyage.tsx` is its strip, buttons and clicks. `voyage/layer.ts` draws it: `sea.ts` is what every piece shares (where she lies, the time at sea), `hull.ts` the ship, `adrift.ts` what comes down on her, `cannons.ts` and `harpoons.ts` the shots, `aiming.ts` the guns your hero mans |
| `…/client/InventoryScreen.tsx`, `…/client/bag/` | The sea bag, and whatever is open beside it: a chest, the town chest, a trade, the party's packs. `bag/useContents.ts` is what lies where and moving it, `useInHand.ts` lifting, dragging and setting down, `rules.ts` what each window beside the bag allows, `sizes.ts` how big it is all drawn; `ChestWindow.tsx`, `TownWindow.tsx`, `TradeWindow.tsx` and `Doll.tsx` draw them. |
| `…/client/zone/playOut.tsx`, `zone/play/` | A fight's playback: each update's events shown in turn on a clock that waits for blows to land (`zone/playback.ts`). What every event shares is in `playOut.tsx`; how each is shown is a handler by area (`walking.ts`, `used.ts`, `blows.ts`, `ground.ts`, `turns.ts`, `loot.ts`), gathered by `table.ts`, which does not compile with an event missing. A handler is given a `Playing` (`playing.ts`) and reaches the renderer and effects only through the types there, so `test/playOut.test.ts` plays fights with no screen |
| `apps/game/src/client/itemArt.ts` | Pixel-art item icons drawn in code; the accent colour is the item's rarity |

## The renderer's parts

`WorldRenderer.ts` keeps the public methods everything uses (the Harbor, huts, the pub, fights, the games in the world), the figures and the frame loop. The work is done by its parts under `render/world/`, one job to a file, and it passes calls on to them:

| Part | What it draws or does |
| --- | --- |
| `motion.ts` | how figures get from place to place: walked, leapt, dashed, knocked, sunk, blinked, falling; and waiting for them to arrive. `orb.ts` is the light for a hero whose body a pit has |
| `blows.ts` | how a blow is struck and a shot or spell let go, and whoever it reaches rocked by it |
| `effects.ts` | small things thrown up and gone again: sprites in flight, puffs, afterimages, a sleeper's z's |
| `words.ts` | what is written over the figures: names, plates, badges, speech, the numbers that rise |
| `ground.ts`, `planting.ts` | the hexes, how they are painted, what grows on them; and where each tree and boulder goes |
| `walls.ts` | a room's walls and windows, and where things hang on them |
| `places.ts` | the places on a map stood on their hexes, and what moves in them |
| `cameraRig.ts`, `cameraButtons.ts` | where the camera looks from and whom it follows; the buttons for it |
| `input.ts` | the pointer, touches, wheel and keys |
| `picker.ts`, `marker.ts` | what is under a point of the screen; the mark on it and the lights along the way |
| `sea.ts`, `boats.ts` | the water round a map; the boat under anyone afloat |
| `furniture.ts` | the pieces in a room, and the one being carried |

`hexes.ts` is the hex arithmetic they share. Something new goes in the part whose job it is, or in a new part, which follows these rules:

- **It owns the fields only it uses**, the per-figure ones too: it declares them in an interface (`MovingFigure`) that the renderer's `Unit` extends.
- **It is given a small typed host** (`MotionHost`), made of what it needs of the renderer and no more, never the renderer itself. A test stands in for it (`test/motion.test.ts`).
- **The renderer calls it, at the same point of the frame as the code it replaced**: `step` once a frame, then whatever it does to each figure from inside the renderer's loop over them (`stepFigure`, `stepFall`), so figures are still worked through one at a time and random calls fall in the same order. `setState` is told what the latest state says, and `dispose` lets go of everything it holds (listeners, things in the scene).

## Rules worth knowing before changing things

- **The model never changes the game.** It only produces words: the barkeep's talk and a name for a new hero. Both are cleaned and capped on the server, and fall back to canned text.
- **The reducer is the authority.** Clients send intents; the Durable Object runs `stepZone`. The acting hero is taken from the socket, never from the message.
- **Everything random goes through a seeded RNG.** No `Math.random` in `packages/world`: a map is laid from its seed and options, and a zone's dice come from the RNG state it carries.
- **D1 is the system of record.** A Durable Object caches state and reloads it after hibernation. Persist before broadcast. Timers are DO Alarms.
- **A map step is written whole.** Everything one step writes (its price, the pack, what was won, the map, the crew's chart, the ship's hull) goes in one D1 batch (`zone-room.ts` `stepWrites`), and the room moves on only once it is in. So what is won is paid as it is earned, and exactly once.
- **Goods are given one way.** Anything that reaches a hero's purse, pack or hut goes through `giveStatements` (`src/server/db/goods.ts`), and a price comes out of the party's purse through `payStatements` (`src/server/db/spending.ts`), in one batch, each thing given only if the price was paid (`IF_DONE`).
- **Hut furniture is in one catalogue.** `FURNISHINGS` (`packages/world/src/hut.ts`) says what each piece is: `size: "small"` for things that go anywhere in a hex or on a top, `surface` for a top small things can stand on, `light` for a candle, lamp or fire, and `storage` for how many slots a container has. The server checks placement with `placeProblem` and `smallPlaceProblem`, and the client uses the same rules to tint the ghost of the piece being carried. A model in `render/props.ts` must match its catalogue `surface`. Indoors there is one shadow-casting fire light and four plain lights, shared by whichever lit pieces are nearest the camera, so the light count never changes.

## Tests

```bash
pnpm --filter @heylets/world test
pnpm --filter @heylets/world typecheck
pnpm --filter @heylets/game typecheck
pnpm --filter @heylets/game test
```

The game's own tests (`apps/game/test/`) run the server code and the rooms against SQLite with the migrations applied, using Node's built-in `node:sqlite` as a stand-in for D1.

In dev builds the page exposes `window.__harbor` in the Harbor and `window.__gqZone` (`state`, `send`, `click`) on a map, for driving either from the console. Set `window.__gqTime` to a number from 0 to 1 to pin the time of day (0 is midnight, 0.5 is noon), and `window.__gqWeather` from 0 (clear) to 1 (heavy rain) to pin the weather. The pub and huts expose `window.__pub` and `window.__hut` the same way. `window.__gqWorld` is the world renderer (`renderer.info.render.calls` for draw calls).

## Known gaps

- Art is drawn in code: figures and props from simple shapes, icons as pixel art. Admins can recolour and swap icons from `#admin`.
- The galley and the lighthouse stand in the Harbor with nothing to do yet, and the sparring ring is shut.
- Trading is not held back while one of the two is in a fight on a map.
- Balance on the maps has had no tuning pass: Action Points, band sizes and charter modifiers are first numbers.
- The Harbor has twelve plots: a crew larger than that can't all own one.
- Crew chat isn't stored.
- Timing in fishing and the quarry trusts the client's reported moment within a round trip, so a script can always hit dead centre (capped at +20% a roll). Felling's report is replayed against what an axe could do (swing speed, regrowth, the round's length by the server's clock), but a script can still chop at the fastest swing and strike every log dead centre: at most the payout cap.
- Gear has no sets or elements. Each weapon and base has a profile (`GearProfile` in gear/profile.ts) saying which stats and extras (Defence, to hit, damage…) it leans to, the traits it can have (Hover, Blink, Thorns…) and the classes it favours; a piece spends its gear rating on those when it is made. Weapons with no class are the universal group, a fifth of the weapons found (`GEAR_TUNING.groups`). Gear from before profiles is made again from its profile the first time its owner comes in (migration 0075, `gear/reroll.ts`), keeping its traits. Every weapon and base still has the placeholder profile, and every number in `GEAR_TUNING` is a placeholder too.
- Felling's sounds are synth stand-ins until recordings are added under `sfx/gather/` (see `audio/manifest.ts`).
