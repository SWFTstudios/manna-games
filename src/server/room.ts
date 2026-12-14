import { Server, type Connection } from "partyserver";
import {
  BOTTLES, CLOSE, NAME_MAX, REACTIONS, ROUND_OPTIONS,
  type BottleId, type ClientMessage, type RoomView, type ServerMessage,
} from "../shared/protocol.ts";
import type { Env } from "./env.ts";
import { GAMES } from "./games/index.ts";
import type { GameContext } from "./games/types.ts";
import { clean, isProfane, looksPersonal } from "./text.ts";

const ROOM_LIFETIME = 2 * 60 * 60 * 1000;
/** A room nobody is connected to is erased after this long. */
const EMPTY_LIFETIME = 10 * 60 * 1000;
const MAX_MESSAGE = 1024;
const REACTION_GAP = 250;

interface Player {
  id: string;
  token: string;
  name: string;
  color: BottleId;
  score: number;
  connected: boolean;
  /** Left or was removed mid-game. Kept so their clue and score still show. */
  left: boolean;
}

interface RoomState {
  hostToken: string;
  gameId: string;
  expiresAt: number;
  status: RoomView["status"];
  rounds: number;
  players: Player[];
  /** When the current step ends. null = nothing is ticking. */
  deadline: number | null;
  /** Set while paused: what was left on the clock, or "idle" if nothing was. */
  paused: { msLeft: number | null } | null;
  game: unknown;
  /** When the last screen disconnected, or null while anyone is here. */
  emptySince: number | null;
}

/** Who is on the other end of a socket. Survives hibernation. */
type Seat = { role: "host" } | { role: "player"; id: string } | null;

/**
 * One live room. Holds the lobby, the sockets and the clock, and hands the
 * rules to a game module. State is written to storage after every change, so
 * the room can sleep between messages and wake up exactly where it was.
 */
export class Room extends Server<Env> {
  static options = { hibernate: true };

  #room: RoomState | null = null;
  #lastReaction = new Map<string, number>();
  #alarmAt: number | null = null;

  onStart(): void {
    this.#room = this.ctx.storage.kv.get<RoomState>("room") ?? null;
  }

  /** Called by the Worker. Returns false when the code is already in use. */
  async open(gameId: string, rounds: number, hostToken: string): Promise<boolean> {
    if (this.#room && eraseAt(this.#room) > Date.now()) return false;
    this.#room = {
      hostToken, gameId, rounds,
      expiresAt: Date.now() + ROOM_LIFETIME,
      status: "lobby",
      players: [],
      deadline: null,
      paused: null,
      game: null,
      emptySince: Date.now(),
    };
    await this.#save();
    return true;
  }

  // ---- Sockets -----------------------------------------------------------

