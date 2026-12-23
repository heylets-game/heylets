// The scenes' own dev server: the game's client code and nothing else, with no Worker, database or login.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { releaseNotes } from "../../scripts/release-notes.ts";
import { buildCommit } from "../../scripts/build-commit.ts";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  root: here("."),
  publicDir: here("../../public"),
  cacheDir: here("../../node_modules/.vite-scenes"),
  define: { __GQ_BUILD__: JSON.stringify("dev") },
  plugins: [react(), releaseNotes(), buildCommit()],
  // (The page's timers are run by hand, the reloader's too: a scene is loaded afresh each time instead.)
  server: { hmr: false, fs: { allow: [here("../../../..")] } },
});
