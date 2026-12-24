# Running this on Linux / in the cloud

This branch only carries test scripts, pictures and notes. Never merge it into `mobile-pass` or `main`.

1. In a checkout of the branch under test: `pnpm install --frozen-lockfile`, `cp apps/game/wrangler.example.jsonc apps/game/wrangler.jsonc`, `pnpm --filter @heylets/game db:migrate:local`.
2. Server: `pnpm --filter @heylets/game exec vite --mode offline --port <port>`. Ports are written into the scripts: 5201 bags, 5202 fights, 5203 town, 5204 rooms; `smoke.mjs` takes the address as its argument.
3. Copy this folder outside the checkout, `npm install` in it, and set `PHONE_CHROME` to a Chrome or Chromium program if Chrome itself is not installed.
4. `node smoke.mjs http://localhost:<port>` first, then the area scripts. `bags/town.mjs` and `fights/h.mjs` have `REPO_ROOT` where the checkout's absolute path goes.

`phone.mjs` was changed for this: off Windows it uses software drawing instead of the graphics card. **That has not been tried.** Expect the 3D scenes to be slow, so timeouts and fixed waits may need raising.

Suites: `pnpm --filter @heylets/game typecheck`, `pnpm --filter @heylets/game test`, `pnpm --filter @heylets/world test` if the rules changed. CI runs `pnpm typecheck` and `pnpm test` on pull requests only.
