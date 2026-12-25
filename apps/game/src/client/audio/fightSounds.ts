// What each ability's move and each condition's look sounds like, declared in their own files (render/moves/<id>.ts,
// render/conditions/<kind>.ts), as one set to add to the engine. They come with the map screen, not with the game's
// first download: the moves' files hold their animations too, and no fight happens in town.

import { lookEvents, lookRecipes } from "../render/conditions";
import { moveEvents, moveRecipes } from "../render/moves";
import type { SoundSet } from "./moveSounds";

export const FIGHT_SOUNDS: SoundSet = {
  events: { ...moveEvents, ...lookEvents },
  recipes: { ...moveRecipes, ...lookRecipes },
};
