import { PartySocket } from "partysocket";
import type { ClientMessage, ServerMessage } from "../shared/protocol.ts";
import { toast } from "./dom.ts";

export interface Connection {
  send(message: ClientMessage): void;
}

/** Connects to a room and keeps reconnecting until the server says to stop. */
export function connect(code: string, on: {
  open(send: Connection["send"]): void;
  message(message: ServerMessage): void;
  /** The server ended this connection for good. */
  closed(code: number): void;
  online(online: boolean): void;
}): Connection {
  const socket = new PartySocket({
    host: location.host,
    protocol: location.protocol === "https:" ? "wss" : "ws",
    party: "room",
    room: code,
    // A queued message would arrive before we've said who we are.
    maxEnqueuedMessages: 0,
    maxReconnectionDelay: 4000,
  });
  const raw = (message: ClientMessage) => socket.send(JSON.stringify(message));
  socket.addEventListener("open", () => {
    on.online(true);
    on.open(raw);
  });
  socket.addEventListener("message", (e) => on.message(JSON.parse(e.data as string) as ServerMessage));
  socket.addEventListener("close", (e) => {
    if (e.code >= 4000 && e.code < 5000) {
      socket.close();
      on.closed(e.code);
    } else on.online(false);
  });
  // Phones freeze sockets while locked. Check in as soon as the screen is back.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && socket.readyState === WebSocket.CLOSED && socket.shouldReconnect) socket.reconnect();
  });
  return {
    send(message) {
      if (socket.readyState === WebSocket.OPEN) raw(message);
      else toast("Reconnecting. Try that again in a second.");
    },
  };
}

/** Keeps the screen on during a game. Browsers only allow this over https. */
export function keepAwake(): void {
  const request = () => {
    if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").catch(() => {});
  };
  document.addEventListener("visibilitychange", request);
  request();
}
