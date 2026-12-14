import type { ClientMessage, MolePrivate, MoleShared } from "../../shared/protocol.ts";

/** What a game may know about a player. */
export interface GamePlayer {
  id: string;
  connected: boolean;
}

/**
 * What the room gives a game. Games hold rules only: they never touch sockets,
 * storage or clocks, which is what makes them easy to unit test.
 */
export interface GameContext<S> {
  state: S;
  players(): GamePlayer[];
  rounds: number;
  /** Start the timer for the current step. null = wait for a person. */
  timer(ms: number | null): void;
  award(playerId: string, points: number): void;
  /** Mark the game as over. Scores stay on screen until "play again". */
  finish(): void;
}

/** Returns a message for the player when their action was refused. */
export type ActionResult = string | null;

/** A new game implements this and is added to games/index.ts. */
export interface GameModule<S> {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  /** `previous` is the state of the last game in this room, if any. */
  create(previous: S | null): S;
  start(ctx: GameContext<S>): void;
  /** The current step ran out of time, or someone pressed Skip. */
  advance(ctx: GameContext<S>): void;
  action(ctx: GameContext<S>, playerId: string, message: ClientMessage): ActionResult;
  /** A player left for good, was removed, dropped or came back. */
  presence(ctx: GameContext<S>): void;
  shared(ctx: GameContext<S>): MoleShared;
  private(ctx: GameContext<S>, playerId: string): MolePrivate | null;
}
