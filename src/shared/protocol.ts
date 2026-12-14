// Everything that crosses the WebSocket between the server and the TV / phones.

/** Room codes skip O and I, which are easy to misread as 0 and 1. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CODE_PATTERN = /^[A-HJ-NP-Z]{4}$/;

export const NAME_MAX = 12;
export const CLUE_MAX = 60;
export const ROUND_OPTIONS = [3, 5, 7] as const;
export const REACTIONS = ["😂", "🤔", "😱", "👀", "💧", "🔥"] as const;

export const BOTTLES = [
  { id: "lagoon", name: "Lagoon", hex: "#5fb3cc" },
  { id: "sunny", name: "Sunny", hex: "#ffd166" },
  { id: "coral", name: "Coral", hex: "#ff8f78" },
  { id: "lavender", name: "Lavender", hex: "#bda4e6" },
  { id: "mint", name: "Mint", hex: "#86d9a8" },
  { id: "blush", name: "Blush", hex: "#f7a8c9" },
  { id: "tangerine", name: "Tangerine", hex: "#ffa94d" },
  { id: "cloud", name: "Cloud", hex: "#cfdde3" },
] as const;
export type BottleId = (typeof BOTTLES)[number]["id"];

/** WebSocket close codes after which a client must not reconnect. */
export const CLOSE = { replaced: 4001, kicked: 4003, gone: 4004 } as const;

export interface PublicPlayer {
  id: string;
  name: string;
  color: BottleId;
  score: number;
  connected: boolean;
  vip: boolean;
}

export type Phase = "prompt" | "clue" | "reveal" | "vote" | "result" | "scores" | "waiting" | "final";

export interface Product {
  name: string;
  path: string;
}

export interface RevealedMole {
  id: string;
  votes: number;
  caught: boolean;
}

export interface RoundResult {
  /** 0 = who voted for whom, 1 = both prompts, 2 = the mole and the points. */
  step: 0 | 1 | 2;
  votes: { voter: string; targets: string[] }[];
  prompts?: { crew: string; mole: string };
  moles?: RevealedMole[];
  points?: { player: string; points: number; reasons: string[] }[];
}

/** What every screen in the room may know about the current Mole round. */
export interface MoleShared {
  game: "mole";
  phase: Phase;
  round: number;
  rounds: number;
  twist: boolean;
  notice: string | null;
  /** Players who have finished the current step. */
  done: string[];
  /** Clues shown so far; text is null when a player wrote nothing. */
  clues: { player: string; text: string | null }[];
  clueTotal: number;
  talking: boolean;
  result: RoundResult | null;
  product: Product | null;
}

/** Extra details only one phone gets. */
export interface MolePrivate {
  prompt: string | null;
  clue: string | null;
  votes: string[];
  votesNeeded: number;
}

export interface RoomView {
  code: string;
  gameId: string;
  status: "lobby" | "playing" | "final";
  rounds: number;
  minPlayers: number;
  maxPlayers: number;
  players: PublicPlayer[];
  paused: boolean;
  /** Milliseconds left in this step, or null when nothing is ticking. */
  msLeft: number | null;
  game: MoleShared | null;
}

export type ServerMessage =
  | { t: "peek"; status: RoomView["status"]; taken: BottleId[]; full: boolean }
  | { t: "joined"; playerId: string; token: string }
  | { t: "state"; room: RoomView; me?: { id: string; private: MolePrivate | null } }
  | { t: "react"; emoji: string; player: string }
  | { t: "error"; message: string; code?: "rejoin" };

export type ClientMessage =
  // Anyone
  | { t: "host"; token: string }
  | { t: "join"; name: string; color: BottleId }
  | { t: "rejoin"; token: string }
  // TV or VIP
  | { t: "start" }
  | { t: "skip" }
  | { t: "again" }
  | { t: "kick"; player: string }
  // TV only
  | { t: "rounds"; rounds: number }
  | { t: "pause"; paused: boolean }
  | { t: "end" }
  // Phones
  | { t: "leave" }
  | { t: "clue"; text: string }
  | { t: "vote"; targets: string[] }
  | { t: "react"; emoji: string };
