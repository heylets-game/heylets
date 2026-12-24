// The scenes' own dev server: the game's client code and nothing else, with no Worker, database or login.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { freshGlobs } from "../../scripts/fresh-globs.ts";
import { releaseNotes } from "../../scripts/release-notes.ts";
import { buildCommit } from "../../scripts/build-commit.ts";
import { audioDev } from "../../scripts/audio/dev-plugin.ts";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * A scratch file, wherever on the machine it is, as a module of the page: /scratch/<of what it says>/<its path, in hex>.ts
 * (scripts/scene.ts). Changed, it has another address, so it is never an old one that is played.
 */
const scratch = (): Plugin => ({
  name: "scratch-scenes",
  resolveId: (id) => (id.startsWith("/scratch/") ? id : undefined),
  load(id) {
    const path = /^\/scratch\/\w+\/(\w+)\.ts/.exec(id)?.[1];
    return path ? readFileSync(Buffer.from(path, "hex").toString(), "utf8") : undefined;
  },
});

export default defineConfig({
  root: here("."),
  publicDir: here("../../public"),
  cacheDir: here("../../node_modules/.vite-scenes"),
  define: { __GQ_BUILD__: JSON.stringify("dev") },
  // (What a scratch file imports its building blocks from.)
  resolve: { alias: { scenes: here("./board.ts") } },
  plugins: [freshGlobs(), scratch(), react(), releaseNotes(), buildCommit(), audioDev(here("../../audio"))],
  // (The page's timers are run by hand, the reloader's too: a scene is loaded afresh each time instead.)
  server: { hmr: false, fs: { allow: [here("../../../..")] } },
});
