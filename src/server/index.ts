import { getServerByName, routePartykitRequest } from "partyserver";
import { CODE_ALPHABET, CODE_PATTERN, ROUND_OPTIONS } from "../shared/protocol.ts";
import type { Env } from "./env.ts";
import { GAMES } from "./games/index.ts";
import { randomInt } from "./random.ts";
import { token } from "./room.ts";
import { isProfane } from "./text.ts";

export { Room } from "./room.ts";

// Static files in public/ are served before this Worker runs, so it only sees
// the API, the WebSockets and short join links such as /WAVE.
export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/config") {
      return Response.json({ origin: env.PUBLIC_ORIGIN || url.origin, shopUrl: env.SHOP_URL });
    }
    if (url.pathname === "/api/rooms" && request.method === "POST") return createRoom(request, env, url);

    const party = await routePartykitRequest(request, env, {
      onBeforeConnect: (req, lobby) => {
        if (!CODE_PATTERN.test(lobby.name)) return new Response("Bad room code", { status: 400 });
        // Browsers always send Origin. Refuse other sites driving our rooms.
        const origin = req.headers.get("Origin");
        if (origin && !allowedOrigin(origin, env, url)) return new Response("Forbidden", { status: 403 });
      },
      // Rooms are WebSocket only.
      onBeforeRequest: () => new Response("Not found", { status: 404 }),
    });
    if (party) return party;

    // /WAVE or /wave: the phone page reads the code from the address.
    if ((request.method === "GET" || request.method === "HEAD") && CODE_PATTERN.test(url.pathname.slice(1).toUpperCase())) {
      return env.ASSETS.fetch(new Request(new URL("/controller", url), request));
    }
    return Response.redirect(new URL("/", url).href, 302);
  },
} satisfies ExportedHandler<Env>;

async function createRoom(request: Request, env: Env, url: URL): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && !allowedOrigin(origin, env, url)) return problem(403, "Not allowed from this site.");
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!(await env.CREATE_LIMIT.limit({ key: ip })).success) {
    return problem(429, "That's a lot of rooms. Wait a minute and try again.");
  }

  const body = (await request.json().catch(() => null)) as { game?: unknown; rounds?: unknown } | null;
  const gameId = typeof body?.game === "string" && Object.hasOwn(GAMES, body.game) ? body.game : null;
  if (!gameId) return problem(400, "That game isn't ready yet.");
  const rounds = ROUND_OPTIONS.find((n) => n === body?.rounds) ?? 5;

  const hostToken = token(24);
  for (let attempt = 0; attempt < 12; attempt++) {
    const code = Array.from({ length: 4 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    if (isProfane(code)) continue;
    const room = await getServerByName(env.Room, code);
    if (await room.open(gameId, rounds, hostToken)) return Response.json({ code, hostToken });
  }
  return problem(503, "Couldn't open a room. Try again.");
}

function allowedOrigin(origin: string, env: Env, url: URL): boolean {
  return origin === url.origin || origin === env.PUBLIC_ORIGIN;
}

const problem = (status: number, message: string) => Response.json({ message }, { status });