  onConnect(conn: Connection<Seat>): void {
    const room = this.#room;
    if (!room) return conn.close(CLOSE.gone, "Room not found");
    this.#send(conn, {
      t: "peek",
      status: room.status,
      taken: room.players.map((p) => p.color),
      full: room.players.length >= this.#module(room).maxPlayers,
    });
  }

  async onMessage(conn: Connection<Seat>, raw: string | ArrayBuffer | ArrayBufferView): Promise<void> {
    const room = this.#room;
    if (!room) return conn.close(CLOSE.gone, "Room not found");
    if (typeof raw !== "string" || raw.length > MAX_MESSAGE) return;
    let message: ClientMessage;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (typeof message !== "object" || message === null) return;

    const wasSeated = conn.state !== null;
    const error = this.#handle(room, conn, message);
    if (error) return this.#send(conn, { t: "error", message: error });
    // Strangers and refused messages change nothing, so they can't make work for the room.
    if (message.t !== "react" && (wasSeated || conn.state)) await this.#commit();
  }

  async onClose(conn: Connection<Seat>): Promise<void> {
    this.#lastReaction.delete(conn.id);
    const seat = conn.state;
    const room = this.#room;
    if (!room) return;
    if (![...this.getConnections<Seat>()].some((c) => c.id !== conn.id && c.state)) {
      room.emptySince ??= Date.now();
      await this.#save();
    }
    if (seat?.role !== "player") return;
    if (this.#seats(seat.id).some((c) => c.id !== conn.id)) return; // reconnected already
    const player = room.players.find((p) => p.id === seat.id);
    if (!player?.connected) return;
    player.connected = false;
    this.#presence(room);
    await this.#commit();
  }

  onError(_conn: Connection, error: unknown): void {
    console.error("socket error", this.name, error);
  }

  async onAlarm(): Promise<void> {
    this.#alarmAt = null;
    const room = this.#room;
    if (!room) return;
    if (Date.now() >= eraseAt(room)) return this.#destroy();
    if (room.deadline !== null && Date.now() >= room.deadline) {
      room.deadline = null;
      this.#module(room).advance(this.#context(room));
    }
    await this.#commit();
  }

  // ---- Messages ----------------------------------------------------------

  /** Applies a message. Returns text to show the sender if it was refused. */
  #handle(room: RoomState, conn: Connection<Seat>, message: ClientMessage): string | null {
    switch (message.t) {
      case "host":
        if (!safeEqual(message.token, room.hostToken)) return "This screen isn't the host of this room.";
        conn.setState({ role: "host" });
        room.emptySince = null;
        return null;
      case "join":
        return this.#join(room, conn, message.name, message.color);
      case "rejoin": {
        const player = room.players.find((p) => !p.left && safeEqual(message.token, p.token));
        if (!player) {
          this.#send(conn, { t: "error", code: "rejoin", message: "Join again to keep playing." });
          return null;
        }
        this.#seat(room, conn, player);
        return null;
      }
    }

    const seat = conn.state;
    if (!seat) return null;
    const isHost = seat.role === "host";
    const player = seat.role === "player" ? room.players.find((p) => p.id === seat.id && !p.left) : undefined;
    if (!isHost && !player) return null;
    const inCharge = isHost || player!.id === this.#vip(room)?.id;

    switch (message.t) {
      case "start":
        return inCharge ? this.#startGame(room) : "Only the VIP can start the game.";
      case "skip":
        if (!inCharge) return "Only the VIP can skip.";
        if (room.status !== "playing" || room.paused) return null;
        room.deadline = null;
        this.#module(room).advance(this.#context(room));
        return null;
      case "again":
        if (!inCharge || room.status !== "final") return null;
        this.#toLobby(room);
        return null;
      case "kick":
        if (inCharge && message.player !== player?.id) this.#remove(room, message.player, CLOSE.kicked);
        return null;
      case "rounds":
        if (isHost && room.status === "lobby" && ROUND_OPTIONS.some((n) => n === message.rounds)) room.rounds = message.rounds;
        return null;
      case "pause":
        if (isHost) this.#pause(room, message.paused === true);
        return null;
      case "end":
        if (isHost && room.status === "playing") this.#toLobby(room);
        return null;
      case "leave":
        if (player) this.#remove(room, player.id, CLOSE.kicked);
        return null;
      case "react":
        if (player) this.#react(conn, player, message.emoji);
        return null;
      case "clue":
      case "vote":
        if (!player || room.status !== "playing") return null;
        if (room.paused) return "The game is paused.";
        return this.#module(room).action(this.#context(room), player.id, message);
      default:
        return null;
    }
  }

  #join(room: RoomState, conn: Connection<Seat>, rawName: unknown, color: unknown): string | null {
    if (conn.state) return null;
    if (room.status !== "lobby") return "This game has already started. Catch the next one!";
    if (room.players.length >= this.#module(room).maxPlayers) return "This room is full.";
    const name = clean(rawName, NAME_MAX);
    if (!name) return "Type a nickname first.";
    if (looksPersonal(name)) return "Use a nickname, not an email or number.";
    if (isProfane(name)) return "Pick a friendlier name.";
    if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) return "Someone already has that name.";
    const free = BOTTLES.filter((b) => !room.players.some((p) => p.color === b.id));
    const bottle = free.find((b) => b.id === color);
    if (!bottle) return "That bottle was just taken. Pick another.";
    const player: Player = {
      id: token(6), token: token(24), name, color: bottle.id, score: 0, connected: true, left: false,
    };
    room.players.push(player);
    this.#seat(room, conn, player);
    return null;
  }

  #seat(room: RoomState, conn: Connection<Seat>, player: Player): void {
    for (const old of this.#seats(player.id)) {
      if (old.id !== conn.id) old.close(CLOSE.replaced, "Opened somewhere else");
    }
    conn.setState({ role: "player", id: player.id });
    player.connected = true;
    room.emptySince = null;
    this.#send(conn, { t: "joined", playerId: player.id, token: player.token });
    this.#presence(room);
  }

  #startGame(room: RoomState): string | null {
    if (room.status !== "lobby") return null;
    const game = this.#module(room);
    // Phones that are only asleep stay in: they're dealt a prompt and can come back to it.
    if (room.players.filter((p) => p.connected).length < game.minPlayers) return `You need at least ${game.minPlayers} players.`;
    for (const p of room.players) p.score = 0;
    room.status = "playing";
    room.game = game.create(room.game as never);
    game.start(this.#context(room));
    return null;
  }

  #toLobby(room: RoomState): void {
    room.status = "lobby";
    room.deadline = null;
    room.paused = null;
    // Phones that are only asleep keep their spot. `game` stays, so prompts aren't repeated.
    room.players = room.players.filter((p) => !p.left);
  }

  #pause(room: RoomState, paused: boolean): void {
    if (room.status !== "playing" || paused === (room.paused !== null)) return;
    if (paused) {
      room.paused = { msLeft: room.deadline === null ? null : Math.max(0, room.deadline - Date.now()) };
      room.deadline = null;
    } else {
      room.deadline = room.paused!.msLeft === null ? null : Date.now() + room.paused!.msLeft;
      room.paused = null;
      this.#presence(room);
    }
  }

  #remove(room: RoomState, id: string, code: number): void {
    const player = room.players.find((p) => p.id === id);
    if (!player || player.left) return;
    player.left = true;
    player.connected = false;
    if (room.status === "lobby") room.players = room.players.filter((p) => p !== player);
    for (const conn of this.#seats(id)) {
      conn.setState(null);
      conn.close(code, "Left the room");
    }
    this.#presence(room);
  }

  #react(conn: Connection<Seat>, player: Player, emoji: unknown): void {
    if (!REACTIONS.some((e) => e === emoji)) return;
    const now = Date.now();
    if (now - (this.#lastReaction.get(conn.id) ?? 0) < REACTION_GAP) return;
    this.#lastReaction.set(conn.id, now);
    for (const c of this.getConnections<Seat>()) {
      if (c.state?.role === "host") this.#send(c, { t: "react", emoji: emoji as string, player: player.id });
    }
  }

  // ---- Plumbing ----------------------------------------------------------

  #module(room: RoomState) {
    return GAMES[room.gameId]!;
  }

  #context(room: RoomState): GameContext<unknown> {
    return {
      state: room.game,
      rounds: room.rounds,
      players: () => room.players.filter((p) => !p.left).map((p) => ({ id: p.id, connected: p.connected })),
      timer: (ms) => {
        room.deadline = ms === null ? null : Date.now() + ms;
      },
      award: (id, points) => {
        const player = room.players.find((p) => p.id === id);
        if (player) player.score += points;
      },
      finish: () => {
        room.status = "final";
        room.deadline = null;
      },
    };
  }

  /** Tell the game who is here. Held back while paused so nothing moves. */
  #presence(room: RoomState): void {
    if (room.status === "playing" && !room.paused) this.#module(room).presence(this.#context(room));
  }

  /** The first connected player to have joined. Passes on if they drop. */
  #vip(room: RoomState): Player | undefined {
    return room.players.find((p) => p.connected && !p.left);
  }

  #seats(playerId: string): Connection<Seat>[] {
    return [...this.getConnections<Seat>()].filter((c) => c.state?.role === "player" && c.state.id === playerId);
  }

  #send(conn: Connection, message: ServerMessage): void {
    try {
      conn.send(JSON.stringify(message));
    } catch {
      // The socket closed between listing and sending. onClose handles it.
    }
  }

  async #commit(): Promise<void> {
    await this.#save();
    this.#broadcastState();
  }

  async #save(): Promise<void> {
    const room = this.#room!;
    this.ctx.storage.kv.put("room", room);
    const next = Math.min(room.deadline ?? Infinity, eraseAt(room));
    if (next === this.#alarmAt) return;
    this.#alarmAt = next;
    await this.ctx.storage.setAlarm(next);
  }

  #broadcastState(): void {
    const room = this.#room!;
    const game = this.#module(room);
    const ctx = this.#context(room);
    const vip = this.#vip(room);
    const live = room.status !== "lobby" && room.game;
    const view: RoomView = {
      code: this.name,
      gameId: room.gameId,
      status: room.status,
      rounds: room.rounds,
      minPlayers: game.minPlayers,
      maxPlayers: game.maxPlayers,
      players: room.players.map((p) => ({
        id: p.id, name: p.name, color: p.color, score: p.score, connected: p.connected, vip: p.id === vip?.id,
      })),
      paused: room.paused !== null,
      msLeft: room.paused ? room.paused.msLeft : room.deadline === null ? null : Math.max(0, room.deadline - Date.now()),
      game: live ? game.shared(ctx) : null,
    };
    for (const conn of this.getConnections<Seat>()) {
      const seat = conn.state;
      if (seat?.role === "host") this.#send(conn, { t: "state", room: view });
      else if (seat?.role === "player") {
        this.#send(conn, { t: "state", room: view, me: { id: seat.id, private: live ? game.private(ctx, seat.id) : null } });
      } else {
        this.#send(conn, {
          t: "peek", status: room.status, taken: room.players.map((p) => p.color), full: room.players.length >= game.maxPlayers,
        });
      }
    }
  }

  async #destroy(): Promise<void> {
    this.#room = null;
    for (const conn of this.getConnections()) conn.close(CLOSE.gone, "Room closed");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
}

/** When everything about this room gets deleted. */
const eraseAt = (room: RoomState): number =>
  Math.min(room.expiresAt, room.emptySince === null ? Infinity : room.emptySince + EMPTY_LIFETIME);

export function token(bytes: number): string {
  return [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: unknown, b: string): boolean {
  if (typeof a !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
