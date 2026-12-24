// What heroes nobody in the room is drawn as just now look like, by id: asked for from their public sheets, once each
// while they stay in the list, and again when they come back into it (they may have changed since). A face stays as it
// was last known until the answer is in, so it never flickers to bare class clothes.

import { useEffect, useState } from "react";
import { outfitOf, type Outfit } from "@heylets/world";
import { api } from "./api";

export function useLooks(ids: readonly string[]): Record<string, Outfit> {
  const [looks, setLooks] = useState<Record<string, Outfit>>({});
  const key = [...ids].sort().join(",");
  useEffect(() => {
    let gone = false;
    for (const id of key ? key.split(",") : [])
      api.hero(id).then(
        ({ hero }) => !gone && setLooks((l) => ({ ...l, [id]: { ...outfitOf(hero.gear), ...(hero.appearance ? { appearance: hero.appearance } : {}) } })),
        // Not to be had: drawn in their class's clothes, as before.
        () => {},
      );
    return () => {
      gone = true;
    };
  }, [key]);
  return looks;
}
