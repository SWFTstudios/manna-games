import type { GameModule } from "./types.ts";
import { mole } from "./mole/game.ts";

export const GAMES: Record<string, GameModule<any>> = { [mole.id]: mole };
