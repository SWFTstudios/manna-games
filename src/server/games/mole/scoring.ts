import type { RevealedMole } from "../../../shared/protocol.ts";
import { keywords, sharedKeyword, stem } from "../../text.ts";
import type { Side } from "./prompts.ts";

export const POINTS = { spotted: 100, escaped: 300, nearMatch: 100, bestActing: 100 } as const;

export interface ScoreInput {
  moles: string[];
  /** Who wrote what. Players missing here wrote nothing and score nothing. */
  clues: Record<string, string>;
  votes: Record<string, string[]>;
  crew: Side;
}
export interface ScoreLine {
  player: string;
  points: number;
  reasons: string[];
}

export function isNearMatch(clue: string, crew: Side): boolean {
  if (sharedKeyword(clue, crew.text)) return true;
  const words = keywords(clue);
  return crew.hints.some((hint) => words.has(stem(hint)));
}

export function scoreRound({ moles, clues, votes, crew }: ScoreInput): { moles: RevealedMole[]; points: ScoreLine[] } {
  const lines = new Map<string, ScoreLine>();
  const give = (player: string, points: number, reason: string) => {
    if (!clues[player]) return;
    const line = lines.get(player) ?? { player, points: 0, reasons: [] };
    line.points += points;
    line.reasons.push(reason);
    lines.set(player, line);
  };
  const cast = Object.entries(votes).filter(([, targets]) => targets.length > 0);

  for (const [voter, targets] of cast) {
    for (const target of targets) if (moles.includes(target)) give(voter, POINTS.spotted, "Spotted the mole");
  }

  const revealed = moles.map((id): RevealedMole => {
    const others = cast.filter(([voter]) => voter !== id);
    const count = others.filter(([, targets]) => targets.includes(id)).length;
    const caught = count > 0 && count * 2 >= others.length;
    if (!caught) give(id, POINTS.escaped, "Slipped past everyone");
    else if (isNearMatch(clues[id] ?? "", crew)) give(id, POINTS.nearMatch, "Clue fit the real moment");
    return { id, votes: count, caught };
  });

  // Everybody else pointed at the same innocent player.
  for (const target of new Set(cast.flatMap(([, targets]) => targets))) {
    if (moles.includes(target)) continue;
    const others = cast.filter(([voter]) => voter !== target);
    if (others.length >= 3 && others.every(([, targets]) => targets.includes(target))) {
      give(target, POINTS.bestActing, "Best acting");
    }
  }

  return { moles: revealed, points: [...lines.values()].sort((a, b) => b.points - a.points) };
}
