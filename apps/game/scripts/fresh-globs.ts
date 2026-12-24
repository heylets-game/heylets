// The dev servers' lists of files kept true. A module that finds its files with `import.meta.glob` (every ability's move,
// every condition's look) is turned into a list of them when it is first served, and Vite only makes that list again as
// part of a hot update: so a server with hot updates off (dev/scenes) went on handing out the old list, and a new move was
// never played, with nothing said. This has the list made again whenever a file comes or goes.

import type { Plugin } from "vite";

export const freshGlobs = (): Plugin => {
  const listing = new Set<string>();
  return {
    name: "fresh-globs",
    apply: "serve",
    // Before Vite's own turns the call into the list.
    enforce: "pre",
    transform(code, id) {
      if (/\bimport\.meta\.glob\b/.test(code) && !id.includes("/node_modules/")) listing.add(id);
      else listing.delete(id);
    },
    configureServer(server) {
      const again = () => {
        for (const { moduleGraph } of Object.values(server.environments)) {
          for (const id of listing) {
            const mod = moduleGraph.getModuleById(id);
            if (mod) moduleGraph.invalidateModule(mod);
          }
        }
      };
      server.watcher.on("add", again).on("unlink", again);
    },
  };
};
